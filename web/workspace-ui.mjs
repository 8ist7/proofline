export const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
export const ico=name=>`<i class="ico i-${name}" aria-hidden="true"></i>`;
export const localDate=value=>value ? new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeStyle:'short'}).format(new Date(value)) : '—';
export function localInput(value) {
  if(!value)return '';
  const date=new Date(value);
  return new Date(value-date.getTimezoneOffset()*60000).toISOString().slice(0,16);
}
export function act(label,action,{key='',variant='secondary',icon='',compact=false,disabled=false}={}) {
  return `<button type="button" data-act="${action}" data-key="${esc(key)}" class="btn ${variant}${compact?' small':''}" ${disabled?'disabled':''}>${icon?ico(icon):''}${esc(label)}</button>`;
}
export function link(label,page,variant='secondary',icon='') {
  return `<a href="#${page}" class="btn ${variant}">${icon?ico(icon):''}${esc(label)}</a>`;
}
export function badge(text) {
  const color=['Eligible','Approved','Offered','Reviewed','Verified'].includes(text)?'green':
    ['Pending review','Needs evidence','Open','Interview'].includes(text)?'orange':
    ['Blocked','Returned','Declined','Expired','Revoked'].includes(text)?'rose':'neutral';
  return `<span class="badge ${color}">${esc(text)}</span>`;
}
export const chip=text=>`<span class="chip">${esc(text)}</span>`;
export const iconBox=(name,color='blue')=>`<span class="icon-box ${color}">${ico(name)}</span>`;
export function title(text,desc,actions='') {
  return `<div class="page-title"><div><h1>${esc(text)}</h1><p>${esc(desc)}</p></div><div class="actions">${actions}</div></div>`;
}
export function section(text,action='',desc='') {
  return `<div class="section-title"><div><h2>${esc(text)}</h2>${desc?`<p>${esc(desc)}</p>`:''}</div>${action}</div>`;
}
export const blank=(name,desc,action='',icon='folder-git-2')=>`<div class="empty">${iconBox(icon)}<h3>${esc(name)}</h3><p>${esc(desc)}</p>${action}</div>`;
export const hint=(text,type='')=>`<p class="callout ${type}">${ico(type==='error'?'circle-alert':'circle-help')}${esc(text)}</p>`;
export const submit=(label='Save')=>`<button type="submit" class="btn primary">${esc(label)}</button>`;
export function table(headers,rows,label) {
  return `<div class="table-wrap"><table aria-label="${esc(label)}"><thead><tr>${headers.map(name=>`<th scope="col">${esc(name)}</th>`).join('')}</tr></thead>
  <tbody>${rows.map(row=>'<tr>'+row.map(value=>'<td>'+value+'</td>').join('')+'</tr>').join('')}</tbody></table></div>`;
}
export function initial(name) {
  return name.trim().split(/\s+/).slice(0,2).map(word=>word[0]).join('').toUpperCase();
}
export function reason(check) {
  return [...check.blockers,...check.missing.map(skill=>`Verified ${skill} evidence is required.`)].join(' ') || 'You meet the published requirements.';
}
export const roleName={officer:'Placement officer',student:'Student',recruiter:'Recruiter',department:'Department reviewer',university:'University reporting'};
