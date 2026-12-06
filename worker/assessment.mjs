export const aptitudeTopics=['Percentages','Arithmetic','Sequences','Ratios','Data interpretation','Logic'];

function seededRandom(seed) {
  let hash=2166136261;
  for(const char of seed) hash=Math.imul(hash^char.charCodeAt(0),16777619)>>>0;
  return limit=>{hash=(Math.imul(hash,1664525)+1013904223)>>>0;return hash%limit;};
}

export function interviewDraft(role,skills) {
  const main=skills[0] || 'a key technical skill';
  const second=skills[1] || 'testing';
  return [
    `For a ${role}, describe a project decision you made using ${main}. What evidence supports your contribution?`,
    `For a ${role}, explain how you would use ${second} to diagnose a result that seems correct on a small dataset.`,
    'Describe a change you would make after seeing an edge case. Explain how you would verify that the change works.'
  ].join('\n\n');
}

export function parseBank(source) {
  return String(source||'').split('\n').filter(line=>line.trim()).slice(0,120).map((line,index)=>{
    const [prompt,...fields]=line.split('|').map(item=>item.trim());
    const [first,second,third,fourth,answer,topic]=fields;
    return {id:'bank-'+index,prompt,choices:[first,second,third,fourth],answer:Number(answer)-1,topic};
  });
}

function practiceQuestion(index,random) {
  const topic=aptitudeTopics[index%aptitudeTopics.length];
  const p=4+random(50);
  const q=2+random(11);
  const kind=index%6;
  const [prompt,correct,delta]=[
    [`What is 25% of ${p*4}?`,p,2],
    [`A batch has ${p} samples. How many samples are in ${q} equal batches?`,p*q,q],
    [`Find the next term in ${p}, ${p+q}, ${p+2*q}, ${p+3*q}.`,p+4*q,q],
    [`The ratio of verified to pending records is 2:3. There are ${p*2} verified records. How many are pending?`,p*3,3],
    [`Three lab sessions have ${p}, ${p+q}, and ${p+2*q} submissions. What is the mean?`,p+q,q],
    [`A review queue starts with ${p+q} files. After ${q} files are reviewed, how many remain if no new files are added?`,p,1]
  ][kind];
  const options=[correct,correct+delta,correct+2*delta,correct+3*delta];
  const shift=random(options.length);
  const choices=options.slice(shift).concat(options.slice(0,shift)).map(String);
  return {id:'practice-'+index,prompt,topic,choices,answer:choices.indexOf(String(correct))};
}

export function aptitudeSet(assessment,studentId,attempt=1) {
  const random=seededRandom(`${assessment.id}|${studentId}|${attempt}`);
  const bank=(assessment.bank||[]).slice();
  for(let index=bank.length-1;index>0;index--) {
    const target=random(index+1);
    [bank[index],bank[target]]=[bank[target],bank[index]];
  }
  const supplied=bank.slice(0,Math.min(24,bank.length));
  const questions=[...supplied,...Array.from({length:30-supplied.length},(_,index)=>practiceQuestion(index,random))];
  return questions.map(({choices,answer,...question})=>{
    const shift=random(4);
    return {...question,choices:choices.slice(shift).concat(choices.slice(0,shift)),answer:(answer+4-shift)%4};
  });
}

export function markAptitude(assessment,studentId,attempt,answers) {
  const questions=aptitudeSet(assessment,studentId,attempt);
  const wrong={};
  let score=0;
  for(const [index,question] of questions.entries()){
    if(answers[index]===question.answer)score++;
    else wrong[question.topic]=(wrong[question.topic]||0)+1;
  }
  return {score,outOf:questions.length,weakTopics:Object.entries(wrong).sort((a,b)=>b[1]-a[1]).map(([topic,misses])=>({topic,misses}))};
}

export function visibleAssessments(state,studentId) {
  return state.assessments.map(assessment=>{
    if(!assessment.structured)return assessment;
    const attempts=state.responses.filter(row=>row.studentId===studentId&&row.assessmentId===assessment.id);
    const attempt=attempts.length+1;
    const {bank,...visible}=assessment;
    return {...visible,attempt,awaiting:attempts.some(response=>response.status==='Pending review'),
      questions:aptitudeSet(assessment,studentId,attempt).map(({answer,...question})=>question)};
  });
}
