// Shared browser-safe OpenAPI 3.1 validation. No persistent writes.
// Only a registered local fixture may receive a live projection.
export const COMPETITIONS=Object.freeze({league:'nrfa_league_one',faCup2627:'presidential_fa_cup',mmbelwaCup:'nrfa_mmbelwa_cup'});
const club='chizumulu_united';
const codes=new Set(Object.values(COMPETITIONS));
const statuses=new Set(['scheduled','live','half_time','full_time','postponed','cancelled']);
const changes=new Set(['match_created','score_changed','status_changed','date_changed','match_removed','resync']);
const id=v=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(v);
const teamId=v=>typeof v==='string'&&/^[a-z0-9_]+$/.test(v);
const timestamp=v=>typeof v==='string'&&/(?:Z|[+-]\d\d:\d\d)$/.test(v)&&Number.isFinite(Date.parse(v));
const day=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
const score=v=>Number.isSafeInteger(v)&&v>=0;
const pair=v=>v&&score(v.home)&&score(v.away);
const sequence=v=>Number.isSafeInteger(v)&&v>=0;
const team=v=>v&&typeof v.name==='string'&&v.name.trim()&&(v.id===null||teamId(v.id));
const knownMatch=m=>m&&id(m.matchId)&&m.competition&&
 (m.competition.code===null||typeof m.competition.code==='string')&&team(m.homeTeam)&&team(m.awayTeam)&&
 statuses.has(m.status)&&m.score&&[m.score.home,m.score.away].every(v=>v===null||score(v))&&
 (m.date===null||day(m.date))&&timestamp(m.lastSeenAt)&&timestamp(m.firstSeenAt)&&['ok','conflict'].includes(m.quality);
