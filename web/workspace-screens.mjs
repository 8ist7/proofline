import { analytics,roadmap,schedule,outreach,scoreSummary,studentControls,departmentView,universityView } from './ps03.mjs';
import { esc,ico,localDate,act,link,badge,chip,iconBox,title,section,blank,hint,table,initial,reason,submit } from './workspace-ui.mjs';

export function greeting(session,view) {
  const joining=view.startMode==='join';
  const renderHost=document.querySelector('meta[name="proofline-auth"]')?.content==='render';
  const authLink=renderHost?(view.invite?'/auth/sign-up#invite='+encodeURIComponent(view.invite):'/auth/sign-in'):
    '/signin-with-chatgpt?return_to=%2F';
  const authLabel=renderHost?(view.invite?'Accept invitation':'Sign in'):'Continue with ChatGPT';
  return `<main class="onboarding" id="main" tabindex="-1">
    <section class="onboarding-intro">
      <a class="brand" href="/" aria-label="Proofline home"><img src="/icon-192.png" alt="" width="34" height="34">Proofline</a>
      <div class="onboarding-copy"><span class="kicker">CAMPUS PLACEMENT WORKSPACE</span><h1>Give skills the credit they deserve.</h1>
        <p>Run campus drives and make placement decisions with evidence you can review.</p>
      </div>
      <img class="welcome-art" src="/hero.webp" alt="" width="680" height="510">
    </section>
    <div class="onboarding-content"><div class="setup-card">
      ${!session ? `<div class="setup-icon">${iconBox('lock')}</div><h2>Open your workspace</h2><p>Sign in to see the placement records you have access to.</p><a class="btn primary full" href="${esc(authLink)}" target="_top">${authLabel}</a>` :
      `<div class="setup-icon">${iconBox(joining?'users':'building-2')}</div><h2>${joining?'Join a workspace':'Create your workspace'}</h2>
        <p>${joining?'Enter the invitation code from your placement coordinator.':'Start by naming your college or placement team.'}</p>
        <form class="form" data-form="${joining?'join':'create'}">
        ${joining ? `<label>Invitation code<input name="code" autocomplete="off" required maxlength="140" value="${esc(view.invite)}"></label>` :
          '<label>College or team name<input name="name" autocomplete="organization" required minlength="2" maxlength="90"></label>'}
        ${submit(joining?'Join workspace':'Create workspace')}</form>
        <div class="setup-options">${act(joining?'Create a workspace instead':'I have an invitation','setup-toggle',{variant:'text'})}
        ${session.workspaces.length?act('Back to my workspace','back-workspace',{variant:'text'}):''}</div>
        <p class="account-caption">Signed in as ${esc(session.user.name)}</p>`}
    </div></div>
  </main>`;
}

function metric(label,value,icon,color) {
  return `<article class="metric"><div class="metric-top">${iconBox(icon,color)}<span>${esc(label)}</span></div><strong>${value}</strong></article>`;
}
const studentName=(space,key)=>space.students?.find(person=>person.id===key)?.name || (space.student?.id===key?space.student.name:'Student');
const findDrive=(space,key)=>space.drives?.find(drive=>drive.id===key);
const byNewest=(a,b)=>(b.submittedAt||b.at)-(a.submittedAt||a.at);

