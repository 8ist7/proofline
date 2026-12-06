import { esc,ico,localDate,localInput,act,link,badge,chip,section,hint,table,reason,submit,roleName,initial } from './workspace-ui.mjs';
import { greeting,nav,screens,lab,recruiter } from './workspace-screens.mjs';
import { parseCSV,runSql } from './lab.mjs';
import { expandedUI } from './ps03.mjs';

const app=document.getElementById('app');
const renderHost=document.querySelector('meta[name="proofline-auth"]')?.content==='render';
const modal=document.getElementById('modal');
const notice=document.getElementById('notice');
const startHash=location.hash.slice(1);
const validCode=/^[a-z0-9.-]{60,140}$/i;
const incoming=startHash.startsWith('join=')?startHash.slice(5):'';
const view={startMode:incoming?'join':'create',invite:validCode.test(incoming)?incoming:'',setup:!!incoming,
  search:{}, page:startHash || 'overview', evidenceFilter:'all',plannerSkill:'',duration:30,
  lab:{datasets:[],expected:null,result:null,query:'',running:false},menu:false};
let session=null;
let workspace=null;
let pendingRules=null;
let installRequest;
let timer;
let activeLoad=0;
let lastFocus=null;

if(view.invite) history.replaceState(null,'','#join');

class RequestError extends Error {
  constructor(message,status) {super(message);this.status=status;}
}
async function request(path,body) {
  let response;
  try {
    response=await fetch(path,body===undefined ? {cache:'no-store'} :
      {method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});
  } catch {
    throw new RequestError('The workspace is unavailable offline. Your SQL lab can still run on this device.',0);
  }
  const kind=response.headers.get('content-type')||'';
  if(!kind.includes('application/json')) {
    if(response.status===401 || response.status===403 || response.redirected || response.ok)
      throw new RequestError('Sign in to view your placement records.',401);
    throw new RequestError('The workspace could not load. Try again.',response.status);
  }
  const value=await response.json();
  if(!response.ok) throw new RequestError(value.error||'The workspace could not complete this action.',response.status);
  return value;
}
const save=(action,data)=>request('/api/action',{workspace:workspace.id,action,data});

function tell(text) {
  clearTimeout(timer);
  notice.textContent=text;
  notice.classList.add('show');
  timer=setTimeout(()=>notice.classList.remove('show'),5000);
}
function pref() {
  try {return localStorage.getItem('proofline.workspace');} catch {return null;}
}
function store(id) {
  try{localStorage.setItem('proofline.workspace',id);}catch{}
}

async function openWorkspace(id) {
  const load=++activeLoad;
  const next=await request('/api/workspace?id='+encodeURIComponent(id));
  if(load!==activeLoad)return;
  if(workspace?.id!==next.id) {
    view.search={};
    view.evidenceFilter='all';
    view.plannerSkill='';
    view.lab={datasets:[],expected:null,result:null,query:'',running:false};
  }
  workspace=next;
  store(id);
  view.setup=false;
  render();
}

async function start(id) {
  session=await request('/api/session');
  if(view.setup || !session.workspaces.length) return render();
  const target=session.workspaces.find(item=>item.id===(id||pref()))||session.workspaces[0];
  await openWorkspace(target.id);
}

