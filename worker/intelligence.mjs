import { verifiedSkills,checkEligibility,inviteDigest } from './core.mjs';

const dictionary=[
  ['SQL',/\b(?:sql|sqlite|postgresql|postgres|mysql|t-sql)\b/i,'Build a query that keeps unmatched rows. Include two CSV datasets and expected output.','SQL lab'],
  ['JavaScript',/\b(?:javascript|typescript|node\.js|react|frontend)\b/i,'Implement an accessible form and submit two tests for invalid and valid input.','Project'],
  ['Python',/\bpython\b/i,'Write a small data cleaning tool. Submit code, a sample input and an edge-case test.','Project'],
  ['Git',/\b(?:git|github|version control)\b/i,'Make and review a pull request. Submit the commit and explain how you resolved review feedback.','Repository'],
  ['Docker',/\b(?:docker|containeri[sz]ation)\b/i,'Containerise a small app. Submit your Dockerfile and reproducible start and health-check commands.','Project'],
  ['Data analysis',/\b(?:data analy(?:sis|st)|analytics|pandas|tableau|power bi)\b/i,'Analyse a dataset and submit the method, reproducible calculations and one limitation.','Assessment'],
  ['Accessibility',/\b(?:accessibility|wcag|a11y)\b/i,'Audit a form using only a keyboard. Submit the issues, fixes and before-and-after evidence.','Lab work'],
  ['Java',/\bjava\b/i,'Implement and test a service method. Include an edge case and explain its expected result.','Project'],
  ['Excel',/\b(?:excel|spreadsheet|pivot table)\b/i,'Build a pivot report and reconcile a total independently. Submit the workbook and your checks.','Assessment'],
  ['Testing',/\b(?:testing|jest|pytest|test automation|unit tests)\b/i,'Write a regression test that fails before your fix and passes after it. Include both results.','Assessment'],
  ['Cloud',/\b(?:aws|azure|cloud|gcp)\b/i,'Document a deployment with a health check, access rules and a rollback procedure.','Project'],
  ['Communication',/\b(?:communication|presentations|stakeholders)\b/i,'Present a project decision and record feedback from a mentor. Submit a brief summary and revision.','Mentor attestation']
];

export function scanSkills(content) {
  return dictionary.filter(([,pattern])=>pattern.test(content)).map(([skill])=>skill);
}

function matchesSkill(values,skill) {
  return values.some(value=>value.toLowerCase()===skill.toLowerCase());
}

export function getIntel(state) {
  state.intel ??= {};
  for(const name of ['jobs','bank','employers','campaigns','calendar','riskReviews','recruiterFeedback']) state.intel[name] ??= [];
  return state.intel;
}

export function learningFor(state,student,now) {
  const skills=verifiedSkills(state,student.id,now);
  const recent=state.responses.filter(item=>item.studentId===student.id&&item.status==='Reviewed')
    .sort((a,b)=>(b.reviewedAt||b.at)-(a.reviewedAt||a.at))[0];
  const assessment=state.assessments.find(item=>item.id===recent?.assessmentId);
  const options=state.drives.filter(drive=>drive.deadline>now).map(drive=>({id:drive.id,name:drive.title,company:drive.company,
    deadline:drive.deadline,...checkEligibility(state,student,drive,now)}));
  const themes=recent?.weakTopics?.map(entry=>entry.topic)||[];
  const targets=[...new Set([...options.filter(item=>item.status!=='Blocked').flatMap(item=>item.missing),...(assessment?.skills||[])])]
    .filter(skill=>!matchesSkill(skills,skill));
  const tasks=targets.map(skill=>{
    const pattern=dictionary.find(([name])=>name.toLowerCase()===skill.toLowerCase());
    const related=options.filter(option=>matchesSkill(option.missing,skill)&&option.status==='Needs evidence');
    return {skill,source:related.length?`${related.length} open ${related.length===1?'drive requires':'drives require'} proof`:
      'Target role skill from mock drive',due:Math.min(...related.map(option=>option.deadline)),
      instruction:pattern?.[2]||`Complete a small ${skill} task. Submit the output, evaluation criteria and an edge case.`,
      kind:pattern?.[3]||'Assessment'};
  }).map(task=>({...task,due:Number.isFinite(task.due)?task.due:null})).sort((a,b)=>(a.due||Infinity)-(b.due||Infinity));
  const practice=themes.slice(0,3).map(topic=>({topic,
    instruction:`Work through three ${topic.toLowerCase()} questions. Keep your calculations and explain one corrected mistake before retaking the mock drive.`}));
  return {options:options.sort((a,b)=>Number(a.status==='Blocked')-Number(b.status==='Blocked')||a.missing.length-b.missing.length||a.deadline-b.deadline),
    tasks,practice,assessment:assessment?.name||null};
}

