import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { transaction } from './postgres.mjs';

const hashPassword=promisify(scrypt);
const emailFormat=/^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const inviteFormat=/^[a-f0-9-]{36}\.[a-f0-9-]{72}$/i;
const sessionFormat=/^[a-z0-9_-]{43}$/i;
const sessionTime=7*86400000;
const denied='Check your email, password, and any invitation or setup key.';
const enc=text=>String(text??'').replace(/[&<>"']/g,character=>
  ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[character]);

class LoginError extends Error {}

function digest(value) {
  return createHash('sha256').update(value).digest('hex');
}

function sameSecret(left,right) {
  return timingSafeEqual(Buffer.from(digest(left)),Buffer.from(digest(right)));
}

async function passwordRecord(password) {
  const salt=randomBytes(16).toString('hex');
  const key=await hashPassword(password,salt,64);
  return salt+':'+key.toString('hex');
}

async function checkPassword(password,record='00000000000000000000000000000000:'+ '0'.repeat(128)) {
  const [salt,key]=record.split(':');
  if(!/^[0-9a-f]{32}$/.test(salt)||!key||!/^[0-9a-f]{128}$/.test(key))return false;
  const candidate=await hashPassword(password,salt,64);
  return timingSafeEqual(candidate,Buffer.from(key,'hex'));
}

function cookieToken(headers,name) {
  const cookies=headers.get('cookie')||'';
  return cookies.split(';').map(value=>value.trim()).find(value=>value.startsWith(name+'='))?.slice(name.length+1)||'';
}

const pageTypes={
  'sign-in':{title:'Sign in to Proofline',description:'Open your campus placement workspace.',button:'Sign in'},
  'sign-up':{title:'Join your placement workspace',description:'Create an account using the invitation from your placement officer.',button:'Create account'},
  setup:{title:'Set up the first officer account',description:'Use the setup key generated for this Render service.',button:'Create officer account'}
};

export function renderAuth(pool,{origin,setupKey,join,canJoin,asset}) {
  const attempts=new Map();
  const secure=origin.startsWith('https:');
  const cookieName=secure?'__Host-proofline':'proofline';
  const responseHeaders={'cache-control':'no-store','x-content-type-options':'nosniff','referrer-policy':'same-origin',
    'content-security-policy':"default-src 'none'; img-src 'self'; style-src 'self'; font-src 'self'; script-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'"};
  const cookieOptions='; Path=/; HttpOnly; SameSite=Lax'+(secure?'; Secure':'');
  const redirect=(location,cookie)=>new Response(null,{status:303,headers:{...responseHeaders,location,...(cookie?{'set-cookie':cookie}:{})}});
  const ownerExists=async client=>(await client.query('SELECT EXISTS (SELECT 1 FROM proofline_accounts WHERE owner) AS present')).rows[0].present;
  const lookupEmail=async email=>(await pool.query('SELECT id,email,name,password_hash,active FROM proofline_accounts WHERE email=$1',[email])).rows[0];
  const authenticate=async headers=>{
    const token=cookieToken(headers,cookieName);
    if(!sessionFormat.test(token))return null;
    const {rows}=await pool.query(`SELECT a.id,a.email,a.name FROM proofline_sessions s
      JOIN proofline_accounts a ON a.id=s.account_id WHERE s.digest=$1 AND s.expires_at>now() AND a.active`,[digest(token)]);
    return rows[0]||null;
  };

  function checkThrottle(category,key,limit) {
    const now=Date.now();
    const keyHash=digest(category+'|'+key);
    for(const [label,attempt] of attempts)if(attempt.until<=now)attempts.delete(label);
    if(attempts.size>=6000&&!attempts.has(keyHash))throw new LoginError('Sign-in is busy. Try again in a few minutes.');
    const entry=attempts.get(keyHash)||{count:0,until:now+15*60000};
    if(entry.count>=limit)throw new LoginError('Too many attempts. Try again in 15 minutes.');
    entry.count++;
    attempts.set(keyHash,entry);
  }

  async function page(mode,{error='',status=200,fields={}}={}) {
    const page=pageTypes[mode];
    const hasOwner=await ownerExists(pool);
    const safeEmail=enc(fields.email);
    const safeName=enc(fields.name);
    return new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="robots" content="noindex"><link rel="icon" href="/icon-192.png"><link rel="stylesheet" href="${asset}"><title>${page.title}</title></head>
    <body><main class="onboarding" id="main"><section class="onboarding-intro">
      <a class="brand" href="/"><img src="/icon-192.png" width="34" height="34" alt="">Proofline</a>
      <div class="onboarding-copy"><span class="kicker">CAMPUS PLACEMENT WORKSPACE</span><h1>Give skills the credit they deserve.</h1>
      <p>Run campus drives and make placement decisions with evidence you can review.</p></div>
      <img class="welcome-art" src="/hero.webp" alt="" width="680" height="510"></section>
    <div class="onboarding-content"><div class="setup-card"><h2>${page.title}</h2><p>${page.description}</p>
      ${error?`<p class="form-error" role="alert">${enc(error)}</p>`:''}
      ${mode==='setup'&&hasOwner?'<p>The first officer account is already set up.</p>':`<form class="form" method="post" action="/auth/${mode}">
        ${mode==='sign-in'?'':`<label>Your name<input name="name" value="${safeName}" autocomplete="name" maxlength="90" required></label>`}
        <label>Email address<input name="email" type="email" value="${safeEmail}" autocomplete="username" maxlength="240" required></label>
        <label>Password<input name="password" type="password" autocomplete="${mode==='sign-in'?'current-password':'new-password'}"
          maxlength="128" ${mode==='sign-in'?'':'minlength="12"'} required></label>
        ${mode==='setup'?'<label>Render setup key<input name="setupKey" type="password" maxlength="150" autocomplete="off" required></label>':''}
        ${mode==='sign-up'?'<label>Invitation code<input name="invite" id="invite-code" autocomplete="off" maxlength="140" required></label>':''}
        <button class="btn primary" type="submit">${page.button}</button></form>`}
      <div class="setup-options">
        ${mode==='sign-in'?'<a class="btn text" href="/auth/sign-up">I have an invitation</a>':'<a class="btn text" href="/auth/sign-in">Sign in</a>'}
        ${!hasOwner&&mode!=='setup'?'<a class="btn text" href="/auth/setup">Create first officer account</a>':''}
      </div></div></div></main><script type="module" src="/render-auth.mjs"></script></body></html>`,
    {status,headers:{...responseHeaders,'content-type':'text/html; charset=utf-8'}});
  }

  async function storeSession(account,previous) {
    const token=randomBytes(32).toString('base64url');
    await transaction(pool,async client=>{
      if(sessionFormat.test(previous))await client.query('DELETE FROM proofline_sessions WHERE digest=$1',[digest(previous)]);
      await client.query('DELETE FROM proofline_sessions WHERE expires_at<=now()');
      await client.query('INSERT INTO proofline_sessions (digest,account_id,expires_at) VALUES ($1,$2,$3)',
        [digest(token),account.id,new Date(Date.now()+sessionTime)]);
    });
    return redirect('/',cookieName+'='+token+cookieOptions+'; Max-Age='+sessionTime/1000);
  }

  async function setup(credentials,supplied) {
    if(!setupKey||!sameSecret(supplied||'',setupKey))throw new LoginError(denied);
    return transaction(pool,async client=>{
      await client.query('SELECT pg_advisory_xact_lock(141047908)');
      if(await ownerExists(client))throw new LoginError('Setup is complete. Sign in with the officer account.');
      const record=await passwordRecord(credentials.password);
      const id=randomUUID();
      await client.query('INSERT INTO proofline_accounts (id,email,name,password_hash,active,owner) VALUES ($1,$2,$3,$4,true,true)',
        [id,credentials.email,credentials.name,record]);
      return {id};
    });
  }

  async function signUp(credentials,code) {
    if(!inviteFormat.test(code||''))throw new LoginError(denied);
    let account=await lookupEmail(credentials.email);
    if(!account) {
      if(!(await canJoin(credentials.email,code)))throw new LoginError('This invitation is invalid for this account or has expired.');
      const id=randomUUID();
      const record=await passwordRecord(credentials.password);
      await pool.query('INSERT INTO proofline_accounts (id,email,name,password_hash) VALUES ($1,$2,$3,$4) ON CONFLICT (email) DO NOTHING',
        [id,credentials.email,credentials.name,record]);
      account=await lookupEmail(credentials.email);
    }
    if(!account||!(await checkPassword(credentials.password,account.password_hash)))throw new LoginError(denied);
    const joined=await join(account,code);
    if(!joined.ok)throw new LoginError('This invitation is invalid for this account or has expired.');
    if(!account.active)await pool.query('UPDATE proofline_accounts SET active=true WHERE id=$1',[account.id]);
    return account;
  }

  async function handle(request,clientAddress) {
    const mode=new URL(request.url).pathname.split('/').at(-1);
    const previous=cookieToken(request.headers,cookieName);
    if(request.method==='GET'&&Object.hasOwn(pageTypes,mode))return page(mode);
    if(request.method!=='POST'||(!Object.hasOwn(pageTypes,mode)&&mode!=='sign-out'))
      return new Response('Not found',{status:404,headers:responseHeaders});
    if(request.headers.get('origin')!==origin||
      !request.headers.get('content-type')?.startsWith('application/x-www-form-urlencoded'))
      return new Response('Request rejected',{status:403,headers:responseHeaders});
    if(mode==='sign-out') {
      if(sessionFormat.test(previous))await pool.query('DELETE FROM proofline_sessions WHERE digest=$1',[digest(previous)]);
      return redirect('/',cookieName+'='+cookieOptions+'; Max-Age=0');
    }
    const fields=new URLSearchParams(await request.text());
    const email=(fields.get('email')||'').trim().toLowerCase();
    const password=fields.get('password')||'';
    const name=(fields.get('name')||'').trim();
    try {
      checkThrottle('ip',clientAddress,35);
      checkThrottle('email',email.slice(0,240),12);
      if(!emailFormat.test(email)||email.length>240||password.length>128||
        (mode==='sign-in'?!password:password.length<12||!name||name.length>90))throw new LoginError(denied);
      const credentials={email,password,name};
      if(mode==='setup')return storeSession(await setup(credentials,fields.get('setupKey')),previous);
      if(mode==='sign-up')return storeSession(await signUp(credentials,fields.get('invite')),previous);
      const account=await lookupEmail(email);
      const correct=await checkPassword(password,account?.password_hash);
      if(!correct||!account?.active)throw new LoginError(denied);
      return storeSession(account,previous);
    } catch(error) {
      if(!(error instanceof LoginError))throw error;
      return page(mode,{error:error.message,status:400,fields:{email,name}});
    }
  }
  return {authenticate,handle};
}
