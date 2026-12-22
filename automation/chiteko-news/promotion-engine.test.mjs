import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {snapshot,importance,CLUB} from './engine.mjs';
import {readSiteFile} from './site-source.mjs';
import {localPromotionEngines,promotionEvidence,promotionCopy,promotionImpactPoints} from './promotion-engine.mjs';
import {renderArticle} from './article.mjs';
import {emptyLedger,reconcile,readArticle} from './ledger.mjs';
const A='2026-12-01T10:00:00.000Z',B='2026-12-01T11:00:00.000Z',C='2026-12-01T12:00:00.000Z';
const data=readSiteFile();
const current={...snapshot(data,{observedAt:B}),cutoff:A};
const teams=data.leagueData;
const recent=current.facts.find(f=>f.competition==='league'&&f.result?.kind==='score'&&f.date==='2026-11-29'&&!f.club);
assert.ok(recent);
const before={...current,observedAt:A,facts:current.facts.map(f=>f.id===recent.id?{...f,result:null}:f)};
test('existing production engines accept exact normalized league fixtures and calculate both models',()=>{
 const engine=localPromotionEngines();
 const p=promotionEvidence(current,before,teams,engine);
 assert.equal(p.mode,'engines','real engine must work, not silently fallback');
 assert.ok(p.impacts[recent.id],'actual result comparison required');
 const impact=p.impacts[recent.id];
 assert.ok(Number.isFinite(impact.before)&&Number.isFinite(impact.after));
 assert.ok(impact.before>=0&&impact.before<=100&&impact.after>=0&&impact.after<=100);
 assert.equal(impact.delta,Math.round((impact.after-impact.before)*10)/10);
 assert.ok(impact.safeAfter===null||Number.isSafeInteger(impact.safeAfter));
 assert.ok(impact.easyAfter===null||Number.isSafeInteger(impact.easyAfter));
 assert.equal(p.scores[current.facts.find(f=>f.competition==='league'&&f.club).id],100);
 const cached=promotionEvidence({...current,observedAt:C},{...current,promotion:p},teams,{version:engine.version,simulate(){throw Error('cache missed');}});
 assert.deepEqual(cached,p);
 const repeated=promotionEvidence(current,before,teams,engine);
 assert.deepEqual(repeated,p,'fixed input/seed must be deterministic');
 console.log(JSON.stringify({realPromotionImpact:impact,fixture:recent.id}));
});
test('rank and games-in-hand fallback, bounded simulation, no invented model claims on error',()=>{
 const fallback=promotionEvidence(current,before,teams,{version:'broken',simulate(){throw Error('timeout')}});
 assert.equal(fallback.mode,'table');
 assert.deepEqual(fallback.impacts,{});
 assert.ok(Object.values(fallback.scores).every(n=>Number.isFinite(n)&&n<=100));
 const f={...recent,result:{kind:'score',score:[5,1],winner:'home',pso:null}};
 const stars={maxGoals:5,stars:[{count:4}]};
 const rank=score=>importance('result',f,{editorial:stars,promotion:{scores:{[f.id]:score}}});
 assert.equal(rank(25).level,'medium');
 assert.equal(rank(55).level,'high');
 assert.equal(rank(90).points,96);
 assert.equal(importance('result',{...f,club:true},{promotion:{scores:{[f.id]:100}},editorial:stars}).points,100);
 assert.deepEqual(promotionCopy(null,true),[]);
 const impact={before:32,after:39.5,delta:7.5,safeBefore:12,safeAfter:9,easyBefore:6,easyAfter:3,iterations:2000,observedAt:B};
 assert.match(promotionCopy(impact,true).join(' '),/39\.5%.*32\.0%/);
 assert.match(promotionCopy(impact,false).join(' '),/9 points.*guarantee promotion.*12 points/);
});
test('actual news publication and archive reprioritization retain permanent identity',()=>{
 const base=reconcile(emptyLedger(),before,{acceptedAt:A,sourceComplete:true,teams});
 const context={...current,promotion:{mode:'engines',scores:{[recent.id]:90},impacts:{[recent.id]:{before:32,after:39.5,delta:7.5,safeBefore:12,safeAfter:9,easyBefore:6,easyAfter:3,iterations:2000,observedAt:B}}}};
 const ledger=reconcile(base,context,{acceptedAt:B,sourceComplete:true,teams});
 const a=readArticle(ledger,recent.id);
 assert.equal(a.importance,'high');assert.match(a.ko.paragraphs.join(' '),/승격 확률/);
 const updated=reconcile(ledger,{...context,observedAt:C,promotion:{...context.promotion,scores:{[recent.id]:25}}},{acceptedAt:C,sourceComplete:true,teams});
 const b=readArticle(updated,recent.id);
 assert.equal(b.publishedAt,a.publishedAt);assert.equal(b.visibleSince,a.visibleSince);assert.equal(b.id,a.id);
 assert.equal(b.points,a.points);
 assert.deepEqual(b.ko,a.ko);assert.deepEqual(b.en,a.en);assert.equal(b.updatedAt,a.updatedAt);
 const changedImpact={...context.promotion.impacts[recent.id],before:40,after:43,delta:3,observedAt:C};
 const restarted=reconcile(JSON.parse(JSON.stringify(ledger)),{...context,observedAt:C,promotion:{...context.promotion,scores:{[recent.id]:25},impacts:{[recent.id]:changedImpact}}},{acceptedAt:C,sourceComplete:true,teams});
 assert.deepEqual(readArticle(restarted,recent.id),a);
 const legacy=reconcile(base,{...current,observedAt:B},{acceptedAt:B,sourceComplete:true,teams});
 const migrated=reconcile(legacy,{...context,observedAt:C},{acceptedAt:C,sourceComplete:true,teams});
 const old=readArticle(legacy,recent.id),newlyRanked=readArticle(migrated,recent.id);
 assert.deepEqual(newlyRanked.ko,old.ko);assert.deepEqual(newlyRanked.en,old.en);
 assert.equal(newlyRanked.publishedAt,old.publishedAt);assert.ok(newlyRanked.points>=90);
 const again=reconcile(migrated,{...context,observedAt:'2026-12-01T13:00:00.000Z',promotion:{...context.promotion,scores:{[recent.id]:25}}},{acceptedAt:'2026-12-01T13:00:00.000Z',sourceComplete:true,teams});
 assert.deepEqual(readArticle(again,recent.id),newlyRanked);
});

