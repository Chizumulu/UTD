// Build the news desk from the same canonical fixtures used by saved matches.
// No saved preferences, synthetic scores or articles are used as source data.
(function(root){
 'use strict';
 const club='Chizumulu United FC';
 const dayMs=86400000;
 const day=ms=>new Date(ms).toISOString().slice(0,10);
 const add=(date,n)=>day(Date.parse(date+'T00:00Z')+n*dayMs);
 const today=now=>day(now+9*3600000);
 const short=date=>date.slice(5).replace('-','.');
 const valid=m=>m.kickoffDate&&!m.isBye&&!m.movedToWeek&&!m.postponed&&!m.canceled&&!m.cancelled;
 const scored=m=>[m.homeScore,m.awayScore].every(n=>Number.isInteger(n)&&n>=0);
 const done=m=>scored(m)||!!m.winnerSide;
 const own=m=>[m.homeEn,m.awayEn].includes(club);
 const versus=m=>m.homeEn===club?m.awayEn:m.homeEn;
 const time=m=>kickoffUTCMillis(m.kickoffDate,m.kickoffTime||'23:59');
 const dateOf=m=>m.kickoffTime?today(time(m)):m.kickoffDate;
 const order=(a,b)=>time(a)-time(b)||a.path.localeCompare(b.path);
 const ahead=(m,now)=>!done(m)&&!m.pendingResult&&!m.forfeit&&time(m)>now;
 const pid=p=>String(p.statKey??p.number);
 const key=m=>m.kind==='league'?m.rk:m.cupId+':'+m.id;
 function monday(date){
  const dow=new Date(date+'T00:00Z').getUTCDay();
  return add(date,-((dow+6)%7));
 }
 function period(rows,now){
  const start=monday(today(now)),end=add(start,6),prev=add(start,-7);
  return {start,end,previous:rows.filter(m=>dateOf(m)>=prev&&dateOf(m)<start&&done(m)),
   current:rows.filter(m=>dateOf(m)>=start&&dateOf(m)<=end)};
 }
 function roster(){
  return [squadData,formerSquadData].flatMap((list,i)=>list.filter(p=>Number.isInteger(p.number)).map(p=>{
   const id=(i?'F':'')+p.number;
   const history=[...(squadPlayerStats[id]?.history||[]),...(squadPlayerStatsCup[id]?.history||[])];
   const total=field=>(squadPlayerStats[id]?.[field]||0)+(squadPlayerStatsCup[id]?.[field]||0);
   return {id,p,history,apps:total('appearances'),goals:total('goals'),active:!i&&!['released','terminated','transferred','inactive'].includes(p.status)};
  }));
 }
 function milestones(players){
  const list=[];
  for(const entry of players){
   if(!entry.active)continue;
   for(const [field,step,within] of [['goals',5,2],['apps',10,3]]){
    const count=entry[field],gap=step-count%step;
    if(count>0&&gap<=within)list.push({entry,field,count,gap,target:count+gap});
   }
  }
  return list.sort((a,b)=>Number(a.field==='apps')-Number(b.field==='apps')||a.gap-b.gap||b.target-a.target||a.entry.id.localeCompare(b.entry.id));
 }
 function race(ranked,all,now){
  const index=ranked.findIndex(t=>t.nameEn===club);
  if(index<0||ranked.length<2)return null;
  const us=ranked[index],reference=ranked[index===0?1:0];
  const rivals=ranked.filter((t,i)=>t!==us&&(i<5||Math.abs(t.pts-us.pts)<=3));
  // Prefer the nearest confirmed kickoff involving the closest clubs. This is
  // a points comparison, not a forecast of the probability of promotion.
  const games=all.filter(m=>m.kind==='league'&&!own(m)&&ahead(m,now)).flatMap(m=>{
   const involved=rivals.filter(t=>m.homeEn===t.nameEn||m.awayEn===t.nameEn);
   if(!involved.length)return [];
   const team=involved.sort((a,b)=>Math.abs(a.pts-us.pts)-Math.abs(b.pts-us.pts))[0];
   return [{m,team,rank:ranked.indexOf(team)+1,diff:team.pts-us.pts}];
  }).sort((a,b)=>time(a.m)-time(b.m)||Math.abs(a.diff)-Math.abs(b.diff)||a.rank-b.rank);
  return {us,rank:index+1,reference,gap:Math.abs(us.pts-reference.pts),games};
 }
 function lineup(m){
  if(!m||!own(m)||!valid(m)||m.forfeit)return null;
  const manual=m.kind==='league'?matchLineups[m.rk]:cupMatchLineups[key(m)];
  const opposite=m.homeEn===club?m.awayKo:m.homeKo;
  const published=manual&&scored(m)&&(!manual.opponentKo||manual.opponentKo===opposite)&&
   (!manual.opponentEn||manual.opponentEn===versus(m))&&(!manual.date||manual.date===m.kickoffDate);
  const announced=Object.values(announcedMatchLineups).filter(a=>
   a.competition===(m.kind==='league'?'league':m.cupId)&&a.date===m.kickoffDate&&
   a.home===m.homeEn&&a.away===m.awayEn&&(!a.fixtureId||a.fixtureId===(m.fixtureId||m.id))&&
   (m.kind!=='league'||a.round===m.rk&&a.fixtureId===m.fixtureId));
  const lu=published?manual:announced.length===1?announced[0]:null;
  if(lu?.starters?.length!==11||!lu.starters.every(p=>Number.isInteger(p.number))||new Set(lu.starters.map(pid)).size!==11)return null;
  return lu;
 }
 function diffXI(before,after){
  const prior=new Map(before.starters.map(p=>[pid(p),p])),current=new Map(after.starters.map(p=>[pid(p),p]));
  const added=after.starters.filter(p=>!prior.has(pid(p))),out=before.starters.filter(p=>!current.has(pid(p)));
  const moved=after.starters.filter(p=>p.pos&&prior.get(pid(p))?.pos&&p.pos!==prior.get(pid(p)).pos)
   .map(p=>({p,from:prior.get(pid(p)).pos}));
  return {before,after,added,out,moved};
 }
 function comparison(rows,match){
  const after=lineup(match);
  if(!after)return null;
  const previous=rows.filter(m=>m.path!==match.path&&!m.forfeit&&done(m)&&time(m)<time(match)).at(-1);
  const before=lineup(previous);
  return before?{match,previous,...diffXI(before,after)}:null;
 }
 function build(fixtures,now=Date.now()){
  const all=Array.from(fixtures.values()).filter(valid).sort(order);
  const ours=all.filter(own),played=ours.filter(m=>done(m)&&!m.forfeit);
  const next=ours.find(m=>ahead(m,now)),last=played.at(-1);
  const players=roster(),ranked=getRankedTeams('all');
  const announced=ours.find(m=>!done(m)&&lineup(m)&&dateOf(m)>=today(now));
  return {now,all,ours,played,players,ranked,next,last,week:period(ours,now),
   race:race(ranked,all,now),near:milestones(players),xi:comparison(ours,announced||last)};
 }
 function asResult(m){
  const home=m.homeEn===club;
  return {date:m.kickoffDate,path:m.path,forfeit:!!m.forfeit,opponent:versus(m),m,
   us:home?m.homeScore:m.awayScore,them:home?m.awayScore:m.homeScore};
 }
 function routeKm(r,routes){
  const m=r.m;
  if(!routes||r.forfeit)return null;
  let venue;
  if(m){
   if(m.kind!=='league'||m.awayEn!==club||m.venueType==='neutral')return null;
   venue=getTeamVenue(m.homeEn,Number(m.rk.slice(5)));
  }else if(r.ha==='A'&&r.venue){
   venue=leagueData.find(t=>t.venue?.nameKo===r.venue)?.venue;
  }
  if(!Number.isFinite(venue?.lat)||!Number.isFinite(venue.lng))return null;
  const km=routes[venue.lat.toFixed(5)+','+venue.lng.toFixed(5)]?.roadKm;
  return Number.isFinite(km)&&km>=0?km:null;
 }
 function annual(model,year,archive,routes){
  const cutoff=day(model.now+7200000);
  const inYear=d=>!!d&&d.slice(0,4)===String(year)&&d<=cutoff;
  const prior=archive.filter(r=>inYear(r.date)&&r.date<SEASON_START&&Number.isInteger(r.us)&&Number.isInteger(r.them))
    .map(r=>({...r,opponent:r.opp,path:'archive/clubs'}));
  const current=model.ours.filter(m=>inYear(m.kickoffDate)&&scored(m)).map(asResult);
  const rows=[...prior,...current].sort((a,b)=>a.date.localeCompare(b.date));
  const yearKeys=new Map();
  for(const {m,forfeit} of current)if(!forfeit){
   const list=yearKeys.get(key(m))||[];list.push(m);yearKeys.set(key(m),list);
  }
  const counts=model.players.map(e=>{
   const history=e.history.filter(h=>yearKeys.get(h.roundKey)?.some(m=>
    (!h.opponentEn||h.opponentEn===versus(m))&&(!h.opponentKo||h.opponentKo===(m.homeEn===club?m.awayKo:m.homeKo))));
   const aliases=[e.p.nameKo,e.p.nameEn,...(e.p.aliasesKo||[]),...(e.p.aliasesEn||[])].filter(Boolean);
   const oldGoals=prior.filter(r=>!r.forfeit).flatMap(r=>r.scorers||[]).filter(s=>aliases.includes(s.n)).length;
   return {...e,apps:history.length,goals:oldGoals+history.reduce((n,h)=>n+(h.goals||0),0)};
  });
  const leaders=field=>{
   const highest=Math.max(0,...counts.map(e=>e[field]));
   return counts.filter(e=>highest>0&&e[field]===highest);
  };
  const trips=rows.map(r=>routeKm(r,routes)).filter(Number.isFinite);
  const top=rows.filter(r=>!r.forfeit&&r.us>r.them).sort((a,b)=>(b.us-b.them)-(a.us-a.them)||b.us-a.us)[0];
  const wins=rows.filter(r=>r.us>r.them).length,draws=rows.filter(r=>r.us===r.them).length;
  return {year,asOf:cutoff.slice(0,4)===String(year)?cutoff:year+'-12-31',rows,wins,draws,losses:rows.length-wins-draws,
   gf:rows.reduce((n,r)=>n+r.us,0),ga:rows.reduce((n,r)=>n+r.them,0),forfeits:rows.filter(r=>r.forfeit).length,
   top,goals:leaders('goals'),apps:leaders('apps'),lineups:current.filter(r=>lineup(r.m)).length,
   trips:trips.length,km:Math.round(trips.reduce((a,b)=>a+b,0)),routesAvailable:!!routes};
 }

 let fixtures;
 const lang=()=>['ny','chichewa'].includes(new URLSearchParams(location.search).get('lang'))?'ny':isKorean?'ko':'en';
 const tr=(ko,en,ny)=>lang()==='ko'?ko:lang()==='ny'?(ny||en):en;
 const name=p=>tr(p.nameKo||p.nameEn,p.nameEn||p.nameKo);
 const strip=t=>String(t).replace(/\s+FC$/i,'');
 const team=t=>strip(name(t));
 const side=(m,s)=>strip(tr(m[s+'Ko']||m[s+'En'],m[s+'En']));
 const opponent=m=>side(m,m.homeEn===club?'away':'home');
 const player=e=>'player/'+encodeURIComponent(e.id);
 const leagueLabel=()=>tr('승격 경쟁 모니터','Promotion race','Mpikisano wokwera');
 const watchLabel=()=>tr('오늘의 관전 포인트','What to watch','Zoyenera kuyang’ana');
 const xiLabel=()=>tr('선발 변화 분석','Starting XI changes','Kusintha kwa oyamba');
 const nearLabel=()=>tr('기록 달성 임박','Milestones in reach','Pafupi ndi mbiri');
 const weekLabel=()=>tr('주간 치유 브리핑','Chizumulu this week','Sabata ya Chizumulu');
 const heading=()=>tr('기록으로 보는 치유와 리그','Chizumulu & the league in numbers','Chizumulu ndi ligi');
 const season=()=>SEASON_START.slice(0,4)+'/'+String(Number(SEASON_START.slice(0,4))+1).slice(-2);
 const html=(tag,cls,caption)=>{
  const el=document.createElement(tag);el.className=cls;
  if(caption!=null)el.textContent=caption;
  return el;
 };
 function link(path,label,handle){
  const el=html('a','ur-link',label);el.href='#/'+path;
  el.addEventListener('click',event=>{
   if(event.button!==0||event.shiftKey||event.metaKey||event.ctrlKey||event.altKey)return;
   if(handle){event.preventDefault();handle();return;}
   if(path==='league'&&typeof setRankFilter==='function'&&typeof currentRankFilter!=='undefined'&&currentRankFilter!=='all')setRankFilter('all');
   if((path.startsWith('match/')||path.startsWith('cup/'))&&window.UTDOpenContentLink?.(el.hash))event.preventDefault();
  });
  return el;
 }
 function fold(title,cls){
  const panel=html('details','ur-fold '+cls);
  panel.append(html('summary','',title));return panel;
 }
 function row(host,title,value,path,handle){
  const el=path?link(path,'',handle):html('div','');
  el.classList.add('ur-row');
  if(title)el.append(html('span','ur-key',title));
  el.append(html('span','ur-value',value));host.append(el);return el;
 }
 function fixtureText(m){
  return side(m,'home')+(scored(m)?' '+m.homeScore+' – '+m.awayScore+' ':' vs ')+side(m,'away');
 }
 function stamp(m,now){
  const prefix=short(dateOf(m))+' · ';
  if(m.forfeit)return prefix+tr('몰수','Forfeit');
  if(scored(m))return prefix+tr('종료','FT','Yatha');
  if(m.winnerSide)return prefix+tr('승자 확정','Winner known');
  if(!m.kickoffTime)return prefix+tr('시간 미정','Time TBA');
  if(time(m)<=now)return prefix+tr('경기 현황 확인','Check match status');
  const kst=new Date(time(m)+9*3600000).toISOString();
  return prefix+kst.slice(11,16)+' KST · '+(dateOf(m)!==m.kickoffDate?short(m.kickoffDate)+' ':'')+m.kickoffTime+' CAT';
 }
 function matchRow(host,m,now,title=''){
  row(host,(title?title+' · ':'')+stamp(m,now),fixtureText(m),m.path);
 }
 function leagueSummary(r){
  const gap=!r.gap?tr('승점 동률','level on points'):r.rank===1?tr(r.gap+'점 앞섬',r.gap+' pts ahead'):tr(r.gap+'점 차',r.gap+' pts behind');
  return tr('치유 '+r.rank+'위 · '+r.us.pts+'점','Chizumulu #'+r.rank+' · '+r.us.pts+' pts')+' · '+team(r.reference)+' '+gap;
 }
 function raceRows(host,r,skipPath){
  if(!r)return;
  row(host,leagueLabel(),leagueSummary(r),'league');
  const latest=r.games.filter(g=>g.m.path!==skipPath).slice(0,2);
  for(const {m,rank,team:t,diff} of latest){
   const detail=tr(rank+'위 '+team(t)+' · '+t.pts+'점','#'+rank+' '+team(t)+' · '+t.pts+' pts');
   const delta=diff+3;
   const outcome=tr(team(t)+' 승리 시 '+(t.pts+3)+'점 · 치유 현재 승점'+(delta===0?'과 동률':delta>0?'보다 '+delta+'점 높음':'보다 '+(-delta)+'점 낮음'),
    'A win puts '+team(t)+' on '+(t.pts+3)+' pts · '+(delta===0?'level':delta>0?delta+' ahead':-delta+' behind'));
   const item=row(host,short(dateOf(m))+' · '+detail,fixtureText(m),m.path);
   item.append(html('span','ur-note',outcome));
  }
  if(latest.length)host.append(html('p','ur-note',tr('선두권·치유와 승점 3점 이내 팀의 다음 리그 경기입니다. 다른 경기와 골득실은 반영하지 않습니다.',
   'Next games of the top five or teams within three points of Chizumulu. Other matches and goal difference are excluded.')));
 }
 function distance(n){
  return name(n.entry.p)+' · '+(n.field==='goals'
   ?tr(n.target+'골까지 '+n.gap+'골',n.gap+' to reach '+n.target+' goals')
   :tr(n.target+'경기까지 '+n.gap+'경기',n.gap+' to reach '+n.target+' appearances'));
 }
 function nearRows(host,data){
  const picked=new Set();
  for(const n of data.near){
   if(picked.has(n.entry.id))continue;
   picked.add(n.entry.id);
   row(host,season()+tr(' 공식전',' competitive'),distance(n),player(n.entry));
   if(picked.size===3)break;
  }
  const recent=data.all.filter(m=>m.kind==='league'&&scored(m)&&!m.forfeit).at(-1);
  if(recent)matchRow(host,recent,data.now,tr('최근 리그 결과','Latest league result'));
  const best=topScorersData.filter(s=>Number.isInteger(s.goals)&&s.goals>0).sort((a,b)=>b.goals-a.goals)[0];
  if(best)row(host,tr('리그 최다 득점','League top scorer'),name(best)+' · '+best.goals+tr('골',' goals'),'scorers',()=>{
   if(best.key&&typeof openPlayerModal==='function')openPlayerModal(best.key);else location.hash='#/scorers';
  });
 }
 function playerName(p,players){
  const found=players.find(e=>e.id===pid(p));
  return found?name(found.p):name(p)||'#'+p.number;
 }
 function changeRows(host,data,xi,inside){
  const luName=p=>playerName(p,data.players);
  const label=short(dateOf(xi.match))+' · '+opponent(xi.match);
  row(host,label,tr('선발 '+xi.added.length+'명 변경',xi.added.length+' changes')+' · '+
   (xi.before.formation||'–')+' → '+(xi.after.formation||'–'),inside?null:xi.match.path);
  if(xi.added.length){
   row(host,tr('선발 합류','Into the XI'),xi.added.map(luName).join(', '));
   row(host,tr('선발 제외','Out of the XI'),xi.out.map(luName).join(', '));
  }
  if(xi.moved.length)row(host,tr('포지션 이동','Position changes'),xi.moved.map(({p,from})=>luName(p)+' '+from+' → '+p.pos).join(', '));
  matchRow(host,xi.previous,data.now,tr('직전 공식전','Previous competitive match'));
 }
 function focusRows(host,data,m,inside){
  if(!inside)matchRow(host,m,data.now,tr('다음 공식전','Next match'));
  const isCup=m.kind==='cup',neutral=m.venueType==='neutral';
  const sideLabel=neutral?tr('중립 경기','Neutral'):m.homeEn===club?tr('홈','Home'):tr('원정','Away');
  const venue=tr(m.venueKo||m.venueEn,m.venueEn);
  const opponentRank=data.ranked.findIndex(t=>t.nameEn===versus(m));
  const theme=isCup?tr('컵대회 · '+sideLabel,'Cup · '+sideLabel):tr('리그 · '+sideLabel,'League · '+sideLabel);
  const previous=data.played.filter(g=>time(g)<time(m));
  const last=previous.at(-1);
  const meeting=previous.filter(g=>versus(g)===versus(m)).at(-1);
  if(meeting)row(host,tr('이번 시즌 최근 맞대결','Last meeting this season'),fixtureText(meeting),meeting.path);
  else if(opponentRank>=0)row(host,theme,opponent(m)+tr(' 리그 '+(opponentRank+1)+'위',' #'+(opponentRank+1))+' · '+data.ranked[opponentRank].pts+tr('점',' pts'),'league');
  else row(host,theme,[opponent(m),venue].filter(Boolean).join(' · '),inside?null:m.path);
  if(last){
   const scorers=data.players.filter(e=>e.history.some(h=>h.roundKey===key(last)&&h.goals>0&&(!h.opponentKo||h.opponentKo===(last.homeEn===club?last.awayKo:last.homeKo))));
   const star=scorers.filter(e=>e.active&&!e.p.isInjured).sort((a,b)=>b.goals-a.goals)[0];
   if(star)row(host,tr('직전 공식전 득점','Scored last time out'),tr(name(star.p)+', 두 경기 연속 골 도전',name(star.p)+' · on target again?'),player(star));
   else matchRow(host,last,data.now,tr('직전 공식전','Last time out'));
  }
  const n=data.near.find(item=>!item.entry.p.isInjured);
  if(n)row(host,nearLabel()+' · '+season(),distance(n),player(n.entry));
 }
 function weekly(data){
  const w=data.week;
  const panel=fold(weekLabel()+'　'+short(w.start)+' – '+short(w.end),'ur-week');
  const body=html('div','ur-list');panel.append(body);
  for(const m of w.previous)matchRow(body,m,data.now,tr('지난주','Last week'));
  for(const m of w.current)matchRow(body,m,data.now,tr('이번 주','This week'));
  if(!w.current.length)body.append(html('p','ur-note',tr('이번 주에 확인된 치유 공식전이 없어요.','No confirmed Chizumulu fixtures this week.')));
  if(data.next&&dateOf(data.next)>w.end)matchRow(body,data.next,data.now,tr('다음 경기','Up next'));
  if(data.race)row(body,tr('현재 리그 순위','Standings'),leagueSummary(data.race),'league');
  const game=data.race?.games.find(g=>dateOf(g.m)<=w.end);
  if(game)matchRow(body,game.m,data.now,tr('승격 경쟁','Promotion race'));
  body.append(link('news/report',tr('주차별 리포트 보기','Weekly reports','Malipoti a sabata')));
  return panel;
 }

 const yearLabel=y=>tr(y+' 연말 결산',y+' year in review',y+' Chidule cha chaka');
 function yearCopy(y){
  const list=arr=>arr.map(e=>name(e.p)).join(' · ');
  const lines=[
   [tr('최다 득점','Most goals'),y.goals.length?list(y.goals)+'　'+y.goals[0].goals+tr('골',' goals'):'–'],
   [tr('최다 출전','Most appearances')+' · '+tr('명단 '+y.lineups+'경기 기준',y.lineups+' lineups'),y.apps.length?list(y.apps)+'　'+y.apps[0].apps+tr('경기',' apps'):'–']
  ];
  if(y.top){
   const r=y.top;
   const opp=r.m?opponent(r.m):tr((typeof ARCHIVE_NAME_KO!=='undefined'&&ARCHIVE_NAME_KO[r.opp])||r.opp,r.opp);
   lines.push([tr('최다 점수 차 승리','Biggest win')+' · '+short(r.date),strip(opp)+'　'+r.us+' – '+r.them]);
  }
  lines.push([tr('리그 원정 육로 · 확인된 '+y.trips+'경기','League road distance · '+y.trips+' trips'),
   y.trips?tr('편도 합계 약 ','Est. one-way total ')+y.km.toLocaleString('en-US')+' km':tr('거리 자료 없음','Distance unavailable')]);
  return {
   period:y.year+'.01.01 – '+y.asOf.replace(/-/g,'.')+' CAT',
   total:tr('공식전 '+y.rows.length+'경기',y.rows.length+' competitive games'),
   results:tr(y.wins+'승 '+y.draws+'무 '+y.losses+'패',y.wins+'W  '+y.draws+'D  '+y.losses+'L'),
   goals:tr(y.gf+'득점 · '+y.ga+'실점',y.gf+' scored · '+y.ga+' conceded'),
   note:tr('점수가 확인된 리그·컵 경기 기준 · 몰수 '+y.forfeits+'경기 포함',
    'Scored league and cup games · '+y.forfeits+' forfeits included'),lines
  };
 }
 function cardImage(y,c){
  const canvas=html('canvas','ur-canvas');canvas.width=1080;canvas.height=1350;
  const ctx=canvas.getContext('2d');
  function put(str,x,bottom,size,color,weight=700){
   ctx.font=weight+' '+size+'px "Pretendard Variable", "Malgun Gothic", sans-serif';
   ctx.fillStyle=color;ctx.fillText(str,x,bottom,Math.min(936,ctx.measureText(str).width+1));
  }
  ctx.fillStyle='#f4f7f6';ctx.fillRect(0,0,1080,1350);
  ctx.fillStyle='#103e3b';ctx.fillRect(0,0,1080,475);
  ctx.fillStyle='#6de7bd';ctx.fillRect(72,59,48,8);
  put('CHIZUMULU UNITED FC',137,75,30,'#c9fae9');
  put(yearLabel(y.year),72,183,85,'#fff',800);
  put(c.period,72,243,34,'#c9fae9',500);
  put(c.results,72,363,91,'#fff',800);
  put(c.total+'　/　'+c.goals,72,427,39,'#e2fff3',600);
  c.lines.forEach(([title,value],i)=>{
   const top=527+i*164;
   put(title,72,top+17,32,'#36665e',600);
   put(value,72,top+85,49,'#142e2c',750);
   ctx.fillStyle='#cadbd6';ctx.fillRect(72,top+121,936,2);
  });
  put(c.note,72,1215,30,'#38605a',500);
  put('chizumulu.github.io/UTD',72,1284,31,'#103e3b');
  return canvas;
 }
 function control(label,handler){
  const b=html('button','uf-btn',label);b.type='button';b.addEventListener('click',handler);return b;
 }
 async function jumpArchive(r){
  if(typeof loadArchiveView==='function')await loadArchiveView();
  openSeasonArchive({tab:'clubs',team:club});
  const stamp=r.date.slice(2).replace(/-/g,'.');
  const found=Array.from(document.querySelectorAll('.archive-match-date')).find(el=>el.textContent===stamp);
  if(found){
   const target=found.closest('li');target.tabIndex=-1;
   target.focus({preventScroll:true});target.scrollIntoView({block:'center'});
  }
 }
 function yearBody(body,y){
  if(!y.rows.length){
   body.replaceChildren(html('p','ur-note',tr('올해 확인된 공식전 결과가 없어요.','No confirmed results this year.')));return;
  }
  const c=yearCopy(y),stats=html('div','ur-list'),card=html('div','ur-poster');
  const wrap=html('div','ur-year-grid'),actions=html('div','ur-actions');
  wrap.append(card,stats);
  const status=html('p','ur-note');status.setAttribute('role','status');
  body.replaceChildren(wrap,status);
  const canvas=cardImage(y,c);
  canvas.setAttribute('role','img');canvas.setAttribute('aria-label',yearLabel(y.year)+' · '+c.results);
  card.append(canvas,actions);
  row(stats,c.period+' · '+c.total,c.results+' · '+c.goals);
  for(const [i,entries] of [y.goals,y.apps].entries()){
   if(!entries.length)continue;
   const group=row(stats,c.lines[i][0],'');
   const value=group.lastElementChild;
   entries.forEach((entry,j)=>{
    if(j)value.append(' · ');
    value.append(link(player(entry),name(entry.p)));
   });
   value.append('　'+(i?entries[0].apps+tr('경기',' apps'):entries[0].goals+tr('골',' goals')));
  }
  if(y.top)row(stats,...c.lines[2],y.top.path,y.top.m?null:()=>jumpArchive(y.top).catch(()=>{status.textContent=tr('지난 시즌을 열 수 없어요.','Archive unavailable.');}));
  row(stats,...c.lines.at(-1),'venues',()=>{showView('venues');setVenueMode('travel');});
  stats.append(html('p','ur-note',c.note+'. '+tr('승부차기 제외. 개인 기록은 확인된 명단과 득점자만 합산하며, 거리는 은카타베이 항구부터 구장까지의 편도 추정치입니다.',
   'Excludes shootouts. Player totals use known lineups and scorers only. Road distances are estimated from Nkhata Bay port.')));
  if(!y.routesAvailable)stats.append(html('p','ur-note',tr('거리 정보를 불러오지 못했어요.','Travel data unavailable.')));
  const filename='chizumulu-'+y.year+'.png';
  canvas.toBlob(blob=>{
   if(!blob){status.textContent=tr('이미지를 만들 수 없어요.','Image unavailable.');return;}
   function download(){
    const a=html('a','');a.download=filename;a.href=URL.createObjectURL(blob);a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href),30000);
   }
   const save=control(tr('이미지 저장','Save image','Sungani chithunzi'),download);
   save.dataset.urSave='png';
   const share=control(tr('공유','Share','Gawani'),async()=>{
    try{
     const files=[new File([blob],filename,{type:'image/png'})];
     if(navigator.share&&navigator.canShare?.({files})){
      await navigator.share({title:yearLabel(y.year),files});return;
     }
     if(navigator.share){
      await navigator.share({title:yearLabel(y.year),text:[yearLabel(y.year),c.results,c.goals].join(' · '),url:new URL('./#/news',location.href).href});return;
     }
     download();status.textContent=tr('저장된 이미지를 공유해 주세요.','Share the saved image.');
    }catch(e){
     if(e.name!=='AbortError')status.textContent=tr('이미지를 저장한 후 공유해 주세요.','Save the image to share it.');
    }
   });
   actions.append(save,share);
  },'image/png');
 }
 function yearPanel(data){
  const date=day(data.now+7200000);
  const year=Number(date.slice(0,4))-(date.slice(5,7)==='12'?0:1);
  if(year<Number(SEASON_START.slice(0,4)))return null;
  const panel=fold(yearLabel(year),'ur-year'),body=html('div','ur-year-content');panel.append(body);
  let started=false;
  async function load(){
   if(started)return;started=true;
   body.replaceChildren(html('p','ur-note',tr('두 시즌의 기록을 합산하고 있어요.','Loading records across seasons…')));
   try{
    const ok=await loadArchiveData();
    if(!ok||!Array.isArray(ARCHIVE_2526.chizumuluMatches))throw Error('archive');
    let routes=null;
    try{await loadVenueRoutes();routes=venueRoutes.routes;}catch{}
    if(!panel.isConnected)return;
    yearBody(body,annual(data,year,ARCHIVE_2526.chizumuluMatches,routes));
   }catch{
    started=false;
    body.replaceChildren(html('p','ur-note',tr('연간 기록을 불러오지 못했어요.','Year records unavailable.')),
     control(tr('다시 시도','Retry','Yesaninso'),load));
   }
  }
  panel.addEventListener('toggle',()=>{if(panel.open)load();});
  return panel;
 }

 function storyGrid(data){
  const grid=html('div','ur-stories');
  function story(id,title,primary,sub,path){
   const a=link(path,'');a.classList.add('ur-story');a.dataset.record=id;
   a.append(html('span','ur-key',title),html('strong','',primary),html('span','ur-note',sub));
   grid.append(a);
  }
  const r=data.race;
  if(r){
   story('race',leagueLabel(),tr('치유 '+r.rank+'위 · 승점 '+r.us.pts,'Chizumulu #'+r.rank+' · '+r.us.pts+' pts'),
    tr(r.rank===1?'2위 ':'선두 ',r.rank===1?'#2 ':'#1 ')+team(r.reference)+' · '+
     (r.gap?tr(r.gap+'점 차',r.gap+' pt gap'):tr('승점 동률','level on points')),'league');
  }
  const n=data.near[0];
  if(n)story('near',nearLabel(),distance(n),season()+tr(' 공식전 '+n.entry.apps+'경기 '+n.entry.goals+'골',
   ' · '+n.entry.apps+' apps · '+n.entry.goals+' goals'),player(n.entry));
  const focus=data.xi?.match===data.next?data.xi.match:data.next||data.last;
  if(focus){
   const change=data.xi?.match===focus;
   story('fixture',change?xiLabel():done(focus)?tr('최근 경기','Last match'):watchLabel(),
    fixtureText(focus),change?tr('직전 공식전 대비 '+data.xi.added.length+'명 변경',data.xi.added.length+' changes from last match'):stamp(focus,data.now),focus.path);
  }
  return grid;
 }
 function desk(){
  if(!fixtures?.size||document.body.classList.contains('season-archive'))return null;
  const data=build(fixtures),host=html('section','ur-desk');
  host.setAttribute('aria-label',heading());
  host.append(html('h3','ctn-editorial-heading',heading()),storyGrid(data));
  const extra=fold(tr('경쟁팀 일정과 선수 기록 더 보기','Rivals and player records','Mbiri ya matimu ndi osewera'),'ur-more');
  const columns=html('div','ur-cols'),a=html('div','ur-list'),b=html('div','ur-list');
  raceRows(a,data.race);b.append(html('h4','ur-title',nearLabel()));nearRows(b,data);
  columns.append(a,b);extra.append(columns);host.append(extra);
  if(data.next||data.xi){
   const label=[data.next?watchLabel():'',data.xi?xiLabel():''].filter(Boolean).join(' · ');
   const panel=fold(label,'ur-preview'),grid=html('div','ur-cols');
   if(data.next){
    const focus=html('div','ur-list');focusRows(focus,data,data.next,false);grid.append(focus);
   }
   if(data.xi){
    const changes=html('div','ur-list');changeRows(changes,data,data.xi,false);grid.append(changes);
   }
   panel.append(grid);host.append(panel);
  }
  host.append(weekly(data));
  const year=yearPanel(data);if(year)host.append(year);
  host.dataset.day=today(data.now);host.dataset.lang=lang();
  return host;
 }
 function home(){
  if(!fixtures?.size)return null;
  const old=document.querySelector('#utdFanHome > .ur-home');
  if(old&&old.dataset.lang===lang()&&old.dataset.day===today(Date.now()))return old;
  const box=fold(heading()+' · '+weekLabel(),'ur-home');
  box.dataset.lang=lang();box.dataset.day=today(Date.now());
  box.addEventListener('toggle',()=>{
   if(!box.open)return;
   const existing=box.querySelector('.ur-desk');
   if(existing?.dataset.day===today(Date.now())&&existing.dataset.lang===lang())return;
   existing?.remove();
   const content=desk();
   if(content){
    content.querySelector('h3')?.remove();
    box.append(content);
   }
  });
  return box;
 }
 function match(m){
  if(!fixtures?.size||!own(m)||m.forfeit||!valid(m))return null;
  const data=build(fixtures),xi=comparison(data.ours,m);
  const preview=ahead(m,data.now);
  if(!xi&&!preview)return null;
  const box=fold(xi?xiLabel()+' · '+tr(xi.added.length+'명 변경',xi.added.length+' changes'):watchLabel(),'ur-match');
  const body=html('div','ur-list');box.append(body);
  if(xi)changeRows(body,data,xi,true);
  if(preview){
   if(xi)body.append(html('h4','ur-title',watchLabel()));
   focusRows(body,data,m,true);
  }
  return box;
 }
 function refresh(){
  if(!fixtures?.size)return;
  for(const el of document.querySelectorAll('.ur-desk')){
   if(!el.isConnected)continue;
   const fresh=desk();if(!fresh)continue;
   for(const open of el.querySelectorAll('details[open]')){
    const target=fresh.querySelector('.'+open.classList[1]);if(target)target.open=true;
   }
   el.replaceWith(fresh);
  }
 }
 let lastDay=today(Date.now()),lastCheck=Date.now();
 function rollover(){
  if(document.hidden||!fixtures)return;
  const now=Date.now(),current=today(now);
  const boundary=lastDay!==current||day(now+7200000)!==day(lastCheck+7200000);
  if(boundary||Array.from(fixtures.values()).some(m=>valid(m)&&!done(m)&&lastCheck<time(m)&&time(m)<=now))refresh();
  lastDay=current;lastCheck=now;
 }
 function connect(map){
  fixtures=map;
  document.addEventListener('visibilitychange',rollover);
  window.addEventListener('pageshow',rollover);
  setInterval(rollover,60000);
 }
 root.UTDRecords={connect,desk,home,match};
})(window);
