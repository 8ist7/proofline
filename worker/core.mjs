import { markAptitude,visibleAssessments,interviewDraft } from './assessment.mjs';
import { getIntel,recorderFor } from './intelligence.mjs';
import { extendedAction } from './operations.mjs';

export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

export const roles = ['officer','student','recruiter','department','university'];
export const stages = ['Submitted','Shortlisted','Interview','Offered','Declined'];
const sections = ['aptitude','coding','interview'];
const fail = (status,message) => { throw new HttpError(status,message); };
const id = () => crypto.randomUUID();
const has = (list,key) => list.some(value => value.id === key);
const find = (list,key,message) => list.find(value => value.id === key) || fail(404,message);
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const maxStudents = 500;
const maxRecords = 1500;
const evidenceLifetime=365*86400000;

export function text(value,label,max,min = 1) {
  if (typeof value !== 'string') return fail(400,`Enter a valid ${label}.`);
  const result = value.trim();
  if (result.length < min || result.length > max) return fail(400,`Check the length of ${label}.`);
  return result;
}
function number(value,label,min,max,integer=false) {
  const result = Number(value);
  if (value === '' || value === null || !['number','string'].includes(typeof value) ||
      !Number.isFinite(result) || result < min || result > max || (integer && !Number.isInteger(result))) {
    return fail(400,`Enter a valid ${label}.`);
  }
  return result;
}
function skillList(value) {
  if (typeof value !== 'string') return fail(400,'Enter comma-separated skills.');
  const entries = value.split(',').map(part=>part.trim()).filter(Boolean);
  if (entries.length > 16 || entries.some(entry=>entry.length>42)) return fail(400,'Use up to 16 skills, at most 42 characters each.');
  return [...new Map(entries.map(entry => [entry.toLowerCase(),entry])).values()];
}
function optionalLink(value) {
  if (!value) return '';
  const link = text(value,'evidence link',400);
  try {
    const url = new URL(link);
    if (['https:','http:'].includes(url.protocol) && !url.username && !url.password) return url.href;
  } catch {}
  return fail(400,'Enter a valid HTTP or HTTPS evidence link.');
}
function officer(member) {
  if (member.role !== 'officer') return fail(403,'This action needs a placement officer.');
}
function boundStudent(state, member, key) {
  if (!['student','officer'].includes(member.role)) return fail(403,'This action needs a student profile.');
  const student = find(state.students,key,'Student profile not found.');
  if (member.role === 'student' && student.id !== member.studentId) return fail(403,'Select your own student record.');
  return student;
}
function event(state,member,name,detail,now) {
  state.audit.push({id:id(),at:now,actor:member.name,name,detail});

}

export function createWorkspace(user,body,now) {
  const identity = {user:user.id,name:user.name,role:'officer'};
  const state = {
    version:1,id:id(),name:text(body.name,'workspace name',90,2),owner:user.id,
    members:[identity], students:[], evidence:[], drives:[], applications:[], appeals:[], invites:[],
    assessments:[], responses:[], audit:[], reviewSlots:[]
  };
  event(state,identity,'Created workspace',state.name,now);
  return state;
}

export function proofExpiry(item) {
  return item.expiresAt ?? (item.reviewedAt && item.status==='Approved' ? item.reviewedAt+evidenceLifetime : null);
}

function proofView(item,now) {
  const expired=item.status==='Approved'&&proofExpiry(item)<=now&&proofExpiry(item)!==null;
  const level=expired?'Expired':item.status==='Approved'?'Verified':item.status==='Claimed'?'Claimed':
    item.status==='Revoked'?'Revoked':item.sourceId?'Observed':'Evidence-linked';
  return {...item,status:expired?'Expired':item.status,level,expiresAt:proofExpiry(item)};
}

export function verifiedSkills(state,studentId,now=Date.now()) {
  const evidence = state.evidence.filter(item=>item.studentId===studentId&&item.status==='Approved'&&
    (proofExpiry(item)===null||proofExpiry(item)>now)&&(!item.reviewedAt||item.reviewedAt<=now));
  return [...new Map(evidence.map(item => [item.skill.toLowerCase(),item.skill])).values()];
}

