const CACHE='budget-family-shell-'+self.registration.scope+'-v564-personal-header-1';
const FILES=['./','./index.html','./app.js','./debt.js','./appearance.js','./config.js','./manifest.webmanifest','./icon-180.png','./icon-192.png','./icon-512.png'];
self.addEventListener('install',e=>e.waitUntil((async()=>{const c=await caches.open(CACHE);await c.addAll(FILES.map(url=>new Request(url,{cache:'reload'})));await self.skipWaiting();})()));
self.addEventListener('activate',e=>e.waitUntil((async()=>{for(const k of await caches.keys())if(k.startsWith('budget-family-shell-'+self.registration.scope+'-')&&k!==CACHE)await caches.delete(k);await self.clients.claim();})()));
self.addEventListener('fetch',e=>{
 const u=new URL(e.request.url);
 if(e.request.method!=='GET'||u.origin!==self.location.origin||!u.href.startsWith(self.registration.scope))return;
 if(!FILES.some(f=>new URL(f,self.registration.scope).pathname===u.pathname))return;
 e.respondWith((async()=>{try{return await fetch(e.request);}catch{const c=await caches.open(CACHE);return await c.match(e.request,{ignoreSearch:true})||Response.error();}})());
});