export function readScoreboard(raw,{now=Date.now(),maxAgeMs=120000}={}){
 if(!raw||!Array.isArray(raw.matches)||!timestamp(raw.asOf)||!Number.isInteger(raw.finishedWithinHours)||
 raw.finishedWithinHours<0||raw.finishedWithinHours>48||Date.parse(raw.asOf)>now+30000||now-Date.parse(raw.asOf)>maxAgeMs)
 return {ok:false,reason:'invalid-or-stale-board'};
 const seen=new Set();
 for(const m of raw.matches){
  if(!knownMatch(m)||seen.has(m.matchId)||!['live','stale','finished'].includes(m.liveness)||!Array.isArray(m.events))
   return {ok:false,reason:'invalid-or-duplicate-match'};
  seen.add(m.matchId);
 }
 return {ok:true,asOf:raw.asOf,matches:raw.matches};
}
const normalized=v=>String(v??'').normalize('NFKC').toLowerCase().replace(/[^a-z0-9]/g,'');
function roundKey(v){
 const s=normalized(v).replace(/regional$/,'');
 if(/^(?:round1|firstround|1stround|r1)$/.test(s))return 'r1';
 if(/^(?:round2|secondround|2ndround|r2)$/.test(s))return 'r2';
 if(/^(?:playoff(?:round)?1|playofffirst(?:round)?|firstplayoff(?:round)?)$/.test(s))return 'p1';
 if(/^(?:playoff(?:round)?2|playoffsecond(?:round)?|secondplayoff(?:round)?)$/.test(s))return 'p2';
 return s;
}
// FA scoreboard can omit the opponent ID. Resolve only against the registered
// club fixture, never from commentary or by inferring a date from kickoff.
function resolveFaOpponent(m,fixtures){
 const home=m.homeTeam.id===club;
 const opponent=home?'awayTeam':'homeTeam';
 if(m.competition.code!==COMPETITIONS.faCup2627||m[opponent].id!==null||
    (!home&&m.awayTeam.id!==club))return m;
 const key=name=>String(name||'').normalize('NFKC').toLowerCase().trim()
  .replace(/\s+fc$/,'').replace(/\s+/g,' ');
 const opponentName=key(m[opponent].name);
 if(!opponentName)return m;
 const candidates=fixtures.filter(f=>{
  if(f?.competitionCode!==m.competition.code||f.date!==m.date)return false;
  const same=f.homeTeamId===club;
  return (same||f.awayTeamId===club)&&
   key(same?f.homeName:f.awayName)===key(home?m.homeTeam.name:m.awayTeam.name)&&
   key(same?f.awayName:f.homeName)===opponentName;
 });
 if(candidates.length!==1)return m;
 const f=candidates[0],id=f.homeTeamId===club?f.awayTeamId:f.homeTeamId;
 return {...m,[opponent]:{...m[opponent],id}};
}
export function projectRegisteredMatch(m,fixtures,{now=Date.now()}={}){
 if(!knownMatch(m)||m.quality!=='ok'||!codes.has(m.competition.code)||!day(m.date))return null;
 m=resolveFaOpponent(m,fixtures);
 if(!teamId(m.homeTeam.id)||!teamId(m.awayTeam.id)||m.homeTeam.id===m.awayTeam.id||!pair(m.score))return null;
 const code=m.competition.code;
 if(code!==COMPETITIONS.league&&![m.homeTeam.id,m.awayTeam.id].includes(club))return null;
 const matches=fixtures.filter(f=>f&&typeof f.id==='string'&&f.competitionCode===code&&f.date===m.date&&
  ((f.homeTeamId===m.homeTeam.id&&f.awayTeamId===m.awayTeam.id)||(f.homeTeamId===m.awayTeam.id&&f.awayTeamId===m.homeTeam.id)));
 // Do not guess between repeat fixtures, even when a round happens to match.
 if(matches.length!==1)return null;
 const f=matches[0];
 if(f.completed||f.forfeit||f.postponed||f.cancelled||!Number.isFinite(f.kickoff)||now<f.kickoff||
 Date.parse(m.lastSeenAt)<f.kickoff||Date.parse(m.lastSeenAt)>now+30000)return null;
 if(m.round&&f.round&&roundKey(m.round)!==roundKey(f.round))return null;
 if(now-f.kickoff>4*3600000)return null;
 // Shootout scores are not part of the published scoreboard schema.
 if(m.pso!=null||/shoot.?out|on penalties|\bpso\b/i.test(String(m.minuteText||''))||
  (Array.isArray(m.events)&&m.events.some(e=>/shoot.?out|\bpso\b/i.test(String(e?.type||'')))))return null;
 if(m.liveness==='live'&&(!['live','half_time'].includes(m.status)||now-f.kickoff>4*3600000||now-Date.parse(m.lastSeenAt)>45*60000))return null;
 if(m.liveness==='stale'&&!['live','half_time'].includes(m.status))return null;
 if(m.liveness==='finished'&&(m.status!=='full_time'||now-f.kickoff<90*60000||Date.parse(m.lastSeenAt)-f.kickoff<90*60000))return null;
 if(!['live','stale','finished'].includes(m.liveness))return null;
 const swapped=f.homeTeamId!==m.homeTeam.id;
 const orient=s=>swapped?{home:s.away,away:s.home}:{home:s.home,away:s.away};
 const events=[];
 const seen=new Set();
 for(const e of Array.isArray(m.events)?m.events:[]){
  if(!e||typeof e.type!=='string'||!['home','away',null].includes(e.side)||!timestamp(e.sourceTimestamp)||
   Date.parse(e.sourceTimestamp)<f.kickoff||Date.parse(e.sourceTimestamp)>Date.parse(m.lastSeenAt)+30000||
   !Array.isArray(e.players))continue;
  const side=e.side===null?null:swapped?(e.side==='home'?'away':'home'):e.side;
  // Cup commentary exposes only our players; score remains the primary evidence.
  const ours=side!==null&&(side==='home'?f.homeTeamId:f.awayTeamId)===club;
  const players=ours?e.players.filter(p=>p&&typeof p.name==='string'&&p.name.trim()&&p.name.length<=100&&
   typeof p.role==='string'&&Number.isSafeInteger(p.count)&&p.count>0):[];
  const ev={type:e.type,side,minuteText:typeof e.minuteText==='string'?e.minuteText:null,
   minute:Number.isInteger(e.minute)&&e.minute>=0?e.minute:null,score:pair(e.score)?orient(e.score):null,players,
   observationId:sequence(e.observationId)?e.observationId:null,sourceTimestamp:e.sourceTimestamp};
  const key=JSON.stringify([ev.type,ev.side,ev.minuteText,ev.score,ev.players]);
  if(seen.has(key))continue;seen.add(key);events.push(ev);
 }
 // This is display evidence only, never a final result or notification trigger.
 return {fixtureId:f.id,matchId:m.matchId,competitionCode:code,score:orient(m.score),
  status:m.status,liveness:m.liveness,minute:m.liveness==='live'&&Number.isInteger(m.minute)?m.minute:null,
  minuteText:m.liveness==='live'&&typeof m.minuteText==='string'?m.minuteText:null,lastSeenAt:m.lastSeenAt,events};
}
export function readChanges(raw,{since=null}={}){
 if(!raw||!Array.isArray(raw.changes)||!sequence(raw.cursor)||typeof raw.more!=='boolean'||
 (since!==null&&(!sequence(since)||raw.cursor<since)))return {ok:false,reason:'invalid-cursor',resync:true};
 let last=since??-1;let resync=false;const dirty=new Set();
 for(const c of raw.changes){
  if(!c||!sequence(c.seq)||c.seq<=last||c.seq>raw.cursor||!changes.has(c.type)||
   (c.type==='resync'?c.matchId!==null:!id(c.matchId)))return {ok:false,reason:'invalid-change-order',resync:true};
  last=c.seq;
  if(c.type==='resync'||c.type==='match_removed'||c.type==='date_changed')resync=true;
  if(c.matchId)dirty.add(c.matchId);
 }
 // Changes do not include the scoreboard event list. Refresh authoritative snapshots instead
 // of deriving goals or applying a possibly incomplete delta to the display.
 return {ok:true,cursor:raw.cursor,more:raw.more,resync,dirty:[...dirty],refresh:resync||dirty.size>0};
}

