const CACHE='roadtrace-shell-v0.1.3';
const SHELL=['./','./index.html','./style.css','./app.js','./geo.js','./storage.js','./map.js','./charts.js','./analytics.js','./telemetry-chart.js','./manifest.webmanifest','./icon-180.png','./icon-192.png','./icon-512.png'];
self.addEventListener('install',event=>{
  event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(SHELL)).then(()=>self.skipWaiting()));
});
self.addEventListener('activate',event=>{
  event.waitUntil(Promise.all([caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('roadtrace-shell-')&&k!==CACHE).map(k=>caches.delete(k)))),self.clients.claim()]));
});
self.addEventListener('fetch',event=>{
  const url=new URL(event.request.url);
  // Never intercept OpenStreetMap tiles or elevation API requests. Normal browser cache applies.
  if(event.request.method!=='GET'||url.origin!==self.location.origin) return;
  event.respondWith(caches.match(event.request).then(cached=>cached||fetch(event.request)));
});