export function overview(space) {
  if(space.role==='recruiter')return recruiter(space,{search:''});
  const admin=space.role==='officer';
  const live=space.drives.filter(item=>item.deadline>space.now);
  const pending=space.evidence.filter(item=>item.status==='Pending review');
  const hasSetup=admin && (!space.students.length || !space.drives.length);
  const first=admin&&!space.students.length?act('Add student','student-edit',{variant:'primary',icon:'plus'}):
    admin?act('Publish drive','drive-edit',{variant:'primary',icon:'plus'}):act('Submit evidence','evidence-new',{variant:'primary',icon:'plus'});
  return `${title('Overview',admin?'Review the placement work that needs your attention.':'Track your skill evidence and upcoming placement opportunities.',first)}
    <section class="overview-banner"><div><span class="kicker">${esc(space.name)}</span><h2>${hasSetup?'Set up your placement workspace':admin?'Plan your next placement drive':'Prove a skill you can use'}</h2>
    <p>${hasSetup?'Add your student roster and publish a drive with clear eligibility requirements.':admin?'Keep skill reviews, published drive rules, and student applications in one place.':'Submit a project, assignment, or assessment so an officer can verify your skills.'}</p>
    ${hasSetup ? link('Open student records','students','white','users') : admin ? link('Open drive calendar','drives','white','calendar-days') : link('Go to my evidence','evidence','white','badge-check')}</div>
    <img src="/hero.webp" alt="" width="680" height="510"></section>
    <div class="metrics">
      ${admin?metric('Students',space.students.length,'users','blue'):metric('Verified skills',space.student.skills.length,'badge-check','blue')}
      ${metric(admin?'Open drives':'Eligible drives',admin?live.length:live.filter(drive=>drive.check.status==='Eligible').length,'briefcase','lime')}
      ${metric('Evidence awaiting review',pending.length,'clock','orange')}
    </div>
    <div class="columns">
      <section class="card">${section(admin?'Review queue':'Recent evidence',link('View evidence','evidence','text'))}
      ${(admin?pending:space.evidence).length ? `<div class="list">${(admin?pending:space.evidence).slice().sort(byNewest).slice(0,4)
        .map(item=>evidenceRow(space,item)).join('')}</div>` :
        blank('No evidence to review',admin?'Student submissions will appear here.':'Your submitted projects and assessment results will appear here.',admin?'':link('Open my evidence','evidence','secondary'),'clipboard-check')}
      </section>
      <section class="card">${section('Upcoming deadlines')}
      ${live.length ? `<div class="list">${live.sort((a,b)=>a.deadline-b.deadline).slice(0,4).map(drive=>`<div class="line-item"><div class="row">${iconBox('calendar-days','blue')}<div><strong>${esc(drive.title)}</strong><small>${esc(drive.company)} · ${localDate(drive.deadline)}</small></div></div>
      ${act('View','drive-detail',{key:drive.id,compact:true})}</div>`).join('')}</div>` :
      blank('No upcoming drives',admin?'Set a deadline when you publish your first drive.':'Your college’s open drives will appear here.','','calendar-days')}
      </section>
    </div>`;
}

export function students(space,view) {
  const admin=space.role==='officer';
  if(!admin) return `${title('My profile','Review your academic record and choose what to share.',act('Print résumé','resume',{icon:'download'}))}
    <div class="columns"><section class="card">
    <div class="profile-head"><span class="avatar large">${esc(initial(space.student.name))}</span><div><h2>${esc(space.student.name)}</h2><p>${esc(space.student.branch)}</p></div></div>
    <div class="detail-list"><div><span>CGPA</span><strong>${space.student.cgpa}</strong></div><div><span>Active backlogs</span><strong>${space.student.backlogs}</strong></div></div>
    <div class="chips">${space.student.skills.map(chip).join('')||'<p class="muted">Verified skills will appear after officer review.</p>'}</div></section>
    <section class="card">${section('Recruiter sharing')}${hint(space.student.share?'Authorised recruiters in your workspace can see your name, branch, and verified skills.':'Your profile is hidden from recruiters in this workspace.')}
    ${act(space.student.share?'Withdraw sharing':'Allow sharing','sharing',{variant:space.student.share?'secondary':'primary'})}</section></div>
    ${studentControls(space)}`;
  const term=(view.search.students||'').toLowerCase();
  const people=space.students.filter(person=>`${person.name} ${person.branch}`.toLowerCase().includes(term));
  return `${title('Students','Manage academic records and link students to their own accounts.',act('Add student','student-edit',{variant:'primary',icon:'plus'}))}
    <section class="card">
    ${space.students.length ? `${search('students','Search by name or branch',view.search.students)}
      ${people.length ? table(['Student','CGPA','Active backlogs','Verified skills','Account',''],people.map(person=>[
        `<strong>${esc(person.name)}</strong><small class="cell-secondary">${esc(person.branch)}</small>`,person.cgpa,person.backlogs,
        person.skills.length,`${badge(person.linked?'Linked':'Not linked')}`,act('Open record','student-edit',{key:person.id,compact:true})
      ]),'Student records') : blank('No matches','Search for another student or branch.','','search')}`
      : blank('Add your first student','A student record needs a name, branch, CGPA, and active backlog count.',act('Add student','student-edit',{variant:'primary',icon:'plus'}),'graduation-cap')}
    </section>`;
}

