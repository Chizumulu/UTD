import editorial from '../../report.js';
// 3-D: pure league analysis and bilingual feature candidates. Never publishes.
import {CLUB,fingerprint,fixtureKickoff} from './engine.mjs';
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const int=n=>Number.isSafeInteger(n)&&n>=0;
const official=f=>f?.kind==='match'&&f.competition==='league'&&f.resolved&&!f.postponed&&['score','forfeit'].includes(f.result?.kind)&&Array.isArray(f.result.score)&&f.result.score.length===2&&f.result.score.every(int);
const dateOK=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v+'T00:00:00Z'))&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v;
const timeOK=v=>typeof v==='string'&&/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(v);
const resultFor=(f,id)=>{const [h,a]=f.result.score,d=id===f.home?h-a:a-h;return d>0?'W':d<0?'L':'D';};
const points=r=>r==='W'?3:r==='D'?1:0;
const short=v=>String(v).replace(/\s+FC$/i,'');
const blank=()=>({played:0,won:0,drawn:0,lost:0,pts:0,gf:0,ga:0,forfeits:0});
function apply(row,gf,ga,forfeit=false){
 row.played++;row.gf+=gf;row.ga+=ga;row.forfeits+=Number(forfeit);
 if(gf>ga){row.won++;row.pts+=3;}else if(gf===ga){row.drawn++;row.pts++;}else row.lost++;
}
const tableCompare=(a,b)=>b.pts-a.pts||(b.gf-b.ga)-(a.gf-a.ga)||b.gf-a.gf;
// Mirrors the existing rankByTiebreakers in data.js, including multi-team mini-league.
export function rankTable(rows,matches){
 const base=[...rows].sort(tableCompare),out=[];
 for(let i=0;i<base.length;){
  let j=i+1;while(j<base.length&&tableCompare(base[i],base[j])===0)j++;
  const group=base.slice(i,j),mini=new Map(group.map(r=>[r.id,blank()]));
  for(const f of matches){if(!mini.has(f.home)||!mini.has(f.away))continue;const [h,a]=f.result.score;apply(mini.get(f.home),h,a);apply(mini.get(f.away),a,h);}
  group.sort((a,b)=>tableCompare(mini.get(a.id),mini.get(b.id))||cmp(a.id,b.id));
  out.push(...group);i=j;
 }
 return out.map((r,i)=>({...r,rank:i+1,gd:r.gf-r.ga}));
}
function formFor(id,matches){
 const played=matches.filter(f=>f.result.kind==='score'&&(f.home===id||f.away===id));
 // Don't order unknown dates or same-day games without unique kickoff times.
 if(played.some(f=>!dateOK(f.date)))return {available:false,reason:'unknown-date',sample:played.length};
 const days=new Map();for(const f of played){const a=days.get(f.date)||[];a.push(f);days.set(f.date,a);}
 if([...days.values()].some(a=>a.length>1&&(a.some(f=>!timeOK(f.time))||new Set(a.map(f=>f.time)).size!==a.length)))return {available:false,reason:'ambiguous-kickoff',sample:played.length};
 const ordered=[...played].sort((a,b)=>cmp(a.date,b.date)||cmp(a.time||'',b.time||''));
 const sequence=ordered.map(f=>({id:f.id,date:f.date,result:resultFor(f,id)}));
 const last5=sequence.slice(-5);
 const streak=fn=>{let n=0;for(let i=sequence.length-1;i>=0&&fn(sequence[i].result);i--)n++;return n;};
 return {available:true,sample:sequence.length,recent:last5,points:last5.reduce((n,f)=>n+points(f.result),0),wins:streak(r=>r==='W'),unbeaten:streak(r=>r!=='L'),losses:streak(r=>r==='L'),latest:sequence.at(-1)?.id||null};
}
export function analyzeLeague(snapshot,teams){
 if(!Array.isArray(snapshot?.facts)||!Array.isArray(teams))throw Error('Snapshot and roster required');
 const rows=new Map();for(const t of teams){if(!t?.nameEn||rows.has(t.nameEn))throw Error('Duplicate or missing league team');rows.set(t.nameEn,{id:t.nameEn,nameKo:t.nameKo||t.nameEn,...blank()});}
 const ids=new Set(),matches=[],issues=[];
 for(const f of snapshot.facts){
  if(f.kind!=='match'||f.competition!=='league')continue;
  if(ids.has(f.id)){issues.push('duplicate:'+f.id);continue;}ids.add(f.id);
  if(!official(f))continue;
  if(!rows.has(f.home)||!rows.has(f.away)||f.home===f.away){issues.push('unknown-team:'+f.id);continue;}
  const [h,a]=f.result.score;const winner=h>a?'home':h<a?'away':null;
  if(f.result.winner!==winner||f.result.pso!=null){issues.push('invalid-result:'+f.id);continue;}
  matches.push(f);
  apply(rows.get(f.home),h,a,f.result.kind==='forfeit');apply(rows.get(f.away),a,h,f.result.kind==='forfeit');
 }
 for(const x of snapshot.issues||[])if(x.code==='missing-league-id'||(x.code==='conflicting-id'&&String(x.id).startsWith('league:')))issues.push(x.code+':'+(x.id||x.round));
 const table=rankTable([...rows.values()],matches).map(r=>({...r,form:formFor(r.id,matches)}));
 return {complete:issues.length===0,issues,table,matchCount:matches.length,playedCount:matches.filter(f=>f.result.kind==='score').length,forfeitCount:matches.filter(f=>f.result.kind==='forfeit').length,matches};
}
export function leagueCorrectionChangesRank(before,after,current,teams){
 if(after.competition!=='league'||!before?.result?.score||!after.result?.score||
    fingerprint(before.result.score)===fingerprint(after.result.score)||!teams.length)return false;
 const changed=analyzeLeague(current,teams);
 const control=analyzeLeague({...current,facts:current.facts.map(f=>f.id===after.id?{...f,result:before.result}:f)},teams);
 return changed.complete&&control.complete&&changed.table.some((r,i)=>r.id!==control.table[i]?.id);
}
const club=r=>r.id===CLUB;
const rankMap=a=>new Map(a.table.map(r=>[r.id,r]));
const same=(a,b)=>fingerprint(a)===fingerprint(b);
const rowEvidence=r=>({id:r.id,nameKo:r.nameKo,rank:r.rank,pts:r.pts,played:r.played,gf:r.gf,ga:r.ga,forfeits:r.forfeits});
const fEvidence=r=>({id:r.id,nameKo:r.nameKo,form:r.form});
const meaningful=changes=>changes.some(f=>f.competition==='league');
function candidate(key,type,rows,evidence,score){
 const mine=rows.some(club),points=Math.min(100,score+(mine?20:0));
 return {id:'analysis:league:'+key,type,competition:'league',club:mine,points,level:points>=70?'high':points>=40?'medium':'low',evidence};
}
export function revisedFormTeams(before,after){
 const played=new Map(after.facts.filter(f=>official(f)&&f.result.kind==='score').map(f=>[f.id,f]));
 const teams=new Set();
 for(const f of before.facts){
  const next=played.get(f.id);
  if(official(f)&&f.result.kind==='score'&&next&&(next.date!==f.date||next.time!==f.time)){
   teams.add(f.home);teams.add(f.away);
  }
 }
 return teams;
}

