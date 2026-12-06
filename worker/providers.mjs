import { HttpError } from './core.mjs';
import { scanSkills } from './intelligence.mjs';

const unavailableProvider=(message,status=502)=>{throw new HttpError(status,message);};

export async function githubImport(raw) {
  if(typeof raw!=='string'||raw.length>300) return unavailableProvider('Enter a public GitHub repository URL.',400);
  let repository;
  try{
    const url=new URL(raw);
    const route=url.pathname.replace(/\.git$/,'').match(/^\/([A-Za-z0-9_-]{1,39})\/([A-Za-z0-9._-]{1,100})\/?$/);
    if(url.protocol!=='https:'||url.host!=='github.com'||url.username||url.password||!route)throw Error();
    repository=route.slice(1).map(encodeURIComponent).join('/');
  }catch{return unavailableProvider('Enter a public repository link in the form github.com/owner/repository.',400);}
  const headers={'accept':'application/vnd.github+json','user-agent':'Proofline read-only import','x-github-api-version':'2022-11-28'};
  const request=url=>fetch(url,{headers,redirect:'error',signal:AbortSignal.timeout(7000)});
  let metadata,languages;
  try {
    [metadata,languages]=await Promise.all([request('https://api.github.com/repos/'+repository),request('https://api.github.com/repos/'+repository+'/languages')]);
  } catch {
    return unavailableProvider('GitHub could not be reached. Try again or submit a project link.');
  }
  if(metadata.status===404)return unavailableProvider('This public repository could not be found.',400);
  if(!metadata.ok||!languages.ok)return unavailableProvider('GitHub is limiting this read. Try again later or submit the link as evidence.');
  const repo=await metadata.json();
  const usage=await languages.json();
  if(repo.private||typeof repo.full_name!=='string')return unavailableProvider('Choose a public repository.',400);
  const names=Object.keys(usage).slice(0,12);
  const skills=[...new Set([...scanSkills(names.join(' ')+' '+String(repo.description||'').slice(0,250)),...names.filter(name=>name.length<=42)])];
  return {name:repo.full_name.slice(0,100),url:'https://github.com/'+repository,skills,summary:
    [repo.description?.slice(0,250),repo.default_branch?'Default branch '+repo.default_branch:'',names.length?'Languages '+names.join(', '):'',repo.pushed_at?'Last updated '+String(repo.pushed_at).slice(0,10):'']
      .filter(Boolean).join(' · ')||'Public repository metadata was imported.'};
}

export async function assistWithModel(env,role,skills,purpose='interview',topics=[]) {
  if(!env.PROOFLINE_AI_KEY) return null;
  const model=env.PROOFLINE_AI_MODEL||'gemini-2.5-flash-lite';
  if(!/^[a-z0-9.-]+$/i.test(model))return unavailableProvider('The interview model configuration is invalid.');
  const system=purpose==='learning'?
    'Draft a short personalised practice plan for the supplied role, missing skills and weak assessment topics. Include concrete exercises, success checks and a final artifact for human review. Use only the supplied academic topics. Do not assess employability, suggest a hiring decision or request personal data.' :
    'Generate three concise, job-relevant campus interview practice questions. Input is role data only. Ask for demonstrable work and test reasoning. Return only the questions. Do not request protected or personal information.';
  let response;
  try {
    response=await fetch('https://generativelanguage.googleapis.com/v1beta/models/'+model+':generateContent',{
      method:'POST',headers:{'content-type':'application/json','x-goog-api-key':env.PROOFLINE_AI_KEY},
      body:JSON.stringify({systemInstruction:{parts:[{text:system}]},
        contents:[{parts:[{text:JSON.stringify({role,skills,topics})}]}],generationConfig:{temperature:.3,maxOutputTokens:400}}),
      redirect:'error',signal:AbortSignal.timeout(13000)
    });
  } catch{return unavailableProvider('The model is temporarily unavailable. Continue with the built-in suggestions or try again.');}
  if(!response.ok)return unavailableProvider('The interview model could not draft questions. Check its configuration.');
  const value=await response.json();
  const draft=value.candidates?.[0]?.content?.parts?.map(part=>part.text).filter(Boolean).join('\n').trim();
  if(!draft)return unavailableProvider('The interview model returned no questions.');
  return draft.slice(0,2100);
}

export async function deliverCampaign(env,campaign) {
  if(!env.PROOFLINE_MAIL_KEY||!env.PROOFLINE_MAIL_FROM)return unavailableProvider('Configure the outbound email provider before sending.',503);
  let response;
  try{
    response=await fetch('https://api.resend.com/emails/batch',{
      method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+env.PROOFLINE_MAIL_KEY,
        'idempotency-key':'proofline-campaign-'+campaign.id},redirect:'error',signal:AbortSignal.timeout(12000),
      body:JSON.stringify(campaign.targets.map(target=>({from:env.PROOFLINE_MAIL_FROM,to:[target.email],
        subject:campaign.subject,text:campaign.message.replaceAll('{{company}}',target.name)})))
    });
  } catch{return unavailableProvider('Email delivery could not be confirmed. Check the provider before retrying this campaign.');}
  if(!response.ok)return unavailableProvider('The email provider could not send this campaign. Check the provider response before retrying.');
  const result=await response.json();
  if(!Array.isArray(result.data)||result.data.length!==campaign.targets.length)
    return unavailableProvider('Email delivery could not be confirmed. Check the provider before retrying this campaign.');
  return result.data.map(record=>record.id);
}