function render(focus) {
  if(view.setup || !session || !workspace) {
    app.innerHTML=greeting(session,view);
  } else {
    const items=nav[workspace.role];
    const current=items.find(([id])=>id===view.page) || items[0];
    const [page,label]=current;
    const profile=session.user.name;
    const body=workspace.role==='recruiter'?recruiter(workspace,view):page==='lab'?lab(view,workspace):screens[page](workspace,view);
    const select=`<label class="workspace-field"><span class="visually-hidden">Switch workspace</span><select id="workspace-select">
      ${session.workspaces.map(item=>`<option value="${esc(item.id)}" ${item.id===workspace.id?'selected':''}>${esc(item.name)}</option>`).join('')}
      <option value="create">Create or join workspace…</option></select>${ico('chevron-down')}</label>`;
    app.innerHTML=`<div class="layout"><aside class="rail ${view.menu?'visible':''}" id="site-nav">
      <a class="brand" href="#overview"><img src="/icon-192.png" width="33" height="33" alt="">Proofline</a>
      <div class="rail-role">${esc(roleName[workspace.role])}</div>
      <nav aria-label="Workspace navigation">${items.map(([id,name,icon])=>`<a class="nav ${id===page?'active':''}" href="#${id}" ${id===page?'aria-current="page"':''}>${ico(icon)}${name}</a>`).join('')}</nav>
      <div class="rail-bottom"><span class="avatar">${esc(initial(profile))}</span><div><strong>${esc(profile)}</strong><small>Signed in</small></div></div>
      ${renderHost?'<form class="rail-signout" method="post" action="/auth/sign-out"><button class="nav" type="submit">Sign out</button></form>':''}
    </aside>
    ${view.menu?'<button class="scrim" data-act="menu" type="button" aria-label="Close menu"></button>':''}
    <div class="content"><header class="topbar">
      <div class="row"><button class="mobile btn secondary small" type="button" data-act="menu" aria-label="Toggle navigation" aria-expanded="${view.menu}" aria-controls="site-nav">${ico('menu')}</button>${select}</div>
      <div class="row"><span class="local-status">${ico(navigator.onLine?'shield-check':'wifi-off')} ${navigator.onLine?'Private workspace':'Offline'}</span>
      ${matchMedia('(display-mode: standalone)').matches?'':act('Install','install',{icon:'download',compact:true})}</div></header>
      <main id="main" tabindex="-1" class="main">${body}</main></div></div>`;
    document.title=label+' | Proofline';
  }
  if(focus) app.querySelector(focus)?.focus({preventScroll:true});
}

function unavailable(error) {
  if(error.status===401){session=null;workspace=null;view.setup=false;render();return;}
  const offline=!error.status;
  app.innerHTML=`<main class="standalone" id="main"><div class="row standalone-head"><a class="brand" href="/"><img src="/icon-192.png" alt="" width="33" height="33">Proofline</a>${act('Retry connection','retry',{icon:'rotate-ccw'})}</div>
    ${hint(error.message,'error')}${offline?lab(view,null):'<p class="muted">Please retry to reopen the workspace.</p>'}</main>`;
}

function open(title,body) {
  if(!modal.open) lastFocus=document.activeElement;
  modal.innerHTML=`<div class="modal-head"><h2 id="modal-title">${esc(title)}</h2>
    <button type="button" class="btn secondary square" aria-label="Close dialog" data-act="close">${ico('x')}</button></div>
    <div class="modal-body">${body}</div>`;
  if(!modal.open)modal.showModal();
  modal.querySelector('input:not([readonly]),select,textarea,button')?.focus();
}

function close() {if(modal.open)modal.close();}
modal.addEventListener('close',()=>{
  if(lastFocus?.isConnected)lastFocus.focus();
  lastFocus=null;
});
function find(items,id){return items?.find(item=>item.id===id);}
const textField=(label,name,value='',props='')=>`<label>${label}<input name="${name}" value="${esc(value)}" ${props}></label>`;
const textarea=(label,name,value='',props='')=>`<label>${label}<textarea name="${name}" rows="4" ${props}>${esc(value)}</textarea></label>`;
const form=(kind,key,fields,button='Save')=>`<form class="form" data-form="${kind}" data-key="${esc(key)}"><p class="form-error" role="alert" hidden></p>${fields}${submit(button)}</form>`;
const stages=['Submitted','Shortlisted','Interview','Offered','Declined'];
const rounds=['aptitude','coding','interview'];
const labelFor={aptitude:'Aptitude',coding:'Coding task 1',coding2:'Coding task 2',interview:'Interview'};
const advanced=expandedUI({getSpace:()=>workspace,save,open,close,refresh:()=>openWorkspace(workspace.id),tell,form,textField,textarea,evidenceNew});

function studentEdit(key) {
  const person=find(workspace.students,key);
  const fields=`
    ${textField('Student name','name',person?.name,'required maxlength="80"')}
    ${textField('Branch','branch',person?.branch,'required maxlength="80"')}
    <div class="form-grid">
      ${textField('CGPA','cgpa',person?.cgpa,'type="number" min="0" max="10" step="0.01" required')}
      ${textField('Active backlogs','backlogs',person?.backlogs,'type="number" min="0" max="99" step="1" required')}
    </div>
    ${person ? `<div class="chips">${person.skills.map(chip).join('')}</div>` : ''}`;
  open(person?'Student record':'Add student',form('student-record',person?.id||'',fields,person?'Save record':'Add student')+
    (person?`<div class="modal-secondary actions">${!person.linked?act('Link student account','invite-new',{key:person.id,icon:'users'}):''}
      ${act('Record career outcome','career-outcome',{key:person.id})}</div>`:''));
}

