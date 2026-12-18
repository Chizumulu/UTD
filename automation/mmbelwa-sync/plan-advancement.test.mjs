import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {unplayedMmbelwaSource} from './synthetic-unplayed.mjs';
import {readSeoData} from '../../scripts/seo-pages.mjs';
import {buildTeamRegistry} from './team-registry.mjs';
import {indexFixtures} from './strict-match.mjs';
import {planAdvancement,planMmbelwaWithAdvancement,planMmbelwaAdvancementFromSource} from './plan-advancement.mjs';
const liveSource=readFileSync('data.js','utf8');
const source=unplayedMmbelwaSource(liveSource,{historicalDraw:true});
const cup=readSeoData(source).cupTournaments.find(c=>c.id==='mmbelwaCup');
const get=(c,id)=>c.rounds.flatMap(r=>r.matches).find(f=>f.id===id);
const registry=buildTeamRegistry();
const early=Date.parse('2026-12-04T10:00:00Z'),after=Date.parse('2026-12-08T18:00:00Z');
const fixture=(c,id,h,a,pso)=>Object.assign(get(c,id),{homeScore:h,awayScore:a,...(pso===undefined?{}:{pso})});
const edges=planAdvancement(cup).links;
const sim=()=>structuredClone(cup);
const first='mmbelwa-playoff-r1',second='mmbelwa-playoff-1',tie='mmbelwa-r2-6',chi='mmbelwa-r1-14',mz='mmbelwa-r1-10';
const item=(h,a,extra={},id='synthetic-1')=>({rawUpdateId:id,latestObservation:{text:"NRFA M'mbelwa Cup"},structured:{competition:{code:'mmbelwa_cup'},matches:[{homeTeam:h,awayTeam:a,roundText:'Round 1',dateText:'2026-12-06',status:'finished',homeScore:2,awayScore:0,...extra}]}});
const key=e=>e.from+'>'+e.to+':'+e.side;
const expected=[first+'>'+second+':away',...[ [1,3,1],[4,2,2],[8,5,3],[6,7,4],[9,12,5],[10,14,6],[15,16,8],[17,18,9]].flatMap(([h,a,n])=>['mmbelwa-r1-'+h+'>mmbelwa-r2-'+n+':home','mmbelwa-r1-'+a+'>mmbelwa-r2-'+n+':away'])];
test('17 exact registered winner links, no fabricated R2 game 7, no source mutation',()=>{
 const p=planAdvancement(cup);assert.equal(p.registeredFixtures,29);assert.equal(p.registeredLinks,17);
 assert.deepEqual(p.links.map(key).sort(),expected.sort());
 assert.equal(p.proposals.length,0);assert.ok(p.links.every(e=>e.status==='pending'));
 assert.equal(get(p.preview,'mmbelwa-r2-7'),undefined);
 assert.equal(JSON.stringify(p.preview),JSON.stringify(cup));
});
test('all 17 links tested for both regular winners and both penalty winners (68 cases)',()=>{
 let count=0;
 for(const e of edges)for(const [h,a,pso,side] of [[2,0,undefined,'home'],[0,2,undefined,'away'],[1,1,'5:4','home'],[1,1,'4:5','away']]){
  const c=sim(),f=fixture(c,e.from,h,a,pso);
  if(e.from===first)f.drawConfirmed=true; // synthetic stored draw confirmation only
  const before=JSON.stringify(c),out=planAdvancement(c),p=out.proposals.find(x=>key(x)===key(e));
  assert.ok(p,key(e));assert.equal(p.teamId,registry.resolve(f[side]).id);
  assert.equal(get(out.preview,e.to)[e.side],f[side]);
  assert.equal(get(out.preview,e.to)[e.side+'Ko'],f[side+'Ko']);
  assert.equal(get(out.preview,e.to)[e.side+'WinnerOf'],e.from);
  assert.equal(p.writeAllowed,false);assert.equal(JSON.stringify(c),before);count++;
 }
 assert.equal(count,68);console.log('Mmbelwa advancement audit: 17 links, 68 regular/penalty winner cases');
});
test('all 16 known Round 2 slots resolve from a single 19-game synthetic batch, missing tie never invented',()=>{
 const x=item('','');x.structured.matches=cup.rounds.find(r=>r.labelEn==='Round 1').matches.map(f=>({homeTeam:f.home,awayTeam:f.away,roundText:'Round 1',dateText:f.date??'2026-12-06',status:'finished',homeScore:3,awayScore:0}));
 const out=planMmbelwaWithAdvancement([x],cup,{now:after});
 assert.equal(out.resultPlan.proposals.length,19);assert.equal(out.advancement.proposals.length,16);
 assert.equal(out.advancement.links.filter(e=>e.status==='proposed').length,16);
 assert.equal(get(out.advancement.preview,'mmbelwa-r2-7'),undefined);
 assert.equal(get(out.advancement.preview,second).away,get(cup,second).away);
 assert.equal(out.writeAllowed,false);
});
test('inferred playoff remains held even if stored scores exist; explicit stored confirmation permits a preview',()=>{
 const c=sim();fixture(c,first,2,0);
 const out=planAdvancement(c);
 assert.equal(out.proposals.length,0);
 assert.ok(out.held.some(h=>h.reason==='inferred_playoff_requires_draw_confirmation'));
 assert.equal(indexFixtures(c).find(f=>f.id===second).awayId,null);
 get(c,first).drawConfirmed=true;
 assert.equal(planAdvancement(c).proposals[0].teamId,'nrfa-likoma-united');
 assert.equal(indexFixtures(c).find(f=>f.id===second).awayId,'nrfa-likoma-united');
 const raw=item('Likoma United FC','Moyale Reserve FC',{roundText:'Play-off Round 1'});
 const p=planMmbelwaWithAdvancement([raw],cup,{now:after});
 assert.equal(p.resultPlan.proposals.length,0);assert.equal(p.advancement.proposals.length,0);
});
test('unresolved draws, invalid shootouts, partial scores, live and special states cannot advance',()=>{
 for(const values of [{homeScore:1,awayScore:1},{homeScore:1,awayScore:1,pso:'4:4'},{homeScore:1,awayScore:1,pso:'-1:2'},{homeScore:2,awayScore:1,pso:'5:4'},{homeScore:2},{homeScore:-1,awayScore:0},{homeScore:'2',awayScore:0},{homeScore:2,awayScore:0,status:'live'},{homeScore:2,awayScore:0,forfeit:true},{homeScore:2,awayScore:0,postponed:true},{homeScore:2,awayScore:0,resultType:'awarded'}]){
  const c=sim();Object.assign(get(c,chi),values);
  assert.equal(planAdvancement(c).proposals.length,0,JSON.stringify(values));
 }
});
test('confirmed participant conflict protects both target slots and prevents upstream-dependent continuation',()=>{
 const c=sim();fixture(c,chi,0,2);fixture(c,mz,2,0);
 const t=get(c,tie);t.away='Chintheche United FC';t.awayKo='친테체 유나이티드 FC';
 const out=planAdvancement(c);
 assert.ok(out.held.some(h=>h.reason==='confirmed_team_conflict'));
 assert.equal(out.proposals.length,0);assert.equal(out.unchanged.length,0);
 assert.equal(out.links.filter(e=>e.to===tie&&e.status==='blocked').length,2);
 assert.equal(JSON.stringify(get(out.preview,tie)),JSON.stringify(t));
 const integrated=planMmbelwaWithAdvancement([],c,{now:after});
 assert.equal(integrated.blocked,true);assert.equal(integrated.resultPlan,null);
 const unrelated=item('NAD FC','Chipolopolo Boys FC',{dateText:'2026-12-05'},'unrelated');
 const isolated=planMmbelwaWithAdvancement([unrelated],c,{now:after});
 assert.equal(isolated.blocked,false);
 assert.equal(isolated.resultPlan.proposals.length,1);
 assert.equal(get(isolated.advancement.preview,tie).away,t.away);
});
test('manual placeholder text, translations and scored downstream fixtures are protected',()=>{
 for(const patch of [{away:'manual pending text'},{awayKo:'수동 입력'},{homeScore:1,awayScore:0},{postponed:true}]){
  const c=sim();fixture(c,chi,0,2);fixture(c,mz,2,0);Object.assign(get(c,tie),patch);
  const out=planAdvancement(c);assert.equal(out.proposals.length,0);
  assert.equal(JSON.stringify(get(out.preview,tie)),JSON.stringify(get(c,tie)));
 }
});
test('partial resolution is safe and repeating the preview creates no duplicate proposals',()=>{
 const c=sim();fixture(c,chi,0,2);
 const p=planAdvancement(c);assert.equal(p.proposals.length,1);assert.equal(get(p.preview,tie).away,'Chizumulu United FC');
 const again=planAdvancement(p.preview);assert.equal(again.proposals.length,0);assert.equal(again.unchanged.length,1);
 fixture(p.preview,mz,1,1,'5:4');
 const next=planAdvancement(p.preview);assert.equal(next.proposals.length,1);assert.equal(next.unchanged.length,1);
 assert.equal(get(next.preview,tie).home,'Mzuzu Town Rangers FC');
 assert.equal(get(next.preview,tie).away,'Chizumulu United FC');
 const third=planAdvancement(next.preview);assert.equal(third.proposals.length,0);assert.equal(third.unchanged.length,2);
});
test('topological chain traverses proven stored participants without depending on round array order',()=>{
 const c=sim();fixture(c,first,0,2).drawConfirmed=true;
 const p2=get(c,second);p2.away='Moyale Reserve FC';p2.awayKo=get(c,first).awayKo;fixture(c,second,0,1);
 // Synthetic future link only: never added to the real bracket.
 const f=get(c,'mmbelwa-r1-11');f.homeWinnerOf=second;
 f.home=p2.home+' / '+p2.away+' winner';f.homeKo=p2.homeKo+' / '+p2.awayKo+' 승자';
 c.rounds.reverse();
 const out=planAdvancement(c);assert.equal(out.registeredLinks,18);assert.equal(out.unchanged.length,1);
 assert.equal(out.proposals.length,1);assert.equal(get(out.preview,f.id).home,'Moyale Reserve FC');
 const bad=structuredClone(c);delete get(bad,first).drawConfirmed;
 assert.equal(planAdvancement(bad).proposals.length,0);
});
test('same-batch downstream API result stays held until stored participants are known',()=>{
 const a=item('Chizumulu United FC','Chintheche United FC',{},'a');
 const b=item('Mzuzu Town Rangers FC','Masamba Asiyana FC',{},'b');
 const c=item('Chizumulu United FC','Mzuzu Town Rangers FC',{roundText:'Round 2'},'c');
 const out=planMmbelwaWithAdvancement([a,b,c],cup,{now:after});
 assert.equal(out.resultPlan.proposals.length,2);assert.equal(out.advancement.proposals.length,2);
 assert.ok(out.resultPlan.held.some(h=>h.reason==='no_resolved_fixture'));
 assert.equal(get(out.advancement.preview,tie).homeScore,undefined);
 assert.equal(get(out.advancement.preview,tie).away,'Chizumulu United FC');
});
test('contradictory stored-result report cannot create a new advancement candidate',()=>{
 const c=sim();fixture(c,chi,0,2);
 const a=item('Chizumulu United FC','Chintheche United FC',{homeScore:1});
 const out=planMmbelwaWithAdvancement([a],c,{now:after});
 assert.equal(out.resultPlan.proposals.length,0);
 assert.ok(out.resultPlan.held.some(h=>h.reason==='stored_score_conflict'&&h.fixtureId===chi));
 assert.equal(out.advancement.proposals.length,0);
 assert.ok(out.advancement.held.some(h=>h.reason==='conflicting_result_evidence'));
});
test('bad graph references, backward edges and duplicate outgoing winners fail closed',()=>{
 const a=sim();get(a,tie).awayWinnerOf='missing';assert.throws(()=>planAdvancement(a),/Invalid forward winner link/);
 const b=sim();get(b,chi).homeWinnerOf=tie;assert.throws(()=>planAdvancement(b),/Invalid forward winner link/);
 const c=sim();get(c,tie).homeWinnerOf=chi;assert.throws(()=>planAdvancement(c),/Winner feeds multiple slots/);
 const d=sim();get(d,tie).id=chi;assert.throws(()=>planAdvancement(d),/duplicate fixture ID/);
});
test('dry-run source file and input remain byte-for-byte unchanged; no advancement for schedule-only data',()=>{
 const f=get(cup,'mmbelwa-r1-6');
 const a=item(f.home,f.away,{status:'scheduled',homeScore:null,awayScore:null,timeText:'15:00'});
 const before=JSON.stringify([a]),c=JSON.stringify(cup);
 const out=planMmbelwaAdvancementFromSource(source,[a],{now:early});
 assert.equal(out.mode,'dry_run');assert.equal(out.writeAllowed,false);assert.equal(out.requiresSchemaVerification,true);
 assert.equal(out.resultPlan.proposals.length,1);assert.equal(out.advancement.proposals.length,0);
 assert.equal(JSON.stringify([a]),before);assert.equal(JSON.stringify(cup),c);assert.equal(readFileSync('data.js','utf8'),liveSource);
});

