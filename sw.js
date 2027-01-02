// Aplikácia funguje bez internetu: súbory sa berú z telefónu a novšie sa stiahnu na pozadí.
const C='rosnicka-v21';
const FILES=['./','calc.js','mapa.js','okresy.json','manifest.webmanifest','baloo-latin.woff2','baloo-latin-ext.woff2','figtree-latin.woff2','figtree-latin-ext.woff2','icon-180.png','icon-192.png','icon-512.png'];
addEventListener('install',e=>e.waitUntil(caches.open(C).then(c=>c.addAll(FILES.map(f=>new Request(f,{cache:'reload'})))).then(()=>skipWaiting())));
addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(n=>n.startsWith('rosnicka-')&&n!==C).map(n=>caches.delete(n)))).then(()=>clients.claim())));
addEventListener('fetch',e=>{
  const u=new URL(e.request.url);
  if(e.request.method!=='GET'||u.origin!==location.origin||!u.href.startsWith(registration.scope)||u.pathname.includes('/data/'))return;
  const key=e.request.mode==='navigate'?registration.scope:u.origin+u.pathname;
  const fresh=fetch(key,{cache:'no-cache'}).then(async r=>{if(r.ok&&!r.redirected)await(await caches.open(C)).put(key,r.clone());return r});
  e.waitUntil(fresh.catch(()=>{}));
  e.respondWith(caches.open(C).then(c=>c.match(key)).then(r=>r||fresh));
});
