import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {previewNrfaResultsNotice,reconcileNrfaNotice,reconcileNrfaNoticeRows} from './nrfa-results-notice.mjs';
import {preparePublication} from './publish-results.mjs';
import {readSeoData} from '../../scripts/seo-pages.mjs';
import {unplayedMmbelwaSource} from './synthetic-unplayed.mjs';
// Historical Dec 5 baseline: the real match was later rescheduled to Dec 6.
// Freeze only this fixture's date in these replay tests, not in production.
const dec5Baseline=src=>{
 let count=0;
 const out=src.replace(/^([ \t]*)(\{"id":"mmbelwa-r1-16"[^\r\n]*\})(,?)(\r?)$/gm,(_,indent,json,comma,eol)=>{
  count++;const f=JSON.parse(json);f.date='2026-12-05';delete f.matchdayNoticeAt;delete f.matchdayNoticeSource;
  return indent+JSON.stringify(f)+comma+eol;
 });
 assert.equal(count,1);return out;
};
const source=dec5Baseline(readFileSync('data.js','utf8'));
// User-supplied NRFA channel notice, Dec 5 2026; not an API capture.
export const notice="#NRFA M'MBELWA CUP\n#SAT 05-12-2026\n(Results)\n1. Bwabwa United 2️⃣ - 1️⃣ Madede FC @Kapando\nPrimary School Ground\n2. Chipolopolo Boys FC(0) 4️⃣ - 2️⃣(0)NAD\n@Thumbi Ground\n3. Kapotolora FC 3️⃣-1️⃣ Chilumba Barracks\n@Rumphi Stadium\n4. Tough Rangers (1)5️⃣ - 4️⃣(1)Chihame All Stars\n@Chibavi Ground\n5. Chipelembe FC (2)4️⃣ - 5️⃣(2)Lube Masters\n@Masamba Asiyana Ground\n6. Ekwendeni FC 0️⃣-3️⃣ Vision S Academy\n@Lupaso Ground\n7. Kazomba HK0️⃣-2️⃣ Mzimba United\n#NRFA-TransformingTheGame";
test('Dec 5 official notice: seven results, three shootouts, exact winner mapping and absent eighth game',()=>{
 const out=previewNrfaResultsNotice(source,notice);
 assert.equal(out.decision,'preview',JSON.stringify(out));
 assert.deepEqual(out.rows.map(r=>[r.fixtureId,r.regulation,r.penalties,r.winnerSide]),[
  ['mmbelwa-r1-5',[2,1],null,'home'],['mmbelwa-r1-1',[0,0],[4,2],'home'],
  ['mmbelwa-r1-3',[3,1],null,'home'],['mmbelwa-r1-11',[1,1],[5,4],'home'],
  ['mmbelwa-r1-12',[2,2],[4,5],'away'],['mmbelwa-r1-13',[0,3],null,'away'],
  ['mmbelwa-r1-15',[0,2],null,'away']
 ]);
 assert.deepEqual(out.unreported,['mmbelwa-r1-16']);
 assert.deepEqual(out.rows.find(r=>r.fixtureId==='mmbelwa-r1-13'),{fixtureId:'mmbelwa-r1-13',date:'2026-12-05',regulation:[0,3],penalties:null,winnerSide:'away',winner:'Vision S Academy'});
 assert.ok(out.rows.every(r=>!Object.hasOwn(r,'forfeit')&&!Object.hasOwn(r,'review')));
 assert.ok(out.advancement.some(a=>a.fixtureId==='mmbelwa-r2-1'&&a.team==='Chipolopolo Boys FC')||source.includes('"home":"Chipolopolo Boys FC","homeKo"'));
 assert.equal(out.writeAllowed,false);
});
test('reject mismatched date, non-tied regulation, tied PK, other tournament and duplicate match',()=>{
 for(const text of [notice.replace('05-12-2026','06-12-2026'),notice.replace('FC(0) 4','FC(1) 4'),notice.replace('4️⃣ - 2️⃣(0)NAD','4️⃣ - 4️⃣(0)NAD'),notice.replace("NRFA M'MBELWA CUP",'Presidential FA Cup'),notice.replace('7. Kazomba HK0️⃣-2️⃣ Mzimba United','7. Kapotolora FC 3-1 Chilumba Barracks')]){
  assert.equal(previewNrfaResultsNotice(source,text).decision,'held');
 }
});


