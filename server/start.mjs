import { connectPostgres, initialize } from './postgres.mjs';
import { prooflineServer } from './index.mjs';

const port=Number(process.env.PORT||10000);
const origin=new URL(process.env.PUBLIC_ORIGIN||process.env.RENDER_EXTERNAL_URL||'http://localhost:'+port).origin;
const database=process.env.DATABASE_URL;
const setupKey=process.env.PROOFLINE_SETUP_KEY;
if(!database||!setupKey||setupKey.length<24) {
  console.error('Set DATABASE_URL and a random PROOFLINE_SETUP_KEY of at least 24 characters.');
  process.exit(1);
}
const pool=connectPostgres(database);
try {
  await initialize(pool);
} catch(error) {
  console.error('Postgres startup checks failed',error.code||error.name);
  await pool.end();
  process.exit(1);
}
const server=prooflineServer(pool,{origin,setupKey,env:process.env});
server.listen(port,'0.0.0.0',()=>console.log('Proofline listening on port '+port));
function stop() {
  server.close(async()=>{await pool.end();process.exit(0);});
  setTimeout(()=>process.exit(1),10000).unref();
}
process.once('SIGTERM',stop);
process.once('SIGINT',stop);