function search(page,placeholder,value='') {
  return `<form data-form="search" data-key="${page}" class="search-form">
    <label class="search-input">${ico('search')}<input type="search" name="query" aria-label="${esc(placeholder)}" placeholder="${esc(placeholder)}" value="${esc(value)}"></label>
    <button type="submit" class="btn secondary">Search</button>
    ${value ? act('Clear','clear-search',{key:page,variant:'text'}) : ''}</form>`;
}
function evidenceRow(space,item) {
  return `<div class="line-item"><div class="row">${iconBox('badge-check','blue')}<div><strong>${esc(item.title)}</strong><small>${space.role==='officer'?esc(studentName(space,item.studentId))+' · ':''}${esc(item.skill)} · ${esc(item.kind)}</small></div></div>
    <div class="row side">${badge(item.level||item.status)}${act('Open','evidence-detail',{key:item.id,compact:true})}</div></div>`;
}
export function evidence(space,view) {
  const pending=space.evidence.filter(item=>item.status==='Pending review');
  const filtered=space.evidence.filter(item=>view.evidenceFilter==='all'||item.status===view.evidenceFilter);
  return `${title('Skill evidence',space.role==='officer'?'Review the work behind each skill before approving it.':'Track projects, certificates, and assessments you’ve submitted.',act('Submit evidence','evidence-new',{variant:'primary',icon:'plus',disabled:space.role==='officer'&&!space.students.length}))}
    <section class="card">${section(space.role==='officer'?'Evidence queue':'My submissions',badge(`${pending.length} pending`))}
    <div class="filters">
    ${space.role==='student'?act('Claim a skill','evidence-claim',{compact:true}):''}
    ${['all','Pending review','Approved','Returned','Claimed','Expired'].map(option=>act(option==='all'?'All':option,'evidence-filter',{key:option,variant:view.evidenceFilter===option?'selected':'secondary',compact:true})).join('')}</div>
    ${filtered.length?`<div class="list">${filtered.slice().sort(byNewest).map(item=>evidenceRow(space,item)).join('')}</div>`:
      blank('No matching evidence',space.role==='officer'&&!space.students.length?'Add a student record before submitting evidence for review.':'New submissions and review decisions will appear here.',
        space.role==='officer'&&!space.students.length?link('Open students','students','secondary'):'','clipboard-check')}
    </section>`;
}

export function drives(space) {
  const admin=space.role==='officer';
  return `${title('Campus drives',admin?'Publish opportunities and manage the application pipeline.':'Check deadlines and see what each application requires.',admin?act('Publish drive','drive-edit',{variant:'primary',icon:'plus'}):link('Deadline planner','planner','secondary','calendar-check'))}
    ${space.drives.length ? `<div class="drive-grid">${space.drives.slice().sort((a,b)=>a.deadline-b.deadline).map(drive=>`<article class="card drive">
      <div class="row top">${iconBox('briefcase','blue')}${badge(admin?(drive.deadline>space.now?'Open':'Closed'):drive.check.status)}</div>
      <div><p class="kicker">${esc(drive.company)}</p><h2>${esc(drive.title)}</h2></div>
      <p class="muted">${ico('clock')} ${localDate(drive.deadline)}</p>
      <div class="chips">${drive.skills.map(chip).join('')||chip('Academic requirements')}</div>
      ${act(admin?'Manage drive':'Check eligibility','drive-detail',{key:drive.id,icon:'clipboard-list'})}
    </article>`).join('')}</div>` :
    `<section class="card">${blank('No published drives',admin?'Add a real opportunity with a closing date and eligibility rules.':'Your placement officer hasn’t published any drives yet.',admin?act('Publish drive','drive-edit',{variant:'primary',icon:'plus'}):'','briefcase')}</section>`}
    <section class="card spaced">${section('Applications')}
    ${space.applications.length?table([admin?'Student':'Role',admin?'Opportunity':'Company','Applied','Status',''],space.applications.slice().sort(byNewest).map(item=>{
      const drive=findDrive(space,item.driveId);
      return [esc(admin?studentName(space,item.studentId):drive?.title),esc(admin?drive?.title:drive?.company),
        localDate(item.at),badge(item.status),admin?act('Review','application-review',{key:item.id,compact:true}):''];
    }),'Applications'):blank('No applications yet','Applications will appear once an eligible student submits one.','','clipboard-list')}</section>`;
}

