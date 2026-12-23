// Only for synthetic unplayed-bracket simulations. Keep live source untouched.
// Derive fixture identities, dates, venues and graph from the current source,
// resetting result-dependent values so tests can exercise either outcome.
import {readSeoData} from '../../scripts/seo-pages.mjs';
// historicalDraw is an explicit synthetic replay of the earlier 17-link graph.
// It keeps regression cases for the old confirmed synthetic opponents reproducible
// without ever changing live fixtures or assuming that graph is the current draw.
export function unplayedMmbelwaSource(source,{historicalDraw=false}={}){
 const cup=readSeoData(source).cupTournaments.find(c=>c.id==='mmbelwaCup');
 const fixtures=cup.rounds.flatMap(r=>r.matches),byId=new Map(fixtures.map(f=>[f.id,f]));
 const edited=new Map(),visiting=new Set();
 function reset(id){
  if(edited.has(id))return edited.get(id);
  if(visiting.has(id)||!byId.has(id))throw Error('Invalid synthetic bracket link '+id);
  visiting.add(id);
  const f={...byId.get(id)};
  for(const k of ['homeScore','awayScore','pso','winnerSide','winnerSource','status','resultType','forfeit','postponed','cancelled','canceled','chizumuluScorers'])delete f[k];
  for(const s of ['home','away']){
   if(!f[s+'WinnerOf'])continue;
   const prev=reset(f[s+'WinnerOf']);
   f[s]=prev.home+' / '+prev.away+' winner';
   f[s+'Ko']=(prev.homeKo??prev.home)+' / '+(prev.awayKo??prev.away)+' 승자';
  }
  visiting.delete(id);edited.set(id,f);return f;
 }
 for(const f of fixtures)reset(f.id);
 if(historicalDraw){
  // The original replay predates the verified playoff draw.
  delete edited.get('mmbelwa-playoff-r1').drawConfirmed;
  const edges=[[1,3,1],[4,2,2],[8,5,3],[6,7,4],[9,12,5],[10,14,6],[15,16,8],[17,18,9]];
  for(const [h,a,n] of edges){
   const id='mmbelwa-r2-'+n;
   const original=edited.has(id)?id:n===9?'mmbelwa-r2-pending-chizumulu':id;
   const f=edited.get(original);
   if(!f)throw Error('Missing historical synthetic slot '+id);
   f.id=id;delete f.drawPending;
   for(const [side,feeder] of [['home',h],['away',a]]){
    const ref='mmbelwa-r1-'+feeder,prev=edited.get(ref);
    if(!prev)throw Error('Missing historical feeder '+ref);
    f[side+'WinnerOf']=ref;f[side]=prev.home+' / '+prev.away+' winner';f[side+'Ko']=(prev.homeKo??prev.home)+' / '+(prev.awayKo??prev.away)+' 승자';
   }
  }
 }
 // Manual lineups are result-dependent too. Tests that need one add it explicitly.
 const declaration=/^const cupMatchLineups = (?:\{\};|\{[\s\S]*?^\}[ \t]*;)/m;
 if(!declaration.test(source))throw Error('Missing synthetic cup lineup declaration');
 const isolated=source.replace(declaration,'const cupMatchLineups = {};');
 return isolated.replace(/^([ \t]*)(\{"id":"mmbelwa-[a-z0-9-]+"[^\r\n]*\})(,?)(\r?)$/gm,(line,indent,json,comma,eol)=>{
  const original=JSON.parse(json),f=edited.get(original.id);
  return f?indent+JSON.stringify(f)+comma+eol:line;
 });
}