export function applyStreamFrame(previous,frame,now=Date.now()){
 if(frame?.type==='snapshot'){
  const r=readScoreboard(frame,{now});
  return r.ok?{ok:true,board:{asOf:frame.asOf,finishedWithinHours:frame.finishedWithinHours,matches:r.matches}}:r;
 }
 if(frame?.type!=='update'||!previous||!timestamp(frame.asOf)||Date.parse(frame.asOf)<Date.parse(previous.asOf)||
 !Array.isArray(frame.matches)||!Array.isArray(frame.removed)||!Array.isArray(frame.events)||
 frame.removed.some(x=>!id(x))||new Set(frame.removed).size!==frame.removed.length)
 return {ok:false,reason:'invalid-stream-update'};
 const u=readScoreboard({asOf:frame.asOf,finishedWithinHours:previous.finishedWithinHours,matches:frame.matches},{now});
 if(!u.ok||frame.matches.some(m=>frame.removed.includes(m.matchId)))return {ok:false,reason:'conflicting-update'};
 const rows=new Map(previous.matches.map(m=>[m.matchId,m]));
 for(const x of frame.removed)rows.delete(x);
 for(const m of frame.matches){
  const old=rows.get(m.matchId);
  if(old&&Date.parse(m.lastSeenAt)<Date.parse(old.lastSeenAt))return {ok:false,reason:'older-match'};
  rows.set(m.matchId,m);
 }
 return {ok:true,board:{asOf:frame.asOf,finishedWithinHours:previous.finishedWithinHours,matches:[...rows.values()]}};
}
export function projectBoard(board,fixtures,now=Date.now()){
 const rows=new Map(),ambiguous=new Set();
 for(const m of board?.matches||[]){
  const p=projectRegisteredMatch(m,fixtures,{now});
  if(!p)continue;
  if(rows.has(p.fixtureId))ambiguous.add(p.fixtureId);
  rows.set(p.fixtureId,p);
 }
 for(const k of ambiguous)rows.delete(k);
 return [...rows.values()];
}
export function displayEvents(row){
 const goals=[],events=[],timed=new Map(),untimed=new Map();
 for(const e of row.events){
  const goal=['goal','own_goal'].includes(e.type)||e.players.some(p=>p.role==='scorer');
  if(goal){
   if(!e.side)continue;
   for(const p of e.players.filter(p=>p.role==='scorer')){
    const k=e.side+'|'+normalized(p.name),g={scorer:p.name,isHome:e.side==='home',minuteText:e.minuteText||''};
    if(/\d/.test(g.minuteText)){
     const min=g.minuteText.match(/(\d+)\s*(?:\+\s*(\d+))?/),minuteKey=min?min[1]+(min[2]?'+'+min[2]:''):g.minuteText;
     const xs=timed.get(k)||new Map();xs.set(minuteKey,g);timed.set(k,xs);
    }else{
     // Scoreboard untimed count is residual after earlier timed goals, not
     // the player's total. Later timed reports can refine that residual.
     const count=(timed.get(k)?.size||0)+Math.min(20,p.count);
     if(!untimed.has(k)||untimed.get(k).count<count)untimed.set(k,{g,count});
    }
   }
  }else events.push({type:e.type,minuteText:e.minuteText||'',players:e.players.map(p=>p.name),isHome:e.side==='home',isAway:e.side==='away'});
 }
 for(const xs of timed.values())goals.push(...xs.values());
 for(const [k,{g,count}] of untimed)for(let i=0;i<Math.max(0,Math.min(20,count)-(timed.get(k)?.size||0));i++)goals.push({...g});
 return {goals:goals.filter(g=>goals.filter(x=>x.isHome===g.isHome).length<=(g.isHome?row.score.home:row.score.away)),events};
}
export function createRealtimeTransport({fetcher=globalThis.fetch,Socket=globalThis.WebSocket,clock=Date.now,
 setTimer=setTimeout,clearTimer=clearTimeout,onBoard=()=>{},onFault=()=>{}}={}){
 const base='https://api.chizumulu.net';
 let socket=null,active=false,board=null,ready=false,retry=null,heartbeat=null,pongAt=0,
 failures=0,inflight=null,cursor=null,lastHttp=-Infinity,lastChanges=-Infinity,httpBackoff=0,generation=0;
 const clear=()=>{if(retry!==null)clearTimer(retry);if(heartbeat!==null)clearTimer(heartbeat);retry=heartbeat=null;};
 const close=()=>{const old=socket;socket=null;try{old?.close();}catch{}};
 const markFault=()=>{
  // Preserve the last trustworthy snapshot as stale display evidence during outages.
  if(board)board={...board,matches:board.matches.map(m=>m.liveness==='live'?{...m,liveness:'stale'}:m)};
  onFault(board);
 };
 const fail=()=>{
  ready=false;clear();close();
  markFault();
  if(active&&Socket){const delay=Math.min(120000,1000*2**Math.min(failures++,7));retry=setTimer(connect,delay);}
  if(active)void poll();
 };
 function beat(){
  if(!active||!socket)return;
  if(clock()-pongAt>25000){fail();return;}
  try{socket.send('ping');}catch{fail();return;}
  heartbeat=setTimer(beat,15000);
 }
 function connect(){
  retry=null;if(!active||socket||!Socket)return;
  let ws;try{ws=new Socket('wss://api.chizumulu.net/v1/stream');}catch{fail();return;}
  socket=ws;heartbeat=setTimer(()=>{if(socket===ws&&!ready)fail();},10000);
  ws.addEventListener('open',()=>{if(socket===ws)pongAt=clock();});
  ws.addEventListener('message',e=>{
   if(socket!==ws||!active)return;
   if(e.data==='pong'){pongAt=clock();return;}
   if(typeof e.data!=='string'||e.data.length>1000000){fail();return;}
   let f;try{f=JSON.parse(e.data);}catch{fail();return;}
   if(!ready&&f.type!=='snapshot'){fail();return;}
   const r=applyStreamFrame(ready?board:null,f,clock());
   if(!r.ok){fail();return;}
   board=r.board;
   if(!ready){ready=true;failures=0;pongAt=clock();if(heartbeat!==null)clearTimer(heartbeat);heartbeat=setTimer(beat,15000);}
   onBoard(board);
  });
  ws.addEventListener('error',()=>{if(socket===ws)fail();});
  ws.addEventListener('close',()=>{if(socket===ws)fail();});
 }
 async function get(path){
  const r=await fetcher(base+path,{signal:AbortSignal.timeout(10000),credentials:'omit'});
  if(!r.ok){const e=Error('Realtime API '+r.status);e.status=r.status;throw e;}
  return r.json();
 }
 async function poll(){
  if(!active)return null;
  if(ready&&board)return board;
  if(socket&&!ready)return null; // give the initial snapshot its bounded handshake window
  if(inflight)return inflight;
  if(clock()-lastHttp<Math.max(60000,httpBackoff))return null;
  lastHttp=clock();const g=generation;
  inflight=(async()=>{
   try{
    // Bounded cursor audit on recovery only. Never apply partial changes as scores.
    if(clock()-lastChanges>=300000){
     lastChanges=clock();
     try{
      const c=readChanges(await get('/v1/changes?limit=50'+(cursor===null?'':'&since='+cursor)),{since:cursor});
      if(!active||g!==generation)return null;
      if(c.ok)cursor=c.more?null:c.cursor;else cursor=null;
     }catch(e){if(!active||g!==generation)return null;cursor=null;if(e.status===429)throw e;}
    }
    if(!active||g!==generation)return null;
    const r=readScoreboard(await get('/v1/scoreboard?finishedWithinHours=6'),{now:clock()});
    if(!active||g!==generation)return null;
    if(!r.ok){if(!ready)markFault();return null;}
    httpBackoff=0;
    if(!ready){
     // An older cached HTTP response must not rewind a newer socket snapshot.
     const previous=new Map((board?.matches||[]).map(m=>[m.matchId,m]));
     if(board&&(Date.parse(r.asOf)<Date.parse(board.asOf)||r.matches.some(m=>previous.has(m.matchId)&&Date.parse(m.lastSeenAt)<Date.parse(previous.get(m.matchId).lastSeenAt)))){markFault();return null;}
     board={asOf:r.asOf,finishedWithinHours:6,matches:r.matches};onBoard(board);
    }
    return board;
   }catch(e){if(active&&g===generation){if(e.status===429)httpBackoff=Math.min(300000,Math.max(120000,httpBackoff*2));if(!ready)markFault();}return null;}
   finally{inflight=null;}
  })();
  return inflight;
 }
 return {start(){if(active)return;active=true;generation++;connect();},
  stop(){active=false;generation++;ready=false;board=null;clear();close();failures=0;},
  poll,get connected(){return ready;},get board(){return board;}};
}

