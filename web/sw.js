const cacheKey='proofline-workspace-v3';
const files=['/','/workspace-data.css','/icons.css','/workspace-app.mjs','/workspace-screens.mjs','/workspace-ui.mjs','/ps03.mjs','/lab.mjs','/workspace-sql.js',
  '/vendor/sql-wasm.js','/vendor/sql-wasm.wasm','/hero.webp','/icon-192.png','/icon-512.png','/icon-maskable.png',
  '/manrope.woff2','/space-grotesk.woff2','/lucide.woff2','/manifest.webmanifest'];
self.addEventListener('install',event=>event.waitUntil((async()=>{
  const cache=await caches.open(cacheKey);
  await cache.addAll(files);
  await self.skipWaiting();
})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  const keys=await caches.keys();
  await Promise.all(keys.filter(key=>key.startsWith('proofline-') && key!==cacheKey).map(key=>caches.delete(key)));
  await self.clients.claim();
})()));
self.addEventListener('fetch',event=>{
  const {request}=event;
  const url=new URL(request.url);
  if(request.method!=='GET' || url.origin!==self.location.origin) return;
  if(request.mode==='navigate' && url.pathname==='/') {
    event.respondWith(fetch(request).catch(()=>caches.match('/')));
  } else if(files.includes(url.pathname) && url.pathname!=='/') {
    event.respondWith(caches.match(request,{ignoreSearch:true}).then(cached=>cached||fetch(request)));
  }
});
