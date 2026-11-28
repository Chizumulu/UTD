// Read-only production baseline. Never register a push subscription, mutate
// a user profile, or intercept production requests with a cache-disabling route.
import {chromium} from 'playwright';
import {createHash} from 'node:crypto';
import {mkdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
const [out='cache-audit-results']=process.argv.slice(2);
const root=new URL(process.env.CACHE_AUDIT_ROOT||'https://chizumulu.github.io/UTD/');
if(root.pathname!=='/UTD/'||!(root.origin==='https://chizumulu.github.io'||root.hostname==='127.0.0.1'))throw Error('Unsupported cache audit root');
mkdirSync(out,{recursive:true});
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
async function read(url, fresh=false){
 const r=await fetch(url,{signal:AbortSignal.timeout(30000),...(fresh?{cache:'no-store',headers:{'Cache-Control':'no-cache'}}:{})});
 if(!r.ok)throw Error('HTTP '+r.status+' '+url);
 const bytes=Buffer.from(await r.arrayBuffer());
 return {bytes,info:{url:r.url,status:r.status,bytes:bytes.length,sha256:sha(bytes),headers:Object.fromEntries(['cache-control','age','etag','last-modified','vary','content-encoding','expires'].map(k=>[k,r.headers.get(k)]))}};
}
async function publication(){
 const r=await read(new URL('publication.json?check='+Date.now(),root),true);
 const m=JSON.parse(r.bytes);
 if(!/^[0-9a-f]{40}$/.test(m.commit)||!/^[0-9a-f]{64}$/.test(m.dataSha256))throw Error('Invalid publication manifest');
 return m;
}
const result={startedAt:new Date().toISOString(),scope:'fresh isolated Chromium contexts, page-target network records, no push subscription',root:root.href,http:[],observations:[]};
let browser;
const rowErrors=errors=>errors.length>0;
try{
 result.publicationBefore=await publication();
 if(process.env.EXPECTED_PUBLICATION&&result.publicationBefore.commit!==process.env.EXPECTED_PUBLICATION)throw Error('Live publication does not match PR baseline: '+result.publicationBefore.commit);
 const page=await read(root,true);result.http.push(page.info);
 const html=page.bytes.toString('utf8');
 const assets=[...new Set([...html.matchAll(/(?:src|href)=["'](?:\.\/)?([\w.-]+\.(?:js|css)\?v=[a-f0-9]{16})["']/g)].map(m=>m[1]))];
 for(const name of assets){
  const r=await read(new URL(name,root));result.http.push(r.info);
  if(r.info.sha256.slice(0,16)!==new URL(name,root).searchParams.get('v'))throw Error('Asset version mismatch: '+name);
  if(name.startsWith('data.js?')){
   if(r.info.sha256!==result.publicationBefore.dataSha256)throw Error('Publication data checksum mismatch');
   const text=r.bytes.toString('utf8');
   const stamp=text.match(/^const UTD_DATA_CACHE_REVISION = "([a-f0-9]{64})";\n/);
   result.dataRevision=stamp?stamp[1]:null;
   if(stamp&&sha(text.slice(stamp[0].length))!==stamp[1])throw Error('Invalid prediction revision stamp');
  }
 }
 if(!['app.js','data.js','style.css'].every(name=>assets.some(x=>x.startsWith(name+'?'))))throw Error('Missing critical versioned assets');
 const worker=await read(new URL('OneSignalSDKWorker.js',root),true);result.http.push(worker.info);
 result.workerSource={hasFetchHandler:/addEventListener\s*\(\s*["']fetch["']|\.onfetch\s*=/.test(worker.bytes.toString()),hasPushHandler:/addEventListener\s*\(\s*["']push["']/.test(worker.bytes.toString())};
 if(result.workerSource.hasFetchHandler||!result.workerSource.hasPushHandler)throw Error('Push worker network policy changed');
 browser=await chromium.launch({executablePath:process.env.CHROME_PATH,args:['--no-sandbox','--disable-dev-shm-usage']});
 for(const device of ['mobile','desktop'])for(const workerEnabled of [false,true])for(let round=1;round<=2;round++){
  const mobile=device==='mobile';
  const ctx=await browser.newContext({viewport:mobile?{width:412,height:823}:{width:1350,height:940},isMobile:mobile,hasTouch:mobile,deviceScaleFactor:1,locale:'ko-KR',timezoneId:'Asia/Seoul',serviceWorkers:workerEnabled?'allow':'block'});
  try{
   const p=await ctx.newPage(),cdp=await ctx.newCDPSession(p);
   await cdp.send('Network.enable');
   // CDP blocking, not Playwright routing: leave HTTP cache enabled.
   await cdp.send('Network.setBlockedURLs',{urls:['*://*.google-analytics.com/*','*://*.googletagmanager.com/*','*://*.clarity.ms/*','*://utd-match-push.likey00700.workers.dev/*','*://api.chizumulu.net/*','*://api.open-meteo.com/*','*://myhits.vercel.app/*']});
   await cdp.send('Network.setCacheDisabled',{cacheDisabled:false});
   await cdp.send('Emulation.setCPUThrottlingRate',{rate:mobile?4:1});
   let phase='cold',requests=new Map(),errors=[];
   cdp.on('Network.requestWillBeSent',e=>{if(e.request.url.startsWith(root.href))requests.set(e.requestId,{url:e.request.url,type:e.type,phase,method:e.request.method});});
   cdp.on('Network.requestServedFromCache',e=>{const r=requests.get(e.requestId);if(r)r.cacheEvent=true});
   cdp.on('Network.responseReceived',e=>{const r=requests.get(e.requestId);if(r)Object.assign(r,{status:e.response.status,fromDiskCache:!!e.response.fromDiskCache,fromServiceWorker:!!e.response.fromServiceWorker,headers:Object.fromEntries(Object.entries(e.response.headers).filter(([k])=>/^(cache-control|age|etag|last-modified|content-encoding)$/i.test(k)))});});
   cdp.on('Network.loadingFinished',e=>{const r=requests.get(e.requestId);if(r)r.encodedDataLength=e.encodedDataLength;});
   cdp.on('Network.loadingFailed',e=>{const r=requests.get(e.requestId);if(r)r.failure=e.errorText;});
   p.on('pageerror',e=>errors.push(e.message));
   for(const visit of ['cold','warm']){
    phase=visit;requests=new Map();errors=[];
    await p.goto(new URL('?lang=ko',root).href,{waitUntil:'domcontentloaded',timeout:90000});
    await p.waitForFunction(()=>document.querySelector('#mainMiniTableBody')?.children.length>0,null,{timeout:30000});
    await p.waitForTimeout(3500);
    const metrics=await p.evaluate(()=>({
     versions:window.ASSET_VERSIONS,dataRevision:typeof UTD_DATA_CACHE_REVISION==='string'?UTD_DATA_CACHE_REVISION:null,controller:navigator.serviceWorker?.controller?.scriptURL||null,
     navigation:performance.getEntriesByType('navigation').map(e=>({domContentLoaded:e.domContentLoadedEventEnd,transferSize:e.transferSize,encodedBodySize:e.encodedBodySize})),
     paint:performance.getEntriesByType('paint').map(e=>({name:e.name,startTime:e.startTime})),
     resources:performance.getEntriesByType('resource').filter(e=>e.name.startsWith(location.origin+'/UTD/')).map(e=>({name:e.name,initiatorType:e.initiatorType,transferSize:e.transferSize,encodedBodySize:e.encodedBodySize,workerStart:e.workerStart}))
    }));
    const items=[...requests.values()];
    if(items.some(r=>r.method!=='GET'&&r.method!=='HEAD'))throw Error('Unexpected same-origin write request');
    if(rowErrors(errors))throw Error('Browser errors: '+errors.join('; '));
    if(metrics.versions?.data!==result.publicationBefore.dataSha256.slice(0,16))throw Error('Browser data version differs from pinned publication');
    if(metrics.dataRevision!==result.dataRevision)throw Error('Browser loaded data revision mismatch');
    const row={device,workerEnabled,round,visit,metrics,requests:items,errors:[...errors]};
    result.observations.push(row);
    console.log('Cache observation '+JSON.stringify({device,workerEnabled,round,visit,controller:metrics.controller,requests:items.length,cacheHits:items.filter(r=>r.cacheEvent||r.fromDiskCache).length,serviceWorkerResponses:items.filter(r=>r.fromServiceWorker).length,encodedBytes:items.reduce((n,r)=>n+(r.encodedDataLength||0),0),errors:row.errors}));
    if(visit==='cold'&&workerEnabled){
      // A disposable registration only. No notification permission request
      // and no PushManager.subscribe call.
      const controller=await p.evaluate(async()=>{
       await navigator.serviceWorker.register('/UTD/OneSignalSDKWorker.js',{scope:'/UTD/'});
       await Promise.race([navigator.serviceWorker.ready,new Promise((_,reject)=>setTimeout(()=>reject(Error('Worker activation timeout')),15000))]);
       return (await navigator.serviceWorker.getRegistration('/UTD/'))?.active?.scriptURL;
      });
      if(controller!==new URL('OneSignalSDKWorker.js',root).href)throw Error('Unexpected active worker');
    }
    if(visit==='cold')await p.goto('about:blank');
   }
   if(workerEnabled&& !result.observations.at(-1).metrics.controller)throw Error('Registered worker did not control warm visit');
  }finally{await ctx.close()}
 }
 result.publicationAfter=await publication();
 if(result.publicationBefore.commit!==result.publicationAfter.commit||result.publicationBefore.dataSha256!==result.publicationAfter.dataSha256)throw Error('Publication changed during measurement; discard baseline');
 if(result.observations.length!==16)throw Error('Incomplete cache observations');
 result.valid=true;
} catch(error){result.valid=false;result.error=String(error);throw error}
finally{
 if(browser)await browser.close();
 writeFileSync(join(out,'report.json'),JSON.stringify(result,null,2));
}