function invitation(key) {
  const selected=find(workspace.students,key);
  const options=workspace.students.filter(item=>!item.linked);
  const kind=selected?'student':options.length?'student':'officer';
  open('Create invitation',form('invite','',`
    ${textField('Invitee’s ChatGPT account email','email','','type="email" required maxlength="240"')}
    <label>Role<select name="role" id="invite-role">${['student','officer','recruiter','department','university'].filter(role=>(options.length||role!=='student')&&(workspace.students.length||role!=='department'))
      .map(role=>`<option value="${role}" ${role===kind?'selected':''}>${roleName[role]}</option>`).join('')}</select></label>
    <label id="student-pick" ${kind==='student'?'':'hidden'}>Student record<select name="studentId">${options.map(person=>`<option value="${esc(person.id)}" ${person.id===key?'selected':''}>${esc(person.name)}</option>`).join('')}</select></label>
    <label id="department-pick" hidden>Department<select name="department">${[...new Set(workspace.students.map(person=>person.branch))]
      .map(branch=>`<option value="${esc(branch)}">${esc(branch)}</option>`).join('')}</select></label>`,
    'Generate invitation'));
}
function inviteLink(code) {
  const href=location.origin+'/#join='+code;
  open('Invitation ready',`<p>Copy this link and share it with the invitee. The invitation is tied to the account email you entered.</p>
    ${hint('This site is private. The invitee also needs permission to open it.')}
    <label class="form-label">Invitation link<input class="invite-value" id="invite-link" readonly value="${esc(href)}"></label>
    ${act('Copy invitation','copy-invite',{variant:'primary'})}`);
}

function evidenceNew(fromLab,prefill={}) {
  const officer=workspace.role==='officer';
  const result=view.lab.result;
  const details=fromLab?`SQL query\n${view.lab.query}\n\nLocal validation\n${result.match===undefined?`${result.rows.length} result rows`:result.match?'Matched expected output':'Did not match expected output'}\n`:(prefill.details||'');
  open('Submit skill evidence',form('evidence-submit','',`
    ${officer?`<label>Student<select name="studentId" required>${workspace.students.map(person=>`<option value="${esc(person.id)}">${esc(person.name)}</option>`).join('')}</select></label>`:''}
    ${textField('Project or assessment title','title',prefill.title,'required maxlength="100"')}
    ${textField('Skill this work demonstrates','skill',fromLab?'SQL':prefill.skill,'required maxlength="42"')}
    <label>Evidence type<select name="kind">${['Project','Assessment','Lab work','Repository','Certificate','Mentor attestation'].map(kind=>`<option ${kind===(fromLab?'Lab work':prefill.kind)?'selected':''}>${kind}</option>`).join('')}</select></label>
    <p id="evidence-instructions" class="muted">Add a project link, write a short note about the work to review, or provide both.</p>
    ${textField('Evidence link','link','','type="url" maxlength="400" aria-describedby="evidence-instructions"')}
    ${textarea('Notes for the reviewer','details',details,'maxlength="6000" aria-describedby="evidence-instructions"')}
    ${fromLab?hint('This records your query and local result summary for the reviewer. The CSV files stay in this tab.'):''}`,
    'Submit for review'));
}
function evidenceDetail(key) {
  const item=find(workspace.evidence,key);
  if(!item)return;
  const person=find(workspace.students,item.studentId)||workspace.student;
  open(item.title,`<div class="row modal-status">${badge(item.status)}<span class="muted">${esc(person?.name)} · ${esc(item.kind)} · ${esc(item.skill)}</span></div>
    ${item.link?`<a class="reference" href="${esc(item.link)}" rel="noopener noreferrer" target="_blank">Open evidence link</a>`:''}
    ${item.details?`<div class="prose-box">${esc(item.details)}</div>`:''}
    ${item.level?`<div class="chips">${chip(item.level)}${item.expiresAt?chip('Expires '+localDate(item.expiresAt)):''}
      ${item.confidence?chip(item.confidence+'% officer confidence'):''}</div>`:''}
    ${item.taxonomy?`<a class="reference" href="${esc(item.taxonomy)}" rel="noopener noreferrer" target="_blank">Official taxonomy reference</a>`:''}
    ${item.note?`<p class="muted">Review feedback ${item.reviewer?'by '+esc(item.reviewer):''}</p><div class="prose-box">${esc(item.note)}</div>`:''}
    ${workspace.role==='student'&&item.status==='Approved'?act('Download signed credential','credential-download',{key:item.id,icon:'download'}):''}
    ${workspace.role==='officer'&&item.status==='Pending review'?form('evidence-review',item.id,
      '<label>Review outcome<select name="decision"><option>Approved</option><option>Returned</option></select></label>'+
      textField('Official ESCO, O*NET, or NSQF reference','taxonomy','','type="url" maxlength="400"')+
      textField('Expiry date (defaults to one year)','expiresAt','','type="date"')+
      textField('Reviewer confidence (%)','confidence',100,'type="number" min="1" max="100"')+
      textarea('Review notes','note','','maxlength="1000"'),'Save review'):''}`);
}

