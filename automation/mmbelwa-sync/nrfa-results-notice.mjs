// Exact NRFA results-list grammar observed in user-supplied Dec 5 notice.
// Parse the raw notice independently; production callers must also validate each structured API row.
import {canRecoverDate,validRecoveryClock} from '../cup-sync/delayed-fixture-recovery.mjs';
import {buildTeamRegistry} from './team-registry.mjs';
import {competitionGate} from './competition-gate.mjs';
import {roundKey,indexFixtures} from './strict-match.mjs';
import {parseMmbelwaDate} from './plan-changes.mjs';
import {readSeoData} from '../../scripts/seo-pages.mjs';
const norm=v=>String(v??'').normalize('NFKC').replace(/(\d)\uFE0F?\u20E3/g,'$1').replace(/[’']/g,'').replace(/[–—➖]/g,'-').replace(/[\u200b-\u200d\u2060\ufeff]/g,'').replace(/[*_]/g,'').trim();
export const isNrfaResultsNotice=text=>typeof text==='string'&&/^#?NRFA MMBELWA CUP$/i.test(norm(text.split(/\r?\n/).find(l=>norm(l))??''));
export function previewNrfaResultsNotice(source,text,{allowDelayedDate=false}={}){
 const safe={mode:'dry_run',writeAllowed:false};
 const reject=reason=>({...safe,decision:'held',reason,rows:[],advancement:[]});
 if(typeof text!=='string'||text.length>24000)return reject('invalid_notice');
 const lines=text.split(/\r?\n/).map(norm).filter(Boolean);
 const combined=lines[1]?.match(/^(#?(?:MON|TUE|WED|THU|FRI|SAT|SUN)\s+\d{2}-\d{2}-2026)\s+(\(?Results\)?)$/i);
 if(combined)lines.splice(1,1,combined[1],combined[2]);
 if(!/^#?NRFA MMBELWA CUP$/i.test(lines[0]??''))return reject('not_exact_cup_header');
 const day=lines[1]?.match(/^#?(MON|TUE|WED|THU|FRI|SAT|SUN)\s+(\d{2})-(\d{2})-(2026)$/i);
 if(!day||!(/^\(?Results\)?$/i.test(lines[2]??'')))return reject('not_dated_results_notice');
 const date=day[4]+'-'+day[3]+'-'+day[2],ms=Date.parse(date+'T00:00:00Z');
 if(!Number.isFinite(ms)||new Date(ms).toISOString().slice(0,10)!==date||['SUN','MON','TUE','WED','THU','FRI','SAT'][new Date(ms).getUTCDay()]!==day[1].toUpperCase())return reject('invalid_notice_date');
 const cup=readSeoData(source).cupTournaments.find(c=>c.id==='mmbelwaCup'),registry=buildTeamRegistry();
 const fixtures=cup.rounds.flatMap(r=>r.matches),rows=[],seen=new Set();
 const entries=[];
 for(const line of lines.slice(3)){
  if(/^#?NRFA-TransformingTheGame$/i.test(line))break;
  if(/^\d+\.\s+/.test(line))entries.push(line);
  else if(entries.length&&entries.at(-1).includes('@')&&!/^#/.test(line))entries[entries.length-1]+=' '+line;
  else if(/^@/.test(line)&&entries.length)entries[entries.length-1]+=' '+line;
  else return reject('unrecognized_notice_line');
 }
 if(!entries.length||entries.length>29)return reject('invalid_result_count');
 for(const [i,entry] of entries.entries()){
  const raw=entry.match(/^(\d+)\.\s+(.+?)(?:\s*@\s*(.+))?$/);
  if(!raw||Number(raw[1])!==i+1)return reject('invalid_result_numbering');
  const body=raw[2].trim();
  const pk=body.match(/^(.+?)\s*\((\d{1,2})\)\s*(\d{1,2})\s*-\s*(\d{1,2})\s*\((\d{1,2})\)\s*(.+)$/);
  const plain=!pk&&body.match(/^(.+?)\s*(\d{1,2})\s*-\s*(\d{1,2})\s*(.+)$/);
  if(!pk&&!plain)return reject('unrecognized_score_format');
  const h=registry.resolve(pk?pk[1]:plain[1]),a=registry.resolve(pk?pk[6]:plain[4]);
  if(!h||!a||h.id===a.id)return reject('unknown_team');
  const pairHits=fixtures.filter(f=>!f.cancelled&&!f.canceled&&((registry.resolve(f.home)?.id===h.id&&registry.resolve(f.away)?.id===a.id)||(registry.resolve(f.home)?.id===a.id&&registry.resolve(f.away)?.id===h.id)));
  const exact=pairHits.filter(f=>f.date===date);
  const hits=exact.length?exact.filter(f=>!f.postponed&&!/^postponed$/i.test(f.status??'')&&!/^postponed$/i.test(f.resultType??'')):allowDelayedDate&&pairHits.length===1&&canRecoverDate(pairHits[0],date)?pairHits:[];
  if(hits.length!==1||seen.has(hits[0].id))return reject('ambiguous_or_duplicate_fixture');
  const f=hits[0],reverse=registry.resolve(f.home)?.id!==h.id,orient=p=>reverse?[p[1],p[0]]:p;
  const regulation=orient(pk?[Number(pk[2]),Number(pk[5])]:[Number(plain[2]),Number(plain[3])]);
  const penalties=pk?orient([Number(pk[3]),Number(pk[4])]):null;
  if(pk&&(regulation[0]!==regulation[1]||penalties[0]===penalties[1]))return reject('invalid_shootout');
  if(f.homeScore!=null&&f.homeScore!==regulation[0]||f.awayScore!=null&&f.awayScore!==regulation[1]||f.pso!=null&&f.pso!==penalties?.join(':'))return reject('stored_result_conflict');
  // Venue discrepancies do not invalidate a verified fixture result; preserve scheduled venue metadata.
  const deciding=penalties??regulation,winnerSide=deciding[0]===deciding[1]?null:deciding[0]>deciding[1]?'home':'away';
  if(f.winnerSide&&f.winnerSide!==winnerSide)return reject('stored_winner_conflict');
  rows.push({fixtureId:f.id,date,regulation,penalties,winnerSide,winner:winnerSide?f[winnerSide]:null});
  seen.add(f.id);
 }
 const advancement=[];
 for(const row of rows){
  if(!row.winnerSide)continue;
  const f=fixtures.find(f=>f.id===row.fixtureId);
  for(const t of fixtures)for(const side of ['home','away']){
   if(t[side+'WinnerOf']!==f.id)continue;
   const current=t[side],placeholder=f.home+' / '+f.away+' winner';
   if(current!==row.winner&&current!==placeholder)continue; // Keep verified score; leave conflicting target unchanged.
   if(current!==row.winner)advancement.push({fixtureId:t.id,side,team:row.winner});
  }
 }
 return {...safe,decision:'preview',rows,advancement,unreported:Array.from(fixtures.filter(f=>f.date===date&&!seen.has(f.id)),f=>f.id)};
}

// Validate every row against the structured API observation. For source format
// (regulation) PK-PK (regulation), the observed API currently puts PK in
// homeScore/awayScore and omits pso. Never accept a third score interpretation.
export function reconcileNrfaNotice(source,item,{now=Date.now()}={}){
 const preview=previewNrfaResultsNotice(source,item?.latestObservation?.text,{allowDelayedDate:true});
 const fail=reason=>({decision:'held',reason,rows:[]});
 if(preview.decision!=='preview')return fail(preview.reason);
 const matches=item?.structured?.matches;
 if(!Array.isArray(matches)||matches.length!==preview.rows.length)return fail('notice_structured_count_mismatch');
 const cup=readSeoData(source).cupTournaments.find(c=>c.id==='mmbelwaCup'),registry=buildTeamRegistry();
 const fixtures=cup.rounds.flatMap(r=>(r.matches??[]).map(f=>({f,round:r.labelEn})));
 const resolved=new Map(indexFixtures(cup,registry).map(f=>[f.id,f]));
 const used=new Set(),rows=[];
 for(const [index,m] of matches.entries()){
  if(!m||!['full_time','finished','ended'].includes(m.status)||competitionGate(item,m))return fail('notice_structured_status_or_competition');
  const h=registry.resolve(m.homeTeam)?.id,a=registry.resolve(m.awayTeam)?.id;
  const hits=preview.rows.filter(row=>{
   const {f}=fixtures.find(x=>x.f.id===row.fixtureId);
   const fh=registry.resolve(f.home)?.id,fa=registry.resolve(f.away)?.id;
   return h&&a&&h!==a&&((h===fh&&a===fa)||(h===fa&&a===fh));
  });
  if(hits.length!==1||used.has(hits[0].fixtureId))return fail('notice_structured_pair_mismatch');
  const row=hits[0],{f,round}=fixtures.find(x=>x.f.id===row.fixtureId);
  const registered=resolved.get(f.id);
  if(!['r1','r2'].includes(roundKey(round))||!registered||registered.provisional||f.drawPending||!registered.homeId||!registered.awayId||m.internalFixtureId&&m.internalFixtureId!==f.id||m.roundText&&roundKey(m.roundText)!==roundKey(round)||m.dateText&&parseMmbelwaDate(m.dateText,cup.year)!==row.date)return fail('notice_structured_identity_mismatch');
  const at=Date.parse(item.sourceTimestamp??'');
  if(!Number.isFinite(at)||!/(?:Z|[+-]\d{2}:\d{2})$/.test(item.sourceTimestamp)||new Date(at+7200000).toISOString().slice(0,10)<row.date)return fail('notice_publication_date_unverified');
  const changedDate=f.date!==row.date;
  if(changedDate&&(!canRecoverDate(f,row.date)||parseMmbelwaDate(m.dateText,cup.year)!==row.date||!validRecoveryClock(item,row.date,now)))return fail('notice_delayed_date_unverified');
  const reverse=h!==registry.resolve(f.home)?.id,orient=p=>reverse?[p[1],p[0]]:p;
  const scores=orient(row.regulation),pk=row.penalties?orient(row.penalties):null;
  const same=p=>!!p&&m.homeScore===p[0]&&m.awayScore===p[1];
  if(m.pso!=null&&m.pso!==''&&(!pk||!same(scores)||String(m.pso).replace(/\s/g,'').replace('-',':')!==pk.join(':')))return fail('notice_structured_penalties_conflict');
  if(!same(scores)&&!(pk&&same(pk)&&(m.pso==null||m.pso==='')))return fail('notice_structured_score_conflict');
  // Venue discrepancies do not invalidate a verified fixture result; preserve scheduled venue metadata.
  used.add(f.id);
  // Only result identity and result fields, no player or guessed scheduling data.
  rows.push({index,fixtureId:f.id,regulation:row.regulation,penalties:row.penalties,...(changedDate?{dateRecovery:{oldDate:f.date,newDate:row.date}}:{}),
   match:{homeTeam:m.homeTeam,awayTeam:m.awayTeam,competitionCode:m.competitionCode,competition:m.competition,status:'full_time',dateText:row.date,roundText:round,internalFixtureId:f.id,homeScore:scores[0],awayScore:scores[1],...(pk?{pso:pk.join(':')}:{})}});
 }
 return {decision:'verified',rows,preview};
}

// Production recovery: after strict whole-notice verification fails, verify each
// explicitly dated numbered row independently. Never infer a missing match, date,
// result or duplicate pair. Structural ambiguity still holds the whole notice.
export function reconcileNrfaNoticeRows(source,item,options={}){
 const strict=reconcileNrfaNotice(source,item,options);
 if(strict.decision==='verified')return strict;
 const text=item?.latestObservation?.text;
 if(!isNrfaResultsNotice(text)||text.length>24000||!Array.isArray(item?.structured?.matches))return strict;
 const lines=text.split(/\r?\n/).map(norm).filter(Boolean),sections=[];
 let section=null,results=false;
 for(const line of lines.slice(1)){
  if(/^#?NRFA-TransformingTheGame$/i.test(line))break;
  const heading=line.match(/^(#?(?:MON|TUE|WED|THU|FRI|SAT|SUN)\s+\d{2}-\d{2}-2026)(?:\s+(\(?Results\)?))?$/i);
  if(heading){
   if(section&&(!results||!section.entries.length))return strict;
   section={heading:heading[1],entries:[]};sections.push(section);results=!!heading[2];continue;
  }
  if(!section)return strict;
  if(/^\(?Results\)?$/i.test(line)&&!section.entries.length){results=true;continue;}
  if(!results)return strict;
  if(/^\d+\.\s+/.test(line)){section.entries.push(line);continue;}
  if(section.entries.length&&(/^@/.test(line)||section.entries.at(-1).includes('@')&&!/^#/.test(line))){
   section.entries[section.entries.length-1]+=' '+line;continue;
  }
  return strict;
 }
 if(!section||!results||!section.entries.length||sections.reduce((n,s)=>n+s.entries.length,0)>29)return strict;
 const registry=buildTeamRegistry();
 const key=(h,a)=>{const x=registry.resolve(h)?.id,y=registry.resolve(a)?.id;return x&&y&&x!==y?[x,y].sort().join('|'):null;};
 const rawRows=[];
 for(const sec of sections)for(const [i,entry] of sec.entries.entries()){
  const numbered=entry.match(/^(\d+)\.\s+(.+)$/);
  if(!numbered||+numbered[1]!==i+1)return strict;
  const body=numbered[2].split(/\s*@/)[0].trim();
  const pk=body.match(/^(.+?)\s*\((\d{1,2})\)\s*(\d{1,2})\s*-\s*(\d{1,2})\s*\((\d{1,2})\)\s*(.+)$/);
  const plain=!pk&&body.match(/^(.+?)\s*(\d{1,2})\s*-\s*(\d{1,2})\s*(.+)$/);
  const pair=pk?key(pk[1],pk[6]):plain?key(plain[1],plain[4]):null;
  // Unknown rows are not evidence for any registered match.
  if(pair)rawRows.push({pair,heading:sec.heading,line:'1. '+numbered[2]});
 }
 const rows=[],held=[];
 for(const row of rawRows){
  const candidates=item.structured.matches.map((m,index)=>({m,index})).filter(({m})=>key(m?.homeTeam,m?.awayTeam)===row.pair);
  if(rawRows.filter(x=>x.pair===row.pair).length!==1||candidates.length!==1){held.push({pair:row.pair,reason:'ambiguous_notice_pair'});continue;}
  const {m,index}=candidates[0];
  const one={...item,latestObservation:{...item.latestObservation,text:['#NRFA MMBELWA CUP',row.heading,'(Results)',row.line].join('\n')},structured:{...item.structured,matches:[m]}};
  const verified=reconcileNrfaNotice(source,one,options);
  if(verified.decision!=='verified'){held.push({index,reason:verified.reason});continue;}
  rows.push({...verified.rows[0],index});
 }
 return rows.length?{decision:'verified',reason:'partial_notice_verified',rows,held}:strict;
}
