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
 const matches=new Map(),inbox=new Map(),byFixture=new Map();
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
  // Article metadata may only provide the fixture ID. Never guess between cups.
  byFixture.clear();
  for(const [id,path] of inbox){
   const fid=id.slice(id.indexOf(':')+1);
   byFixture.set(fid,byFixture.has(fid)?null:path);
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
  const recap=node('details','uf-recap'),summary=node('summary','');
  const [home,away]=names(last);
  const score=node('span','uf-score');
  score.append(node('span','',home),node('strong','',scored(last)?last.homeScore+' : '+last.awayScore:'vs'),node('span','',away));
  summary.append(node('span','uf-recap-title',text('30초 결산','Match recap','Chidule')),score);
  let restored=$('utdFanHome')?.querySelector('.uf-recap')?.open;
  if(restored)recap.open=true;
  recap.append(summary);
  recap.addEventListener('toggle',()=>{if(recap.open&&recap.isConnected&&!restored)trackUtdAction('utd_recap_open',last.kind);restored=false;});
  const body=node('div','uf-body');
  const game=link(last.path,'');
  game.append(node('span','',last.kickoffDate+' · '+when(last)),node('strong','',text('경기 기록 보기 ›','Match details ›','Onani masewera ›')));
  body.append(game);
  if(scored(last)&&!last.forfeit){
   const myGoals=last.homeEn===club?last.homeScore:last.awayScore;
   const scorers=last.homeEn===club?last.scorersHome:last.scorersAway;
   const cupNames=last.chizumuluScorers?.filter(x=>x.name&&x.count>0).map(x=>x.name+(x.count>1?' ×'+x.count:'')).join(', ');
   const goals=node('div','uf-recap-goals');
   goals.append(node('span','',text('치유 득점','Chizumulu goals')));
   if(myGoals&&scorers&&scorers!=='없음'){
    const tmp=document.createElement('template');tmp.innerHTML=renderScorerNamesHtml(scorers,isKorean);
    goals.append(tmp.content.textContent);
   }else goals.append(myGoals?(cupNames||text('득점자 미확인','Scorers unconfirmed')):text('무득점','None'));
   body.append(goals);
  }
  const table=getRankedTeams('all'),idx=table.findIndex(t=>t.nameEn===club);
  if(idx!==-1){
   const pts=table[idx].pts,gap=idx>0?table[idx-1].pts-pts:null;
   const rank=link('league','');
   rank.append(node('span','',text('리그 순위','League table')),
    node('strong','',text((idx+1)+'위 · 승점 '+pts,'#'+(idx+1)+' · '+pts+' pts')));
   if(gap!=null)rank.append(node('small','',gap===0?text(idx+'위와 승점 동률','Level with #'+idx):
     text(idx+'위와 '+gap+'점 차',gap+' pts behind #'+idx)));
   body.append(rank);
  }
  if(next){
   const upcoming=link(next.path,'','utd_next_fixture_open');
   upcoming.classList.add('uf-recap-next');
   upcoming.append(node('span','',text('다음 경기','Next','Yotsatira')),node('strong','',line(next)),node('small','',when(next)+' ›'));
   body.append(upcoming);
  }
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
 let mobileFavorites;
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
  const more=$('utdFanMore'),favorites=favoriteList();
  const inMore=more&&mobileFavorites.matches;
  if(more){
   more.replaceChildren();
   if(inMore&&favorites)more.append(favorites);
   more.hidden=!more.childElementCount;
  }
  for(const panel of [inMore?null:favorites,myPredictions(),window.UTDRecords?.home()])if(panel)frag.append(panel);
  home.replaceChildren(frag);home.hidden=!home.childElementCount;
 }
 function renderMatch(){
  const slot=$('utdFanMatch');if(!slot)return;
  const previous=slot.querySelector('.uf-pick');
  const reuse=previous&&slot.dataset.ufPath===activeMatchPath&&slot.dataset.lang===document.documentElement.dataset.lang&&previous.open;
  if(reuse&&matches.has(activeMatchPath)&&!locked(matches.get(activeMatchPath))&&document.activeElement?.closest('.uf-pick')===previous)return;
  const draft=reuse?[...previous.querySelectorAll('input')].map(input=>input.value):null;
  const keepAnalysis=slot.dataset.ufPath===activeMatchPath&&slot.querySelector('.ur-match')?.open;
  slot.replaceChildren();slot.hidden=true;
  if(document.body.classList.contains('season-archive'))return;
  const m=matches.get(activeMatchPath);
  if(!m)return;
  slot.append(saveButton(m));
  if(prefs.saved.includes(m.path))appendAlert(slot,m);
  slot.dataset.ufPath=m.path;slot.dataset.lang=document.documentElement.dataset.lang;
  const forecast=pickPanel(m);
  if(forecast){
   if(draft&&forecast.matches('details')){
    forecast.open=true;
    forecast.querySelectorAll('input').forEach((input,i)=>{input.value=draft[i]||'';});
   }
   slot.append(forecast);
  }
  const analysis=window.UTDRecords?.match(m);
  if(analysis){analysis.open=!!keepAnalysis;slot.append(analysis);}
  slot.hidden=false;
 }
 function start(){
  if(typeof buildRoundMatches!=='function'||typeof getCups!=='function')return;
  indexFixtures();
  window.UTDRecords?.connect(matches);
  const home=$('utdFanHome'),identity=$('matchCenterIdentity');
  // The desktop standings and cup panel share the first viewport. Keep its height budget.
  const lower=document.querySelector('#rankView > .content-row');
  const wide=matchMedia('(min-width:1100px)');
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
   prefs=read();syncButtons();renderHome();renderMatch();renderFollowControls();
  }
  mobileFavorites=matchMedia('(max-width:880px)');
  mobileFavorites.addEventListener('change',renderHome);
  $('utdFanMore')?.addEventListener('click',e=>{
   if(e.target.closest('.uf-open,.uf-fixture')&&!e.ctrlKey&&!e.metaKey&&!e.shiftKey&&!e.altKey)closeMoreSheet(false);
  },true);
  watchFavorites();
  refresh();
  addEventListener('storage',e=>{if(!e.key||e.key===key)refresh();});
  addEventListener('pageshow',e=>{if(e.persisted)refresh();});
  new MutationObserver(refresh).observe(document.documentElement,{attributes:true,attributeFilter:['data-lang']});
  new MutationObserver(()=>{
   renderFollowControls();
   if(home&&(document.body.dataset.view==='rank'||document.body.classList.contains('season-archive')))renderHome();
  }).observe(document.body,{attributes:true,attributeFilter:['data-view']});
 }

 // Store namespaced keys only. Derive labels and changes from the published records on this device.
 const club='Chizumulu United FC';
 const rosterKey=p=>'squad:'+p.nameEn;
 const teamKey=name=>'club:'+name;
 const following=()=>new Set(Array.isArray(prefs.following)?prefs.following.filter(k=>typeof k==='string'):[]);
 function scorerKey(scorer){
  if(scorer.teamEn===club){
   const norm=v=>String(v||'').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
   const aliases=new Set([scorer.nameKo,scorer.nameEn].map(norm).filter(Boolean));
   const players=[...squadData,...formerSquadData].filter(p=>
    [p.nameKo,p.nameEn,...(p.aliasesKo||[]),...(p.aliasesEn||[])].some(n=>aliases.has(norm(n))));
   if(players.length===1)return rosterKey(players[0]);
  }
  return 'scorer:'+scorer.teamEn+':'+scorer.key;
 }
 function records(){
  const ids=following(),out=new Map();
  if(!ids.size)return out;
  getRankedTeams('all').forEach((team,i)=>{
   const id=teamKey(team.nameEn);
   if(!ids.has(id))return;
   const last=recentFor(team.nameEn),next=nextFor(team.nameEn);
   out.set(id,{id,type:'club',name:text(team.nameKo,team.nameEn),team:team.nameEn,
    image:team.logoSrc,
    badges:[text('리그 '+(i+1)+'위','League #'+(i+1),'Ligi #'+(i+1)),text('승점 '+team.pts,team.pts+' pts','Mapointi '+team.pts)],
    ko:team.nameKo+' · 리그 '+(i+1)+'위 · 승점 '+team.pts,
    en:team.nameEn+' · #'+(i+1)+' · '+team.pts+' pts',
    next:next?.path,last:last?.path});
  });
  for(const p of [...squadData,...formerSquadData]){
   const id=rosterKey(p);if(!ids.has(id))continue;
   const pid=p.number==null?p.nameEn:(formerSquadData.includes(p)?'F':'')+p.number;
   const league=squadPlayerStats[pid],cup=squadPlayerStatsCup[pid];
   const apps=(league?.appearances||0)+(cup?.appearances||0),goals=(league?.goals||0)+(cup?.goals||0);
   const ko=p.nameKo||p.nameEn;
   const badges=p.number==null?[]:[text('공식전 '+apps+'경기',apps+' official apps','Masewera ovomerezeka '+apps),text(goals+'골',goals+(goals===1?' goal':' goals'),'Zigoli '+goals)];
   if(p.isInjured)badges.push(text('부상','Injured','Wavulala'));
   out.set(id,{id,type:'player',pid,name:text(ko,p.nameEn),image:p.photoSrc,badges,
    ko:ko+(p.number==null?'':' · 공식전 '+apps+'경기 '+goals+'골')+(p.isInjured?' · 부상':''),
    en:p.nameEn+(p.number==null?'':' · '+apps+' official apps · '+goals+' goals')+(p.isInjured?' · Injured':'')});
  }
  if(ids.size===out.size)return out;
  for(const p of topScorersData){
   const id=scorerKey(p);if(!ids.has(id)||out.has(id))continue;
   out.set(id,{id,type:'player',scorer:p.key,name:text(p.nameKo,p.nameEn),
    image:p.photoSrc,
    badges:[text(p.teamKo||p.teamEn,p.teamEn),text('리그 '+p.goals+'골',p.goals+(p.goals===1?' league goal':' league goals'),'Zigoli za ligi '+p.goals)],
    ko:p.nameKo+' · '+p.teamKo+' · 리그 '+p.goals+'골',en:p.nameEn+' · '+p.teamEn+' · '+p.goals+' league goals'});
  }
  return out;
 }
 function followEntries(){
  const entries={};
  for(const item of records().values()){
   const id='following:'+item.id;
   entries[id]={id,kind:'following',target:item.id,priority:87,ko:item.ko,en:item.en,
    sig:JSON.stringify([item.ko,item.en])};
  }
  return entries;
 }
 function openFollowing(id){
  const item=records().get(id);
  if(!item){showShareToast(text('현재 기록을 확인할 수 없어요','Record unavailable'));return;}
  if(item.team)location.hash='#/club/'+matchTeamSlug(item.team)+'/overview';
  else if(item.scorer)openPlayerModal(item.scorer);
  else openSquadPlayerProfile(item.pid);
 }
 function toggleFollow(id,type){
  const ids=following(),remove=ids.has(id);
  if(remove)ids.delete(id);else ids.add(id);
  if(!commit({following:[...ids]}))return;
  trackUtdAction(remove?'utd_unfollow':'utd_follow',type);
  renderHome();renderFollowControls();
  document.dispatchEvent(new Event('utd:following-change'));
  showShareToast(remove?text('관심 목록에서 뺐어요','Removed from favorites'):text('관심 목록에 추가했어요','Added to favorites'));
 }
 function followControl(host,id,type,compact=false){
  if(!host)return;
  const old=host.querySelector('[data-uf-follow]');
  if(!id){old?.remove();return;}
  const on=following().has(id);
  const what=type==='club'?text('관심 구단','Favorite team','Timu'):text('관심 선수','Favorite player','Wosewera');
  const label=what+text(on?' 해제':' 등록',on?' · Remove':' · Add',on?' · Chotsani':' · Onjezani');
  const caption=compact?'':(on?'★ ':'☆ ')+label;
  if(old&&old.dataset.ufFollow===id&&(compact?old.getAttribute('aria-label')===label:old.textContent===caption))return;
  const b=button(caption,()=>toggleFollow(id,type));
  if(compact){
   b.innerHTML=svgIcon('star');
   b.setAttribute('aria-label',label);
   b.title=label;
  }
  b.dataset.ufFollow=id;b.setAttribute('aria-pressed',String(on));
  const active=old&&document.activeElement===old;
  if(old)old.replaceWith(b);else host.prepend(b);
  if(active)b.focus({preventScroll:true});
 }
 function renderFollowControls(){
  window.UTDRecords?.hall($('utdClubBook'));
  const team=$('tiSwitchName')?.dataset.en;
  followControl($('utdFanTeam'),team&&leagueData.some(t=>t.nameEn===team)?teamKey(team):null,'club');
  const mount=$('utdFanPlayer');
  if(mount&&currentView==='player'){
   const context=findProfilePlayer(desktopPlayerIdentifier),p=context?.player;
   followControl(mount,p&&rosterKey(p),'player',true);
   if(desktopPlayerSeason==='26/27')window.UTDRecords?.profile($('playerProfileView').querySelector('.dpp-season-card'),context?.id);
  }
  const s=topScorersData.find(p=>p.key===currentPlayerModalKey);
  followControl($('utdFanScorer'),s&&scorerKey(s),'player');
  const p=currentSquadPlayerModalNumber==null?null:findProfilePlayer(currentSquadPlayerModalNumber)?.player;
  followControl($('utdFanRoster'),p&&rosterKey(p),'player');
 }
 function watchFavorites(){
  const observer=new MutationObserver(renderFollowControls);
  for(const id of ['tiSwitchName','playerModalName','squadPlayerModalName','playerProfileView']){
   if($(id))observer.observe($(id),{childList:true,subtree:id!=='playerProfileView'});
  }
 }
 function favoriteProfile(item){
  const open=button('',()=>openFollowing(item.id));
  open.className='uf-open uf-link';
  const avatar=node('span','uf-avatar'+(item.team?' uf-crest':''));
  avatar.setAttribute('aria-hidden','true');
  const fallback=()=>{avatar.innerHTML=svgIcon(item.team?'shield':'user');};
  if(item.image){
   const img=node('img','');img.alt='';img.loading='lazy';
   img.addEventListener('error',fallback,{once:true});
   avatar.append(img);img.src=item.image;
  }else fallback();
  const copy=node('span','uf-copy');
  copy.append(node('span','uf-name',item.name));
  if(item.badges.length){
   const stats=node('span','uf-stats');
   for(const label of item.badges)stats.append(node('span','uf-stat',label));
   copy.append(stats);
  }
  open.append(avatar,copy);
  return open;
 }

 function favoriteFixture(item,game){
  const home=game.homeEn===item.team;
  const opponent=names(game)[home?1:0];
  const fixture=link(game.path);
  fixture.classList.add('uf-fixture');
  const full=when(game);
  fixture.setAttribute('aria-label',line(game)+' · '+full);
  const against=node('span','uf-opponent',text(opponent+'전','vs '+opponent,'vs '+opponent));
  const icon=node('span','uf-game-icon');
  icon.innerHTML=svgIcon(finished(game)?'ball':'calendar');
  against.prepend(icon);
  const meta=node('span','uf-game-meta');
  if(finished(game)){
   if(scored(game)){
    const score=home?[game.homeScore,game.awayScore]:[game.awayScore,game.homeScore];
    meta.append(node('strong','',score.join(' : ')));
   }
   // Keep shootout scores in the same order as the followed club's score.
   const pens=game.pso?.split?.(':');
   const status=pens?.length===2&&!home?full.replace(game.pso,pens.reverse().join(':')):full;
   meta.append(node('span','',status));
  }else{
   const short=full.replace(/^\d{4}-(\d\d)-(\d\d)/,'$1.$2');
   meta.append(node('span','uf-kickoff',short));
   fixture.title=full;
  }
  fixture.append(against,meta);
  return fixture;
 }

 // Only roster entries have stable lineup keys. A former player's F-prefix is significant.
 function favoriteComparison(list,players,prev){
  if(players.length<2)return;
  const compare=button(text('두 명 비교','Compare two','Yerekezerani awiri'),()=>{
   if(players.length===2)openFavoritePlayerComparison(players[0].pid,players[1].pid);
   else setOpen(picker.hidden,true);
  });
  compare.className='uf-compare';
  list.append(compare);
  if(players.length===2)return;
  const picker=node('div','uf-pair');
  picker.id='ufPairPicker';
  compare.setAttribute('aria-controls',picker.id);
  const before=prev?.querySelector('.uf-pair:not([hidden])');
  function field(side){
   const label=node('label','',text('선수 ','Player ','Wosewera ')+side);
   const select=node('select','ta-select');
   select.dataset.side=side;
   select.add(new Option(text('선택','Select','Sankhani'),''));
   for(const p of players){
    const prefix=String(p.pid).startsWith('F')?text('전 선수단 · ','Former · ','Wakale · '):'';
    select.add(new Option(prefix+'#'+String(p.pid).replace(/^F/,'')+' '+p.name,p.pid));
   }
   select.value=before?.querySelector('[data-side='+side+']')?.value||'';
   if(select.selectedIndex===-1)select.selectedIndex=0;
   label.append(select);picker.append(label);
   select.addEventListener('change',sync);
   return select;
  }
  const a=field('A'),b=field('B');
  const go=button(text('비교하기','Compare','Yerekezerani'),()=>openFavoritePlayerComparison(a.value,b.value));
  go.classList.add('uf-pair-go');picker.append(go);list.append(picker);
  function sync(){
   for(const [own,other] of [[a,b],[b,a]]){
    for(const opt of own.options)opt.disabled=!!opt.value&&opt.value===other.value;
   }
   go.disabled=!a.value||!b.value||a.value===b.value;
  }
  function setOpen(on,focus){
   picker.hidden=!on;compare.setAttribute('aria-expanded',String(on));
   if(focus)(on?a:compare).focus();
  }
  list.addEventListener('keydown',e=>{
   if(e.key==='Escape'&&!picker.hidden){e.stopPropagation();setOpen(false,true);}
  });
  sync();setOpen(!!before&&list.open);
  return ()=>setOpen(false);
 }
 function favoriteList(){
  const ids=following();if(!ids.size)return null;
  const current=records(),prev=document.querySelector('.uf-favorites');
  const list=node('details','uf-favorites');
  list.open=!!prev?.open;
  const summary=node('summary','');
  summary.append(node('span','uf-fav-title',text('관심 선수·구단','Favorite players & teams','Osewera ndi matimu')),node('span','uf-count',ids.size));
  const edit=button('',()=>setEditing(!list.classList.contains('is-editing')));
  edit.className='uf-edit';
  list.append(summary);
  const players=Array.from(ids,id=>current.get(id)).filter(p=>p?.type==='player'&&/^F?\d+$/.test(p.pid));
  const closePicker=favoriteComparison(list,players,prev);
  function setEditing(on){
   if(on||!list.open)closePicker?.();
   list.classList.toggle('is-editing',on);
   edit.textContent=on?text('완료','Done','Zatheka'):text('편집','Edit','Sinthani');
  }
  setEditing(list.open&&prev.classList.contains('is-editing'));
  list.addEventListener('toggle',()=>{if(!list.open)setEditing(false);});
  list.addEventListener('keydown',e=>{
   if(e.key==='Escape'&&list.classList.contains('is-editing')){
    e.stopPropagation();setEditing(false);edit.focus();
   }
  });
  const body=node('div','uf-body');
  for(const id of ids){
   const item=current.get(id),row=node('div','uf-line');
   if(item){
    row.append(favoriteProfile(item));
    const game=matches.get(item.next)||matches.get(item.last);
    if(game)row.append(favoriteFixture(item,game));
   }else row.append(node('span','uf-desc',text('현재 기록 없음','Record unavailable','Palibe mbiri')));
   const remove=button(text('해제','Remove','Chotsani'),()=>{
    const index=Array.from(body.children).indexOf(row);
    toggleFollow(id,item?.type||(id.startsWith('club:')?'club':'player'));
    const remaining=document.querySelectorAll('.uf-favorites .uf-remove');
    (remaining[index]||remaining[index-1]||(mobileFavorites.matches?$('moreSearchInput'):$('utdFanHome').querySelector('summary')))?.focus({preventScroll:true});
   });
   remove.classList.add('uf-remove');
   remove.setAttribute('aria-label',text('관심 해제 ','Remove favorite ','Chotsani ')+(item?.name||id));
   row.append(remove);body.append(row);
  }
  list.append(edit,body);return list;
 }

 // The forecast is frozen with the fan's pick. Never use a model recomputed after the result.
 const pair=values=>Array.isArray(values)&&values.length===2&&values.every(v=>Number.isInteger(v)&&v>=0&&v<=99);
 function myPick(m){
  const entry=prefs.picks?.[m.path];
  return entry?.home===m.homeEn&&entry?.away===m.awayEn&&pair(entry.score)?entry:null;
 }
 function eligible(m,now){
  return !m.postponed&&!cancelled(m)&&!m.forfeit&&!finished(m)&&!m.pendingResult&&
   Number.isFinite(dateTime(m))&&dateTime(m)>now;
 }
 function locked(m){
  if(!eligible(m,Date.now()))return true;
  if(m.kind==='league'&&pendingLeagueResultForFixture(m))return true;
  const state=activeMatchPath===m.path?matchCenterScoreState({...m,comp:m.kind}):{};
  return !!(state.live||state.pending||state.played||state.winner);
 }
 function modelScore(m){
  try{
   const forecast=m.kind==='cup'?predictCupMatchWithFriendlyEvidence(m.homeEn,m.awayEn,true,m.kickoffDate)
    :predictSingleMatch(m.homeEn,m.homeKo,m.awayEn,m.awayKo);
   const score=[forecast?.predictedHomeGoals,forecast?.predictedAwayGoals];
   return pair(score)?score:null;
  }catch{return null;}
 }
 function pickLabel(m,entry){
  const parts=[text('내 예상 ','My pick ','Zanga ')+entry.score.join(' : '),
   pair(entry.model)?text('모델 ','Model ')+entry.model.join(' : '):text('모델 예측 없음','No model forecast')];
  if(m.forfeit||cancelled(m)||m.postponed)parts.push(text('적중 판정 제외','Not graded'));
  else if(scored(m)){
   const hit=entry.score[0]===m.homeScore&&entry.score[1]===m.awayScore;
   parts.push(text('실제 ','Final ')+m.homeScore+' : '+m.awayScore+(hit?text(' · 적중',' · Correct'):text(' · 미적중',' · Miss')));
  }else if(m.winnerSide)parts.push(text('점수 미확인','No confirmed score'));
  else if(!eligible(m,Date.now()))parts.push(text('결과 대기','Awaiting result'));
  return parts.join('　·　');
 }
 function pickPanel(m){
  const old=myPick(m);
  if(locked(m))return old?node('p','uf-desc uf-verdict',pickLabel(m,old)):null;
  const box=node('details','uf-pick');
  const label=node('summary','',old?pickLabel(m,old):text('내 예상 점수','Predict the score','Loserani zigoli'));
  const form=node('form','uf-pick-form'),teams=names(m);
  const inputs=teams.map((name,i)=>{
   const field=node('label','uf-side',name);
   const input=node('input','uf-score');input.type='number';input.inputMode='numeric';
   input.min='0';input.max='99';input.step='1';input.required=true;
   input.value=old?String(old.score[i]):'';
   field.append(input);form.append(field);return input;
  });
  const submit=node('button','uf-btn',old?text('예상 수정','Update pick','Sinthani'):text('예상 저장','Save pick','Sungani'));
  submit.type='submit';
  form.append(submit,node('div','uf-desc',text('이 기기에만 저장 · 경기 시작 전까지 수정 가능 · 승부차기 제외',
   'On this device only · Edit until kickoff · Excludes shootouts')));
  form.addEventListener('submit',event=>{
   event.preventDefault();
   if(locked(m)){showShareToast(text('예상이 마감됐어요','Predictions closed'));renderMatch();return;}
   const score=inputs.map(el=>el.valueAsNumber);
   if(!pair(score))return;
   const entry={home:m.homeEn,away:m.awayEn,score,model:modelScore(m)};
   if(!commit({picks:{...read().picks,[m.path]:entry}}))return;
   trackUtdAction('utd_prediction_save',m.kind);
   box.open=false;renderHome();renderMatch();
   $('utdFanMatch').querySelector('.uf-pick summary')?.focus({preventScroll:true});
   showShareToast(text('예상 점수를 저장했어요','Prediction saved','Zasungidwa'));
  });
  box.append(label,form);return box;
 }
 function myPredictions(){
  const items=[...matches.values()].filter(myPick).sort((a,b)=>Number(finished(a))-Number(finished(b))||(finished(a)?-1:1)*(dateOrder(a)-dateOrder(b)));
  if(!items.length)return null;
  const box=node('details','uf-predictions'),body=node('div','uf-body');
  box.open=!!$('utdFanHome')?.querySelector('.uf-predictions')?.open;
  box.append(node('summary','',text('내 예상 점수','My predictions','Zolosera zanga')+' · '+items.length));
  for(const m of items){
   const copy=node('div','uf-copy');
   copy.append(link(m.path,line(m)+' ›','utd_prediction_open'),node('div','uf-desc',pickLabel(m,myPick(m))));
   const row=node('div','uf-line');row.append(copy);
   if(!locked(m)){
    const remove=button('×',()=>{
     if(locked(m)){renderHome();return;}
     const picks={...read().picks};delete picks[m.path];
     if(commit({picks})){renderHome();renderMatch();}
    });
    remove.setAttribute('aria-label',text('예상 삭제 ','Delete pick ')+line(m));row.append(remove);
   }
   body.append(row);
  }
  box.append(body);return box;
 }
 function fixturePath(id,fid){
  return inbox.get(id)||(String(id).startsWith('news:')&&fid?byFixture.get(fid):null);
 }
 function isSaved(id,fid){
  const path=fixturePath(id,fid);return !!path&&prefs.saved.includes(path);
 }
 function isFavoriteMatch(id,fid){
  const m=matches.get(fixturePath(id,fid));if(!m)return false;
  const ids=following();return ids.has(teamKey(m.homeEn))||ids.has(teamKey(m.awayEn));
 }
 function openTrackedMatch(id){
  const path=inbox.get(id);
  if(!path||!(isSaved(id)||isFavoriteMatch(id))||document.body.classList.contains('season-archive'))return false;
  return window.UTDOpenContentLink('#/'+path);
 }
 window.UTDFan={isSaved,isFavoriteMatch,followEntries,openFollowing,openTrackedMatch};
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});else start();
})();
