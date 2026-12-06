import { assets } from './assets.mjs';
import { d1WorkspaceStore } from './storage.mjs';
import { HttpError, createWorkspace, mutate, redeem, projectView, text } from './core.mjs';
import { sealAudit,checkAudit,learningFor } from './intelligence.mjs';
import { interviewDraft } from './assessment.mjs';
import { githubImport,assistWithModel,deliverCampaign } from './providers.mjs';

const hasShell = new Set(['/','/index.html']);
const security = {
  'x-content-type-options':'nosniff',
  'referrer-policy':'same-origin',
  'permissions-policy':'camera=(), microphone=(), geolocation=()'
};
const csp = "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self'; img-src 'self' data:; font-src 'self'; worker-src 'self'; connect-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'self'";
const json = (data,status=200) => Response.json(data,{status,headers:{...security,'cache-control':'no-store'}});
const bad = (status,message) => { throw new HttpError(status,message); };
const uuid = /^[0-9a-f]{8}-[0-9a-f-]{27}$/;

function identity(request) {
  const subject=request.headers.get('oai-authenticated-user-id');
  if (!subject) return null;
  const email=request.headers.get('oai-authenticated-user-email') || '';
  let name=request.headers.get('oai-authenticated-user-full-name') || '';
  if (name && request.headers.get('oai-authenticated-user-full-name-encoding')==='percent-encoded-utf-8') {
    try {name=decodeURIComponent(name);} catch {name='';}
  }
  return {id:subject,email,name:(name.trim() || email.split('@')[0] || 'Account holder').slice(0,90)};
}

async function bodyOf(request) {
  if (!request.headers.get('content-type')?.includes('application/json')) return bad(415,'Send JSON for workspace changes.');
  const input=await request.text();
  if (input.length>24000) return bad(413,'This request is too large.');
  try {
    const value=JSON.parse(input);
    if (value && typeof value==='object' && !Array.isArray(value)) return value;
  } catch {}
  return bad(400,'Send a valid request.');
}

async function read(store,id) {
  if (!uuid.test(id || '')) return bad(404,'Workspace not found.');
  const row=await store.read(id);
  if (!row) return bad(404,'Workspace not found.');
  return row;
}

function archiveRows(state) {
  const rows=state.audit.filter(event=>event.sequence>(state.auditArchived||0));
  if(rows.length)state.auditArchived=rows.at(-1).sequence;
  return rows;
}

async function change(store,id,operation,preview=false) {
  for(let attempt=0;attempt<4;attempt++) {
    const {state,revision}=await read(store,id);
    const result=await operation(state);
    if (preview) return result;
    await sealAudit(state);
    const events=archiveRows(state);
    const encoded=JSON.stringify(state);
    if (encoded.length>420000) return bad(409,'The workspace has reached its storage limit.');
    if(await store.commit(state,encoded,revision,events))return result;
  }
  return bad(409,'The workspace changed while saving. Try again.');
}

function validateOrigin(request,url) {
  if (request.headers.get('origin')!==url.origin) return bad(403,'Open Proofline directly to save changes.');
}
function getMember(state,user) {
  return state.members.find(member=>member.user===user.id) || bad(403,'You do not have access to this workspace.');
}

