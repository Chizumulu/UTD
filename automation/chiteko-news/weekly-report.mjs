import editorial from '../../report.js';
import {CLUB,fingerprint} from './engine.mjs';
import {matchBackground} from './editorial-context.mjs';
import {promotionCopy} from './promotion-engine.mjs';
function roundRace(results, table, previous) {
 if(!table?.length)return [];
 const scored=results.filter(f=>f.result.kind==='score'&&!f.club);
 const contenders=table.slice(0,5).filter(r=>r.played>=3&&r.id!==CLUB);
 const output=[];
 for(const row of contenders){
  const match=scored.find(f=>f.home===row.id||f.away===row.id);
  if(!match)continue;
  const side=match.home===row.id?'away':'home',opponent=table.find(r=>r.id===match[side]);
  if(!opponent?.played)continue;
  const old=previous?.find(r=>r.id===row.id);
  const ko=editorial.short(row.nameKo||row.id),en=editorial.short(row.id);
  const against=editorial.short(opponent.nameKo||opponent.id),againstEn=editorial.short(opponent.id);
  output.push(editorial.block('weekly-contender-'+row.rank,
   ko+'의 '+against+'전 결과까지 반영한 순위는 '+row.rank+'위다. '+row.played+'경기에서 '+row.pts+
    '점을 쌓아 공식 득실차 '+row.gd+'를 기록했다. '+against+'는 '+opponent.rank+'위, 승점 '+opponent.pts+'점이다.'+
    (old?.played&&old.rank!==row.rank?' 직전 집계에서 '+ko+'의 순위는 '+old.rank+'위였다.':''),
   'After the match with '+againstEn+', '+en+' sit '+row.rank+' in the table with '+row.pts+' points from '+row.played+
    ' games and a goal difference of '+row.gd+'. '+againstEn+' are on '+opponent.pts+' points in position '+opponent.rank+'.'+
    (old?.played&&old.rank!==row.rank?' '+en+' were in position '+old.rank+' at the previous update.':'')));
 }
 return output;
}
export const isWeeklyReport=id=>/^league:weekly-report-round\d+$/.test(id);
export function weeklyReports(snapshot,entries,now,{league=null,priorLeague=null}={}){
 const rounds=new Map();
 for(const f of snapshot.facts){
  if(f.kind!=='match'||f.competition!=='league'||!/^round\d+$/.test(f.round))continue;
  const group=rounds.get(f.round)||[];group.push(f);rounds.set(f.round,group);
 }
 const out=[],at=Date.parse(now);
 for(const [round,rows] of rounds){
  const id='league:weekly-report-'+round,existing=entries.find(e=>e.id===id);
  const results=rows.filter(f=>f.resolved&&!f.postponed&&f.result);
  const dates=results.map(f=>f.date).filter(Boolean).sort();
  // An administrative result can be confirmed before its scheduled date. It must
  // not hide a recent round merely because the last scheduled date is in the future.
  const last=dates.filter(d=>Date.parse(d+'T00:00:00+02:00')<=at).at(-1);
  const recent=last&&Date.parse(last+'T00:00:00+02:00')>=at-7*86400000;
  const complete=results.length===rows.length,clubMatch=results.find(f=>f.club);
  // A substantially completed round is newsworthy even if the club's match is postponed.
  // Never infer missing scores; label it a progress report until every result is verified.
  const substantial=results.length>=2&&results.length*2>=rows.length;
  if(!results.length||(!complete&&!clubMatch&&!substantial)){
   if(existing)out.push({id});continue;
  }
  if(!existing&&!recent)continue;
  const n=Number(round.slice(5)),points=clubMatch?78:55;
  const ordered=[...results].sort((a,b)=>Number(b.club)-Number(a.club)||a.id.localeCompare(b.id));
  const evidenceHash=fingerprint([{round,members:ordered.map(f=>f.id),complete},ordered.map(f=>[f.id,f.result,snapshot.editorial?.[f.id]||null])]);
  if(existing?.article.editorialVersion===editorial.version&&existing.article.evidenceHash===evidenceHash){
   out.push({id,article:existing.article});continue;
  }
  // Existing reports have no retained round-table snapshot. Their prose can
  // safely be rebuilt only from the unchanged round evidence.
  const historical=!!existing&&(!recent||existing.article.evidenceHash===evidenceHash);
  const subject=!historical&&clubMatch?league?.table.find(r=>r.id===CLUB):null;
  const rival=subject?league.table[subject.rank===1?1:subject.rank-2]:null;
  const clubContext=!historical&&clubMatch?matchBackground(
   {fact:clubMatch,type:'result'}, {...snapshot,leagueEditorial:league,priorLeague}
  ).filter(b=>!b.id.startsWith('table-')&&b.id!=='previous-meeting'):[];
  const impact=!historical&&clubMatch?snapshot.promotion?.impacts?.[clubMatch.id]:null;
  const modelKo=promotionCopy(impact,true),modelEn=promotionCopy(impact,false);
  const context=[...roundRace(ordered,historical?null:league?.table,priorLeague?.table),...clubContext,...modelKo.map((line,i)=>editorial.block('weekly-model-'+i,line,modelEn[i]))];
  const report=editorial.compose(editorial.weeklyPlan({round:n,total:rows.length,subject,rival,context,prior:subject?priorLeague?.table.find(r=>r.id===CLUB):null,
   results:ordered.map(f=>{
    const meta=snapshot.editorial?.[f.id],stars=meta?.stars||[];
    return {home:editorial.short(f.home),away:editorial.short(f.away),
     homeKo:editorial.short(f.homeKo||f.home),awayKo:editorial.short(f.awayKo||f.away),
     club:f.club,clubSide:f.home===CLUB?'home':'away',score:f.result.score,forfeit:f.result.kind==='forfeit',
     stars:f.result.kind==='score'?stars.map(g=>({
      name:g.name,count:g.count,team:editorial.short(f[g.side]),
      teamKo:editorial.short(f[g.side+'Ko']||f[g.side])
     })):[]};
   })
  }));
  if(!report){out.push({id});continue;}
  const evidence={round,members:ordered.map(f=>f.id),complete};
  out.push({id,article:{id,sourceFactId:id,type:'weekly-report',competition:'league',club:!!clubMatch,
   importance:clubMatch?'high':'medium',points,ko:report.ko,en:report.en,editorialVersion:editorial.version,
   links:[{kind:'report',url:'#/report'}],eventDate:last||null,videoUploadedAt:null,evidence,
   evidenceHash}});
 }
 for(const e of entries.filter(e=>isWeeklyReport(e.id)))if(!out.some(x=>x.id===e.id))out.push({id:e.id});
 return out;
}
