export function d1WorkspaceStore(db) {
  if(!db) return null;
  const append=(state,events)=>db.prepare(`INSERT OR IGNORE INTO proofline_audit_events (id,workspace,sequence,value)
    SELECT json_extract(j.value,'$.id'), ?, json_extract(j.value,'$.sequence'), j.value
    FROM json_each(?) j WHERE changes() = 1`).bind(state.id,JSON.stringify(events));

  return {
    async list(userId) {
      const data=await db.prepare(`SELECT w.id, json_extract(w.body,'$.name') AS name, json_extract(m.value,'$.role') AS role
        FROM proofline_workspaces w, json_each(w.body,'$.members') m
        WHERE json_extract(m.value,'$.user') = ? ORDER BY name`).bind(userId).all();
      return data.results;
    },
    async read(id) {
      const row=await db.prepare('SELECT body, revision FROM proofline_workspaces WHERE id = ?').bind(id).first();
      return row ? {state:JSON.parse(row.body),revision:row.revision} : null;
    },
    async create(state,events) {
      const insert=db.prepare('INSERT INTO proofline_workspaces (id,body) VALUES (?,?)').bind(state.id,JSON.stringify(state));
      await db.batch([insert,append(state,events)]);
    },
    async commit(state,encoded,revision,events) {
      const update=db.prepare('UPDATE proofline_workspaces SET body = ?, revision = revision + 1 WHERE id = ? AND revision = ?')
        .bind(encoded,state.id,revision);
      const result=events.length?(await db.batch([update,append(state,events)]))[0]:await update.run();
      return result.meta.changes===1;
    },
    async audit(workspace,sequence) {
      const result=await db.prepare('SELECT value FROM proofline_audit_events WHERE workspace = ? AND sequence <= ? ORDER BY sequence DESC LIMIT 700')
        .bind(workspace,sequence).all();
      return result.results.reverse().map(row=>JSON.parse(row.value));
    }
  };
}
