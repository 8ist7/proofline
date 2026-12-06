import { Pool } from 'pg';

export function connectPostgres(connectionString) {
  const pool=new Pool({connectionString,max:6,connectionTimeoutMillis:5000,query_timeout:5500,idleTimeoutMillis:30000});
  pool.on('error',error=>console.error('Postgres idle connection failed',error.code||error.name));
  return pool;
}

export async function transaction(pool,callback) {
  const client=await pool.connect();
  try {
    await client.query('BEGIN');
    const result=await callback(client);
    await client.query('COMMIT');
    return result;
  } catch(error) {
    await client.query('ROLLBACK').catch(()=>{});
    throw error;
  } finally {
    client.release();
  }
}

export async function initialize(pool) {
  await transaction(pool,async client=>{
    await client.query('SELECT pg_advisory_xact_lock(141047907)');
    await client.query(`CREATE TABLE IF NOT EXISTS proofline_workspaces (
      id text PRIMARY KEY, body jsonb NOT NULL, revision integer NOT NULL DEFAULT 0
    )`);
    await client.query(`CREATE TABLE IF NOT EXISTS proofline_audit_events (
      id text PRIMARY KEY, workspace text NOT NULL REFERENCES proofline_workspaces(id),
      sequence integer NOT NULL, value jsonb NOT NULL, UNIQUE(workspace,sequence)
    )`);
    await client.query(`CREATE TABLE IF NOT EXISTS proofline_accounts (
      id text PRIMARY KEY, email text NOT NULL UNIQUE, name text NOT NULL,
      password_hash text NOT NULL, active boolean NOT NULL DEFAULT false,
      owner boolean NOT NULL DEFAULT false
    )`);
    await client.query('CREATE UNIQUE INDEX IF NOT EXISTS proofline_one_owner ON proofline_accounts(owner) WHERE owner');
    await client.query(`CREATE TABLE IF NOT EXISTS proofline_sessions (
      digest text PRIMARY KEY, account_id text NOT NULL REFERENCES proofline_accounts(id) ON DELETE CASCADE,
      expires_at timestamptz NOT NULL
    )`);
    await client.query('CREATE INDEX IF NOT EXISTS proofline_sessions_expiry ON proofline_sessions(expires_at)');
  });
}

export function postgresWorkspaceStore(pool) {
  const append=(client,id,events)=>client.query(`INSERT INTO proofline_audit_events (id,workspace,sequence,value)
    SELECT item->>'id',$1,(item->>'sequence')::integer,item
    FROM jsonb_array_elements($2::jsonb) AS entry(item)
    ON CONFLICT (id) DO NOTHING`,[id,JSON.stringify(events)]);

  return {
    async list(userId) {
      const result=await pool.query(`SELECT w.id,w.body->>'name' AS name,m.item->>'role' AS role
        FROM proofline_workspaces w CROSS JOIN LATERAL jsonb_array_elements(w.body->'members') AS m(item)
        WHERE m.item->>'user' = $1 ORDER BY name`,[userId]);
      return result.rows;
    },
    async read(id) {
      const {rows}=await pool.query('SELECT body,revision FROM proofline_workspaces WHERE id=$1',[id]);
      return rows.length ? {state:rows[0].body,revision:rows[0].revision} : null;
    },
    async create(state,events) {
      await transaction(pool,async client=>{
        await client.query('INSERT INTO proofline_workspaces (id,body) VALUES ($1,$2::jsonb)',[state.id,JSON.stringify(state)]);
        if(events.length)await append(client,state.id,events);
      });
    },
    async commit(state,encoded,revision,events) {
      const update=async client=>client.query('UPDATE proofline_workspaces SET body=$1::jsonb,revision=revision+1 WHERE id=$2 AND revision=$3',
        [encoded,state.id,revision]);
      if(!events.length)return (await update(pool)).rowCount===1;
      return transaction(pool,async client=>{
        if((await update(client)).rowCount!==1)return false;
        await append(client,state.id,events);
        return true;
      });
    },
    async audit(workspace,sequence) {
      const {rows}=await pool.query('SELECT value FROM proofline_audit_events WHERE workspace=$1 AND sequence<=$2 ORDER BY sequence DESC LIMIT 700',
        [workspace,sequence]);
      return rows.reverse().map(row=>row.value);
    }
  };
}