function driveEdit(key) {
  const drive=find(workspace.drives,key);
  open(drive?'Edit eligibility rules':'Publish a campus drive',form('drive-save',drive?.id||'',`
    <div class="form-grid">
      ${textField('Company','company',drive?.company,'required maxlength="90"')}
      ${textField('Role','title',drive?.title,'required maxlength="90"')}
      ${textField('Application deadline','deadline',localInput(drive?.deadline),'type="datetime-local" required')}
      ${textField('Minimum CGPA','cgpa',drive?.cgpa,'type="number" min="0" max="10" step="0.01" required')}
    </div>
    ${textField('Maximum active backlogs','backlogs',drive?.backlogs,'type="number" min="0" max="99" step="1" required')}
    ${textField('Required verified skills (comma separated)','skills',drive?.skills.join(', '),'maxlength="720"')}`,
    drive?'Preview changes':'Publish drive'));
}
function driveDetail(key) {
  const drive=find(workspace.drives,key);
  if(!drive)return;
  const admin=workspace.role==='officer';
  const application=workspace.applications.find(item=>item.driveId===key);
  const appeal=workspace.appeals.find(item=>item.driveId===key&&item.status==='Open');
  const resolved=workspace.appeals.find(item=>item.driveId===key&&item.status==='Reviewed');
  open(drive.title,`<div class="row modal-status"><strong>${esc(drive.company)}</strong>
    <span class="muted">Closes ${localDate(drive.deadline)} · Rule ${drive.version}</span></div>
    ${drive.check?hint(reason(drive.check),drive.check.status==='Blocked'?'error':''):''}
    <div class="detail-list"><div><span>Minimum CGPA</span><strong>${drive.cgpa}</strong></div><div><span>Maximum active backlogs</span><strong>${drive.backlogs}</strong></div>
    <div><span>Verified skills</span><strong>${esc(drive.skills.join(', ')||'Any')}</strong></div></div>
    ${resolved&&!admin?`<p class="muted">Appeal resolution</p><div class="prose-box">${esc(resolved.resolution)}</div>`:''}
    ${!admin&&application?.feedback?`<p class="muted">Application feedback</p><div class="prose-box">${esc(application.feedback)}</div>`:''}
    <div class="actions">
    ${admin?act('Edit eligibility rules','drive-edit',{key,variant:'primary'}):
      application?badge(application.status):act('Submit application','apply',{key,variant:'primary',disabled:drive.check.status!=='Eligible'})}
    ${!admin&&drive.check.status!=='Eligible'&&!appeal?act('Appeal decision','appeal-new',{key}):!admin&&appeal?badge('Appeal open'):''}</div>`);
}

