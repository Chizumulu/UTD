import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {previewNrfaResultsNotice} from './nrfa-results-notice.mjs';
const source=readFileSync('data.js','utf8');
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
