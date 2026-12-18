import {readSeoData} from '../../scripts/seo-pages.mjs';
import {buildTeamRegistry} from './team-registry.mjs';
import {roundKey,isPendingDrawSlot} from './strict-match.mjs';
import {planMmbelwaChanges} from './plan-changes.mjs';

const SIDES=['home','away'];
const ORDER={p1:0,p2:1,r1:2,r2:3};
const present=v=>v!==undefined&&v!==null&&v!=='';
const score=v=>Number.isSafeInteger(v)&&v>=0;
const finalStatus=new Set(['finished','full_time','ended','completed','ft']);
const special=v=>/^(?:forfeit|walk[ _-]?over|awarded|abandoned|cancelled|canceled|postponed)$/i.test(String(v??''));
const hasResult=f=>['home','away'].includes(f.winnerSide)||present(f.homeScore)||present(f.awayScore)||present(f.pso)||finalStatus.has(f.status);
const protectedState=f=>f.postponed||f.forfeit||f.cancelled||f.canceled||special(f.status)||special(f.resultType);
function winnerSide(f){
 if(protectedState(f)||present(f.status)&&!finalStatus.has(f.status))return null;
 if(!present(f.homeScore)&&!present(f.awayScore)&&!present(f.pso)&&['home','away'].includes(f.winnerSide))return f.winnerSide;
 if(!score(f.homeScore)||!score(f.awayScore))return null;
 if(f.homeScore!==f.awayScore)return !present(f.pso)?(f.homeScore>f.awayScore?'home':'away'):null;
 if(typeof f.pso!=='string'||!/^\d+\s*:\s*\d+$/.test(f.pso))return null;
 const [h,a]=f.pso.split(':').map(Number);
 return score(h)&&score(a)&&h!==a?(h>a?'home':'away'):null;
}
function graph(cup){
 if(cup?.id!=='mmbelwaCup'||!Array.isArray(cup.rounds))throw Error('Expected Mmbelwa Cup');
 const nodes=new Map(),edges=[],outgoing=new Set();
 for(const r of cup.rounds){
  const round=roundKey(r.labelEn);
  if(!Object.hasOwn(ORDER,round)||!Array.isArray(r.matches))throw Error('Invalid round');
  for(const f of r.matches){
   if(typeof f.id!=='string'||!/^mmbelwa-[a-z0-9-]+$/.test(f.id)||nodes.has(f.id))throw Error('Invalid or duplicate fixture ID: '+f.id);
   nodes.set(f.id,{f,round});
  }
 }
 for(const [id,{f,round}] of nodes)for(const side of SIDES){
  const ref=f[side+'WinnerOf'];
  if(!present(ref))continue;
  const prev=nodes.get(ref);
  if(!prev||ORDER[prev.round]>=ORDER[round])throw Error('Invalid forward winner link: '+ref+' -> '+id);
  if(outgoing.has(ref))throw Error('Winner feeds multiple slots: '+ref);
  outgoing.add(ref);
  edges.push({from:ref,to:id,side});
 }
 const sorted=[...nodes.values()].sort((a,b)=>ORDER[a.round]-ORDER[b.round]);
 return {nodes,edges,sorted};
}
function teamNames(cup,registry){
 const map=new Map();
 for(const region of cup.regionalQualifiers??[])for(const group of region.groups??[])for(const t of group.teams??[]){
  const id=registry.resolve(t.en)?.id;
  if(!id||!t.ko||map.has(id))throw Error('Invalid roster identity: '+t.en);
  map.set(id,{en:registry.byId.get(id).name,ko:t.ko});
 }
 if(map.size!==registry.byId.size)throw Error('Roster registry mismatch');
 return map;
}
const exactPlaceholder=(value,feeder,suffix,ko=false)=>{
 const a=feeder[ko?'homeKo':'home'],b=feeder[ko?'awayKo':'away'];
 return !present(value)||typeof a==='string'&&typeof b==='string'&&value===a+' / '+b+suffix;
};
// Takes a stored cup or a 2-C in-memory preview, never arbitrary winner claims.
// baseline preserves the original placeholder text even if an earlier slot
// is resolved during this pass. All edits are confined to the cloned preview.
export function planAdvancement(cup,{baseline=cup,blockedFixtureIds=[]}={}){
 const registry=buildTeamRegistry();
 if(registry.collisions.length)throw Error('Ambiguous team registry');
 const {nodes,edges,sorted}=graph(cup);
 const base=graph(baseline);
 if(JSON.stringify(edges)!==JSON.stringify(base.edges)||nodes.size!==base.nodes.size||
  [...nodes.keys()].some(id=>!base.nodes.has(id)))throw Error('Draw graph changed during preview');
 const names=teamNames(cup,registry);
 const preview=structuredClone(cup);
 const target=new Map(preview.rounds.flatMap(r=>r.matches).map(f=>[f.id,f]));
 const winners=new Map(),proposals=[],held=[],unchanged=[],blocked=new Set(blockedFixtureIds);
 const statusByLink=new Map();
 for(const {f} of sorted){
  const row=target.get(f.id),pending=[],confirmed=[],ids={},problems=[];
  for(const side of SIDES){
   const ref=f[side+'WinnerOf'],direct=registry.resolve(f[side]);
   if(!present(ref)){
    if(isPendingDrawSlot(f,side))continue;
    if(!direct)problems.push({side,reason:'unregistered_direct_team'});
    else ids[side]=direct.id;
    continue;
   }
   const edge={from:ref,to:f.id,side};
   const key=f.id+':'+side,prev=base.nodes.get(ref).f;
   const win=winners.get(ref);
   // A concrete, manually assigned participant must be proven by the feeder.
   if(!win){
    if(!direct&&(!exactPlaceholder(f[side],prev,' winner')||!exactPlaceholder(f[side+'Ko'],prev,' 승자',true)))problems.push({...edge,reason:'unrecognized_or_manual_slot_text'});
    statusByLink.set(key,{...edge,status:'pending'});
    held.push({...edge,reason:direct?'confirmed_slot_without_verified_winner':'winner_unresolved'});
    continue;
   }
   const team=names.get(win);
   if(direct){
    if(direct.id!==win){problems.push({...edge,reason:'confirmed_team_conflict',existingTeam:direct.id,winner:win});continue;}
    ids[side]=win;confirmed.push({...edge,teamId:win});
    statusByLink.set(key,{...edge,status:'unchanged',teamId:win});continue;
   }
   if(!exactPlaceholder(f[side],prev,' winner')||!exactPlaceholder(f[side+'Ko'],prev,' 승자',true)){
    problems.push({...edge,reason:'unrecognized_or_manual_slot_text'});continue;
   }
   if(hasResult(f)||protectedState(f)){
    problems.push({...edge,reason:'target_result_or_special_state_protected'});continue;
   }
   ids[side]=win;
   pending.push({...edge,teamId:win,before:{[side]:f[side]??null,[side+'Ko']:f[side+'Ko']??null},
    changes:{[side]:team.en,[side+'Ko']:team.ko},writeAllowed:false,requiresSchemaVerification:true});
  }
  if(ids.home&&ids.home===ids.away)problems.push({to:f.id,reason:'same_team_on_both_sides'});
  if(blocked.has(f.id))problems.push({to:f.id,reason:'conflicting_result_evidence'});
  if(problems.length){
   held.push(...problems);
   // Atomic for this target: do not fill either slot if the other is in conflict.
   for(const side of SIDES){
    const ref=f[side+'WinnerOf'];if(!present(ref))continue;
    statusByLink.set(f.id+':'+side,{from:ref,to:f.id,side,status:'blocked'});
   }
   continue;
  }
  unchanged.push(...confirmed);
  for(const p of pending){
   Object.assign(row,p.changes);proposals.push(p);
   statusByLink.set(f.id+':'+p.side,{from:p.from,to:p.to,side:p.side,status:'proposed',teamId:p.teamId});
  }
  if(f.drawPending===true||!ids.home||!ids.away)continue;
  // The inferred playoff fixture needs separately confirmed draw evidence.
  // This flag is a provisional local contract, not an API-provided override.
  if(f.id==='mmbelwa-playoff-r1'&&f.drawConfirmed!==true){
   if(hasResult(f))held.push({from:f.id,reason:'inferred_playoff_requires_draw_confirmation'});
   continue;
  }
  const side=winnerSide(f);
  if(side)winners.set(f.id,ids[side]);
 }
 const links=edges.map(e=>statusByLink.get(e.to+':'+e.side)??{...e,status:'pending'});
 return {mode:'dry_run',writeAllowed:false,requiresSchemaVerification:true,
  registeredFixtures:nodes.size,registeredLinks:edges.length,links,proposals,held,unchanged,preview};
}
export function planMmbelwaWithAdvancement(items,cup,options){
 // Validate the stored graph and detect manual conflicts before 2-C calls its
 // strict indexer. No partial schedule/result preview on an invalid graph.
 const initial=planAdvancement(cup);
 const resultPlan=planMmbelwaChanges(items,cup,options);
 if(!resultPlan.proposals.length&&initial.held.some(h=>['confirmed_team_conflict','same_team_on_both_sides','unregistered_direct_team','unrecognized_or_manual_slot_text'].includes(h.reason))){
  return {mode:'dry_run',writeAllowed:false,requiresSchemaVerification:true,
   resultPlan:null,advancement:initial,blocked:true,reason:'stored_draw_conflict'};
 }
 const blockedFixtureIds=[...new Set(resultPlan.held.filter(h=>h.fixtureId&&/conflict|protected|special|ambiguous_or_missing_source/.test(h.reason)).map(h=>h.fixtureId))];
 // Do not match downstream API results against speculative incoming winners:
 // 2-C still requires participants fixed by the original stored bracket.
 const advancement=planAdvancement(resultPlan.preview,{baseline:cup,blockedFixtureIds});
 return {mode:'dry_run',writeAllowed:false,requiresSchemaVerification:true,resultPlan,advancement,blocked:false};
}
export function planMmbelwaAdvancementFromSource(source,items,options){
 return planMmbelwaWithAdvancement(items,readSeoData(source).cupTournaments.find(c=>c.id==='mmbelwaCup'),options);
}