function reviewApplication(key) {
  const item=find(workspace.applications,key);
  if(!item)return;
  const person=find(workspace.students,item.studentId);
  const drive=find(workspace.drives,item.driveId);
  open('Application review',`<p><strong>${esc(person.name)}</strong> · ${esc(drive.title)}</p>
    ${hint(`Submitted under rule ${item.version} on ${localDate(item.at)}.`)}
    ${item.inputs?table(['Input at application','Value'],[
      ['CGPA',item.inputs.cgpa],['Active backlogs',item.inputs.backlogs],['Verified skills',esc(item.inputs.skills.join(', '))],
      ['Decision',esc(reason(item.decision))]],'Eligibility decision inputs'):''}
    ${form('application-review',key,`<label>Stage<select name="status">${stages.map(stage=>`<option ${stage===item.status?'selected':''}>${stage}</option>`).join('')}</select></label>`+
      textField('Annual offer salary in INR','salary',item.salary,'type="number" min="1" max="100000000"')+
      textarea('Feedback for the student','feedback',item.feedback,'maxlength="800"'),'Save stage')}`);
}
function viewAppeal(key) {
  const item=find(workspace.appeals,key);
  if(!item)return;
  const person=find(workspace.students,item.studentId);
  const drive=find(workspace.drives,item.driveId);
  open('Eligibility appeal',`<p><strong>${esc(person.name)}</strong> · ${esc(drive.title)} · Rule ${item.version}</p>
    <div class="prose-box">${esc(item.note)}</div>
    ${item.status==='Open'?form('appeal-review',key,textarea('Resolution notes','note','','required maxlength="800"'),'Record resolution'):
      `<div class="prose-box">${esc(item.resolution)}</div>`}`);
}
function reviewSlots() {
  const future=workspace.reviewSlots.filter(slot=>slot>=Date.now());
  const slots=[...future];
  while(slots.length<Math.min(12,Math.max(3,future.length+1)))slots.push(null);
  open('Review times',`<p>Set the times a placement officer is available to review skill evidence.</p>`+form('slots','',
    `<div class="form-grid">${slots.map((slot,index)=>textField('Review time '+(index+1),'slot',localInput(slot),'type="datetime-local"')).join('')}</div>`,'Save review times'));
}
function newAssessment() {
  open('Create mock drive',form('assessment-create','',
    '<input type="hidden" name="structured" value="yes">'+
    textField('Assessment title','name','','required maxlength="100"')+
    textField('Target role','role','','required maxlength="90"')+
    textField('Target skills (comma separated)','skills','','maxlength="620"')+
    textField('Aptitude instructions','aptitude','Choose one answer per question.','required maxlength="2200"')+
    textarea('Coding task 1 (10 marks)','coding','','required maxlength="2200"')+
    textarea('Coding task 2 (10 marks)','coding2','','required maxlength="2200"')+
    act('Draft role-specific interview questions','interview-suggest',{icon:'activity'})+
    textarea('Interview prompts for officer review','interview','','maxlength="2200"'),'Publish mock drive'));
}
function showAssessment(key) {
  const item=find(workspace.assessments,key);
  if(!item)return;
  const submitted=workspace.responses.some(response=>response.assessmentId===key);
  if(item.structured) {
    const names=['coding','coding2','interview'];
    const prompts=names.map(round=>`<div><h3>${labelFor[round]}</h3><div class="prose-box">${esc(item.prompts[round])}</div></div>`);
    if(workspace.role==='officer')return open(item.name,hint('Each student receives 30 individually generated aptitude questions.')+prompts.join(''));
    if(item.awaiting)return open(item.name,hint('Your previous attempt is waiting for officer review.'));
    const questions=item.questions.map((question,index)=>`<fieldset class="choices"><legend>${index+1}. ${esc(question.prompt)}</legend>
      ${question.choices.map((option,choice)=>`<label class="check-line"><input name="apt_${index}" type="radio" value="${choice}" required> ${esc(option)}</label>`).join('')}</fieldset>`);
    open(item.name,form('assessment-submit',key,
      `<input type="hidden" name="attempt" value="${item.attempt}"><h3>Aptitude · 30 questions</h3><p>${esc(item.prompts.aptitude)}</p>`+
      questions.join('')+names.map((round,index)=>prompts[index]+textarea('Your '+labelFor[round].toLowerCase()+' response',round,'','required maxlength="2400"')).join(''),
      'Submit attempt '+item.attempt));
    return;
  }
  const prompts=rounds.map(round=>`<div><h3>${labelFor[round]}</h3><div class="prose-box">${esc(item.prompts[round])}</div></div>`);
  open(item.name,workspace.role==='officer'||submitted?prompts.join('')+(workspace.role==='student'?hint('Your response is already submitted.'):''):
    form('assessment-submit',key,rounds.map((round,index)=>prompts[index]+textarea('Your '+round+' response',round,'','required maxlength="2400"')).join(''),'Submit practice round'));
}
function showResponse(key) {
  const item=find(workspace.responses,key);
  if(!item)return;
  const names=item.structured?['coding','coding2','interview']:rounds;
  const scoreName=round=>item.structured&&round==='coding'?'coding1':round;
  const values=(item.structured?`<p><strong>Aptitude ${item.aptitude.score}/30</strong> · Attempt ${item.attempt}</p>`:'')+
    names.map(round=>`<div><div class="row modal-status"><h3>${labelFor[round]}</h3>${item.scores?badge(item.scores[scoreName(round)]+'/10'):''}</div>
      <div class="prose-box">${esc(item.answers[round])}</div></div>`).join('');
  open('Mock drive response',values+
    (item.weakTopics?.length?`<div class="chips">${item.weakTopics.map(topic=>chip(topic.topic+' · '+topic.misses+' marks missed')).join('')}</div>`:'')+
    (item.note?`<div class="prose-box">${esc(item.note)}</div>`:'')+
    (workspace.role==='officer'&&item.status==='Pending review'?form('assessment-review',key,
      `<div class="form-grid three">${names.map(round=>textField(labelFor[round]+' / 10',scoreName(round),'','type="number" min="0" max="10" required')).join('')}</div>`+
      textarea('Feedback','note','','required maxlength="1000"'),'Publish feedback'):
      workspace.role==='student'&&item.structured&&item.status==='Reviewed'?link('Open my learning path','learning','text'):''));
}