export function checkEligibility(state,student,drive,now,extra=[]) {
  const acquired = new Set([...verifiedSkills(state,student.id,now),...extra].map(name=>name.toLowerCase()));
  const missing = drive.skills.filter(skill=>!acquired.has(skill.toLowerCase()));
  const blockers = [];
  if (now >= drive.deadline) blockers.push('Applications have closed.');
  if (student.cgpa === null) blockers.push('Your placement officer needs to confirm your academic record.');
  else {
    if (student.cgpa < drive.cgpa) blockers.push(`Minimum CGPA is ${drive.cgpa}.`);
    if (student.backlogs > drive.backlogs) blockers.push(`Maximum active backlogs allowed is ${drive.backlogs}.`);
  }
  return {status:blockers.length ? 'Blocked' : missing.length ? 'Needs evidence' : 'Eligible',missing,blockers};
}

export function inviteDigest(token) {
  return crypto.subtle.digest('SHA-256',new TextEncoder().encode(token)).then(buffer =>
    Array.from(new Uint8Array(buffer),byte=>byte.toString(16).padStart(2,'0')).join(''));
}

export async function redeem(state,user,token,now) {
  if (state.members.some(member=>member.user===user.id)) return {};
  const digest = await inviteDigest(token);
  const invitation = state.invites.find(item=>item.digest===digest);
  if (!invitation || invitation.used || invitation.expires <= now || !user.email ||
      invitation.email !== user.email.toLowerCase()) return fail(403,'This invitation is invalid for your account or has expired.');
  if (invitation.studentId && state.members.some(item=>item.studentId===invitation.studentId)) {
    return fail(409,'This student record already has an account.');
  }
  const member = {user:user.id,name:user.name,role:invitation.role,studentId:invitation.studentId || null,department:invitation.department||null};
  state.members.push(member);
  invitation.used=true;
  event(state,member,'Joined workspace',member.role,now);
  return {};
}

