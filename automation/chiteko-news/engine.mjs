// 3-B: pure, read-only news facts; no network, clocks, storage or publishing.
import { createHash } from 'node:crypto';
import { CHANNEL, parseFeed } from '../youtube-highlights/rss.mjs';
import {cupRelevance,leagueSpotlight} from './editorial-evidence.mjs';
import {transferSnapshot} from './transfer-facts.mjs';

export const CLUB = 'Chizumulu United FC';
export const channelId = CHANNEL;
const clean = v => typeof v === 'string' ? v.normalize('NFC').trim().replace(/\s+/g,' ') : '';
const team = v => {
  const n=clean(v);
  return n && !/\/|(?:^|\s)(?:winner|loser|TBD|TBC|bye)(?:\s|$)|승자|미정|부전승/i.test(n) ? n : null;
};
const mine = v => /^chizumulu united(?: fc)?$/i.test(v || '');
const score = v => Number.isSafeInteger(v) && v >= 0;
const idOK = v => typeof v === 'string' && /^[a-z0-9][a-z0-9.-]{0,127}$/i.test(v);
const date = v => /^\d{4}-\d{2}-\d{2}$/.test(v || '') && Number.isFinite(Date.parse(v+'T00:00:00Z')) && new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v ? v : null;
const time = v => /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(v || '') ? v : null;
const iso = v => typeof v==='string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(v) && Number.isFinite(Date.parse(v)) ? new Date(v).toISOString() : null;
const canonical = v => Array.isArray(v) ? v.map(canonical) : v && typeof v==='object' ? Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])) : v;
export const fingerprint = v => createHash('sha256').update(JSON.stringify(canonical(v))).digest('hex');
// The published Northern FA round-one articles predate explicit bracket IDs.
const northernFaLegacyKeys=new Map([
  ['north-r1-1','pair-0d988b72961b873664a91dec'],
  ['north-r1-2','pair-ef4982698f2bdcb37effab40'],
  ['north-r1-3','pair-977dd7f29ba1d14ea3f27c38'],
  ['north-r1-4','pair-2bbeb97618fedfb8413533ad'],
  ['north-r1-5','pair-7a46ca5f48be456590801056'],
  ['north-r1-7','pair-45feeeb2e18d79e68fe28155'],
  ['north-r1-8','pair-ce9f690effd03ca9f8e7a7dc']
]);
const eq=(a,b)=>fingerprint(a)===fingerprint(b);
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const byKey=(a,b)=>cmp(a.id,b.id);

export function youtubeId(value) {
  try {
    const u=new URL(value);
    if(u.protocol!=='https:' || u.username || u.password || u.port) return null;
    let id;
    if(u.hostname==='youtu.be') id=u.pathname.match(/^\/([\w-]{11})\/?$/)?.[1];
    else if(['youtube.com','www.youtube.com','m.youtube.com'].includes(u.hostname)) {
      if(u.pathname==='/watch' && u.searchParams.getAll('v').length===1) id=u.searchParams.get('v');
      else id=u.pathname.match(/^\/(?:shorts|live|embed)\/([\w-]{11})\/?$/)?.[1];
    }
    return /^[\w-]{11}$/.test(id || '') ? id : null;
  }catch{return null;}
}

export function fixtureKickoff(f) {
  return date(f?.date)&&time(f?.time) ? Date.parse(f.date+'T'+f.time+':00+02:00') : null;
}

