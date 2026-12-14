// Only for synthetic unplayed-bracket simulations. Keep live source untouched.
// Derive fixture identities, dates, venues and graph from the current source,
// resetting result-dependent values so tests can exercise either outcome.
import {readSeoData} from '../../scripts/seo-pages.mjs';
export function unplayedMmbelwaSource(source){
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
 // Manual lineups are result-dependent too. Tests that need one add it explicitly.
 const declaration=/^const cupMatchLineups = (?:\{\};|\{[\s\S]*?^\}[ \t]*;)/m;
 if(!declaration.test(source))throw Error('Missing synthetic cup lineup declaration');
 const isolated=source.replace(declaration,'const cupMatchLineups = {};');
 return isolated.replace(/^([ \t]*)(\{"id":"mmbelwa-[a-z0-9-]+"[^\r\n]*\})(,?)(\r?)$/gm,(line,indent,json,comma,eol)=>{
  const original=JSON.parse(json),f=edited.get(original.id);
  return f?indent+JSON.stringify(f)+comma+eol:line;
 });
}