// Structured fields reflect actual observed API 707; text is transcribed
// from the supplied screenshot, not a claim to archive exact API bytes.
const api707=()=>({rawUpdateId:'707',sourceTimestamp:'2026-12-05T16:58:20Z',latestObservation:{text:notice},structured:{competition:{code:'nrfa_mmbelwa_cup'},matches:[
 ['Bwabwa United','Madede FC',2,1],['Chipolopolo Boys FC','NAD',4,2],['Kapotolora FC','Chilumba Barracks',3,1],
 ['Tough Rangers','Chihame All Stars',5,4],['Chipelembe FC','Lube Masters',4,5],['Ekwendeni FC','Vision S Academy',0,3],['Kazomba HK','Mzimba United',0,2]
 ].map(([homeTeam,awayTeam,homeScore,awayScore])=>({homeTeam,awayTeam,homeScore,awayScore,dateText:'2026-12-05',status:'full_time'}))}});
const get=(src,id)=>readSeoData(src).cupTournaments.find(c=>c.id==='mmbelwaCup').rounds.flatMap(r=>r.matches).find(f=>f.id===id);
const before=unplayedMmbelwaSource(source,{historicalDraw:true}),now=Date.parse('2026-12-06T00:00:00Z');
test('API 707 structured PK-in-score regression: normalize all seven rows and publish through protected transaction',()=>{
 const item=api707(),input=JSON.stringify(item),verified=reconcileNrfaNotice(before,item);
 assert.equal(verified.decision,'verified',JSON.stringify(verified));
 const out=preparePublication(before,[item],{now});
 assert.equal(out.decision,'publishable',JSON.stringify({decision:out.decision,reason:out.reason}));
 for(const [id,h,a,pso] of [['1',0,0,'4:2'],['11',1,1,'5:4'],['12',2,2,'4:5'],['13',0,3,undefined]]){
  const f=get(out.source,'mmbelwa-r1-'+id);
  assert.deepEqual([f.homeScore,f.awayScore,f.pso],[h,a,pso]);
  assert.equal(f.forfeit,undefined);
 }
 const r2=get(out.source,'mmbelwa-r2-1');
 assert.equal(r2.home,'Chipolopolo Boys FC');assert.equal(r2.away,'Kapotolora FC');
 assert.equal(get(out.source,'mmbelwa-r2-3').away,'Bwabwa United');
 assert.equal(get(out.source,'mmbelwa-r2-5').away,'Lube Masters FC');
 assert.equal(get(out.source,'mmbelwa-r2-8').home,'Mzimba United FC');
 assert.equal(get(out.source,'mmbelwa-r1-16').homeScore,undefined);
 assert.equal(preparePublication(out.source,[item],{now,history:new Set(out.fields)}).source,out.source);
 assert.equal(JSON.stringify(item),input);
});
test('official PK enrichment supersedes earlier matching regulation, protects existing result and rejects structured conflict',()=>{
 const old={rawUpdateId:'704',sourceTimestamp:'2026-12-05T15:03:28Z',latestObservation:{text:'NRFA Mmbelwa Cup\nTough Rangers 1-1 Chihame All Stars'},structured:{competition:{code:'mmbelwa_cup'},matches:[{homeTeam:'Tough Rangers',awayTeam:'Chihame All Stars',homeScore:1,awayScore:1,status:'full_time',dateText:'2026-12-05',roundText:'Round 1'}]}};
 const initial=preparePublication(before,[old],{now});
 assert.equal(initial.decision,'publishable');
 const out=preparePublication(initial.source,[api707(),old],{now,history:new Set(initial.fields)});
 assert.equal(out.decision,'publishable',JSON.stringify({decision:out.decision,reason:out.reason}));
 assert.equal(get(out.source,'mmbelwa-r1-11').pso,'5:4');
 const bad=api707();bad.structured.matches.find(m=>m.homeTeam==='Tough Rangers').homeScore=6;
 assert.equal(reconcileNrfaNotice(before,bad).decision,'held');
 const partial=preparePublication(before,[bad],{now});
 assert.equal(partial.decision,'publishable');
 assert.equal(get(partial.source,'mmbelwa-r1-11').homeScore,undefined);
 assert.equal(get(partial.source,'mmbelwa-r1-3').homeScore,3);
});

test('a delayed official result publication may enrich the registered matchday without altering its date',()=>{
 const delayed=api707();
 delayed.sourceTimestamp='2026-12-06T16:58:20Z';
 const at=Date.parse('2026-12-06T17:00:00Z');
 assert.equal(reconcileNrfaNotice(before,delayed).decision,'verified');
 const out=preparePublication(before,[delayed],{now:at});
 assert.equal(out.decision,'publishable');
 assert.equal(get(out.source,'mmbelwa-r1-1').date,'2026-12-05');
 assert.equal(get(out.source,'mmbelwa-r1-1').pso,'4:2');
 assert.equal(get(out.source,'mmbelwa-r1-16').homeScore,undefined);
 const early=api707();early.sourceTimestamp='2026-12-04T16:58:20Z';
 assert.equal(reconcileNrfaNotice(before,early).decision,'held');
});


