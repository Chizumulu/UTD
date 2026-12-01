// Preview-only bridge: never writes a public feed or chooses publication timestamps.
import {getFeed,getArchive} from './ledger.mjs';
import {verifiedVideoFixture} from './article.mjs';
export function projectNews(ledger,{now,teams=[],limit=Infinity}={}){
 const source=new Map(ledger.articles.map(e=>[e.id,e.sourceFact]));
 const summarized=new Set(ledger.articles.filter(e=>e.status==='active'&&e.article.type==='schedule-roundup')
  .flatMap(e=>e.article.evidence.members));
 const roster=Object.fromEntries(teams.filter(t=>typeof t.nameEn==='string'&&typeof t.logoSrc==='string').map(t=>[t.nameEn,t.logoSrc]));
 const decorate=a=>{
  const f=source.get(a.id),e=a.evidence;
  const linked=f?.kind==='video'?verifiedVideoFixture(f,ledger.snapshot):null;
  const ids=[f?.home,f?.away,linked?.home,linked?.away,e?.team?.id,e?.leader?.id,e?.runnerUp?.id,e?.target?.id].filter(Boolean);
  return {...a,teams:[...new Set(ids)].slice(0,2)};
 };
 const grouped=a=>['fixture','schedule'].includes(a.type)&&summarized.has(a.sourceFactId);
 return {articles:getFeed(ledger,{now,limit:Infinity}).filter(a=>!grouped(a)).slice(0,limit).map(decorate),
  archive:getArchive(ledger).map(a=>decorate(grouped(a)?{...a,status:'archived'}:a)),crestByTeam:roster};
}