export function planner(space,view) {
  const slots=space.reviewSlots.filter(slot=>slot>=space.now).sort((a,b)=>a-b);
  const admin=space.role==='officer';
  if(admin) {
    const pend=space.evidence.filter(item=>item.status==='Pending review').slice().sort((a,b)=>a.submittedAt-b.submittedAt);
    const queue=pend.map(item=>{
      const person=space.students.find(row=>row.id===item.studentId);
      const deadlines=space.drives.filter(drive=>drive.deadline>space.now && person.cgpa>=drive.cgpa && person.backlogs<=drive.backlogs &&
        drive.skills.filter(skill=>!person.skills.some(held=>skill.toLowerCase()===held.toLowerCase())).length===1 &&
        drive.skills.some(skill=>skill.toLowerCase()===item.skill.toLowerCase()&&!person.skills.some(held=>skill.toLowerCase()===held.toLowerCase())))
        .map(drive=>drive.deadline);
      return {name:person.name,skill:item.skill,time:Math.min(...deadlines),key:item.id};
    });
    const priority=queue.slice().sort((a,b)=>a.time-b.time);
    return `${title('Review planner','Set review times and see which pending submissions are tied to a deadline.',act('Manage review times','slots-edit',{variant:'primary',icon:'calendar-days'}))}
    <div class="columns"><section class="card">${section('Evidence by nearest deadline')}
    ${priority.length?table(['Student','Skill','Nearest applicable deadline',''],priority.map(item=>[esc(item.name),esc(item.skill),Number.isFinite(item.time)?localDate(item.time):'None',
      act('Review','evidence-detail',{key:item.key,compact:true})]),'Deadline-prioritized evidence'):blank('No evidence waiting','Once students submit work, review priorities will appear here.','','clock')}
    </section><section class="card">${section('Upcoming review times')}
    ${slots.length?`<ul class="bullets">${slots.map(slot=>`<li>${localDate(slot)}</li>`).join('')}</ul>`:blank('No review times','Set real review times to show students when they could receive a decision.','','calendar-days')}</section></div>`;
  }
  const candidates=[...new Set(space.drives.filter(drive=>drive.check.status==='Needs evidence').flatMap(drive=>drive.check.missing))];
  const skill=candidates.includes(view.plannerSkill)?view.plannerSkill : candidates[0];
  const duration=view.duration||30;
  const completion=space.now+duration*60000;
  const review=slots.find(slot=>slot>=completion);
  const matches=space.drives.filter(drive=>drive.check.status==='Needs evidence'&&drive.check.missing.length===1&&drive.check.missing[0]===skill);
  return `${title('Deadline planner','See which drives could become reachable if a placement officer approves new evidence.')}
    <div class="columns"><section class="card">${section('Plan an assessment')}
      ${candidates.length ? `<form class="form" data-form="plan"><label>Skill<select name="skill">${candidates.map(value=>`<option${value===skill?' selected':''}>${esc(value)}</option>`).join('')}</select></label>
      <label>Time to finish, in minutes<input type="number" name="duration" min="1" max="1440" required value="${duration}"></label>${submit('Update plan')}</form>` :
      blank('No current skill gaps','Drive requirements and verified skills determine the gaps shown here.','','badge-check')}</section>
    <section class="card">${section('Potential opportunities')}
      ${skill ? hint(review?`Earliest review is ${localDate(review)}. This assumes the officer approves your evidence.`:'There are no scheduled review times after your estimated completion.') : ''}
      ${matches.length ? `<div class="list">${matches.map(drive=>`<div class="line-item"><div><strong>${esc(drive.title)}</strong><small>${localDate(drive.deadline)}</small></div>
        ${badge(review&&review<drive.deadline?'Potentially reachable':'Deadline at risk')}</div>`).join('')}</div>`
        : blank('No drives unlocked by one skill','Drives that need several skills will remain listed in Campus drives.','','calendar-check')}
    </section></div>`;
}

