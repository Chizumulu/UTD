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
    const root=page.locator('#matchCenterIdentity .linked-fixture-info');
    await root.waitFor({state:'visible'});
    assert.equal(await root.locator('.fixture-info-side-name').count(),2);
    assert.equal((await root.locator('.fixture-info-home .fixture-info-side-name').innerText()).trim(),expected.home);
    assert.equal((await root.locator('.fixture-info-away .fixture-info-side-name').innerText()).trim(),expected.away);
    if(!cup&&expected.date&&!expected.postponed){
     const date=root.locator('.match-center-meta time.mc-info-value');
     await date.waitFor({state:'visible'});
     assert.equal(await date.getAttribute('datetime'),expected.date,'displayed league date '+fixture.id);
    }
    if(Number.isInteger(record.homeScore)&&Number.isInteger(record.awayScore)){
     assert.equal((await root.locator('.fixture-info-score strong').innerText()).trim(),record.homeScore+' : '+record.awayScore);
     assert.equal((await root.locator('.fixture-info-status').innerText()).trim(),record.forfeit?'Forfeit':'FT');
    }
    await page.evaluate(()=>closeMatchDetail());
    await page.locator('#matchDetailModal').waitFor({state:'hidden'});
    await page.waitForFunction(()=>!isMatchCenterPath(location.hash.replace(/^#\/?/,'')));
   }
   assert.deepEqual(errors,[]);
  }finally{await ctx.close();}
 }
}


// Verified player availability changes get an actual card/table/profile and
// selection test on both devices; the official historical lineup is never
// rewritten. The selection scenario uses an isolated in-memory roster.
export async function checkPlayerAvailability({browser,base,plan,blockAnalytics,dismiss,filled,visible}){
 for(const [mobile,lang] of [[false,'en'],[true,'ko']]){
  const ctx=await browser.newContext({viewport:mobile?{width:390,height:844}:{width:1440,height:900},isMobile:mobile,hasTouch:mobile,serviceWorkers:'block',reducedMotion:'reduce',locale:lang==='ko'?'ko-KR':'en-US'});
  await blockAnalytics(ctx);
  const page=await ctx.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  try{
   await page.goto(new URL('?lang='+lang,base).href,{waitUntil:'domcontentloaded',timeout:45000});
   await filled(page,'#mainMiniTableBody');await dismiss(page);
   const roster=await page.evaluate(()=>squadData.filter(p=>Number.isInteger(p.number)).map(p=>({number:p.number,nameEn:p.nameEn,injured:!!p.isInjured})));
   const targets=plan.players.length?plan.players:[...roster.filter(p=>p.injured).slice(0,1),...roster.filter(p=>!p.injured).slice(0,1)];
   assert.ok(targets.length,'no testable squad player');
   const badge=lang==='ko'?'부상':'Injured';
   for(const player of targets){
    assert.deepEqual(roster.find(p=>p.number===player.number),player,'published availability mismatch');
    await page.evaluate(()=>window.showView('squad'));
    await visible(page,'#tiSquadBtn');await page.locator('#tiSquadBtn').click();
    await page.locator('.squad-view-toggle-btn[data-squad-mode="card"]').click();
    const card=page.locator('#squadGroups [data-player-number="'+player.number+'"]');
    await card.waitFor({state:'visible'});
    assert.equal(await card.getByText(badge,{exact:true}).count(),player.injured?1:0,'card injury label');
    await page.locator('.squad-view-toggle-btn[data-squad-mode="table"]').click();
    const row=page.locator('#squadTableWrap .sqt-row[data-player-key="'+player.number+'"]');
    await row.waitFor({state:'visible'});
    assert.equal(await row.locator('.sqt-note').getByText(badge,{exact:true}).count(),player.injured?1:0,'table injury label');
    await page.evaluate(number=>openDesktopPlayerProfile(number),player.number);
    const tags=page.locator('#playerProfileView .dpp-tags');
    await tags.waitFor({state:'visible'});
    assert.equal(await tags.getByText(badge,{exact:true}).count(),player.injured?1:0,'profile injury label');
   }
   const selection=await page.evaluate(()=>{
    const people=squadData.filter(p=>Number.isInteger(p.number)&&!['released','terminated','transferred','inactive'].includes(p.status)).slice(0,12).map(p=>({...p,isInjured:false}));
    if(people.length!==12||new Set(people.map(p=>p.number)).size!==12)throw Error('need 12 identifiable active players');
    const slots=['GK','LB','LCB','RCB','RB','LM','LCM','RCM','RM','LS','RS'];
    const recent=people.slice(0,11).map((p,i)=>({number:p.number,pos:slots[i]}));
    const older=recent.map((p,i)=>i===10?{number:people[11].number,pos:p.pos}:p);
    const history=[{lineup:{formation:'4-4-2',starters:recent}},{lineup:{formation:'4-4-2',starters:older}}];
    const fit=nmpPredictLineup(history,people);
    const hurt=nmpPredictLineup(history,people.map((p,i)=>i===10?{...p,isInjured:true}:p));
    return {target:people[10].number,replacement:people[11].number,fit:fit?.starters?.map(p=>p.number),hurt:hurt?.starters?.map(p=>p.number)};
   });
   assert.equal(selection.fit?.length,11);assert.equal(selection.hurt?.length,11);
   assert.ok(selection.fit.includes(selection.target),'fit player lost eligibility');
   assert.ok(!selection.hurt.includes(selection.target)&&selection.hurt.includes(selection.replacement),'injured player not replaced');
   assert.equal(new Set(selection.hurt).size,11);
   assert.deepEqual(errors,[]);
  }finally{await ctx.close();}
 }
}
