import { getIntel,scanSkills,placementForecast,checkAudit } from './intelligence.mjs';
import { parseBank,interviewDraft } from './assessment.mjs';
import { proofExpiry } from './core.mjs';

const workflowEmail=/^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const calendarStages=['Campus visit','Aptitude test','Coding test','Interview','Offer discussion'];
const encoder=new TextEncoder();
const base64Url=value=>btoa(String.fromCharCode(...value)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
const jwtSegment=value=>base64Url(encoder.encode(JSON.stringify(value)));

export async function extendedAction(state,member,action,body,now,rules) {
  const {text,number,skillList,optionalLink,officer,boundStudent,event,find,fail,id}=rules;
  const intel=getIntel(state);
  const person=()=>{if(member.role!=='student') return fail(403,'Use your linked student account.');return boundStudent(state,member,member.studentId);};
  const acceptedRole=()=>{if(!['officer','recruiter'].includes(member.role))return fail(403,'Use a placement or recruiter account.');};
  if(action==='job.capture') {
    acceptedRole();
    if(intel.jobs.length>=180)return fail(409,'Archive a job description before adding more.');
    const company=text(body.company,'company',90);
    const role=text(body.role,'role',90);
    const description=text(body.description,'job description',3500,12);
    const link=optionalLink(body.link);
    const skills=[...new Set([...scanSkills(description+' '+role),...skillList(body.skills||'')])];
    if(!skills.length)return fail(400,'Provide a description with identifiable skills or enter the skills.');
    const posted=body.posted ? number(body.posted,'posting date',946684800000,now,true) : now;
    const job={id:id(),company,role,description,link,skills,at:posted,author:member.user};
    intel.jobs.push(job);
    event(state,member,'Scanned job requirements',role+' · '+skills.join(', '),now);
    return {skills};
  }
  if(action==='job.archive') {
    officer(member);
    const job=find(intel.jobs,body.id,'Job description not found.');
    intel.jobs.splice(intel.jobs.indexOf(job),1);
    event(state,member,'Removed job description',job.role,now);
    return {};
  }
  if(action==='recruiter.feedback') {
    if(member.role!=='recruiter')return fail(403,'Use a recruiter account to send feedback.');
    const person=find(state.students,body.studentId,'Candidate not found.');
    if(!person.share)return fail(403,'The student has withdrawn sharing.');
    const drive=body.driveId?find(state.drives,body.driveId,'Drive not found.'):null;
    if(!['Request shortlist review','Share feedback'].includes(body.kind))return fail(400,'Choose a feedback type.');
    if(intel.recruiterFeedback.length>=300)return fail(409,'The feedback queue has reached its limit.');
    intel.recruiterFeedback.push({id:id(),name:person.name,studentId:person.id,driveId:drive?.id||null,kind:body.kind,
      note:text(body.note,'feedback',700,5),by:member.name,at:now,status:'Awaiting officer review'});
    event(state,member,'Submitted recruiter feedback for officer review',person.name,now);
    return {};
  }
  if(action==='recruiter.resolve') {
    officer(member);
    const item=find(intel.recruiterFeedback,body.id,'Feedback not found.');
    item.status='Reviewed';
    item.resolution=text(body.note,'officer notes',500,3);
    event(state,member,'Reviewed recruiter feedback',item.name,now);
    return {};
  }
  if(action==='bank.save') {
    officer(member);
    const source=text(body.questions||'','question bank',11000,0);
    const bank=parseBank(source);
    if(bank.some(row=>!row.prompt||!row.topic||row.choices.some(choice=>!choice)||new Set(row.choices).size!==4||
      !Number.isInteger(row.answer)||row.answer<0||row.answer>3))return fail(400,'Each row needs a question, four different choices, a correct answer number from 1 to 4, and a topic.');
    intel.bank=bank;
    event(state,member,'Updated aptitude question bank',bank.length+' authored questions',now);
    return {};
  }
  if(action==='interview.draft') {
    officer(member);
    return {draft:interviewDraft(text(body.role,'target role',90),skillList(body.skills||''))};
  }
  if(action==='risk.review') {
    officer(member);
    const student=boundStudent(state,member,body.id);
    const forecast=placementForecast(state,now);
    if(!forecast.coaching.some(item=>item.studentId===student.id))return fail(409,'This coaching flag is no longer current.');
    if(!['Assign mentor','Dismiss'].includes(body.decision))return fail(400,'Choose a coaching decision.');
    const note=text(body.note||'','coaching review notes',300,3);
    intel.riskReviews=intel.riskReviews.filter(item=>item.studentId!==student.id);
    intel.riskReviews.push({studentId:student.id,decision:body.decision,note,at:now});
    event(state,member,'Reviewed a coaching suggestion',student.name+' · '+body.decision,now);
    return {};
  }
  if(action==='privacy.attributes') {
    const student=person();
    if(typeof body.consent!=='boolean')return fail(400,'Choose whether to share anonymous fairness data.');
    student.analyticsConsent=body.consent;
    for(const [field,valid] of [
      ['gender',['Woman','Man','Non-binary','Self-described']],
      ['category',['General','OBC','SC','ST','EWS','Other']],
      ['tier',['Tier 1','Tier 2','Tier 3']]
    ]) student[field]=body.consent&&valid.includes(body[field])?body[field]:null;
    event(state,member,body.consent?'Allowed aggregate fairness analysis':'Withdrew fairness data consent',student.name,now);
    return {};
  }
  if(action==='privacy.export') {
    const student=person();
    event(state,member,'Exported own student record',student.name,now);
    return {record:student,evidence:state.evidence.filter(item=>item.studentId===student.id),
      assessments:state.responses.filter(item=>item.studentId===student.id),applications:state.applications.filter(item=>item.studentId===student.id),
      appeals:state.appeals.filter(item=>item.studentId===student.id)};
  }
  if(action==='profile.outcome') {
    officer(member);
    const student=boundStudent(state,member,body.id);
    if(!['','Placed','Higher studies','Seeking placement','Other outcome'].includes(body.outcome))return fail(400,'Select a career outcome.');
    student.outcome=body.outcome;
    event(state,member,'Recorded a verified career outcome',student.name+' · '+(body.outcome||'Cleared'),now);
    return {};
  }
  if(action==='source.github' || action==='source.leetcode') {
    const student=person();
    if(body.consent!==true)return fail(400,'Confirm consent before importing.');
    student.sources??=[];
    if(student.sources.length>=20)return fail(409,'Remove a source before adding more.');
    const source=action.split('.')[1];
    const reference=optionalLink(body.imported?.url||body.url);
    if(source==='leetcode' && reference && new URL(reference).host!=='leetcode.com')return fail(400,'Use a leetcode.com profile link.');
    const details=source==='github'?text(body.imported?.summary,'repository summary',1200):
      text(body.summary,'LeetCode export summary',1200);
    const name=source==='github'?text(body.imported?.name,'repository name',100):'LeetCode export';
    if(student.sources.some(item=>item.provider===source&&item.link===reference&&item.name===name))return fail(409,'This source is already connected.');
    const ref={id:id(),provider:source,name,link:reference,summary:details,at:now};
    student.sources.push(ref);
    const suggested=source==='github'&&Array.isArray(body.imported?.skills)&&body.imported.skills.length?
      body.imported.skills.slice(0,6):['Problem solving'];
    for(const raw of suggested){
      if(state.evidence.length>=1500)break;
      const skill=text(raw,'observed skill',42);
      state.evidence.push({id:id(),studentId:student.id,title:name,skill,kind:source==='github'?'GitHub repository':'LeetCode export',
        link:reference,details,sourceId:ref.id,submittedAt:now,status:'Pending review'});
    }
    event(state,member,'Imported a consented skill source',name,now);
    return {};
  }
  if(action==='source.revoke') {
    const student=person();
    const source=find(student.sources||[],body.id,'Source not found.');
    student.sources=student.sources.filter(item=>item.id!==source.id);
    for(const proof of state.evidence.filter(item=>item.sourceId===source.id&&item.studentId===student.id)){
      proof.status='Revoked';
      proof.link='';
      proof.details='';
      proof.note='Student withdrew the source.';
    }
    event(state,member,'Revoked a source import',source.name,now);
    return {};
  }
  if(action==='credentials.issue') {
    const student=person();
    const proof=find(state.evidence,body.id,'Evidence not found.');
    const expiry=proofExpiry(proof);
    if(proof.studentId!==student.id || proof.status!=='Approved' || (expiry && expiry<=now))return fail(403,'Choose current, approved evidence from your profile.');
    if(!intel.signingKey){
      const key=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);
      intel.signingKey=await crypto.subtle.exportKey('jwk',key.privateKey);
      intel.verifier=await crypto.subtle.exportKey('jwk',key.publicKey);
    }
    const key={kty:intel.verifier.kty,crv:intel.verifier.crv,x:intel.verifier.x,y:intel.verifier.y};
    const issuer='did:jwk:'+jwtSegment(key);
    const credential={'@context':['https://www.w3.org/ns/credentials/v2'],type:['VerifiableCredential'],
      id:'urn:uuid:'+id(),issuer,validFrom:new Date(now).toISOString(),
      ...(expiry?{validUntil:new Date(expiry).toISOString()}:{}),
      credentialSubject:{id:'urn:uuid:'+student.id,name:student.name,description:proof.skill,identifier:proof.id}};
    const signingInput=jwtSegment({alg:'ES256',typ:'vc+jwt',kid:issuer+'#0'})+'.'+jwtSegment(credential);
    const signingKey=await crypto.subtle.importKey('jwk',intel.signingKey,{name:'ECDSA',namedCurve:'P-256'},false,['sign']);
    const signature=await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},signingKey,encoder.encode(signingInput));
    event(state,member,'Issued a signed skill credential',proof.skill,now);
    return {credential:signingInput+'.'+base64Url(new Uint8Array(signature))};
  }
  if(action==='calendar.propose' || action==='calendar.save') {
    officer(member);
    const drive=find(state.drives,body.driveId,'Drive not found.');
    const duration=number(body.duration||30,'duration',10,360,true)*60000;
    const pasted=typeof body.email==='string'?body.email.slice(0,2500):'';
    const timestamp=pasted.match(/\b\d{4}-\d\d-\d\d[T ]\d\d:\d\d(?:[:\d]{3})?(?:Z|[+-]\d\d:\d\d)\b/)?.[0];
    const human=pasted.match(/\b(\d{1,2}\s+[A-Za-z]{3,9}\s+\d{4})\s+(?:at\s+)?(\d{1,2}:\d{2})\s*(AM|PM)?\s*(IST|UTC|GMT)\b/i);
    const extracted=timestamp?Date.parse(timestamp.replace(' ','T')):human?
      Date.parse(human[1]+' '+human[2]+' '+(human[3]||'')+' '+(human[4].toUpperCase()==='IST'?'GMT+0530':'GMT')):NaN;
    const requested=body.start?number(body.start,'start time',now,4102444799999,true):Number.isFinite(extracted)&&extracted>=now?extracted:Math.ceil((now+1800000)/1800000)*1800000;
    const conflicts=start=>intel.calendar.some(item=>start<item.end&&start+duration>item.start);
    if(action==='calendar.propose') {
      let start=requested;
      for(let tries=0;tries<240 && conflicts(start);tries++)start+=1800000;
      if(conflicts(start))return fail(409,'No free slot was found. Choose another date.');
      return {start,end:start+duration,origin:Number.isFinite(extracted)&&extracted>=now&&!body.start?'Date read from employer email':'Preferred or next available start',clash:start!==requested};
    }
    if(!body.start || conflicts(requested))return fail(409,'This time conflicts with a scheduled event. Find a free slot.');
    const stage=calendarStages.includes(body.stage)?body.stage:fail(400,'Select a placement event type.');
    const studentId=body.studentId?boundStudent(state,member,body.studentId).id:null;
    if(intel.calendar.length>=250)return fail(409,'The calendar has reached its event limit.');
    intel.calendar.push({id:id(),driveId:drive.id,title:drive.title,company:drive.company,start:requested,end:requested+duration,stage,studentId});
    event(state,member,'Confirmed calendar slot',drive.company+' · '+stage,now);
    return {};
  }
  if(action==='calendar.cancel') {
    officer(member);
    const entry=find(intel.calendar,body.id,'Calendar event not found.');
    intel.calendar=intel.calendar.filter(row=>row!==entry);
    event(state,member,'Cancelled calendar slot',entry.title,now);
    return {};
  }
  if(action==='employer.add') {
    officer(member);
    const email=text(body.email,'employer email',200).toLowerCase();
    if(!workflowEmail.test(email))return fail(400,'Enter a valid employer email.');
    if(intel.employers.some(employer=>employer.email===email))return fail(409,'This email is already in the company directory.');
    if(intel.employers.length>=100)return fail(409,'The company directory has reached its limit.');
    intel.employers.push({id:id(),name:text(body.name,'company name',90),email,at:now});
    event(state,member,'Added employer contact',text(body.name,'company name',90),now);
    return {};
  }
  if(action==='campaign.save') {
    officer(member);
    const list=Array.isArray(body.targets)?[...new Set(body.targets)]:[];
    if(!list.length||list.length>20)return fail(400,'Choose between 1 and 20 companies.');
    if(intel.campaigns.length>=20)return fail(409,'The workspace has reached its campaign limit.');
    const targets=list.map(key=>{const employer=find(intel.employers,key,'Company contact not found.');
      return {key,name:employer.name,email:employer.email};});
    intel.campaigns.push({id:id(),subject:text(body.subject,'subject',120),message:text(body.message,'template',2200,8),targets,at:now,status:'Draft'});
    event(state,member,'Prepared employer mail',targets.length+' companies',now);
    return {};
  }
  if(action==='campaign.reply') {
    officer(member);
    const campaign=find(intel.campaigns,body.campaign,'Campaign not found.');
    const target=campaign.targets.find(item=>item.key===body.key)||fail(404,'Company not found in this campaign.');
    target.reply=text(body.reply,'reply or update',450,3);
    target.repliedAt=now;
    event(state,member,'Recorded employer reply',target.name,now);
    return {};
  }
  if(action==='campaign.prepare' || action==='campaign.sent') {
    officer(member);
    if(body.trusted!==true)return fail(403,'Use the campaign send action.');
    const campaign=find(intel.campaigns,body.id,'Campaign not found.');
    if(action==='campaign.prepare'){
      if(campaign.status!=='Draft')return fail(409,'This campaign has already started. Check its provider status.');
      campaign.status='Sending';
      return campaign;
    }
    campaign.status='Sent';
    campaign.sentAt=now;
    campaign.targets.forEach((target,index)=>{target.deliveryId=body.receipts[index]||null;});
    event(state,member,'Sent employer outreach',campaign.targets.length+' companies',now);
    return {};
  }
  if(action==='audit.verify') {
    officer(member);
    return checkAudit(state);
  }
  return null;
}