async function api(request,env,url) {
  const user=identity(request);
  if (!user) return bad(401,'Sign in to open your placement workspace.');
  const store=env?.WORKSPACE_STORE||d1WorkspaceStore(env?.DB);
  if (!store) return bad(503,'Workspace storage is temporarily unavailable.');
  const now=Date.now();
  if (request.method==='GET') {
    if(url.pathname==='/api/session') return json({user:{name:user.name},workspaces:await store.list(user.id)});
    if(url.pathname==='/api/workspace') {
      const {state}=await read(store,url.searchParams.get('id'));
      return json({...projectView(state,getMember(state,user),now),
        capabilities:{model:!!env.PROOFLINE_AI_KEY,mail:!!(env.PROOFLINE_MAIL_KEY&&env.PROOFLINE_MAIL_FROM)}});
    }
  }
  if (request.method==='POST') {
    validateOrigin(request,url);
    const body=await bodyOf(request);
    if (url.pathname==='/api/create') {
      const current=await store.list(user.id);
      if (current.filter(item=>item.role==='officer').length>=8) return bad(409,'This account already has eight officer workspaces.');
      const state=createWorkspace(user,body,now);
      await sealAudit(state);
      const events=archiveRows(state);
      await store.create(state,events);
      return json({id:state.id},201);
    }
    if (url.pathname==='/api/join') {
      if (typeof body.code!=='string' || body.code.length>140) return bad(400,'Enter a valid invitation code.');
      const [workspace,token,extra]=body.code.trim().split('.');
      if (!token || extra) return bad(400,'Enter a valid invitation code.');
      await change(store,workspace,state=>redeem(state,user,token,now));
      return json({id:workspace});
    }
    if (url.pathname==='/api/action') {
      const {workspace,action,data}=body;
      if (typeof action!=='string' || !data || typeof data!=='object' || Array.isArray(data)) return bad(400,'Choose a valid action.');
      if(['campaign.prepare','campaign.sent'].includes(action))return bad(403,'Use the campaign send action.');
      if(action==='source.github') {
        const {state}=await read(store,workspace);
        if(getMember(state,user).role!=='student'||data.consent!==true)return bad(403,'Give consent from your student profile before importing.');
        data.imported=await githubImport(data.url);
      }
      if(action==='audit.verify') {
        const {state}=await read(store,workspace);
        if(getMember(state,user).role!=='officer')return bad(403,'Use a placement officer account.');
        const audit=await store.audit(workspace,state.auditArchived||0);
        if(!audit.length)return json(await checkAudit(state));
        const verified=await checkAudit({audit,auditAnchor:audit[0].previous});
        return json({...verified,valid:verified.valid&&verified.head===state.audit.at(-1)?.digest});
      }
      if(action==='interview.model') {
        const {state}=await read(store,workspace);
        if(getMember(state,user).role!=='officer')return bad(403,'Use a placement officer account.');
        const role=text(data.role,'target role',90);
        const skills=text(data.skills||'','target skills',600,0);
        const draft=await assistWithModel(env,role,skills);
        return json({draft:draft||interviewDraft(role,skills.split(',').map(skill=>skill.trim()).filter(Boolean)),
          provider:draft?'Connected model':'Role and skill templates'});
      }
      if(action==='learning.model') {
        const {state}=await read(store,workspace);
        const member=getMember(state,user);
        if(member.role!=='student')return bad(403,'Use your linked student account.');
        const student=state.students.find(person=>person.id===member.studentId);
        const plan=learningFor(state,student,now);
        if(!plan.tasks.length&&!plan.practice.length)return bad(409,'Add an assessment or an open role before drafting a plan.');
        const role=plan.options.find(item=>item.status!=='Blocked')?.name||'Campus placement practice';
        const draft=await assistWithModel(env,role.slice(0,90),plan.tasks.slice(0,8).map(item=>item.skill).join(', '),
          'learning',plan.practice.map(item=>item.topic));
        const local=[...plan.tasks.slice(0,4).map(task=>task.skill+' · '+task.instruction),
          ...plan.practice.map(task=>task.topic+' · '+task.instruction)].join('\n\n');
        return json({draft:draft||local,provider:draft?'Connected model':'Skill and assessment rules'});
      }
      if(action==='campaign.send') {
        if(!env.PROOFLINE_MAIL_KEY||!env.PROOFLINE_MAIL_FROM)return bad(503,'Configure the outbound email provider before sending.');
        const campaign=await change(store,workspace,state=>mutate(state,getMember(state,user),'campaign.prepare',{id:data.id,trusted:true},now));
        const receipts=await deliverCampaign(env,campaign);
        await change(store,workspace,state=>mutate(state,getMember(state,user),'campaign.sent',{id:data.id,trusted:true,receipts},Date.now()));
        return json({sent:receipts.length});
      }
      const preview=(action==='drive.save'&&data.preview===true&&!!data.id)||
        ['calendar.propose','interview.draft','audit.verify'].includes(action);
      const result=await change(store,workspace,state=>mutate(state,getMember(state,user),action,data,now),preview);
      return json(result);
    }
  }
  return bad(404,'This endpoint does not exist.');
}

function serve(url,method) {
  if (!['GET','HEAD'].includes(method)) return new Response('Method not allowed',{status:405,headers:security});
  const entry=Object.hasOwn(assets,url.pathname) ? assets[url.pathname] : null;
  if (!entry) return new Response('Not found',{status:404,headers:security});
  const [type,mode,data]=entry;
  const headers={...security,'content-type':type,'content-security-policy':csp,
    'cache-control':hasShell.has(url.pathname) || url.pathname==='/sw.js' ? 'no-cache' : 'public, max-age=3600'};
  if (method==='HEAD') return new Response(null,{headers});
  const payload=mode==='base64' ? Uint8Array.from(atob(data),letter=>letter.charCodeAt(0)) : data;
  return new Response(payload,{headers});
}

export default {async fetch(request,env) {
  const url=new URL(request.url);
  if (!url.pathname.startsWith('/api/')) return serve(url,request.method);
  try {return await api(request,env,url);}
  catch(error) {
    if (error instanceof HttpError) return json({error:error.message},error.status);
    console.error('Proofline request failed',error?.name,error?.message);
    return json({error:'Proofline could not complete the request. Try again.'},500);
  }
}};
