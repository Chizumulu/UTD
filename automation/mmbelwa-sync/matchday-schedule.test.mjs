import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {readSeoData} from '../../scripts/seo-pages.mjs';
import {parseMatchdayNotice,reconcileMatchdaySchedules} from './matchday-schedule.mjs';
import {preparePublication} from './publish-results.mjs';
const source=readFileSync('data.js','utf8');
const now=Date.parse('2026-12-06T08:00:00Z');
const raw="MATCHDAY live\nNRFA M'MBELWA CUP\n#SUN 06-12-2026\n. Likoma United 🆚 Moyale Reserve @Mpamba Ground\n. Wovwe Vision FC 🆚 Thumbi FC @Kakuyu Ground\n. Euthini Arrows 🆚 Euthini Veterans FC @Euthini CDSS Ground\n. Chamaliwa FC 🆚 Chipohlambo United @Kapando Primary School Ground\n. Mzwawa Fc 🆚 AirSport FC @Thazima Ground.\n. Chintheche United FC 🆚 Chizumulu United FC @Mkondezi Ground\nM'mbelwa Warriors 🆚 Danger Boys @Kavitowo Primary School Ground\n. Luviri Sundowns 🆚 Esigohleni FC @Jenda Community Ground\n. Raiply FC 🆚 Solola FC @Kazomba Ground\n. Mzuzu Tough Rangers 🆚 Masamba Asiyana @RTC Ground\nChikaya FC 🆚 Jenda United @Chibanja Ground\nKick off 2:30pm\n#NRFA-TransformingTheGame";
const get=(s,c,id)=>readSeoData(s).cupTournaments.find(x=>x.id===c).rounds.flatMap(r=>r.matches).find(f=>f.id===id);
function item(text=raw,code='nrfa_mmbelwa_cup',at='2026-12-06T05:14:00Z',id='test-matchday'){
 const n=parseMatchdayNotice(text);return {rawUpdateId:id,sourceTimestamp:at,latestObservation:{text},structured:{competition:{code},matches:n.rows.map(r=>({homeTeam:r.home,awayTeam:r.away,status:'scheduled',dateText:n.date,timeText:n.time,venue:r.venue}))}};
}
test('Dec 6 screenshot grammar: eleven existing ties, CAT 14:30, two venue changes and delayed date',()=>{
 const n=parseMatchdayNotice(raw);assert.equal(n.rows.length,11);assert.equal(n.time,'14:30');
 const r=reconcileMatchdaySchedules(source,[item()],{now});
 assert.equal(r.audits[0].matched,11);
 assert.equal(get(r.source,'mmbelwaCup','mmbelwa-r1-14').time,'14:30');
 assert.equal(get(r.source,'mmbelwaCup','mmbelwa-r1-14').venueType,'neutral');
 assert.equal(get(r.source,'mmbelwaCup','mmbelwa-r1-10').venueEn,'RTC Ground');
 assert.equal(get(r.source,'mmbelwaCup','mmbelwa-r1-16').date,'2026-12-06');
 assert.equal(get(r.source,'mmbelwaCup','mmbelwa-r1-16').venueEn,'Chibanja Ground');
 assert.equal(get(r.source,'mmbelwaCup','mmbelwa-r1-1').pso,get(source,'mmbelwaCup','mmbelwa-r1-1').pso);
 assert.equal(reconcileMatchdaySchedules(r.source,[item()],{now}).source,r.source);
 const published=preparePublication(source,[item()],{now});
 assert.equal(published.decision,'publishable');
 assert.equal(published.source,r.source);
});
test('FA Cup same-day schedule uses its own registered pairing and leaves Mmbelwa intact',()=>{
 const text='MATCHDAY live\nNRFA PRESIDENTIAL FA CUP\n#SUN 06-12-2026\nBrazil Vuwa FC VS Blue Spot FC @New Ground\nKick off 2:30pm';
 const r=reconcileMatchdaySchedules(source,[item(text,'presidential_fa_cup')],{now});
 const f=get(r.source,'faCup2627','north-playoff-2-brazil');
 assert.equal(f.time,'14:30');assert.equal(f.venueEn,'New Ground');assert.equal(f.venueKo,null);
 assert.equal(JSON.stringify(readSeoData(r.source).cupTournaments.find(c=>c.id==='mmbelwaCup')),JSON.stringify(readSeoData(source).cupTournaments.find(c=>c.id==='mmbelwaCup')));
});
test('stale, cross-cup, conflicting structured fields and unknown pairs cannot write',()=>{
 const bad=item();bad.structured.matches[5].timeText='15:00';
 const r=reconcileMatchdaySchedules(source,[bad],{now});
 assert.equal(get(r.source,'mmbelwaCup','mmbelwa-r1-14').time,get(source,'mmbelwaCup','mmbelwa-r1-14').time);
 assert.equal(reconcileMatchdaySchedules(source,[item(raw,'nrfa_league_one')],{now}).source,source);
 assert.equal(reconcileMatchdaySchedules(source,[item(raw,'nrfa_mmbelwa_cup','2026-12-05T05:14:00Z')],{now}).source,source);
 assert.equal(parseMatchdayNotice(raw.replace('#SUN','#SAT')),null);
 assert.equal(parseMatchdayNotice(raw.replace('Kick off 2:30pm','Final score 2-1')),null);
 const updated=reconcileMatchdaySchedules(source,[item()],{now}).source;
 assert.equal(reconcileMatchdaySchedules(updated,[item(raw.replace('2:30pm','3:00pm'),'nrfa_mmbelwa_cup','2026-12-06T05:00:00Z')],{now}).source,updated);
 const newer=item(raw.replace('2:30pm','3:00pm'),'nrfa_mmbelwa_cup','2026-12-06T06:00:00Z','new');
 assert.equal(get(reconcileMatchdaySchedules(updated,[newer],{now}).source,'mmbelwaCup','mmbelwa-r1-14').time,'15:00');
 const conflict=item(raw.replace('2:30pm','3:00pm'),'nrfa_mmbelwa_cup','2026-12-06T05:14:00Z','conflict');
 assert.equal(reconcileMatchdaySchedules(source,[item(),conflict],{now}).source,source);
});
