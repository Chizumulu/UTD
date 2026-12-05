// Canonical shootout preview contract, NOT an API schema adapter.
// Only callers that have independently verified source format and parent-match
// association may construct these records. Raw API payloads must never be cast
// into this contract. No writer, worker, dispatch, network or live UI here.
import {isDeepStrictEqual} from 'node:util';
import {normalizeName} from './team-registry.mjs';

const cups=new Set(['mmbelwaCup','faCup2627']);
const id=v=>typeof v==='string'&&/^[a-zA-Z0-9_.:-]{1,100}$/.test(v);
const date=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(Date.parse(v)).toISOString().slice(0,10)===v;
const time=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(v)?Date.parse(v):NaN;
const score=v=>Array.isArray(v)&&v.length===2&&v.every(n=>Number.isSafeInteger(n)&&n>=0);
const side=v=>v==='home'||v==='away';
const flip=v=>v==='home'?'away':'home';
const present=v=>v!==null&&v!==undefined&&v!=='';
const norm=normalizeName;
const special=f=>f.postponed||f.forfeit||f.cancelled||f.canceled||/^(?:forfeit|walk[ _-]?over|awarded|abandoned|cancelled|canceled|postponed)$/i.test(String(f.status??f.resultType??''))||/^(?:forfeit|walk[ _-]?over|awarded|abandoned|cancelled|canceled|postponed)$/i.test(String(f.resultType??''));
const safe={mode:'dry_run',writeAllowed:false,dispatchAllowed:false,apiAdapterVerified:false};
function existingPso(v){
 if(!present(v))return null;
 if(typeof v!=='string'||!/^\d+\s*:\s*\d+$/.test(v))return false;
 const a=v.split(':').map(Number);return score(a)&&a[0]!==a[1]?a:false;
}
function identity(row,reg){
 if(row.cupId!==reg.cupId||row.season!==reg.season||row.fixtureId!==reg.fixtureId||row.parentId!==reg.parentId||row.date!==reg.date)return null;
 const h=norm(row.home),a=norm(row.away),rh=norm(reg.home),ra=norm(reg.away);
 if(!h||!a||h===a)return null;
 if(h===rh&&a===ra)return {reverse:false};
 if(h===ra&&a===rh)return {reverse:true};
 return null;
}
export function previewPenaltySession(cup,reg,observations,{now=Date.now()}={}){
 const held=reason=>({...safe,decision:'held',reason,live:null,patch:null,advancement:[]});
 if(!cups.has(cup?.id)||reg?.cupId!==cup.id||reg?.season!==cup.year||!Number.isFinite(now)||!Array.isArray(observations))return held('invalid_cup_or_input');
 if(reg.verified!==true||reg.phase!=='regulation_final'||!id(reg.sourceId)||!id(reg.parentId)||!id(reg.fixtureId)||!date(reg.date)||!score(reg.score)||reg.score[0]!==reg.score[1]||!Number.isFinite(time(reg.observedAt))||time(reg.observedAt)>now)return held('unverified_regulation_draw');
 const fixtures=cup.rounds?.flatMap(r=>r.matches??[])??[];
 const matches=fixtures.filter(f=>f.id===reg.fixtureId);
 if(matches.length!==1)return held('ambiguous_or_missing_fixture');
 const f=matches[0];
 if(special(f)||f.id==='mmbelwa-playoff-r1'&&f.drawConfirmed!==true||!date(f.date)||f.date!==reg.date)return held('protected_or_unverified_fixture');
 if(!norm(f.home)||!norm(f.away)||norm(f.home)===norm(f.away)||String(f.home).includes(' / ')||String(f.away).includes(' / '))return held('unresolved_participants');
 const same=identity({...reg,home:f.home,away:f.away},reg);
 if(!same)return held('fixture_pair_mismatch');
 const orient=a=>same.reverse?[a[1],a[0]]:[...a];
 const regulation=orient(reg.score);
 if((present(f.homeScore)||present(f.awayScore))&&(!score([f.homeScore,f.awayScore])||f.homeScore!==regulation[0]||f.awayScore!==regulation[1]))return held('stored_regulation_conflict');
 const oldPso=existingPso(f.pso);
 if(oldPso===false||present(f.winnerSide)&&!side(f.winnerSide))return held('stored_result_invalid');
 const oldWinner=oldPso?oldPso[0]>oldPso[1]?'home':'away':f.winnerSide??null;
 if(oldPso&&side(f.winnerSide)&&oldWinner!==f.winnerSide)return held('stored_winner_conflict');
 const bySource=new Map(),sessions=new Set(),rows=[];
 for(const row of observations){
  const match=row&&identity(row,reg);
  if(!match||row.verified!==true||!id(row.sessionId)||!id(row.sourceId)||row.sourceId===reg.sourceId||!Number.isFinite(time(row.observedAt))||time(row.observedAt)<time(reg.observedAt)||time(row.observedAt)>now||!['shootout_live','shootout_final'].includes(row.phase))return held('unverified_session_or_identity');
  if(present(row.score)&&!score(row.score)||present(row.winnerSide)&&!side(row.winnerSide))return held('invalid_penalty_evidence');
  const reverse=match.reverse!==same.reverse;
  const pk=present(row.score)?(reverse?[row.score[1],row.score[0]]:[...row.score]):null;
  const winner=side(row.winnerSide)?(reverse?flip(row.winnerSide):row.winnerSide):null;
  if(row.phase==='shootout_live'&&(!pk||winner))return held('live_winner_or_missing_score');
  const derived=pk&&pk[0]!==pk[1]?(pk[0]>pk[1]?'home':'away'):null;
  if(row.phase==='shootout_final'&&(pk&&!derived||!pk&&!winner||winner&&derived&&winner!==derived))return held('unresolved_or_conflicting_final');
  const value={sessionId:row.sessionId,sourceId:row.sourceId,at:time(row.observedAt),phase:row.phase,pk,winner:row.phase==='shootout_final'?(derived??winner):null};
  if(bySource.has(value.sourceId)){
   if(!isDeepStrictEqual(bySource.get(value.sourceId),value))return held('source_revision_conflict');
   continue;
  }
  bySource.set(value.sourceId,value);sessions.add(row.sessionId);rows.push(value);
 }
 if(sessions.size>1)return held('multiple_sessions');
 rows.sort((a,b)=>a.at-b.at||a.sourceId.localeCompare(b.sourceId));
 let lastLive=null,terminal=null;
 for(const row of rows){
  if(row.phase==='shootout_live'){
   if(terminal||oldWinner)return held('live_after_final');
   if(lastLive&&(row.at===lastLive.at&&!isDeepStrictEqual(row.pk,lastLive.pk)||row.pk.some((n,i)=>n<lastLive.pk[i])))return held('conflicting_live_progress');
   lastLive=row;continue;
  }
  if(lastLive&&row.pk&&row.pk.some((n,i)=>n<lastLive.pk[i]))return held('final_regresses_live');
  if(terminal&&(terminal.winner!==row.winner||terminal.pk&&row.pk&&!isDeepStrictEqual(terminal.pk,row.pk)))return held('conflicting_final_evidence');
  if(!terminal||row.pk)terminal=row;
 }
 if(!terminal)return {...safe,decision:lastLive?'live_preview':'waiting_for_shootout',live:lastLive?{regulationScore:regulation,penaltyScore:lastLive.pk,sessionId:lastLive.sessionId,observedAt:new Date(lastLive.at).toISOString()}:null,patch:null,advancement:[]};
 if(oldWinner&&oldWinner!==terminal.winner||oldPso&&terminal.pk&&!isDeepStrictEqual(oldPso,terminal.pk))return held('stored_result_conflict');
 const patch={};
 if(!present(f.homeScore)){patch.homeScore=regulation[0];patch.awayScore=regulation[1];}
 if(terminal.pk&&!oldPso)patch.pso=terminal.pk.join(':');
 if(!side(f.winnerSide))patch.winnerSide=terminal.winner;
 // Expose only existing winner links. Never construct a fixture or overwrite a
 // confirmed opponent; these are proposals, not a production patch transaction.
 const winner=f[terminal.winner],advancement=[];
 for(const target of fixtures)for(const s of ['home','away']){
  if(target[s+'WinnerOf']!==f.id)continue;
  if(target.id===f.id||special(target)||present(target.homeScore)||present(target.awayScore)||present(target.pso)||side(target.winnerSide))return held('downstream_protected');
  if(norm(target[s])===norm(winner))continue;
  const expected=f.home+' / '+f.away+' winner';
  if(target[s]!==expected)return held('downstream_participant_conflict');
  const expectedKo=f.homeKo+' / '+f.awayKo+' 승자';
  if(present(target[s+'Ko'])&&target[s+'Ko']!==expectedKo)return held('downstream_translation_conflict');
  advancement.push({fixtureId:target.id,side:s,team:winner,teamKo:f[terminal.winner+'Ko']??winner});
 }
 if(advancement.length>1)return held('ambiguous_winner_links');
 return {...safe,decision:Object.keys(patch).length||advancement.length?'final_preview':'no_change',live:null,regulationScore:regulation,penaltyScore:terminal.pk??oldPso,winnerSide:terminal.winner,winnerOnly:!terminal.pk&&!oldPso,patch,advancement,evidence:{regulationSource:reg.sourceId,sessionSources:rows.map(r=>r.sourceId),sessionId:terminal.sessionId}};
}
