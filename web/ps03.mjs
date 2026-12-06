import {esc,ico,localDate,localInput,act,link,badge,chip,title,section,blank,hint,table,reason} from './workspace-ui.mjs';

const percent=value=>value===null||value===undefined?'—':Math.round(value*100)+'%';
const integer=value=>new Intl.NumberFormat(undefined,{maximumFractionDigits:1}).format(value);
const dateOnly=value=>value?new Intl.DateTimeFormat(undefined,{dateStyle:'medium'}).format(new Date(value)):'—';
const stages=['Campus visit','Aptitude test','Coding test','Interview','Offer discussion'];
const count=value=>value===undefined||value===null?'—':integer(value);
const lookup=(items,key)=>items?.find(item=>item.id===key);

function scoreCard(label,value,glyph) {
  return `<article class="metric"><div class="metric-top">${ico(glyph)}${esc(label)}</div><strong>${esc(value)}</strong></article>`;
}

export function analytics(space) {
  const {reports,forecast,jobs}=space.intelligence;
  const trend=report=>report.trend===null?'—':(report.trend>0?'+':'')+Math.round(report.trend*100)+' pp';
  const studentName=id=>lookup(space.students,id)?.name||'Student';
  return `${title('Placement intelligence','Review skill demand, student progress, and placement outcomes.',
    '<div class="actions">'+act('Scan a job description','job-new',{variant:'primary',icon:'plus'})+
    act('PDF / Excel reports','report-menu',{icon:'download'})+'</div>')}
    <div class="metrics metrics-many">
    ${scoreCard('Placement rate',percent(reports.placementRate),'briefcase')}
    ${scoreCard('Verified skill coverage',percent(reports.verifiedCoverage),'badge-check')}
    ${scoreCard('Skill-gap closure',percent(reports.gapClosure),'activity')}
    ${scoreCard('Shortlist-to-offer',percent(reports.shortlistOfferRatio),'clipboard-check')}
    ${scoreCard('Days to shortlist',count(reports.meanDaysToShortlist),'clock')}
    ${scoreCard('Offers',reports.offers,'check-check')}
    ${scoreCard('Employers who replied',reports.respondingEmployers,'send')}
    </div>
    <div class="columns">
    <section class="card">${section('Skill-demand monitor',badge(reports.recentJobs+' recent postings'))}
    ${reports.gap.length?table(['Skill','Recent job postings','Verified','Still need proof','Demand change'],reports.gap.map(row=>[
      `<strong>${esc(row.skill)}</strong>`,row.demand,row.coverage,row.needs,esc(trend(row))
    ]),'Skill demand versus verified cohort skills'):blank('Add job descriptions','The skill profiler extracts requirements from the jobs your placement team records.','','search')}
    ${jobs.length?`<details class="spaced-small"><summary>Job description sources</summary><div class="list">${jobs.slice().reverse().map(job=>`<div class="line-item"><div><strong>${esc(job.role)}</strong>
      <small>${esc(job.company)} · ${dateOnly(job.at)} · ${esc(job.skills.join(', '))}</small></div>
      ${act('Open','job-detail',{key:job.id,compact:true})}</div>`).join('')}</div></details>`:''}
    </section>
    <section class="card">${section('Placement forecast',badge(forecast.count+' historical students'))}
    ${forecast.rate===null?hint(forecast.method):`<p class="big-value">${percent(forecast.rate)}</p><p class="muted">${esc(forecast.method)}</p>`}
    ${forecast.coaching.length?`<h3 class="spaced-small">Coaching review queue</h3><div class="list">${forecast.coaching.map(row=>`<div class="line-item"><div><strong>${esc(studentName(row.studentId))}</strong>
      <small>${esc(row.reasons.join(' · '))} · ${row.cohort} comparable historical students</small></div><div class="row side">${badge(row.review)}
      ${act('Review','risk-review',{key:row.studentId,compact:true})}</div></div>`).join('')}</div>`:''}
    </section></div>
    <section class="card spaced">${section('Skill gaps by branch')}
    ${reports.gap.length&&reports.branches.length?table(['Skill',...reports.branches],reports.gap.map(row=>[
      esc(row.skill),...row.byBranch.map(group=>`<span class="heat-cell ${group.needs===0?'good':group.needs/group.total>=.5?'high':'medium'}">${group.needs}/${group.total} need proof</span>`)
    ]),'Cohort skill-gap heatmap'):blank('Skill heatmap awaits evidence','Add student records and roles that specify skills.','','chart-no-axes-combined')}
    <p class="muted spaced-small">Verified evidence reviews over 30 days: ${reports.recentApprovals}. Earlier reviews: ${reports.previousApprovals}.</p>
    ${reports.weakTopics.length?`<div class="chips spaced-small">${reports.weakTopics.slice(0,6).map(([topic,misses])=>chip(topic+' · '+misses+' missed')).join('')}</div>`:''}</section>
    <section class="card spaced">${section('Fairness review')}
    ${reports.fairness.length?table(['Dimension','Group','Applicants','Shortlisted','Impact ratio','Review'],reports.fairness.map(row=>[
      esc(row.dimension),esc(row.name),row.total,row.passed,percent(row.ratio),row.flag?badge('Review disparity'):badge('Monitor')
    ]),'Shortlist selection-rate comparisons'):blank('Small groups are suppressed','Groups need at least five applicants. Optional categories use student consent.','','shield-check')}
    <p class="muted spaced-small">Rates below 80% of the highest reportable peer group are flagged for officer review.</p></section>`;
}

