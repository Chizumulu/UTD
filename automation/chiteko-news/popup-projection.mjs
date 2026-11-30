// Preview-only bridge: never writes a public feed or chooses publication timestamps.
import {getFeed,getArchive} from './ledger.mjs';
import {verifiedVideoFixture} from './article.mjs';
export function projectNews(ledger,{now,teams=[],limit=8}={}){
 const source=new Map(ledger.articles.map(e=>[e.id,e.sourceFact]));
 const roster=Object.fromEntries(teams.filter(t=>typeof t.nameEn==='string'&&typeof t.logoSrc==='string').map(t=>[t.nameEn,t.logoSrc]));
 const decorate=a=>{
  const f=source.get(a.id),e=a.evidence;
  const linked=f?.kind==='video'?verifiedVideoFixture(f,ledger.snapshot):null;
  const ids=[f?.home,f?.away,linked?.home,linked?.away,e?.team?.id,e?.leader?.id,e?.runnerUp?.id,e?.target?.id].filter(Boolean);
  return {...a,teams:[...new Set(ids)].slice(0,2)};
 };
 return {articles:getFeed(ledger,{now,limit}).map(decorate),archive:getArchive(ledger).map(decorate),crestByTeam:roster};
}
