import fs from 'node:fs';
const channel='UCj3iRWx82P6pbTIgMpV_vmA';
const clone=x=>JSON.parse(JSON.stringify(x));
const norm=s=>String(s).toLocaleLowerCase('tr').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/ı/g,'i').replace(/ø/g,'o').replace(/[^a-z0-9]/g,'');
const aliases={'Como':['Como 1907'],'Shakhtar Donetsk':['Shakhtar'],'AEK Athens':['AEK Atina','AEK'],'AS Roma':['Roma'],'Sabah FK':['Sabah'],'RC Lens':['Lens'],'VfB Stuttgart':['Stuttgart'],'LASK':['LASK Linz'],'Bayern Münih':['Bayern Munich'],'Bodø/Glimt':['Bodo Glimt'],'Borussia Dortmund':['Dortmund'],'Manchester United':['Man United','Man Utd'],'Manchester City':['Man City'],'PSG':['Paris Saint Germain'],'Sporting CP':['Sporting','Sporting Lizbon'],'Viking FK':['Viking'],'Slavia Prag':['Slavia Prague'],'Slovan Bratislava':['Slovan'],'RB Leipzig':['Leipzig'],'PSV':['PSV Eindhoven'],'Club Brugge':['Brugge'],'Gaziantep FK':['Gaziantep'],'Amed SK':['Amedspor','Amed'],'Çorum FK':['Çorum'],'Erzurum FK':['Erzurumspor FK','Erzurumspor'],'Çaykur Rizespor':['Rizespor'],'Başakşehir':['İstanbul Başakşehir','RAMS Başakşehir'],'Alanyaspor':['Corendon Alanyaspor']};
const variants=n=>[n,...(aliases[n]||[])].map(norm);
const fin=m=>m.status==='finished';
function assert(x,m){if(!x)throw Error(m)}
function audit(d){
 const used=new Set(),ids=new Set();let result={};
 for(const [k,l] of Object.entries(d.leagues)){
  let goals=0,assists=0,own=0,finished=0;const totals=new Map();
  for(const m of l.matches){
   assert(!ids.has(m.id),'Duplicate match '+m.id);ids.add(m.id);
   assert(l.teams[m.home]&&l.teams[m.away]&&m.home!==m.away,'Invalid fixture '+m.id);
   if(m.videoId){assert(/^[\w-]{11}$/.test(m.videoId)&&!used.has(m.videoId),'Invalid or duplicate video '+m.id);used.add(m.videoId)}
   if(!fin(m))continue;finished++;
   assert(Number.isInteger(m.homeGoals)&&Number.isInteger(m.awayGoals)&&m.homeGoals>=0&&m.awayGoals>=0,'Invalid score '+m.id);
   const rows=m.playerStats||[],g=rows.reduce((s,p)=>s+p.goals,0),a=rows.reduce((s,p)=>s+p.assists,0);
   assert(g+(m.ownGoals||0)===m.homeGoals+m.awayGoals,'Goal mismatch '+m.id);
   assert(m.assists==null||m.assists===a,'Assist mismatch '+m.id);
   goals+=g;assists+=a;own+=m.ownGoals||0;
   for(const p of rows){assert([m.home,m.away].includes(p.team)&&Number.isInteger(p.goals)&&Number.isInteger(p.assists)&&p.goals>=0&&p.assists>=0,'Invalid player '+m.id);const id=JSON.stringify([p.team,p.player]),v=totals.get(id)||{team:p.team,player:p.player,goals:0,assists:0};v.goals+=p.goals;v.assists+=p.assists;totals.set(id,v)}
  }
  // Recompute only derived ranks; retain original order for equally ranked players.
  for(const kind of ['goals','assists']){
   const prior=new Map((l[kind]||[]).map((r,i)=>[JSON.stringify([r.team,r.player]),i])),other=kind==='goals'?'assists':'goals';
   const next=[...totals.values()].filter(p=>p[kind]>0).map(p=>({...p,count:p[kind]})).sort((a,b)=>b.count-a.count||(k==='ucl'?a.player.localeCompare(b.player,'tr'):b[other]-a[other])||(prior.get(JSON.stringify([a.team,a.player]))??9999)-(prior.get(JSON.stringify([b.team,b.player]))??9999)||a.player.localeCompare(b.player,'tr'));
   const old=l[kind]||[],signature=x=>x.map(p=>[p.team,p.player,p.goals,p.assists,p.count]);
   if(JSON.stringify(signature(old))!==JSON.stringify(signature(next)))l[kind]=next;
  }
  const byWeek=new Map();for(const m of l.matches.filter(fin)){let x=byWeek.get(m.week)||{matches:0,goals:0,assists:0,ownGoals:0,penalties:0};x.matches++;x.goals+=m.homeGoals+m.awayGoals;x.assists+=m.playerStats.reduce((s,p)=>s+p.assists,0);x.ownGoals+=m.ownGoals||0;x.penalties+=(m.goalEvents||[]).filter(e=>e.type==='Penaltı').length;byWeek.set(m.week,x)}
  const latest=Math.max(0,...byWeek.keys());if(l.statsWeek!==latest)l.statsWeek=latest;if(!l.snapshot&&l.snapshotWeek!==latest)l.snapshotWeek=latest;
  // Maintain original weekly formats and retain unrelated metadata.
  for(const [week,x] of byWeek){
   if(Array.isArray(l.weeklyStats)){const prev=l.weeklyStats.find(r=>r.week===week),fields={week,...x};if(!prev||Object.entries(fields).some(([n,v])=>prev[n]!==v)){l.weeklyStats=l.weeklyStats.filter(r=>r.week!==week).concat({...prev,...fields}).sort((a,b)=>a.week-b.week)}const a=l.weeklyAssists.find(r=>r.week===week);if(!a||a.assists!==x.assists)l.weeklyAssists=l.weeklyAssists.filter(r=>r.week!==week).concat({week,assists:x.assists}).sort((a,b)=>a.week-b.week)}
   else{const prev=l.weeklyStats[week]||{},fields={matches:x.matches,goals:x.goals,assists:x.assists};if(Object.entries(fields).some(([n,v])=>prev[n]!==v))l.weeklyStats[week]={...prev,...fields};if(l.weeklyAssists[week]!==x.assists)l.weeklyAssists[week]=x.assists}
  }
  result[k]={finished,goals:goals+own,assists,latest};
 }
 return result;
}
function decode(s){return s.replace(/&(#x[0-9a-f]+|#[0-9]+|amp|lt|gt|quot|apos);/gi,(_,e)=>{if(e[0]==='#'){let n=e[1].toLowerCase()==='x'?parseInt(e.slice(2),16):parseInt(e.slice(1),10);return n<=0x10ffff?String.fromCodePoint(n):''}return {amp:'&',lt:'<',gt:'>',quot:'"',apos:"'"}[e.toLowerCase()]||''})}
function parseFeed(xml){
 const tag=(s,n)=>decode(s.match(new RegExp('<'+n+'(?:\\s[^>]*)?>([\\s\\S]*?)</'+n+'>'))?.[1]||'');
 return [...xml.matchAll(/<entry(?:\s[^>]*)?>([\s\S]*?)<\/entry>/g)].map(m=>({id:tag(m[1],'yt:videoId'),channel:tag(m[1],'yt:channelId'),title:tag(m[1],'title'),link:m[1].match(/<link[^>]+href=["']([^"']+)["']/)?.[1]||''})).filter(v=>v.channel===channel&&/^[\w-]{11}$/.test(v.id)&&!v.link.includes('/shorts/'));
}
function linkVideos(d,videos){
 const used=new Set(Object.values(d.leagues).flatMap(l=>l.matches).map(m=>m.videoId).filter(Boolean));let added=[];
 for(const v of videos){
  if(v.channel!==channel||used.has(v.id)||!/^[\w-]{11}$/.test(v.id)||/shorts|özet|highlights|#short/i.test(v.title))continue;
  const title=v.title.split('|').map(s=>s.trim()),comp=norm(title.slice(1).join(' '));
  const k=comp.includes('fc27')&&comp.includes('simulasyon')?(comp.includes('sampiyonlarligi')?'ucl':comp.includes('superlig')?'sl':null):null;
  const wk=v.title.match(/(?:hafta\s*(\d+)|(\d+)\.?\s*hafta)/i),parts=title[0].split(/\s+[-–—]\s+/);
  if(!k||!wk||parts.length!==2)continue;
  const w=+(wk[1]||wk[2]),matches=d.leagues[k].matches.filter(m=>m.week===w&&variants(m.home).includes(norm(parts[0]))&&variants(m.away).includes(norm(parts[1])));
  if(matches.length!==1||matches[0].videoId)continue;
  // Attach only exact full-match titles from the long-form uploads playlist; prepublished fixtures may receive a link too.
  const m=matches[0];m.videoId=v.id;m.videoTitle=v.title;m.videoPublication='unknown';used.add(v.id);added.push(m.id);
 }
 return added;
}
// A feed entry can exist before a scheduled premiere; only mark verified playable VODs as ready.
function playerResponse(html){
 const marker=/\bytInitialPlayerResponse\s*=\s*(\{)/.exec(html);
 if(!marker)return null;
 const start=marker.index+marker[0].length-1;let depth=0,quoted=false,escaped=false;
 for(let i=start;i<html.length;i++){
  const c=html[i];if(quoted){if(escaped)escaped=false;else if(c==='\\')escaped=true;else if(c==='"')quoted=false;continue}
  if(c==='"')quoted=true;else if(c==='{')depth++;else if(c==='}'&&--depth===0){try{return JSON.parse(html.slice(start,i+1))}catch{return null}}
 }
 return null;
}
// Use only an actual scheduled start, not the upload or RSS publication date.
function scheduledVideoTime(p){
 const live=p?.microformat?.playerMicroformatRenderer?.liveBroadcastDetails||{};
 const offline=p?.playabilityStatus?.liveStreamability?.liveStreamabilityRenderer?.offlineSlate?.liveStreamOfflineSlateRenderer||{};
 const iso=live.startTimestamp;
 if(typeof iso==='string'&&/^\d{4}-\d{2}-\d{2}T/.test(iso)&&/(?:Z|[+-]\d{2}:?\d{2})$/i.test(iso)&&Number.isFinite(Date.parse(iso)))return new Date(iso).toISOString();
 const raw=offline.scheduledStartTime;
 if((typeof raw==='string'||typeof raw==='number')&&/^\d{10}$/.test(String(raw))){const t=Number(raw)*1000;if(Number.isFinite(t))return new Date(t).toISOString()}
 return null;
}
function publicationStatus(p,id,now=Date.now()){
 const v=p?.videoDetails||{},micro=p?.microformat?.playerMicroformatRenderer||{},live=micro.liveBroadcastDetails||{},play=p?.playabilityStatus||{};
 if(v.videoId!==id||v.channelId!==channel)return null;
 const start=Date.parse(scheduledVideoTime(p)||''),end=Date.parse(live.endTimestamp||'');
 const playable=play.status==='OK'&&Number(v.lengthSeconds)>0&&v.isPrivate!==true;
 // Premiere metadata and isLiveContent can remain present long after the video becomes a replay.
 if(playable&&Number.isFinite(end)&&end<=now&&live.isLiveNow!==true&&v.isLiveNow!==true)return 'published';
 if(Number.isFinite(start)&&start>now)return 'upcoming';
 if(live.isLiveNow===true||v.isLiveNow===true||v.isLive===true)return play.status==='OK'&&v.isPrivate!==true?'published':'upcoming';
 if(playable&&v.isUpcoming!==true&&live.isUpcoming!==true)return 'published';
 if(v.isUpcoming===true||live.isUpcoming===true||play.status==='LIVE_STREAM_OFFLINE')return 'upcoming';
 return null;
}
function stalePlan(m,now=Date.now()){
 const t=Date.parse(m.videoScheduledAt||'');
 return (m.videoUpcoming===true||m.videoPublication==='upcoming')&&(!Number.isFinite(t)||t<=now);
}
function clearStalePlan(m,now=Date.now()){
 if(!stalePlan(m,now))return false;
 m.videoPublication='unknown';delete m.videoUpcoming;
 // Retain any old scheduled timestamp for subsequent checks, not as a current confirmed release date.
 return true;
}
// Optional official API: public video IDs in one batch, with no credentials exposed to clients.
function apiPublication(v,now=Date.now()){
 if(v?.snippet?.channelId!==channel||v?.status?.privacyStatus!=='public')return null;
 const live=v.liveStreamingDetails||{},broadcast=v.snippet.liveBroadcastContent;
 const date=Date.parse(live.scheduledStartTime||''),actual=Date.parse(live.actualStartTime||'');
 if(Number.isFinite(actual)&&actual<=now)return {state:'published',date:null};
 if(broadcast==='upcoming'||(Number.isFinite(date)&&date>now))return {state:'upcoming',date:Number.isFinite(date)?new Date(date).toISOString():null};
 if(broadcast==='live')return {state:'published',date:null};
 if(broadcast==='none'&&v.contentDetails?.duration&&v.contentDetails.duration!=='PT0S'&&(!live.scheduledStartTime||live.actualEndTime))return {state:'published',date:null};
 return null;
}
async function officialPublications(matches){
 const key=process.env.YOUTUBE_API_KEY;
 const verified=new Map();if(!key||!matches.length)return verified;
 for(let i=0;i<matches.length;i+=50){
  try{const u=new URL('https://www.googleapis.com/youtube/v3/videos');u.search=new URLSearchParams({part:'snippet,status,contentDetails,liveStreamingDetails',id:matches.slice(i,i+50).map(m=>m.videoId).join(','),key});
   const r=await fetch(u,{signal:AbortSignal.timeout(12000)});if(!r.ok){console.warn('YouTube Data API HTTP '+r.status);continue}
   const body=await r.json();for(const v of body.items||[]){const result=apiPublication(v);if(result)verified.set(v.id,result)}
  }catch{console.warn('YouTube Data API temporarily unavailable')}
 }
 return verified;
}
function applyPublication(m,state,date){
 if(m.videoPublication==='published'&&!m.videoUpcoming&&state==='upcoming')return false;
 const changed=m.videoPublication!==state||(state==='upcoming')!==Boolean(m.videoUpcoming)||(date!==null&&m.videoScheduledAt!==date)||(state==='published'&&m.videoScheduledAt!==undefined);
 if(changed){m.videoPublication=state;if(state==='upcoming'){m.videoUpcoming=true;if(date)m.videoScheduledAt=date}else{delete m.videoUpcoming;delete m.videoScheduledAt}}
 return changed;
}
async function refreshPublication(d,added){
 const matches=Object.values(d.leagues).flatMap(l=>l.matches).filter(m=>m.videoId&&(m.videoUpcoming===true||m.videoPublication==='upcoming'||m.videoPublication==='unknown'||(!fin(m)&&m.videoPublication!=='published')||added.includes(m.id)));
 let checked=0,updated=0,unknown=0;
 const official=await officialPublications(matches);
 // Bound concurrency and request time, preserve previous known metadata on transient failures.
 for(let i=0;i<matches.length;i+=5)await Promise.all(matches.slice(i,i+5).map(async m=>{
  try{
   const verified=official.get(m.videoId);if(verified){checked++;if(applyPublication(m,verified.state,verified.date))updated++;return}
   const r=await fetch('https://www.youtube.com/watch?v='+encodeURIComponent(m.videoId),{signal:AbortSignal.timeout(10000),headers:{'User-Agent':'Mozilla/5.0','Accept-Language':'en-US,en;q=0.9'}});
   if(!r.ok){unknown++;if(clearStalePlan(m))updated++;return}const player=playerResponse(await r.text()),state=publicationStatus(player,m.videoId);
   if(!state){unknown++;if(clearStalePlan(m))updated++;return}checked++;
   if(applyPublication(m,state,state==='upcoming'?scheduledVideoTime(player):null))updated++;

  }catch{unknown++;if(clearStalePlan(m))updated++}
 }));
 return {checked,updated,unknown};
}
// Discover the entire upload history through the official API when configured.
// Use the channel's uploads playlist, then let exact league/week/team matching reject unrelated videos.
async function officialUploads(){
 const key=process.env.YOUTUBE_API_KEY;
 if(!key)return null;
 const out=[];let page='';
 for(let i=0;i<12;i++){
  const u=new URL('https://www.googleapis.com/youtube/v3/playlistItems');
  u.search=new URLSearchParams({part:'snippet,contentDetails',playlistId:'UU'+channel.slice(2),maxResults:'50',key});
  if(page)u.searchParams.set('pageToken',page);
  const r=await fetch(u,{signal:AbortSignal.timeout(12000)});
  if(!r.ok)throw Error('YouTube uploads API HTTP '+r.status);
  const body=await r.json();
  for(const x of body.items||[]){
   const sn=x.snippet||{},id=x.contentDetails?.videoId;
   if(sn.videoOwnerChannelId===channel&&/^[\w-]{11}$/.test(id||'')&&sn.title)out.push({id,channel,title:sn.title});
  }
  page=body.nextPageToken;if(!page)break;
 }
 return out;
}
// Public channel page fallback: only video renderers with a real full-match duration are evidence of publication.
// Do not use thumbnail existence or a past scheduled time alone as proof.
async function publicUploads(){
 const r=await fetch('https://www.youtube.com/channel/'+channel+'/videos',{signal:AbortSignal.timeout(12000),headers:{'User-Agent':'Mozilla/5.0','Accept-Language':'en-US,en;q=0.9'}});
 if(!r.ok)throw Error('YouTube channel page HTTP '+r.status);
 const html=await r.text(),match=/\bytInitialData\s*=\s*(\{)/.exec(html);
 if(!match)throw Error('No channel video metadata');
 const start=match.index+match[0].length-1;let depth=0,quoted=false,escaped=false,end=-1;
 for(let i=start;i<html.length;i++){const c=html[i];if(quoted){if(escaped)escaped=false;else if(c==='\\')escaped=true;else if(c==='"')quoted=false;continue}if(c==='"')quoted=true;else if(c==='{')depth++;else if(c==='}'&&--depth===0){end=i+1;break}}
 if(end<0)throw Error('Incomplete channel video metadata');
 const data=JSON.parse(html.slice(start,end));
 if(data.metadata?.channelMetadataRenderer?.externalId!==channel)throw Error('Unverified channel metadata');
 const out=[],stack=[data.contents];
 while(stack.length){
  const x=stack.pop();if(!x||typeof x!=='object')continue;
  if(x.videoRenderer){
   const v=x.videoRenderer,id=v.videoId,title=v.title?.runs?.map(y=>y.text).join('')||v.title?.simpleText||'';
   const len=v.lengthText?.simpleText||v.lengthText?.runs?.map(y=>y.text).join('')||'';
   const parts=len.split(':').map(Number),seconds=parts.reduce((a,b)=>a*60+b,0);
   const badges=JSON.stringify([v.badges,v.thumbnailOverlays]);
   if(/^[\w-]{11}$/.test(id||'')&&title&&/^\d+(?::\d{2}){1,2}$/.test(len)&&seconds>=300&&!v.upcomingEventData&&!/UPCOMING|LIVE_NOW|BADGE_STYLE_TYPE_LIVE_NOW/i.test(badges))out.push({id,channel,title});
  }
  for(const v of Object.values(x))if(v&&typeof v==='object')stack.push(v);
 }
 if(!out.length)throw Error('No verified published full-length channel videos');
 return out;
}
async function main(){
 const raw=fs.readFileSync('data.json','utf8'),d=JSON.parse(raw),before=JSON.stringify(d),report=audit(d);
 let added=[],feedError=null,publicationReport=null,discovered=0;const errors=[],sources=[];
 try{
  const u='https://www.youtube.com/feeds/videos.xml?playlist_id=UULF'+channel.slice(2);
  const response=await fetch(u,{signal:AbortSignal.timeout(12000),headers:{'User-Agent':'Simulation-Leagues-Stats/1.0'}});
  if(!response.ok)throw Error('YouTube feed HTTP '+response.status);
  const xml=await response.text(),videos=parseFeed(xml);if(!xml.includes('<feed')||!videos.length)throw Error('No verified long-form feed entries');
  added.push(...linkVideos(d,videos));discovered+=videos.length;sources.push('RSS');
 }catch(e){errors.push(e.message)}
 try{
  const videos=await officialUploads();
  if(videos){
   // Match on a copy first. Only attach new official-upload IDs if their video status is verified.
   const candidate=clone(d),ids=linkVideos(candidate,videos),matches=Object.values(candidate.leagues).flatMap(l=>l.matches).filter(m=>ids.includes(m.id));
   const verified=await officialPublications(matches);
   const allowed=videos.filter(v=>verified.has(v.id));
   added.push(...linkVideos(d,allowed));discovered+=videos.length;sources.push('Data API uploads');
  }
 }catch(e){errors.push(e.message)}
 try{
  const videos=await publicUploads();
  added.push(...linkVideos(d,videos));discovered+=videos.length;sources.push('Public video list');
  const byId=new Map(videos.map(v=>[v.id,v]));
  for(const m of Object.values(d.leagues).flatMap(l=>l.matches))if(byId.has(m.videoId))applyPublication(m,'published',null);
 }catch(e){errors.push(e.message)}
 if(!sources.length)feedError=errors.join('; ')||'No discovery source available';
 for(const e of errors)console.warn(e);
 if(!process.env.YOUTUBE_API_KEY)console.warn('YOUTUBE_API_KEY not configured: official upload history and publication verification unavailable');
 audit(d);
 publicationReport=await refreshPublication(d,added);
 {
  const next=JSON.stringify(d,null,2)+'\n',html=fs.readFileSync('index.html','utf8'),pattern=/<script id="data" type="application\/json">[\s\S]*?<\/script>/;
  assert(pattern.test(html),'Missing bundled data');const updated=html.replace(pattern,()=>'<script id="data" type="application/json">\n'+next.replace(/</g,'\\u003c')+'</script>');
  if(JSON.stringify(d)!==before)fs.writeFileSync('data.json',next);
  if(updated!==html)fs.writeFileSync('index.html',updated);
 }
 console.log(JSON.stringify({report,added,feedError,publicationReport,sources,discovered,officialApiConfigured:Boolean(process.env.YOUTUBE_API_KEY),changed:JSON.stringify(d)!==before}));
 if(feedError)process.exitCode=2;
}
if(process.argv.includes('--run'))await main();
