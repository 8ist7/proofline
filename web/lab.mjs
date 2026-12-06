export function parseCSV(raw) {
  const input=raw.replace(/^\uFEFF/,'');
  if (input.length>50000) throw new Error('Use a CSV smaller than 50 KB.');
  const rows=[];
  let row=[],field='',quoted=false,closed=false;
  for(let i=0;i<input.length;i++) {
    const char=input[i];
    if(quoted) {
      if(char==='"' && input[i+1]==='"'){field+='"';i++;}
      else if(char==='"'){quoted=false;closed=true;}
      else field+=char;
      continue;
    }
    if(char==='"' && !field && !closed){quoted=true;continue;}
    if(char==='\n' || char==='\r'){
      if(char==='\r' && input[i+1]==='\n')i++;
      row.push(field);
      if(row.length>1 || row[0]!=='') rows.push(row);
      row=[];field='';closed=false;
    } else if(char===','){row.push(field);field='';closed=false;}
    else if(closed) throw new Error('Check the characters following CSV quotes.');
    else field+=char;
  }
  if(quoted) throw new Error('A CSV field has an unfinished quote.');
  if(row.length || field || closed) {row.push(field);rows.push(row);}
  const [header,...data]=rows;
  if(!header || !data.length || header.length>32 || data.length>600) throw new Error('Include a header and up to 600 data rows, with at most 32 columns.');
  const columns=header.map(name=>name.trim());
  if(columns.some(name=>!name || name.length>75) || new Set(columns.map(x=>x.toLowerCase())).size!==columns.length ||
     data.some(values=>values.length!==columns.length)) throw new Error('Use unique column headers and the same number of columns in every row.');
  return {columns,rows:data};
}

export function runSql(payload) {
  return new Promise(resolve=>{
    if(!payload.datasets.length) {resolve({error:'Add a CSV dataset first.'});return;}
    const worker=new Worker('/workspace-sql.js');
    const done=value=>{clearTimeout(timeout);worker.terminate();resolve(value);};
    const timeout=setTimeout(()=>done({error:'The SQL query took too long. Try a simpler query.'}),5000);
    worker.onmessage=({data})=>done(data);
    worker.onerror=()=>done({error:'SQLite could not start. Reconnect and reload the app.'});
    worker.postMessage(payload);
  });
}