// Same fixture in the scheduled and result collections is one identity.
// A result/forfeit/ambiguity must always prevent an unverified live overlay.
// Canonical 52-team registry, captured read-only from /v1/teams on 2026-12-06.
const reviewedTeams=Object.freeze({
 "karonga_pirates":"Karonga Pirates FC",
 "chibavi_real_stars":"Chibavi Real Stars FC","jenda_united":"Jenda United FC","chizumulu_united":"Chizumulu United FC","chintheche_united":"Chintheche United FC","chilumba_barracks":"Chilumba Barracks FC","mafu_stars":"Mafu Stars FC","mmbelwa_warriors":"M'mbelwa Warriors FC","chipolopolo_boys":"Chipolopolo Boys FC","ekwendeni":"Ekwendeni FC","lube_masters":"Lube Masters FC","chihame_all_stars":"Chihame All Stars FC","raiply":"Raiply FC","euthini_veterans":"Euthini Veterans FC","vision_s_academy":"Vision S Academy","luviri":"Luviri FC","chipelembi":"Chipelembi FC","airsport":"AirSport FC","blue_spot":"Blue Spot","bwabwa_united":"Bwabwa Utd","chamaliwa":"Chamaliwa FC","chipohlambo_united":"Chipohlambo Utd","euthini_arrows":"Euthini Arrows","kapotolora":"Kapotolora FC","likoma_united":"Likoma United","masamba_asiyana":"Masamba Asiyana","mphompha_united":"Mphompha Utd","mzimba_united":"Mzimba Utd","mzwawa":"Mzwawa FC","nad":"NAD FC","solola":"Solola FC","sonda_united":"Sonda Utd","thumbi_united":"Thumbi Utd","chikombo_united":"Chikombo United","holera":"Holera FC","geisha":"Geisha","chandamale":"Chandamale FC","mzuzu_tough_rangers":"Mzuzu T Rangers","moyale_reserve":"Moyale Reserve","tough_rangers":"Tough Rangers","madede":"Madede FC","chitokoto":"Chitokoto FC","kamsolo":"Kamsolo FC","malidade":"Malidade FC","danger_boys":"Danger Boys","kazomba_hk":"Kazomba HK","nthalire_united":"Nthalire Utd","khosolo":"Khosolo FC","mhuju":"Mhuju FC","chikaya":"Chikaya FC","esigohleni":"Esigohleni FC","luwerezi_pirates":"Luwerezi Pirates","wovwe_vision":"Wovwe Vision"});
