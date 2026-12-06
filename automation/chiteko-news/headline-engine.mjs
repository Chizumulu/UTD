// CHITEKO NEWS Headline Engine 1.0. Pure rules over the frozen public feed and local evidence.
import { cleanHeadlineText, extractHeadlineEvidence, headlineContext, koreanDay } from './headline-evidence.mjs';
import editorial from '../../report.js';

export const HEADLINE_VERSION=1;
const MAX_CANDIDATES=16, RECENT_STORIES=12, MIN_GAIN=2;
const order=(a,b)=>a<b?-1:a>b?1:0;
const normalize=text=>cleanHeadlineText(text).toLowerCase().replace(/[\p{P}\p{Z}]/gu,'');
const dateRange=e=>e.start===e.end?koreanDay(e.start):
 e.start.slice(0,7)===e.end.slice(0,7)?Number(e.start.slice(5,7))+'월 '+Number(e.start.slice(8))+'~'+Number(e.end.slice(8))+'일':
 koreanDay(e.start)+'~'+koreanDay(e.end);
const matchPair=e=>e.home+'·'+e.away+'전';
const winWord=e=>e.margin>=3?'완승':'승리';
const roundLabel=e=>e.round?e.league+' '+e.round:e.league;
const roundPart=e=>e.round?' '+e.round:'';

