import editorial from '../../report.js';
import {CLUB,fingerprint} from './engine.mjs';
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
  const historical=!!existing&&existing.article.evidenceHash===evidenceHash;
  const subject=!historical&&clubMatch?league?.table.find(r=>r.id===CLUB):null;
  const rival=subject?league.table[subject.rank===1?1:subject.rank-2]:null;
  const report=editorial.compose(editorial.weeklyPlan({round:n,total:rows.length,subject,rival,prior:subject?priorLeague?.table.find(r=>r.id===CLUB):null,
   results:ordered.map(f=>{
    const stars=snapshot.editorial?.[f.id]?.stars||[];
    return {home:editorial.short(f.home),away:editorial.short(f.away),
     homeKo:editorial.short(f.homeKo||f.home),awayKo:editorial.short(f.awayKo||f.away),
     club:f.club,clubSide:f.home===CLUB?'home':'away',score:f.result.score,forfeit:f.result.kind==='forfeit',
     scorers:f.club&&stars.length?{
      ko:stars.map(g=>g.name+'('+g.count+'골)').join(', '),
      en:stars.map(g=>g.name+' ('+g.count+(g.count===1?' goal)':' goals)')).join(', ')
     }:null};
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
