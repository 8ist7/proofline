importScripts('/vendor/sql-wasm.js');
const sqlite=initSqlJs({locateFile:name=>'/vendor/'+name});
const quote=value=>'"'+value.replaceAll('"','""')+'"';
const numeric=/^-?(?:0|[1-9]\d*)(?:\.\d+)?$/;

self.onmessage=async({data})=>{
  let db;
  try {
    const SQL=await sqlite;
    db=new SQL.Database();
    for(const {name,columns,rows} of data.datasets){
      if(!/^[A-Za-z][A-Za-z0-9_]{0,34}$/.test(name) || /^(?:sqlite_|temp$)/i.test(name)) throw Error('Use a simple table name.');
      const types=columns.map((_,index)=>rows.every(row=>row[index]==='' || numeric.test(row[index])) ? 'REAL' : 'TEXT');
      db.run('CREATE TABLE '+quote(name)+' ('+columns.map((column,index)=>quote(column)+' '+types[index]).join(',')+')');
      const insert=db.prepare('INSERT INTO '+quote(name)+' VALUES ('+columns.map(()=>'?').join(',')+')');
      for(const row of rows) insert.run(row.map((value,index)=>value==='' ? null : types[index]==='REAL' ? Number(value) : value));
      insert.free();
    }
    const query=data.query.trim();
    if(!/^(?:SELECT|WITH)\b/i.test(query) || query.length>5500) throw Error('Enter one SELECT query or a read-only CTE.');
    db.run('PRAGMA query_only = ON');
    let output;
    for(const statement of db.iterateStatements(query)){
      try{
        if(output) throw Error('Run one query at a time.');
        const rows=[];
        while(statement.step()){
          if(rows.length>=600) throw Error('Return up to 600 rows.');
          rows.push(statement.get());
        }
        output={columns:statement.getColumnNames(),rows};
      } finally {statement.free();}
    }
    if(!output) throw Error('Enter a SELECT query.');
    if(data.expected){
      const common=rows=>JSON.stringify(rows.map(row=>JSON.stringify(row.map(value=>String(value??'')))).sort());
      output.match=output.columns.length===data.expected.columns.length &&
        output.columns.every((column,index)=>column.toLowerCase()===data.expected.columns[index].toLowerCase()) &&
        common(output.rows)===common(data.expected.rows);
    }
    self.postMessage(output);
  }catch(error){self.postMessage({error:error.message});}
  finally{db?.close();}
};