// Synthetic delayed Chikaya–Jenda result, NOT an observed result.
test('delayed registered fixture: dated official notice recovers Chikaya–Jenda, PK and the existing downstream slot atomically',()=>{
 const delayed={rawUpdateId:'synthetic-delayed',sourceTimestamp:'2026-12-06T16:58:20Z',latestObservation:{text:"#NRFA M'MBELWA CUP\n#SUN 06-12-2026\n(Results)\n1. Chikaya Rangers FC (1) 4-5 (1) Jenda United FC"},structured:{competition:{code:'nrfa_mmbelwa_cup'},matches:[{homeTeam:'Chikaya Rangers FC',awayTeam:'Jenda United FC',homeScore:4,awayScore:5,dateText:'2026-12-06',roundText:'Round 1',status:'full_time'}]}};
 const at=Date.parse('2026-12-06T17:00:00Z');
 const checked=reconcileNrfaNotice(before,delayed,{now:at});
 assert.equal(checked.decision,'verified',JSON.stringify(checked));
 assert.deepEqual(checked.rows[0].dateRecovery,{oldDate:'2026-12-05',newDate:'2026-12-06'});
 const out=preparePublication(before,[delayed],{now:at});
 assert.equal(out.decision,'publishable',JSON.stringify({decision:out.decision,reason:out.reason}));
 const f=get(out.source,'mmbelwa-r1-16');
 assert.deepEqual([f.date,f.homeScore,f.awayScore,f.pso],['2026-12-06',1,1,'4:5']);
 assert.equal(get(out.source,'mmbelwa-r2-8').away,'Jenda United FC');
 assert.equal(preparePublication(out.source,[delayed],{now:at,history:new Set(out.fields)}).source,out.source);
 const missing=structuredClone(delayed);delete missing.structured.matches[0].dateText;
 assert.equal(preparePublication(before,[missing],{now:at}).source,before);
 const conflicting=structuredClone(delayed);conflicting.structured.matches[0].dateText='2026-12-07';
 assert.equal(preparePublication(before,[conflicting],{now:at}).source,before);
 const early=structuredClone(delayed);early.sourceTimestamp='2026-12-05T16:58:20Z';
 assert.equal(preparePublication(before,[early],{now:at}).source,before);
});


test('explicit postponed flag recovers only from a later dated verified final or a corroborated future schedule',()=>{
 const flagged=before.replace(/^([ \t]*)(\{"id":"mmbelwa-r1-16"[^\r\n]*\})(,?)$/m,(_,indent,json,comma)=>indent+JSON.stringify({...JSON.parse(json),postponed:true,status:'postponed'})+comma);
 assert.notEqual(flagged,before);
 const final={rawUpdateId:'synthetic-reopen-final',sourceTimestamp:'2026-12-06T16:58:20Z',latestObservation:{text:"#NRFA M'MBELWA CUP\n#SUN 06-12-2026\n(Results)\n1. Chikaya Rangers FC (1) 4-5 (1) Jenda United FC"},structured:{competition:{code:'nrfa_mmbelwa_cup'},matches:[{homeTeam:'Chikaya Rangers FC',awayTeam:'Jenda United FC',homeScore:4,awayScore:5,dateText:'2026-12-06',roundText:'Round 1',status:'full_time'}]}};
 const now=Date.parse('2026-12-06T17:00:00Z');
 const out=preparePublication(flagged,[final],{now});
 assert.equal(out.decision,'publishable',JSON.stringify({decision:out.decision,reason:out.reason}));
 const played=get(out.source,'mmbelwa-r1-16');
 assert.deepEqual([played.date,played.postponed,played.status,played.homeScore,played.awayScore,played.pso],['2026-12-06',false,null,1,1,'4:5']);
 assert.equal(get(out.source,'mmbelwa-r2-8').away,'Jenda United FC');
 const schedule={rawUpdateId:'synthetic-reopen-schedule',sourceTimestamp:'2026-12-06T09:00:00Z',latestObservation:{text:"NRFA Mmbelwa Cup\nFixture rescheduled: Chikaya Rangers FC vs Jenda United FC from 2026-12-05 to 2026-12-07"},structured:{competition:{code:'nrfa_mmbelwa_cup'},matches:[{homeTeam:'Chikaya Rangers FC',awayTeam:'Jenda United FC',dateText:'2026-12-07',roundText:'Round 1',status:'scheduled',homeScore:null,awayScore:null}],facts:[{type:'notice',data:{notice_type:'schedule_change',field:'date',subject:'Chikaya Rangers FC vs Jenda United FC',old_value:'2026-12-05',new_value:'2026-12-07'}}]}};
 const planned=preparePublication(flagged,[schedule],{now});
 assert.equal(planned.decision,'publishable',JSON.stringify({decision:planned.decision,reason:planned.reason}));
 const pending=get(planned.source,'mmbelwa-r1-16');
 assert.deepEqual([pending.date,pending.postponed,pending.status,pending.homeScore,pending.awayScore],['2026-12-07',false,null,undefined,undefined]);
 assert.equal(preparePublication(planned.source,[schedule],{now,history:new Set(planned.fields)}).source,planned.source);
 const bad=structuredClone(schedule);bad.latestObservation.text='NRFA Mmbelwa Cup\nFixture rescheduled: Other FC vs Wrong FC from 2026-12-05 to 2026-12-07';
 assert.equal(preparePublication(flagged,[bad],{now}).source,flagged);
 const cancelled=flagged.replace('"postponed":true,"status":"postponed"','"postponed":true,"status":"cancelled"');
 assert.equal(preparePublication(cancelled,[schedule],{now}).source,cancelled);
});

