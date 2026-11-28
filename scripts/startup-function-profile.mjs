// Diagnostic only. Instrument the exact served app.js in an isolated browser;
// never deploy the wrappers or include these observations in Lighthouse scores.
import {chromium} from 'playwright';
import {mkdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
const [out]=process.argv.slice(2);
if(!out)throw Error('Output required');
mkdirSync(out,{recursive:true});
const names=['renderNextMatchStrip','renderNextMatchStripInner','renderCupHeroPanel','nmpDetachCard','nmpPlaceCard','nmpMoveCardHome','renderPromoRaceStrip','renderMainMiniTable','renderHomeMatchCards','renderNextMatchPreviewCard','getRankedTeams','getMyRankedTeam','getMagicNumberContext','attachImageFallback','applyAttrLang','updateAllNextMatchCountdowns','applyNextMatchStripLive','startLeagueLiveTicker'];
const inject=`;(function(){
 const records=Object.create(null),stack=[];
 const names=${JSON.stringify(names)};
 const missing=[];
 for(const name of names){
   const fn=window[name];
   if(typeof fn!=='function'){missing.push(name);continue;}
   records[name]={count:0,inclusiveMs:0,selfMs:0,maxMs:0};
   window[name]=function(...args){
     const frame={child:0},start=performance.now();
     stack.push(frame);
     try{return Reflect.apply(fn,this,args);}
     finally{
       const ms=performance.now()-start;
       stack.pop();
       const r=records[name];r.count++;r.inclusiveMs+=ms;r.selfMs+=Math.max(0,ms-frame.child);r.maxMs=Math.max(r.maxMs,ms);
       if(stack.length)stack[stack.length-1].child+=ms;
     }
   };
 }
 window.__utdFunctionProfile={records,missing};
})();\n`;
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,args:['--no-sandbox','--disable-dev-shm-usage']});
const rows=[];
try{
 for(const profile of ['mobile','desktop'])for(let round=1;round<=3;round++)for(const arm of (round%2?['before','after']:['after','before'])){
  const mobile=profile==='mobile',port=arm==='before'?8081:8082;
  const ctx=await browser.newContext({viewport:mobile?{width:412,height:823}:{width:1350,height:940},deviceScaleFactor:mobile?1.75:1,isMobile:mobile,hasTouch:mobile,locale:'ko-KR',timezoneId:'Asia/Seoul',serviceWorkers:'block'});
  try{
   const page=await ctx.newPage(),cdp=await ctx.newCDPSession(page);
   let injected=0;
   await page.route('**/*',async route=>{
     const url=new URL(route.request().url());
     if(/(^|\.)(google-analytics\.com|googletagmanager\.com|clarity\.ms|onesignal\.com)$/.test(url.hostname)||['api.chizumulu.net','api.open-meteo.com','myhits.vercel.app','utd-match-push.likey00700.workers.dev'].includes(url.hostname))return route.abort();
     if(url.hostname==='127.0.0.1'&&url.pathname==='/UTD/app.js'){
       const response=await route.fetch();if(!response.ok())throw Error('Cannot fetch app.js');
       injected++;
       return route.fulfill({status:200,contentType:'text/javascript; charset=utf-8',body:inject+await response.text()});
     }
     return route.continue();
   });
   await page.addInitScript(()=>{
    const writes={},moves={},longTasks=[];
    const d=Object.getOwnPropertyDescriptor(Element.prototype,'innerHTML');
    Object.defineProperty(Element.prototype,'innerHTML',{...d,set(value){
      if(['nmCupPanel','nextMatchStrip','mainMiniTableBody','promoRaceStrip','nextMatchPreviewCard'].includes(this.id))writes[this.id]=(writes[this.id]||0)+1;
      return d.set.call(this,value);
    }});
    for(const key of ['appendChild','insertBefore']){
      const fn=Node.prototype[key];Node.prototype[key]=function(...args){
        if(args[0]?.id==='nextMatchPreviewCard')moves[key]=(moves[key]||0)+1;
        return Reflect.apply(fn,this,args);
      };
    }
    new PerformanceObserver(list=>{for(const e of list.getEntries())longTasks.push({start:e.startTime,duration:e.duration})}).observe({type:'longtask',buffered:true});
    window.__utdDomProfile={writes,moves,longTasks};
   });
   await cdp.send('Network.enable');
   await cdp.send('Network.setCacheDisabled',{cacheDisabled:true});
   await cdp.send('Emulation.setCPUThrottlingRate',{rate:mobile?4:1});
   await cdp.send('Profiler.enable');
   await cdp.send('Profiler.setSamplingInterval',{interval:1000});
   await cdp.send('Profiler.start');
   await page.goto('http://127.0.0.1:'+port+'/UTD/?lang=ko',{waitUntil:'domcontentloaded',timeout:90000});
   await page.waitForFunction(()=>document.querySelector('#mainMiniTableBody')?.children.length>0,null,{timeout:30000});
   await page.waitForTimeout(4000);
   const result=await page.evaluate(()=>({functions:window.__utdFunctionProfile,dom:window.__utdDomProfile}));
   const cpu=(await cdp.send('Profiler.stop')).profile;
   if(injected!==1||!result.functions||result.functions.missing.length||!result.functions.records.getRankedTeams.count||!result.functions.records.renderNextMatchStrip.count||!cpu.samples?.length)throw Error('Incomplete function profile: '+JSON.stringify({injected,missing:result.functions?.missing}));
   const key=profile+'-'+arm+'-'+round;
   writeFileSync(join(out,key+'.cpuprofile'),JSON.stringify(cpu));
   const row={profile,arm,round,...result};
   rows.push(row);
   console.log('Function profile '+JSON.stringify(row));
  }finally{await ctx.close()}
 }
}finally{
 await browser.close();
 writeFileSync(join(out,'summary.json'),JSON.stringify(rows,null,2));
}
if(rows.length!==12)throw Error('Expected 12 separate diagnostic observations');
