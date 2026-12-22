import {execFileSync} from 'node:child_process';
import {writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {minify} from 'terser';
import postcss from 'postcss';

const allowed=new Set(['roundsData','scheduledRounds','cupTournaments','squadData']);
const scopedAppFunctions=new Set(['renderSquadView','squadTableRowHtml','renderDesktopPlayerProfile','openSquadPlayerModal','nmpPredictLineup','nmpLineupHtml']);
// Deliberately exclude shared home rendering, match selection and live code.
const cupBarAppFunctions=new Set(['nmcMobileOpponentShort','nmcMobileCupNameHtml','nmcMobileCupBlock']);
const appScope=name=>scopedAppFunctions.has(name)?'squad':cupBarAppFunctions.has(name)?'cup-bar':null;
const knownScopes=new Set(['league','cup','squad','cup-bar']);
const mobileCupBarBase='#nmCupPanel.nmc:not(.nmc-live-feed) > .nmc-sec';
const narrowSelectors=[
 '#nmCupPanel.nmc:not(.nmc-live-feed):not([hidden])',mobileCupBarBase,
 ...['.nmc-head','.nmc-tag','.nmc-body','.nmc-stage','.nmc-state-mobile','.nmc-next-fixture','.nmc-next b','.nmc-next .nmc-opp','.nmc-opp-full','.nmc-opp-short','.nmc-vs','.nmc-btn','.nmc-btn::before','.nmc-tag-suffix'].map(s=>mobileCupBarBase+' '+s)
];
const cupBarCssKeys=new Set([
 'root|#nmCupPanel .nmc-sec .nmc-opp-short',
 ...['(max-width: 720px)','(max-width: 359px)'].flatMap(m=>narrowSelectors.map(s=>m+'|'+s))
]);
const cupBarCssProperties=new Set(['display','flex','flex-flow','flex-direction','flex-wrap','align-items','justify-content','gap','column-gap','row-gap','min-width','max-width','width','min-height','max-height','height','padding','padding-inline','padding-left','padding-right','margin','margin-left','margin-right','font-size','font-weight','line-height','white-space','overflow','overflow-x','overflow-y','text-overflow','text-align','content']);
const fields=new Set(['homeScore','awayScore','kickoffDate','kickoffTime','date','time','postponed','forfeit','cancelled','canceled','status','winnerSide','pso','scorersHome','scorersAway','chizumuluScorers','venueKo','venueEn','pendingResult','changed']);
const full=reason=>({version:2,mode:'full',reason,scopes:[],fixtures:[],players:[],appFunctions:[]});
const scoped=(scopes,fixtures,players,appFunctions=[],cssRules=[])=>({version:2,mode:'scoped',reason:'verified feature-local changes',scopes:[...new Set(scopes)].sort(),fixtures,players,appFunctions,cssRules});
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function literal(n){
 if(!n)throw Error('missing literal');
 switch(n.TYPE){
  case 'String':case 'Number':return n.value;
  case 'True':return true;
  case 'False':return false;
  case 'Null':return null;
  case 'UnaryPrefix':if(['-','+'].includes(n.operator)&&n.expression.TYPE==='Number')return n.operator==='-'?-n.expression.value:n.expression.value;break;
  case 'Array':return n.elements.map(literal);
  case 'Object':{
   const obj=Object.create(null);
   for(const p of n.properties){
    if(p.TYPE!=='ObjectKeyVal'||typeof p.key!=='string'||['__proto__','constructor','prototype'].includes(p.key)||Object.hasOwn(obj,p.key))throw Error('unsupported object property');
    obj[p.key]=literal(p.value);
   }
   return obj;
  }
 }
 throw Error('nonliteral '+n.TYPE);
}
async function extract(source){
 const {ast}=await minify(source,{compress:false,mangle:false,format:{ast:true,code:false}});
 const parts=[];
 for(const statement of ast.body){
  if(statement.TYPE!=='Const'||statement.definitions.length!==1)continue;
  const def=statement.definitions[0],name=def.name.name;
  if(!allowed.has(name))continue;
  const v=def.value,start=v?.start?.pos,end=v?.end?.pos+1;
  if(!Number.isInteger(start)||!Number.isInteger(end)||start>=end||!['{','['].includes(source[start])||!['}',']'].includes(source[end-1]))throw Error('invalid literal range');
  parts.push({name,start,end,raw:source.slice(start,end),node:v});
 }
 if(parts.length!==allowed.size||new Set(parts.map(x=>x.name)).size!==allowed.size)throw Error('fixture declarations missing or duplicated');
 let masked=source;
 for(const p of [...parts].sort((a,b)=>b.start-a.start))masked=masked.slice(0,p.start)+'<fixture:'+p.name+'>'+masked.slice(p.end);
 return {masked,parts:Object.fromEntries(parts.map(p=>[p.name,p]))};
}
function changeRecord(a,b,context,out){
 if(equal(a,b))return;
 if(!a||!b||typeof a!=='object'||typeof b!=='object'||Array.isArray(a)||Array.isArray(b))throw Error('fixture shape change');
 for(const k of new Set([...Object.keys(a),...Object.keys(b)]))if(!equal(a[k],b[k])&&!fields.has(k))throw Error('unclassified fixture field '+k);
 if(context.kind==='league'&&(!b.fixtureId||b.movedToWeek||b.byeKo||b.byeEn||!b.homeEn||!b.awayEn))throw Error('nonactive league fixture');
 if(context.kind==='cup'&&(!b.id||!b.home||!b.away))throw Error('unresolved cup fixture');
 out.push({...context,id:context.kind==='cup'?b.id:b.fixtureId,record:b});
}
function leagueChanges(a,b,source,out){
 if(!equal(Object.keys(a),Object.keys(b)))throw Error('round structure change');
 for(const key of Object.keys(a)){
  const x=a[key],y=b[key];
  if(!Array.isArray(x)||!Array.isArray(y)||x.length!==y.length)throw Error('round size change');
  for(let i=0;i<x.length;i++)changeRecord(x[i],y[i],{kind:'league',source,round:key},out);
 }
}
function cupChanges(a,b,out){
 if(!Array.isArray(a)||!Array.isArray(b)||a.length!==b.length)throw Error('cup structure change');
 for(let i=0;i<a.length;i++){
  const {rounds:ar,updatedAt:au,status:as,...am}=a[i];
  const {rounds:br,updatedAt:bu,status:bs,...bm}=b[i];
  if(!equal(am,bm)||!Array.isArray(ar)||!Array.isArray(br)||ar.length!==br.length)throw Error('cup metadata or round structure change');
  for(let j=0;j<ar.length;j++){
   const {matches:x,...xm}=ar[j],{matches:y,...ym}=br[j];
   if(!equal(xm,ym))throw Error('cup round metadata change');
   if(equal(x,y))continue;
   if(!Array.isArray(x)||!Array.isArray(y)||x.length!==y.length)throw Error('cup fixture count change');
   for(let k=0;k<x.length;k++)changeRecord(x[k],y[k],{kind:'cup',cup:b[i].id,roundIndex:j},out);
  }
 }
}
function playerChanges(a,b,out){
 if(!Array.isArray(a)||!Array.isArray(b)||a.length!==b.length)throw Error('squad structure change');
 for(let i=0;i<a.length;i++){
  const old=a[i],now=b[i];
  if(equal(old,now))continue;
  if(!old||!now||!Number.isInteger(now.number)||old.number!==now.number||!now.nameEn||old.nameEn!==now.nameEn)throw Error('unidentified squad player');
  const {isInjured:was,...previous}=old,{isInjured:is,...current}=now;
  if(!equal(previous,current)||![undefined,true,false].includes(was)||![undefined,true,false].includes(is)||!!was===!!is)throw Error('unclassified squad change');
  if(b.filter(p=>p?.number===now.number).length!==1)throw Error('ambiguous squad number');
  out.push({number:now.number,nameEn:now.nameEn,injured:!!is});
 }
}
export async function classify(before,after){
 try{
  const a=await extract(before),b=await extract(after);
  if(a.masked!==b.masked)return full('shared code or other declarations changed');
  const fixtures=[],players=[];
  for(const name of allowed){
   if(a.parts[name].raw===b.parts[name].raw)continue;
   const old=literal(a.parts[name].node),now=literal(b.parts[name].node);
   if(name==='cupTournaments')cupChanges(old,now,fixtures);
   else if(name==='squadData')playerChanges(old,now,players);
   else leagueChanges(old,now,name,fixtures);
  }
  if((!fixtures.length&&!players.length)||fixtures.length>12||players.length>8)return full('no semantic supported change or large change');
  const keys=fixtures.map(f=>[f.kind,f.cup||'',f.id].join(':'));
  if(new Set(keys).size!==keys.length)return full('ambiguous changed fixture');
  // A league fixture may be shadowed by another declaration; do not select it.
  if(fixtures.some(f=>f.kind==='league')){
   const played=literal(b.parts.roundsData.node),scheduled=literal(b.parts.scheduledRounds.node);
   for(const f of fixtures.filter(f=>f.kind==='league')){
    const other=f.source==='roundsData'?scheduled:played;
    if(f.source==='scheduledRounds'&&Object.hasOwn(played,f.round))return full('scheduled round shadowed');
    const count=[played,scheduled].flatMap(x=>Object.values(x).flat()).filter(m=>m?.fixtureId===f.id&&!m.movedToWeek).length;
    if(count!==1||Object.values(other).flat().some(m=>m?.fixtureId===f.id&&!m.movedToWeek))return full('ambiguous active league record');
   }
  }
  return scoped([...fixtures.map(f=>f.kind),...(players.length?['squad']:[])],fixtures,players);
 }catch(e){return full('classification fallback: '+String(e.message).slice(0,200));}
}
// Mask only known top-level declarations. A changed signature, duplicate,
// missing function, comment/marker outside the functions or any other code
// forces the full suite. Do not infer locality from filenames or PR titles.
async function appParts(source){
 const {ast}=await minify(source,{compress:false,mangle:false,format:{ast:true,code:false}});
 const functions=new Map(),parts=[];
 for(const node of ast.body){
  if(node.TYPE!=='Defun'||!appScope(node.name?.name))continue;
  const name=node.name.name;
  if(functions.has(name))throw Error('duplicate scoped app function');
  const start=node.start?.pos,end=node.end?.pos+1;
  if(!Number.isInteger(start)||!Number.isInteger(end)||source[end-1]!=='}')throw Error('invalid app function range');
  const raw=source.slice(start,end);
  // Restrict signatures to unchanged plain argument declarations.
  if(node.argnames.some(arg=>arg.TYPE!=='SymbolFunarg'))throw Error('unsupported scoped function arguments');
  const signature={name,args:node.argnames.map(arg=>arg.name),async:!!node.async,generator:!!node.generator};
  functions.set(name,{raw,signature});parts.push({name,start,end});
 }
 let masked=source;
 for(const p of parts.sort((a,b)=>b.start-a.start))masked=masked.slice(0,p.start)+'<function:'+p.name+'>'+masked.slice(p.end);
 return {masked,functions};
}
export async function classifyApp(before,after){
 try{
  const a=await appParts(before),b=await appParts(after);
  if(a.masked!==b.masked||a.functions.size!==b.functions.size)return full('shared or unknown app code changed');
  const changed=[];
  for(const [name,old] of a.functions){
   const now=b.functions.get(name);
   if(!now||!equal(old.signature,now.signature))return full('app function signature changed');
   if(old.raw!==now.raw)changed.push(name);
  }
  if(!changed.length)return full('no classified app function change');
  const scopes=[...new Set(changed.map(appScope))];
  if(scopes.length!==1)return full('mixed app feature changes');
  return scoped(scopes,[],[],changed);
 }catch(e){return full('app classification fallback: '+String(e.message).slice(0,160));}
}
// Mask only existing, precisely allowlisted rule bodies. PostCSS proves
// that declarations cannot escape the phone-only cup panel; selectors,
// media queries and everything outside the bodies must remain byte-identical.
function cupBarCssParts(source){
 const root=postcss.parse(source),parts=new Map();
 root.walkRules(rule=>{
  const parent=rule.parent;
  const context=parent.type==='root'?'root':parent.type==='atrule'&&parent.name==='media'&&parent.parent.type==='root'?parent.params:'';
  const key=context+'|'+rule.selector.trim();
  if(!cupBarCssKeys.has(key))return;
  if(parts.has(key))throw Error('duplicate cup bar CSS rule');
  if(!rule.nodes.every(n=>n.type==='decl'&&cupBarCssProperties.has(n.prop)&&!n.important&&!/[{}@;]|\b(?:url|expression)\s*\(/i.test(n.value)))return;
  const start=rule.source.start.offset,end=rule.source.end.offset,segment=source.slice(start,end);
  const open=segment.indexOf('{');
  if(!Number.isInteger(start)||!Number.isInteger(end)||open<0||!segment.endsWith('}'))throw Error('invalid CSS range');
  parts.set(key,{start:start+open+1,end:end-1,raw:source.slice(start+open+1,end-1)});
 });
 let masked=source;
 for(const [key,r] of [...parts].sort((a,b)=>b[1].start-a[1].start))masked=masked.slice(0,r.start)+'<cup-bar-rule:'+key+'>'+masked.slice(r.end);
 return {masked,parts};
}
export function classifyCupBarCss(before,after){
 try{
  const a=cupBarCssParts(before),b=cupBarCssParts(after);
  if(a.masked!==b.masked||a.parts.size!==b.parts.size)return full('shared, new or unverified CSS change');
  const changed=[...a.parts].filter(([k,v])=>b.parts.has(k)&&v.raw!==b.parts.get(k).raw).map(([k])=>k);
  if(!changed.length)return full('no classified cup bar CSS change');
  return scoped(['cup-bar'],[],[],[],changed);
 }catch(e){return full('CSS classification fallback: '+String(e.message).slice(0,160));}
}
// The derived cup snapshot is safe only if every modified leaf belongs to an
// already verified cup fixture and matches the approved source field value.
export function snapshotMatchesPlan(before,after,fixtures){
 try{
  const byId=new Map(fixtures.filter(f=>f.kind==='cup').map(f=>[f.id,f.record]));
  let changed=0;
  function scan(a,b){
   if(equal(a,b))return;
   if(Array.isArray(a)&&Array.isArray(b)){
    if(a.length!==b.length)throw Error('snapshot array changed');
    for(let i=0;i<a.length;i++)scan(a[i],b[i]);
    return;
   }
   if(!a||!b||typeof a!=='object'||typeof b!=='object'||Array.isArray(a)||Array.isArray(b))throw Error('snapshot unknown change');
   if(typeof a.id==='string'&&a.id===b.id&&byId.has(a.id)&&a.home===b.home&&a.away===b.away){
    const expected=byId.get(a.id);
    if(expected.home!==b.home||expected.away!==b.away)throw Error('snapshot team mismatch');
    for(const k of new Set([...Object.keys(a),...Object.keys(b)])){
     if(equal(a[k],b[k]))continue;
     if(!fields.has(k)||!equal(b[k],expected[k]))throw Error('snapshot field differs from source '+k);
     changed++;
    }
    return;
   }
   if(!equal(Object.keys(a),Object.keys(b)))throw Error('snapshot structure changed');
   for(const k of Object.keys(a))scan(a[k],b[k]);
  }
  scan(JSON.parse(before),JSON.parse(after));
  return changed>0;
 }catch{return false;}
}
export function validScopedPlan(plan){
 return plan?.version===2&&plan.mode==='scoped'&&Array.isArray(plan.scopes)&&plan.scopes.length>0&&
  new Set(plan.scopes).size===plan.scopes.length&&plan.scopes.every(x=>knownScopes.has(x))&&
  Array.isArray(plan.fixtures)&&Array.isArray(plan.players)&&Array.isArray(plan.appFunctions)&&
  plan.fixtures.every(f=>['league','cup'].includes(f.kind)&&plan.scopes.includes(f.kind)&&typeof f.id==='string'&&f.record)&&
  plan.players.every(p=>plan.scopes.includes('squad')&&Number.isInteger(p.number)&&typeof p.nameEn==='string'&&typeof p.injured==='boolean')&&
  plan.appFunctions.every(f=>!!appScope(f)&&plan.scopes.includes(appScope(f)))&&
  Array.isArray(plan.cssRules??[])&&(plan.cssRules??[]).every(k=>plan.scopes.includes('cup-bar')&&cupBarCssKeys.has(k))&&
  (!plan.scopes.includes('cup-bar')||plan.scopes.length===1)&&
  plan.scopes.every(x=>x==='squad'?plan.players.length||plan.appFunctions.some(f=>appScope(f)==='squad'):
   x==='cup-bar'?!!(plan.cssRules?.length||plan.appFunctions.some(f=>appScope(f)==='cup-bar')):plan.fixtures.some(f=>f.kind===x));
}
export function skipReason(name,plan){
 if(!validScopedPlan(plan))return '';
 const has=x=>plan.scopes.includes(x),league=has('league'),cup=has('cup'),squad=has('squad');
 // Cup-bar-only edits keep the whole home/cup/live/notification/navigation
 // surface. Skip only explicitly independent isolated feature checks, plus
 // duplicate settings/league widths that retain representative coverage.
 if(has('cup-bar')){
  const independent=new Set([
   'standings export loads only on demand, retries failed asset and downloads PNG',
   'season comparison loads only on compare tab, retries, and supports direct route',
   'head-to-head actual UI: Mafu, all opponents, and 105 league pairs',
   'standalone desktop player profile navigation, records and mobile compatibility',
   'player modals load on demand, retry, preserve competition and cancel stale loads',
   'archive view module loads separately from comparison data and retries deep links',
   'venue map module is optional and retries without affecting travel tab'
  ]);
  if(independent.has(name))return 'independent isolated feature; verified cup bar UI scope';
  if(/^League fixture alignment (390 ko|820 en|1440 ko|1440 en)$/.test(name)&&!/(390 ko|1440 en)$/.test(name))return 'representative league widths retained; cup bar UI scope';
  if(/^Personal Experience More (320|390|430|768) (ko|en|ny)$/.test(name)){
   const keep=new Set(['320 ko','320 ny','390 ko','390 en','430 en','768 ny','768 ko','768 en']);
   if(!keep.has(name.slice('Personal Experience More '.length)))return 'representative settings widths retained; cup bar UI scope';
  }
  return '';
 }
 const localDataOnly=plan.appFunctions.length===0;
 const ourFixture=plan.fixtures.some(f=>[f.record.homeEn,f.record.awayEn,f.record.home,f.record.away].includes('Chizumulu United FC'));
 // Preserve the entire dependent PC/mobile navigation chain, JS runtime
 // checks, startup, active fixture/prediction and SEO checks by default.
 // Unknown/new test names are NEVER implicitly skipped.
 const independent=new Set([
  'match alert onboarding only in standalone mode and waits for existing modal',
  'accessibility overlay batching preserves inert and focus',
  'automatic notices wait, preserve order and acknowledge once',
  'external scripts slow or unavailable do not block home and Clarity queues commands',
  'venue map module is optional and retries without affecting travel tab'
 ]);
 if(localDataOnly&&independent.has(name))return 'independent feature; verified data-only change';
 const defaultOff=/^Personal Experience More (320|390|430|768) (ko|en|ny)$/.test(name);
 if(defaultOff){
  const keep=new Set(['320 ko','320 ny','390 ko','390 en','430 en','768 ny','768 ko','768 en']);
  if(!keep.has(name.slice('Personal Experience More '.length)))return 'repeated default-off settings matrix; all five special states retained';
 }
 // Cup result changes can affect the lifecycle indicator, so retain the
 // complete language/width header matrix for cups.
 if(!cup&&/^Editorial header (320|360|390|412|430|768|880) (ko|en|ny)$/.test(name)){
  const width=Number(name.split(' ')[2]);
  if(![320,390,768,880].includes(width))return 'representative header widths retained for non-cup scope';
 }
 if(!cup&&name==='Editorial cup lifecycle isolated fixtures')return 'cup lifecycle independent of verified non-cup changes';
 if(!league&&/^League fixture alignment (390 ko|820 en|1440 ko|1440 en)$/.test(name)&&!/(390 ko|1440 en)$/.test(name))return 'representative league fixture widths retained';
 if(!league&&!cup&&/^Linked fixture summary (320|390|1440) (ko|en)$/.test(name)&&!/(390 ko|1440 en)$/.test(name))return 'representative linked fixture summaries retained for squad scope';
 if(!league&&!cup&&/^Next fixture competition notch (320|390|1440) (ko|en)$/.test(name)&&!/(390 ko|1440 en)$/.test(name))return 'representative next-fixture notches retained for squad scope';
 if(!cup&&/^Cup fixture summary (320|390|1440) (ko|en)$/.test(name)&&!/(390 ko|1440 en)$/.test(name))return 'representative cup summaries retained for non-cup scope';
 if(!cup&&/^cup-summary-(390|1280|1440)-(ko|en) compact names, unchanged crests and aligned cards$/.test(name)&&!/^cup-summary-(390-ko|1440-en) /.test(name))return 'representative home cup summaries retained';
 if(!cup&&/^Mmbelwa event info and KRW prize (390|1440) (ko|en)$/.test(name)&&!/(390 ko|1440 en)$/.test(name))return 'representative static prize cards retained';
 if(!cup&&!league&&/^Mmbelwa rank labels (390|1440) (ko|en)$/.test(name)&&!/(390 ko|1440 en)$/.test(name))return 'representative rank labels retained for squad scope';
 if(!cup&&name==='Open published cup detail on desktop and mobile in Korean and English')return 'unchanged cup structure; core FA Cup and representative summary checks retained';
 if(!league&&name==='standings export loads only on demand, retries failed asset and downloads PNG')return 'unchanged league standings export';
 if(!league&&name==='season comparison loads only on compare tab, retries, and supports direct route')return 'unchanged league season comparison';
 if(!league&&!cup&&name==='head-to-head actual UI: Mafu, all opponents, and 105 league pairs')return 'unchanged fixtures for squad scope';
 if(!squad&&!ourFixture&&name==='standalone desktop player profile navigation, records and mobile compatibility')return 'no squad or own-club fixture change; core squad navigation retained';
 if(!squad&&!ourFixture&&name==='player modals load on demand, retry, preserve competition and cancel stale loads')return 'no squad or own-club fixture change';
 if(localDataOnly&&name==='archive view module loads separately from comparison data and retries deep links')return 'unchanged archived seasons';
 if(localDataOnly&&/^Friendly detail actual click (390|1440)$/.test(name))return 'unchanged friendly fixture and implementation';
 return '';
}
export async function planFromGit(base,head,cwd=process.cwd()){
 const git=(...args)=>execFileSync('git',args,{cwd,encoding:'utf8',maxBuffer:20*1024*1024});
 try{
  if(!/^[0-9a-f]{40}$/.test(base)||!/^[0-9a-f]{40}$/.test(head)||git('rev-parse','HEAD').trim()!==head)return full('untrusted or missing comparison refs');
  git('merge-base','--is-ancestor',base,head);
  const changes=git('diff','--no-ext-diff','--no-renames','--name-status','-z',base,head).split('\0').filter(Boolean);
  const paths=[];
  for(let i=0;i<changes.length;i+=2){
   if(changes[i]!=='M'||!['data.js','app.js','style.css','automation/cup-sync/cup-snapshot.json'].includes(changes[i+1]))return full('mixed, unknown, or shared changes');
   paths.push(changes[i+1]);
  }
  if(!paths.length||new Set(paths).size!==paths.length)return full('ambiguous or empty diff');
  const read=path=>[git('show',base+':'+path),git('show',head+':'+path)];
  const data=paths.includes('data.js')?await classify(...read('data.js')):null;
  if(data&&!validScopedPlan(data))return data;
  const app=paths.includes('app.js')?await classifyApp(...read('app.js')):null;
  if(app&&!validScopedPlan(app))return app;
  const css=paths.includes('style.css')?classifyCupBarCss(...read('style.css')):null;
  if(css&&!validScopedPlan(css))return css;
  if(css||app?.scopes.includes('cup-bar')){
   if(data||paths.includes('automation/cup-sync/cup-snapshot.json')||(app&&!app.scopes.includes('cup-bar')))return full('mixed cup bar and other changes');
   return scoped(['cup-bar'],[],[],app?.appFunctions||[],css?.cssRules||[]);
  }
  if(paths.includes('automation/cup-sync/cup-snapshot.json')&&(!data||!snapshotMatchesPlan(...read('automation/cup-sync/cup-snapshot.json'),data.fixtures)))return full('unverified derived cup snapshot');
  if(!data&&!app)return full('snapshot without source change');
  return scoped([...(data?.scopes||[]),...(app?.scopes||[])],data?.fixtures||[],data?.players||[],app?.appFunctions||[]);
 }catch(e){return full('git comparison unavailable: '+String(e.message).slice(0,120));}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const [base,head,file]=process.argv.slice(2);
 if(!file)throw Error('Usage: smoke-plan.mjs <base> <head> <output>');
 const plan=await planFromGit(base||'',head||'');
 writeFileSync(file,JSON.stringify(plan,null,2)+'\n');
 console.log('Smart Smoke 2.1: '+plan.mode+' / '+plan.reason+' / scopes='+plan.scopes.join(',')+' / '+plan.fixtures.length+' fixtures / '+plan.players.length+' players / '+plan.appFunctions.length+' app functions / '+(plan.cssRules?.length||0)+' CSS rules');
}