// Synthetic replay of the user-supplied Town Rangers result; venue is deliberately different.
test('Town Rangers alias and changed venue do not block a verified cup result or overwrite schedule venue',()=>{
 const item={rawUpdateId:'synthetic-town-rangers-venue',sourceTimestamp:'2026-12-06T16:58:20Z',latestObservation:{text:"#NRFA M'MBELWA CUP\\n#SUN 06-12-2026\\n(Results)\\n1. Town Rangers 0-1 Masamba Asiyana @Botanic Ground".replace(/\\n/g,'\n')},structured:{competition:{code:'nrfa_mmbelwa_cup'},matches:[{homeTeam:'Town Rangers',awayTeam:'Masamba Asiyana',homeScore:0,awayScore:1,dateText:'2026-12-06',roundText:'Round 1',status:'full_time',venue:'Botanic Ground'}]}};
 const checked=reconcileNrfaNotice(before,item);
 assert.equal(checked.decision,'verified',JSON.stringify(checked));
 assert.equal(checked.rows[0].fixtureId,'mmbelwa-r1-10');
 assert.deepEqual(checked.rows[0].regulation,[0,1]);
 assert.equal(checked.rows[0].match.venue,undefined);
 assert.equal(get(before,'mmbelwa-r1-10').venueEn,'RTC Ground');
});

test('mixed dated NRFA results save independently verified rows and hold duplicate pairs',()=>{
 const mixed={rawUpdateId:'synthetic-mixed-days',sourceTimestamp:'2026-12-06T17:00:00Z',latestObservation:{text:"#NRFA M'MBELWA CUP\n#SAT 05-12-2026\n(Results)\n1. Bwabwa United 2-1 Madede FC\n#SUN 06-12-2026\n(Results)\n1. Town Rangers 0-1 Masamba Asiyana @Botanic Ground"},structured:{competition:{code:'nrfa_mmbelwa_cup'},matches:[
 {homeTeam:'Bwabwa United',awayTeam:'Madede FC',homeScore:2,awayScore:1,dateText:'2026-12-05',status:'full_time'},
 {homeTeam:'Town Rangers',awayTeam:'Masamba Asiyana',homeScore:0,awayScore:1,dateText:'2026-12-06',status:'full_time',venue:'Botanic Ground'}
 ]}};
 const at=Date.parse('2026-12-06T18:00:00Z');
 const checked=reconcileNrfaNoticeRows(before,mixed,{now:at});
 assert.equal(checked.decision,'verified',JSON.stringify(checked));assert.equal(checked.rows.length,2);
 const saved=preparePublication(before,[mixed],{now:at});
 assert.equal(saved.decision,'publishable',JSON.stringify({decision:saved.decision,reason:saved.reason}));
 assert.equal(get(saved.source,'mmbelwa-r1-5').homeScore,2);
 assert.equal(get(saved.source,'mmbelwa-r1-10').awayScore,1);
 assert.equal(get(saved.source,'mmbelwa-r1-10').venueEn,'RTC Ground');
 const duplicate=structuredClone(mixed);duplicate.structured.matches.push({...duplicate.structured.matches[1],awayScore:3});
 const partial=reconcileNrfaNoticeRows(before,duplicate,{now:at});
 assert.equal(partial.rows.length,1);assert.equal(partial.rows[0].fixtureId,'mmbelwa-r1-5');
});