export function roadmap(space) {
  const plan=space.intelligence.learning;
  return `${title('Learning path','Build the proof that your target roles require.',
    '<div class="actions">'+act('Draft practice plan','learning-draft',{icon:'activity',disabled:!plan.tasks.length&&!plan.practice.length})+
    link('Open SQL lab','lab','secondary','terminal')+'</div>')}
    <div class="columns"><section class="card">${section('Recommended practice',badge(plan.tasks.length+' skill gaps'))}
    ${plan.tasks.length?plan.tasks.map(task=>`<article class="task-card"><div class="row">${chip(task.skill)}${task.due?badge('Due '+dateOnly(task.due)):''}</div>
      <h3>${esc(task.skill)} evidence</h3><p class="muted">${esc(task.source)}</p><p>${esc(task.instruction)}</p>
      ${act('Submit proof for this task','learning-proof',{key:task.skill,icon:'badge-check'})}</article>`).join(''):
      blank('No open skill gaps','The plan combines published drive requirements with your latest reviewed mock drive.','','badge-check')}
    ${plan.practice.length?`<h3 class="spaced-small">Practise after ${esc(plan.assessment||'your mock drive')}</h3>
      <ul class="bullets">${plan.practice.map(item=>`<li><strong>${esc(item.topic)}</strong> · ${esc(item.instruction)}</li>`).join('')}</ul>`:''}
    </section><section class="card">${section('Target roles')}
    ${plan.options.length?`<div class="list">${plan.options.map(item=>`<div class="line-item"><div><strong>${esc(item.name)}</strong>
      <small>${esc(item.company)} · ${esc(reason(item))}</small></div>${act('Open','drive-detail',{key:item.id,compact:true})}</div>`).join('')}</div>`:
      blank('Awaiting published drives','Your target roles appear when a drive is published.','','briefcase')}</section></div>`;
}

export function schedule(space) {
  const admin=space.role==='officer';
  const events=space.intelligence.calendar.slice().sort((a,b)=>a.start-b.start);
  return `${title('Placement calendar','Coordinate visits, tests, interviews, and offers in one schedule.',
    admin?act('Find an available slot','calendar-edit',{variant:'primary',icon:'calendar-check'}):'')}
    <section class="card">${section('Scheduled events')}
    ${events.length?table(['Date and time','Company','Role','Stage',...(admin?['Student','']:[])],events.map(item=>[
      `${localDate(item.start)}<small class="cell-secondary">Ends ${localDate(item.end)}</small>`,esc(item.company),esc(item.title),badge(item.stage),
      ...(admin?[esc(lookup(space.students,item.studentId)?.name||'All applicable students'),
        act('Cancel','calendar-cancel',{key:item.id,compact:true})]:[])
    ]),'Placement calendar'):blank('No events scheduled','Your placement officer can propose a slot using a preferred time or date from an employer email.','','calendar-days')}
    </section>`;
}

