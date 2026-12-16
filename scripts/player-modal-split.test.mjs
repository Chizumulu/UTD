import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {gzipSync} from 'node:zlib';
import {Script,runInNewContext} from 'node:vm';
import {minifyJs} from './minify-pages-assets.mjs';
import {splitPlayerModals} from './player-modal-split.mjs';

test('player modal renderers move to optional asset; shared lifecycle stays',async()=>{
 const source=readFileSync('app.js','utf8');
 const {app,file,code}=await splitPlayerModals(source);
 assert.equal(file,'player-modals.js');
 new Script(app);new Script(code);
 for(const name of ['renderSquadPlayerSeasonChart','renderSquadPlayerAssistRelations','computeSquadPlayerTeamResults','renderSquadPlayerTeamResults','renderPlayerLoaded','renderSquadPlayerLoaded'])assert.ok(!app.includes('function '+name+'('),name);
 for(const name of ['openPlayerModal','openSquadPlayerModal','closePlayerModal','closeSquadPlayerModal','setSquadPlayerComp','openMatchDetail','getNationalFlagSvg'])assert.ok(app.includes('function '+name+'('),name);
 assert.ok(app.includes(file+'?v='+createHash('sha256').update(code).digest('hex').slice(0,16)));
 assert.match(app,/token !== playerModalTokens\[kind\]/);
 assert.match(app,/pendingSquadComp = squadPlayerCompMode/);
 const before=await minifyJs(source),after=await minifyJs(app);
 const savings=gzipSync(before).length-gzipSync(after).length;
 assert.ok(savings>0);
 console.log('Player modals initial app bytes saved: '+(Buffer.byteLength(before)-Buffer.byteLength(after))+'; gzip bytes saved: '+savings+'; optional asset bytes: '+Buffer.byteLength(code));
 await assert.rejects(()=>splitPlayerModals('bad'));
});

test('per-cup player records reconcile with the unchanged combined records',()=>{
 const source=readFileSync('data.js','utf8');
 const json=runInNewContext(source+'\nJSON.stringify({all:squadPlayerStatsCup,by:squadPlayerStatsByCup})',{console:{log(){},warn(){},error(){},info(){}}});
 const {all,by}=JSON.parse(json);
 assert.ok(by.faCup2627&&by.mmbelwaCup);
 for(const [key,total] of Object.entries(all)){
  const fa=by.faCup2627[key]||{}, mb=by.mmbelwaCup[key]||{};
  for(const metric of ['appearances','starts','subApps','goals','assists','motmCount','captainCount']){
   assert.ok((fa[metric]||0)+(mb[metric]||0)<=(total[metric]||0),key+' '+metric);
  }
 }
 for(const [cup,players] of Object.entries(by))for(const player of Object.values(players))
  for(const match of player.history)assert.equal(match.cupId,cup);
});


test('every present and former UTD player has confirmed bilingual nationality',()=>{
 const source=readFileSync('data.js','utf8');
 const players=JSON.parse(runInNewContext(source+'\nJSON.stringify([...squadData,...formerSquadData])',{console:{log(){},warn(){},error(){},info(){}}}));
 assert.ok(players.length>0);
 for(const p of players){
  assert.equal(p.nationalityKo,'말라위',p.nameEn);
  assert.equal(p.nationalityEn,'Malawi',p.nameEn);
 }
});


test('reviewed desktop portrait framing matches source PNG dimensions',()=>{
 const source=readFileSync('app.js','utf8');
 const entries=[...source.matchAll(/'(\d+L\.png)': \[(\d+), (\d+), ([\d.]+)\]/g)];
 assert.ok(entries.length>=25);
 for(const [,path,w,h,fraction] of entries){
  const png=readFileSync(path);
  assert.equal(png.toString('ascii',1,4),'PNG',path);
  assert.equal(png.readUInt32BE(16),Number(w),path);
  assert.equal(png.readUInt32BE(20),Number(h),path);
  assert.ok(Number(fraction)>0&&Number(fraction)<=1,path);
 }
});