// A candidate can use only the slots supported by its evidence type.
const rules={
 result:{
  'star-first':e=>e.scorer&&e.scorer+'… '+e.winner+', '+e.opponent+'에 '+e.result+' '+winWord(e),
  'result-first':e=>e.winner+', '+e.opponent+'전 '+e.result+' '+winWord(e)+(e.scorer?'… '+e.scorer:''),
  'scoreline':e=>e.scorer&&e.scorer+'… '+e.winner+' '+e.result+' '+e.opponent,
  'score-sentence':e=>e.winner+', '+e.opponent+' '+e.result+(/[0136]$/u.test(e.result)?'으로':'로')+' 꺾어'+(e.scorer?'… '+e.scorer:''),
  'opponent-beaten':e=>e.winner+', '+e.result+(/[0136]$/u.test(e.result)?'으로 ':'로 ')+editorial.particle(e.opponent,'을','를')+' 제압'+(e.scorer?'… '+e.scorer:''),
  'short-score':e=>e.winner+' '+e.result+' '+e.opponent+'… '+winWord(e)+(e.scorer?'·'+e.scorer:''),
  'narrow-win':e=>e.margin===1&&e.winner+', '+e.opponent+'전 '+e.result+' 한 골 차 승리'+(e.scorer?'… '+e.scorer:'')
 },
 forfeit:{
  'result-first':e=>e.winner+', '+e.opponent+'전 '+e.result+' 몰수승 확정'+(e.points?'… 승점 '+e.points+'점':''),
  'opponent-first':e=>e.opponent+'전 '+e.result+' 몰수승… '+e.winner+(e.points?' 승점 '+e.points+'점':' 승리 확정'),
  'point-first':e=>e.points&&e.winner+' 승점 '+e.points+'점… '+e.opponent+'전 '+e.result+' 몰수승'
 },
 pairing:{
  'pairing-first':e=>e.home+'·'+e.away+roundPart(e)+' 맞대결 성사',
  'round-first':e=>roundLabel(e)+' 대진 확정… '+e.home+'·'+e.away+' 맞붙는다',
  'pairing-confirmed':e=>e.home+'·'+e.away+roundPart(e)+' 대진 확정',
  'club-pairing':e=>e.club&&'치주물루, '+roundLabel(e)+'서 '+editorial.particle(e.club.opponent,'과','와')+' 맞대결 성사',
  'pairing-versus':e=>e.home+' vs '+e.away+'… '+roundLabel(e)+' 대진 성사'
 },
 penalties:{
  'penalty-first':e=>e.winner+', 승부차기 '+e.penalty+(/[0136]$/u.test(e.penalty)?'으로 ':'로 ')+editorial.particle(e.opponent,'을','를')+' 꺾어',
  'match-then-pk':e=>e.home+'·'+e.away+', '+e.result+'… '+e.winner+' 승부차기 '+e.penalty+' 승리',
  'winner-first':e=>e.winner+', '+e.opponent+'전 '+e.result+' 후 승부차기 '+e.penalty+' 승리',
  'penalty-clause':e=>e.opponent+'전 '+e.result+'… '+e.winner+', 승부차기 '+e.penalty+' 승리'
 },
 'winner-only':{
  'winner-confirmed':e=>e.winner+', '+e.opponent+'전 승리 확정… 스코어 미확인',
  'opponent-first':e=>e.opponent+'전 승리는 '+e.winner+'… 스코어 미확인',
  'round-winner':e=>e.league+roundPart(e)+'… '+e.winner+', '+e.opponent+'전 승리 (스코어 미확인)'
 },
 draw:{
  'draw-score':e=>e.home+'·'+e.away+', '+e.result+' 무승부'+(e.cup?'… 최종 승자 미확인':''),
  'draw-first':e=>e.result+(/[0136]$/u.test(e.result)?'으로 비긴 ':'로 비긴 ')+e.home+'·'+e.away+(e.cup?'… 최종 승자 미확인':''),
  'draw-pair':e=>e.home+'·'+e.away+' 승부 가리지 못해… '+e.result+(e.cup?' (최종 승자 미확인)':'')
 },
 postponed:{
  'club-first':e=>e.club&&e.competition==='league'&&'치주물루, '+e.club.opponent+' '+e.club.side+' 경기 연기'+(e.pending?'… 새 일정 미정':''),
  'fixture-first':e=>matchPair(e)+' 연기'+(e.pending?'… 재편성 일정 미정':''),
  'date-first':e=>e.date&&koreanDay(e.date)+' '+matchPair(e)+' 연기'+(e.pending?'… 새 일정 미정':''),
  'competition-first':e=>e.league+' '+matchPair(e)+' 연기'
 },
 fixture:{
  'fixture-first':e=>!e.oldDate&&matchPair(e)+', '+koreanDay(e.date)+' '+roundLabel(e)+' 맞대결',
  'date-first':e=>!e.oldDate&&koreanDay(e.date)+' '+roundLabel(e)+'… '+matchPair(e),
  'club-first':e=>!e.oldDate&&e.club&&'치주물루, '+koreanDay(e.date)+' '+roundLabel(e)+'서 '+editorial.particle(e.club.opponent,'과','와')+' 맞대결',
  'rescheduled':e=>e.oldDate&&matchPair(e)+', '+koreanDay(e.oldDate)+'에서 '+koreanDay(e.date)+'로 변경',
  'rescheduled-date':e=>e.oldDate&&koreanDay(e.date)+'로 옮겨진 '+matchPair(e)+'… '+e.league+' 일정 변경',
  'head-to-head':e=>!e.oldDate&&e.lastScore&&'치주물루·'+e.club.opponent+' 다시 만난다… 지난 맞대결 '+e.lastScore
 },
 'roundup-postponed':{
  'competition-first':e=>e.league+(e.weekend?' 주말':' '+dateRange(e))+' '+(e.all?'경기 전면':e.count+'경기')+' 연기'+(e.pending?'… 재편성 일정 미정':''),
  'count-first':e=>e.league+' '+e.count+'경기 연기'+(e.pending?'… 새 일정 미정':'')+(e.weekend?' ('+dateRange(e)+')':''),
  'date-first':e=>dateRange(e)+' '+e.league+' '+e.count+'경기 연기'
 },
 roundup:{
  'opening-prize':e=>e.opening?.registered&&e.opening?.prize&&e.opening.registered+'팀 등록·우승 상금 '+e.opening.prize+'… '+e.league+' '+koreanDay(e.opening.start)+' 개막',
  'opening-first':e=>e.opening&&e.league+' '+koreanDay(e.opening.start)+' 개막'+(e.opening.registered?'… '+e.opening.registered+'팀 등록':'')+(e.opening.prize?'·우승 상금 '+e.opening.prize:''),
  'roundup-date':e=>e.scheduled&&e.league+' '+dateRange(e)+' '+e.count+'경기 일정',
  'pair-first':e=>e.scheduled&&e.pair+' 포함 '+e.league+' '+e.count+'경기 일정'
 },
 rank:{
  'movement-first':e=>e.up?e.change+'계단 '+(e.change>=3?'뛰어오른 ':'오른 ')+e.subject+'… 리그 '+e.after+'위 도약':e.change+'계단 내려간 '+e.subject+'… 리그 '+e.after+'위',
  'rank-first':e=>e.subject+', 리그 '+e.after+'위로 '+e.change+'계단 '+(e.up?'상승':'하락'),
  'from-to':e=>e.subject+', '+e.before+'위에서 '+e.after+'위로… '+e.change+'계단 '+(e.up?'상승':'하락')
 },
 video:{
  'source-first':e=>'‘'+e.sourceTitle+'’… 치주물루 새 영상 공개',
  'subject-first':e=>'치주물루 새 영상 ‘'+e.sourceTitle+'’',
  'source-only':e=>'‘'+e.sourceTitle+'’'
 },
 highlight:{
  'source-first':e=>e.caption,
  'quoted-caption':e=>'‘'+e.caption+'’… 치주물루 구단 영상',
  'source-only':e=>'‘'+e.caption+'’'
 },
 weekly:{
  'weekly-club':e=>e.forfeits&&'치주물루, '+e.round+'라운드 몰수 '+e.forfeits+'경기서 승점 '+e.points+'점',
  'weekly-matches':e=>e.games&&'NRFA 리그 원 '+e.round+'라운드… 몰수 제외 '+e.games+'경기서 '+e.goals+'골',
  'weekly-round':e=>e.forfeits&&e.round+'라운드 결산… 치주물루, 몰수 '+e.forfeits+'경기로 승점 '+e.points+'점',
  'weekly-both':e=>e.forfeits&&e.games&&e.round+'라운드 결산… 치주물루 승점 '+e.points+'점·실제 득점 '+e.goals+'골'
 },
 lineup:{
  'lineup-first':e=>'치주물루, '+e.opponent+'전 선발 '+e.players+'명 공개… '+e.formation+' 포메이션',
  'formation-first':e=>e.formation+(/[0136]$/u.test(e.formation)?'으로':'로')+' 나서는 치주물루… '+e.opponent+'전 선발 명단'
 },
 monthly:{
  'monthly-club':e=>'치주물루 '+e.month+'월 승점 '+e.points+'점… 리그 '+e.games+'경기서 '+e.goals+'골',
  'monthly-period':e=>e.month+'월 리그 원 결산… 치주물루 승점 '+e.points+'점, 실제 경기 '+e.goals+'골',
  'monthly-total':e=>e.month+'월 리그 '+e.goals+'골… 치주물루 공식 '+e.clubGames+'경기서 승점 '+e.points+'점'
 }
};