export function outreach(space) {
  const data=space.intelligence;
  return `${title('Employer outreach','Prepare employer invitations, confirm delivery, and record replies.',
    act('Prepare campaign','campaign-new',{variant:'primary',icon:'send',disabled:!data.employers.length}))}
    <div class="columns"><section class="card">${section('Company contacts',act('Add company','employer-new',{icon:'plus'}))}
    ${data.employers.length?table(['Company','Contact email'],data.employers.map(item=>[esc(item.name),esc(item.email)]),'Employer contacts'):
      blank('No employer contacts','Add a company contact to prepare outreach.','','building-2')}</section>
    <section class="card">${section('Mail campaigns')}
    ${data.campaigns.length?`<div class="list">${data.campaigns.slice().reverse().map(item=>`<div class="line-item"><div><strong>${esc(item.subject)}</strong>
      <small>${item.targets.length} contacts · ${item.targets.filter(target=>target.reply).length} replies</small></div><div class="row side">${badge(item.status)}
      ${act('Open','campaign-open',{key:item.id,compact:true})}</div></div>`).join('')}</div>`:
      blank('No campaigns','Prepare an invitation with a reviewed recipient list.','','send')}
    ${!space.capabilities?.mail?hint('Email sending requires an outbound provider. Draft export and reply tracking are available.'):''}</section></div>`;
}

export function studentControls(space) {
  const data=space.intelligence;
  return `<section class="card spaced">${section('Skill sources')}
      <div class="actions">${act('Import public GitHub repository','source-github',{icon:'folder-git-2'})}
      ${act('Import LeetCode export','source-leetcode',{icon:'download'})}</div>
      ${data.sources.length?`<div class="list">${data.sources.map(source=>`<div class="line-item"><div><strong>${esc(source.name)}</strong>
      <small>${dateOnly(source.at)} · ${esc(source.summary)}</small></div>${act('Withdraw','source-revoke',{key:source.id,compact:true})}</div>`).join('')}</div>`:
        '<p class="muted spaced-small">An import can suggest a skill. An officer reviews each suggestion before it counts toward eligibility.</p>'}
    </section><section class="card spaced">${section('Privacy and my records')}
    <div class="actions">${act('Fairness data preferences','fairness-edit',{icon:'shield-check'})}${act('Download my records','privacy-export',{icon:'download'})}</div>
    <p class="muted spaced-small">Optional fairness information appears only in aggregate reports and stays separate from placement decisions.</p></section>`;
}

export function departmentView(space) {
  return `${title(space.department,'Review verified skills and recorded outcomes for your department.')}
    <section class="card">${section('Department records')}
    ${space.students.length?table(['Student','Verified skills','Career outcome'],space.students.map(person=>[
      esc(person.name),esc(person.skills.join(', ')||'—'),esc(person.outcome||'Unrecorded')
    ]),'Authorised department outcomes'):blank('No department records','Your college needs to add student records.','','graduation-cap')}</section>`;
}

export function universityView(space) {
  const report=space.intelligence.reports;
  return `${title(space.name,'Review aggregate placement outcomes for this college. Switch workspaces to see another authorised college.',act('Export outcomes','report-menu',{icon:'download'}))}
    <div class="metrics metrics-many">
    ${scoreCard('Students',report.totals,'users')}
    ${scoreCard('Placement rate',percent(report.placementRate),'briefcase')}
    ${scoreCard('Verified skill coverage',percent(report.verifiedCoverage),'badge-check')}
    </div>
    <section class="card">${section('Branch outcomes')}
    ${report.branchesSummary.length?table(['Branch','Students','Placed','Higher studies'],
      report.branchesSummary.map(item=>[esc(item.branch),item.total,item.placed,item.higherStudies]),'Aggregate outcomes'):
      blank('No outcomes recorded','Aggregate data will appear once the college records outcomes.','','activity')}</section>`;
}

export function scoreSummary(item) {
  if(!item.structured)return item.scores?Object.values(item.scores).reduce((sum,value)=>sum+value,0)+'/30':'Submitted';
  if(!item.scores)return 'Aptitude '+item.aptitude.score+'/30 · awaiting review';
  return (item.aptitude.score+item.scores.coding1+item.scores.coding2+item.scores.interview)+'/60';
}

function safeName(name){return name.replace(/[^a-z0-9_-]/gi,'-').slice(0,50);}
function download(name,content,type) {
  const url=URL.createObjectURL(new Blob([content],{type}));
  const a=document.createElement('a');
  a.href=url;a.download=name;a.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}

