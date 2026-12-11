const V='mp-v14';
self.addEventListener('install',e=>{self.skipWaiting()});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!=V).map(x=>caches.delete(x)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{const r=e.request;if(r.method!='GET'||!r.url.startsWith(self.location.origin))return;
e.respondWith(fetch(r).then(res=>{const c=res.clone();caches.open(V).then(ch=>ch.put(r,c));return res}).catch(()=>caches.match(r,r.mode=='navigate'?{ignoreSearch:true}:undefined)))});
self.addEventListener('push',e=>{let d={title:'Market Pages',body:''};try{d=e.data.json()}catch(_){}const o={body:d.body,icon:'icon-192.png',badge:'icon-192.png',data:{url:d.url||'./'}};if(d.tag){o.tag=d.tag;o.renotify=true}e.waitUntil(self.registration.showNotification(d.title,o))});
self.addEventListener('notificationclick',e=>{e.notification.close();const u=(e.notification.data&&e.notification.data.url)||'./',v=u.indexOf('#venc')>=0;e.waitUntil(clients.matchAll({type:'window',includeUncontrolled:true}).then(l=>{if(l.length){const c=l[0];if(v)c.postMessage({mp:'venc'});return c.focus()}return clients.openWindow(u)}))});