function materialize(id,evidence){
 const template=rules[evidence.kind]?.[id];
 return typeof template==='function'?cleanHeadlineText(template(evidence)):null;
}
export function validateHeadlineCandidate(candidate,evidence){
 if(!candidate||!evidence||typeof candidate.id!=='string'||
  !Object.hasOwn(rules[evidence.kind]||{},candidate.id))return false;
 const text=materialize(candidate.id,evidence);
 // Regenerate from the checked evidence, so fabricated names, scores, outcomes,
 // dates or qualifiers are rejected even when the style score is high.
 return Boolean(text&&text===candidate.title&&[...text].length<=128&&!/[<>\x00-\x1f]/u.test(text));
}

export function makeHeadlineCandidates(evidence){
 if(!evidence)return [];
 const seen=new Set();
 return Object.keys(rules[evidence.kind]||{}).flatMap(id=>{
  const title=materialize(id,evidence),candidate={id,title};
  if(!validateHeadlineCandidate(candidate,evidence)||seen.has(normalize(title)))return [];
  seen.add(normalize(title));
  return [candidate];
 }).slice(0,MAX_CANDIDATES);
}

function information(e){
 const agree=(value,weight)=>({values:Array.isArray(value)?value:[value],weight});
 switch(e.kind){
  case 'result':case 'forfeit':return [
   agree(e.winner,4),agree(e.opponent,4),agree(e.result,6),
   agree(e.kind==='forfeit'?'몰수':['승','대승','완승','꺾'],4),agree(e.scorer,5),agree(e.points?'승점 '+e.points+'점':null,6)
  ];
  case 'postponed':return [agree(e.home,4),agree(e.away,4),agree('연기',7),
   agree(e.pending?'미정':null,5),agree(e.club?.side,5)];
  case 'pairing':return [agree(e.home,5),agree(e.away,5),agree(e.round,5),agree(['성사','확정'],6)];
  case 'penalties':return [agree(e.winner,4),agree(e.opponent,4),agree(e.penalty,6),agree('승부차기',6),agree(e.result,4)];
  case 'winner-only':return [agree(e.winner,5),agree(e.opponent,5),agree('승리',5),agree('미확인',6),agree(e.round,2)];
  case 'draw':return [agree(e.home,5),agree(e.away,5),agree(e.result,6),agree(['무승부','비긴','승부 가리지'],5),agree(e.cup?'미확인':null,4)];
  case 'fixture':return [agree(e.home,5),agree(e.away,5),agree(e.league,4),agree(koreanDay(e.date),5),
   agree(e.oldDate?[koreanDay(e.oldDate),'변경']:null,5),agree(e.lastScore,4)];
  case 'roundup-postponed':return [agree(e.league,5),agree('연기',6),agree(e.weekend?'주말':dateRange(e),4),
   agree(e.all?['전면',e.count+'경기']:e.count+'경기',6),agree(e.pending?'미정':null,4)];
  case 'roundup':return [agree(e.league,4),agree(e.opening?koreanDay(e.opening.start):dateRange(e),5),
   agree(e.opening?.registered?e.opening.registered+'팀':null,5),agree(e.opening?.prize,6),agree(e.opening?'개막':e.count+'경기',5)];
  case 'rank':return [agree(e.subject,5),agree(e.after+'위',8),agree(e.change+'계단',7),
   agree([e.up?'상승':'하락',e.up?'도약':'내려간',e.up?'뛰어오른':'하락'],4),agree(e.before+'위',2)];
  case 'video':case 'highlight':return [agree([e.sourceTitle,e.caption],20),agree('치주물루',5)];
  case 'weekly':return [agree(e.round+'라운드',6),agree(e.forfeits?e.forfeits+'경기':null,5),
   agree(e.forfeits?'몰수':null,4),agree(e.points==null?null:'승점 '+e.points+'점',7),agree(e.goals==null?null:e.goals+'골',5)];
  case 'lineup':return [agree('치주물루',5),agree(e.opponent,6),agree(e.players+'명',4),agree(e.formation,6),agree('선발',4)];
  case 'monthly':return [agree(e.month+'월',5),agree(['결산','리그'],3),agree('치주물루',3),agree('승점 '+e.points+'점',6),
   agree(e.games+'경기',4),agree(e.goals+'골',4)];
  default:return [];
 }
}