function resultOf(m, cup, resolved) {
  if(m.postponed || !resolved) return null;
  const h=m.homeScore,a=m.awayScore;
  const winner=m.winnerSide??null;
  if(winner!==null&&!['home','away'].includes(winner))return null;
  const hasShootout=m.pso!=null&&m.pso!=='';
  if(!score(h)||!score(a)){
    if(cup && h==null && a==null && winner && !m.forfeit && !hasShootout) return {kind:'winner-only',winner,score:null,pso:null};
    return null;
  }
  let pso=null;
  if(hasShootout){
    const raw=clean(m.pso).match(/^(\d+)\s*:\s*(\d+)$/);
    if(!cup||m.forfeit||h!==a||!raw)return null;
    pso=raw.slice(1).map(Number);
    if(!pso.every(score)||pso[0]===pso[1])return null;
  }
  if(m.forfeit&&h===a)return null;
  const diff=h-a || (pso?pso[0]-pso[1]:0);
  const side=diff>0?'home':diff<0?'away':null;
  if(winner && winner!==side) return null;
  return {kind:m.forfeit?'forfeit':'score',winner:side,score:[h,a],pso};
}
function scorerText(v){
  const s=clean(v);
  if(!s || /^(없음|미상|미확인|미정|unknown|none|n\/a|[-–—])$/i.test(s))return null;
  return s;
}
function scorerList(v){
  if(!Array.isArray(v))return null;
  // Preserve source evidence, not an inferred goal count.
  const out=v.filter(g=>g && typeof g==='object').map(g=>canonical(g));
  return out.length?out:null;
}
function lineupFact(v, opponentKo, opponentEn){
  if(!v || !Array.isArray(v.starters) || v.starters.length!==11) return null;
  if(!((clean(v.opponentKo)&&clean(v.opponentKo)===clean(opponentKo))||(clean(v.opponentEn)&&clean(v.opponentEn)===clean(opponentEn))))return null;
  const players=v.starters.map(p=>({number:Number.isInteger(p?.number)?p.number:null,pos:clean(p?.pos),nameKo:clean(p?.nameKo),nameEn:clean(p?.nameEn)}));
  if(players.some(p=>p.number===null || !(p.nameKo||p.nameEn)) || new Set(players.map(p=>p.number)).size!==11)return null;
  return {formation:clean(v.formation),players:players.sort((a,b)=>a.number-b.number)};
}
function matchFact(m,{id,competition,round,cup,knownTeams,lineup,observedAt,issues,previousFuture}){
  const home=team(cup?m.home:m.homeEn),away=team(cup?m.away:m.awayEn);
  const resolved=!!home&&!!away&&home!==away&&(!knownTeams||(knownTeams.has(home)&&knownTeams.has(away)));
  const club=resolved&&(mine(home)||mine(away));
  const kickoff={date:date(cup?m.date:m.kickoffDate),time:time(cup?m.time:m.kickoffTime)};
  let result=resultOf(m,cup,resolved);
  // Kickoffs are registered in CAT. An independently confirmed administrative result can precede kickoff.
  if(result?.kind==='score'&&kickoff.date){
    const observed=Date.parse(observedAt),start=fixtureKickoff(kickoff);
    const localDate=new Date(observed+2*60*60*1000).toISOString().slice(0,10);
    const evidenceHash=fingerprint([kickoff,result]);
    if((start===null?kickoff.date>localDate:start>=observed)||previousFuture.get(id)===evidenceHash){
      // A clock change alone cannot turn a previously invalid result into an accepted result.
      issues.push({code:'future-match-score',id,evidenceHash});
      result=null;
    }
  }
  const clubSide=mine(home)?'home':'away';
  const scorer=club && result?.kind==='score' && result.score[clubSide==='home'?0:1]>0
    ? {text:scorerText(m[clubSide==='home'?'scorersHome':'scorersAway']),records:cup?scorerList(m.chizumuluScorers):null} : null;
  return {id,kind:'match',competition,round,home:resolved?home:null,away:resolved?away:null,
    homeKo:resolved?clean(m.homeKo)||null:null,awayKo:resolved?clean(m.awayKo)||null:null,
    club:!!club,resolved,...kickoff,
    venue:cup?clean(m.venueEn)||null:null,postponed:!!m.postponed,result,
    scorers:scorer&&(scorer.text||scorer.records)?scorer:null,
    lineup:club?lineupFact(lineup,mine(home)?m.awayKo:m.homeKo,mine(home)?away:home):null};
}