export function assessments(space) {
  const admin=space.role==='officer';
  return `${title('Mock drives',admin?'Publish practice rounds and return actionable feedback.':'Practise with prompts from your placement team.',admin?`<div class="actions">${act('Question bank','bank-open',{icon:'clipboard-list'})}${act('Create mock drive','assessment-new',{variant:'primary',icon:'plus'})}</div>`:'')}
    <div class="columns"><section class="card">${section('Published practice rounds')}
    ${space.assessments.length?`<div class="list">${space.assessments.map(item=>`<div class="line-item"><div class="row">${iconBox('clipboard-list')}<div><strong>${esc(item.name)}</strong><small>Aptitude, coding, and interview</small></div></div>
      ${act(admin?'View prompts':'Open practice','assessment-open',{key:item.id,compact:true})}</div>`).join('')}</div>`:
      blank('No mock drives yet',admin?'Write the three prompts to open a new practice round.':'Practice rounds will appear when your placement officer publishes one.','','clipboard-list')}
    </section><section class="card">${section(admin?'Responses':'My results')}
    ${space.responses.length?`<div class="list">${space.responses.slice().sort(byNewest).map(item=>`<div class="line-item"><div><strong>${esc(space.assessments.find(a=>a.id===item.assessmentId)?.name)}</strong>
      <small>${admin?esc(studentName(space,item.studentId))+' · ':''}${scoreSummary(item)}</small></div>
      <div class="row side">${badge(item.status)}${act('Open','response-open',{key:item.id,compact:true})}</div></div>`).join('')}</div>`:
      blank('No submissions yet','Completed practice rounds and feedback will appear here.','','clipboard-check')}</section></div>`;
}

export function lab(view,space) {
  const result=view.lab.result;
  return `${title('SQL practice lab','Test a query against CSV files from your own project.')}
    <div class="columns lab-columns"><section class="card">${section('Query workspace')}
    <form class="form" data-form="run-sql"><label>Read-only SQLite query<textarea class="sql" name="query" rows="8" maxlength="5500" required spellcheck="false" placeholder="SELECT …">${esc(view.lab.query)}</textarea></label>
    ${submit(view.lab.running?'Running query…':'Run query')}</form>
    ${result ? `<div class="result">${result.error?hint(result.error,'error'):
      `${hint(result.match===true?'Result matches the supplied expected output.':result.match===false?'Result differs from the supplied expected output.':`${result.rows.length} result rows.`)}
      ${result.rows.length?table(result.columns,result.rows.slice(0,50).map(row=>row.map(esc)),'SQL output'):'<p class="muted">The query returned no rows.</p>'}
      ${result.rows.length>50?'<p class="muted">Showing the first 50 rows.</p>':''}
      ${space?act('Submit query as evidence','evidence-lab',{icon:'send',disabled:space.role==='officer'&&!space.students.length}):''}`}</div>` : ''}
    </section><section class="card">${section('Project datasets')}
    <form class="form" data-form="csv"><label>Table name<input name="name" maxlength="35" required pattern="[A-Za-z][A-Za-z0-9_]{0,34}"></label>
    <label>CSV file<input name="file" type="file" accept=".csv,text/csv" required></label>${submit('Add table')}</form>
    ${view.lab.datasets.length ? `<div class="list">${view.lab.datasets.map(item=>`<div class="line-item"><div><strong>${esc(item.name)}</strong><small>${item.rows.length} rows · ${item.columns.map(esc).join(', ')}</small></div>
      ${act('Remove','csv-remove',{key:item.name,variant:'text',compact:true})}</div>`).join('')}</div>`:'<p class="muted spaced-small">Add a CSV available on this device. The file stays in the lab while this tab is open.</p>'}
    <hr><form class="form" data-form="expected"><label>Expected output CSV, optional<input name="file" type="file" accept=".csv,text/csv" required></label>${submit('Set expected output')}</form>
    ${view.lab.expected?`<p class="muted spaced-small">Expected output set · ${view.lab.expected.rows.length} rows</p>`:''}</section></div>`;
}

