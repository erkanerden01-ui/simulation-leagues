// Separate Cloudflare Worker. Bind private KV PUSH_STORE and secret PUSH_KEY.
const ROOT="https://raw.githubusercontent.com/erkanerden01-ui/simulation-leagues/main/";
const SITE="https://simulation-leagues.pages.dev/";
const enc=new TextEncoder(), b64=b=>btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
const un64=s=>Uint8Array.from(atob(s.replace(/-/g,"+").replace(/_/g,"/").padEnd(Math.ceil(s.length/4)*4,"=")),c=>c.charCodeAt(0));
function concat(...xs){const b=new Uint8Array(xs.reduce((n,x)=>n+x.length,0));let i=0;for(const x of xs){b.set(x,i);i+=x.length}return b}
function json(v,status=200){return new Response(JSON.stringify(v),{status,headers:{"Content-Type":"application/json","Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}})}
function asset(body,type){return new Response(body,{headers:{"Content-Type":type,"Cache-Control":"no-store","X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer"}})}
async function equal(a,b){if(typeof b!=="string"||b.length<16||typeof a!=="string")return false;const [x,y]=await Promise.all([a,b].map(s=>crypto.subtle.digest("SHA-256",enc.encode(s))));let diff=0;for(let i=0;i<32;i++)diff|=new Uint8Array(x)[i]^new Uint8Array(y)[i];return diff===0}
async function allowed(req,env){return equal(req.headers.get("Authorization")?.replace(/^Bearer /,""),env.PUSH_KEY)}
async function source(path){const r=await fetch(ROOT+path+"?t="+Math.floor(Date.now()/60000),{cache:"no-store",signal:AbortSignal.timeout(12000)});if(!r.ok)throw Error("Fixture source unavailable");return r.json()}
function releases(data){return Object.values(data.leagues||{}).flatMap(l=>l.matches||[]).filter(m=>m.videoPublication==="published"&&!m.videoUpcoming&&/^[\w-]{11}$/.test(m.videoId||""))}
async function keys(env){const saved=await env.PUSH_STORE.get("vapid",{type:"json"});if(saved)return saved;const pair=await crypto.subtle.generateKey({name:"ECDSA",namedCurve:"P-256"},true,["sign","verify"]);const v={public:b64(await crypto.subtle.exportKey("raw",pair.publicKey)),private:await crypto.subtle.exportKey("jwk",pair.privateKey)};await env.PUSH_STORE.put("vapid",JSON.stringify(v));return v}
function validSubscription(s){try{const u=new URL(s.endpoint);return u.protocol==="https:"&&!u.username&&!u.password&&!u.port&&(/(^|\.)push\.apple\.com$/.test(u.hostname))&&s.endpoint.length<2048&&un64(s.keys.p256dh).length===65&&un64(s.keys.auth).length===16}catch{return false}}
async function hkdf(ikm,salt,info,length){const k=await crypto.subtle.importKey("raw",ikm,"HKDF",false,["deriveBits"]);return new Uint8Array(await crypto.subtle.deriveBits({name:"HKDF",hash:"SHA-256",salt,info},k,length*8))}
async function encrypted(sub,payload){
 const ua=un64(sub.keys.p256dh),auth=un64(sub.keys.auth),pair=await crypto.subtle.generateKey({name:"ECDH",namedCurve:"P-256"},true,["deriveBits"]);
 const server=new Uint8Array(await crypto.subtle.exportKey("raw",pair.publicKey));
 const client=await crypto.subtle.importKey("raw",ua,{name:"ECDH",namedCurve:"P-256"},false,[]);
 const shared=new Uint8Array(await crypto.subtle.deriveBits({name:"ECDH",public:client},pair.privateKey,256));
 const ikm=await hkdf(shared,auth,concat(enc.encode("WebPush: info\0"),ua,server),32);
 const salt=crypto.getRandomValues(new Uint8Array(16)),cek=await hkdf(ikm,salt,enc.encode("Content-Encoding: aes128gcm\0"),16),nonce=await hkdf(ikm,salt,enc.encode("Content-Encoding: nonce\0"),12);
 const aes=await crypto.subtle.importKey("raw",cek,"AES-GCM",false,["encrypt"]),plain=concat(enc.encode(JSON.stringify(payload)),Uint8Array.of(2));
 if(plain.length>3900)throw Error("Payload too large");
 const cipher=new Uint8Array(await crypto.subtle.encrypt({name:"AES-GCM",iv:nonce,tagLength:128},aes,plain));
 return concat(salt,Uint8Array.of(0,0,16,0,server.length),server,cipher);
}
async function send(env,sub,payload){
 if(!validSubscription(sub))throw Error("Invalid subscription");
 const k=await keys(env),aud=new URL(sub.endpoint).origin;
 const claims={aud,exp:Math.floor(Date.now()/1000)+3600,sub:"https://simulation-leagues.pages.dev/"};
 const token=b64(enc.encode(JSON.stringify({typ:"JWT",alg:"ES256"})))+"."+b64(enc.encode(JSON.stringify(claims)));
 const signer=await crypto.subtle.importKey("jwk",k.private,{name:"ECDSA",namedCurve:"P-256"},false,["sign"]);
 const signature=await crypto.subtle.sign({name:"ECDSA",hash:"SHA-256"},signer,enc.encode(token));
 const result=await fetch(sub.endpoint,{method:"POST",redirect:"error",headers:{"Authorization":"vapid t="+token+"."+b64(signature)+", k="+k.public,"TTL":"3600","Urgency":"high","Content-Encoding":"aes128gcm","Content-Type":"application/octet-stream"},body:await encrypted(sub,payload),signal:AbortSignal.timeout(15000)});
 if(result.status===404||result.status===410){await env.PUSH_STORE.delete("subscriber");throw Error("Subscription expired")}
 if(!result.ok)throw Error("Push service HTTP "+result.status);
}
async function tick(env){
 const subscriber=await env.PUSH_STORE.get("subscriber",{type:"json"});if(!subscriber)return;
 const [data,test]=await Promise.all([source("data.json"),source("push/test-request.json")]);
 const delivered=new Set(subscriber.delivered||[]);
 if(test.id&&test.id!=="none"&&test.id!==subscriber.testId){
  await send(env,subscriber.subscription,{title:"Simulation Leagues · Test",body:"Bildirim sistemi aktif! ⚽",url:SITE,tag:"sl-test-"+test.id});
  subscriber.testId=test.id;await env.PUSH_STORE.put("subscriber",JSON.stringify(subscriber));
 }
 for(const m of releases(data).filter(m=>!delivered.has(m.videoId)).slice(0,10)){
  await send(env,subscriber.subscription,{title:"Yeni maç yayınlandı ⚽",body:m.home+" - "+m.away+" · "+m.week+". hafta",url:"https://www.youtube.com/watch?v="+m.videoId,tag:"sl-"+m.videoId});
  delivered.add(m.videoId);subscriber.delivered=[...delivered];await env.PUSH_STORE.put("subscriber",JSON.stringify(subscriber));
 }
}
const PAGE='<!doctype html><html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#101c2e"><meta name="apple-mobile-web-app-capable" content="yes"><link rel="manifest" href="/manifest.webmanifest"><link rel="apple-touch-icon" href="/icon.svg"><title>Simulation Leagues Bildirimleri</title><style>body{background:#101c2e;color:#e7edf6;font:16px system-ui;margin:0;min-height:100dvh;display:grid;place-items:center}main{width:min(88%,420px);padding:20px;box-sizing:border-box}h1{font-size:25px}p{line-height:1.5;color:#b7c8de}input,button{box-sizing:border-box;width:100%;border-radius:12px;padding:13px;margin-top:10px;font:inherit}input{background:#192b42;color:#fff;border:1px solid #41536e}button{background:#1f9e79;color:#fff;border:0;font-weight:700}button:disabled{opacity:.5}small{color:#b7c8de}#status{min-height:40px}</style></head><body><main><small>SIMULATION LEAGUES</small><h1>Maç bildirimleri</h1><p id="instructions">iPhone: Safari → Paylaş → Ana Ekrana Ekle. Ardından ana ekrandaki simgeyi aç.</p><label for="key">Özel kurulum kodu</label><input id="key" type="password" autocomplete="off"><button id="enable">Bildirimleri etkinleştir</button><p id="status" role="status"></p><small>Yalnızca yayınlanan maçlar için bildirim gönderilir. Bildirimleri iPhone ayarlarından kapatabilirsin.</small></main><script src="/setup.js"></script></body></html>';
const SETUP='const $=id=>document.getElementById(id);const standalone=window.matchMedia("(display-mode: standalone)").matches||navigator.standalone===true;if(standalone)$("instructions").textContent="Kurulum kodunu gir ve bildirimlere izin ver.";function msg(t){$("status").textContent=t}function decode(s){return Uint8Array.from(atob(s.replace(/-/g,"+").replace(/_/g,"/").padEnd(Math.ceil(s.length/4)*4,"=")),c=>c.charCodeAt(0))}async function api(path,key,data){const r=await fetch(path,{method:"POST",headers:{"Authorization":"Bearer "+key,"Content-Type":"application/json"},body:JSON.stringify(data||{})});const j=await r.json();if(!r.ok)throw Error(j.error||"Kurulum başarısız");return j}const supported=standalone&&"serviceWorker" in navigator&&"PushManager" in window&&"Notification" in window;let ready;if(supported){ready=navigator.serviceWorker.register("/sw.js").then(()=>navigator.serviceWorker.ready);ready.catch(()=>msg("Bildirim altyapısı yüklenemedi."))}else{$("enable").disabled=true;msg("Önce ana ekrana ekleyip simgeden aç. iOS 16.4 veya üzeri gerekli.")}$("enable").onclick=async()=>{const key=$("key").value.trim();if(!key){msg("Kurulum kodunu gir.");return}$("enable").disabled=true;try{const permission=await Notification.requestPermission();if(permission!=="granted")throw Error("Bildirim izni verilmedi.");const registration=await ready;const v=await api("/api/key",key);let sub=await registration.pushManager.getSubscription();if(!sub)sub=await registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:decode(v.public)});await api("/api/subscribe",key,sub.toJSON());$("key").value="";msg("✅ Telefon kaydedildi. Test bildirimi gönderilebilir.");$("enable").textContent="Etkin"}catch(e){msg(e.message);$("enable").disabled=false}};';
const SW='self.addEventListener("install",e=>e.waitUntil(self.skipWaiting()));self.addEventListener("activate",e=>e.waitUntil(self.clients.claim()));self.addEventListener("push",e=>{let p={};try{p=e.data.json()}catch{}e.waitUntil(self.registration.showNotification(p.title||"Simulation Leagues",{body:p.body||"Yeni maç bildirimi",icon:"/icon.svg",tag:p.tag||"sl-match",data:{url:p.url||"https://simulation-leagues.pages.dev/"}}))});self.addEventListener("notificationclick",e=>{e.notification.close();let url="https://simulation-leagues.pages.dev/";try{const u=new URL(e.notification.data.url);if(u.origin==="https://simulation-leagues.pages.dev"||u.origin==="https://www.youtube.com")url=u.href}catch{}e.waitUntil(self.clients.openWindow(url))});';
const ICON='<svg xmlns="http://www.w3.org/2000/svg" width="192" height="192" viewBox="0 0 192 192"><rect width="192" height="192" rx="38" fill="#101c2e"/><circle cx="96" cy="82" r="45" fill="#24ba8c"/><path d="m96 54 22 16-8 25H82l-8-25z" fill="#101c2e"/><path d="m96 37 0 17m43 14-21 2m5 46-13-21m-41 21 13-21M53 68l21 2" stroke="#101c2e" stroke-width="6"/><text x="96" y="151" fill="#fff" text-anchor="middle" font-family="system-ui" font-size="30" font-weight="700">SL</text></svg>';
export default {async fetch(req,env){
 const path=new URL(req.url).pathname;
 if(req.method==="GET"){
  if(path==="/")return asset(PAGE,"text/html; charset=utf-8");
  if(path==="/setup.js")return asset(SETUP,"application/javascript");
  if(path==="/sw.js")return asset(SW,"application/javascript");
  if(path==="/icon.svg")return asset(ICON,"image/svg+xml");
  if(path==="/manifest.webmanifest")return asset(JSON.stringify({id:"/",name:"Simulation Leagues Bildirimleri",short_name:"SL Bildirim",start_url:"/",scope:"/",display:"standalone",background_color:"#101c2e",theme_color:"#101c2e",icons:[{src:"/icon.svg",sizes:"any",type:"image/svg+xml"}]}),"application/manifest+json");
  return json({error:"Not found"},404);
 }
 if(req.method!=="POST"||!["/api/key","/api/subscribe"].includes(path))return json({error:"Not found"},404);
 if(!env.PUSH_STORE||!env.PUSH_KEY)return json({error:"Bildirim servisi henüz yapılandırılmadı."},503);
 if(!await allowed(req,env))return json({error:"Kurulum kodu yanlış."},401);
 try{
  if(path==="/api/key")return json({public:(await keys(env)).public});
  const body=await req.text();if(body.length>8192)return json({error:"Geçersiz kayıt."},400);
  const subscription=JSON.parse(body);if(!validSubscription(subscription))return json({error:"Geçerli iPhone aboneliği gerekli."},400);
  const [data,test]=await Promise.all([source("data.json"),source("push/test-request.json")]);
  const current=await env.PUSH_STORE.get("subscriber",{type:"json"});
  const same=current?.subscription?.endpoint===subscription.endpoint;
  await env.PUSH_STORE.put("subscriber",JSON.stringify({subscription,delivered:same?current.delivered:releases(data).map(m=>m.videoId),testId:same?current.testId:test.id}));
  return json({ok:true});
 }catch{return json({error:"Kayıt tamamlanamadı. Tekrar dene."},500)}
},async scheduled(event,env,ctx){ctx.waitUntil(tick(env).catch(e=>console.error("Push tick:",e.message)))}};
