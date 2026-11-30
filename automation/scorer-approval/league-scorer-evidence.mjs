// League-only scorer evidence. No networking, KV or notifications.
const finished=/^(full[_\s-]?time|ft|finished|final|ended|completed|match[_\s-]?ended)$/i;
const norm=v=>String(v??'').normalize('NFKC').toLowerCase().replace(/[’‘]/g,"'").replace(/[\s]+/g,' ').trim();
export const personKey=v=>norm(v).replace(/[^\p{L}\p{N}]/gu,'');
export const teamKey=v=>{
 const k=norm(v).replace(/['’]/g,'').replace(/[^\p{L}\p{N} ]/gu,' ').replace(/\b(?:fc|sc|afc|club|football)\b/g,' ').replace(/\s+/g,' ').trim();
 return ({'chibavi rs':'chibavi real stars','vision academy':'vision s academy','mafu':'mafu stars','m mbelwa warriors':'mmbelwa warriors'})[k]??k;
};
const int=v=>(typeof v==='number'||typeof v==='string'&&/^\d+$/.test(v.trim()))&&Number.isSafeInteger(Number(v))&&Number(v)>=0&&Number(v)<=99;
const time=v=>typeof v==='string'&&/(?:Z|[+-]\d{2}:\d{2})$/.test(v)?Date.parse(v):NaN;
const idOf=m=>String(m?.matchId??m?.match_id??m?.fixtureId??m?.id??'').trim().toLowerCase();
export function dateKey(v){
 const s=String(v??'').trim(),a=s.match(/\b(\d{4})-(\d{2})-(\d{2})\b/),b=s.match(/\b(\d{1,2})-(\d{1,2})-(\d{4})\b/);
 const d=a?a[1]+'-'+a[2]+'-'+a[3]:b?b[3]+'-'+b[2].padStart(2,'0')+'-'+b[1].padStart(2,'0'):'';
 return d&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d?d:'';
}
const pair=(a,b)=>[teamKey(a),teamKey(b)].sort().join('|');
const other=s=>s==='home'?'away':'home';
const affiliation=g=>g.ownGoal?other(g.side):g.side;
const localDay=t=>Number.isFinite(t)?new Date(t+2*3600000).toISOString().slice(0,10):'';
export function groupLeagueSnapshots(snapshots){
 const groups=new Map(),undated=[];
 for(const s of snapshots){
  const k=fixtureGroupKey(s.item,s.match);
  if(k){const group=groups.get(k)??[];group.push(s);groups.set(k,group)}
  else if(!dateKey(s.match?.dateText)&&!String(s.match?.dateText??'').trim())undated.push(s);
 }
 // Undated reports may be useful corroboration, but are not independent
 // authority for a fixture. Only a unique dated final within the same
 // Malawi day and a six-hour interval may anchor them. Never promote a
 // date-less source into a proposal or a final score.
 for(const s of undated){
  if(!finished.test(String(s.match?.status??''))||!int(s.match?.homeScore)||!int(s.match?.awayScore))continue;
  const t=time(s.item?.sourceTimestamp),p=pair(s.match.homeTeam,s.match.awayTeam);
  if(!Number.isFinite(t)||!p||!teamKey(s.match.homeTeam)||!teamKey(s.match.awayTeam))continue;
  const candidates=[...groups].filter(([key,g])=>key===p+'|'+localDay(t)&&g.some(a=>finished.test(String(a.match.status??''))&&Number.isFinite(time(a.item.sourceTimestamp))&&Math.abs(time(a.item.sourceTimestamp)-t)<=6*3600000&&(!idOf(s.match)||!idOf(a.match)||idOf(s.match)===idOf(a.match))));
  if(candidates.length!==1)continue;
  candidates[0][1].push({...s,undatedCorroboration:true});
 }
 return groups;
}
const score=(m,h,a)=>teamKey(m.homeTeam)===teamKey(h)&&teamKey(m.awayTeam)===teamKey(a)?[Number(m.homeScore),Number(m.awayScore)]:teamKey(m.homeTeam)===teamKey(a)&&teamKey(m.awayTeam)===teamKey(h)?[Number(m.awayScore),Number(m.homeScore)]:null;
const side=(v,h,a)=>{const k=teamKey(v);return k&&k===teamKey(h)&&k!==teamKey(a)?'home':k&&k===teamKey(a)&&k!==teamKey(h)?'away':null};
function explicitSide(values,h,a){
 const sides=values.filter(v=>v!=null&&String(v).trim()!=='').map(v=>side(v,h,a));
 return {side:sides[0]??null,invalid:sides.some(x=>!x||x!==sides[0])};
}
const total=goals=>goals.reduce((c,g)=>(c[g.side]+=g.count,c),{home:0,away:0});
const aggregates=goals=>{const map=new Map();for(const g of goals??[]){const k=g.side+'|'+personKey(g.name)+'|'+Boolean(g.ownGoal);const p=map.get(k)??{...g,count:0};p.count+=Number(g.count??1);map.set(k,p)}return [...map.entries()].sort(([a],[b])=>a.localeCompare(b))};
const goalSignature=goals=>JSON.stringify(aggregates(goals).map(([k,g])=>[k,g.count]));
export function scorerFingerprint(p){
 // Physical team identity rather than display orientation, no timestamps or translations.
 const teams={home:teamKey(p.home),away:teamKey(p.away)};
 return JSON.stringify({date:p.matchDate,score:[[teams.home,p.homeScore],[teams.away,p.awayScore]].sort(),goals:aggregates(p.goals??[]).map(([,g])=>[teams[g.side],personKey(g.name),Boolean(g.ownGoal),g.count]).sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b)))});
}
export function approvalAllowed(p){
 if(!p)return false;
 if(p.recordedResult&&(p.kind||p.competition==='faCup2627'||!p.finalResultAuthority||!p.finalResultSelfConsistent||p.sourceId!==p.finalResultSourceId))return false;
 if(p.kind||p.competition==='faCup2627')return true;
 if(p.scorerEvidenceVersion!==2||p.scorerVerified!==true||p.needsReview!==false||!Array.isArray(p.evidenceWarnings)||p.evidenceWarnings.length||!Array.isArray(p.goals)||!int(p.homeScore)||!int(p.awayScore)||!dateKey(p.matchDate)||!Number.isFinite(time(p.sourceTimestamp)))return false;
 if(p.goals.some(g=>!['home','away'].includes(g.side)||!personKey(g.name)||g.provisional===true||!Number.isInteger(g.count)||g.count<1||g.count>20))return false;
 const c=total(p.goals);return c.home===Number(p.homeScore)&&c.away===Number(p.awayScore)&&!crossTeam(p.goals);
}
function crossTeam(goals){
 const sides=new Map();for(const g of goals){const k=personKey(g.name),actual=affiliation(g);if(sides.has(k)&&sides.get(k)!==actual)return true;sides.set(k,actual)}return false;
}
export function fixtureGroupKey(item,m){
 const d=dateKey(m?.dateText),h=teamKey(m?.homeTeam),a=teamKey(m?.awayTeam);
 if(!d||!h||!a||h===a)return null;
 return pair(h,a)+'|'+d;
}
function parseName(v){
 let name=String(v??'').trim(),count=null;
 const x=name.match(/\s*(?:[×xX]\s*(\d+)|\((\d+)\s*(?:goals?|골)?\)|\b(brace|hat[ -]?trick))\s*$/i);
 if(x){count=x[3]?(/brace/i.test(x[3])?2:3):Number(x[1]??x[2]);name=name.slice(0,x.index).trim()}
 return {name,count};
}
function minute(v){
 const s=String(v??'').trim();if(!s)return '';
 const m=s.match(/^(\d{1,3})\s*(?:\+\s*(\d{1,2}))?\s*(?:['’′]|min(?:ute)?s?|분)?$/i);
 return m?String(Number(m[1]))+(m[2]?'+'+Number(m[2]):''):null;
}
const conflict=m=>m?.conflict===true||m?.hasConflict===true||m?.conflicts?.length>0||/^(conflict|conflicted|needs_review|review)$/i.test(String(m?.quality??m?.dataQuality??''));
const correction=t=>/\b(?:correct(?:ion|ed)|amend(?:ed|ment)|rectifi(?:ed|cation))\b|정정|수정/i.test(String(t??''));
const scoreRow=/^\s*(.+?)\s*(\d+)\s*[-:]\s*(\d+)\s*(.+?)\s*$/;
function scorerTokens(block){
 block=block.trim().replace(/^[([]/,'').replace(/\]$/,'');
 if(block.endsWith(')')&&(block.match(/\)/g)??[]).length>(block.match(/\(/g)??[]).length)block=block.slice(0,-1);
 return block.replace(/([×xX]\s*\d+|\(\d+\s*(?:goals?|골)?\))\s+(?!(?:OG|own[ -]?goal)\b)(?=[\p{L}])/giu,'$1, ')
  .split(/[,;]+/).map(x=>x.trim().replace(/^[-\s]+/,'')).filter(Boolean);
}
function rawScorer(token){
 const cleaned=token.replace(/^(?:scorers?|goalscorers?)\s*:\s*/i,'');
 const marker=/^(?:(.*?)\s+)?(?:OG|own[ -]?goal)$/i.exec(cleaned);
 const label=marker?marker[1]??'':cleaned;
 const timed=/^(.+?)\s+(\d{1,3}(?:\s*\+\s*\d{1,2})?\s*(?:['’′]|min(?:ute)?s?|분)?)$/i.exec(label);
 return {...parseName(timed?.[1]??label),minute:timed?minute(timed[2]):'',marker:!!marker};
}
function textCounts(text,home,away,homeScore,awayScore,known){
 const lines=normalizedScoreLines(text),blocks=[];
 for(let i=0;i<lines.length;i++){
  const r=lines[i].replace(/\s+@.*$/,'').trim().match(scoreRow);if(!r)continue;
  let lhs=r[1].trim();
  // Observed API typo: an isolated trailing 't' before a keycap score.
  if(!side(lhs,home,away)&&/\s+t$/i.test(lhs)&&side(lhs.replace(/\s+t$/i,''),home,away))lhs=lhs.replace(/\s+t$/i,'');
  const s=score({homeTeam:lhs,awayTeam:r[4],homeScore:r[2],awayScore:r[3]},home,away);
  if(s?.[0]!==homeScore||s?.[1]!==awayScore)continue;
  const following=[];let afterBlank=false;
  for(let j=i+1;j<lines.length;j++){
   const line=lines[j].trim();
   if(!line){afterBlank=true;continue}
   if(line.startsWith('#')||scoreRow.test(line))break;
   if(afterBlank){
    const names=scorerTokens(line).map(rawScorer);
    if(!names.length||names.some(p=>!known.has(personKey(p.name))))break;
   }
   following.push(line);
  }
  if(following.length)blocks.push(following.join(','));
 }
 if(!blocks.length)return {status:'absent'};
 if(blocks.length!==1)return {status:'ambiguous'};
 const goals=[],tagged=[],hints=[],taggedHints=[];
 let ambiguousOwnGoal=false,unmapped=false,unmappedMarker=false;
 for(const token of scorerTokens(blocks[0])){
  const p=rawScorer(token),k=personKey(p.name),matches=known.get(k);
  if(p.marker){
   ambiguousOwnGoal=true;
   if(!k)continue; // A standalone OG token carries no scorer attribution.
   if(p.count>0&&p.count<=20)taggedHints.push({name:p.name,count:p.count,ambiguousOwnGoal:true});
  }
  if(!matches||matches.size!==1||!k||p.count!==null&&(!Number.isInteger(p.count)||p.count<1||p.count>20)){
   if(p.marker)unmappedMarker=true;else unmapped=true;
   continue;
  }
  const g=[...matches.values()][0];
  if(p.marker){tagged.push({...g,count:p.count??1,minute:p.minute});continue}
  goals.push({...g,count:p.count??1,minute:p.minute});
  if(p.count!==null)hints.push({name:p.name,count:p.count,side:g.side,ambiguousOwnGoal:false});
 }
 const sums=total(goals),all=[...goals,...tagged],full=total(all);
 const markerEligible=ambiguousOwnGoal&&!unmapped&&!unmappedMarker&&!crossTeam(all);
 if(markerEligible&&full.home===homeScore&&full.away===awayScore){
  const confirmedHints=taggedHints.map(h=>({...h,side:tagged.find(g=>personKey(g.name)===personKey(h.name))?.side,ambiguousOwnGoal:false}));
  return {status:'complete',goals:aggregates(all).map(([,g])=>g),hints:[...hints,...confirmedHints],ignoredOwnGoalMarker:true};
 }
 return {status:ambiguousOwnGoal?'own_goal_ambiguous':unmapped?'unmapped':sums.home===homeScore&&sums.away===awayScore?'complete':'partial',
  goals:aggregates(goals).map(([,g])=>g),hints:[...hints,...taggedHints],markerGoals:markerEligible?all:null};
}
function analyzeSnapshot(s,h,a,hs,as,known){
 const warnings=new Set(),events=Array.isArray(s.match.events)?s.match.events:[],seen=new Map(),unscopedOwnGoals=new Set();
 let hasGoalEvidence=false,conflictingOwnGoal=false;
 if(conflict(s.match)||conflict(s.item.structured)||s.item.structured?.competition?.conflict===true)warnings.add('api_conflict');
 for(const e of events){
  if(!e||typeof e!=='object')continue;
  const type=norm(e.type),outcome=norm(e.outcome??e.result??e.status),players=Array.isArray(e.players)?e.players.filter(Boolean):[];
  const explicit=players.filter(p=>/^(?:goal[_ -]?scorer|scorer|own[_ -]?goal)$/i.test(String(p.role??''))||p.ownGoal===true||p.isOwnGoal===true);
  if(!/^(goal|penalt|own)/.test(type)&&!explicit.length)continue;
  if(/shoot.?out/.test(type+' '+outcome+' '+norm(e.period??e.phase)))continue;
  hasGoalEvidence=true;
  if(/(?:miss|sav|cancel|disallow|not scored|unsuccess|overturn)/.test(outcome)||/^(?:goal_cancelled|goal_disallowed|penalty_missed)/.test(type)){warnings.add('goal_outcome_conflict');continue}
  if(type.startsWith('penalt')&&!/^(goal|scored|converted|successful|success)$/.test(outcome)){warnings.add('penalty_unverified');continue}
  const actual=side(e.team,h,a),snapshotSide=e._side==='home'?side(s.match.homeTeam,h,a):e._side==='away'?side(s.match.awayTeam,h,a):null;
  if(actual&&snapshotSide&&actual!==snapshotSide){warnings.add('team_conflict');continue}
  const benefit=actual||snapshotSide;
  const scorers=explicit.length?explicit:players.filter(p=>!norm(p.role)||norm(p.role)==='player').length===1?players.filter(p=>!norm(p.role)||norm(p.role)==='player'):[];
  if(!scorers.length){warnings.add('missing_team_or_scorer');continue}
  const mk=minute(e.minuteText??e.minute);
  if(mk===null){warnings.add('invalid_minute');continue}
  for(const p of scorers){
   const parsed=parseName(p.name),k=personKey(parsed.name),own=Boolean(p.ownGoal||p.isOwnGoal||e.ownGoal||/own[_ -]?goal/.test(norm(p.role))||type.startsWith('own'));
   const player=explicitSide([p.team,p.teamName,p.club],h,a),playerSide=player.side;
   if(!k||player.invalid||(!own&&playerSide&&playerSide!==benefit)){warnings.add('player_team_conflict');continue}
   const n=p.count==null?parsed.count??1:Number(p.count);
   if(!Number.isInteger(n)||n<1||n>20||parsed.count!==null&&p.count!=null&&n!==parsed.count){warnings.add('invalid_count');continue}
   let credited=benefit;
   // Actual feed uses own_goal.team inconsistently (670 home, 667 away).
   // Do not infer the beneficiary from that field alone.
   if(own){
    const explicit=explicitSide([e.beneficiaryTeam,e.scoringTeam],h,a);
    if(explicit.invalid||(playerSide&&explicit.side&&playerSide!==other(explicit.side))){
     warnings.add('own_goal_side_unverified');conflictingOwnGoal=true;continue;
    }
    if(!explicit.side&&!playerSide){warnings.add('own_goal_side_unverified');unscopedOwnGoals.add(k);continue}
    credited=explicit.side??other(playerSide);
   }
   if(!credited){warnings.add('missing_team_or_scorer');continue}
   const key=credited+'|'+k+'|'+own;
   const g=seen.get(key)??{side:credited,name:parsed.name,ownGoal:own,times:new Set(),untimedRows:0,explicitTotals:new Set(),untimed:false,translations:new Set()};
   if(mk){g.times.add(mk)}else{g.untimed=true;g.untimedRows++;if(n>1)g.explicitTotals.add(n)}
   // Timed count is one event; cumulative n on timed rows is never added.
   if(typeof p.nameKo==='string'&&p.nameKo.trim()&&/[\p{Script=Hangul}]/u.test(p.nameKo))g.translations.add(p.nameKo.trim());
   seen.set(key,g);
  }
 }
 const goals=[],bounds=new Map();
 for(const [k,g] of seen){
  const timed=g.times.size,lower=Math.max(timed,g.untimed?1:0),declared=[...g.explicitTotals];
  if(declared.length>1||declared.some(n=>n<lower)){warnings.add('count_conflict');continue}
  const count=declared[0]??lower;
  if(!count)continue;
  const goal={side:g.side,name:g.name,count,ownGoal:g.ownGoal,minute:timed===1&&count===1?[...g.times][0]:''};
  if(g.translations.size===1)goal.nameKo=[...g.translations][0];
  goals.push(goal);bounds.set(k,{min:count,max:declared.length?count:Math.max(count,timed+g.untimedRows),declared:declared.length>0,times:g.times});
 }
 if(crossTeam(goals))warnings.add('same_name_both_teams');
 // Never treat a score-only report as an authoritative scorer list.
 const text=textCounts(s.item.latestObservation?.text,h,a,hs,as,known);
 let result=goals,source='structured_events',ignoredOwnGoalMarker=false;
 if(text.status==='complete'){
  const listed=new Map(aggregates(text.goals));
  let agrees=true;for(const [k,b] of bounds){
   const goal=listed.get(k),n=goal?.count;
   if(n==null||n<b.min||n>b.max&&(b.declared||!text.hints?.some(h=>!h.ambiguousOwnGoal&&h.side===goal?.side&&personKey(h.name)===personKey(goal?.name)&&h.count===n)))agrees=false;
   if(goal?.minute&&b.times.size&&!b.times.has(goal.minute))agrees=false;
  }
  // A full raw list may fill missing counts only for independently scoped players.
  if(agrees&&!crossTeam(text.goals)){
   result=text.goals.map(g=>{const current=goals.find(x=>x.side===g.side&&x.ownGoal===g.ownGoal&&personKey(x.name)===personKey(g.name));return {...g,minute:g.count===1?(g.minute||current?.minute||''):'',...(current?.nameKo?{nameKo:current.nameKo}:{})}});
   source='corroborated_result_text';ignoredOwnGoalMarker=!!text.ignoredOwnGoalMarker;
  }
  else warnings.add('raw_structured_conflict');
 }else{
  if(text.status==='ambiguous')warnings.add('raw_text_ambiguous');
  if(text.status==='unmapped')warnings.add('raw_text_unmapped');
  if(text.status==='own_goal_ambiguous'){
   const sums=total(goals);
   ignoredOwnGoalMarker=!!text.markerGoals&&sums.home===hs&&sums.away===as&&compatibleSubset(text.markerGoals,goals);
   if(!ignoredOwnGoalMarker)warnings.add('raw_own_goal_ambiguous');
  }
  const listed=new Map(aggregates(text.goals??[]));for(const [k,b] of bounds){const n=listed.get(k)?.count;if(n!=null&&(n<b.min||b.declared&&n!==b.min))warnings.add('raw_structured_conflict');}
  // Repeated identical untimed rows and mixed timed/untimed evidence do
  // not prove distinct goals. Require a corroborated total instead.
  for(const b of bounds.values())if(b.max>b.min)warnings.add('untimed_count_unverified');
 }
 if(ignoredOwnGoalMarker&&!conflictingOwnGoal&&[...unscopedOwnGoals].every(k=>result.some(g=>!g.ownGoal&&personKey(g.name)===k)))warnings.delete('own_goal_side_unverified');
 const c=total(result);
 if(c.home!==hs||c.away!==as)warnings.add('score_mismatch');
 return {goals:result,warnings:[...warnings].sort(),hasGoalEvidence:hasGoalEvidence||text.status!=='absent',source,complete:warnings.size===0,rawCountHints:ignoredOwnGoalMarker?[]:text.hints??[]};
}
function knownScorers(compatible,h,a){
 const known=new Map();
 for(const s of compatible)for(const e of s.match.events??[]){
  if(!/^(goal|penalt|own)/i.test(String(e.type??'')))continue;
  if(/shoot.?out|miss|sav|cancel|disallow|unsuccess/i.test([e.type,e.outcome,e.result,e.status,e.period,e.phase].join(' ')))continue;
  const b=side(e.team,h,a);
  for(const p of e.players??[]){
   if(!/^(?:goal[_ -]?scorer|scorer|own[_ -]?goal)$/i.test(String(p.role??''))&&!p.ownGoal&&!p.isOwnGoal)continue;
   const name=parseName(p.name).name,k=personKey(name);if(!k)continue;
   const own=Boolean(p.ownGoal||p.isOwnGoal||e.ownGoal||/own/i.test(String(p.role??''))||/^own/i.test(String(e.type??'')));
   const actual=explicitSide([p.team,p.teamName,p.club],h,a),benefit=explicitSide([e.beneficiaryTeam,e.scoringTeam],h,a);
   if(actual.invalid||(own&&(benefit.invalid||(!benefit.side&&!actual.side))))continue;
   const credited=own?(benefit.side??other(actual.side)):b;
   if(!credited||(actual.side&&actual.side!==(own?other(credited):credited)))continue;
   const values=known.get(k)??new Map();values.set(credited+'|'+own,{side:credited,name,ownGoal:own});known.set(k,values);
  }
 }
 return known;
}

const inPlayKind=/^(live|live_update|live_match|match_live|match_update|in_play|halftime|half_time)$/;
function postKinds(s){
 return [s.item.postType,s.item.structured?.postType,s.item.structured?.type,s.match.postType]
  .map(x=>norm(x).replace(/[ -]+/g,'_')).filter(Boolean);
}
const nonFinalPost=types=>types.some(x=>inPlayKind.test(x)||/^(schedule|fixture|fixtures|standings|table|lineup|preview)$/.test(x));
function normalizedScoreLines(text){
 return String(text??'').replace(/(\d)\uFE0F?\u20E3/g,'$1').replace(/[➖−–—]/g,'-').replace(/\\?\*/g,'').split(/\r?\n/);
}
function scopedScoreLine(s,h,a,hs,as){
 const lines=normalizedScoreLines(s.item?.latestObservation?.text),matches=[];
 for(let i=0;i<lines.length;i++){
  const r=lines[i].replace(/\s+@.*$/,'').trim().match(/^\s*(.+?)\s*(\d+)\s*[-:]\s*(\d+)\s*(.+?)\s*$/);if(!r)continue;
  let lhs=r[1].trim();
  if(!side(lhs,h,a)&&/\s+t$/i.test(lhs)&&side(lhs.replace(/\s+t$/i,''),h,a))lhs=lhs.replace(/\s+t$/i,'');
  const sc=score({homeTeam:lhs,awayTeam:r[4],homeScore:r[2],awayScore:r[3]},h,a);
  if(sc?.[0]===hs&&sc?.[1]===as)matches.push(i);
 }
 return matches.length===1?matches[0]:-1;
}
export function finalResultAuthority(s){
 if(!s?.item||!s?.match||s.undatedCorroboration||!dateKey(s.match.dateText)||!finished.test(String(s.match.status??''))||!int(s.match.homeScore)||!int(s.match.awayScore)||!Number.isFinite(time(s.item.sourceTimestamp))||conflict(s.match)||conflict(s.item.structured)||s.item.structured?.competition?.conflict===true)return null;
 const types=postKinds(s);
 if(nonFinalPost(types))return null;
 const h=s.match.homeTeam,a=s.match.awayTeam,hs=Number(s.match.homeScore),as=Number(s.match.awayScore),line=scopedScoreLine(s,h,a,hs,as);
 if(line<0)return null;
 const preceding=normalizedScoreLines(s.item.latestObservation?.text).slice(0,line);
 const summaryHeading=preceding.some(x=>/^\s*(?:\p{So}\s*)*(?:(?:official|final|full[- ]?time|matchday|match day|week\s*\d+|league|today'?s|saturday|sunday)\s+)*(?:results?|results?\s+(?:summary|roundup)|scores?)\s*[:!.-]?\s*$/iu.test(x.trim())||/^\s*(?:\p{So}\s*)*(?:full[- ]?time|final)\s+results?\b/i.test(x));
 const typed=types.some(x=>/^(?:match_|final_|full_time_|league_|matchday_)?results?(?:_summary|_roundup|_update)?$/.test(x));
 const multi=(s.item.structured?.matches??[]).filter(x=>finished.test(String(x.status??''))&&int(x.homeScore)&&int(x.awayScore)&&dateKey(x.dateText)&&scopedScoreLine(s,x.homeTeam,x.awayTeam,Number(x.homeScore),Number(x.awayScore))>=0).length>=2;
 const explicitCorrection=preceding.some(x=>/^\s*(?:official\s+)?(?:correction|corrected result|amended result|rectification)\b/i.test(x));
 return explicitCorrection?'scoped_correction':typed||summaryHeading||multi?'final_result_summary':null;
}
function sameFixtureEvidence(s,p){
 if(!s?.item||!s?.match||!Number.isFinite(time(s.item.sourceTimestamp)))return false;
 const t=time(s.item.sourceTimestamp),end=time(p.sourceTimestamp);
 return t<=end&&end-t<=48*3600000&&((s.undatedCorroboration&&pair(s.match.homeTeam,s.match.awayTeam)===pair(p.home,p.away)&&localDay(t)===p.matchDate)||fixtureGroupKey(s.item,s.match)===fixtureIdentity(p))&&!conflict(s.match)&&!conflict(s.item.structured)&&s.item.structured?.competition?.conflict!==true;
}
// A forfeit needs an explicit match-specific flag, result type, status, or
// annotation on this fixture's score line / immediate scorer-free line.
// Never treat a different match's walkover in a roundup as evidence.
export function explicitLeagueForfeit(s){
 const m=s?.match;if(!m||m.pso||conflict(m)||conflict(s.item?.structured))return false;
 if(m.forfeit===true||/^(forfeit|walkover|walk_over|awarded)$/.test(norm(m.resultType??m.status).replace(/[ -]+/g,'_')))return true;
 const lines=normalizedScoreLines(s.item?.latestObservation?.text);
 const pattern=/\b(?:forfeit(?:ed)?|walk[ _-]?over|awarded|failed to show up)\b|몰수[승패]?/i;
 for(let i=0;i<lines.length;i++){
  const clean=lines[i].replace(/\s*[(\[]\s*(?:forfeit(?:ed)?|walk[ _-]?over|awarded|몰수[승패]?)\s*[)\]]\s*$/i,'').replace(/\s+(?:forfeit(?:ed)?|walk[ _-]?over|awarded|몰수[승패]?)\s*$/i,'');
  const r=clean.trim().match(/^\s*(.+?)\s*(\d+)\s*[-:]\s*(\d+)\s*(.+?)\s*$/);if(!r)continue;
  const sc=score({homeTeam:r[1],awayTeam:r[4],homeScore:r[2],awayScore:r[3]},m.homeTeam,m.awayTeam);
  if(sc?.[0]!==Number(m.homeScore)||sc?.[1]!==Number(m.awayScore))continue;
  if(pattern.test(lines[i])||/^\s*[(\[]?\s*(?:forfeit(?:ed)?|walk[ _-]?over|awarded|몰수[승패]?)\s*[)\]]?\s*$/i.test(lines[i+1]??''))return true;
 }
 return false;
}

export function leagueHasEarlierGoalEvidence(snapshots,p){
 return snapshots.some(s=>{
  if(!sameFixtureEvidence(s,p))return false;
  const sc=score(s.match,p.home,p.away);
  if(!sc)return false;
  return analyzeSnapshot(s,p.home,p.away,sc[0],sc[1],knownScorers([s],p.home,p.away)).hasGoalEvidence;
 });
}
export function leagueFinalSnapshot(snapshots){
 const terminal=snapshots.filter(s=>!s?.undatedCorroboration&&s?.item&&s?.match&&finished.test(String(s.match.status??''))&&int(s.match.homeScore)&&int(s.match.awayScore))
  .sort((a,b)=>(time(b.item.sourceTimestamp)||0)-(time(a.item.sourceTimestamp)||0));
 return terminal.find(s=>!nonFinalPost(postKinds(s)))??terminal[0]??null;
}

function buildPrimaryLeagueProposal(snapshots){
 const latest=leagueFinalSnapshot(snapshots);if(!latest)return null;
 const rows=snapshots.filter(s=>!s?.undatedCorroboration&&s?.item&&s?.match&&finished.test(String(s.match.status??''))&&int(s.match.homeScore)&&int(s.match.awayScore));
 const m=latest.match,h=String(m.homeTeam??'').trim(),a=String(m.awayTeam??'').trim(),hs=Number(m.homeScore),as=Number(m.awayScore),d=dateKey(m.dateText),key=fixtureGroupKey(latest.item,m);
 if(!key)return null;
 const same=rows.filter(s=>fixtureGroupKey(s.item,s.match)===key);
 const ids=new Set(same.map(s=>idOf(s.match)).filter(Boolean));
 const warnings=new Set();if(ids.size>1)warnings.add('fixture_id_conflict');
 if(nonFinalPost(postKinds(latest)))warnings.add('final_result_missing');
 if(!Number.isFinite(time(latest.item.sourceTimestamp)))warnings.add('source_timestamp_missing');
 const compatible=same.filter(s=>{const p=score(s.match,h,a),age=time(latest.item.sourceTimestamp)-time(s.item.sourceTimestamp);return p?.[0]===hs&&p?.[1]===as&&age>=0&&age<=48*3600000}).sort((a,b)=>time(b.item.sourceTimestamp)-time(a.item.sourceTimestamp));
 // Collect exact explicit scorer-side evidence only from the same final-score
 // snapshot window. Earlier live / different-score rows never donate goals.
 const known=knownScorers(compatible,h,a);
 const analyzed=compatible.map(s=>({s,...analyzeSnapshot(s,h,a,hs,as,known)}));
 const meaningful=analyzed.filter(x=>x.hasGoalEvidence||hs+as===0||x.warnings.includes('api_conflict'));
 const authoritative=finalResultAuthority(latest);
 const own=authoritative?analyzeSnapshot(latest,h,a,hs,as,knownScorers([latest],h,a)):null;
 const finalSelfConsistent=!!(own?.complete&&own.source==='corroborated_result_text');
 const chosen=finalSelfConsistent?{s:latest,...own}:meaningful[0]??analyzed[0];
 if(!chosen){warnings.add('no_trusted_final_snapshot')}
 if(chosen)for(const w of chosen.warnings)warnings.add(w);
 if(chosen&&(conflict(latest.match)||conflict(latest.item.structured)||latest.item.structured?.competition?.conflict===true))warnings.add('api_conflict');
 if(same.some(s=>!nonFinalPost(postKinds(s))&&time(s.item.sourceTimestamp)===time(latest.item.sourceTimestamp)&&JSON.stringify(score(s.match,h,a))!==JSON.stringify([hs,as])))warnings.add('simultaneous_score_conflict');
 if(chosen&&!finalSelfConsistent&&!correction(chosen.s.item.latestObservation?.text)&&chosen.goals.some(g=>new Set([...(known.get(personKey(g.name))?.values()??[])].map(affiliation)).size>1))warnings.add('historical_team_conflict');
 if(chosen&&chosen.complete&&!finalSelfConsistent){
  const sig=goalSignature(chosen.goals);
  for(const old of meaningful.slice(1)){
   if(old.complete&&goalSignature(old.goals)!==sig){
    if(!correction(chosen.s.item.latestObservation?.text)||time(chosen.s.item.sourceTimestamp)<=time(old.s.item.sourceTimestamp))warnings.add('conflicting_final_scorer_lists');
   }
  }
 }
 let goals=chosen?.goals??[];
 const alternatives=snapshots.filter(s=>s.undatedCorroboration&&time(s.item.sourceTimestamp)<=time(latest.item.sourceTimestamp)).map(s=>{const sc=score(s.match,h,a);if(!sc)return null;return {sourceId:String(s.item.rawUpdateId??''),sourceTimestamp:s.item.sourceTimestamp,score:sc,...analyzeSnapshot(s,h,a,sc[0],sc[1],known)}}).filter(Boolean);
 // Same-score date-less observations can reveal contradictions, not authorize
 // an update. Keep both alternatives visible for administrator review.
 if(chosen&&!finalSelfConsistent&&alternatives.some(x=>{
  if(x.score[0]!==hs||x.score[1]!==as||!x.hasGoalEvidence||goalSignature(x.goals)===goalSignature(goals))return false;
  if(!chosen.complete||x.warnings.some(w=>['api_conflict','team_conflict','player_team_conflict','own_goal_side_unverified','raw_own_goal_ambiguous','same_name_both_teams','raw_structured_conflict','raw_text_ambiguous','raw_text_unmapped'].includes(w)))return true;
  const s=snapshots.find(s=>s.undatedCorroboration&&String(s.item.rawUpdateId??'')===x.sourceId&&s.item.sourceTimestamp===x.sourceTimestamp);
  if(!s)return true;
  const raw=textCounts(s.item.latestObservation?.text,h,a,hs,as,known);
  if(raw.status!=='absent'&&(!raw.goals?.length||!compatibleSubset(raw.goals,goals)))return true;
  return !(compatibleSubset(x.goals,goals)&&(x.goals.length||raw.goals?.length));
 }))warnings.add('undated_same_score_conflict');
 const hints=chosen?.rawCountHints??[];
 if(hints.some(x=>x.ambiguousOwnGoal)){
  const evidence={home:h,away:a,matchDate:d,sourceTimestamp:latest.item.sourceTimestamp};
  const steps=scoreTimeline(snapshots,evidence);
  const earlier=snapshots.filter(s=>sameFixtureEvidence(s,evidence)&&time(s.item.sourceTimestamp)<time(chosen.s.item.sourceTimestamp)
   &&!steps.some(step=>time(step.timestamp)>time(s.item.sourceTimestamp)&&step.delta?.some(n=>n<0)));
  goals=goals.map(g=>{
   if(g.ownGoal||!hints.some(x=>x.ambiguousOwnGoal&&personKey(x.name)===personKey(g.name)))return g;
   let count=g.count;
   for(const s of earlier){
    const sc=score(s.match,h,a);
    if(!int(s.match.homeScore)||!int(s.match.awayScore)||!sc||sc[0]>hs||sc[1]>as)continue;
    const check=analyzeSnapshot(s,h,a,sc[0],sc[1],knownScorers([s],h,a));
    if(!check.complete||check.source!=='corroborated_result_text')continue;
    const match=check.goals.find(x=>!x.ownGoal&&x.side===g.side&&personKey(x.name)===personKey(g.name));
    if(match)count=Math.max(count,match.count);
   }
   warnings.add('provisional_raw_count');
   return {...g,count,provisional:true};
  });
 }
 // The administrator identified this scorer for this fixture and score.
 // Keep the source conflict visible and require independent evidence to approve.
 if(key==='luviri|mmbelwa warriors|2026-11-29'&&((teamKey(h)==='mmbelwa warriors'&&hs===6&&as===1)||(teamKey(a)==='mmbelwa warriors'&&as===6&&hs===1))){
  const luviri=side('Luviri',h,a);
  const makwini=goals.filter(g=>personKey(g.name)==='makwiniphiri');
  if(makwini.length===1&&!makwini[0].ownGoal&&makwini[0].count===1&&makwini[0].side!==luviri){
   goals=goals.map(g=>g===makwini[0]?{...g,side:luviri,attribution:'administrator_confirmed'}:g);
   warnings.add('administrator_scorer_source_conflict');
  }
 }
 // Explicit count reconciliation remains mandatory even for 0-0.
 if(crossTeam(goals))warnings.add('same_name_both_teams');
 const c=total(goals);if(c.home!==hs||c.away!==as)warnings.add('score_mismatch');
 const source=chosen?.s.item??latest.item,sourceTs=Number.isFinite(time(source.sourceTimestamp))?source.sourceTimestamp:null;
 const p={sourceId:String(source.rawUpdateId??source.sourceMessageId??''),sourceTimestamp:sourceTs,matchKey:'league:'+key,matchDate:d,home:h,away:a,homeScore:hs,awayScore:as,goals,scorerSource:chosen?.source??'none',scorerEvidenceVersion:2,scorerVerified:warnings.size===0,needsReview:warnings.size>0,evidenceWarnings:[...warnings].sort(),hasGoalEvidence:meaningful.some(x=>x.hasGoalEvidence),rawCountHints:hints,undatedEvidence:alternatives.map(x=>({sourceId:x.sourceId,sourceTimestamp:x.sourceTimestamp,score:x.score,goals:x.goals,warnings:x.warnings})),sourceText:String(source.latestObservation?.text??'').slice(0,1800),legacyMatchKeys:[...new Set(same.flatMap(s=>{const x=s.match,y=s.item,id=idOf(x),legacy=v=>String(v??'').normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim().replace(/\s+/g,' ');const t=Date.parse(String(x.dateText||y.sourceTimestamp||''));const day=Number.isFinite(t)?new Date(t).toISOString().slice(0,10):String(x.dateText||y.sourceTimestamp||'').slice(0,10);return [id?'id:'+id:legacy(x.homeTeam)+'|'+legacy(x.awayTeam)+'|'+day]}))]};
 p.finalResultAuthority=authoritative;p.finalResultSourceId=authoritative?String(latest.item.rawUpdateId??latest.item.sourceMessageId??''):null;
 p.finalResultSelfConsistent=finalSelfConsistent;
 p.earlierEvidenceDisagrees=finalSelfConsistent&&[...meaningful.filter(x=>x.s!==latest),...alternatives].some(x=>x.hasGoalEvidence&&goalSignature(x.goals)!==goalSignature(goals)&&!compatibleSubset(x.goals,goals));
 const messages={administrator_scorer_source_conflict:'관리자 확인: Makwini Phiri는 루비리 득점자. API 팀 표기와 다름',final_result_missing:'최종 경기결과 알림 미확인',api_conflict:'API 충돌',team_conflict:'이벤트 팀 충돌',player_team_conflict:'선수 소속 충돌',same_name_both_teams:'동일 선수 양팀 표시',score_mismatch:'득점 합계 '+c.home+'-'+c.away+' / 최종 '+hs+'-'+as,untimed_count_unverified:'시간 없는 득점 수 미확인',raw_text_unmapped:'원문 득점자 소속 미확인',raw_structured_conflict:'원문과 구조화 데이터 불일치',conflicting_final_scorer_lists:'최종 기록 간 득점자 불일치',undated_same_score_conflict:'날짜 없는 이전 최종 기록과 충돌',raw_own_goal_ambiguous:'원문 OG 표기 해석 불명확',own_goal_side_unverified:'자책골 선수 소속 또는 득점 인정 팀 미확인',provisional_raw_count:'OG 표기와 별도로 확인된 일반 득점의 잠정 집계'};
 p.reviewWarnings=p.evidenceWarnings.map(w=>messages[w]??w);
 if(p.needsReview)p.reviewWarnings.unshift('승인 차단: 정정 근거 필요');
 if(p.evidenceWarnings.includes('raw_own_goal_ambiguous')||p.evidenceWarnings.includes('own_goal_side_unverified')){
  p.ownGoalTimeline=ownGoalTimeline(snapshots,p);
  if(p.ownGoalTimeline.length>1)p.reviewWarnings.push('점수 추이 '+p.ownGoalTimeline.map(x=>x.score.join(':')).join(' → ')+' / OG 선수·인정팀 별도 확인 필요');
 }
 return p;
}
export function revisionDecision(existing,next){
 if(!existing)return 'new';
 if(next.recordedResult&&existing.recordedResult&&existing.deliveryRequired!==true&&['pending','held','awaiting_confirmation'].includes(existing.state??'pending')&&sameRecordedResult(existing.recordedResult,next.recordedResult)&&scorerFingerprint(existing)===scorerFingerprint(next)&&approvalAllowed(next))return 'replace';
 if(['approved','dispatching','superseded','delivery_unknown','staging'].includes(existing.state))return 'terminal';
 const old=scorerFingerprint(existing),fresh=scorerFingerprint(next);
 const previous=Array.isArray(existing.rejectedFingerprints)?existing.rejectedFingerprints:[];
 if(previous.includes(fresh))return 'rejected_repeat';
 if(existing.scorerEvidenceVersion!==2&&existing.state!=='rejected'&&old===fresh&&existing.sourceId&&String(existing.sourceId)===String(next.sourceId)&&approvalAllowed(next))return 'replace';
 if(old===fresh&&Boolean(existing.scorerVerified)===Boolean(next.scorerVerified))return 'unchanged';
 const before=Math.max(...[existing.sourceTimestamp??existing.createdAt,existing.state==='rejected'?existing.lastActionAt:null].map(time).filter(Number.isFinite).concat([-Infinity])),after=time(next.sourceTimestamp);
 if(!Number.isFinite(before)||!Number.isFinite(after)||after<=before)return 'not_newer';
 if(existing.state==='rejected'&&(!approvalAllowed(next)||old===fresh))return 'rejected_no_verified_correction';
 if(previous.length>=12)return 'revision_limit';
 return 'replace';
}

export async function fetchLeagueSupplement(first,{fetcher=fetch,url='https://api.chizumulu.net/v1/structured?limit=40',maxPages=5}={}){
 const items=Array.isArray(first?.items)?first.items:[],pages=[items],seen=new Set(),ids=new Map();
 if(!Number.isInteger(maxPages)||maxPages<1||maxPages>5)throw Error('invalid_page_limit');
 const identity=x=>String(x?.rawUpdateId??x?.sourceMessageId??'');
 const stable=x=>Array.isArray(x)?'['+x.map(stable).join(',')+']':x&&typeof x==='object'?'{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+stable(x[k])).join(',')+'}':JSON.stringify(x);
 const check=rows=>{if(!Array.isArray(rows)||rows.length>40)return false;for(const x of rows){const id=identity(x);if(!id)return false;const sig=stable(x);if(ids.has(id)&&ids.get(id)!==sig)return false;ids.set(id,sig)}return true};
 if(!check(items))return {items:[],pages:1,stop:'invalid_source_identity'};
 let cursor=first.nextCursor,bytes=0;
 for(let page=1;page<maxPages&&cursor!=null&&cursor!=='';page++){
  if(typeof cursor!=='string'||cursor.length>2048||/[\u0000-\u001f\u007f]/.test(cursor)||seen.has(cursor))return {items:[],pages:pages.length,stop:'unsafe_cursor'};
  seen.add(cursor);
  const target=new URL(url);target.searchParams.set('cursor',cursor);
  try{
   const r=await fetcher(target.toString(),{headers:{accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(8000)});
   if(!r.ok||!r.body)return {items:[],pages:pages.length,stop:'http_error'};
   const chunks=[],reader=r.body.getReader();let size=0;
   try{for(;;){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;bytes+=value.byteLength;if(size>2*1024*1024||bytes>6*1024*1024){await reader.cancel();return {items:[],pages:pages.length,stop:'body_limit'}}chunks.push(value)}}finally{reader.releaseLock()}
   const raw=new Uint8Array(size);let off=0;for(const chunk of chunks){raw.set(chunk,off);off+=chunk.byteLength}
   const data=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw)),rows=data?.items,before=ids.size;
   if(!check(rows)||(!Object.hasOwn(data,'nextCursor'))||!rows.length&&data.nextCursor||rows.length&&ids.size===before)return {items:[],pages:pages.length,stop:'unsafe_page'};
   pages.push(rows);cursor=data.nextCursor;
  }catch{return {items:[],pages:pages.length,stop:'transport_error'}}
 }
 return {items:pages.slice(1).flat(),pages:pages.length,stop:cursor?'page_limit':'cursor_end'};
}

const scoreError=p=>{const c=total(p.goals??[]);return Math.abs(c.home-Number(p.homeScore))+Math.abs(c.away-Number(p.awayScore))};
export function sourceRows(items,competition='nrfa_league_one'){
 const rows=[];
 for(const item of items??[]){
  if(item?.structured?.competition?.conflict===true)continue;
  for(const match of item?.structured?.matches??[]){
   const mc=String(match?.competitionCode??'').trim().toLowerCase(),pc=String(item.structured.competition?.code??'').trim().toLowerCase();
   if(!match||(mc||pc)!==competition||mc&&pc&&mc!==pc)continue;
   rows.push({item,match});
  }
 }
 return rows;
}
export function fixtureIdentity(p){const d=dateKey(p?.matchDate),h=teamKey(p?.home),a=teamKey(p?.away);return d&&h&&a&&h!==a?pair(h,a)+'|'+d:null}
export function evidenceVersion(rows){
 const sorted=rows.map(s=>[String(s.item.rawUpdateId??s.item.sourceMessageId??''),s.item.sourceTimestamp??'',s.match.status??'',s.match.dateText??'',s.match.homeTeam??'',s.match.awayTeam??'',s.match.homeScore??null,s.match.awayScore??null,s.match.events??[],String(s.item.latestObservation?.text??'').slice(0,12000)]).sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b)));
 // Used only as a change detector, not a security hash.
 let h=2166136261;for(const ch of JSON.stringify(sorted)){h^=ch.charCodeAt(0);h=Math.imul(h,16777619)}
 return String(h>>>0)+':'+sorted.length;
}

const hardConflict=new Set(['fixture_id_conflict','api_conflict','simultaneous_score_conflict','source_timestamp_missing','final_result_missing','administrator_scorer_source_conflict']);
function recoverMissingSide(snapshots,primary){
 const {home,away,homeScore,awayScore}=primary;
 const totals=total(primary.goals);
 const missing=totals.home===0&&homeScore>0&&totals.away===awayScore?'home':
  totals.away===0&&awayScore>0&&totals.home===homeScore?'away':null;
 if(!missing||!primary.finalResultAuthority||!primary.goals.length||primary.goals.some(g=>g.ownGoal||g.provisional)
    ||primary.evidenceWarnings.some(w=>w!=='score_mismatch'&&w!=='undated_same_score_conflict'))return null;
 const current=snapshots.find(s=>!s.undatedCorroboration&&String(s.item.rawUpdateId??s.item.sourceMessageId??'')===primary.finalResultSourceId);
 if(!current)return null;
 const confirmed=textCounts(current.item.latestObservation?.text,home,away,homeScore,awayScore,knownScorers([current],home,away));
 if(confirmed.status!=='partial'||goalSignature(confirmed.goals)!==goalSignature(primary.goals))return null;
 const missingIndex=missing==='home'?0:1;
 const finalScore=[homeScore,awayScore];
 const timeline=scoreTimeline(snapshots,{...primary,sourceTimestamp:current.item.sourceTimestamp});
 const older=snapshots.filter(s=>{
  if(!sameFixtureEvidence(s,primary)||time(s.item.sourceTimestamp)>=time(current.item.sourceTimestamp))return false;
  const sc=score(s.match,home,away);
  if(!int(s.match.homeScore)||!int(s.match.awayScore)||sc?.[missingIndex]!==finalScore[missingIndex])return false;
  if(sc[0]===homeScore&&sc[1]===awayScore&&finished.test(String(s.match.status??'')))return true;
  // An earlier in-play report can corroborate the missing team after it had
  // reached its final tally, provided a later update never retracts that score.
  return sc[1-missingIndex]<=finalScore[1-missingIndex]
    &&[...postKinds(s),norm(s.match.status).replace(/[ -]+/g,'_')].some(x=>inPlayKind.test(x))
    &&!timeline.some(step=>time(step.timestamp)>time(s.item.sourceTimestamp)&&step.delta?.some(n=>n<0));
 });
 const candidates=new Map(),completeLists=new Map();
 for(const s of older){
  const known=knownScorers([s],home,away),sc=score(s.match,home,away);
  const raw=textCounts(s.item.latestObservation?.text,home,away,sc[0],sc[1],known);
  if(!['complete','partial'].includes(raw.status))continue;
  const added=raw.goals.filter(g=>g.side===missing);
  const parsed=analyzeSnapshot(s,home,away,sc[0],sc[1],known);
  const id=String(s.item.rawUpdateId??s.item.sourceMessageId??'');
  if(id&&parsed.complete&&parsed.source==='corroborated_result_text'&&sc[0]===homeScore&&sc[1]===awayScore){
   const sig=goalSignature(parsed.goals),entry=completeLists.get(sig)??{goals:parsed.goals,ids:new Set()};
   entry.ids.add(id);completeLists.set(sig,entry);
  }
  if(!added.length||!id||added.some(g=>g.ownGoal)||goalSignature(added)!==goalSignature(parsed.goals.filter(g=>g.side===missing)))continue;
  if(parsed.warnings.some(w=>!['score_mismatch','untimed_count_unverified'].includes(w)))continue;
  const sig=goalSignature(added),entry=candidates.get(sig)??{added,ids:new Set(),includesLive:false};
  entry.ids.add(id);
  if(sc[0]!==homeScore||sc[1]!==awayScore)entry.includesLive=true;
  candidates.set(sig,entry);
 }
 if(candidates.size!==1)return null;
 const [{added,ids,includesLive}]=candidates.values();
 if(ids.size<2||total(added)[missing]!==(missing==='home'?homeScore:awayScore)||crossTeam([...primary.goals,...added]))return null;
 const combined=[...primary.goals,...added];
 const [full]=completeLists.values();
 if(completeLists.size===1&&full.ids.size>=2&&goalSignature(full.goals)!==goalSignature(combined)){
  return {...primary,goals:full.goals.map(g=>({...g,provisional:true})),scorerSource:'earlier_complete_raw_list',
   scorerVerified:false,needsReview:true,recoverySourceIds:[...full.ids].sort(),
   evidenceWarnings:[...primary.evidenceWarnings.filter(w=>w!=='score_mismatch'),'earlier_scorer_list_conflict'],
   reviewWarnings:['승인 차단: 이전 중계 원문과 이벤트는 전체 득점자 명단을 뒷받침하지만, 최신 결과 알림의 명단과 일부 다릅니다.']};
 }
 return {...primary,goals:[...primary.goals,...added.map(g=>({...g,provisional:true}))],scorerSource:includesLive?'live_result_raw_subset':'same_score_raw_subset',
  scorerVerified:false,needsReview:true,recoverySourceIds:[...ids].sort(),
  evidenceWarnings:[...primary.evidenceWarnings.filter(w=>w!=='score_mismatch'),'earlier_scorer_provisional'],
  reviewWarnings:['승인 차단: 최신 원문에 빠진 팀의 득점자를 이전 중계 원문과 팀별 이벤트에서 확인했습니다. 해당 득점자는 잠정 후보입니다.']};
}

export function alternateAnalysis(snapshots,previous,history){
 const primary=buildPrimaryLeagueProposal(snapshots);
 if(!primary||fixtureIdentity(primary)!==fixtureIdentity(previous))return null;
 const canonical=history?.canonical??personKey;
 const normalizeFingerprint=s=>{try{const x=JSON.parse(s);if(!Array.isArray(x.goals))return s;const map=new Map();for(const g of x.goals){const k=JSON.stringify([g[0],canonical(g[1]),g[2]]);map.set(k,(map.get(k)??0)+g[3])}return JSON.stringify({...x,goals:[...map].map(([k,n])=>[...JSON.parse(k),n]).sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b)))})}catch{return s}};
 const rejected=new Set([...(previous.rejectedFingerprints??[]),scorerFingerprint(previous)].map(normalizeFingerprint));
 const wasRejected=p=>rejected.has(normalizeFingerprint(scorerFingerprint(p)));
 const candidates=[];
 const priorError=scoreError(previous);
 const relevant=snapshots.filter(s=>finished.test(String(s.match?.status??''))&&Number.isFinite(time(s.item.sourceTimestamp))&&time(primary.sourceTimestamp)-time(s.item.sourceTimestamp)<=48*3600000&&time(s.item.sourceTimestamp)<=time(primary.sourceTimestamp)&&((s.undatedCorroboration&&pair(s.match.homeTeam,s.match.awayTeam)===pair(primary.home,primary.away)&&localDay(time(s.item.sourceTimestamp))===primary.matchDate)||fixtureGroupKey(s.item,s.match)===fixtureIdentity(primary)));
 const sameFinal=relevant.filter(s=>{const sc=score(s.match,primary.home,primary.away);return sc?.[0]===primary.homeScore&&sc?.[1]===primary.awayScore});
 if(approvalAllowed(primary)&&!wasRejected(primary))candidates.push({...primary,reanalysisMethod:'full_crosscheck',evidenceRank:100});
 for(const s of sameFinal){
  const known=knownScorers([s],primary.home,primary.away),a=analyzeSnapshot(s,primary.home,primary.away,primary.homeScore,primary.awayScore,known);
  // A single historical structured list is not enough: require exact raw
  // scorer list corroboration with explicit team assignments and full totals.
  if(!a.complete||a.source!=='corroborated_result_text'||!a.goals.length)continue;
  const p={...primary,goals:a.goals,sourceId:String(s.item.rawUpdateId??s.item.sourceMessageId??''),sourceTimestamp:s.item.sourceTimestamp,sourceText:String(s.item.latestObservation?.text??'').slice(0,1800),scorerSource:a.source,reanalysisMethod:'independent_final_raw_crosscheck',evidenceRank:70};
  if(wasRejected(p))continue;
  // Do not promote conflicting source data to verified truth; even a
  // matching final score alone does not authorize changing a player/team.
  const samePrimary=goalSignature(a.goals)===goalSignature(primary.goals);
  if(samePrimary&&approvalAllowed(primary))continue;
  if(primary.evidenceWarnings.some(w=>hardConflict.has(w)))continue;
  if(priorError===0){
   if(s.undatedCorroboration||!dateKey(s.match.dateText)||fixtureGroupKey(s.item,s.match)!==fixtureIdentity(primary))continue;
   if(!primary.earlierEvidenceDisagrees&&!primary.evidenceWarnings.some(w=>['conflicting_final_scorer_lists','undated_same_score_conflict','raw_structured_conflict','historical_team_conflict'].includes(w)))continue;
   const sig=goalSignature(a.goals),ids=new Set();
   for(const r of sameFinal){
    if(r.undatedCorroboration||fixtureGroupKey(r.item,r.match)!==fixtureIdentity(primary))continue;
    const check=analyzeSnapshot(r,primary.home,primary.away,primary.homeScore,primary.awayScore,knownScorers([r],primary.home,primary.away));
    const id=String(r.item.rawUpdateId??r.item.sourceMessageId??'');
    if(id&&check.complete&&check.source==='corroborated_result_text'&&goalSignature(check.goals)===sig)ids.add(id);
   }
   if(ids.size<2)continue;
   p.reanalysisSourceIds=[...ids].sort();
  }
  p.scorerVerified=false;p.needsReview=true;
  p.evidenceWarnings=[...new Set([...primary.evidenceWarnings,'alternative_requires_corroboration'])];
  p.reviewWarnings=['재분석 후보: 이전 최종 원문·팀별 이벤트 일치, 최신 자료와 충돌 — 승인 불가'];
  p.goals=p.goals.map(g=>({...g,provisional:true}));
  candidates.push(p);
 }
 const recoveredSide=recoverMissingSide(snapshots,primary);
 if(recoveredSide&&scoreError(recoveredSide)<priorError&&!wasRejected(recoveredSide)){
  candidates.push({...recoveredSide,reanalysisMethod:({live_result_raw_subset:'independent_live_result_raw_subset',earlier_complete_raw_list:'independent_earlier_complete_raw_list'})[recoveredSide.scorerSource]??'independent_same_score_raw_subset',evidenceRank:80,
   reanalysisSourceIds:recoveredSide.recoverySourceIds});
 }
 // A partial but demonstrably improved primary can be shown as a candidate
 // only when the score discrepancy strictly decreases and evidence exists.
 if(!approvalAllowed(primary)&&primary.hasGoalEvidence&&!primary.evidenceWarnings.some(w=>hardConflict.has(w))&&scoreError(primary)<priorError&&!wasRejected(primary)){
  candidates.push({...primary,reanalysisMethod:'improved_partial_crosscheck',evidenceRank:40});
 }
 const recovered=recoverRaw(snapshots,primary,history);
 if(recovered&&!wasRejected(recovered)&&(approvalAllowed(recovered)||scoreError(recovered)<priorError))candidates.push({...recovered,reanalysisMethod:'historical_raw_affiliation',evidenceRank:approvalAllowed(recovered)?95:65});
 candidates.sort((a,b)=>b.evidenceRank-a.evidenceRank||scoreError(a)-scoreError(b));
 if(!candidates.length)return null;
 // Equally ranked but materially different candidates are not a reason to
 // select one by arbitrary ordering.
 const first=candidates[0];
 if(candidates.some(c=>c.evidenceRank===first.evidenceRank&&scorerFingerprint(c)!==scorerFingerprint(first)))return null;
 return {...first,reanalysisEvidenceVersion:evidenceVersion(snapshots)};
}

function sourceSection(source,name){
 const start=source.indexOf('const '+name+' = {'),end=start<0?-1:source.indexOf('\n};',start);
 return end<0?'':source.slice(start,end);
}
function sourceRounds(source,name){
 return [...sourceSection(source,name).matchAll(/\b(round\d+)\s*:\s*\[([\s\S]*?)\](?=\s*(?:,|$))/gm)].flatMap(m=>
  [...m[2].matchAll(/\{[^{}]*\}/g)].map(x=>({round:m[1],...Object.fromEntries([...x[0].matchAll(/(?:^|[,{\s])(\w+)\s*:\s*(?:"([^"\\]*)"|(\d+)\b|(true|false)\b)/g)]
   .map(m=>[m[1],m[2]??(m[3]!==undefined?Number(m[3]):m[4]==='true')]))})));
}
export function recordedLeagueResults(source){
 for(const section of ['roundsData','scheduledRounds'])if(!sourceSection(source,section))throw Error('missing recorded league section: '+section);
 const details=sourceRounds(source,'matchDetails'),records=[];
 for(const section of ['roundsData','scheduledRounds']){
  for(const f of sourceRounds(source,section)){
   const date=dateKey(f.kickoffDate);
   if(!date||!f.homeEn||!f.awayEn||!int(f.homeScore)||!int(f.awayScore)||f.postponed||f.cancelled||f.movedToWeek!=null||/^(postponed|cancelled)$/i.test(f.status??''))continue;
   let detail=f;
   if(section==='roundsData'){
    const matching=details.filter(x=>{
     const z=String(x.match??'').match(/^(.+?)\s+(\d+)\s*:\s*(.+?)\s+(\d+)$/);
     return x.round===f.round&&z&&String(f.homeKo??'').startsWith(z[1].trim())&&String(f.awayKo??'').startsWith(z[3].trim())&&Number(z[2])===f.homeScore&&Number(z[4])===f.awayScore;
    });
    detail=matching.length===1?matching[0]:null;
   }
   records.push({home:f.homeEn,away:f.awayEn,date,section,detailAvailable:!!detail,
    ...recordedResultFields(f,detail??f)});
  }
 }
 return records;
}
export function recordedResultFields(fixture,detail){
 return {fixtureId:fixture.fixtureId??null,homeScore:fixture.homeScore,awayScore:fixture.awayScore,forfeit:fixture.forfeit===true,
  scorersHome:typeof detail?.scorersHome==='string'?detail.scorersHome:null,
  scorersAway:typeof detail?.scorersAway==='string'?detail.scorersAway:null};
}
export function sameRecordedResult(left,right){
 return !!left&&!!right&&['fixtureId','homeScore','awayScore','forfeit','scorersHome','scorersAway'].every(k=>left[k]===right[k]);
}
function recordedGoals(text,side){
 if(typeof text!=='string')return null;
 if(/^(없음|none|-)$/i.test(text.trim()))return [];
 const goals=text.split(',').map(s=>{
  const count=s.match(/\((\d+)\s*골/),name=s.replace(/\([^)]*\)/g,'').trim();
  return {name,side,count:count?Number(count[1]):1,ownGoal:/자책골|\bOG\b/i.test(s)};
 });
 return goals.every(g=>personKey(g.name)&&int(g.count)&&g.count>0)?goals:null;
}
// Contextual output spelling only: do not change raw evidence or inflate goals.
// The operator has explicitly accepted this club-scoped spelling equivalence.
const operatorAliases=[{club:'chilumba barracks',alias:'tonymsukwa',name:'TONNY MSUKWA'}];
const nameParts=v=>norm(v).replace(/[^\p{L}\p{N} ]/gu,'').split(' ').filter(Boolean);
function oneEdit(a,b){
 if(a===b||Math.abs(a.length-b.length)>1)return false;
 if(a.length===b.length)return [...a].filter((ch,i)=>ch!==b[i]).length===1;
 const [short,long]=a.length<b.length?[a,b]:[b,a];
 return Array.from({length:long.length},(_,i)=>long.slice(0,i)+long.slice(i+1)).includes(short);
}
function closeSpelling(a,b){
 const x=nameParts(a),y=nameParts(b);
 if(x.length!==2||y.length!==2||x.some(v=>v.length<3)||y.some(v=>v.length<3))return false;
 return (x[1]===y[1]&&oneEdit(x[0],y[0]))||(x[0]===y[1]&&x[1]===y[0]);
}
export function contextualScorerNames(p,history={},fixture=p?.recordedResult){
 const goals=p?.goals??[],canonical=history?.canonical??personKey;
 const known=new Set((history?.directoryNames??[]).map(canonical));
 const existing=[...(recordedGoals(fixture?.scorersHome,'home')??[]),...(recordedGoals(fixture?.scorersAway,'away')??[])].filter(g=>!g.ownGoal);
 const club=g=>teamKey(p[affiliation(g)]);
 const recorded=existing.map(g=>({name:g.name,team:club(g),date:p.matchDate}));
 const rows=[...(history?.records??[]).filter(r=>r.date<p.matchDate),...recorded];
 return goals.map(g=>{
  // Keep own goals and explicit registered aliases on their existing strict path.
  if(g.ownGoal||canonical(g.name)!==personKey(g.name))return g;
  const k=personKey(g.name),team=club(g);
  if(!team)return g;
  const explicit=operatorAliases.find(x=>x.club===team&&x.alias===k);
  const competing=goals.some(other=>other!==g&&personKey(other.name)!==k&&
   (canonical(other.name)===canonical(explicit?.name??g.name)||closeSpelling(g.name,other.name)));
  if(competing)return g;
  if(explicit){
   if(known.has(k)||rows.some(r=>personKey(r.name)===k&&r.team!==team))return g;
   return {...g,name:explicit.name};
  }
  // A known exact player or an already observed exact spelling is not a typo.
  if(known.has(k)||rows.some(r=>canonical(r.name)===k))return g;
  const candidates=new Map();
  for(const r of rows){
   if(r.team!==team||!closeSpelling(g.name,r.name))continue;
   const id=canonical(r.name);
   if(rows.some(o=>canonical(o.name)===id&&o.team!==team))continue;
   candidates.set(id,r.name);
  }
  // No arbitrary selection between similarly named players.
  if(candidates.size!==1)return g;
  return {...g,name:[...candidates.values()][0]};
 });
}

function comparableGoals(goals,canonical){
 const merged=new Map();
 for(const g of goals){
  const k=JSON.stringify([g.side,canonical(g.name),g.ownGoal===true]);
  merged.set(k,(merged.get(k)??0)+g.count);
 }
 return JSON.stringify([...merged].sort());
}
export function recordedLeagueCorrection(p,fixture,history,now=Date.now()){
 if(!p?.finalResultAuthority||!fixture?.fixtureId||p.kind
    ||dateKey(p.matchDate)!==fixture.date||pair(p.home,p.away)!==pair(fixture.home,fixture.away))return null;
 const sourceTime=time(p.sourceTimestamp);
 if(!Number.isFinite(sourceTime)||sourceTime>now||now-sourceTime>48*3600000)return null;
 const reversed=teamKey(p.home)!==teamKey(fixture.home);
 const result=reversed?{...p,home:fixture.home,away:fixture.away,homeScore:p.awayScore,awayScore:p.homeScore,
  goals:p.goals.map(g=>({...g,side:other(g.side)}))}:{...p,home:fixture.home,away:fixture.away};
 const canonical=history?.canonical??personKey;
 const home=recordedGoals(fixture.scorersHome,'home'),away=recordedGoals(fixture.scorersAway,'away');
 const outputGoals=contextualScorerNames(result,history,fixture);
 const newHome=outputGoals.filter(g=>g.side==='home'),newAway=outputGoals.filter(g=>g.side==='away');
 const scoreChanged=fixture.homeScore!==result.homeScore||fixture.awayScore!==result.awayScore;
 const forfeitChanged=fixture.forfeit&&(result.homeScore+result.awayScore>0)&&result.finalResultSelfConsistent&&approvalAllowed(result);
 const scorersChanged=approvalAllowed(result)&&result.finalResultSelfConsistent&&
  ((home?comparableGoals(home,canonical)!==comparableGoals(newHome,canonical):newHome.length>0)
   ||(away?comparableGoals(away,canonical)!==comparableGoals(newAway,canonical):newAway.length>0));
 if(!scoreChanged&&!forfeitChanged&&!scorersChanged)return null;
 if(fixture.forfeit&&!forfeitChanged)return null;
 const review=fixture.detailAvailable?result:{...result,scorerVerified:false,needsReview:true,
  evidenceWarnings:[...result.evidenceWarnings,'recorded_details_unavailable'],reviewWarnings:[...result.reviewWarnings,'저장된 경기 상세의 일치 여부를 확인할 수 없어 수동 확인이 필요합니다.']};
 return {...review,matchKey:'correction:'+fixtureIdentity(result),recordedResult:recordedResultFields(fixture,fixture)};
}
export function historicalScorerIndex(source,fixtures){
 const aliases=new Map([...sourceSection(source,'nameAliases').matchAll(/^\s*"([^"\\]+)"\s*:\s*"([^"\\]+)"/gm)].map(m=>[personKey(m[1]),personKey(m[2])]));
 const canonical=n=>{let k=personKey(n);const visited=new Set();while(aliases.has(k)&&!visited.has(k)){visited.add(k);k=aliases.get(k)}return visited.has(k)?personKey(n):k};
 const records=[];
 for(const f of fixtures??(sourceSection(source,'roundsData')&&sourceSection(source,'scheduledRounds')?recordedLeagueResults(source):[])){
  if(f.forfeit)continue;
  for(const [team,label,side,score] of [[f.home,f.scorersHome,'home',f.homeScore],[f.away,f.scorersAway,'away',f.awayScore]]){
   const goals=recordedGoals(label,side);
   if(!goals||goals.reduce((n,g)=>n+g.count,0)!==score)continue;
   for(const g of goals)if(!g.ownGoal)records.push({key:canonical(g.name),name:g.name,team:teamKey(team),date:f.date});
  }
 }
 const directoryNames=[...sourceSection(source,'playerDirectory').matchAll(/^\s*"([^"\\]+)"\s*:\s*\{/gm)].map(m=>m[1]);
 return {records,canonical,directoryNames};
}
function rawScorerBlock(text,p){
 const lines=String(text??'').replace(/(\d)\uFE0F?\u20E3/g,'$1').replace(/[➖−–—]/g,'-').replace(/\\?\*/g,'').split(/\r?\n/);
 const row=/^\s*(.+?)\s*(\d+)\s*[-:]\s*(\d+)\s*(.+?)\s*$/;
 const blocks=[];
 for(let i=0;i<lines.length;i++){
  const r=lines[i].replace(/\s+@.*$/,'').trim().match(row);if(!r)continue;
  let lhs=r[1].trim();if(!side(lhs,p.home,p.away)&&/\s+t$/i.test(lhs)&&side(lhs.replace(/\s+t$/i,''),p.home,p.away))lhs=lhs.replace(/\s+t$/i,'');
  const sc=score({homeTeam:lhs,awayTeam:r[4],homeScore:r[2],awayScore:r[3]},p.home,p.away);
  if(sc?.[0]!==p.homeScore||sc?.[1]!==p.awayScore)continue;
  const following=[];for(let j=i+1;j<lines.length;j++){const l=lines[j].trim();if(!l||l.startsWith('#')||row.test(l))break;following.push(l)}
  if(following.length)blocks.push(following.join(','));
 }
 if(blocks.length!==1)return null;
 return blocks[0].trim().replace(/^\(/,'').replace(/\)$/, '');
}
const compatibleSubset=(a,b)=>{const counts=new Map(aggregates(b).map(([k,g])=>[k,g.count]));return a.every(g=>(counts.get(g.side+'|'+personKey(g.name)+'|'+Boolean(g.ownGoal))??0)>=g.count)};
function recoverRaw(snapshots,primary,history){
 if(!history||primary.homeScore+primary.awayScore===0)return null;
 if(primary.evidenceWarnings.some(x=>hardConflict.has(x)||['raw_own_goal_ambiguous','own_goal_side_unverified','goal_outcome_conflict'].includes(x)))return null;
 const canonical=history.canonical??personKey, h=primary.home,a=primary.away,d=primary.matchDate;
 const rows=snapshots.filter(s=>sameFixtureEvidence(s,primary));
 const exact=new Map(),prior=new Map(),spellings=new Map();
 const knownSpelling=n=>spellings.has(personKey(n))||[...spellings.keys()].some(k=>canonical(k)===canonical(n));
 const add=(map,name,club)=>{const k=canonical(name),v=map.get(k)??new Set();if(k&&club){v.add(club);map.set(k,v);spellings.set(personKey(name),name)}};
 for(const r of history.records??[]){if(r.date>=d)continue;const v=prior.get(r.key)??new Set();v.add(r.team);prior.set(r.key,v);spellings.set(personKey(r.name),r.name)}
 // Same-fixture earlier scores can establish affiliation, but not final count.
 // Multi-scorer single event is a known malformed grouping: don't use its team.
 for(const s of rows)for(const e of s.match.events??[]){
  if(norm(e?.type)!=='goal'||/miss|cancel|disallow|own|overturn/.test(norm(e.outcome??e.result??e.status)))continue;
  const players=(e.players??[]).filter(p=>/^(scorer|goal[_ -]?scorer)$/i.test(String(p?.role??'')));
  if(players.length!==1||players[0].ownGoal||players[0].isOwnGoal||e.ownGoal)continue;
  const p=players[0],b=side(e.team,h,a),actual=explicitSide([p.team,p.teamName,p.club],h,a);
  const snapshotSide=e._side==='home'?side(s.match.homeTeam,h,a):e._side==='away'?side(s.match.awayTeam,h,a):null;
  if(!b||actual.invalid||(actual.side&&actual.side!==b)||(snapshotSide&&snapshotSide!==b))continue;
  add(exact,parseName(p.name).name,teamKey(b==='home'?h:a));
 }
 const candidates=[];
 for(const s of rows){
  const sc=score(s.match,h,a);if(!finished.test(String(s.match.status??''))||sc?.[0]!==primary.homeScore||sc?.[1]!==primary.awayScore||conflict(s.match)||conflict(s.item.structured))continue;
  if(primary.finalResultAuthority&&primary.finalResultSourceId!==String(s.item.rawUpdateId??s.item.sourceMessageId??''))continue;
  const raw=rawScorerBlock(s.item.latestObservation?.text,primary);if(!raw||/\bOG\b|own[ -]?goal|자책골/i.test(raw))continue;
  // Missing separators after xN, or between two independently known names.
  const chunks=raw.replace(/([×xX]\s*\d+|\(\d+\s*(?:goals?|골)?\))\s+(?=[\p{L}])/gu,'$1, ').split(/[,;]+/).map(x=>x.trim()).filter(Boolean);
  const tokens=[];
  for(const chunk of chunks){
   const parsed=parseName(chunk);
   const words=parsed.name.split(/\s+/);
   if(words.length>3&&!knownSpelling(parsed.name)){
    const splits=[];for(let i=2;i<=words.length-2;i++){const l=words.slice(0,i).join(' '),r=words.slice(i).join(' ');if(knownSpelling(l)&&knownSpelling(r))splits.push([l,r])}
    if(splits.length!==1||parsed.count!==null){tokens.length=0;break}tokens.push(...splits[0].map(name=>({name,count:1})));
   }else tokens.push({name:parsed.name,count:parsed.count??1});
  }
  if(!tokens.length||new Set(tokens.map(x=>canonical(x.name))).size!==tokens.length)continue;
  const goals=[],unknown=[];let unsupported=false,teamConflict=false;
  for(const x of tokens){
   if(!/^[\p{L}][\p{L}'’.-]*(?:\s+[\p{L}][\p{L}'’.-]*){1,4}$/u.test(x.name)||!Number.isInteger(x.count)||x.count<1||x.count>20){unsupported=true;break}
   const k=canonical(x.name),direct=exact.get(k)??new Set(),past=prior.get(k)??new Set();
   // Never resolve a genuine conflicting player identity by score arithmetic.
   if(direct.size>1||past.size>1&&direct.size===0){teamConflict=true;break}
   const club=direct.size===1?[...direct][0]:past.size===1?[...past][0]:null;
   if(direct.size&&past.size===1&&!past.has(club)){teamConflict=true;break}
   const b=side(club,h,a);
   if(club&&!b){teamConflict=true;break}
   if(!b){unknown.push(x);continue}
   goals.push({side:b,name:x.name,count:x.count,ownGoal:false,minute:''});
  }
  if(unsupported||teamConflict||crossTeam(goals))continue;
  const merged=aggregates(goals).map(([,g])=>g),sums=total(merged);
  if(sums.home>primary.homeScore||sums.away>primary.awayScore)continue;
  const complete=unknown.length===0&&sums.home===primary.homeScore&&sums.away===primary.awayScore;
  // A complete raw list must not erase a valid structured scorer. For a
  // malformed multi-scorer event, a distinct historical affiliation may
  // correct the event grouping, but the result is still provisional.
  const exactGoals=primary.goals.filter(g=>!g.ownGoal&&exact.get(canonical(g.name))?.has(teamKey(g.side==='home'?h:a)));
  if(!compatibleSubset(exactGoals,merged)||!merged.length&&primary.goals.length)continue;
  candidates.push({goals:merged,s,complete,unknown,signature:JSON.stringify([merged.map(g=>[g.side,canonical(g.name),g.count]).sort(),unknown.map(g=>[canonical(g.name),g.count]).sort()])});
 }
 if(!candidates.length||new Set(candidates.map(x=>x.signature)).size!==1)return null;
 const best=candidates.sort((x,y)=>time(y.s.item.sourceTimestamp)-time(x.s.item.sourceTimestamp))[0];
 if(scoreError(primary)===0)return null; // never replace an already complete list
 // Only a classified final summary/correction, with every named scorer
 // independently scoped by current fixture or earlier exact club records,
 // can remove the raw-unmapped/count-only hold. Never promote score-only,
 // inferred sides, conflicted raw/structured names, or ambiguous own goals.
 const resolvable=new Set(['score_mismatch','raw_text_unmapped','untimed_count_unverified']);
 const supported=!!primary.finalResultAuthority&&best.complete&&primary.evidenceWarnings.every(x=>resolvable.has(x))&&best.goals.every(g=>{
  const k=canonical(g.name),club=teamKey(g.side==='home'?h:a),direct=exact.get(k)??new Set(),past=prior.get(k)??new Set();
  return direct.size===1&&direct.has(club)&&(!past.size||past.size===1&&past.has(club))||direct.size===0&&past.size===1&&past.has(club);
 });
 if(supported)return {...primary,goals:best.goals,scorerSource:'final_raw_affiliation_crosscheck',scorerVerified:true,needsReview:false,hasGoalEvidence:true,evidenceWarnings:[],reviewWarnings:[],recoverySourceIds:[...new Set(candidates.map(x=>String(x.s.item.rawUpdateId??'')))]};
 const warning=best.unknown.length?'원문에 있으나 소속 미확인: '+best.unknown.slice(0,8).map(g=>g.name+(g.count>1?' ×'+g.count:'')).join(', ')+(best.unknown.length>8?' 외 '+(best.unknown.length-8)+'명':''):null;
 return {...primary,goals:best.goals.map(g=>({...g,provisional:true})),unresolvedScorers:best.unknown,scorerSource:'historical_raw_affiliation',
  scorerVerified:false,needsReview:true,hasGoalEvidence:true,recoverySourceIds:[...new Set(candidates.map(x=>String(x.s.item.rawUpdateId??'')))],
  evidenceWarnings:[...new Set([...primary.evidenceWarnings.filter(w=>w!=='score_mismatch'||!best.complete),'historical_affiliation_candidate',...(best.unknown.length?['scorer_team_unresolved']:[])])],
  reviewWarnings:['승인 차단: 원문 득점자를 현재 경기 이벤트 및 저장소 소속 참고 기록과 대조했습니다.',...(warning?[warning]:[])]};
}

export function buildLeagueProposal(snapshots,history){
 const p=buildPrimaryLeagueProposal(snapshots);
 if(!p)return null;
 return recoverMissingSide(snapshots,p)??recoverRaw(snapshots,p,history)??p;
}

function scoreTimeline(snapshots,p){
 const steps=[];
 const rows=snapshots.filter(s=>sameFixtureEvidence(s,p)&&int(s.match.homeScore)&&int(s.match.awayScore)).sort((a,b)=>time(a.item.sourceTimestamp)-time(b.item.sourceTimestamp));
 for(const s of rows){
  const sc=score(s.match,p.home,p.away);if(!sc)continue;
  const old=steps.at(-1);if(old&&old.score[0]===sc[0]&&old.score[1]===sc[1])continue;
  steps.push({score:sc,sourceId:String(s.item.rawUpdateId??s.item.sourceMessageId??''),timestamp:s.item.sourceTimestamp,delta:old?[sc[0]-old.score[0],sc[1]-old.score[1]]:null});
 }
 return steps;
}

export function ownGoalTimeline(snapshots,p){
 return scoreTimeline(snapshots,p).slice(-12);
}
