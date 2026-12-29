import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import postcss from 'postcss';
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {compactShippedStyles,cssSignature,minifyJs,minifyCss,minifyPagesAssets,JS_FILES,CSS_FILES} from './minify-pages-assets.mjs';

test('compact Pages data preserves results, standings, lazy stats and seeded forecasts', async () => {
  const {deferOptionalStats, splitOptionalData} = await import('./deferred-stats.mjs');
  const {stampPredictionData} = await import('./prediction-cache-coherence.mjs');
  const {createHash} = await import('node:crypto');
  const {gzipSync} = await import('node:zlib');
  const read = name => readFileSync(new URL('../' + name, import.meta.url), 'utf8');
  const prepared = deferOptionalStats(read('data.js'), read('app.js'));
  const {data} = splitOptionalData(prepared.data);
  const compact = await minifyJs(data);
  const shipped = stampPredictionData(compact);
  assert.ok(gzipSync(shipped.data).length < gzipSync(data).length);
  const revision = createHash('sha256').update(compact).digest('hex');
  const compare = script => vm.runInNewContext(script + `
    JSON.stringify({
      leagueData, scheduledRounds, roundsData, cups: getCups(),
      matches: collectPlayedMatches(), issues: validateSiteData(),
      goals: getDeferred_multiGoalGamesData(), assists: getDeferred_assistsByPositionData(),
      fixtures: generateRemainingFixtures(collectPlayedMatches()),
      forecast: runMonteCarloSimulation(50, null, 1229)
    })`, {}, {timeout: 10000});
  assert.equal(vm.runInNewContext(shipped.data + '\nUTD_DATA_CACHE_REVISION'), revision);
  assert.equal(compare(shipped.data), compare(data));
});

test('classic-script globals and behavior survive minification',async()=>{
 const source='// comment\nconst leagueName = "NRFA";\nfunction showView(name) { return leagueName + ":" + name; }\nwindow.openMatch = showView;';
 const result=await minifyJs(source);
 const ctx={window:{}};
 vm.createContext(ctx);
 vm.runInContext(result,ctx);
 assert.equal(ctx.window.openMatch('home'),'NRFA:home');
 assert.equal(vm.runInContext('leagueName',ctx),'NRFA');
 assert.equal(vm.runInContext('showView("cup")',ctx),'NRFA:cup');
 assert.ok(result.length<source.length);
});
test('CSS cascade order, custom property tokens and declarations survive',async()=>{
 const source='/* comment */\n.a { --gap: 1px 2px; width: calc(100% - 2px); color: red; }\n@media (min-width: 800px) { .a { color: blue; } }\n.a { color: green; }';
 const result=await minifyCss(source);
 const signature=css=>{const nodes=[];postcss.parse(css).walk(n=>{if(n.type==='rule')nodes.push(['rule',n.selector]);if(n.type==='atrule')nodes.push(['at',n.name,n.params]);if(n.type==='decl')nodes.push(['decl',n.prop,n.value,!!n.important]);});return nodes;};
 assert.deepEqual(signature(result),signature(source));
 assert.ok(result.length<source.length);
});
test('deployment-only minification preserves data and does not increase gzip bytes',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'utd-minify-'));
 try{
  for(const file of [...JS_FILES,...CSS_FILES,'data.js'])writeFileSync(join(dir,file),readFileSync(file));
  const before=readFileSync(join(dir,'data.js'));
  const results=await minifyPagesAssets(dir,{compactStyles:true});
  assert.equal(results.length,JS_FILES.length+CSS_FILES.length);
  assert.ok(results.find(r=>r.file==='lang-ny.js')?.applied,'language asset must shrink');
  assert.ok(results.some(r=>r.applied),'expected at least one smaller asset');
  for(const r of results){assert.ok(r.after<=r.before);assert.ok(r.gzipAfter<=r.gzipBefore);}
  for(const file of JS_FILES)new vm.Script(readFileSync(join(dir,file),'utf8'));
  for(const file of CSS_FILES)postcss.parse(readFileSync(join(dir,file),'utf8'));
  assert.deepEqual(readFileSync(join(dir,'data.js')),before);
 }finally{rmSync(dir,{recursive:true,force:true});}
});

test('shipped CSS keeps required comments, token boundaries and literal text',async()=>{
  const css=`/*! keep */ /* Copyright (c) club */ /* @license MIT */ /*# sourceMappingURL=style.map */
  /* 개발 설명 */
  @media(min-width: 700px) { /* nested explanation */
    .a/**/.b { /* layout explanation */ --raw: a/**/b; content: "/* literal */"; color: red!important }
    .a/**/.b { color: blue }
  }`;
  const formatted=await minifyCss(css);
  assert.ok(formatted.includes('개발 설명'));
  const result=compactShippedStyles(formatted);
  for(const entry of ['/*! keep */','Copyright (c) club','@license MIT','sourceMappingURL=style.map','"/* literal */"','a/**/b','.a/**/.b'])assert.ok(result.includes(entry),entry);
  assert.doesNotMatch(result,/개발 설명|nested explanation|layout explanation/);
  const expected=formatted.replace('/* 개발 설명 */','').replace('/* nested explanation */','').replace('/* layout explanation */','');
  assert.equal(cssSignature(result),cssSignature(expected));
  assert.equal(compactShippedStyles(result),result);
});

test('all rules and declarations in the actual main sheet survive the deployment pass',async()=>{
  const formatted=await minifyCss(readFileSync('style.css','utf8'));
  const result=compactShippedStyles(formatted);
  const withoutComments=css=>{
    const tree=postcss.parse(css);
    tree.walkComments(c=>c.remove());
    return cssSignature(tree.toString());
  };
  assert.equal(withoutComments(result),withoutComments(formatted));
  assert.ok(Buffer.byteLength(result)<Buffer.byteLength(formatted));
});


test('Chichewa dictionary, rule ordering and non-Chichewa boot behavior survive minification',async()=>{
 const source=readFileSync('lang-ny.js','utf8'), minified=await minifyJs(source);
 function boot(code,lang){
  const listeners=[], attributes=[];
  const context={
   window:{}, location:{search:'?lang='+lang}, URLSearchParams,
   document:{readyState:'loading',querySelectorAll:()=>[],
    addEventListener:(name,fn,capture)=>listeners.push([name,!!capture]),
    documentElement:{setAttribute:(k,v)=>attributes.push([k,v])}}
  };
  vm.runInNewContext(code,context);
  const w=context.window;
  return JSON.stringify({listeners,attributes,active:w.IS_CHICHEWA,
   dict:w.NY_DICT,patterns:w.NY_PATTERNS?.map(([re,replacement])=>[re.source,re.flags,typeof replacement]),
   translations:w.NY_T&&['Week 21','2 wins','3 pts','Round 22','  2 goals  '].map(w.NY_T)});
 }
 for(const lang of ['ko','en','ny','chichewa'])assert.equal(boot(minified,lang),boot(source,lang),lang);
});
