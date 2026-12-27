/* Saved fixtures are device-local. Only current season data can produce links or calendar entries. */
(function(){
 'use strict';
 if(typeof SEASON_START==='undefined')return;
 const key='utd:fan:'+SEASON_START;
 const $=id=>document.getElementById(id);
 const chichewa=['ny','chichewa'].includes(new URLSearchParams(location.search).get('lang'));
 const text=(ko,en,ny)=>chichewa?(ny||en):isKorean?ko:en;
 const node=(tag,cls,caption)=>{
  const el=document.createElement(tag);el.className=cls;
  if(caption!=null)el.textContent=caption;return el;
 };
 function button(caption,action){
  const b=node('button','uf-btn',caption);b.type='button';
  b.addEventListener('click',event=>{event.stopPropagation();action(b);});
  return b;
 }
 function link(path,caption,event){
  const a=node('a','uf-link',caption);a.href='#/'+path;
  a.addEventListener('click',e=>{
   if(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;
   if(event)trackUtdAction(event,path.startsWith('cup/')?'cup':'league');
   if(window.UTDOpenContentLink(a.hash))e.preventDefault();
  });
  return a;
 }
 function read(){
  try{
   const data=JSON.parse(localStorage.getItem(key)||'{}');
   if(data&&typeof data==='object'&&!Array.isArray(data)&&Array.isArray(data.saved))return data;
  }catch{}
  return {saved:[]};
 }
 let prefs=read();
 function commit(patch){
  const next={...read(),...patch};
  try{localStorage.setItem(key,JSON.stringify(next));prefs=next;return true;}
  catch{showShareToast(text('이 기기에 저장할 수 없어요. 브라우저 설정을 확인해 주세요.','Unable to save. Check browser storage settings.'));return false;}
 }
 const matches=new Map(),inbox=new Map();
 const scored=m=>Number.isInteger(m.homeScore)&&Number.isInteger(m.awayScore);
 const finished=m=>scored(m)||!!m.winnerSide;
 const cancelled=m=>m.canceled||m.cancelled;
 const dateTime=m=>m.kickoffDate&&m.kickoffTime&&!m.postponed&&!cancelled(m)?kickoffUTCMillis(m.kickoffDate,m.kickoffTime):null;
 const dateOrder=m=>kickoffUTCMillis(m.kickoffDate,m.kickoffTime||'23:59')??Infinity;
 function indexFixtures(){
  matches.clear();inbox.clear();
  for(const rk of allRoundKeysIncludingScheduled())for(const m of buildRoundMatches(rk)){
   if(m.isBye||m.movedToWeek||!m.fixtureId)continue;
   const path=leagueFixturePath(m.homeEn,m.awayEn,m.fixtureId);
   const original=(roundsData[rk]||scheduledRounds[rk]||[]).find(x=>x.fixtureId===m.fixtureId);
   matches.set(path,{...original,...m,path,rk,kind:'league'});
   inbox.set('league:'+m.fixtureId,path);
  }
  for(const c of getCups())for(const r of c.rounds||[])for(const m of r.matches||[]){
   if(!m.id||![m.home,m.away].every(chitekoConfirmedCupSide))continue;
   const path=cupMatchCenterPath(c,r,m);
   matches.set(path,{...m,path,kind:'cup',cupId:c.id,homeEn:m.home,awayEn:m.away,
    kickoffDate:m.date,kickoffTime:m.time,winnerSide:cupWinnerSide(m)});
   inbox.set(c.id+':'+m.id,path);
  }
 }
 function names(m){
  return [text(m.homeKo||m.homeEn,m.homeEn),text(m.awayKo||m.awayEn,m.awayEn)]
   .map(s=>s.replace(/\s+FC$/i,''));
 }
 function line(m){
  const [home,away]=names(m);
  const score=scored(m)?m.homeScore+' : '+m.awayScore:'vs';
  return home+'  '+score+'  '+away;
 }
 function when(m){
  if(cancelled(m))return text('취소','Cancelled','Yaletsedwa');
  if(m.postponed)return text('연기','Postponed','Yaimitsidwa');
  if(m.forfeit)return text('몰수 경기','Forfeit');
  if(finished(m)){
   if(!scored(m))return text('승자 확정 · 점수 미확인','Winner confirmed · score unavailable');
   return text('종료','FT','Yatha')+(m.pso?' · '+text('승부차기 ','Penalties ')+m.pso:'');
  }
  if(!m.kickoffDate)return text('일정 미정','Date TBA');
  const ms=dateTime(m);
  if(!ms)return m.kickoffDate+' · '+text('시간 미정','Time TBA');
  const kst=new Date(ms+KST_OFFSET_MS).toISOString();
  return text(kst.slice(0,10)+' '+kst.slice(11,16)+' KST',m.kickoffDate+' '+m.kickoffTime+' CAT');
 }
 function nextFor(name){
  const now=Date.now();
  return [...matches.values()].filter(m=>!finished(m)&&!m.postponed&&!cancelled(m)&&m.kickoffDate&&dateOrder(m)>now&&
   (m.homeEn===name||m.awayEn===name)).sort((a,b)=>dateOrder(a)-dateOrder(b))[0];
 }
 function recentFor(name){
  return [...matches.values()].filter(m=>finished(m)&&!m.postponed&&!cancelled(m)&&m.kickoffDate&&
   (m.homeEn===name||m.awayEn===name)).sort((a,b)=>dateOrder(b)-dateOrder(a))[0];
 }
 function clubRecap(){
  const club='Chizumulu United FC',last=recentFor(club),next=nextFor(club);
  if(!last)return null;
  const recap=node('details','uf-recap'),summary=node('summary','',text('30초 결산','Match recap','Chidule')+'　'+line(last));
  let restored=$('utdFanHome')?.querySelector('.uf-recap')?.open;
  if(restored)recap.open=true;
  recap.append(summary);
  recap.addEventListener('toggle',()=>{if(recap.open&&recap.isConnected&&!restored)trackUtdAction('utd_recap_open',last.kind);restored=false;});
  const body=node('div','uf-body');
  body.append(link(last.path,last.kickoffDate+' · '+when(last)+' ›'));
  if(scored(last)&&!last.forfeit){
   const myGoals=last.homeEn===club?last.homeScore:last.awayScore;
   const scorers=last.homeEn===club?last.scorersHome:last.scorersAway;
   const cupNames=last.chizumuluScorers?.filter(x=>x.name&&x.count>0).map(x=>x.name+(x.count>1?' ×'+x.count:'')).join(', ');
   const goals=node('div','uf-desc',text('치유 득점　','Chizumulu goals　'));
   if(myGoals&&scorers&&scorers!=='없음'){
    const tmp=document.createElement('template');tmp.innerHTML=renderScorerNamesHtml(scorers,isKorean);
    goals.append(tmp.content.textContent);
   }else goals.append(myGoals?(cupNames||text('득점자 미확인','Scorers unconfirmed')):text('무득점','None'));
   body.append(goals);
  }
  const table=getRankedTeams('all'),idx=table.findIndex(t=>t.nameEn===club);
  if(idx!==-1){
   const pts=table[idx].pts,gap=idx>0?table[idx-1].pts-pts:null;
   body.append(node('div','uf-desc',text('현재 리그 '+(idx+1)+'위 · 승점 '+pts+(gap==null?'':' · '+idx+'위와 '+gap+'점 차'),
    'League #'+(idx+1)+' · '+pts+' pts'+(gap==null?'':' · '+gap+' pts behind #'+idx))));
  }
  if(next)body.append(link(next.path,text('다음 경기　','Next　','Yotsatira　')+line(next)+' · '+when(next)+' ›','utd_next_fixture_open'));
  recap.append(body);return recap;
 }

 function calendarLines(m,now){
  const at=dateTime(m);
  if(!Number.isFinite(at)||finished(m)||m.forfeit||m.pendingResult||at<=now)return null;
  const url=new URL('./',location.href);url.hash='#/'+m.path;
  const lines=['BEGIN:VEVENT','UID:'+m.path+'@chizumulu.github.io','DTSTAMP:'+toICSDate(now),
   'SEQUENCE:'+Math.floor(now/1000),'DTSTART:'+toICSDate(at),'DTEND:'+toICSDate(at+7200000),
   'SUMMARY:'+icsEscape(line(m)),'URL:'+url.href];
  const venue=m.kind==='cup'?m:getTeamVenue(m.homeEn,roundKeyPos(m.rk));
  const name=m.kind==='cup'?text(venue.venueKo||venue.venueEn,venue.venueEn):text(venue?.nameKo||venue?.nameEn,venue?.nameEn);
  if(name)lines.push('LOCATION:'+icsEscape(name));
  if(at-now>3600000)lines.push('BEGIN:VALARM','ACTION:DISPLAY','TRIGGER:-PT1H','DESCRIPTION:'+icsEscape(line(m)),'END:VALARM');
  return [...lines,'END:VEVENT'];
 }
 function appendAlert(host,m){
  const at=dateTime(m);
  if(!Number.isFinite(at)||at<=Date.now()||m.pendingResult||m.forfeit||finished(m))return;
  const alarm=at-Date.now()>3600000;
  const b=button(alarm?text('캘린더 · 1시간 전','Calendar · 1h alert','Kalendala · 1h'):text('캘린더','Calendar','Kalendala'),()=>{
   const lines=calendarLines(m,Date.now());
   if(!lines){showShareToast(text('현재 등록 가능한 일정이 없어요','Event unavailable'));return;}
   saveICSFile(lines,'utd-fixture.ics');trackUtdAction('utd_calendar_download','saved');
   showShareToast(text('파일을 캘린더에 추가하세요. 일정 변경 시 다시 받아야 해요.','Import the file into your calendar. Download again after a schedule change.'),5200);
  });
  b.title=text('캘린더 앱에서 파일을 열어 주세요. 일정 변경과 저장 취소는 자동 반영되지 않아요.','Import the file in your calendar. Changes and removals do not sync automatically.');
  host.append(b);
 }

 function saveButton(m,compact=false){
  const saved=prefs.saved.includes(m.path);
  const label=saved?text('저장 취소','Unsave','Chotsani'):text('경기 저장','Save match','Sungani');
  const b=button((saved?'★':'☆')+(compact?'':' '+label),()=>{
   const current=new Set(read().saved);
   if(saved)current.delete(m.path);else current.add(m.path);
   if(!commit({saved:[...current]}))return;
   trackUtdAction(saved?'utd_fixture_unsave':'utd_fixture_save',m.kind);
   const parent=b.parentElement,onHome=!!b.closest('#utdFanHome');
   syncButtons();renderHome();renderMatch();
   const focus=parent?.isConnected?parent:onHome?$('utdFanHome'):$('utdFanMatch');
   focus?.querySelector('[data-uf-save],summary')?.focus({preventScroll:true});
   showShareToast(saved?text('저장을 취소했어요','Match removed','Yachotsedwa'):text('홈의 저장 경기에 추가했어요','Saved on your home page','Yasungidwa'));
  });
  b.classList.toggle('uf-star',compact);
  b.dataset.ufSave=m.path;b.setAttribute('aria-pressed',String(saved));
  b.setAttribute('aria-label',label+' · '+line(m));b.title=label;
  return b;
 }
 function syncButtons(){
  document.querySelectorAll('.uf-star[data-uf-save]').forEach(b=>{
   const m=matches.get(b.dataset.ufSave);if(m)b.replaceWith(saveButton(m,true));
  });
 }
 function decorate(host){
  const cups=getCups();
  for(const a of host.querySelectorAll('.rmd-end > a[data-fixture-link],.rmd-end > button[data-cup-league-action="info"],[data-uf-cup]')){
   const slot=a.hasAttribute('data-uf-cup')?a:a.parentElement;
   if(slot.querySelector('.uf-star'))continue;
   const d=a.dataset;
   let path=d.ufCup||a.hash?.slice(2);
   if(d.cupId){
    const c=cups.find(c=>c.id===d.cupId),r=c?.rounds?.[Number(d.cupRound)],m=r?.matches?.[Number(d.cupMatch)];
    if(m)path=cupMatchCenterPath(c,r,m);
   }
   const m=matches.get(path);
   if(m&&(!finished(m)||prefs.saved.includes(path)))slot.append(saveButton(m,true));
  }
 }
 function renderHome(){
  const home=$('utdFanHome');if(!home)return;
  if(document.body.classList.contains('season-archive')){home.hidden=true;return;}
  const frag=document.createDocumentFragment();
  const saved=prefs.saved.filter(path=>typeof path==='string');
  const open=home.querySelector('.uf-saved')?.open;
  if(saved.length){
   const box=node('details','uf-saved');
   box.open=open??true;
   box.append(node('summary','',text('저장 경기','Saved matches','Masewera osungidwa')+' · '+saved.length));
   const body=node('div','uf-body');
   const ordered=saved.map(path=>matches.get(path)).filter(Boolean)
    .sort((a,b)=>Number(finished(a))-Number(finished(b))||(finished(a)?-1:1)*(dateOrder(a)-dateOrder(b)));
   for(const m of ordered){
    const row=node('div','uf-line'),inner=node('div','uf-copy');
    inner.append(link(m.path,line(m)+' ›','utd_saved_fixture_reopen'),node('span','uf-desc',when(m)));
    row.append(inner);appendAlert(row,m);row.append(saveButton(m,true));body.append(row);
   }
   if(ordered.length!==saved.length){
    const remove=button(text('등록이 해제된 경기 정리','Remove unavailable fixtures'),()=>{
     if(commit({saved:saved.filter(path=>matches.has(path))}))renderHome();
    });
    body.append(remove);
   }
   box.append(body);frag.append(box);
  }
  const recap=clubRecap();if(recap)frag.append(recap);
  home.replaceChildren(frag);home.hidden=!home.childElementCount;
 }
 function renderMatch(){
  const slot=$('utdFanMatch');if(!slot)return;
  slot.replaceChildren();slot.hidden=true;
  if(document.body.classList.contains('season-archive'))return;
  const m=matches.get(activeMatchPath);
  if(!m)return;
  slot.append(saveButton(m));
  if(prefs.saved.includes(m.path))appendAlert(slot,m);
  slot.hidden=false;
 }
 function start(){
  if(typeof buildRoundMatches!=='function'||typeof getCups!=='function')return;
  indexFixtures();
  const home=$('utdFanHome'),identity=$('matchCenterIdentity');
  // The desktop standings and cup panel share the first viewport. Keep its height budget.
  const lower=document.querySelector('#rankView > .content-row');
  const wide=matchMedia('(min-width:1200px)');
  function placeHome(){
   if(!home||!lower)return;
   if(wide.matches)lower.after(home);else lower.before(home);
   home.style.marginTop=wide.matches?'12px':'';
  }
  placeHome();wide.addEventListener?.('change',placeHome);
  const lists=[$('roundMatchList'),$('cupViewContent')].filter(Boolean);
  for(const list of lists){
   decorate(list);
   new MutationObserver(changes=>{
    if(changes.some(c=>Array.from(c.addedNodes).some(n=>n.nodeType===1&&
     (n.matches('.rmd-end,[data-uf-cup]')||n.querySelector('.rmd-end,[data-uf-cup]')))))decorate(list);
   }).observe(list,{childList:true,subtree:true});
  }
  if(identity)new MutationObserver(renderMatch).observe(identity,{childList:true});
  function refresh(){
   prefs=read();syncButtons();renderHome();renderMatch();
  }
  refresh();
  addEventListener('storage',e=>{if(!e.key||e.key===key)refresh();});
  addEventListener('pageshow',e=>{if(e.persisted)refresh();});
  new MutationObserver(refresh).observe(document.documentElement,{attributes:true,attributeFilter:['data-lang']});
  new MutationObserver(()=>{
   if(home&&(document.body.dataset.view==='rank'||document.body.classList.contains('season-archive')))renderHome();
  }).observe(document.body,{attributes:true,attributeFilter:['data-view']});
 }
 window.UTDFan={isSaved:id=>prefs.saved.includes(inbox.get(id))};
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});else start();
})();
