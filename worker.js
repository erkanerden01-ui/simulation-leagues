// Deploy as a Cloudflare Worker (ES module). All credentials are secret bindings.
const REPO="erkanerden01-ui/simulation-leagues", BRANCH="main";
const ORIGINS=new Set(["https://erkanerden01-ui.github.io","https://simulation-leagues.pages.dev"]);
const TYPES=new Set(["Normal","Penaltı","Frikik","Kendi kalesine"]);
class Problem extends Error {constructor(status,message){super(message);this.status=status}}
function check(v,message,status=400){if(!v)throw new Problem(status,message)}
function editableMatch(m){return m?.status==="finished"&&m.goalEventsComplete===true&&Array.isArray(m.goalEvents)&&m.goalEvents.length===m.homeGoals+m.awayGoals}
function editBase(m){return JSON.stringify([m.revision||0,m.homeGoals,m.awayGoals,m.goalOrderKnown===true,(m.goalEvents||[]).map(e=>[e.team,e.scorer,e.assist??null,e.type]),(m.missedPenalties||[]).map(e=>[e.team,e.player])])}
function applyResult(data,rosters,input,recordedAt){
 check(input&&input.season===data.season&&["sl","ucl"].includes(input.league),"Geçersiz sezon veya lig.");
 const l=data.leagues[input.league],m=l.matches.find(m=>m.id===input.matchId);
 check(m&&m.week===input.week&&m.home===input.home&&m.away===input.away,"Fikstür eşleşmiyor.",409);
 const editing=m.status==="finished";
 if(editing){
   check(input.edit===true&&editableMatch(m),"Bu maç düzenlemeye açık değil veya ayrıntılı gol arşivi eksik.",409);
   check(typeof input.editBase==="string"&&input.editBase===editBase(m),"Maç başka bir işlemle değişti. Güncel kaydı açıp düzenlemeyi yeniden başlatın.",409);
   check(Array.isArray(input.missedPenalties),"Düzenlemede kaçan penaltı listesi gerekli.");
 }else check(input.edit!==true&&["scheduled","unverified"].includes(m.status),"Bu maç zaten kaydedilmiş veya değiştirilemez.",409);
 const ordered=!editing||m.goalOrderKnown===true||m.homeGoals+m.awayGoals===0;
 const snapshots={};
 for(const t of [m.home,m.away]){
   const r=rosters.teams[t],s=input.rosterSnapshots?.[t];
   check(r?.status==="club-source"&&Array.isArray(s)&&s.length>0&&new Set(s).size===s.length&&s.every(p=>typeof p==="string"&&r.players.includes(p)),"Geçerli takım kadrosu gerekli: "+t);
   snapshots[t]=r.players.slice();
 }
 check(Array.isArray(input.goalEvents)&&input.goalEvents.length<=100,"Geçersiz gol listesi.");
 let homeGoals=0,awayGoals=0,ownGoals=0,assists=0;
 const stats=new Map();
 function add(team,player,kind){const key=JSON.stringify([team,player]),r=stats.get(key)||{team,player,goals:0,assists:0};r[kind]++;stats.set(key,r)}
 const events=input.goalEvents.map(e=>{
   check(e&&[m.home,m.away].includes(e.team)&&(TYPES.has(e.type)||(editing&&e.type==="Belirtilmedi")),"Geçersiz gol olayı.");
   const own=e.type==="Kendi kalesine",scorerTeam=own?(e.team===m.home?m.away:m.home):e.team;
   check(snapshots[scorerTeam].includes(e.scorer),"Golcü seçili kadroda değil.");
   const assist=e.assist??null;
   check(assist===null||((e.type==="Normal"||editing&&e.type==="Belirtilmedi")&&snapshots[e.team].includes(assist)&&assist!==e.scorer),"Geçersiz asist.");
   if(e.team===m.home)homeGoals++;else awayGoals++;
   if(own)ownGoals++;else add(e.team,e.scorer,"goals");
   if(assist!==null){assists++;add(e.team,assist,"assists")}
   return {team:e.team,scorerTeam,scorer:e.scorer,assist,type:e.type,score:ordered?homeGoals+"-"+awayGoals:null};
 });
 check(input.homeGoals===homeGoals&&input.awayGoals===awayGoals,"Skor ve gol olayları uyuşmuyor.");
 let missedPenalties;
 if(Object.hasOwn(input,"missedPenalties")){
   check(Array.isArray(input.missedPenalties)&&input.missedPenalties.length<=100,"Geçersiz kaçan penaltı listesi.");
   missedPenalties=input.missedPenalties.map(e=>{check(e&&[m.home,m.away].includes(e.team)&&typeof e.player==="string"&&snapshots[e.team].includes(e.player),"Penaltıyı kullanan oyuncu takım kadrosunda değil.");return {team:e.team,player:e.player,outcome:"missed",source:"match-editor"};});
 }
 Object.assign(m,{status:"finished",homeGoals,awayGoals,playerStats:[...stats.values()],goalEvents:events,goalEventsComplete:true,goalOrderKnown:ordered,ownGoals,assists,unassisted:events.length-assists,rosterSnapshots:snapshots,recordedAt:m.recordedAt||recordedAt,recordedBy:m.recordedBy||"match-editor",revision:(m.revision||0)+1,...(editing?{updatedAt:recordedAt,updatedBy:"match-editor"}:{})});
 if(missedPenalties!==undefined)m.missedPenalties=missedPenalties;
 const finished=l.matches.filter(x=>x.status==="finished"&&Number.isInteger(x.homeGoals)&&Number.isInteger(x.awayGoals));
 const totals=new Map();
 for(const x of finished){
   check(Array.isArray(x.playerStats)&&x.playerStats.reduce((s,z)=>s+z.goals,0)+(x.ownGoals||0)===x.homeGoals+x.awayGoals,"Arşiv gol kayıtları tutarsız; işlem durduruldu.",409);
   for(const z of x.playerStats){const id=JSON.stringify([z.team,z.player]),v=totals.get(id)||{team:z.team,player:z.player,goals:0,assists:0};v.goals+=z.goals;v.assists+=z.assists;totals.set(id,v)}
 }
 for(const kind of ["goals","assists"]){
   const oldOrder=new Map((l[kind]||[]).map((p,i)=>[JSON.stringify([p.team,p.player]),i])),other=kind==="goals"?"assists":"goals";
   l[kind]=[...totals.values()].filter(v=>v[kind]>0).map(v=>({...v,count:v[kind]})).sort((a,b)=>b.count-a.count||(input.league==="ucl"?a.player.localeCompare(b.player,"tr"):b[other]-a[other])||(oldOrder.get(JSON.stringify([a.team,a.player]))??9999)-(oldOrder.get(JSON.stringify([b.team,b.player]))??9999)||a.player.localeCompare(b.player,"tr"));
 }
 l.statsWeek=Math.max(...finished.map(x=>x.week));if(!l.snapshot)l.snapshotWeek=l.statsWeek;
 const weekMatches=finished.filter(x=>x.week===m.week),weekGoals=weekMatches.reduce((s,x)=>s+x.homeGoals+x.awayGoals,0),weekAssists=weekMatches.reduce((s,x)=>s+(x.assists??x.playerStats.reduce((n,p)=>n+p.assists,0)),0);
 if(Array.isArray(l.weeklyStats)){
   const existing=l.weeklyStats.find(x=>x.week===m.week)||{};
   l.weeklyStats=l.weeklyStats.filter(x=>x.week!==m.week).concat({...existing,week:m.week,matches:weekMatches.length,goals:weekGoals,assists:weekAssists,penalties:weekMatches.flatMap(x=>x.goalEvents||[]).filter(e=>e.type==="Penaltı").length,ownGoals:weekMatches.reduce((s,x)=>s+(x.ownGoals||0),0)}).sort((a,b)=>a.week-b.week);
   l.weeklyAssists=(l.weeklyAssists||[]).filter(x=>x.week!==m.week).concat({week:m.week,assists:weekAssists}).sort((a,b)=>a.week-b.week);
 }else{l.weeklyStats={...l.weeklyStats,[m.week]:{matches:weekMatches.length,goals:weekGoals,assists:weekAssists}};l.weeklyAssists={...l.weeklyAssists,[m.week]:weekAssists}}
 return m;
}
async function equalKey(value,secret){
 if(typeof secret!=="string"||secret.length<43||typeof value!=="string"||value.length!==secret.length)return false;
 const enc=new TextEncoder(),[a,b]=await Promise.all([crypto.subtle.digest("SHA-256",enc.encode(value)),crypto.subtle.digest("SHA-256",enc.encode(secret))]);
 const x=new Uint8Array(a),y=new Uint8Array(b);let diff=0;for(let i=0;i<x.length;i++)diff|=x[i]^y[i];return diff===0;
}
async function gh(env,path,method="GET",body,raw=false){
 const headers={"Authorization":"Bearer "+env.GITHUB_TOKEN,"Accept":raw?"application/vnd.github.raw+json":"application/vnd.github+json","User-Agent":"Simulation-Leagues-Editor","X-GitHub-Api-Version":"2022-11-28"};
 if(body)headers["Content-Type"]="application/json";
 const res=await fetch("https://api.github.com/repos/"+REPO+path,{method,headers,body:body?JSON.stringify(body):undefined});
 if(!res.ok)throw new Problem(res.status===409||res.status===422?409:502,"GitHub kaydı tamamlanamadı. Sonuçları yenileyip tekrar deneyin.");
 return raw?res.text():res.json();
}
const cors={"Access-Control-Allow-Methods":"POST, OPTIONS","Access-Control-Allow-Headers":"Authorization, Content-Type","Cache-Control":"no-store","Vary":"Origin","X-Content-Type-Options":"nosniff"};
export default {async fetch(req,env){
 const origin=req.headers.get("Origin"),headers={...cors,...(ORIGINS.has(origin)?{"Access-Control-Allow-Origin":origin}:{})};
 const json=(value,status=200)=>new Response(JSON.stringify(value),{status,headers:{...headers,"Content-Type":"application/json; charset=utf-8"}});
 try{
   check(ORIGINS.has(origin),"Erişim reddedildi.",403);
   if(req.method==="OPTIONS")return new Response(null,{status:204,headers});
   const path=new URL(req.url).pathname;
   check(req.method==="POST"&&["/check","/submit","/roster"].includes(path),"Bulunamadı.",404);
   check(env.GITHUB_TOKEN&&env.EDITOR_KEY,"Servis henüz yapılandırılmadı.",503);
   check(await equalKey(req.headers.get("Authorization")?.replace(/^Bearer /,""),env.EDITOR_KEY),"Bağlantı geçersiz veya iptal edilmiş.",401);
   if(path==="/check")return json({ok:true,fullRoster:true,missedPenalties:true,editMatches:true});
   const branch=await gh(env,"/git/ref/heads/"+BRANCH),head=branch.object.sha;
   check(Number(req.headers.get("Content-Length")||0)<=65536,"İstek çok büyük.",413);
   const raw=await req.text();check(raw.length<=65536,"İstek çok büyük.",413);
   let input;try{input=JSON.parse(raw)}catch{throw new Problem(400,"Geçersiz kayıt.")}
   const [dataText,rosterText,html,commit]=await Promise.all([
     gh(env,"/contents/data.json?ref="+head,"GET",undefined,true),
     gh(env,"/contents/rosters.json?ref="+head,"GET",undefined,true),
     gh(env,"/contents/index.html?ref="+head,"GET",undefined,true),
     gh(env,"/git/commits/"+head)
   ]);
   const data=JSON.parse(dataText),rosters=JSON.parse(rosterText);
   if(path==="/roster"){
     const team=input?.team,player=typeof input?.player==="string"?input.player.normalize("NFC").trim().replace(/\s+/g," "):"";
     check(typeof team==="string"&&Object.hasOwn(rosters.teams,team),"Geçersiz takım.");
     check(player.length>=2&&player.length<=100&&/^[\p{L}\p{M}\p{N} .’'()\-]+$/u.test(player),"Geçerli oyuncu adı girin.");
     const roster=rosters.teams[team],normalize=s=>s.normalize("NFKD").replace(/\p{M}/gu,"").toLowerCase().replace(/ı/g,"i").replace(/[^\p{L}\p{N}]/gu,"");
     check(!roster.players.some(p=>normalize(p)===normalize(player)),"Oyuncu zaten kadroda.");
     roster.players.push(player);
     roster.editorAdded=[...(roster.editorAdded||[]),{player,recordedAt:new Date().toISOString(),source:"FC 27 match editor"}];
     const tree=await gh(env,"/git/trees","POST",{base_tree:commit.tree.sha,tree:[{path:"rosters.json",mode:"100644",type:"blob",content:JSON.stringify(rosters,null,2)+"\n"}]});
     const saved=await gh(env,"/git/commits","POST",{message:"Add simulation roster player: "+team+" / "+player,tree:tree.sha,parents:[head]});
     await gh(env,"/git/refs/heads/"+BRANCH,"PATCH",{sha:saved.sha,force:false});
     return json({ok:true,roster,commit:saved.sha});
   }
   const m=applyResult(data,rosters,input,new Date().toISOString());
   const next=JSON.stringify(data,null,2)+"\n";
   const pattern=/<script id="data" type="application\/json">[\s\S]*?<\/script>/;
   check(pattern.test(html),"Site veri şablonu değişmiş; kayıt durduruldu.",409);
   const nextHtml=html.replace(pattern,()=>'<script id="data" type="application/json">\n'+next.replace(/</g,"\\u003c")+"</script>");
   const tree=await gh(env,"/git/trees","POST",{base_tree:commit.tree.sha,tree:[{path:"data.json",mode:"100644",type:"blob",content:next},{path:"index.html",mode:"100644",type:"blob",content:nextHtml}]});
   const saved=await gh(env,"/git/commits","POST",{message:(input.edit===true?"Correct match result: ":"Match result: ")+m.id+" "+m.homeGoals+"-"+m.awayGoals,tree:tree.sha,parents:[head]});
   await gh(env,"/git/refs/heads/"+BRANCH,"PATCH",{sha:saved.sha,force:false});
   return json({ok:true,matchId:m.id,score:[m.homeGoals,m.awayGoals],match:m,commit:saved.sha});
 }catch(e){return json({ok:false,error:e instanceof Problem?e.message:"Kayıt tamamlanamadı. Lütfen tekrar deneyin."},e instanceof Problem?e.status:500)}
}};