function exportReport(space,kind) {
  const report=space.intelligence.reports;
  const summary=[
    ['Institution',space.name],['Students',report.totals],['Students applied',report.participants],['Offers',report.offers],
    ['Placement rate',percent(report.placementRate)],['Median offered salary (INR)',report.medianSalary??'Not recorded'],
    ['Higher studies',report.higherStudies],['Verified skill coverage',percent(report.verifiedCoverage)],['Recent evidence approvals',report.recentApprovals],
    ['Earlier evidence approvals',report.previousApprovals],['Shortlist-to-offer ratio',percent(report.shortlistOfferRatio)],['Mean days to shortlist',count(report.meanDaysToShortlist)]
  ];
  const branches=[['Branch','Students','Placed','Higher studies'],...report.branchesSummary.map(row=>[row.branch,row.total,row.placed,row.higherStudies])];
  if(kind==='excel'){
    const cells=rows=>rows.map(row=>'<Row>'+row.map(value=>`<Cell><Data ss:Type="${typeof value==='number'?'Number':'String'}">${esc(value)}</Data></Cell>`).join('')+'</Row>').join('');
    const doc=`<?xml version="1.0" encoding="UTF-8"?><?mso-application progid="Excel.Sheet"?>
      <Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
      <Worksheet ss:Name="Institution Summary"><Table>${cells([['Outcome metric','Value'],...summary])}</Table></Worksheet>
      <Worksheet ss:Name="Branch Outcomes"><Table>${cells(branches)}</Table></Worksheet></Workbook>`;
    download('proofline-accreditation.xml',doc,'application/vnd.ms-excel;charset=utf-8');
  } else {
    const sheet=document.createElement('div');sheet.className='print-sheet';
    sheet.innerHTML=`<h1>Placement and career outcomes</h1><p>Accreditation reporting worksheet · ${esc(space.name)}</p>
      ${table(['Outcome metric','Value'],summary.map(row=>row.map(esc)),'Institution summary')}
      ${table(branches[0],branches.slice(1).map(row=>row.map(esc)),'Branch outcomes')}`;
    document.body.append(sheet);window.print();sheet.remove();
  }
}

