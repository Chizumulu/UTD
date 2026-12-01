// Editorial evidence derived only from the trusted registered fixture data.
const clean=v=>typeof v==='string'?v.normalize('NFC').trim().replace(/\s+/g,' '):'';
const key=v=>clean(v).toLowerCase().replace(/\s+fc$/,'').replace(/^vision academy$/,'vision s academy').replace(/^mafu$/,'mafu stars');
const club=v=>key(v)==='chizumulu united';
export function verifiedGoals(text,total){
 if(!Number.isSafeInteger(total)||total<1||!clean(text))return [];
 const out=[],seen=new Set();
 for(const segment of text.split(/,(?![^()]*\))/)){
  const m=clean(segment).match(/^([^()]+?)(?:\s*\(([^()]+)\))?$/);
  if(!m)return [];
  const name=clean(m[1]),note=clean(m[2]),id=name.toLowerCase();
  if(!name||/^(없음|미상|미확인|미정|unknown|none|n\/a|[-–—])$/i.test(name)||seen.has(id))return [];
  if(note&&!/^(?:\d+\s*(?:골|goals?)|PK)(?:\s*[,/]\s*PK)?$/i.test(note))return [];
  const count=Number(note.match(/^(\d+)\s*(?:골|goals?)/i)?.[1]??1);
  if(!Number.isSafeInteger(count)||count<1)return [];
  seen.add(id);out.push({name,count});
 }
 // Ambiguous repeats and incomplete/over-counted records are never promoted.
 return out.reduce((n,g)=>n+g.count,0)===total?out:[];
}
export function cupRelevance(cup,teams){
 const rows=(cup.rounds||[]).flatMap(r=>r.matches||[]);
 const byId=new Map(rows.filter(m=>m.id).map(m=>[m.id,m]));
 const links=m=>[m.homeWinnerOf,m.awayWinnerOf].filter(x=>byId.has(x));
 const mine=new Set(rows.filter(m=>club(m.home)||club(m.away)).map(m=>m.id).filter(Boolean));
 // Follow only explicit winner connections; do not infer opponents from names.
 const path=new Set(mine);
 let changed=true;
 while(changed){changed=false;for(const m of rows){
  if(m.id&&links(m).some(id=>path.has(id))&&!path.has(m.id)){path.add(m.id);changed=true;}
 }}
 const related=new Set();
 const visit=id=>{if(related.has(id)||mine.has(id))return;related.add(id);for(const p of links(byId.get(id)||{}))visit(p);};
 for(const m of rows)if(path.has(m.id))for(const p of links(m))visit(p);
 const league=new Set(teams.map(t=>key(t.nameEn)));
 return m=>club(m.home)||club(m.away)?'club':league.has(key(m.home))||league.has(key(m.away))||related.has(m.id)||path.has(m.id)?'related':'other';
}
export function leagueSpotlight(row,match){
 if(row.result?.kind!=='score'||row.postponed||!row.resolved)return null;
 const [h,a]=row.result.score;
 const stars=[...verifiedGoals(match.scorersHome,h).map(g=>({...g,side:'home'})),...verifiedGoals(match.scorersAway,a).map(g=>({...g,side:'away'}))].filter(g=>g.count>=2).sort((a,b)=>b.count-a.count||a.name.localeCompare(b.name));
 if(Math.max(h,a)<4&&!stars.length)return null;
 return {stars,maxGoals:Math.max(h,a)};
}
export function spotlightCopy(f,meta,ko){
 if(!meta||f.result?.kind!=='score')return null;
 const name=g=>ko?(f[g.side+'Ko']||f[g.side]):f[g.side];
 const goals=g=>ko?g.count+'골':g.count+' goals';
 const stars=meta.stars||[];
 const lines=stars.map(g=>ko?name(g)+' 소속 '+g.name+' 선수는 '+goals(g)+'을 기록했다.':g.name+' scored '+goals(g)+' for '+name(g)+'.');
 if(meta.maxGoals>=4)for(const side of ['home','away']){
  const n=f.result.score[side==='home'?0:1];
  if(n>=4)lines.push(ko?(f[side+'Ko']||f[side])+'는 '+n+'득점을 기록했다.':f[side]+' scored '+n+' goals.');
 }
 const top=stars[0];
 return {prefix:top?(ko?top.name+' '+goals(top)+'… ':top.name+' scores '+goals(top)+' — '):'',lines};
}