function uniqueFacts(rows,issues){
  const map=new Map(),bad=new Set();
  for(const row of rows){
    if(bad.has(row.id))continue;
    if(map.has(row.id)&&!eq(map.get(row.id),row)){bad.add(row.id);map.delete(row.id);issues.push({code:'conflicting-id',id:row.id});}
    else map.set(row.id,row);
  }
  return [...map.values()].sort(byKey);
}

// A successful read may have an empty feed; a failed read must be passed as undefined.
// Never infer disappearance/deletion from the bounded RSS window.
export function normalizeVideoFeed(xml) {return parseFeed(xml);}
function videoRecord(id,meta,links,registered){
  return {id:'video:'+id,kind:'video',competition:'video',club:true,videoId:id,
    title:meta?.title||null,uploadedAt:meta?.uploadedAt||null,
    registered,fixtureIds:links.sort(cmp),
    url:'https://www.youtube.com/watch?v='+id};
}
export function snapshot(input,{previous=null,observedAt}={}){
  const at=iso(observedAt);if(!at)throw Error('Explicit observedAt required');
  if(previous && (previous.version!==1 || !Array.isArray(previous.facts) || !iso(previous.cutoff) || at<previous.observedAt))throw Error('Invalid or stale predecessor');
  const cutoff=previous?.cutoff||at;
  const issues=[],rows=[],links=new Map(),roundClub=new Map(),advancement=[],editorial={};
  const previousFuture=new Map((previous?.issues||[]).filter(x=>x.code==='future-match-score').map(x=>[x.id,x.evidenceHash]));
  const knownTeams=new Set((input.leagueData||[]).map(t=>t.nameEn));
  const link=(url,id)=>{const v=youtubeId(url);if(!v)return;const set=links.get(v)||new Set();set.add(id);links.set(v,set);};
  // Same round in roundsData wins over scheduledRounds, like the existing validator.
  const rounds={...input.scheduledRounds,...input.roundsData};
  for(const [round,matches] of Object.entries(rounds)){
    for(const m of matches||[]){
      if(m.byeKo||m.byeEn||m.movedToWeek!=null)continue;
      if(!idOK(m.fixtureId)){issues.push({code:'missing-league-id',round});continue;}
      const id='league:'+m.fixtureId;
      const row=matchFact(m,{id,competition:'league',round,cup:false,knownTeams,observedAt:at,issues,previousFuture,lineup:input.matchLineups?.[round]||input.upcomingMatchLineups?.[round]});
      rows.push(row);
      const spotlight=leagueSpotlight(row,m);if(spotlight)editorial[id]=spotlight;
      if(row.club){const ids=roundClub.get(round)||[];ids.push(id);roundClub.set(round,ids);}
    }
  }
  const legacyBracketRefs=new Map();
  for(const cup of input.cups||[]){
    if(!['faCup2627','mmbelwaCup'].includes(cup.id))continue;
    const relevance=cupRelevance(cup,input.leagueData||[]);
    for(const r of cup.rounds||[]){
      const round=clean(r.labelEn);
      for(const m of r.matches||[]){
        const h=team(m.home),a=team(m.away);
        // Legacy FA rows without explicit IDs: only known pair, scoped to competition/round.
        if(!idOK(m.id)&&(!round||!h||!a||h===a)){issues.push({code:'unresolved-legacy-cup-id',competition:cup.id,round});continue;}
        const expectedLegacy=cup.id==='faCup2627'?northernFaLegacyKeys.get(m.id):undefined;
        const pairKey=!idOK(m.id)||expectedLegacy?'pair-'+fingerprint([round,h,a]).slice(0,24):null;
        const keepLegacy=expectedLegacy!==undefined&&pairKey===expectedLegacy;
        const key=idOK(m.id)&&!keepLegacy?m.id:pairKey;
        if(keepLegacy)legacyBracketRefs.set(cup.id+':'+m.id,cup.id+':'+key);
        const id=cup.id+':'+key;
        const row=matchFact(m,{id,competition:cup.id,round,cup:true,observedAt:at,issues,previousFuture});
        rows.push(row);
        editorial[id]={cupRelevance:relevance(m)};
        for(const side of ['home','away']){
          const from=m[side+'WinnerOf'];
          if(idOK(from))advancement.push({from:cup.id+':'+from,to:id,side});
        }
        if(row.club)link(m.highlight,id);
      }
    }
  }
  const matches=uniqueFacts(rows,issues);
  const byId=new Map(matches.map(m=>[m.id,m]));
  for(const {from,to,side} of advancement){
    const predecessor=legacyBracketRefs.get(from)??from;
    const match=byId.get(predecessor),next=byId.get(to);
    if(!match?.resolved||!match.result?.winner||!next?.resolved||next[side]!==match[match.result.winner])continue;
    (editorial[predecessor].confirmedNext??=[]).push(to);
  }
  const validIds=new Set(matches.filter(m=>m.club).map(m=>m.id));
  for(const [round,url] of Object.entries(input.matchHighlights||{})){
    const ids=[...new Set(roundClub.get(round)||[])].filter(id=>validIds.has(id));
    if(ids.length===1)link(url,ids[0]);
    else { link(url,null); issues.push({code:'ambiguous-highlight-round',round}); }
  }
  const prior=new Map((previous?.facts||[]).filter(f=>f.kind==='video').map(f=>[f.videoId,f]));
  const meta=new Map();
  for(const v of input.videos||[]){
    const uploadedAt=iso(v.published),title=clean(v.title);
    if(v.channel!==CHANNEL||!/^[\w-]{11}$/.test(v.id||'')||!uploadedAt||uploadedAt>at||!title)continue;
    if(previous && uploadedAt<=cutoff&&!prior.has(v.id)&&!links.has(v.id))continue;
    const record={title,uploadedAt};
    const old=meta.get(v.id);
    if(old&&!eq(old,record)){issues.push({code:'conflicting-video-metadata',id:v.id});meta.set(v.id,null);}
    else if(!meta.has(v.id))meta.set(v.id,record);
  }
  const videos=[];
  for(const id of [...new Set([...prior.keys(),...meta.keys(),...links.keys()])].sort(cmp)){
    const old=prior.get(id);
    const observed=meta.get(id)||old;
    const validLinks=[...(links.get(id)||[])].filter(k=>validIds.has(k));
    // Multiple fixtures are ambiguous, retain the video but no inferred match association.
    if(validLinks.length>1)issues.push({code:'ambiguous-video-fixture',id});
    if(!observed&&!links.has(id))continue;
    const rec=videoRecord(id,observed,validLinks.length===1&&!links.get(id)?.has(null)?validLinks:[],links.has(id));
    videos.push(rec);
  }
  const transfers=transferSnapshot(input,previous,at,videos,issues);
  return {version:1,cutoff,observedAt:at,facts:[...matches,...videos,...transfers.facts].sort(byKey),issues,editorial,...(transfers.roster?{transferRoster:transfers.roster}:{})};
}

