import assert from 'node:assert/strict';
// Read changed fixtures from the independently computed source plan and compare
// against the built application's actual lookup and visible match summary.
export async function checkChangedFixtures({browser,base,plan,blockAnalytics,dismiss,filled,visible}){
 for(const mobile of [false,true]){
  const ctx=await browser.newContext({viewport:mobile?{width:390,height:844}:{width:1440,height:900},isMobile:mobile,hasTouch:mobile,serviceWorkers:'block',reducedMotion:'reduce',locale:'en-US'});
  await blockAnalytics(ctx);
  const page=await ctx.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  try{
   await page.goto(new URL('?lang=en',base).href,{waitUntil:'domcontentloaded',timeout:45000});
   await filled(page,'#mainMiniTableBody');await dismiss(page);
   for(const fixture of plan.fixtures){
    const record=fixture.record;
    const actual=await page.evaluate(f=>{
     if(f.kind==='league'){
      const m=findLinkedFixture(['id',f.id]);
      if(!m)throw Error('Missing active fixture '+f.id);
      openLinkedFixture(m,true);
      return {home:m.homeEn,away:m.awayEn,homeScore:m.homeScore??null,awayScore:m.awayScore??null,date:m.kickoffDate??null,time:m.kickoffTime??null,postponed:!!m.postponed,forfeit:!!m.forfeit};
     }
     const c=getCups().find(x=>x.id===f.cup);
     const r=c?.rounds?.[f.roundIndex],m=r?.matches?.find(x=>x.id===f.id);
     if(!m)throw Error('Missing cup fixture '+f.id);
     openCupLinkedFixture(c,r,m);
     return {home:m.home,away:m.away,homeScore:m.homeScore??null,awayScore:m.awayScore??null,date:m.date??null,time:m.time??null,postponed:!!m.postponed,forfeit:!!m.forfeit,pso:m.pso??null};
    },fixture);
    const cup=fixture.kind==='cup';
    const expected={home:cup?record.home:record.homeEn,away:cup?record.away:record.awayEn,homeScore:record.homeScore??null,awayScore:record.awayScore??null,date:(cup?record.date:record.kickoffDate)??null,time:(cup?record.time:record.kickoffTime)??null,postponed:!!record.postponed,forfeit:!!record.forfeit,...(cup?{pso:record.pso??null}:{})};
    assert.deepEqual(actual,expected,'built fixture mismatch '+fixture.id);
    const root=page.locator('#matchDetailBody .linked-fixture-info');
    await root.waitFor({state:'visible'});
    assert.equal(await root.locator('.fixture-info-side-name').count(),2);
    assert.equal((await root.locator('.fixture-info-home .fixture-info-side-name').innerText()).trim(),expected.home);
    assert.equal((await root.locator('.fixture-info-away .fixture-info-side-name').innerText()).trim(),expected.away);
    if(Number.isInteger(record.homeScore)&&Number.isInteger(record.awayScore)){
     assert.equal((await root.locator('.fixture-info-score strong').innerText()).trim(),record.homeScore+' : '+record.awayScore);
     assert.equal((await root.locator('.fixture-info-status').innerText()).trim(),record.forfeit?'Forfeit':'FT');
    }
    await page.evaluate(()=>closeMatchDetail());
    await page.locator('#matchDetailModal').waitFor({state:'hidden'});
   }
   assert.deepEqual(errors,[]);
  }finally{await ctx.close();}
 }
}