function fairnessFor(state,applicants) {
  const byId=new Map(state.students.map(person=>[person.id,person]));
  const passes=new Set(state.applications.filter(row=>row.shortlistedAt||['Shortlisted','Interview','Offered'].includes(row.status)).map(row=>row.studentId));
  const fields=[['Branch','branch',false],['Gender','gender',true],['Category','category',true],['College tier','tier',true]];
  return fields.flatMap(([label,key,consent])=>{
    const groups=new Map();
    for(const id of applicants){
      const student=byId.get(id);
      if(!student || (consent&&!student.analyticsConsent))continue;
      const name=student[key];
      if(!name)continue;
      const group=groups.get(name)||{name,total:0,passed:0};
      group.total++;
      group.passed+=Number(passes.has(id));
      groups.set(name,group);
    }
    const publish=[...groups.values()].filter(item=>item.total>=5);
    const best=Math.max(0,...publish.map(item=>item.passed/item.total));
    return publish.map(item=>{
      const selection=item.passed/item.total;
      const ratio=best?selection/best:null;
      return {...item,dimension:label,selection,ratio,flag:ratio!==null&&publish.length>=2&&ratio<.8};
    });
  });
}

export function reportsFor(state,now) {
  const intel=getIntel(state);
  const published=new Set(state.drives.filter(drive=>drive.deadline>now).flatMap(drive=>drive.skills));
  const allSkills=[...new Set([...published,...intel.jobs.flatMap(job=>job.skills),...state.evidence.map(item=>item.skill)])];
  const people=state.students.map(person=>({person,verified:verifiedSkills(state,person.id,now)}));
  const branches=[...new Set(people.map(({person})=>person.branch))];
  const totals=state.students.length;
  const offers=new Set(state.applications.filter(row=>row.status==='Offered').map(row=>row.studentId));
  const participants=new Set(state.applications.map(row=>row.studentId));
  const shortlists=state.applications.filter(row=>row.shortlistedAt||['Shortlisted','Interview','Offered'].includes(row.status));
  const reviewTimes=shortlists.filter(row=>row.shortlistedAt).map(row=>row.shortlistedAt-row.at);
  const recents=intel.jobs.filter(job=>job.at>now-30*86400000);
  const prior=intel.jobs.filter(job=>job.at<=now-30*86400000&&job.at>now-60*86400000);
  const gap=allSkills.map(skill=>{
    const coverage=people.filter(entry=>matchesSkill(entry.verified,skill)).length;
    const demand=recents.filter(job=>matchesSkill(job.skills,skill)).length;
    const previous=prior.filter(job=>matchesSkill(job.skills,skill)).length;
    return {skill,coverage,demand,previous,trend:recents.length&&prior.length?demand/recents.length-previous/prior.length:null,needs:totals-coverage,
      byBranch:branches.map(branch=>{const group=people.filter(entry=>entry.person.branch===branch);return {branch,total:group.length,
        needs:group.filter(entry=>!matchesSkill(entry.verified,skill)).length};})};
  });
  const reviewed=state.responses.filter(item=>item.status==='Reviewed');
  const weak=new Map();
  for(const response of reviewed)for(const item of response.weakTopics||[]) weak.set(item.topic,(weak.get(item.topic)||0)+item.misses);
  const progress=state.evidence.filter(item=>item.status==='Approved').map(item=>({skill:item.skill,studentId:item.studentId,at:item.reviewedAt}));
  const pastApprovals=progress.filter(item=>item.at<=now-30*86400000);
  const recentApprovals=progress.filter(item=>item.at>now-30*86400000);
  const requiredSkills=[...published];
  let baselineGaps=0;
  let closedGaps=0;
  for(const {person,verified} of people) {
    const past=verifiedSkills(state,person.id,now-30*86400000);
    for(const skill of requiredSkills) {
      if(!matchesSkill(past,skill)) {
        baselineGaps++;
        closedGaps+=Number(matchesSkill(verified,skill));
      }
    }
  }
  const pay=state.applications.filter(item=>item.status==='Offered'&&Number.isFinite(item.salary)).map(item=>item.salary).sort((a,b)=>a-b);
  const midpoint=Math.floor(pay.length/2);
  const medianSalary=pay.length?(pay.length%2?pay[midpoint]:(pay[midpoint-1]+pay[midpoint])/2):null;
  return {totals,participants:participants.size,offers:offers.size,placementRate:totals?offers.size/totals:null,
    shortlistOfferRatio:shortlists.length?state.applications.filter(row=>row.status==='Offered').length/shortlists.length:null,
    meanDaysToShortlist:reviewTimes.length?reviewTimes.reduce((sum,value)=>sum+value,0)/reviewTimes.length/86400000:null,
    verifiedCoverage:totals?people.filter(entry=>entry.verified.length).length/totals:null,
    gapClosure:baselineGaps?closedGaps/baselineGaps:null,
    previousApprovals:pastApprovals.length,recentApprovals:recentApprovals.length,
    recruiters:intel.employers.length,respondingEmployers:new Set(intel.campaigns.flatMap(campaign=>campaign.targets.filter(target=>target.reply).map(target=>target.key))).size,
    medianSalary,higherStudies:state.students.filter(person=>person.outcome==='Higher studies').length,gap,branches,recentJobs:recents.length,priorJobs:prior.length,
    weakTopics:[...weak].sort((a,b)=>b[1]-a[1]),fairness:fairnessFor(state,participants),
    branchesSummary:branches.map(branch=>{const group=people.filter(entry=>entry.person.branch===branch).map(({person})=>person);
      return {branch,total:group.length,placed:group.filter(person=>offers.has(person.id)).length,higherStudies:group.filter(person=>person.outcome==='Higher studies').length};})};
}

