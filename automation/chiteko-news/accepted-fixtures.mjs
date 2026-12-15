// Keep the same complete-source guard in collection and publication preparation.
export function hasMissingAcceptedFixture(previous,current){
 if(!previous)return false;
 const ids=new Set(current.facts.map(f=>f.id));
 // The Dec 15 NRFA draw replaced the undated Danger Boys–Luviri placeholder.
 // Permit only this retired pairing, only when the confirmed replacement is present.
 const revisedDraw=current.facts.some(f=>f.id==='mmbelwaCup:mmbelwa-r2-8'&&f.resolved&&
  f.home==='Jenda United FC'&&f.away==='Danger Boys FC'&&f.date==='2026-12-19');
 const retiredPlaceholder=f=>revisedDraw&&f.id==='mmbelwaCup:mmbelwa-r2-9'&&
  f.home==='Danger Boys FC'&&f.away==='Luviri FC'&&f.date===null&&f.time===null&&!f.result;
 return previous.facts.some(f=>f.kind==='match'&&f.resolved&&!ids.has(f.id)&&!retiredPlaceholder(f));
}
