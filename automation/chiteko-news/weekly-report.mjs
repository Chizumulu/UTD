import {fingerprint} from './engine.mjs';
export const isWeeklyReport=id=>/^league:weekly-report-round\d+$/.test(id);
export function weeklyReports(snapshot,entries,now){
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
  const names=(f,ko)=>[ko?(f.homeKo||f.home):f.home,ko?(f.awayKo||f.away):f.away];
  const copy=ko=>{
   const title=ko?'NRFA 리그 원 '+n+'라운드 '+(complete?'종합 리포트':'중간 리포트'):'NRFA League One round '+n+' '+(complete?'roundup':'progress report');
   const subtitle=ko?results.length+'/'+rows.length+'경기 결과 확인':results.length+'/'+rows.length+' results confirmed';
   const paragraphs=ordered.map(f=>{
    const [h,a]=names(f,ko),r=f.result;
    const line=h+' '+r.score.join('-')+' '+a+(r.kind==='forfeit'?(ko?' (몰수)':' (forfeit)'):'');
    const stars=snapshot.editorial?.[f.id]?.stars||[];
    return line+(stars.length?' · '+stars.map(g=>g.name+' '+g.count+(ko?'골':' goals')).join(', '):'');
   });
   if(!complete)paragraphs.push(ko?'아직 확인되지 않은 경기는 집계하지 않았다.':'Unconfirmed fixtures are excluded.');
   return {title,subtitle,paragraphs};
  };
  const evidence={round,members:ordered.map(f=>f.id),complete};
  out.push({id,article:{id,sourceFactId:id,type:'weekly-report',competition:'league',club:!!clubMatch,
   importance:clubMatch?'high':'medium',points,ko:copy(true),en:copy(false),
   links:[{kind:'report',url:'#/report'}],eventDate:last||null,videoUploadedAt:null,evidence,
   evidenceHash:fingerprint([evidence,ordered.map(f=>[f.id,f.result,snapshot.editorial?.[f.id]||null])])}});
 }
 for(const e of entries.filter(e=>isWeeklyReport(e.id)))if(!out.some(x=>x.id===e.id))out.push({id:e.id});
 return out;
}