export function importance(type,f,{impact=false,editorial=null,promotion=null}={}){
  const scores={result:[48,96],qualifier:[72,100],correction:[23,86],withdrawal:[20,76],
    schedule:[35,94],fixture:[30,92],scorers:[32,89],lineup:[32,90],
    video:[39,53],highlight:[45,70],'video-update':[18,28],transfer:[90,97]};
  let points=Math.min(100,(scores[type]?.[f?.club?1:0]??20)+(impact&&type==='correction'?55:0));
  if(['faCup2627','mmbelwaCup'].includes(f?.competition)&&editorial?.cupRelevance){
    if(f.club)points=Math.max(90,points);
    else if(editorial.cupRelevance==='related')points=Math.min(69,Math.max(45,points));
    else points=Math.min(39,points);
  }
  const relevance=promotion?.scores?.[f?.id];
  const dynamic=f?.competition==='league'&&Number.isFinite(relevance)&&['result','correction','scorers','schedule','fixture','lineup'].includes(type);
  if(dynamic)points=f.club?100:Math.min(96,relevance+(impact&&type==='correction'?5:0));
  if(f?.competition==='league'&&editorial&&f.result?.kind==='score'&&['result','correction','scorers'].includes(type)){
    const max=Math.max(0,...(editorial.stars||[]).map(g=>g.count));
    const bonus=(editorial.maxGoals>=4?8:0)+(max>=4?22:max===3?16:max===2?7:0);
    points=Math.min(f.club?100:dynamic?96:82,Math.max(points,dynamic?0:type==='scorers'?48:0)+bonus);
  }
  return {points,level:points>=70?'high':points>=40?'medium':'low'};
}
export function correctionAffectsCompetition(before,after){
  if(!before?.result||!after?.result)return false;
  return before.result.winner!==after.result.winner;
}
function event(type,f,old){
  return {id:f.id,type,competition:f.competition,club:f.club,...importance(type,f),fact:f,previous:old||null};
}
// One event per fact per batch; scorer/schedule enrichments remain available in the payload.
export function diff(previous,current){
  if(!previous)return [];
  if(current.cutoff!==previous.cutoff||current.observedAt<previous.observedAt)throw Error('Snapshot lineage mismatch');
  const old=new Map(previous.facts.map(f=>[f.id,f]));
  const out=[];
  for(const f of current.facts){
    const p=old.get(f.id);old.delete(f.id);
    if(p&&eq(f,p))continue;
    let type;
    if(f.kind==='transfer'){
      if(f.publishable)type='transfer';
    } else if(f.kind==='video'){
      if(!p){if(f.registered)type='highlight';else if(f.uploadedAt&&f.uploadedAt>current.cutoff)type='video';}
      else if(!p.registered&&f.registered)type='highlight';
      else if(p.registered&&!f.registered)type='correction';
      else type='video-update';
    } else if(f.result&&!p?.result)type=f.competition!=='league'&&f.result.winner?'qualifier':'result';
    else if(p?.result&&!eq(f.result,p.result))type=f.result?'correction':'withdrawal';
    else if(p?.result&&(!eq(f.home,p.home)||!eq(f.away,p.away)))type='correction';
    else if(f.resolved&&p&&!eq(f.scorers,p.scorers))type=f.scorers?'scorers':'correction';
    else if(f.resolved&&f.lineup&&!eq(f.lineup,p?.lineup))type='lineup';
    else if(f.resolved&&(!p||!p.resolved))type='fixture';
    else if(p?.resolved&&(!f.resolved||!eq([f.home,f.away,f.date,f.time,f.venue,f.round,f.postponed],[p.home,p.away,p.date,p.time,p.venue,p.round,p.postponed])))type='schedule';
    if(type)out.push(event(type,f,p));
  }
  // A missing/invalid official fact is a reviewable withdrawal, not a new score.
  for(const p of old.values())if(p.kind==='match'&&p.resolved)out.push(event('withdrawal',p,p));
  return out.sort((a,b)=>b.points-a.points||byKey(a,b));
}

// Reserve up to two non-club stories within a bounded mixed feed when available.
export function selectStories(events,limit=8){
  if(!Number.isInteger(limit)||limit<0)throw Error('Invalid limit');
  const sorted=[...events].sort((a,b)=>b.points-a.points||byKey(a,b));
  const chosen=sorted.slice(0,limit);
  const target=Math.min(2,Math.floor(limit/3),sorted.filter(x=>!x.club).length);
  for(const e of sorted.filter(x=>!x.club&&!chosen.some(c=>c.id===x.id))){
    if(chosen.filter(x=>!x.club).length>=target)break;
    const i=chosen.findLastIndex((x,j)=>x.club&&j>0);
    if(i<0)break;chosen[i]=e;
  }
  return chosen.sort((a,b)=>b.points-a.points||byKey(a,b));
}