function shape(title,evidence){
 let structural=title;
 const loose=[evidence.home,evidence.away,evidence.winner,evidence.opponent,evidence.subject,
  evidence.sourceTitle,evidence.caption,evidence.pair,evidence.league].filter(Boolean).sort((a,b)=>b.length-a.length);
 for(const word of loose)structural=structural.replaceAll(word,'▢');
 return structural.replace(/\d+/g,'#').replace(/[·…,’‘:|,]/gu,' ').replace(/\s+/g,' ').trim();
}

export function scoreHeadline(title,evidence,recent=[],key=null){
 const text=cleanHeadlineText(title);
 const length=[...text].length;
 const core=evidence?Math.min(25,information(evidence).reduce((sum,{values,weight})=>
  sum+(values.some(value=>value&&text.includes(value))?weight:0),0)):null;
 const system=/일정 종합$|연기 확인$|맞대결 일정 (?:안내|미확정)$|새로운 영상 공개$|하이라이트 등록$|종합 리포트|^20\d{2}년.+결산$/u;
 const redundant=/승리… .+ 꺾었다|몰수승… \d+-\d+ 처리/u;
 const punctuation=(text.match(/…/gu)||[]).length;
 const natural=Math.max(0,20-(system.test(text)?7:0)-(redundant.test(text)?6:0)-
  (punctuation>1?3:0)-(/!!|‼|충격적|대박/u.test(text)?3:0)-(/(?:\s\|\s|\s{2,})/u.test(text)?1:0));
 const style=system.test(text)?4:/(?:승|득점|승점|연기|맞대결|개막|등록|하이라이트|상승|하락|도약|위|골|영상|변경|계단)/u.test(text)?10:7;
 const structure=shape(text,evidence||{});
 const repeats=recent.filter(previous=>previous.shape===structure||(key&&previous.rule===key)).length;
 const variety=Math.max(0,10-repeats*2);
 const mobile=length<=44?5:length<=58?4:length<=72?3:length<=96?1:0;
 const components={accuracy:evidence?30:null,information:core,naturalness:natural,sportsStyle:style,variety,mobile};
 return {...components,total:evidence?Object.values(components).reduce((sum,value)=>sum+value,0):null};
}

