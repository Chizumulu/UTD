import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {prioritizeInitialRender} from './initial-render.mjs';
import {renderEarlyHero} from './early-hero.mjs';
import {optimizeStartupDom} from './startup-dom.mjs';

const original=renderEarlyHero(prioritizeInitialRender(readFileSync('app.js','utf8')));
const app=optimizeStartupDom(original);
function functionSource(name) {
  const i=app.indexOf('function '+name+'(');
  const j=app.indexOf('\n  }',i);
  assert.ok(i>=0&&j>i,name);
  return app.slice(i,j+4);
}

test('B1/B2 keep the normal render path, use guarded early markup and retain live synchronization',()=>{
  assert.match(app,/renderCupHeroPanel\(reuseEarlyHero \? "reuse" : undefined\)/);
  assert.match(app,/renderCupHeroPanel\("record"\)/);
  assert.match(app,/earlyCup\.markup === cupMarkup && earlyCup\.first === el\.firstElementChild && earlyCup\.serialized === el\.innerHTML/);
  assert.match(app,/if \(!reuse\) el\.innerHTML = cupMarkup;/);
  assert.match(app,/el\._utdEarlyCup = null;/);
  assert.match(app,/if \(cup2 && !nmcRotateTimer\) nmcRotateTimer = setInterval/);
  assert.match(app,/try \{ nmsSyncPanelLive\(\); \}/);
  const calls=[];
  const context={nmpDetachCard:()=>calls.push('detach'),renderNextMatchStripInner:()=>calls.push('inner'),nmpPlaceCard:()=>calls.push('place'),renderCupHeroPanel:mode=>calls.push('cup:'+mode),nmcPlaceLiveBar:()=>calls.push('live-place'),renderPromoRaceStrip:()=>calls.push('promo')};
  runInNewContext(functionSource('renderNextMatchStrip')+';renderNextMatchStrip(true);',context);
  assert.deepEqual(calls,['place','cup:reuse','live-place','promo']);
  calls.length=0;
  runInNewContext('renderNextMatchStrip(false);',context);
  assert.deepEqual(calls,['detach','inner','place','cup:undefined','live-place','promo']);
});

test('B3 ranking remains fresh on subsequent calls and optional input avoids a second calculation',()=>{
  let count=0;
  let name='old';
  const context={getRankedTeams:()=>{count++;return [{nameEn:name,nameKo:'우리'}]},isMyTeamName:(_en,ko)=>ko==='우리'};
  runInNewContext(functionSource('getMyRankedTeam'),context);
  assert.equal(context.getMyRankedTeam().team.nameEn,'old');
  name='new';
  assert.equal(context.getMyRankedTeam().team.nameEn,'new');
  assert.equal(context.getMyRankedTeam([{nameEn:'provided',nameKo:'우리'}]).team.nameEn,'provided');
  assert.equal(count,2);
  assert.equal(context.getMyRankedTeam([]),null);
});

test('B4 preserves the actual error callback and existing registration checks',()=>{
  const start='function attachImageFallback() {';
  const i=original.indexOf(start),j=original.indexOf('\n  }',i);
  const before=original.slice(i,j+4);
  assert.equal(functionSource('attachImageFallback').replace('img:not([data-fallback-listener-added]),img[data-fallback-listener-added=""]','img'),before);
});

test('B5 preserves the original countdown implementation exactly',()=>{
  const name='function updateAllNextMatchCountdowns(';
  const i=original.indexOf(name),j=original.indexOf('\n  }',i);
  assert.ok(i>=0&&j>i);
  assert.equal(functionSource('updateAllNextMatchCountdowns'),original.slice(i,j+4));
});
test('B5 language attributes skip only identical values and retain theme synchronization',()=>{
  let writes=0,themes=0;
  const make=(key,current,next)=>({
    value:current,get title(){return this.value},set title(v){writes++;this.value=v},
    getAttribute(name){return name.startsWith('data-')?next:this.value},
    setAttribute(name,v){assert.equal(name,key);writes++;this.value=v}
  });
  const title=make('title','old','new'),aria=make('aria-label','same','same'),alt=make('alt','old','new');
  const ctx={isKorean:true,document:{querySelectorAll:s=>s.includes('data-title')?[title]:s.includes('data-aria')?[aria]:[alt]},applyTheme:()=>themes++,isDarkTheme:()=>false};
  runInNewContext(functionSource('applyAttrLang'),ctx);
  ctx.applyAttrLang();
  assert.equal(writes,2);
  assert.equal(title.value,'new');assert.equal(alt.value,'new');assert.equal(aria.value,'same');
  ctx.applyAttrLang();
  assert.equal(writes,2);assert.equal(themes,2);
});
test('transforms fail closed on unexpected source',()=>assert.throws(()=>optimizeStartupDom('invalid')));


test('head-to-head fixture collection is skipped only for distinct finite ranking keys',()=>{
  const data=readFileSync('data.js','utf8');
  const rank=data.match(/^function rankByTiebreakers\(rows, matches, acc\) \{[\s\S]*?^\}/m)[0];
  const i=original.indexOf('function getRankedTeams('),j=original.indexOf('\n  }',i);
  const baseline=original.slice(i,j+4);
  const candidate=functionSource('getRankedTeams');
  const team=(nameEn,won,drawn,goalsFor,goalsAgainst)=>({nameEn,won,drawn,goalsFor,goalsAgainst});
  const fixtures=[{homeEn:'Z',awayEn:'A',homeScore:1,awayScore:0}];
  function evaluate(fn,rows,filter){
    let calls=0;
    const ctx={leagueData:rows,currentRankFilter:'all',computeFormStandings:()=>rows,
      computeLocationStandings:()=>rows,getLeagueMatchesForTiebreak:()=>{calls++;return fixtures}};
    const result=runInNewContext(rank+'\n'+fn+'\ngetRankedTeams('+JSON.stringify(filter)+')',ctx);
    return {rows:JSON.stringify(result),calls};
  }
  const distinct=[team('Z',2,0,5,1),team('A',2,0,4,0),team('B',1,3,6,4)];
  const tied=[team('A',2,0,5,1),team('Z',2,0,5,1),team('B',1,3,6,4)];
  const uncertain=[team('A',1,0,NaN,0),team('Z',2,0,5,1)];
  for(const filter of ['all','home','away','form']){
    for(const [rows,expected] of [[distinct,0],[tied,1],[uncertain,1],[[],0]]){
      const before=evaluate(baseline,rows,filter),after=evaluate(candidate,rows,filter);
      assert.equal(after.rows,before.rows,filter);
      assert.equal(after.calls,expected,filter);
    }
  }
  assert.equal(JSON.parse(evaluate(candidate,tied,'all').rows)[0].nameEn,'Z');
});