test('absolute 1 percentage point boundary, raw precision and safe-path flips',()=>{
 const same={safeBefore:12,safeAfter:12,easyBefore:6,easyAfter:6};
 for(const delta of [1,-1,1.01,-1.01])assert.equal(promotionImpactPoints({...same,delta}),90);
 for(const delta of [0,.9,-.9])assert.equal(promotionImpactPoints({...same,delta}),25);
 assert.equal(promotionImpactPoints({...same,delta:1,deltaExact:.975}),25);
 assert.equal(promotionImpactPoints({...same,delta:0,safeAfter:null}),90);
 assert.equal(promotionImpactPoints({...same,delta:0,easyAfter:7}),60);
});

test('the public forecast and accepted news agree, including same-day cups and a result removed for comparison',()=>{
 const source=readFileSync('data.js','utf8');
 const box=vm.createContext({CLUB});
 vm.runInContext(source,box);
 const latest=vm.runInContext("collectPlayedMatches().map(m=>m.kickoffDate||'').sort().at(-1)",box);
 const scoredDates=data.cups.flatMap(c=>c.rounds.flatMap(r=>(r.matches||[]).filter(m=>Number.isInteger(m.homeScore)).map(m=>m.date||'')));
 const observedAt=[latest,...scoredDates].sort().at(-1)+'T23:59:59Z';
 const accepted=snapshot(data,{observedAt});
 const engine=localPromotionEngines();
 const site=()=>vm.runInContext("runMonteCarloSimulation().results.find(t=>t.nameEn===CLUB).promotePct",box);
 const baseline=engine.simulate(accepted,teams);
 assert.equal(baseline.iterations,10000);
 assert.equal(baseline.rawPct,site());
 const last=accepted.facts.find(f=>f.competition==='league'&&f.date===latest&&f.result);
 const control={...accepted,facts:accepted.facts.map(f=>f.id===last.id?{...f,result:null}:f)};
 box.id=last.id.slice(7);
 vm.runInContext(`
  for (const source of [scheduledRounds,roundsData]) for(const m of Object.values(source).flat()){
   if(m.fixtureId===id){delete m.homeScore;delete m.awayScore;}
  }`,box);
 assert.equal(engine.simulate(control,teams).rawPct,site());
});

test('a positive rare event is distinct from a zero sample in both languages',()=>{
 const impact={before:2,after:.01,safeAfter:null,easyAfter:null};
 assert.match(promotionCopy(impact,true)[0],/0\.1% 미만이었다/);
 assert.match(promotionCopy(impact,false)[0],/less than 0\.1%/);
 assert.match(promotionCopy({...impact,after:0},true)[0],/0\.0%/);
});