test('stored winner-only evidence advances all confirmed links, preserves score absence and protects provisional draw',()=>{
 for(const e of edges)for(const side of ['home','away']){
  const c=sim(),f=get(c,e.from);f.winnerSide=side;
  if(e.from===first){
   assert.equal(planAdvancement(c).proposals.length,0);
   f.drawConfirmed=true;
  }
  const before=JSON.stringify(c),out=planAdvancement(c);
  assert.equal(get(out.preview,e.to)[e.side],f[side]);
  assert.equal(indexFixtures(c).find(x=>x.id===e.from).winner,registry.resolve(f[side]).id);
  assert.equal(f.homeScore,undefined);assert.equal(f.awayScore,undefined);
  assert.equal(JSON.stringify(c),before);
 }
});
test('later exact score can enrich stored winner, contradictory score and unverified scoreless API are held',()=>{
 const c=sim(),f=get(c,chi);f.winnerSide='away';
 const ok=planMmbelwaWithAdvancement([item(f.home,f.away,{homeScore:0,awayScore:2})],c,{now:after});
 assert.equal(ok.resultPlan.proposals.length,1);
 assert.equal(get(ok.resultPlan.preview,chi).awayScore,2);
 const bad=planMmbelwaWithAdvancement([item(f.home,f.away,{homeScore:2,awayScore:0})],c,{now:after});
 assert.equal(bad.resultPlan.proposals.length,0);
 assert.ok(bad.resultPlan.held.some(x=>x.reason==='stored_winner_conflict'));
 const unknown=planMmbelwaWithAdvancement([item(f.home,f.away,{homeScore:null,awayScore:null,winnerSide:'away'})],cup,{now:after});
 assert.equal(unknown.resultPlan.proposals.length,0);
 assert.ok(unknown.resultPlan.held.some(x=>x.reason==='invalid_final_score'));
});

test('current draw has sixteen verified links; pending Chizumulu opponent is never assigned or advanced',()=>{
 const real=readSeoData(liveSource).cupTournaments.find(c=>c.id==='mmbelwaCup');
 const out=planAdvancement(real);
 assert.equal(out.registeredFixtures,29);assert.equal(out.registeredLinks,16);
 const pending=get(out.preview,'mmbelwa-r2-pending-chizumulu');
 assert.equal(pending.home,'TBD');assert.equal(pending.drawPending,true);
 assert.equal(out.held.some(x=>x.reason==='unregistered_direct_team'),false);
 const current=readSeoData(unplayedMmbelwaSource(liveSource)).cupTournaments.find(c=>c.id==='mmbelwaCup');
 fixture(current,chi,0,2);
 const next=planAdvancement(current);
 assert.equal(get(next.preview,pending.id).home,'TBD');
 assert.equal(get(next.preview,pending.id).away,'Chizumulu United FC');
 assert.equal(next.proposals.some(x=>x.to===pending.id&&x.side==='home'),false);
});
