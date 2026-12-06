import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import worker from '../dist/server/index.js';
import { connectPostgres, initialize, postgresWorkspaceStore } from './postgres.mjs';
import { renderAuth } from './auth.mjs';

const maxPayload=25_000;
const originError=new Error('Invalid request URL');

class OversizeRequest extends Error {}

async function requestBody(incoming) {
  const parts=[];
  let size=0;
  for await(const chunk of incoming) {
    size+=chunk.length;
    if(size>maxPayload) throw new OversizeRequest('Request body is too large');
    parts.push(chunk);
  }
  return Buffer.concat(parts);
}

function passIdentity(headers,account) {
  for(const name of [...headers.keys()]) {
    if(name.startsWith('oai-authenticated-user-'))headers.delete(name);
  }
  if(!account)return;
  headers.set('oai-authenticated-user-id',account.id);
  headers.set('oai-authenticated-user-email',account.email);
  headers.set('oai-authenticated-user-full-name',encodeURIComponent(account.name));
  headers.set('oai-authenticated-user-full-name-encoding','percent-encoded-utf-8');
}

export function prooflineServer(pool,{origin,setupKey,env={}}) {
  const store=postgresWorkspaceStore(pool);
  const runtime={...env,WORKSPACE_STORE:store};
  const join=(account,code)=>{
    const headers=new Headers({'origin':origin,'content-type':'application/json'});
    passIdentity(headers,account);
    return worker.fetch(new Request(origin+'/api/join',{method:'POST',headers,body:JSON.stringify({code})}),runtime);
  };
  const canJoin=async(email,code)=>{
    const [workspace,token]=code.split('.');
    const doc=await store.read(workspace);
    if(!doc)return false;
    const digest=createHash('sha256').update(token).digest('hex');
    return doc.state.invites.some(invite=>invite.digest===digest&&invite.email===email&&!invite.used&&invite.expires>Date.now());
  };
  const auth=renderAuth(pool,{origin,setupKey,join,canJoin,asset:'/workspace-data.css'});

  async function serve(incoming) {
    const raw=incoming.url;
    if(!raw||!raw.startsWith('/')||raw.startsWith('//'))throw originError;
    const url=new URL(raw,origin);
    if(url.origin!==origin)throw originError;
    const method=incoming.method||'GET';
    if(url.pathname==='/healthz'&&['GET','HEAD'].includes(method)){
      await pool.query('SELECT 1');
      return new Response(method==='HEAD'?null:'ok\n',{headers:{'content-type':'text/plain','cache-control':'no-store'}});
    }
    const headers=new Headers();
    for(const [key,value] of Object.entries(incoming.headers)) {
      if(value!==undefined)headers.set(key,Array.isArray(value)?value.join(key==='cookie'?'; ':', '):value);
    }
    const account=url.pathname.startsWith('/api/') ? await auth.authenticate(headers) : null;
    passIdentity(headers,account);
    const body=['GET','HEAD'].includes(method)?undefined:await requestBody(incoming);
    if(method==='TRACE'||method==='CONNECT'||method==='TRACK')return new Response('Method not allowed',{status:405});
    const request=new Request(url,{method,headers,body});
    if(url.pathname.startsWith('/auth/')){
      const source=headers.get('x-forwarded-for')?.split(',').at(-1)?.trim()||incoming.socket.remoteAddress||'unknown';
      return auth.handle(request,source);
    }
    const response=await worker.fetch(request,runtime);
    if(['/', '/index.html'].includes(url.pathname)&&method==='GET'&&response.ok){
      const html=(await response.text()).replace('name="proofline-auth" content="sites"','name="proofline-auth" content="render"');
      return new Response(html,{status:response.status,headers:response.headers});
    }
    return response;
  }

  return createServer(async(incoming,outgoing)=>{
    try {
      const response=await serve(incoming);
      outgoing.writeHead(response.status,Object.fromEntries(response.headers));
      outgoing.end(response.body?Buffer.from(await response.arrayBuffer()):undefined);
    } catch(error) {
      if(outgoing.headersSent){outgoing.destroy();return;}
      const simple=error===originError||error instanceof OversizeRequest;
      if(!simple)console.error('Proofline request failed',error.code||error.name);
      const status=error===originError?400:error instanceof OversizeRequest?413:503;
      outgoing.writeHead(status,{'content-type':'text/plain','cache-control':'no-store'});
      outgoing.end(simple?'Request rejected.\n':'Proofline is temporarily unavailable.\n');
    }
  });
}