export async function mutate(state,member,action,body,now) {
  if(['department','university'].includes(member.role))return fail(403,'This reporting role has read-only access.');
  let result = {};
  if (action === 'student.create') {
    officer(member);
    if (state.students.length >= maxStudents) return fail(409,'This workspace has reached its student limit.');
    const student = {id:id(),name:text(body.name,'student name',80,2),branch:text(body.branch,'branch',80,2),
      cgpa:number(body.cgpa,'CGPA',0,10),backlogs:number(body.backlogs,'active backlogs',0,99,true),share:false};
    state.students.push(student);
    event(state,member,'Added student',student.name,now);
  } else if (action === 'student.update') {
    officer(member);
    const student = boundStudent(state,member,body.id);
    student.name=text(body.name,'student name',80,2);
    student.branch=text(body.branch,'branch',80,2);
    student.cgpa=number(body.cgpa,'CGPA',0,10);
    student.backlogs=number(body.backlogs,'active backlogs',0,99,true);
    event(state,member,'Updated academic record',student.name,now);
  } else if (action === 'invite.create') {
    officer(member);
    const email = text(body.email,'account email',240).toLowerCase();
    if (!emailPattern.test(email) || !roles.includes(body.role)) return fail(400,'Check the email and role.');
    const student = body.role === 'student' ? boundStudent(state,member,body.studentId) : null;
    const department=body.role==='department'?text(body.department,'department',80,2):null;
    if(department&&!state.students.some(item=>item.branch===department))return fail(400,'Choose a department from the student records.');
    if (student && state.members.some(item=>item.studentId===student.id)) return fail(409,'This student already has an account.');
    state.invites = state.invites.filter(item=>item.expires > now && !item.used);
    if (state.invites.length >= 40) return fail(409,'Too many active invitations.');
    state.invites = state.invites.filter(item=>item.email!==email || item.role!==body.role || item.studentId!==(student?.id || null));
    const token = id()+id();
    state.invites.push({email,role:body.role,studentId:student?.id || null,department,digest:await inviteDigest(token),expires:now+7*86400000});
    event(state,member,'Created invitation',body.role,now);
    result = {invite:`${state.id}.${token}`};
  } else if (action === 'evidence.claim') {
    if(member.role!=='student')return fail(403,'Use your linked student account.');
    const student=boundStudent(state,member,member.studentId);
    const skill=text(body.skill,'skill',42);
    if(state.evidence.length>=maxRecords)return fail(409,'This workspace has reached its evidence limit.');
    if(state.evidence.some(item=>item.studentId===student.id&&item.status==='Claimed'&&item.skill.toLowerCase()===skill.toLowerCase()))
      return fail(409,'This skill is already claimed.');
    state.evidence.push({id:id(),studentId:student.id,title:skill,skill,kind:'Self-reported skill',submittedAt:now,status:'Claimed'});
    event(state,member,'Claimed a skill',skill,now);
  } else if (action === 'evidence.submit') {
    const student = boundStudent(state,member,body.studentId);
    if (state.evidence.length >= maxRecords) return fail(409,'This workspace has reached its evidence limit.');
    const link = optionalLink(body.link);
    const details = text(body.details ?? '','evidence notes',6000,0);
    if (!link && !details) return fail(400,'Add an evidence link or a short note about what to review.');
    const item = {id:id(),studentId:student.id,title:text(body.title,'project or assessment title',100),
      skill:text(body.skill,'skill',42),kind:text(body.kind,'evidence type',40),link,details,submittedAt:now,status:'Pending review'};
    state.evidence.push(item);
    event(state,member,'Submitted evidence',`${student.name} · ${item.skill}`,now);
  } else if (action === 'evidence.review') {
    officer(member);
    const item = find(state.evidence,body.id,'Evidence record not found.');
    if (item.status !== 'Pending review') return fail(409,'This evidence has already been reviewed.');
    if (!['Approved','Returned'].includes(body.decision)) return fail(400,'Select a review outcome.');
    const note = text(body.note ?? '','review notes',1000,body.decision==='Returned' ? 4 : 0);
    const expiry=body.expiresAt ? number(body.expiresAt,'expiry date',now+1,4102444799999,true) : now+evidenceLifetime;
    const taxonomy=optionalLink(body.taxonomy);
    if(taxonomy && !['data.europa.eu','onetonline.org','www.onetonline.org','nsdcindia.org','www.nsdcindia.org'].includes(new URL(taxonomy).host))
      return fail(400,'Use an official ESCO, O*NET, or NSQF reference URL.');
    Object.assign(item,{status:body.decision,note,reviewedAt:now,reviewer:member.name,
      expiresAt:body.decision==='Approved'?expiry:null,taxonomy:taxonomy||null,
      confidence:body.decision==='Approved'?number(body.confidence||100,'review confidence',1,100,true):null});
    event(state,member,'Reviewed evidence',`${item.skill} · ${item.status}`,now);
  } else if (action === 'drive.save') {
    officer(member);
    const prior=body.id ? find(state.drives,body.id,'Drive not found.') : null;
    if (!prior && state.drives.length>=300) return fail(409,'This workspace has reached its drive limit.');
    if (prior && Number(body.version)!==prior.version) return fail(409,'The drive changed. Reopen it and review the new rules.');
    const drive={id:prior?.id || id(),company:text(body.company,'company',90),title:text(body.title,'role title',90),
      deadline:number(body.deadline,'application deadline',946684800000,4102444799999,true),
      cgpa:number(body.cgpa,'minimum CGPA',0,10),backlogs:number(body.backlogs,'maximum backlogs',0,99,true),
      skills:skillList(body.skills),version:(prior?.version || 0)+1};
    if (drive.deadline<=now && !prior) return fail(400,'Choose a future application deadline.');
    if (prior) {
      const affected=state.students.map(student=>({student,
        before:checkEligibility(state,student,prior,now),after:checkEligibility(state,student,drive,now)}))
        .filter(row=>row.before.status!==row.after.status || row.before.missing.join(',')!==row.after.missing.join(',') ||
          row.before.blockers.join(',')!==row.after.blockers.join(','))
        .map(({student,before,after})=>({name:student.name,before,after}));
      if (body.preview === true) return {preview:affected};
      if (body.confirm !== true) return fail(400,'Preview and confirm the rule changes.');
      state.drives[state.drives.indexOf(prior)]=drive;
      event(state,member,'Updated drive rules',`${drive.title} · version ${drive.version} · ${affected.length} decision changes`,now);
    } else {
      state.drives.push(drive);
      event(state,member,'Published drive',`${drive.title} · ${drive.company}`,now);
    }
  } else if (action === 'application.submit') {
    if (member.role !== 'student') return fail(403,'Only the invited student can apply.');
    const student=boundStudent(state,member,member.studentId);
    const drive=find(state.drives,body.id,'Drive not found.');
    const decision=checkEligibility(state,student,drive,now);
    if (decision.status!=='Eligible') return fail(409,'Your eligibility has changed. Check the latest requirements.');
    if (state.applications.some(item=>item.studentId===student.id && item.driveId===drive.id)) return fail(409,'You already applied for this drive.');
    if (state.applications.length>=maxRecords) return fail(409,'This workspace has reached its application limit.');
    state.applications.push({id:id(),studentId:student.id,driveId:drive.id,version:drive.version,at:now,status:'Submitted',
      criteria:{cgpa:drive.cgpa,backlogs:drive.backlogs,skills:drive.skills,deadline:drive.deadline},
      inputs:{cgpa:student.cgpa,backlogs:student.backlogs,skills:verifiedSkills(state,student.id,now)},decision});
    event(state,member,'Applied for drive',drive.title,now);
  } else if (action === 'application.review') {
    officer(member);
    const application=find(state.applications,body.id,'Application not found.');
    if (!stages.includes(body.status)) return fail(400,'Select an application stage.');
    application.status=body.status;
    if(['Shortlisted','Interview','Offered'].includes(body.status)) application.shortlistedAt??=now;
    if(body.status==='Offered'&&body.salary) application.salary=number(body.salary,'annual salary in INR',1,100000000,true);
    if(body.feedback) application.feedback=text(body.feedback,'application feedback',800);
    event(state,member,'Updated application',`${find(state.drives,application.driveId,'Drive not found.').title} · ${body.status}`,now);
  } else if (action === 'appeal.submit') {
    if (member.role !== 'student') return fail(403,'Only the invited student can appeal.');
    const student=boundStudent(state,member,member.studentId);
    const drive=find(state.drives,body.id,'Drive not found.');
    if (checkEligibility(state,student,drive,now).status==='Eligible') return fail(400,'This student is already eligible.');
    if (state.appeals.some(item=>item.studentId===student.id && item.driveId===drive.id && item.status==='Open')) return fail(409,'An appeal is already open for this drive.');
    if (state.appeals.length>=maxRecords) return fail(409,'This workspace has reached its appeal limit.');
    state.appeals.push({id:id(),studentId:student.id,driveId:drive.id,version:drive.version,note:text(body.note,'appeal reason',800,8),status:'Open',at:now});
    event(state,member,'Opened appeal',drive.title,now);
  } else if (action === 'appeal.review') {
    officer(member);
    const item=find(state.appeals,body.id,'Appeal not found.');
    if (item.status!=='Open') return fail(409,'This appeal has already been reviewed.');
    Object.assign(item,{status:'Reviewed',resolution:text(body.note,'resolution',800,4)});
    event(state,member,'Reviewed appeal',item.id,now);
  } else if (action === 'sharing.set') {
    if (member.role!=='student' || typeof body.share!=='boolean') return fail(403,'Only the invited student can set profile sharing.');
    const student=boundStudent(state,member,member.studentId);
    student.share=body.share;
    event(state,member,body.share ? 'Allowed recruiter sharing' : 'Withdrew recruiter sharing',student.name,now);
  } else if (action === 'slots.save') {
    officer(member);
    if (!Array.isArray(body.slots) || body.slots.length>12) return fail(400,'Use up to 12 review slots.');
    state.reviewSlots=[...new Set(body.slots.map(value=>number(value,'review time',now,4102444799999,true)))].sort((a,b)=>a-b);
    event(state,member,'Updated review schedule',`${state.reviewSlots.length} review slots`,now);
  } else if (action === 'assessment.create') {
    officer(member);
    if (state.assessments.length>=60) return fail(409,'This workspace has reached its assessment limit.');
    const assessment={id:id(),name:text(body.name,'assessment title',100),prompts:{},at:now};
    for(const section of sections) assessment.prompts[section]=text(body[section]??'',`${section} prompt`,2200,body.structured===true&&section==='interview'?0:5);
    if(body.structured===true) {
      assessment.structured=true;
      assessment.role=text(body.role,'target role',90);
      assessment.skills=skillList(body.skills||'');
      assessment.prompts.coding2=text(body.coding2,'second coding prompt',2200,5);
      assessment.prompts.interview=assessment.prompts.interview||interviewDraft(assessment.role,assessment.skills);
      assessment.bank=getIntel(state).bank.slice(0,80);
    }
    state.assessments.push(assessment);
    event(state,member,'Published mock drive',assessment.name,now);
  } else if (action === 'assessment.submit') {
    if (member.role!=='student') return fail(403,'Only an invited student can submit a response.');
    const student=boundStudent(state,member,member.studentId);
    const assessment=find(state.assessments,body.id,'Assessment not found.');
    const prior=state.responses.filter(item=>item.studentId===student.id&&item.assessmentId===assessment.id);
    if(prior.some(item=>item.status==='Pending review') || (!assessment.structured&&prior.length))
      return fail(409,'You already have a submission for this assessment.');
    if (state.responses.length>=maxRecords) return fail(409,'This workspace has reached its response limit.');
    const response={id:id(),studentId:student.id,assessmentId:assessment.id,answers:{},at:now,status:'Pending review'};
    if(assessment.structured) {
      if(Number(body.attempt)!==prior.length+1)return fail(409,'Open the current mock drive attempt.');
      if(!Array.isArray(body.choices)||body.choices.length!==30||body.choices.some(choice=>!Number.isInteger(choice)||choice<0||choice>3))
        return fail(400,'Answer all 30 aptitude questions.');
      response.structured=true;
      response.attempt=prior.length+1;
      response.aptitude=markAptitude(assessment,student.id,response.attempt,body.choices);
      response.weakTopics=response.aptitude.weakTopics;
      for(const field of ['coding','coding2','interview']) response.answers[field]=text(body[field],field+' answer',2400);
    } else {
      for(const section of sections) response.answers[section]=text(body[section],`${section} answer`,2400,1);
    }
    state.responses.push(response);
    event(state,member,'Submitted mock drive',assessment.name,now);
  } else if (action === 'assessment.review') {
    officer(member);
    const response=find(state.responses,body.id,'Assessment response not found.');
    if (response.status!=='Pending review') return fail(409,'This response has already been scored.');
    response.scores={};
    if(response.structured) {
      response.scores.aptitude=response.aptitude.score;
      for(const [field,label] of [['coding1','first coding task'],['coding2','second coding task'],['interview','interview']]) {
        response.scores[field]=number(body[field],label+' score',0,10,true);
        if(response.scores[field]<7) response.weakTopics.push({topic:label,misses:10-response.scores[field]});
      }
    } else {
      for(const section of sections) response.scores[section]=number(body[section],`${section} score`,0,10,true);
    }
    response.note=text(body.note,'feedback',1000,4);
    response.reviewedAt=now;
    response.status='Reviewed';
    event(state,member,'Scored mock drive',response.id,now);
  } else {
    const extended=await extendedAction(state,member,action,body,now,{text,number,skillList,optionalLink,officer,boundStudent,event,find,fail,id});
    if(extended===null) return fail(404,'Unknown workspace action.');
    return extended;
  }
  return result;
}