function printResume() {
  const profile=workspace.student;
  const sheet=document.createElement('div');
  sheet.className='print-sheet';
  sheet.innerHTML=`<h1>${esc(profile.name)}</h1><p>${esc(profile.branch)} · ${esc(workspace.name)}</p>
    <h2>Verified skills</h2><ul>${profile.skills.map(item=>`<li>${esc(item)}</li>`).join('')}</ul>
    <h2>Approved evidence</h2><ul>${workspace.evidence.filter(item=>item.status==='Approved').map(item=>`<li>${esc(item.skill)} · ${esc(item.title)}</li>`).join('')}</ul>`;
  document.body.append(sheet);window.print();sheet.remove();
}
function exportCsv() {
  const cols=['Student','Branch','CGPA','Active backlogs','Verified skills','Approved evidence','Applications','Offers'];
  const rows=workspace.students.map(person=>[person.name,person.branch,person.cgpa,person.backlogs,person.skills.join(', '),
    workspace.evidence.filter(item=>item.studentId===person.id&&item.status==='Approved').length,
    workspace.applications.filter(item=>item.studentId===person.id).length,
    workspace.applications.filter(item=>item.studentId===person.id&&item.status==='Offered').length]);
  const field=value=>'"'+String(value).replace(/^\s*[=+@-]/,"'$&").replaceAll('"','""')+'"';
  const csv=[cols,...rows].map(row=>row.map(field).join(',')).join('\r\n');
  const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
  const a=document.createElement('a');
  a.href=url;a.download='proofline-placement-report.csv';a.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}

