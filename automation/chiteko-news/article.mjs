// 3-C: deterministic, plain-text editorial renderer; not a publisher.
// Only normalized 3-B facts and explicitly supplied snapshot context are used.
import {fingerprint,youtubeId,importance} from './engine.mjs';
import {spotlightCopy} from './editorial-evidence.mjs';
import {promotionCopy} from './promotion-engine.mjs';
import editorial from '../../report.js';
import {matchBackground,matchFigures} from './editorial-context.mjs';
import {transferCopy} from './transfer-facts.mjs';
const words=v=>typeof v==='string'?v.normalize('NFC').replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,' ').replace(/\s+/g,' ').trim():'';
const labels={league:['NRFA 리그 원','NRFA League One'],faCup2627:['대통령배 FA컵','Presidential FA Cup'],mmbelwaCup:['음벨와컵',"M’mbelwa Cup"],video:['구단 영상','Club videos']};
const koRound=r=>/^round\d+$/.test(r||'')?null:({'Play-off 1':'플레이오프 1라운드','Play-off Second Round':'플레이오프 2라운드','First Round – Regional':'지역 1라운드','Play-off Round 1':'플레이오프 1라운드','Play-off Round 2':'플레이오프 2라운드','Round 1':'1라운드','Round 2':'2라운드'})[r]||null;
const ends=s=>{const c=s.charCodeAt(s.length-1);return c>=0xac00&&c<=0xd7a3&&(c-0xac00)%28!==0;};
const j=(s,a,b)=>s+(ends(s)?a:b);
const short=s=>s.replace(/\s+FC$/i,'');
const num=n=>Number.isSafeInteger(n)&&n>=0;
const pair=v=>Array.isArray(v)&&v.length===2&&v.every(num);
const isClub=s=>/^chizumulu united(?: fc)?$/i.test(s||'');
const choose=(key,arr)=>arr[parseInt(fingerprint(key).slice(0,8),16)%arr.length];
const scoreText=a=>a.join('-');
const factNames=(f,ko)=>[short(words(ko?(f.homeKo||f.home):f.home)),short(words(ko?(f.awayKo||f.away):f.away))];
const validName=s=>!!words(s)&&!/\/|(?:^|\s)(?:winner|loser|TBD|TBC|bye)(?:\s|$)|승자|미정|부전승/i.test(s);
function validateResult(f){
 const r=f.result;if(!r)return false;
 if(r.kind==='winner-only')return f.competition!=='league'&&r.score===null&&r.pso===null&&['home','away'].includes(r.winner);
 if(!['score','forfeit'].includes(r.kind)||!pair(r.score))return false;
 if(r.pso!==null&&(!pair(r.pso)||r.pso[0]===r.pso[1]||r.score[0]!==r.score[1]||f.competition==='league'||r.kind==='forfeit'))return false;
 const d=r.score[0]-r.score[1]||(r.pso?r.pso[0]-r.pso[1]:0);
 return r.winner===(d>0?'home':d<0?'away':null)&&(r.kind!=='forfeit'||d!==0);
}
function matchMeta(f,ko){
 const comp=labels[f.competition][ko?0:1],round=ko?koRound(f.round):(/^round\d+$/.test(f.round||'')?null:words(f.round));
 return [comp,round,f.date].filter(Boolean).join(' · ');
}
function resultCopy(f,ko){
 const r=f.result,[h,a]=factNames(f,ko),w=r.winner==='home'?h:a,l=r.winner==='home'?a:h;
 const score=r.score?scoreText(r.score):null;
 const winningScore=r.winner==='away'&&r.score?scoreText([...r.score].reverse()):score;
 const pen=r.pso?(r.winner==='away'?scoreText([...r.pso].reverse()):scoreText(r.pso)):null;
 const meta=matchMeta(f,ko);
 if(r.kind==='winner-only')return ko?{
  title:choose([f.id,'winner'],[w+', '+j(l,'을','를')+' 제치고 승리 확인',w+' 승리 확정… 스코어는 미확인']),
  subtitle:meta+' | 승패만 확인',
  body:[j(w,'이','가')+' '+j(l,'을','를')+' 상대로 승리한 것으로 확인됐다.','구체적인 경기 스코어는 아직 확인되지 않았다.']}:{
  title:choose([f.id,'winner'],[w+' confirmed as winner against '+l,w+' win confirmed; score unavailable']),
  subtitle:meta+' | Winner confirmed, score unknown',
  body:[w+' are the confirmed winners against '+l+'.','The final score is not available in the registered data.']};
 if(r.kind==='forfeit')return ko?{
  title:w+', '+l+'전 '+winningScore+' 몰수승',subtitle:meta+' | 몰수 경기',
  body:[meta.split(' · ')[0]+'에서 '+l+'전 승리가 '+w+'에 돌아갔다. 공식 결과는 '+winningScore+' 몰수승이다.',
   f.competition==='league'?'순위표에는 '+w+'의 승점 3점이 반영된다. 스코어는 몰수 처리 결과이며 실제 득점 기록을 뜻하지 않는다.':
    '이 스코어는 몰수 처리 결과이며 실제 득점 기록을 뜻하지 않는다.']}:{
  title:w+' awarded '+winningScore+' forfeit win against '+l,subtitle:meta+' | Administrative result',
  body:[w+' have been awarded the match against '+l+' by a score of '+winningScore+'.',
   (f.competition==='league'?w+' gain three points in the league table. ':'')+
    'The score is an administrative ruling and does not represent goals scored on the pitch.']};
 if(r.pso)return ko?{
  title:w+', '+l+'전 승부차기 '+pen+' 승리',subtitle:meta+' | 경기 스코어 '+score,
  body:[j(h,'과','와')+' '+j(a,'은','는')+' '+score+'로 기록됐으며, '+j(w,'이','가')+' 승부차기에서 '+pen+'로 승리했다.']}:{
  title:w+' win '+pen+' on penalties against '+l,subtitle:meta+' | Match score '+score,
  body:[h+' and '+a+' finished '+score+', with '+w+' winning the shootout '+pen+'.']};
 if(!r.winner)return ko?{
  title:choose([f.id,'draw'],[h+'·'+a+', '+score+' 무승부',h+'와 '+a+', 승부 가리지 못해']),
  subtitle:meta+' | '+h+' '+score+' '+a,body:[j(h,'과','와')+' '+a+'의 맞대결은 '+score+' 무승부로 끝났다.',...(f.competition==='league'?['두 팀은 리그에서 승점 1점씩을 챙겼다.']:['승부차기 또는 최종 승자는 확인되지 않았다.'])]}:{
  title:choose([f.id,'draw'],[h+' and '+a+' draw '+score,h+' share a '+score+' draw with '+a]),
  subtitle:meta+' | '+h+' '+score+' '+a,body:[h+' and '+a+' recorded a '+score+' draw.',...(f.competition==='league'?['The result gives each side one league point.']:['No shootout result or winner has been confirmed.'])]};
 const margin=Math.abs(r.score[0]-r.score[1]),verb=margin>=3?'완승':margin===1?'한 골 차 승리':'승리';
 return ko?{
  title:choose([f.id,'win'],[w+', '+l+'에 '+winningScore+' '+verb,w+'의 '+winningScore+' 승리… '+j(l,'을','를')+' 꺾었다']),
  subtitle:meta+' | '+h+' '+score+' '+a,
  body:[j(w,'이','가')+' '+j(l,'을','를')+' 상대로 '+winningScore+' 승리를 거뒀다.',...(f.competition==='league'?['리그 승점 3점은 '+w+'에 돌아갔다.']:[])]}:{
  title:choose([f.id,'win'],[w+' beat '+l+' '+winningScore,w+' record '+winningScore+' win over '+l]),
  subtitle:meta+' | '+h+' '+score+' '+a,body:[w+' recorded a '+winningScore+' victory against '+l+'.',...(f.competition==='league'?['The result gives '+w+' three league points.']:[])]};
}
function scorers(f,ko){
 if(!f.club||!validateResult(f)||f.result.kind!=='score')return null;
 const goals=f.result.score[isClub(f.home)?0:1];if(!goals)return null;
 // Do not merge text and structured counts; prefer valid complete structured evidence.
 const rec=f.scorers?.records;
 if(Array.isArray(rec)&&rec.length){
  if(!rec.every(g=>words(g?.name)&&num(g.count)&&g.count>0)||
   new Set(rec.map(g=>words(g.name).toLowerCase())).size!==rec.length||
   rec.reduce((n,g)=>n+g.count,0)!==goals)return null;
  return rec.map(g=>words(g.name)+(g.count>1?' ('+g.count+(ko?'골':' goals')+')':'')).join(', ');
 }
 const t=words(f.scorers?.text);
 if(!t||/^(없음|미상|미확인|미정|unknown|none|n\/a|[-–—])$/i.test(t))return null;
 // The site's scorer text uses comma-separated names and optional '(2골)' / '(PK)' notes.
 // A partial list can be quoted, provided it cannot claim more goals than the verified result.
 let listedGoals=0;
 const names=new Set();
 for(const segment of t.split(',')){
  const match=segment.trim().match(/^([^()]+?)(?:\s*\(([^()]+)\))?$/);
  if(!match)return null;
  const name=match[1].trim().toLowerCase(),note=match[2]||'';
  const count=Number(note.match(/(\d+)\s*(?:골|goals?\b)/i)?.[1]??1);
  if(!name||names.has(name)||!num(count)||count===0)return null;
  names.add(name);
  listedGoals+=count;
 }
 return listedGoals<=goals?t:null;
}
export function verifiedVideoFixture(f,context){
 if(!f?.registered||f.fixtureIds?.length!==1)return null;
 return (context?.facts||[]).find(x=>x.id===f.fixtureIds[0]&&x.kind==='match'&&x.club&&x.resolved&&
  !x.postponed&&validName(x.home)&&validName(x.away)&&validateResult(x)&&x.result.kind!=='forfeit')??null;
}
function videoCopy(f,ko,context){
 const valid=/^[\w-]{11}$/.test(f.videoId||'')&&youtubeId(f.url)===f.videoId;
 if(!valid)return null;
 const name=words(f.title);
 const match=verifiedVideoFixture(f,context);
 const opp=match?factNames(match,ko)[isClub(match.home)?1:0]:null;
 const headline=f.registered?(opp?(ko?'치주물루·'+opp+'전 하이라이트 공개':'Chizumulu vs '+opp+' highlights available'):(ko?'치주물루 경기 하이라이트 등록':'Chizumulu match highlights registered')):(ko?'치주물루 구단 채널, 새로운 영상 공개':'New video on the Chizumulu club channel');
 return {title:headline,subtitle:name|| (ko?'구단 유튜브 영상':'Club YouTube video'),
 body:[f.registered?(ko?'구단 사이트에 경기 하이라이트 영상 링크가 등록됐다.':'A match highlights link is now registered on the club site.'):(ko?'치주물루 구단 채널에 새 공개 영상이 확인됐다.':'A new public upload has been identified on the club channel.'),...(name?[ko?'영상 제목: '+name:'Video title: '+name]:[]),...(opp?[ko?'연결된 경기: 치주물루 – '+opp:'Linked fixture: Chizumulu – '+opp]:[]),...(f.uploadedAt?[ko?'영상 업로드 시각(UTC): '+f.uploadedAt:'Video upload time (UTC): '+f.uploadedAt]:[])],
 links:[{kind:'video',url:'https://www.youtube.com/watch?v='+f.videoId}]};
}
function scheduleCopy(f,ko){
 const [h,a]=factNames(f,ko),meta=matchMeta(f,ko);
 const details=[f.date,f.time?f.time+' CAT':null,words(f.venue)].filter(Boolean).join(' · ');
 const when=[f.date,f.time?f.time+' CAT':null].filter(Boolean).join(' '),venue=words(f.venue);
 return ko?{title:f.postponed?h+'·'+a+'전 연기 확인':h+'·'+a+' 맞대결 일정 '+(details?'안내':'미확정'),subtitle:meta,body:[f.postponed?j(h,'과','와')+' '+a+'의 경기가 연기됐다.':details?j(h,'과','와')+' '+j(a,'은','는')+' '+[when,venue?venue+'에서':null].filter(Boolean).join(' ')+' 맞붙을 예정이다.':'대진은 확인됐으나 구체적인 일정은 아직 등록되지 않았다.']}:
 {title:f.postponed?h+' vs '+a+' postponed':h+' vs '+a+' fixture update',subtitle:meta,body:[f.postponed?'The match between '+h+' and '+a+' has been postponed.':details?h+' and '+a+' are due to meet'+(when?' on '+when:'')+(venue?' at '+venue:'')+'.':'The pairing is confirmed; schedule details are not yet available.']};
}
function lineupCopy(f,ko){
 const l=f.lineup;
 if(!f.club||!Array.isArray(l?.players)||l.players.length!==11||new Set(l.players.map(p=>p.number)).size!==11||l.players.some(p=>!num(p.number)||!words(p.nameKo||p.nameEn)))return null;
 const opp=factNames(f,ko)[isClub(f.home)?1:0];
 const names=l.players.map(p=>p.number+' '+words(ko?(p.nameKo||p.nameEn):(p.nameEn||p.nameKo))).join(', ');
 return ko?{title:'치주물루, '+opp+'전 선발 명단 확인',subtitle:matchMeta(f,ko),body:['치주물루는 '+opp+'전 선발 11명으로 다음 선수들을 명단에 올렸다. '+names+'.',...(words(l.formation)?['선발 명단에 표기된 포메이션은 '+words(l.formation)+'이다.']:[])]}:
 {title:'Chizumulu starting XI confirmed for '+opp,subtitle:matchMeta(f,ko),body:['Chizumulu’s starting XI for the match against '+opp+' is '+names+'.',...(words(l.formation)?['The team sheet lists a '+words(l.formation)+' formation.']:[])]};
}
function copy(event,ko,context){
 const f=event.fact,t=event.type;
 if(f.kind==='transfer')return t==='transfer'?transferCopy(f,ko):null;
 if(f.kind==='video')return ['video','highlight','video-update'].includes(t)?videoCopy(f,ko,context):null;
 if(f.kind!=='match'||!f.resolved||!validName(f.home)||!validName(f.away)||f.home===f.away||!labels[f.competition]||f.competition==='video')return null;
 if(t==='fixture'||t==='schedule')return !f.result?scheduleCopy(f,ko):null;
 if(t==='lineup')return lineupCopy(f,ko);
 if(!['result','qualifier','scorers','correction'].includes(t)||f.postponed||!validateResult(f))return null;
 if(t==='correction'&&(!event.previous?.result||fingerprint(event.previous.result)===fingerprint(f.result)))return null;
 const result=resultCopy(f,ko),sc=scorers(f,ko);
 if(t==='scorers'&&!sc)return null;
 if(sc)result.body.push(ko?'치주물루의 득점자 명단에는 '+sc+'의 이름이 올랐다.':
  'Chizumulu’s scorers included '+sc.replace(/(\d+)골/g,(_,n)=>n+(n==='1'?' goal':' goals'))+'.');
 if(t==='scorers')result.title=ko?'치주물루 '+factNames(f,ko)[isClub(f.home)?1:0]+'전 득점자 정보 추가':'Chizumulu scorer details added for '+factNames(f,ko)[isClub(f.home)?1:0]+' match';
 const spotlight=spotlightCopy(f,context?.editorial?.[f.id],ko);
 if(spotlight&&['result','scorers','correction'].includes(t)){
  if(spotlight.prefix&&f.result.score){
   const [home,away]=factNames(f,ko);
   result.title=spotlight.prefix+home+' '+scoreText(f.result.score)+' '+away;
  }
  if(!sc)result.body.push(...spotlight.lines);
 }
 if(f.competition==='league')result.body.push(...promotionCopy(context?.promotion?.impacts?.[f.id],ko));
 if(t==='correction'){
  result.title=(ko?'[정정] ':'[Correction] ')+result.title;
  const old=event.previous.result.score, previous=old?old.join('-'):null;
  if(previous)result.body.push(ko?'종전 기록의 홈팀·원정팀 스코어는 '+previous+'이었다.':'The previous home–away score was '+previous+'.');
 }
 return result;
}
// Review-required candidates never become automatically publishable articles here.
export function renderArticle(event,{context=null}={}){
 if(!event?.fact||event.id!==event.fact.id||!['league','faCup2627','mmbelwaCup','video','transfer'].includes(event.fact.competition))return {status:'held',reason:'invalid-event'};
 if(event.type==='withdrawal')return {status:'held',reason:'withdrawal-requires-review'};
 const ko=copy(event,true,context),en=copy(event,false,context);
 if(!ko||!en)return {status:'held',reason:'insufficient-or-conflicting-evidence'};
 const base=ko.body.map((line,i)=>({...editorial.block('report-'+i,line,en.body[i]),required:true}));
 const rendered=editorial.compose({
  title:{ko:ko.title,en:en.title},subtitle:{ko:ko.subtitle,en:en.subtitle},
  blocks:[...base,...matchBackground(event,context)]
 });
 if(!rendered)return {status:'held',reason:'editorial-validation-failed'};
 const figures=matchFigures(event,context);
 const evidence=context?.editorial?.[event.id];
 const ranked=evidence||context?.promotion?importance(event.type,event.fact,{editorial:evidence,promotion:context?.promotion}):{level:event.level,points:event.points};
 return {status:'ready',article:{id:event.id,type:event.type,competition:event.fact.competition,club:!!event.fact.club,importance:ranked.level,points:ranked.points,
  ko:rendered.ko,en:rendered.en,editorialVersion:editorial.version,...(figures.length?{figures}:{}),
  links:ko.links||[],sourceFactId:event.fact.id,eventDate:event.fact.date||null,videoUploadedAt:event.fact.uploadedAt||null,evidenceHash:fingerprint(event.fact)}};
}