export function placementForecast(state,now) {
  const closed=new Set(state.drives.filter(drive=>drive.deadline<=now).map(drive=>drive.id));
  const known=state.applications.filter(row=>closed.has(row.driveId)&&['Offered','Declined'].includes(row.status));
  const historical=[...new Set(known.map(row=>row.studentId))];
  if(historical.length<20 || !known.some(row=>row.status==='Offered') || !known.some(row=>row.status==='Declined'))
    return {count:historical.length,rate:null,coaching:[],method:'Train on at least 20 distinct students with completed placement outcomes, including offers and declines.'};
  const probability=key=>{
    const person=state.students.find(student=>student.id===key);
    const skills=verifiedSkills(state,key,now);
    const verified=skills.length>0;
    const reports=state.responses.filter(row=>row.studentId===key&&row.status==='Reviewed');
    const totals=reports.map(report=>report.structured?
      ((report.aptitude?.score||0)+(report.scores?.coding1||0)+(report.scores?.coding2||0)+(report.scores?.interview||0))/60:
      Object.values(report.scores||{}).reduce((sum,value)=>sum+value,0)/30);
    const mean=totals.length?totals.reduce((sum,value)=>sum+value,0)/totals.length:null;
    const reasons=[verified?'Verified evidence available':'No verified skills yet',mean===null?'No reviewed mock drive':`Mock average ${Math.round(mean*100)}%`];
    const similar=historical.filter(other=>other!==key).filter(other=>{
      const entry=state.students.find(student=>student.id===other);
      return Boolean(verifiedSkills(state,other,now).length)===verified && Math.abs((entry?.cgpa||0)-(person?.cgpa||0))<=1.5;
    });
    const reviewed=similar.length>=5?similar:historical.filter(other=>other!==key);
    const positives=reviewed.filter(other=>known.some(row=>row.studentId===other&&row.status==='Offered')).length;
    const baseline=(positives+1)/(reviewed.length+2);
    const score=mean===null?baseline:Math.max(.02,Math.min(.98,baseline+(mean-.65)*.2));
    return {studentId:key,score,reasons,cohort:reviewed.length};
  };
  const students=state.students.map(person=>probability(person.id));
  const reviews=getIntel(state).riskReviews;
  return {count:historical.length,rate:students.length?students.reduce((sum,row)=>sum+row.score,0)/students.length:null,
    method:'Smoothed offer rate for similar students, adjusted by reviewed mock performance. Used for coaching only.',
    coaching:students.filter(row=>row.score<.45).map(row=>({...row,review:reviews.find(item=>item.studentId===row.studentId)?.decision||'Needs officer review'}))};
}

export async function sealAudit(state) {
  let previous=state.auditAnchor||'proofline-audit-v1';
  for(const event of state.audit) {
    if(!event.digest) {
      event.previous=previous;
      state.auditSequence=(state.auditSequence||0)+1;
      event.sequence=state.auditSequence;
      event.digest=await inviteDigest(JSON.stringify([previous,event.id,event.at,event.actor,event.name,event.detail]));
    }
    previous=event.digest;
  }
  while(state.audit.length>700) state.auditAnchor=state.audit.shift().digest;
}
export async function checkAudit(state) {
  let previous=state.auditAnchor||'proofline-audit-v1';
  for(const event of state.audit) {
    if(!event.digest) continue;
    const valid=event.previous===previous&&event.digest===await inviteDigest(JSON.stringify([previous,event.id,event.at,event.actor,event.name,event.detail]));
    if(!valid)return {valid:false,head:previous};
    previous=event.digest;
  }
  return {valid:true,head:previous};
}

export function recorderFor(state,member,now) {
  const intel=getIntel(state);
  if(member.role==='officer') return {jobs:intel.jobs,bank:intel.bank,employers:intel.employers,campaigns:intel.campaigns,
    calendar:intel.calendar,reports:reportsFor(state,now),forecast:placementForecast(state,now),recruiterFeedback:intel.recruiterFeedback,
    auditHead:state.audit.at(-1)?.digest||null};
  if(member.role==='student') {
    const person=state.students.find(row=>row.id===member.studentId);
    return {learning:learningFor(state,person,now),calendar:intel.calendar.filter(item=>!item.studentId||item.studentId===person.id),
      sources:(person.sources||[]),demographics:{analyticsConsent:person.analyticsConsent||false,gender:person.gender||'',category:person.category||'',tier:person.tier||''}};
  }
  if(member.role==='university') return {reports:reportsFor(state,now)};
  return {jobs:intel.jobs.filter(job=>job.author===member.user).map(({author,...job})=>job)};
}