const exactTeamKey=v=>String(v??'').normalize('NFKC').toLowerCase().replace(/['’]/g,'').trim().replace(/\bfc$/,'').replace(/\butd\b/g,'united').replace(/[^a-z0-9]/g,'');
export function registeredFixtures({scheduled={},results={},cups=[],teamNames={},kickoff}){
 const ids=new Map(Object.entries(teamNames).map(([id,name])=>[name,id])),out=new Map(),blocked=new Set();
 const canonical=new Map();
 for(const [id,name] of Object.entries(reviewedTeams)){
  const k=exactTeamKey(name);
  if(canonical.has(k)&&canonical.get(k)!==id)canonical.set(k,null);else canonical.set(k,id);
 }
 const lookup=(name,code)=>ids.get(name)||(code!==COMPETITIONS.league?canonical.get(exactTeamKey(name)):null);
 const add=(m,code,home,away,date,time,round,rawId)=>{
  const h=lookup(home,code),a=lookup(away,code);
  if(!rawId||!h||!a||h===a||!day(date)||!/^([01]\d|2[0-3]):[0-5]\d$/.test(time||''))return;
  const id=code+':'+rawId,k=kickoff(date,time);
  const f={id,rawId,competitionCode:code,homeName:home,awayName:away,homeTeamId:h,awayTeamId:a,
   date,kickoff:k,round:round||null,completed:m.homeScore!=null||m.awayScore!=null||!!m.winnerSide||!!m.pso,
   forfeit:!!m.forfeit,postponed:!!m.postponed,cancelled:!!(m.cancelled||m.canceled)};
  if(!Number.isFinite(k))return;
  const old=out.get(id);
  if(old&&(old.date!==f.date||old.kickoff!==k||old.homeName!==home||old.awayName!==away))blocked.add(id);
  out.set(id,old?{...f,completed:f.completed||old.completed,forfeit:f.forfeit||old.forfeit,postponed:f.postponed||old.postponed,cancelled:f.cancelled||old.cancelled}:f);
 };
 for(const src of [scheduled,results])for(const rows of Object.values(src||{}))if(Array.isArray(rows))for(const m of rows){
  if(!m||m.movedToWeek||m.byeKo||m.byeEn)continue;
  add(m,COMPETITIONS.league,m.homeEn,m.awayEn,m.kickoffDate,m.kickoffTime,null,m.fixtureId);
 }
 for(const c of cups||[])if(['faCup2627','mmbelwaCup'].includes(c.id))for(const r of c.rounds||[])for(const m of r.matches||[]){
  if(!m||![m.home,m.away].some(x=>lookup(x,COMPETITIONS[c.id])===club))continue;
  const localId=m.id||(c.id==='faCup2627'?'fa-live:'+encodeURIComponent([r.labelEn,m.home,m.away,m.date].join('|')):null);
  add(m,COMPETITIONS[c.id],m.home,m.away,m.date,m.time,r.labelEn,localId);
 }
 return [...out.values()].map(f=>blocked.has(f.id)?{...f,cancelled:true}:f);
}
export function boardDisplayRows(board,fixtures,now=Date.now()){
 const byId=new Map(fixtures.map(f=>[f.id,f]));
 return projectBoard(board,fixtures,now).map(p=>{
  const f=byId.get(p.fixtureId),details=displayEvents(p);
  const cupId=p.competitionCode===COMPETITIONS.league?null:p.competitionCode===COMPETITIONS.faCup2627?'faCup2627':'mmbelwaCup';
  return {...details,matchId:p.matchId,fixtureId:f.rawId,cupId,kickoff:f.kickoff,sourceAt:Date.parse(p.lastSeenAt),lastSeenAt:p.lastSeenAt,
   homeTeam:{id:f.homeTeamId,name:f.homeName},awayTeam:{id:f.awayTeamId,name:f.awayName},score:p.score,status:p.status,
   minute:p.minuteText||p.minute,stale:p.liveness==='stale',ended:p.liveness==='finished'};
 });
}
// Board rows replace only matched, no-newer legacy display rows. Preserve
// commentary text and translated posts, and prefer legacy on conflicting score.
export function mergeDisplayRows(legacy,boardRows,identity){
 const out=new Map((legacy||[]).map(r=>[identity(r),r]));
 for(const r of boardRows||[]){
  const k=identity(r),old=out.get(k);
  if(!k)continue;
  if(old){
   if(old.ended&&!r.ended||old.status==='full_time'&&!r.ended)continue;
   const t=Date.parse(old.lastSeenAt||'')||old.sourceAt||0;
   if(t>r.sourceAt)continue;
   const same=old.score?.home===r.score.home&&old.score?.away===r.score.away;
   if(!same&&(!t||t===r.sourceAt))continue;
   // Avoid replacing known names/comments with incomplete event detail.
   out.set(k,{...old,...r,goals:same&&r.goals.length<(old.goals||[]).length?old.goals:r.goals,
    events:same&&r.events.length<(old.events||[]).length?old.events:r.events,commentary:old.commentary});
  }else out.set(k,r);
 }
 return [...out.values()];
}