export function expandedUI({getSpace,save,open,close,refresh,tell,form,textField,textarea,evidenceNew}) {
  const option=(value,label=value,current='')=>`<option value="${esc(value)}" ${value===current?'selected':''}>${esc(label)}</option>`;
  const select=(label,name,options)=>`<label>${esc(label)}<select name="${name}">${options.join('')}</select></label>`;
  const wrap=(titleText,kind,key,fields,label)=>open(titleText,form(kind,key,fields,label));
  const finish=async(action,data,message)=>{
    const result=await save(action,data);
    close();
    await refresh();
    if(message)tell(message);
    return result;
  };

  function campaignDetails(key) {
    const space=getSpace();
    const campaign=lookup(space.intelligence.campaigns,key);
    if(!campaign)return;
    open(campaign.subject,`${badge(campaign.status)}<div class="prose-box">${esc(campaign.message)}</div>
      <div class="list">${campaign.targets.map(target=>`<div class="line-item"><div><strong>${esc(target.name)}</strong><small>${esc(target.email)}</small>
      ${target.reply?`<small>${esc(target.reply)}</small>`:''}</div>${act('Record reply','campaign-reply',{key:campaign.id+'|'+target.key,compact:true})}</div>`).join('')}</div>
      <div class="actions">${act('Export drafts','campaign-export',{key,icon:'download'})}
      ${space.capabilities.mail&&campaign.status==='Draft'?act('Review and send','campaign-confirm',{key,variant:'primary',icon:'send'}):''}</div>
      ${campaign.status==='Sending'?hint('Delivery is awaiting confirmation. Check the mail provider for this campaign before resending.'):''}`);
  }

  async function dispatch(name,key) {
    const space=getSpace();
    if(!space)return false;
    const intel=space.intelligence;
    if(name==='job-new') {
      wrap('Scan a job description','job-capture','',
        textField('Company','company','','required maxlength="90"')+textField('Target role','role','','required maxlength="90"')+
        textField('Posting link','link','','type="url" maxlength="400"')+
        textField('Posting date','posted','','type="date"')+textarea('Job description','description','','required maxlength="3500"')+
        textField('Additional skills (comma separated)','skills','','maxlength="620"'),'Scan and save skills');
    } else if(name==='job-detail') {
      const job=lookup(intel.jobs,key);
      if(job)open(job.role,`<p class="muted">${esc(job.company)} · ${dateOnly(job.at)}</p><div class="chips">${job.skills.map(chip).join('')}</div>
        <div class="prose-box">${esc(job.description)}</div>${job.link?`<a class="reference" href="${esc(job.link)}" rel="noopener noreferrer" target="_blank">Open posting</a>`:''}
        ${space.role==='officer'?form('job-archive',key,'','Archive description'):''}`);
    } else if(name==='recruiter-feedback') {
      wrap('Share recruiter feedback','recruiter-feedback',key,
        select('Type','kind',['Request shortlist review','Share feedback'].map(value=>option(value)))+
        select('Drive (optional)','driveId',[option('','General feedback'),...space.drives.map(drive=>option(drive.id,drive.title))])+
        textarea('Notes for the placement officer','note','','required maxlength="700"'),'Submit for officer review');
    } else if(name==='recruiter-note') {
      const item=lookup(intel.recruiterFeedback,key);
      if(item)open(item.kind,`<p>${esc(item.name)} · ${esc(item.by)}</p><div class="prose-box">${esc(item.note)}</div>
        ${item.status==='Reviewed'?'<p>'+esc(item.resolution)+'</p>':form('recruiter-resolve',key,textarea('Officer notes','note','','required maxlength="500"'),'Record review')}`);
    } else if(name==='risk-review') {
      wrap('Review coaching suggestion','risk-review',key,
        select('Override or confirm','decision',['Assign mentor','Dismiss'].map(value=>option(value)))+
        textarea('Officer notes','note','','required maxlength="300"'),'Record coaching review');
    } else if(name==='learning-draft') {
      const result=await save('learning.model',{});
      open('Practice plan draft',`<p class="muted">Source · ${esc(result.provider)}</p><div class="prose-box">${esc(result.draft)}</div>
        ${hint('Use the tasks to produce evidence for officer review.')}`);
    } else if(name==='learning-proof') {
      const learning=intel.learning.tasks.find(item=>item.skill===key);
      if(learning)evidenceNew(false,{skill:learning.skill,title:learning.skill+' practice',kind:learning.kind,
        details:'Task: '+learning.instruction+'\n\nMy result: '});
    } else if(name==='bank-open') {
      const lines=intel.bank.map(q=>[q.prompt,...q.choices,q.answer+1,q.topic].join(' | ')).join('\n');
      wrap('Aptitude question bank','bank-save','',
        hint('Use one row per question. Separate the question, four choices, correct choice number (1–4), and topic with a vertical bar. Remaining questions are generated from the built-in practice syllabus.')+
        textarea('Questions','questions',lines,'maxlength="11000"'),'Save question bank');
    } else if(name==='interview-suggest') {
      const draftForm=document.querySelector('[data-form="assessment-create"]');
      if(!draftForm)return true;
      const role=draftForm.elements.role.value;
      if(!role.trim()) {draftForm.elements.role.focus();tell('Enter the target role first.');return true;}
      const {draft,provider}=await save('interview.model',{role,skills:draftForm.elements.skills.value});
      if(draftForm.isConnected)draftForm.elements.interview.value=draft;
      tell((provider||'Role templates')+' drafted questions for officer review.');
    } else if(name==='source-github' || name==='source-leetcode') {
      const git=name==='source-github';
      wrap(git?'Import public GitHub evidence':'Import LeetCode evidence',name,'',
        hint(git?'Imports public repository metadata and observed languages through a read-only connection.':
          'Choose your JSON export. Proofline keeps a summary of accepted work.')+
        textField(git?'Public repository URL':'Optional LeetCode profile URL','url','',`type="url" maxlength="300" ${git?'required':''}`)+
        (!git?'<label>LeetCode JSON export<input name="file" type="file" accept=".json,application/json" required></label>':'')+
        '<label class="check-line"><input name="consent" type="checkbox" required> I agree to share this import with my placement officer for review.</label>',
        'Import for review');
    } else if(name==='source-revoke') {
      wrap('Withdraw skill source','source-revoke',key,
        hint('This removes imported source details and revokes evidence verified from that source.'),'Withdraw source');
    } else if(name==='fairness-edit') {
      const old=intel.demographics;
      const optional=(label,name,values)=>select(label,name,[option('','Prefer not to provide',old[name]),
        ...values.map(value=>option(value,value,old[name]))]);
      wrap('Fairness data preferences','fairness-save','',
        `<label class="check-line"><input type="checkbox" name="analytics" ${old.analyticsConsent?'checked':''}> Include my optional information in anonymous fairness totals.</label>`+
        optional('Gender','gender',['Woman','Man','Non-binary','Self-described'])+
        optional('Category','category',['General','OBC','SC','ST','EWS','Other'])+
        optional('College tier','tier',['Tier 1','Tier 2','Tier 3']),'Save preferences');
    } else if(name==='privacy-export') {
      const record=await save('privacy.export',{});
      download('proofline-my-record.json',JSON.stringify(record,null,2),'application/json');
      tell('Your record is ready to download.');
    } else if(name==='credential-download') {
      const data=await save('credentials.issue',{id:key});
      download('proofline-skill-credential.jwt',data.credential,'application/jwt');
      tell('Signed skill credential downloaded.');
    } else if(name==='report-menu') {
      open('Export placement outcomes',`<p>Use the institution and branch outcome worksheet for accreditation preparation.</p><div class="actions">
        ${act('Print / PDF','report-export',{key:'pdf',icon:'file-text'})}${act('Download Excel worksheet','report-export',{key:'excel',icon:'download'})}</div>`);
    } else if(name==='report-export') {
      close();exportReport(space,key);
    } else if(name==='career-outcome') {
      const person=lookup(space.students,key);
      if(person)wrap('Record a career outcome','career-save',key,select('Outcome','outcome',
        [option('','Unrecorded',person.outcome||''),...['Placed','Higher studies','Seeking placement','Other outcome'].map(value=>option(value,value,person.outcome))]),'Save documented outcome');
    } else if(name==='audit-check') {
      const result=await save('audit.verify',{});
      open('Audit integrity',`${hint(result.valid?'The retained hash chain is intact.':'The retained hash chain failed verification.',result.valid?'':'error')}
        <p class="muted">Latest verified digest</p><div class="prose-box">${esc(result.head)}</div>
        ${act('Export audit record','audit-export',{icon:'download'})}`);
    } else if(name==='audit-export') {
      download('proofline-audit.json',JSON.stringify(space.audit,null,2),'application/json');
    } else if(name==='calendar-edit') {
      if(!space.drives.length){tell('Publish a drive before scheduling an event.');return true;}
      wrap('Find a placement slot','calendar-find','',
        select('Campus drive','driveId',space.drives.map(item=>option(item.id,item.title+' · '+item.company)))+
        select('Event type','stage',stages.map(value=>option(value)))+
        select('Student (optional)','studentId',[option('','All applicable students'),...space.students.map(person=>option(person.id,person.name))])+
        textField('Preferred date and time','start','','type="datetime-local"')+
        textField('Duration (minutes)','duration',30,'type="number" min="10" max="360" required')+
        textarea('Employer email with proposed time','email','','maxlength="2500" placeholder="Include a timestamp and timezone when possible"'),'Find available slot');
    } else if(name==='calendar-cancel') {
      wrap('Cancel calendar event','calendar-cancel',key,hint('The event will be removed from the placement calendar.'),'Cancel event');
    } else if(name==='employer-new') {
      wrap('Add employer contact','employer-new','',textField('Company','name','','required maxlength="90"')+
        textField('Email address','email','','type="email" required maxlength="200"'),'Add contact');
    } else if(name==='campaign-new') {
      wrap('Prepare employer campaign','campaign-new','',textField('Subject','subject','','required maxlength="120"')+
        textarea('Invitation template','message','','required maxlength="2200" placeholder="Use {{company}} for each company name."')+
        `<fieldset class="choices"><legend>Recipients (up to 20)</legend>${intel.employers.map(target=>
          `<label class="check-line"><input type="checkbox" name="targets" value="${esc(target.id)}"> ${esc(target.name)} · ${esc(target.email)}</label>`).join('')}</fieldset>`,'Save draft');
    } else if(name==='campaign-open') {
      campaignDetails(key);
    } else if(name==='campaign-reply') {
      wrap('Record an employer reply','campaign-reply',key,textarea('Reply summary','reply','','required maxlength="450"'),'Save reply');
    } else if(name==='campaign-export') {
      const campaign=lookup(intel.campaigns,key);
      download(safeName(campaign.subject)+'-drafts.txt',campaign.targets.map(item=>
        `To: ${item.email}\nSubject: ${campaign.subject}\n\n${campaign.message.replaceAll('{{company}}',item.name)}`).join('\n\n-----\n\n'),'text/plain;charset=utf-8');
    } else if(name==='campaign-confirm') {
      const campaign=lookup(intel.campaigns,key);
      wrap('Send employer invitations','campaign-send',key,hint('Send this reviewed message to '+campaign.targets.length+' selected employer contacts.'),'Send to selected companies');
    } else return false;
    return true;
  }

  async function submit(kind,key,data,formData) {
    if(kind==='job-capture'){
      if(data.posted)data.posted=new Date(data.posted+'T00:00:00').getTime();
      const result=await finish('job.capture',data,'Job requirements saved.');
      open('Extracted skills',`<div class="chips">${result.skills.map(chip).join('')}</div><p class="muted">This posting now contributes to the cohort skill-demand report.</p>`);
    } else if(kind==='job-archive') await finish('job.archive',{id:key},'Job description archived.');
    else if(kind==='bank-save') await finish('bank.save',data,'Question bank saved.');
    else if(kind==='recruiter-feedback') await finish('recruiter.feedback',{...data,studentId:key},'Feedback sent for officer review.');
    else if(kind==='recruiter-resolve') await finish('recruiter.resolve',{...data,id:key},'Officer review recorded.');
    else if(kind==='risk-review') await finish('risk.review',{...data,id:key},'Coaching review saved.');
    else if(kind==='career-save') await finish('profile.outcome',{...data,id:key},'Career outcome recorded.');
    else if(kind==='fairness-save') await finish('privacy.attributes',{...data,consent:data.analytics==='on'},'Privacy preferences saved.');
    else if(kind==='source-github') await finish('source.github',{url:data.url,consent:data.consent==='on'},'Repository read completed. Suggested evidence is waiting for review.');
    else if(kind==='source-leetcode'){
      if(data.file.size>2000000)throw Error('Use a LeetCode JSON export smaller than 2 MB.');
      let payload;
      try{payload=JSON.parse(await data.file.text());}catch{throw Error('Choose a valid LeetCode JSON export.');}
      const entries=Array.isArray(payload)?payload:payload.submissions||payload.data?.submissions||payload.data?.recentAcSubmissionList;
      if(!Array.isArray(entries))throw Error('The export must include a submissions array.');
      const records=entries.filter(item=>item&&typeof item==='object');
      const accepted=records.filter(item=>item.status==='Accepted'||item.statusDisplay==='Accepted'||
        item.status_display==='Accepted'||item.status_code===10||item.accepted===true);
      const details=accepted.map(item=>item.title||item.titleSlug||item.question?.title).filter(value=>typeof value==='string').slice(0,10);
      const summary=`${records.length} submission records in student export. ${accepted.length} marked accepted.`+(details.length?' Accepted tasks: '+details.join(', '):'');
      await finish('source.leetcode',{url:data.url,consent:data.consent==='on',summary:summary.slice(0,1200)},'LeetCode summary submitted for review.');
    } else if(kind==='source-revoke') await finish('source.revoke',{id:key},'Source and associated evidence withdrawn.');
    else if(kind==='calendar-find'){
      const request={...data,start:data.start?new Date(data.start).getTime():null};
      const result=await save('calendar.propose',request);
      const fields=`<p>${esc(result.origin)}${result.clash?' · moved to avoid a clash':''}</p><p><strong>${localDate(result.start)}</strong> to ${localDate(result.end)}</p>
        ${Object.entries({...request,email:undefined,start:result.start}).filter(([,value])=>value!==undefined).map(([name,value])=>
          `<input type="hidden" name="${esc(name)}" value="${esc(value)}">`).join('')}`;
      wrap('Confirm proposed slot','calendar-confirm','',fields,'Confirm event');
    } else if(kind==='calendar-confirm') await finish('calendar.save',data,'Event confirmed.');
    else if(kind==='calendar-cancel') await finish('calendar.cancel',{id:key},'Event removed.');
    else if(kind==='employer-new') await finish('employer.add',data,'Employer added.');
    else if(kind==='campaign-new') await finish('campaign.save',{...data,targets:formData.getAll('targets')},'Campaign draft saved.');
    else if(kind==='campaign-reply'){
      const [campaign,target]=key.split('|');
      await finish('campaign.reply',{campaign,key:target,reply:data.reply},'Reply recorded.');
    } else if(kind==='campaign-send') await finish('campaign.send',{id:key},'Invitations sent.');
    else return false;
    return true;
  }
  return {dispatch,submit};
}
