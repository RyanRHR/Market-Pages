const V='mp-v40',VF='mp-fotos-v1',VS='mp-share-v1',FOTO='/storage/v1/object/public/fotos/',MAXF=1500;
self.addEventListener('install',e=>{self.skipWaiting()});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!=V&&x!=VF&&x!=VS).map(x=>caches.delete(x)))).then(()=>self.clients.claim()))});
let nPut=0;
/* Etapa 44: nota fiscal recebida pelo "Compartilhar" do celular (share_target) */
self.addEventListener('fetch',e=>{const r=e.request;if(r.method!='POST'||!/\/share-nf$/.test(new URL(r.url).pathname))return;
e.respondWith((async()=>{try{const fd=await r.formData(),f=(fd.getAll('nota')||[]).find(x=>x&&typeof x=='object'&&x.size);
 if(f){const c=await caches.open(VS);await c.put('nf',new Response(f,{headers:{'content-type':f.type||'application/octet-stream','x-nome':encodeURIComponent(f.name||'nota')}}))}}catch(_){}
 return Response.redirect('./index.html?a=nf',303)})())});
async function foto(r){const c=await caches.open(VF),hit=await c.match(r.url);if(hit)return hit;
 const res=await fetch(r.url,{mode:'cors',credentials:'omit'});if(res.ok){await c.put(r.url,res.clone());if(++nPut%50==0)c.keys().then(k=>{if(k.length>MAXF)k.slice(0,k.length-MAXF).forEach(x=>c.delete(x))})}return res}
self.addEventListener('fetch',e=>{const r=e.request;if(r.method!='GET')return;
if(r.url.indexOf(FOTO)>0&&/\d{10,}/.test(r.url)){e.respondWith(foto(r).catch(()=>fetch(r)));return}
if(!r.url.startsWith(self.location.origin))return;
e.respondWith(fetch(r).then(res=>{const c=res.clone();caches.open(V).then(ch=>ch.put(r,c));return res}).catch(()=>caches.match(r,r.mode=='navigate'?{ignoreSearch:true}:undefined)))});
self.addEventListener('push',e=>{let d={title:'Market Pages',body:''};try{d=e.data.json()}catch(_){}
const o={body:d.body,icon:d.icon||'icon-192.png',badge:'badge-96.png',data:{url:d.url||'./'},timestamp:Date.now()};
if(d.image)o.image=d.image;if(Array.isArray(d.act)&&d.act.length)o.actions=d.act.slice(0,2);if(d.req)o.requireInteraction=true;if(d.tag){o.tag=d.tag;o.renotify=true}
e.waitUntil(self.registration.showNotification(d.title,o))});
self.addEventListener('notificationclick',e=>{e.notification.close();const u=(e.notification.data&&e.notification.data.url)||'./',v=u.indexOf('#venc')>=0,pm=/#ped=(.+)$/.exec(u);
e.waitUntil(clients.matchAll({type:'window',includeUncontrolled:true}).then(l=>{if(l.length){const c=l[0];if(v)c.postMessage({mp:'venc'});else if(pm)c.postMessage({mp:'ped',id:decodeURIComponent(pm[1])});return c.focus()}return clients.openWindow(u)}))});