export function nextClubFixture(snapshot,now=snapshot.observedAt){
 const cutoff=Date.parse(now);
 const matches=snapshot.facts.filter(f=>f.kind==='match'&&f.competition==='league'&&f.resolved&&
  !f.postponed&&!f.result&&(f.home===CLUB||f.away===CLUB))
  .map(f=>({fixture:f,at:fixtureKickoff(f)}))
  .filter(f=>f.at!==null&&f.at>cutoff).sort((a,b)=>a.at-b.at||cmp(a.fixture.id,b.fixture.id));
 if(!matches.length||matches[0].at===matches[1]?.at)return null;
 const {id,home,away,homeKo,awayKo,date,time}=matches[0].fixture;
 return {id,home,away,homeKo,awayKo,date,time};
}

// All ranking movement is between accepted data snapshots, not necessarily matchdays.
export function analysisCandidates(before,after,teams,{prior=null,current=null}={}){
 if(!before||!after)return [];
 if(before.cutoff!==after.cutoff||after.observedAt<before.observedAt)throw Error('Snapshot lineage mismatch');
 const a=prior||analyzeLeague(before,teams),b=current||analyzeLeague(after,teams);
 if(!a.complete||!b.complete||b.table.length<2)return [];
 const oldFacts=new Map(a.matches.map(f=>[f.id,f])),newFacts=new Map(b.matches.map(f=>[f.id,f]));
 const removedOrCorrected=a.matches.some(f=>!newFacts.has(f.id)||!same([f.home,f.away,f.result],[newFacts.get(f.id).home,newFacts.get(f.id).away,newFacts.get(f.id).result]));
 // Corrections and withdrawals are not fresh sporting achievement. 3-E will
 // reconcile/retract old feature articles using their evidence rather than publish new streaks.
 if(removedOrCorrected)return [];
 const additions=b.matches.filter(f=>!oldFacts.has(f.id));
 if(!meaningful(additions))return [];
 const changedTeams=new Set(additions.flatMap(f=>[f.home,f.away]));
 const prev=rankMap(a),out=[],revisedTeams=revisedFormTeams(before,after);
 const top=b.table[0],second=b.table[1],pTop=a.table[0],pSecond=a.table[1];
 const gap=top.pts-second.pts,oldGap=pTop.pts-pSecond.pts;
 if(top.played>=3&&second.played>=3&&(top.id!==pTop.id||(gap!==oldGap&&(gap<=3||oldGap<=3)))){
  out.push(candidate('leader-race','leader-race',[top,second],{leader:rowEvidence(top),runnerUp:rowEvidence(second),gap,previousGap:oldGap,previousLeader:rowEvidence(pTop),changedLeader:top.id!==pTop.id,matchIds:additions.map(f=>f.id).sort(cmp)},top.id!==pTop.id?85:72));
 }
 for(const r of b.table){
  const p=prev.get(r.id);if(!p||r.played<3)continue;
  const move=p.rank-r.rank;
  if((Math.abs(move)>=2||(club(r)&&move!==0))&&changedTeams.has(r.id)){
   out.push(candidate('rank:'+r.id,'rank-change',[r],{team:rowEvidence(r),previous:rowEvidence(p),move,matchIds:additions.filter(f=>f.home===r.id||f.away===r.id).map(f=>f.id).sort(cmp)},Math.abs(move)>=3?68:52));
  }
  const f=r.form,old=p.form;
  if(!f.available||!old.available||revisedTeams.has(r.id)||!changedTeams.has(r.id)||!additions.some(x=>x.id===f.latest&&x.result.kind==='score'))continue;
  // Late results can change a window but must not be reported as a new latest-match run.
  const newest=f.recent.at(-1),oldNewest=old.recent.at(-1);
  if(oldNewest&&newest.date<oldNewest.date)continue;
  if(f.wins>=3&&f.wins>old.wins){
   out.push(candidate('form:'+r.id,'winning-streak',[r],{team:rowEvidence(r),form:fEvidence(r).form},f.wins>=5?78:62));
  }else if(f.unbeaten>=4&&f.unbeaten>old.unbeaten){
   out.push(candidate('form:'+r.id,'unbeaten-streak',[r],{team:rowEvidence(r),form:fEvidence(r).form},f.unbeaten>=6?75:60));
  }else if(f.recent.length===5&&old.recent.length===5&&f.points>=10&&f.points-old.points>=3){
   out.push(candidate('form:'+r.id,'recent-form',[r],{team:rowEvidence(r),form:fEvidence(r).form,previousPoints:old.points},58));
  }
 }
 const me=b.table.find(club),oldMe=me&&prev.get(me.id);
 if(me&&oldMe&&me.played>=3&&me.rank>1){
  const above=b.table[me.rank-2],oldAbove=a.table[oldMe.rank-2];
  const gapAbove=above.pts-me.pts;
  // Only a future, dated, unplayed fixture; no inferred odds, final position or intent.
  const next=nextClubFixture(after);
  if(next&&gapAbove>=0&&gapAbove<=3&&(changedTeams.has(me.id)||changedTeams.has(above.id))&&(!oldAbove||oldAbove.id!==above.id||oldAbove.pts-oldMe.pts!==gapAbove||me.pts!==oldMe.pts)){
   out.push(candidate('club-chase','club-chase',[me,above],{team:rowEvidence(me),target:rowEvidence(above),gap:gapAbove,next,conditionalPoints:me.pts+3},58));
  }
 }
 return out.sort((a,b)=>b.points-a.points||cmp(a.id,b.id));
}
const ko=r=>short(r.nameKo||r.id),en=r=>short(r.id);
const pointsText=n=>n+(n===1?' point':' points');
const counts=(r,k)=>k?r.played+'경기 '+r.pts+'점':r.pts+' pts from '+r.played+' matches';
const compare=(a,b,k)=>k?ko(a)+' '+counts(a,true)+' · '+ko(b)+' '+counts(b,true):en(a)+' '+counts(a,false)+' · '+en(b)+' '+counts(b,false);
const caution=(a,b,k)=>a.played===b.played?null:k?'두 팀의 소화 경기수가 '+Math.abs(a.played-b.played)+'경기 차이 나므로 승점 차이만으로 경기력을 단정할 수 없다.':'The teams differ by '+Math.abs(a.played-b.played)+' matches played; the points gap alone does not establish relative performance.';
function feature(c,k){
 const e=c.evidence,t=e.team;
 if(c.type==='leader-race'){
  const l=e.leader,r=e.runnerUp,g=e.gap;
  const title=k?(g===0?ko(l)+'·'+ko(r)+', 승점 동률의 선두 경쟁':e.changedLeader?ko(l)+', 등록 순위표 선두로 올라서다':ko(l)+' 선두 유지… 2위와 '+g+'점 차'):(g===0?en(l)+' and '+en(r)+' level on points at the top':e.changedLeader?en(l)+' move to the top of the recorded table':en(l)+' lead by '+pointsText(g));
  return {title,subtitle:compare(l,r,k),paragraphs:[k?'현재 등록 순위표에서 '+ko(l)+'가 1위, '+ko(r)+'가 2위다. 승점 차는 '+g+'점이다.':en(l)+' are first and '+en(r)+' second in the recorded table, with a gap of '+g+' points.',k?'직전 데이터 기준 선두는 '+ko(e.previousLeader)+', 1·2위 승점 차는 '+e.previousGap+'점이었다.':'The preceding snapshot had '+en(e.previousLeader)+' first, with a '+e.previousGap+'-point gap.',...(g===0?[k?'승점 동률은 기존 순위 산정 기준에 따라 정렬됐다.':'The tied points totals are ordered using the existing tiebreak rules.']:[]),caution(l,r,k)].filter(Boolean)};
 }
 if(c.type==='rank-change'){
  const p=e.previous,m=e.move;
  return {title:k?ko(t)+', '+p.rank+'위에서 '+t.rank+'위로 '+(m>0?'상승':'하락'):en(t)+' '+(m>0?'rise':'fall')+' from '+p.rank+' to '+t.rank,subtitle:k?counts(t,true)+' · 직전 반영 대비':'Recorded table · '+counts(t,false),paragraphs:[k?'직전 데이터와 비교해 순위가 '+Math.abs(m)+'계단 '+(m>0?'올랐다.':'내려갔다.'):'The recorded rank '+(m>0?'rose':'fell')+' by '+Math.abs(m)+' places since the preceding snapshot.',k?'승점은 '+p.pts+'점에서 '+t.pts+'점으로 변했으며 소화 경기수는 '+p.played+'경기에서 '+t.played+'경기로 바뀌었다.':'Points changed from '+p.pts+' to '+t.pts+', with matches played moving from '+p.played+' to '+t.played+'.']};
 }
 if(['winning-streak','unbeaten-streak','recent-form'].includes(c.type)){
  const f=e.form,n=c.type==='winning-streak'?f.wins:f.unbeaten;
  const title=c.type==='recent-form'?(k?ko(t)+', 최근 5경기 '+f.points+'점… 상승한 경기 성적':en(t)+' take '+f.points+' points from their last five played matches'):(k?ko(t)+', 실제 경기 '+n+'경기 '+(c.type==='winning-streak'?'연승':'무패')+' 이어가다':en(t)+' extend '+(c.type==='winning-streak'?'winning':'unbeaten')+' run to '+n+' played matches');
  const seq=f.recent.map(r=>k?({W:'승',D:'무',L:'패'})[r.result]:r.result).join(' · ');
  return {title,subtitle:k?'최근 '+f.recent.length+'경기 '+f.points+'점 · '+seq:'Last '+f.recent.length+' played matches: '+f.points+' pts · '+seq,paragraphs:[k?'실제 치른 리그 경기의 킥오프 날짜 순으로 집계한 최근 '+f.recent.length+'경기 성적은 '+seq+'다.':'In kickoff order, the last '+f.recent.length+' played league matches were '+seq+'.',k?'몰수 경기는 공식 순위에는 반영하지만 이 경기력 집계에서는 제외했다.':'Administrative forfeits count in the official table but are excluded from this form analysis.',...(c.type==='recent-form'?[k?'직전 최근 5경기 승점은 '+e.previousPoints+'점이었다.':'The preceding five-match form window yielded '+e.previousPoints+' points.']:[])]};
 }
 if(c.type==='club-chase'){
  const r=e.target,n=e.next,opp=short(n.home===CLUB?(k?n.awayKo||n.away:n.away):(k?n.homeKo||n.home:n.home)),g=e.gap;
  return {title:k?'치주물루, 다음 경기에서 승점 추격 기회':'Chizumulu have a chance to close the points gap',subtitle:compare(t,r,k),paragraphs:[k?'현재 바로 위 순위인 '+ko(r)+'와 승점 차는 '+g+'점이다.':(g===0?'Chizumulu are level on points with '+en(r)+', the side immediately above them.':'The side immediately above Chizumulu, '+en(r)+', is '+pointsText(g)+' ahead.'),k?'등록된 다음 경기는 '+opp+'전('+n.date+' '+n.time+' CAT)이다. 승리한다면 치주물루의 승점은 '+e.conditionalPoints+'점이 된다.':'The next registered fixture is against '+opp+' ('+n.date+' '+n.time+' CAT). A win would take Chizumulu to '+e.conditionalPoints+' points.',k?'상대 팀들의 결과와 동률 처리에 따라 실제 순위는 달라질 수 있다. 승리나 순위 상승을 예측한 것은 아니다.':'The actual position depends on other results and tiebreaks. This is not a prediction of a win or a rank increase.',caution(t,r,k)].filter(Boolean)};
 }
 return null;
}
export function renderAnalysis(candidate){
 const k=feature(candidate,true),e=feature(candidate,false);
 if(!k||!e)return {status:'held',reason:'unknown-analysis-type'};
 const {team,previous,target}=candidate.evidence;
 const position=team&&{'rank-change':true,'club-chase':true}[candidate.type]?
  editorial.standings({...team,gd:team.gf-team.ga},candidate.type==='club-chase'?target:null):[];
 const copy=editorial.compose({title:{ko:k.title,en:e.title},subtitle:{ko:k.subtitle,en:e.subtitle},
  blocks:[...k.paragraphs.map((line,i)=>({...editorial.block('analysis-'+i,line,e.paragraphs[i]),required:true})),...position]});
 if(!copy)return {status:'held',reason:'editorial-validation-failed'};
 const figures=candidate.type==='rank-change'&&candidate.club?editorial.tableFigures(team,previous):[];
 return {status:'ready',article:{id:candidate.id,type:candidate.type,competition:'league',club:candidate.club,importance:candidate.level,points:candidate.points,ko:copy.ko,en:copy.en,editorialVersion:editorial.version,...(figures.length?{figures}:{}),links:[],sourceFactId:candidate.id,evidenceHash:fingerprint(candidate.evidence),evidence:candidate.evidence,eventDate:null,videoUploadedAt:null}};
}