function subtitleFor(article,evidence,title){
 if((evidence.kind==='video'||evidence.kind==='highlight')&&
  (title.includes(evidence.sourceTitle)||title.includes(evidence.caption)))return evidence.channel;
 if(evidence.kind==='monthly'&&title.includes('치주물루')&&title.includes(evidence.goals+'골')){
  return '치주물루 공식 '+evidence.clubGames+'경기 · 리그 득점 집계에서 몰수 경기 제외';
 }
 return article.ko.subtitle;
}

const publishOrder=a=>a.firstPublishedAt??a.acceptedAt??'';
export function compileHeadlineProjection(feed,site,feedSha256){
 const rows=[...new Map([...feed.archive,...feed.articles].map(a=>[a.id,a])).values()].sort((a,b)=>
  order(publishOrder(a),publishOrder(b))||order(a.id,b.id));
 const ctx=headlineContext(feed,site,rows);
 const occupied=new Set(rows.map(a=>normalize(a.ko.title)));
 const recent=[],audit=[],edits=[];
 for(const article of rows){
  const old=article.ko.title;
  let evidence;
  try{evidence=extractHeadlineEvidence(article,ctx);}catch{evidence=null;}
  const baseline=scoreHeadline(old,evidence,recent);
  const candidates=makeHeadlineCandidates(evidence).filter(c=>!occupied.has(normalize(c.title)));
  const scored=candidates.map(c=>({...c,quality:scoreHeadline(c.title,evidence,recent,evidence.kind+':'+c.id)}))
   .sort((a,b)=>b.quality.total-a.quality.total);
  const winner=scored[0];
  const changed=Boolean(winner&&baseline.total!==null&&winner.quality.total>=baseline.total+MIN_GAIN);
  const title=changed?winner.title:old;
  const subtitle=changed?subtitleFor(article,evidence,title):article.ko.subtitle;
  if(changed){
   edits.push({id:article.id,title,subtitle});
   occupied.add(normalize(title));
  }
  audit.push({id:article.id,type:article.type,before:old,after:title,changed,
   reason:changed?'higher-quality':article.hybridCopy?'protected-editorial':!evidence?'preserved-or-insufficient-evidence':'original-scored-higher',
   baseline,selected:changed?winner.quality:baseline,candidates:scored.length});
  if(evidence){
   recent.push({shape:shape(title,evidence),rule:changed?evidence.kind+':'+winner.id:null});
  }else{
   recent.push({shape:normalize(title),rule:null});
  }
  if(recent.length>RECENT_STORIES)recent.shift();
 }
 return {projection:{version:HEADLINE_VERSION,feedSha256,edits},audit,total:rows.length,changed:edits.length,kept:rows.length-edits.length};
}
