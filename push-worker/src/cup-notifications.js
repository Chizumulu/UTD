// Opt-in cup notification adapter. No eval, credentials, or new storage bindings.
export const CUP_CODES=Object.freeze({faCup2627:'presidential_fa_cup',mmbelwaCup:'nrfa_mmbelwa_cup'});
const CLUB='Chizumulu United FC', CLUB_ID='chizumulu_united';
const HOUR=3600000,DAY=24*HOUR;
const names={faCup2627:'FA컵',mmbelwaCup:'음벨와컵'};
const own=(obj,k)=>Object.hasOwn(obj,k);
const slug=v=>String(v??'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'');
const norm=v=>slug(v).replace(/-fc$/,'');
const same=(a,b)=>norm(a)!==''&&norm(a)===norm(b);
const day=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
const time=v=>typeof v==='string'&&/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(v);
const num=v=>Number.isSafeInteger(v)&&v>=0;
const timestamp=v=>typeof v==='string'&&/(?:Z|[+-]\d\d:\d\d)$/.test(v)&&Number.isFinite(Date.parse(v));
const resolved=v=>typeof v==='string'&&v.trim()&&!/\/|winner|승자|미정|TBD/i.test(v);
export function cupFixtureKey(m,ri){
 return typeof m.id==='string'&&/^[a-zA-Z0-9._-]{1,128}$/.test(m.id)?m.id:'r'+ri+'-'+slug(m.home)+'-'+slug(m.away);
}
export const cupUrl=f=>'https://chizumulu.github.io/UTD/#/cup/'+encodeURIComponent(f.cupId)+'/match/'+encodeURIComponent(f.rawId);
// Read only the repository's literal fixture rows. Never execute remote JS.
// Current source deliberately uses one literal object per fixture, and fixed
// indentation for cup/round boundaries. Unknown layouts fail closed.
function property(row,key){
 const m=row.match(new RegExp("(?:^|[{,]\\s*)(?:\""+key+"\"|'"+key+"'|"+key+")\\s*:\\s*(\"(?:[^\"\\\\]|\\\\.)*\"|'(?:[^'\\\\]|\\\\.)*'|true\\b|false\\b|null\\b|\\d+(?=\\s*[,}]))"));
 if(!m)return undefined;
 const v=m[1];if(v[0]==='"'){try{return JSON.parse(v)}catch{return undefined}}
 if(v[0]==="'")return v.slice(1,-1).replace(/\\(['\\])/g,'$1');
 if(v==='true')return true;if(v==='false')return false;if(v==='null')return null;return Number(v);
}
const keys=['id','home','away','homeKo','awayKo','date','time','homeScore','awayScore','pso','winnerSide','postponed','cancelled','canceled','forfeit','status','homeWinnerOf','awayWinnerOf','timeProvisional'];
export function readCupFixtures(source){
 const block=/^const cupTournaments\s*=\s*\[\s*\n([\s\S]*?)^\];/m.exec(source)?.[1];
 if(!block)return [];
 const found=[],links=[];let cup=null,round=-1,label='',inRounds=false;
 for(const line of block.split('\n')){
  const cupMatch=/^ {4}id:\s*['"]([^'"]+)['"]\s*,/.exec(line);
  if(cupMatch){cup=own(CUP_CODES,cupMatch[1])?cupMatch[1]:null;round=-1;inRounds=false;continue}
  if(!cup)continue;
  if(/^ {4}rounds:\s*\[/.test(line)){inRounds=true;round=-1;continue}
  if(inRounds&&/^ {4}\],?/.test(line)){inRounds=false;continue}
  if(!inRounds)continue;
  if(/^ {6}\{\s*labelKo:\s*['"]/.test(line)&&/\bmatches:\s*\[/.test(line)){round++;label=property(line,'labelKo')||'';continue}
  if(round<0||!/^ {8}\{\s*(?:"?id"?\s*:|"?home"?\s*:)/.test(line)||!/\}\s*,?\s*(?:\/\/.*)?$/.test(line))continue;
  const m=Object.fromEntries(keys.map(k=>[k,property(line,k)]));
  for(const side of ['home','away'])if(typeof m[side+'WinnerOf']==='string')links.push({cupId:cup,round,label,from:m[side+'WinnerOf'],slot:m[side]});
  if(![m.home,m.away].includes(CLUB)||!resolved(m.home)||!resolved(m.away)||same(m.home,m.away))continue;
  if(!m.homeKo||!m.awayKo)continue;
  const rawId=cupFixtureKey(m,round);
  const kickoffAt=day(m.date)&&time(m.time)&&!m.timeProvisional?Date.parse(m.date+'T'+m.time+':00+02:00'):null;
  const completed=num(m.homeScore)&&num(m.awayScore)||['home','away'].includes(m.winnerSide);
  const status=m.cancelled||m.canceled||m.status==='cancelled'?'cancelled':m.postponed||m.status==='postponed'?'postponed':completed||m.forfeit?'completed':kickoffAt===null?'undated':'scheduled';
  const parsedPso=typeof m.pso==='string'&&/^\d+\s*:\s*\d+$/.test(m.pso)?m.pso.split(':').map(Number):null;
  const pso=parsedPso?.every(num)?parsedPso:null;
  let winner=null;
  // Only explicit, consistent outcome evidence. Tied regular score alone is not a final cup result.
  if(completed){
   if(num(m.homeScore)&&num(m.awayScore)){
    if(m.homeScore!==m.awayScore&&!m.pso)winner=m.homeScore>m.awayScore?'home':'away';
    if(m.homeScore===m.awayScore&&pso&&pso[0]!==pso[1])winner=pso[0]>pso[1]?'home':'away';
   }
   if(!winner&&!m.pso&&['home','away'].includes(m.winnerSide)&&(!num(m.homeScore)||!num(m.awayScore)))winner=m.winnerSide;
   if(m.winnerSide&&winner&&m.winnerSide!==winner)winner=null;
   if(m.forfeit&&m.pso)winner=null;
  }
  found.push({cupId:cup,competitionCode:CUP_CODES[cup],label:names[cup]+' '+label,roundLabel:label,round,rawId,
   fixtureId:'cup:'+cup+':'+rawId,homeEn:m.home,awayEn:m.away,homeKo:m.homeKo,awayKo:m.awayKo,
   kickoffDate:day(m.date)?m.date:'',kickoffTime:time(m.time)?m.time:'',kickoffAt,status,homeScore:m.homeScore,awayScore:m.awayScore,
   pso,winner,forfeit:m.forfeit===true});
 }
 const counts=new Map();for(const f of found)counts.set(f.fixtureId,(counts.get(f.fixtureId)||0)+1);
 return found.filter(f=>counts.get(f.fixtureId)===1).map(f=>{
  const next=links.filter(l=>l.cupId===f.cupId&&l.from===f.rawId&&l.round>f.round);
  const winName=f.winner==='home'?f.homeEn:f.winner==='away'?f.awayEn:null;
  const won=winName===CLUB;
  // A declared winner-link proves the next round only for a published winner.
  // An unresolved opposite slot does not invent an opponent; contradictory
  // resolved slot or multiple links block advancement.
  const linked=next.length===1&&(!resolved(next[0].slot)||same(next[0].slot,winName));
  const progression=f.status==='completed'&&f.winner&&won&&linked?'advanced':
    f.status==='completed'&&f.winner&&!won&&f.cupId==='faCup2627'&&/^(?:플레이오프|지역\s+[12]라운드)/.test(f.roundLabel)?'eliminated':null;
  return {...f,progression,nextRound:progression==='advanced'?next[0].label:null};
 });
}
export function cupActive(f,now){return f.status==='scheduled'&&Number.isFinite(f.kickoffAt)&&now>=f.kickoffAt&&now-f.kickoffAt<=4*HOUR}
export function matchRegisteredCupFixture(fixtures, match) {
 const home = match?.homeTeam;
 const away = match?.awayTeam;
 if (match?.quality !== 'ok' || !day(match.date) || !home || !away ||
     (home.id === CLUB_ID) !== same(home.name, CLUB) ||
     (away.id === CLUB_ID) !== same(away.name, CLUB) ||
     (home.id !== CLUB_ID && away.id !== CLUB_ID)) return null;
 const candidates = fixtures.filter(f => f.competitionCode === match.competition?.code && f.kickoffDate === match.date &&
  ((same(f.homeEn, home.name) && same(f.awayEn, away.name)) ||
   (same(f.homeEn, away.name) && same(f.awayEn, home.name))));
 if (candidates.length !== 1) return null;
 const fixture = candidates[0];
 return {fixture, swapped: !same(fixture.homeEn, home.name)};
}

export function cupApiSnapshot(raw,fixtures,now){
 const out=new Map(),ambiguous=new Set();
 if(!raw||!timestamp(raw.asOf)||Date.parse(raw.asOf)>now+30000||now-Date.parse(raw.asOf)>120000||!Array.isArray(raw.matches))return out;
 for(const m of raw.matches){
  if(!m||!timestamp(m.lastSeenAt)||Date.parse(m.lastSeenAt)>now+30000||
   !num(m.score?.home)||!num(m.score?.away))continue;
  const matched=matchRegisteredCupFixture(fixtures,m);
  if(!matched||!cupActive(matched.fixture,now))continue;
  const {fixture:f,swapped}=matched;
  const seen=Date.parse(m.lastSeenAt);
  if(seen<f.kickoffAt||now-seen>45*60000||m.liveness==='stale')continue;
  // Published API does not establish shootout scores. Suppress ambiguous rows.
  if(m.pso!=null||/shoot.?out|penalties|\bpso\b/i.test(String(m.minuteText||''))||
   (Array.isArray(m.events)&&m.events.some(e=>/shoot.?out|\bpso\b/i.test(String(e?.type||'')))))continue;
  const home=swapped?m.score.away:m.score.home,away=swapped?m.score.home:m.score.away;
  let state=m.status,winner=null;
  if(state==='full_time'){
   if(m.liveness!=='finished'||home===away||seen-f.kickoffAt<90*60000)continue;
   winner=home>away?'home':'away';
  }else if(!['live','half_time'].includes(state)||m.liveness!=='live')continue;
  if(out.has(f.fixtureId))ambiguous.add(f.fixtureId);
  out.set(f.fixtureId,{status:state,home,away,winner,pso:null,seen,source:'api'});
 }
 for(const k of ambiguous)out.delete(k);
 return out;
}
export function cupPublishedFinal(f,now){
 if(f.status!=='completed'||!f.winner||!day(f.kickoffDate))return null;
 const start=Number.isFinite(f.kickoffAt)?f.kickoffAt:Date.parse(f.kickoffDate+'T00:00:00+02:00');
 if(now<start||now-start>DAY+4*HOUR)return null;
 return {status:'full_time',home:num(f.homeScore)?f.homeScore:null,away:num(f.awayScore)?f.awayScore:null,
  winner:f.winner,pso:f.pso,forfeit:f.forfeit,progression:f.progression??null,nextRound:f.nextRound??null,seen:now,source:'published'};
}
export function cupStateSignature(v){return JSON.stringify([v.status,v.home??null,v.away??null,v.winner??null,v.pso??null,!!v.forfeit,v.progression??null,v.nextRound??null])}
export function cupTransition(previous,next){
 if(!previous||!next||(previous.source!=='schedule'&&previous.seen>next.seen)||cupStateSignature(previous)===cupStateSignature(next))return null;
 if(previous.status==='full_time'){
  if(next.status!=='full_time'||next.source!=='published')return null;
  const scoreUnchanged=previous.home===next.home&&previous.away===next.away&&previous.winner===next.winner&&JSON.stringify(previous.pso??null)===JSON.stringify(next.pso??null)&&!!previous.forfeit===!!next.forfeit;
  return scoreUnchanged&&next.progression&&!previous.progression?'progression':'correction';
 }
 if(next.status==='full_time')return 'full_time';
 if(!['live','half_time'].includes(next.status))return null;
 if(!['live','half_time'].includes(previous.status))return 'start';
 if(previous.home!==next.home||previous.away!==next.away){
  if(next.home<previous.home||next.away<previous.away)return 'score_correction';
  return 'goal';
 }
 if(next.status!==previous.status)return next.status==='half_time'?'half_time':'second_half';
 return null;
}
export function cupNotification(f,next,type){
 const score=num(next.home)&&num(next.away)?next.home+'–'+next.away:null;
 const won=next.winner&&(next.winner==='home'?f.homeEn:f.awayEn)===CLUB;
 const labels={start:'경기 시작',goal:'⚽ 득점 업데이트',score_correction:'스코어 정정',half_time:'하프타임',second_half:'후반전 시작',full_time:'경기 종료',correction:'경기 결과 정정'};
 let title=labels[type]||'경기 업데이트';
 if(next.status==='full_time'&&next.winner)title+=' · '+(next.pso?'승부차기 ':'')+(won?'치주물루 승리':'치주물루 패배');
 else if(score)title+=' · '+score;
 let body=f.label+' · '+f.homeKo+' '+(score||'vs')+' '+f.awayKo;
 if(next.pso)body+=' · PK '+next.pso.join('–');
 if(next.forfeit)body+=' · 몰수';
 if(next.progression==='advanced')body+=' · '+(next.nextRound||'다음 라운드')+' 진출 확정';
 if(next.progression==='eliminated')body+=' · 대회 탈락 확정';
 if(type==='progression')title=next.progression==='advanced'?'다음 라운드 진출 확정':'대회 탈락 확정';
 return {category:next.status==='full_time'?'result':'live',title,body,icon:'/UTD/apple-touch-icon.png',tag:'utd-'+f.fixtureId,renotify:true,data:{url:cupUrl(f)}};
}

const MAX_CUP_API_REQUESTS_PER_DAY = 120;

// Apply the provider allowance when both quota settings are available.
export function cupDailyRequestCap(limit,reserved){
 if(limit===undefined||reserved===undefined||String(limit).trim()===''||String(reserved).trim()==='')return 0;
 const total=Number(limit),other=Number(reserved);
 if(!Number.isSafeInteger(total)||total<=0||!Number.isSafeInteger(other)||other<0)return 0;
 // Cap added calls at 120/day even if a large account allocation is available.
 return Math.max(0,Math.min(MAX_CUP_API_REQUESTS_PER_DAY,Math.floor(total*0.8)-other));
}

// The reservation statement is used verbatim by the production adapter and
// the SQLite regression. Invalid/corrupt counters fail closed, not reset to 0.
export const CUP_BUDGET_RESERVATION_SQL="INSERT INTO app_settings (key,value) VALUES (?, '1') ON CONFLICT(key) DO UPDATE SET value=CAST(CAST(value AS INTEGER)+1 AS TEXT) WHERE typeof(value)='text' AND length(value)>0 AND value NOT GLOB '*[^0-9]*' AND CAST(value AS INTEGER)>=0 AND CAST(value AS INTEGER)<?";
export async function reserveCupBudget(db,now,limit,reserved,localLimit){
 const hasProviderBudget = limit !== undefined || reserved !== undefined;
 if (!hasProviderBudget && localLimit === undefined) return false;
 const providerCap = hasProviderBudget ? cupDailyRequestCap(limit,reserved) : MAX_CUP_API_REQUESTS_PER_DAY;
 const localCap = localLimit === undefined ? providerCap : Number(localLimit);
 if (!Number.isSafeInteger(localCap) || localCap <= 0) return false;
 const cap = Math.min(providerCap, localCap);
 if(!cap||!Number.isFinite(now)||!Number.isFinite(new Date(now).getTime()))return false;
 const key="cup_api_budget:"+new Date(now).toISOString().slice(0,10);
 const result=await db.prepare(CUP_BUDGET_RESERVATION_SQL).bind(key,cap).run();
 return result.meta.changes===1;
}