async function apply(action,data,success) {
  try {
    await save(action,data); close(); await openWorkspace(workspace.id); tell(success);
  } catch(error) {tell(error.message);}
}
async function install() {
  if(installRequest) {const event=installRequest;installRequest=null;await event.prompt();return;}
  open('Install Proofline',`<p>Open your browser menu and choose <strong>Install app</strong> or <strong>Add to Home Screen</strong>.</p>
    ${hint('The SQL lab can work offline after the app loads. Placement records need a connection.')}`);
}
function action(name,key) {
  switch(name) {
    case 'close': close();break;
    case 'setup-toggle':view.startMode=view.startMode==='create'?'join':'create';render();break;
    case 'back-workspace':view.setup=false;view.page='overview';start().catch(unavailable);break;
    case 'retry':start().catch(unavailable);break;
    case 'menu':view.menu=!view.menu;render(view.menu?'.nav.active':'.mobile');break;
    case 'install':install();break;
    case 'student-edit':studentEdit(key);break;
    case 'invite-new':invitation(key);break;
    case 'copy-invite':{
      const input=document.getElementById('invite-link');
      input.select();
      if(navigator.clipboard)navigator.clipboard.writeText(input.value).then(()=>tell('Invitation copied.'),()=>tell('Copy the selected link.'));
      else tell('Copy the selected link.');
      break;
    }
    case 'evidence-new':evidenceNew(false);break;
    case 'evidence-claim':open('Claim a skill',form('evidence-claim','',textField('Skill name','skill','','required maxlength="42"'),'Add claim'));break;
    case 'evidence-lab':evidenceNew(true);break;
    case 'evidence-detail':evidenceDetail(key);break;
    case 'evidence-filter':view.evidenceFilter=key;render(`[data-act="evidence-filter"][data-key="${key}"]`);break;
    case 'drive-edit':driveEdit(key);break;
    case 'drive-detail':driveDetail(key);break;
    case 'apply':apply('application.submit',{id:key},'Application submitted.');break;
    case 'appeal-new':open('Appeal eligibility',form('appeal-submit',key,textarea('Reason for appeal','note','','required minlength="8" maxlength="800"'),'Send appeal'));break;
    case 'appeal-open':viewAppeal(key);break;
    case 'application-review':reviewApplication(key);break;
    case 'slots-edit':reviewSlots();break;
    case 'sharing':apply('sharing.set',{share:!workspace.student.share},'Sharing preference saved.');break;
    case 'assessment-new':newAssessment();break;
    case 'assessment-open':showAssessment(key);break;
    case 'response-open':showResponse(key);break;
    case 'resume':printResume();break;
    case 'export':exportCsv();break;
    case 'clear-search':view.search[key]='';render('.search-input input');break;
    case 'csv-remove':
      view.lab.datasets=view.lab.datasets.filter(item=>item.name!==key);
      view.lab.result=null;
      if(workspace)render();else unavailable(new RequestError('Placement records are offline.',0));break;
    default:advanced.dispatch(name,key).catch(error=>tell(error.message));break;
  }
}

const operations={'evidence-claim':['evidence.claim','Skill claim saved.'],
  'evidence-submit':['evidence.submit','Evidence submitted for review.'],
  'evidence-review':['evidence.review','Evidence review saved.'],
  'application-review':['application.review','Application stage saved.'],
  'appeal-submit':['appeal.submit','Appeal sent to the placement team.'],
  'appeal-review':['appeal.review','Appeal resolution recorded.'],
  'assessment-create':['assessment.create','Mock drive published.'],
  'assessment-submit':['assessment.submit','Practice round submitted.'],
  'assessment-review':['assessment.review','Feedback published.']};

async function submitForm(kind,key,formData) {
  const data=Object.fromEntries(formData);
  if(kind==='create'||kind==='join') {
    const result=await request('/api/'+kind,data);
    view.setup=false;
    view.page='overview';
    history.replaceState(null,'','#overview');
    await start(result.id);
    tell(kind==='create'?'Workspace created.':'Workspace joined.');
    return;
  }
  if(kind==='search'){view.search[key]=data.query.trim();render('.search-input input');return;}
  if(kind==='plan'){view.plannerSkill=data.skill;view.duration=Number(data.duration);render();return;}
  if(['csv','expected','run-sql'].includes(kind)){await labAction(kind,data);return;}
  if(await advanced.submit(kind,key,data,formData))return;
  let result;
  let success;
  if(operations[kind]) {
    if(kind==='evidence-submit'&&!data.studentId)data.studentId=workspace.student?.id;
    if(kind==='evidence-review'&&data.expiresAt)data.expiresAt=new Date(data.expiresAt+'T23:59:59').getTime();
    if(kind==='assessment-create')data.structured=data.structured==='yes';
    if(kind==='assessment-submit'&&data.attempt) {
      data.choices=Array.from({length:30},(_,index)=>data['apt_'+index]===undefined?-1:Number(data['apt_'+index]));
      for(let index=0;index<30;index++)delete data['apt_'+index];
    }
    const [action,message]=operations[kind];
    result=await save(action,{...data,id:key});success=message;
  } else if(kind==='student-record') {
    result=await save(key?'student.update':'student.create',{...data,id:key});
    success=key?'Student record saved.':'Student added.';
  } else if(kind==='invite') {
    result=await save('invite.create',data);
  } else if(kind==='slots') {
    await save('slots.save',{slots:formData.getAll('slot').filter(Boolean).map(value=>new Date(value).getTime())});
    success='Review times saved.';
  } else if(kind==='drive-save') {
    const record={...data,id:key,deadline:new Date(data.deadline).getTime(),version:find(workspace.drives,key)?.version||0};
    if(key) {
      const {preview}=await save('drive.save',{...record,preview:true});
      pendingRules=record;
      open('Review eligibility changes',`<p>Confirm what will change under rule ${record.version+1}.</p>
        ${preview.length?table(['Student','Current decision','Proposed decision'],preview.map(row=>[esc(row.name),esc(row.before.status+' · '+reason(row.before)),esc(row.after.status+' · '+reason(row.after))]),'Proposed eligibility changes'):hint('The rule changes would not alter any current eligibility decisions.')}
        ${form('drive-confirm',key,'','Publish revised rules')}`);
      return;
    }
    await save('drive.save',record);
    success='Drive published.';
  } else if(kind==='drive-confirm') {
    if(pendingRules?.id!==key)throw Error('Open the drive and preview its rules again.');
    await save('drive.save',{...pendingRules,confirm:true});pendingRules=null;success='Revised rules published.';
  } else return;
  close();
  await openWorkspace(workspace.id);
  if(result?.invite)inviteLink(result.invite);
  if(success)tell(success);
}