export function projectView(state,member,now) {
  const basics={id:state.id,name:state.name,role:member.role,now,intelligence:recorderFor(state,member,now)};
  if (member.role==='officer') {
    return {...basics,students:state.students.map(({gender,category,tier,analyticsConsent,sources,...student})=>({...student,skills:verifiedSkills(state,student.id,now),
      linked:state.members.some(item=>item.studentId===student.id)})),evidence:state.evidence.map(item=>proofView(item,now)),drives:state.drives,
      appeals:state.appeals,applications:state.applications,assessments:state.assessments,responses:state.responses,
      audit:state.audit,reviewSlots:state.reviewSlots,invitationCount:state.invites.filter(item=>!item.used&&item.expires>now).length};
  }
  if(member.role==='university')return {...basics,intelligence:recorderFor(state,member,now)};
  if(member.role==='department')return {...basics,department:member.department,
    students:state.students.filter(person=>person.branch===member.department).map(person=>({name:person.name,branch:person.branch,
      skills:verifiedSkills(state,person.id,now),outcome:person.outcome||''}))};
  if (member.role==='recruiter') return {...basics,candidates:state.students.filter(person=>person.share)
    .map(person=>({id:person.id,name:person.name,branch:person.branch,skills:verifiedSkills(state,person.id,now)})),
    drives:state.drives.map(({id,title,company,deadline})=>({id,title,company,deadline}))};
  const student=find(state.students,member.studentId,'Student record not found.');
  const mine=items=>items.filter(item=>item.studentId===student.id);
  return {...basics,student:{...student,skills:verifiedSkills(state,student.id,now)},evidence:mine(state.evidence).map(item=>proofView(item,now)),
    drives:state.drives.map(drive=>({...drive,check:checkEligibility(state,student,drive,now)})),
    applications:mine(state.applications),appeals:mine(state.appeals),assessments:visibleAssessments(state,student.id),
    responses:mine(state.responses),reviewSlots:state.reviewSlots};
}