export function operations(space) {
  return `${title('Workspace settings','Manage invitations, appeals, and placement activity.',act('Create invitation','invite-new',{variant:'primary',icon:'users'}))}
    <div class="columns"><section class="card">${section('Invitations',badge(`${space.invitationCount} active`))}
    <p class="muted">Invite a student, placement officer, or recruiter by their account email. Invitations expire after seven days.</p>
    <div class="spaced-small">${act('Create invitation','invite-new',{icon:'plus'})}</div>
    <hr>${section('Exports',act('Download CSV','export',{icon:'download'}))}<p class="muted">Export current student results, evidence counts, and placement outcomes.</p>
    </section><section class="card">${section('Eligibility appeals')}
    ${space.appeals.length?`<div class="list">${space.appeals.slice().sort(byNewest).map(item=>`<div class="line-item"><div>
      <strong>${esc(studentName(space,item.studentId))}</strong><small>${esc(findDrive(space,item.driveId)?.title)} · Rule ${item.version}</small></div><div class="row side">${badge(item.status)}
      ${act('Open','appeal-open',{key:item.id,compact:true})}</div></div>`).join('')}</div>`:
      blank('No appeals to review','Students can raise an appeal from a drive’s eligibility screen.','','circle-alert')}</section></div>
    <section class="card spaced">${section('Recruiter feedback')}
      ${space.intelligence.recruiterFeedback.length?`<div class="list">${space.intelligence.recruiterFeedback.slice().reverse().map(item=>
        `<div class="line-item"><div><strong>${esc(item.name)}</strong><small>${esc(item.kind)} · ${esc(item.by)}</small></div>
        <div class="row side">${badge(item.status)}${act('Open','recruiter-note',{key:item.id,compact:true})}</div></div>`).join('')}</div>`:
        blank('No recruiter feedback','Recruiter shortlist requests and observations will appear here.','','users')}</section>
    <section class="card spaced">${section('Activity log',act('Verify integrity','audit-check',{icon:'shield-check'}))}
      ${space.audit.length?table(['Time','Action','By','Details'],space.audit.slice().sort(byNewest).slice(0,60).map(item=>[localDate(item.at),esc(item.name),esc(item.actor),esc(item.detail)]),'Workspace activity') : ''}</section>`;
}

export function recruiter(space,view) {
  const term=(view.search?.recruiter||'').toLowerCase();
  const candidates=space.candidates.filter(candidate=>!term||candidate.skills.some(skill=>skill.toLowerCase().includes(term)));
  return `${title('Find candidates','Search consented profiles by their officer-verified skills.',act('Share job requirements','job-new',{variant:'primary',icon:'plus'}))}
    <section class="card">${section('Shared student profiles')}${search('recruiter','Search a verified skill',view.search?.recruiter)}
      ${candidates.length ? table(['Student','Branch','Verified skills',''],candidates.map(person=>[`<strong>${esc(person.name)}</strong>`,esc(person.branch),
      `<div class="chips">${person.skills.map(skill=>chip(skill+(term&&skill.toLowerCase().includes(term)?' · matched':''))).join('')||'—'}</div>`,
      act('Share feedback','recruiter-feedback',{key:person.id,compact:true})]),'Shared student profiles'):
      blank('No matching profiles','Students appear after they allow recruiter sharing.','','search')}</section>`;
}

export const nav={
  officer:[['overview','Overview','layout-grid'],['students','Students','graduation-cap'],['evidence','Skill evidence','badge-check'],['drives','Campus drives','briefcase'],['planner','Review planner','calendar-check'],['mock','Mock drives','clipboard-list'],['analytics','Intelligence','activity'],['calendar','Placement calendar','calendar-days'],['outreach','Employer outreach','send'],['lab','SQL lab','terminal'],['settings','Settings','settings']],
  student:[['overview','Overview','layout-grid'],['students','My profile','user-round'],['evidence','My evidence','badge-check'],['drives','Campus drives','briefcase'],['planner','Deadline planner','calendar-check'],['mock','Mock drives','clipboard-list'],['learning','Learning path','activity'],['calendar','Placement calendar','calendar-days'],['lab','SQL lab','terminal']],
  recruiter:[['overview','Find candidates','search']],
  department:[['department','Department outcomes','graduation-cap']],
  university:[['university','College outcomes','activity']]
};
export const screens={overview,students,evidence,drives,planner,mock:assessments,lab,settings:operations,analytics,learning:roadmap,calendar:schedule,outreach,department:departmentView,university:universityView};