async function labAction(kind,data) {
  const store=view.lab;
  if(kind==='run-sql') {
    if(store.running)return;
    store.query=data.query;
    store.running=true;
    store.result=null;
    const renderLab=()=>workspace?render():unavailable(new RequestError('Placement records are offline.',0));
    renderLab();
    const query=store.query;
    const evaluation=await runSql({query,datasets:store.datasets,expected:store.expected});
    store.running=false;
    if(store.query===query)store.result=evaluation;
    if(view.page==='lab'||!workspace)renderLab();
    return;
  }
  if(data.file.size>50000)throw Error('Use a CSV file smaller than 50 KB.');
  const parsed=parseCSV(await data.file.text());
  if(kind==='expected')store.expected=parsed;
  else {
    if(store.datasets.length>=4)throw Error('Use up to four tables.');
    if(store.datasets.some(item=>item.name.toLowerCase()===data.name.toLowerCase()))throw Error('Use a unique table name.');
    store.datasets.push({name:data.name,...parsed});
  }
  store.result=null;
  if(workspace)render();else unavailable(new RequestError('Placement records are offline.',0));
  tell(kind==='expected'?'Expected output set.':'Table added.');
}

document.addEventListener('click',event=>{
  const target=event.target.closest('[data-act]');
  if(target&&!target.disabled)action(target.dataset.act,target.dataset.key);
  if(event.target.closest('.nav'))view.menu=false;
});
document.addEventListener('change',({target})=>{
  if(target.id==='workspace-select'){
    if(target.value==='create'){view.setup=true;view.startMode='create';render();return;}
    openWorkspace(target.value).catch(error=>{tell(error.message);render();});
  }
  if(target.id==='invite-role'){
    document.getElementById('student-pick').hidden=target.value!=='student';
    document.getElementById('department-pick').hidden=target.value!=='department';
  }
});
document.addEventListener('input',({target})=>{
  if(target.name==='query'&&target.closest('[data-form="run-sql"]')){
    view.lab.query=target.value;
    if(view.lab.result){
      view.lab.result=null;target.closest('.card').querySelector('.result')?.remove();
    }
  }
});
document.addEventListener('submit',async event=>{
  const element=event.target;
  if(!element.dataset.form)return;
  event.preventDefault();
  const button=element.querySelector('[type="submit"]');
  const output=element.querySelector('.form-error');
  if(button.disabled)return;
  button.disabled=true;
  if(output)output.hidden=true;
  try{await submitForm(element.dataset.form,element.dataset.key,new FormData(element));}
  catch(error){
    if(output?.isConnected){output.hidden=false;output.textContent=error.message;}
    else tell(error.message);
  }finally{if(button.isConnected)button.disabled=false;}
});
window.addEventListener('hashchange',()=>{
  const route=location.hash.slice(1);
  if(route==='main'){document.getElementById('main')?.focus();return;}
  view.page=route;
  close();
  if(session&&workspace){render('#main');window.scrollTo(0,0);}
});
window.addEventListener('beforeinstallprompt',event=>{event.preventDefault();installRequest=event;});
window.addEventListener('appinstalled',()=>{tell('Proofline installed.');render();});
window.addEventListener('online',()=>start().catch(unavailable));
window.addEventListener('offline',()=>{if(workspace)render();});
if('serviceWorker' in navigator)navigator.serviceWorker.register('/sw.js',{updateViaCache:'none'}).catch(()=>{});
start().catch(unavailable);
