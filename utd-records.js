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
  function targets(field,count){
    if(field==='apps')return [10,20,30,50,100];
    if(field==='goals'||field==='assists')return [5,10,15,20,30,50];
    return Array.from({length:Math.floor(count/5)+1},(_,i)=>5*(i+1));
  }
  function milestones(players){
  const list=[];
  for(const entry of players){
   if(!entry.active)continue;
      for(const [field,within] of [['goals',2],['apps',3]]){
        const count=entry[field],target=targets(field,count).find(n=>n>count),gap=target-count;
        if(count>0&&gap<=within)list.push({entry,field,count,gap,target});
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

 // Read official appearances by both fixture and opponent. A rescheduled round
 // can contain more than one fixture for the same club.
 function appearance(e,m){
  const hits=e.history.filter(h=>h.roundKey===key(m)&&
   (!h.opponentEn||h.opponentEn===versus(m))&&
   (!h.opponentKo||h.opponentKo===(m.homeEn===club?m.awayKo:m.homeKo)));
  return hits.length===1?hits[0]:null;
 }
 function form(data,e){
  const games=data.played.filter(scored).slice(-5).reverse().map(m=>{
   const h=appearance(e,m),lu=lineup(m);
   const unknown=!h&&(!lu||lu.substitutionsUnconfirmed||!Array.isArray(lu.subsIn));
   return {m,h,unknown};
  });
  const apps=games.map(g=>g.h).filter(Boolean);
  return {games,apps:apps.length,starts:apps.filter(h=>h.wasStarter).length,
   goals:apps.reduce((n,h)=>n+(h.goals||0),0),assists:apps.reduce((n,h)=>n+(h.assists||0),0)};
 }
 function best(list,field){
  const high=Math.max(0,...list.map(x=>x[field]));
  return list.filter(x=>high>0&&x[field]===high);
 }
 function streaks(rows,holds){
  const out=[];let run=[];
  for(const r of rows){
   if(holds(r))run.push(r);
   else if(run.length){out.push(run);run=[];}
  }
  if(run.length)out.push(run);
  return out;
 }
 function historyBook(data,archive){
  const old=archive.filter(r=>r.date&&r.date<SEASON_START&&Number.isInteger(r.us)&&Number.isInteger(r.them))
   .map(r=>({...r,path:'archive/clubs'})).sort((a,b)=>a.date.localeCompare(b.date)||a.md-b.md);
  const current=data.ours.filter(scored).map(asResult);
  const rows=[...old,...current],onField=rows.filter(r=>!r.forfeit);
  const people=data.players.map(e=>({...e,goals:e.goals}));
  const names=new Map(),historical=new Map();
  for(const e of people){
   for(const n of new Set([e.p.nameKo,e.p.nameEn,...(e.p.aliasesKo||[]),...(e.p.aliasesEn||[])].filter(Boolean))){
    names.set(n,names.has(n)?null:e);
   }
  }
  for(const r of old)if(!r.forfeit)for(const {n} of r.scorers||[]){
   if(!n)continue;
   const e=names.get(n);
   if(e){e.goals++;continue;}
   if(!historical.has(n))historical.set(n,{p:{nameKo:n},goals:0,apps:0,source:r});
   historical.get(n).goals++;
  }
  // A campaign boundary always closes a run. Official winning runs include
  // walkovers. Biggest wins and clean sheets refer to play on the pitch.
  const runs=[old,current].flatMap(list=>streaks(list,r=>r.us>r.them));
  const wins=onField.filter(r=>r.us>r.them).sort((a,b)=>(b.us-b.them)-(a.us-a.them)||b.us-a.us);
  return {old,rows,forfeits:rows.length-onField.length,runs:best(runs,'length'),
   big:wins.filter(r=>r.us-r.them===wins[0].us-wins[0].them),
   goals:best([...people,...historical.values()],'goals'),apps:best(people,'apps'),
   wins:rows.filter(r=>r.us>r.them).length,draws:rows.filter(r=>r.us===r.them).length};
 }
 function leagueResults(data){
  return data.all.filter(m=>m.kind==='league'&&scored(m)&&dateOf(m)<=today(data.now));
 }
 function perspective(m,team){
  const home=m.homeEn===team,gf=home?m.homeScore:m.awayScore,ga=home?m.awayScore:m.homeScore;
  return {gf,ga,pts:gf===ga?1:gf>ga?3:0};
 }
 function rivalForm(data){
  const results=leagueResults(data).filter(m=>!m.forfeit);
  return data.ranked.flatMap((t,i)=>{
   if(!data.race||t.nameEn===club||(i>=5&&Math.abs(t.pts-data.race.us.pts)>3))return [];
   const games=results.filter(m=>[m.homeEn,m.awayEn].includes(t.nameEn)).slice(-6);
   function totals(rows){
    const x={gf:0,ga:0,pts:0,n:rows.length};
    for(const m of rows){
     const r=perspective(m,t.nameEn);x.gf+=r.gf;x.ga+=r.ga;x.pts+=r.pts;
    }
    return x;
   }
   return [{t,rank:i+1,last:games.at(-1),recent:totals(games.slice(-3)),previous:games.length===6?totals(games.slice(0,3)):null}];
  });
 }
 function upset(m,results){
  if(m.homeScore===m.awayScore)return null;
  const [winner,loser]=m.homeScore>m.awayScore?[m.homeEn,m.awayEn]:[m.awayEn,m.homeEn];
  const pts=t=>results.filter(g=>dateOf(g)<dateOf(m)&&[g.homeEn,g.awayEn].includes(t))
   .reduce((n,g)=>n+perspective(g,t).pts,0);
  const gap=pts(loser)-pts(winner);
  return gap>=5?{m,winner,gap}:null;
 }
 function weekNumbers(data){
  const results=leagueResults(data),played=results.filter(m=>!m.forfeit);
  const thisWeek=monday(today(data.now));
  const start=played.length?monday(dateOf(played.at(-1))):thisWeek;
  const end=add(start,6),games=played.filter(m=>dateOf(m)>=start&&dateOf(m)<=end);
  const totals=new Map(),shutouts=[],surprises=[];
  for(const m of games){
   for(const t of [m.homeEn,m.awayEn]){
    if(!totals.has(t))totals.set(t,{t,gf:0,matches:[]});
    const line=totals.get(t),{gf,ga}=perspective(m,t);
    line.gf+=gf;line.matches.push(m);
    if(!ga)shutouts.push({m,t});
   }
   const surprise=upset(m,results);
   if(surprise)surprises.push(surprise);
  }
  return {start,end,thisWeek,games,leaders:best([...totals.values()],'gf'),shutouts,surprises,
   total:games.reduce((n,m)=>n+m.homeScore+m.awayScore,0)};
 }
 function highlights(data){
  const games=data.played.filter(scored),moments=[];
  for(const e of data.players){
   if(!e.goals)continue;
   const apps=games.map(m=>({m,h:appearance(e,m)})).filter(x=>x.h);
   const first=apps.find(x=>x.h.goals>0);
   if(!first)continue;
   for(const x of apps){
    if(x!==first&&!(x.h.goals>=2))continue;
    moments.push({m:x.m,e,goals:x.h.goals,first:x===first,onFirstApp:x===first&&x===apps[0]});
   }
  }
  const runs=streaks(data.played.map(asResult),r=>r.them===0&&Number.isInteger(r.us));
  for(const run of runs)if(run.length>=2)moments.push({m:run.at(-1).m,run});
  return moments.sort((a,b)=>order(b.m,a.m)||(b.goals||0)-(a.goals||0));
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
   const outcome=tr(team(t)+' 승리 → 승점 '+(t.pts+3)+'점 · '+(delta===0?'치유와 승점이 같아져요':delta>0?'치유보다 '+delta+'점 앞서요':'치유보다 '+(-delta)+'점 뒤져요'),
    'A win puts '+team(t)+' on '+(t.pts+3)+' pts · '+(delta===0?'level':delta>0?delta+' ahead':-delta+' behind'));
   const item=row(host,short(dateOf(m))+' · '+detail,fixtureText(m),m.path);
   item.append(html('span','ur-note',outcome));
  }
  if(latest.length)host.append(html('p','ur-note',tr('리그 5위 안에 들거나 치유와 승점 차가 3점 이내인 팀의 경기예요. 이기면 치유의 현재 승점과 얼마나 차이 나는지 보여줘요.',
   'Next games of the top five or teams within three points of Chizumulu. Other matches and goal difference are excluded.')));
 }
 function distance(n){
  return name(n.entry.p)+' · '+(n.field==='goals'
   ?tr(n.target+'골까지 '+n.gap+'골',n.gap+' to reach '+n.target+' goals')
   :tr(n.target+'경기까지 '+n.gap+'경기',n.gap+' to reach '+n.target+' appearances'));
 }
 function progress(item,n){
  const meter=html('span','ur-progress');
  const bar=html('progress','');
  bar.max=n.target;bar.value=n.count;
  bar.setAttribute('aria-label',distance(n));
  meter.append(bar,html('b','',n.count+' / '+n.target+ (n.field==='goals'?tr('골',' goals'):tr('경기',' apps'))));
  item.append(meter);
 }
 function nearRows(host,data,home=false){
  const picked=new Set();
  for(const n of data.near){
   if(picked.has(n.entry.id))continue;
   picked.add(n.entry.id);
   const item=row(host,season()+tr(' 공식전',' competitive'),distance(n),player(n.entry));
   if(home)progress(item,n);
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
 function xiPortrait(entry,p){
  const face=html('span','ur-xi-face',p.number);
  face.setAttribute('aria-hidden','true');
  if(!entry)return face;
  // Never use the current shirt number's cutout for a former player.
  const fallback=entry.p.photoSrc;
  const cutout=entry.id===String(p.number)?p.number+'L.png':'';
  if(!cutout&&!fallback)return face;
  const img=html('img',cutout?'ur-xi-cut':'');
  img.alt='';img.loading='lazy';img.decoding='async';
  img.onerror=()=>{
   if(img.className&&fallback){img.className='';img.src=fallback;}
   else img.remove();
  };
  img.src=cutout||fallback;face.append(img);
  return face;
 }
 function xiItem(players,p,from,bench){
  const entry=players.find(e=>e.id===pid(p));
  const item=html(entry?'button':'div','ur-xi-item');
  if(entry){
   item.type='button';item.classList.add('lineup-squad-link');
   item.dataset.playerNumber=entry.id;
  }
  const info=html('span','ur-xi-person');
  info.append(html('strong','',playerName(p,players)));
  item.append(xiPortrait(entry,p),info);
  if(from){
   const shift=html('span','ur-xi-shift');
   shift.append(html('b','',from),html('span','','→'),html('b','',p.pos));
   item.append(shift);
  }else{
   info.append(html('small','',['#'+p.number,p.pos,bench].filter(Boolean).join(' · ')));
  }
  return item;
 }
 function matchChanges(box,body,data,xi){
  box.classList.add('ur-xi');
  const summary=box.querySelector('summary');
  const count=xi.added.length;
  summary.append(html('span','ur-xi-count',tr(count+'명 변경',count+(count===1?' change':' changes'),'Asintha '+count)));
  const before=xi.before.formation,after=xi.after.formation;
  if(after){
   const shape=html('span','ur-xi-shape');
   if(before&&before!==after)shape.append(html('span','',before),html('span','','→'));
   shape.append(html('b','',before===after?tr(after+' 유지',after+' unchanged',after+' sipanasinthe'):after));
   summary.append(shape);
  }
  const grid=html('div','ur-xi-grid');
  function group(cls,arrow,title,items){
   const section=html('section',cls),caption=html('h4','ur-xi-heading');
   const icon=html('span','',arrow);icon.setAttribute('aria-hidden','true');
   caption.append(icon,html('span','',title));
   section.append(caption,...items);grid.append(section);
  }
  if(count){
   // Only describe removals as bench moves if this match confirms them.
   const bench=new Set([...(xi.after.bench||[]),...(xi.after.announcedBench||[]),...(xi.after.subsIn||[])].map(pid));
   for(const id of xi.after.subsUnused||[])bench.add(String(id));
   const allOnBench=xi.out.every(p=>bench.has(pid(p)));
   group('ur-in','↗',tr('선발 합류','Into the XI','Olowa m’gulu'),xi.added.map(p=>xiItem(data.players,p)));
   group('ur-out','↙',allOnBench?tr('벤치 이동','To the bench','Pa benchi'):tr('선발 제외','Out of the XI','Otuluka m’gulu'),
    xi.out.map(p=>xiItem(data.players,p,null,!allOnBench&&bench.has(pid(p))?tr('벤치','Bench','Benchi'):'')));
  }
  if(xi.moved.length)group('ur-move','⇄',tr('포지션 이동','Position changes','Kusintha malo'),
   xi.moved.map(({p,from})=>xiItem(data.players,p,from)));
  if(!count)body.append(html('p','ur-note',tr('선발 명단 그대로','Unchanged XI','Oyamba sanasinthe')));
  if(count||xi.moved.length)body.append(grid);
  const m=xi.previous,prev=link(m.path,'');
  prev.classList.add('ur-xi-prev');
  prev.append(html('strong','',tr('직전 공식전','Previous competitive match','Masewera apitawo')),html('span','',short(dateOf(m))));
  const score=html('span','ur-xi-score',fixtureText(m));
  for(const side of ['homeEn','awayEn']){
   const src=typeof cupLogoSrc==='function'?cupLogoSrc(m[side]):'';
   if(!src)continue;
   const logo=html('img','');logo.alt='';logo.loading='lazy';logo.onerror=()=>logo.remove();logo.src=src;
   if(side==='homeEn')score.prepend(logo);else score.append(logo);
  }
  prev.append(score);body.append(prev);
 }
 function changeRows(host,data,xi){
  const luName=p=>playerName(p,data.players);
  const label=short(dateOf(xi.match))+' · '+opponent(xi.match);
  const before=xi.before.formation,after=xi.after.formation;
  const shape=before&&after?(before===after?tr(after+' 유지',after+' unchanged'):before+' → '+after):after;
  const count=xi.added.length;
  const changes=count?tr('선발 '+count+'명 변경',count+' changes'):tr('선발 명단 그대로','Unchanged XI');
  row(host,label,[changes,shape].filter(Boolean).join(' · '),xi.match.path);
  if(xi.added.length){
   row(host,tr('선발 합류','Into the XI'),xi.added.map(luName).join(', ')).classList.add('ur-in');
   row(host,tr('선발 제외','Out of the XI'),xi.out.map(luName).join(', ')).classList.add('ur-out');
  }
  if(xi.moved.length)row(host,tr('포지션 이동','Position changes'),xi.moved.map(({p,from})=>luName(p)+' '+from+' → '+p.pos).join(', ')).classList.add('ur-move');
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
 function weekly(data,home=false){
  const w=data.week;
  const panel=fold(weekLabel()+'　'+short(w.start)+' – '+short(w.end),'ur-week');
  const body=html('div','ur-list');panel.append(body);
  const section=title=>{
   if(!home)return body;
   const col=html('section','ur-week-part');
   col.append(html('h4','ur-title',title));body.append(col);return col;
  };
  const fixtures=section(tr('경기 일정과 결과','Matches'));
  for(const m of w.previous)matchRow(fixtures,m,data.now,tr('지난주','Last week'));
  for(const m of w.current)matchRow(fixtures,m,data.now,tr('이번 주','This week'));
  if(!w.current.length)fixtures.append(html('p','ur-note',tr('이번 주 치유 공식전은 아직 잡히지 않았어요.','No confirmed Chizumulu fixtures this week.')));
  if(data.next&&dateOf(data.next)>w.end)matchRow(fixtures,data.next,data.now,tr('다음 경기','Up next'));
  if(data.race)row(section(tr('리그 순위','Table')),tr('현재 리그 순위','Standings'),leagueSummary(data.race),'league');
  const game=data.race?.games.find(g=>dateOf(g.m)<=w.end);
  if(game)matchRow(section(tr('승격 경쟁','Promotion race')),game.m,data.now,home?'':tr('승격 경쟁','Promotion race'));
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
  if(body.closest('.ur-home')){
   const preview=fold(tr('공유 이미지 미리보기','Preview share image'),'ur-share-preview');
   preview.append(canvas);card.append(preview,actions);
   wrap.append(card);
  }else card.append(canvas,actions);
  row(stats,c.period+' · '+c.total,c.results+' · '+c.goals);
  for(const [i,entries] of [y.goals,y.apps].entries()){
   if(!entries.length)continue;
   const group=row(stats,c.lines[i][0],'');
   const value=group.lastElementChild;
   const count=i?entries[0].apps+tr('경기',' apps'):entries[0].goals+tr('골',' goals');
   if(body.closest('.ur-news')){
    value.classList.add('ur-leaders');
    value.append(html('span','',count));
    for(const entry of entries)value.append(link(player(entry),name(entry.p)));
   }else{
    entries.forEach((entry,j)=>{
     if(j)value.append(' · ');
     value.append(link(player(entry),name(entry.p)));
    });
    value.append('　'+count);
   }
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

 // Two-tone glyphs are drawn locally so the controls need no icon font.
 const pictograms={
  trophy:['gold','M7 6H2v4q0 8 10 9v-4q-7-1-7-6h3m16-3h6v4q0 8-10 9v-4q7-1 7-6h-3M14 18h4v7h-4','M7 4q0-1 1-1h16q1 0 1 1v6q0 11-9 11T7 10M11 24h10l2 5H9z','M16 6l1.5 3 3.4.5-2.5 2.4.6 3.4-3-1.6-3 1.6.6-3.4-2.5-2.4 3.4-.5z'],
  bars:['blue','M3 18q0-2 2-2h3q2 0 2 2v10H3zM13 11q0-2 2-2h3q2 0 2 2v17h-7z','M23 5q0-2 2-2h3q2 0 2 2v23h-7zM13 15h7v13h-7z'],
  target:['red','M28 17a13 13 0 1 1-26 0 13 13 0 1 1 26 0','M25 17a10 10 0 1 1-20 0 10 10 0 1 1 20 0 M21 17a6 6 0 1 0-12 0 6 6 0 1 0 12 0 M18 17a3 3 0 1 1-6 0 3 3 0 1 1 6 0M14 16 24 6V4l4-3v4h4l-4 4h-2L16 18z'],
  calendar:['blue','M3 10h26v15q0 4-4 4H7q-4 0-4-4z','M3 9q0-4 4-4h2V2h3v3h8V2h3v3h2q4 0 4 4v3H3zM9 17h4v4H9zM18 17h5v4h-5z'],
  shirt:['blue','m9 4-8 6 4 7 4-2h14l4 2 4-7-8-6z','M9 4h3q4 6 8 0h3v23q0 2-2 2H11q-2 0-2-2Z','M12 13h8v2l-4 8h-3l4-8h-5z'],
  tactics:['mint','M3 8q0-4 4-4h18q4 0 4 4v16q0 4-4 4H7q-4 0-4-4z','M15 4h2v24h-2M3 11h6v10H3m26-10h-6v10h6M21 16a5 5 0 1 1-10 0 5 5 0 1 1 10 0','M18 16a2 2 0 1 1-4 0 2 2 0 1 1 4 0'],
  paper:['lilac','M5 6q0-3 3-3h11l8 8v15q0 3-3 3H8q-3 0-3-3z','M19 3v6q0 2 2 2h6M10 14h12v3H10zM10 20h9v3h-9z'],
  flag:['red','M5 3h3v27H5zM19 9h11l-4 6 4 6H16v-4z','M8 4h11q2 0 2 2v11H8z'],
  talk:['mint','M13 10h12a5 5 0 0 1 5 5v5a5 5 0 0 1-4 5v5l-7-5h-6z','M2 10a6 6 0 0 1 6-6h10a6 6 0 0 1 6 6v5a6 6 0 0 1-6 6h-6l-7 5v-6a6 6 0 0 1-3-5z','M7 11h3v3H7zM12 11h3v3h-3zM17 11h3v3h-3z'],
  medal:['gold','M5 3h7l6 10-6 3zM20 3h7l-7 13-6-3z','M26 20a10 10 0 1 1-20 0 10 10 0 1 1 20 0','M16 14l1.8 3.8 4.2.5-3 3 .8 4.2-3.8-2-3.8 2 .8-4.2-3-3 4.2-.5z'],
  clock:['lilac','M29 16a13 13 0 1 1-26 0 13 13 0 1 1 26 0','M26 16a10 10 0 1 1-20 0 10 10 0 1 1 20 0','M14.5 9h3v6.2l5 3-1.5 2.5-6.5-4z'],
  bolt:['gold','M29 16a13 13 0 1 1-26 0 13 13 0 1 1 26 0','M19 1 6 18h9l-2 13 13-18h-9z']
 };
 function icon(type){
  const [tone,...paths]=pictograms[type];
  const wrap=html('span','ur-icon ur-'+tone);
  wrap.setAttribute('aria-hidden','true');
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('viewBox','0 0 32 32');
  for(const d of paths){
   const p=document.createElementNS(svg.namespaceURI,'path');
   p.setAttribute('d',d);svg.append(p);
  }
  wrap.append(svg);return wrap;
 }
 function decoratePanel(panel,type,tag){
  const summary=panel.firstElementChild;
  const title=html('span','ur-caption',summary.textContent);
  summary.replaceChildren(icon(type),title);
  if(tag)summary.append(html('span','ur-tag',tag));
 }
 function newsSections(host,data){
  host.classList.add('ur-news');
  const body=html('div','ur-sections');
  function group(title){
   const section=html('section','ur-group');
   section.append(html('h4','',title));body.append(section);return section;
  }
  const reports=group(tr('경기와 선수','Matches & players','Masewera ndi osewera'));
  for(const panel of host.querySelectorAll(':scope > details'))reports.append(panel);
  editions(group(tr('치테코 기획','Chiteko features','Nkhani za Chiteko')),data);
  const types={more:'shirt',preview:'tactics',week:'paper',year:'trophy',rivals:'flag',
   numbers:'bars',local:'talk',moments:'medal',timeline:'clock'};
  for(const [id,type] of Object.entries(types)){
   const panel=body.querySelector('.ur-'+id);
   if(panel)decoratePanel(panel,type);
  }
  host.append(body);
 }

 function storyGrid(data,news=false){
  const grid=html('div','ur-stories');
  const first=data.near[0];
  function story(id,title,primary,sub,path){
   const a=link(path,'');a.classList.add('ur-story');a.dataset.record=id;
   a.append(icon({race:'trophy',near:'target',fixture:'calendar'}[id]));
   a.append(html('span','ur-key',title),html('strong','',primary),html('span','ur-note',sub));
   if(!news&&id==='near'&&first)progress(a,first);
   grid.append(a);
  }
  const r=data.race;
  if(r){
   story('race',leagueLabel(),tr('치유 '+r.rank+'위 · 승점 '+r.us.pts,'Chizumulu #'+r.rank+' · '+r.us.pts+' pts'),
    tr(r.rank===1?'2위 ':'선두 ',r.rank===1?'#2 ':'#1 ')+team(r.reference)+' · '+
     (r.gap?tr(r.gap+'점 차',r.gap+' pt gap'):tr('승점 동률','level on points')),'league');
  }
  const n=data.near[0];
  if(n)story('near',news?nearLabel():tr('새 기록까지 얼마나 남았을까?','Milestones in reach','Pafupi ndi mbiri'),distance(n),season()+tr(' 공식전 '+n.entry.apps+'경기 '+n.entry.goals+'골',
   ' · '+n.entry.apps+' apps · '+n.entry.goals+' goals'),player(n.entry));
  const focus=data.xi?.match===data.next?data.xi.match:data.next||data.last;
  if(focus){
   const change=data.xi?.match===focus;
   story('fixture',change?xiLabel():done(focus)?tr('최근 경기','Last match'):watchLabel(),
    fixtureText(focus),change?tr('직전 공식전 대비 '+data.xi.added.length+'명 변경',data.xi.added.length+' changes from last match'):stamp(focus,data.now),focus.path);
  }
  return grid;
 }
 function note(host,ko,en){
  host.append(html('p','ur-note',tr(ko,en)));
 }
 function archivePanel(title,cls,render){
  const panel=fold(title,cls),body=html('div','ur-list');
  let started=false;
  body.setAttribute('aria-live','polite');panel.append(body);
  async function load(){
   if(started||!panel.open)return;
   started=true;
   body.replaceChildren();note(body,'시즌 기록을 불러오고 있어요.','Loading season records…');
   try{
    if(!await loadArchiveData()||!ARCHIVE_2526.chizumuluMatches?.length)throw Error('archive');
    if(!panel.isConnected)return;
    const data=build(fixtures),book=historyBook(data,ARCHIVE_2526.chizumuluMatches);
    body.replaceChildren();render(body,data,book);
   }catch{
    started=false;body.replaceChildren();
    note(body,'지난 시즌 기록을 불러오지 못했어요.','Could not load last season.');
    body.append(control(tr('다시 시도','Retry','Yesaninso'),load));
   }
  }
  panel.addEventListener('toggle',load);
  return panel;
 }
 function archiveRow(host,r,title,value){
  return row(host,title,value,r.path,r.m?null:()=>jumpArchive(r).catch(()=>note(host,'지난 시즌 기록을 열 수 없어요.','Could not open the archive.')));
 }
 function resultOpponent(r){
  return r.m?opponent(r.m):strip(tr(typeof archiveKoName==='function'&&archiveKoName(r.opp)||r.opp,r.opp));
 }
 function resultText(r){
  return tr('치유','Chizumulu')+' '+r.us+' – '+r.them+' '+resultOpponent(r);
 }
 function scoreBadge(us,them){
  const result=us>them?'win':us<them?'loss':'draw';
  const label=result==='win'?tr('승','W'):result==='loss'?tr('패','L'):tr('무','D');
  const badge=html('span','ur-score ur-'+result);
  badge.append(html('span','',label),html('strong','',us+' : '+them));
  return badge;
 }
 function recordTile(grid,type,label,n,unit){
  const tile=html('div','ur-tile'),key=html('div','ur-metric-label');
  key.append(icon(type),label);
  const value=html('div','ur-metric-value');
  value.append(html('strong','',n),unit);
  tile.append(key,value);grid.append(tile);return tile;
 }
 function hallRows(host,data,book){
  const total=book.rows.length;
  const summary=html('div','ur-overall'),bar=html('div','ur-bar');
  bar.setAttribute('aria-hidden','true');
  summary.append(html('strong','',total+tr('경기',' matches')));
  for(const [cls,count,unit] of [['win',book.wins,tr('승',' W')],['draw',book.draws,tr('무',' D')],['loss',total-book.wins-book.draws,tr('패',' L')]]){
   summary.append(html('span','ur-'+cls,count+unit));
   if(count){
    const part=html('span','ur-'+cls);part.style.flexGrow=String(count);bar.append(part);
   }
  }
  const grid=html('div','ur-records');
  host.append(summary,bar,grid);
  for(const [field,type,label,unit] of [['goals','target',tr('최다 득점','Top scorer'),tr('골',' goals')],['apps','shirt',tr('최다 출전','Most appearances'),tr('경기',' apps')]]){
   const leaders=book[field];
   if(!leaders.length)continue;
   const tile=recordTile(grid,type,label,leaders[0][field],unit);
   const names=html('div','ur-names');
   for(const e of leaders){
    names.append(e.id?link(player(e),name(e.p)):link('archive/clubs',name(e.p),()=>jumpArchive(e.source)));
   }
   tile.append(names,html('span','ur-period',field==='apps'?season():'2025/26 – '+season()));
  }
  if(book.runs.length){
   const tile=recordTile(grid,'bolt',tr('최장 연승','Longest winning run'),book.runs[0].length,tr('연승',' wins'));
   for(const run of book.runs){
    const count=run.filter(r=>r.forfeit).length;
    const r=run.at(-1);
    const period=link(r.path,run[0].date+' – '+r.date,r.m?null:()=>jumpArchive(r).catch(()=>note(host,'지난 시즌 기록을 열 수 없어요.','Could not open the archive.')));
    period.classList.add('ur-run');tile.append(period);
    if(count)tile.append(html('span','ur-period',tr('몰수승 '+count+'경기 포함','Includes '+count+' walkovers')));
   }
  }
  if(book.big.length){
   const title=html('h4','ur-wins-title',tr('최다 점수 차 승리','Biggest wins'));
   title.append(html('span','ur-tag',tr((book.big[0].us-book.big[0].them)+'골 차',(book.big[0].us-book.big[0].them)+' goal margin')));
   host.append(title);
  }
  for(const r of book.big){
   const a=archiveRow(host,r,'','');a.classList.add('ur-game','ur-big');
   const teams=html('span','ur-opponent',resultOpponent(r));
   a.replaceChildren(scoreBadge(r.us,r.them),teams,html('span','ur-date',r.date));
   a.setAttribute('aria-label',r.date+' · '+resultText(r));
  }
  note(host,'지난 시즌 리그와 이번 시즌 리그·컵 기준. 승무패에 몰수 '+book.forfeits+'경기를 포함하고 연승은 시즌별로 계산해요. 개인 기록은 확인된 득점자와 이번 시즌 출전 명단만 합산해요.',
   'Last season’s league and this season’s league and cups. Results include '+book.forfeits+' walkovers. Streaks reset each season. Only named goals and this season’s recorded appearances count.');
 }
 function hall(mount){
  if(!mount||!fixtures?.size||mount.firstElementChild?.dataset.lang===lang())return;
  const panel=archivePanel(tr('구단 역대 기록실','Club record book','Mbiri ya kilabu'),'ur-hall ur-inline',hallRows);
  decoratePanel(panel,'trophy','2025/26 – '+season());
  panel.dataset.lang=lang();panel.open=!!mount.firstElementChild?.open;mount.replaceChildren(panel);
 }
  // Do not infer a milestone date from a partial scoring list or ambiguous order.
  function milestonePanel(mount,context,scope,stats){
    if(!fixtures?.size||!mount||!stats||!context.hasNumber||!(stats.appearances||stats.goals||stats.assists))return;
    const official=new Map();
    for(const m of fixtures?.values()||[]){
      if(own(m)&&valid(m)&&scored(m)&&!m.forfeit)official.set(key(m),m);
    }
    const games=stats.history.map(h=>{
      const m=h._friendly?null:official.get(h.roundKey);
      const verified=m&&(!h.date||h.date===m.kickoffDate)&&(!h.opponentKo||h.opponentKo===(m.homeEn===club?m.awayKo:m.homeKo));
      const date=verified?m.kickoffDate:h.date;
      const path=verified?m.path:h._friendly&&h.fixture?.id?'friendly/match/'+encodeURIComponent(h.fixture.id):null;
      const lu=h._friendly?h.fixture?.startingXISource:h.cupId==='league'?matchLineups[h.roundKey]:
        cupMatchLineups[h.roundKey] || (verified && announcedMatchLineups[h.roundKey]);
      const keeper=h.wasStarter&&lu?.starters?.some(p=>pid(p)===context.id&&p.pos==='GK');
      const conceded=verified?(m.homeEn===club?m.awayScore:m.homeScore):h._friendly?
        (h.fixture.home===club?h.fixture.awayScore:h.fixture.homeScore):null;
      return {date,path,opponent:verified?opponent(m):tr(h.opponentKo,h.opponentEn||h.opponentKo),
        apps:1,goals:h.goals||0,assists:h.assists||0,ga:(h.goals||0)+(h.assists||0),
        motm:Number(!!h.wasMotm),cs:Number(!!keeper&&conceded===0),keeper:!!keeper&&conceded!=null};
    }).sort((a,b)=>(a.date||'').localeCompare(b.date||''));
    const metrics=[
      ['goals',tr('득점','Goals','Zigoli'),stats.goals],
      ['apps',tr('출전','Appearances','Masewera'),stats.appearances]
    ];
    if(scope!=='friendly')metrics.push(
      ['assists',tr('도움','Assists','Zothandiza'),stats.assists],
      ['ga',tr('공격포인트','Goals + assists','Zigoli ndi zothandiza'),stats.goals+stats.assists],
      ['motm','MOTM',stats.motmCount]);
    if(context.player.position==='GK'&&games.some(g=>g.keeper)){
      metrics.push(['cs',tr('선발 무실점','Clean sheets as starter','Osalola zigoli'),games.reduce((n,g)=>n+g.cs,0)]);
    }
    const next=[],earned=[];
    for(const [field,label,count] of metrics){
      const marks=targets(field,count),target=marks.find(n=>n>count);
      if(target)next.push({field,label,count,target,gap:target-count});
      const events=games.filter(g=>g[field]);
      const complete=events.every((g,i)=>g.date&&g.path&&g.date!==events[i-1]?.date)&&
        events.reduce((sum,g)=>sum+g[field],0)===count;
      for(const mark of marks.filter(n=>n<=count)){
        let total=0;
        const game=complete?events.find(g=>(total+=g[field])>=mark):null;
        earned.push({field,label,mark,game});
      }
    }
    next.sort((a,b)=>a.gap-b.gap||b.count-a.count);
    earned.sort((a,b)=>(b.game?.date||'').localeCompare(a.game?.date||'')||b.mark-a.mark);
    if(!next.length&&!earned.length)return;
    const panel=html('section','ur-milestones');
    panel.dataset.scope=scope;
    panel.append(html('h3','',tr('다음 기록','Next milestones','Mbiri yotsatira')));
    const cards=rows=>{
      const box=html('div','ur-targets');
      for(const r of rows){
        const item=html('div','ur-target');
        item.dataset.stat=r.field;
        const gap=tr(r.gap+(r.field==='goals'?'골':r.field==='apps'?'경기':r.field==='ga'?'P':'회')+' 남음',r.gap+' to go','Zatsala '+r.gap);
        item.append(html('span','',r.label),html('b','',gap));
        const meter=html('progress','');
        meter.max=r.target;meter.value=r.count;meter.setAttribute('aria-label',r.label);
        item.append(meter,html('small','',r.count+' / '+r.target));
        box.append(item);
      }
      return box;
    };
    panel.append(cards(next.slice(0,2)));
    if(next.length>2||earned.length){
      const details=html('details','');
      details.append(html('summary','',tr('목표 전체 및 달성 기록','All targets and milestones','Mbiri yonse')));
      if(next.length>2)details.append(cards(next.slice(2)));
      for(const {field,label,mark,game} of earned){
        const row=game?link(game.path,''):html('div','');
        row.classList.add('ur-achieved');row.dataset.stat=field;
        row.append(html('b','',label+' '+mark),html('span','',game?
          game.date+' · '+game.opponent+' ›':tr('달성 경기 미확인','Match unconfirmed','Sizinatsimikizidwe')));
        details.append(row);
      }
      panel.append(details);
    }
    mount.append(panel);
  }
 function profile(mount,id){
  if(!fixtures?.size||!mount||!id)return;
  const old=mount.nextElementSibling;
  if(old?.classList.contains('ur-form')){
   if(old.dataset.id===id&&old.dataset.lang===lang())return;
   old.remove();
  }
  // On a direct player URL the profile can render before the fixture index is ready.
  if(!mount.querySelector('.ur-milestones')&&typeof playerScopeStats==='function'){
   const context=findProfilePlayer(id);
   if(context)milestonePanel(mount,context,desktopPlayerScope,playerScopeStats(context,desktopPlayerScope));
  }
  const data=build(fixtures),entry=data.players.find(e=>e.id===id);
  if(!entry)return;
  const f=form(data,entry);
  if(!f.games.length)return;
  const panel=fold(tr('선수 컨디션 지표','Player form','Mawonekedwe a wosewera'),'ur-form ur-inline');
  decoratePanel(panel,'bars',tr('최근 '+f.games.length+'경기','Last '+f.games.length+' matches'));
  panel.dataset.id=id;panel.dataset.lang=lang();
  const stats=html('span','ur-totals'),list=html('div','ur-list');
  const any=f.apps>0||!f.games.some(g=>g.unknown);
  for(const [title,n] of [[tr('출전','Apps'),f.apps],[tr('선발','Starts'),f.starts],[tr('득점','Goals'),f.goals],[tr('도움','Assists'),f.assists]]){
   const item=html('span','',title);item.append(html('b','',any?n:'–'));stats.append(item);
  }
  panel.firstElementChild.append(stats);
  for(const {m,h,unknown} of f.games){
   const role=unknown?tr('출전 미확인','Appearance unknown'):!h?tr('출전 기록 없음','No appearance recorded'):
    h.wasStarter?tr('선발','Start'):tr('교체 출전','Sub');
   const {us,them}=asResult(m);
   const a=link(m.path,''),contribution=html('span','ur-contribution');
   a.classList.add('ur-row','ur-game');
   const opponentInfo=html('span','ur-opponent',opponent(m));
   const venue=m.venueType==='neutral'?tr('중립','Neutral'):m.homeEn===club?tr('홈','Home'):tr('원정','Away');
   const date=html('span','ur-date',short(dateOf(m))+' · '+venue);
   const roleTag=html('span','ur-role',role);
   if(h){
    for(const [key,unit] of [['goals',tr('골',' G')],['assists',tr('도움',' A')]]){
     contribution.append(html('span',h[key]?'ur-positive':'',(h[key]??'–')+unit));
    }
   }else{
    a.classList.add('ur-unlisted');
   }
   a.append(scoreBadge(us,them),opponentInfo,date,roleTag,contribution);
   a.setAttribute('aria-label',[dateOf(m),fixtureText(m),role,Array.from(contribution.children,c=>c.textContent).join(' ')].filter(Boolean).join(' · '));
   list.append(a);
  }
  note(list,season()+' 치유 공식전 기준. 몰수 경기를 빼고 확인된 출전과 공격 기록만 집계해요.',
   season()+' Chizumulu competitive games. Recorded appearances and contributions only, excluding walkovers.');
  panel.append(list);mount.after(panel);
 }

 function rivalRows(host,data){
  const rivals=rivalForm(data);
  note(host,'리그 상위 5팀과 치유에 승점 3점 차 이내인 팀의 공격과 수비를 비교해요. 몰수 경기는 제외해요.',
   'Top five and clubs within three points of Chizumulu. Form excludes walkovers.');
  const totals=x=>tr('승점 '+x.pts+' · '+x.gf+'득점 '+x.ga+'실점',x.pts+' pts · '+x.gf+' GF · '+x.ga+' GA');
  for(const {t,rank,last,recent,previous} of rivals){
   const line=row(host,'#'+rank+' '+team(t)+' · '+tr('승점 '+t.pts,t.pts+' pts'),
    last?short(dateOf(last))+' · '+fixtureText(last):tr('최근 결과 미확인','Awaiting results'),last?.path);
   if(!last)continue;
   line.append(html('span','ur-note',tr('최근 '+recent.n+'경기　','Last '+recent.n+' · ')+totals(recent)));
   if(previous)line.append(html('span','ur-note',tr('직전 3경기　','Prior 3 · ')+totals(previous)));
  }
  host.append(link('league',tr('리그 순위 보기','League table')));
 }
 function numbersRows(host,data){
  const w=weekNumbers(data);
  const teamName=t=>team(data.ranked.find(e=>e.nameEn===t)||{nameEn:t});
  if(!w.games.length){
   note(host,'아직 확정된 리그 경기 결과가 없어요.','No confirmed league scores yet.');return;
  }
  if(w.start!==w.thisWeek)note(host,short(w.thisWeek)+' – '+short(add(w.thisWeek,6))+'에는 집계할 결과가 없어 최근 경기가 끝난 주를 보여줘요.',
   'No eligible results for '+short(w.thisWeek)+' – '+short(add(w.thisWeek,6))+'. Showing the last week with results.');
  row(host,w.start+' – '+w.end+' · KST',tr('리그 '+w.games.length+'경기 · '+w.total+'골 · 무실점 '+w.shutouts.length+'회',
   w.games.length+' league matches · '+w.total+' goals · '+w.shutouts.length+' clean sheets'));
  for(const x of w.leaders){
   const label=tr('주간 최다 득점 · '+teamName(x.t)+' '+x.gf+'골','Top attack · '+teamName(x.t)+' · '+x.gf+' goals');
   for(const m of x.matches)matchRow(host,m,data.now,label);
  }
  for(const x of w.shutouts)matchRow(host,x.m,data.now,tr('무실점 · ','Clean sheet · ')+teamName(x.t));
  for(const x of w.surprises)matchRow(host,x.m,data.now,tr('이변 · '+teamName(x.winner)+', 승점 '+x.gap+'점 앞선 상대에 승리',
   'Upset · '+teamName(x.winner)+' won from '+x.gap+' points behind'));
  note(host,'몰수 경기는 득점과 무실점에서 제외해요. 이변은 경기 전날까지 승점이 5점 이상 뒤진 팀의 승리예요.',
   'No walkovers in scoring or clean sheets. An upset is a win over a side at least five points ahead before match day.');
 }
 // Editorial selection. Photo IDs refer to public posts by the clubs.
 // A preview stays a preview even after the corresponding result arrives.
 function localRows(host,data){
  const posts=[
   {date:'2026-12-26',author:'Raiply United FC',id:'122153814177388058',
    home:"M'mbelwa Warriors FC",away:'Raiply FC',
    headline:tr('음벨와와의 더비를 앞둔 라이플리','Raiply before the derby'),
    copy:tr('“월요일 카비토워에서 이웃 팀을 제대로 꺾어 보자. 가자, 라이플리!” 더비를 앞두고 팬들에게 보낸 응원 메시지예요.',
     'Raiply rallied fans ahead of Monday’s derby at Kavitowo, promising a convincing win over their neighbours.')},
   {date:'2026-12-20',author:club,id:'122154613545356959',home:'Ekwendeni FC',away:club,
    headline:tr('패배 소식에도 앞세운 ‘하나의 섬, 하나의 팀’','One island, one team'),
    copy:tr('치유는 구단 구호로 글을 열고 “경기 종료, 치주물루 유나이티드가 1–2로 졌습니다”라고 치체와어와 영어로 전했어요.',
     'Chizumulu opened with the club motto, then reported the 2–1 defeat in Chichewa and English.')}
  ];
  for(const post of posts){
   const story=html('article','ur-row');
   story.append(html('span','ur-key',post.date+' · '+post.author),html('strong','ur-value',post.headline),
    html('span','ur-note',post.copy));
   const links=html('div','ur-sources'),source=html('a','ur-link',tr('페이스북 원문 ↗','Original on Facebook ↗'));
   source.href='https://www.facebook.com/photo/?fbid='+post.id;
   source.target='_blank';source.rel='noopener noreferrer';links.append(source);
   const m=data.all.find(g=>g.kind==='league'&&g.homeEn===post.home&&g.awayEn===post.away&&g.kickoffDate.startsWith('2026-'));
   if(m)links.append(link(m.path,tr('관련 경기','Match centre')));
   story.append(links);host.append(story);
  }
  note(host,'구단이 공개한 게시물을 직접 확인해 뜻을 옮겼어요.','Selected and translated from public club posts.');
 }
 function momentsRows(host,data){
  const items=highlights(data);
  if(!items.length){note(host,'확인된 기록을 기다리고 있어요.','Awaiting confirmed records.');return;}
  const more=fold(tr('이전 기록 더 보기','Earlier moments'),'ur-earlier');
  for(const [i,x] of items.entries()){
   const {m,e,run,goals}=x;
   const story=html('article','ur-row'),title=short(dateOf(m))+' · '+opponent(m);
   let headline,copy;
   if(run){
    headline=tr('치유, '+run.length+'경기 연속 무실점',run.length+' straight clean sheets for Chizumulu');
    copy=tr(short(dateOf(run[0].m))+'부터 '+short(dateOf(m))+'까지 치유가 한 골도 내주지 않았어요.',
     'Chizumulu shut out every opponent from '+short(dateOf(run[0].m))+' to '+short(dateOf(m))+'.');
   }else{
    const who=name(e.p);
    const debut=x.onFirstApp&&squadMoveHistory.some(move=>move.nameEn===e.p.nameEn&&move.type==='signed'&&
     move.newsNotBefore>=SEASON_START&&move.newsNotBefore<=m.kickoffDate);
    const label=debut?tr('공식전 데뷔골','Competitive debut goal'):x.onFirstApp?tr('시즌 첫 출전에서 득점','Scored on season debut'):
     x.first?tr('시즌 첫 골','First goal of the season'):tr('멀티골','Multiple goals');
    headline=who+' · '+label+(goals>1?tr(' ('+goals+'골)',' ('+goals+' goals)'):'');
    const lu=lineup(m),scorer=[...(lu?.starters||[]),...(lu?.subsIn||[])].find(p=>pid(p)===e.id);
    const minutes=(scorer?.goals||[]).filter(t=>typeof t==='string'&&t!=='-');
    const mark=minutes.length===goals?' ('+minutes.join(', ')+')':'';
    copy=tr(who+' 선수는 '+opponent(m)+'전에서 '+goals+'골'+mark+'을 기록했어요.',
     who+' scored '+goals+(goals===1?' goal':' goals')+mark+' against '+opponent(m)+'.');
   }
   story.append(html('span','ur-key',title),html('strong','ur-value',headline),html('span','ur-note',copy));
   const links=html('div','ur-sources');links.append(link(m.path,fixtureText(m)));
   if(e)links.append(link(player(e),tr('선수 기록','Player stats')));
   if(run)links.append(link(run[0].path,tr('첫 무실점 경기','Start of run')));
   story.append(links);(i<4?host:more).append(story);
  }
  if(items.length>4)host.append(more);
  note(host,season()+' 리그·컵에서 확인된 기록이에요. 데뷔골은 신규 영입 선수의 첫 공식전 출전 기록 기준이며 몰수 경기는 제외해요.',
   season()+' league and cups. A debut goal refers to a new signing’s first recorded match. Walkovers excluded.');
 }
 function timelineRows(host,data,book){
  const history='club/chizumulu-united-fc/about';
  const events=[
   ['2024',tr('말라위호 치주물루섬에서 치주물루 유나이티드 창단','Chizumulu United founded on Chizumulu Island, Lake Malawi')],
   ['2025-06-06',tr('창박골, 구단주 취임 계획 공개','Changbakgol announces plans to take ownership')],
   ['2025-09-09',tr('구단 마스코트 치주물루북이 공개','Club mascot unveiled')],
   ['2025-11-22',tr('FC 안양과 교류 협약 체결','Partnership signed with FC Anyang')],
   ['2026-03-13',tr('공식 응원가 AMAAH! 발매','Club song AMAAH! released')],
   ['2026-04-15',tr('코칭스태프, FC 안양 연수 시작','Coaching staff begin training at FC Anyang')]
  ].map(([date,title])=>({date,title}));
  function game(r,label){
   if(r&&!events.some(x=>x.r===r))events.push({date:r.date,title:label,r});
  }
  game(book.old[0],tr('2025/26 리그 개막전','2025/26 league opener'));
  game(book.old.filter(r=>!r.forfeit&&r.us>r.them).sort((a,b)=>(b.us-b.them)-(a.us-a.them))[0],tr('2025/26 최다 점수 차 승리','Biggest 2025/26 win'));
  const current=book.rows.filter(r=>r.m&&!r.forfeit);
  game(current.find(r=>r.m.kind==='league'),season()+tr(' 리그 개막전',' league opener'));
  game(current.find(r=>r.m.kind!=='league'&&r.us>r.them),tr('시즌 첫 컵대회 승리 (실전)','First cup win on the pitch this season'));
  game(current.at(-1),tr('최근 공식전','Latest match'));
  for(const {date,title,r} of events.sort((a,b)=>a.date.localeCompare(b.date))){
   if(r)archiveRow(host,r,date+' · '+title,resultText(r));
   else row(host,date,title,history);
  }
 }
 function editions(host,data){
  const panels=[
   ['rivals',tr('라이벌 동향','Rival watch','Zochitika za opikisana'),rivalRows],
   ['numbers',tr('숫자로 보는 이번 주','This week in numbers','Ziwerengero za sabata'),numbersRows],
   ['local',tr('말라위 축구 현지 반응','Voices from Malawi','Mawu ochokera ku Malawi'),localRows],
   ['moments',tr('기록의 순간','Record moments','Nthawi za mbiri'),momentsRows]
  ];
  for(const [id,title,render] of panels){
   const panel=fold(title,'ur-'+id+' ur-column'),list=html('div','ur-list');
   panel.append(list);
   panel.addEventListener('toggle',()=>{
    if(panel.open&&!list.childElementCount)render(list,data);
   });
   host.append(panel);
  }
  host.append(archivePanel(tr('치유 타임머신','Chizumulu through the years','Mbiri ya Chizumulu'),'ur-timeline ur-column',timelineRows));
 }

 function desk(news=false){
  if(!fixtures?.size||document.body.classList.contains('season-archive'))return null;
  const data=build(fixtures),host=html('section','ur-desk');
  host.setAttribute('aria-label',heading());
  host.classList.add('ur-news');
  if(news)host.append(html('h3','ctn-editorial-heading',heading()));
  host.append(storyGrid(data,news));
  const extra=fold(tr('경쟁팀 일정과 선수 기록 더 보기','Rivals and player records','Mbiri ya matimu ndi osewera'),'ur-more');
  const columns=html('div','ur-cols'),a=html('div','ur-list'),b=html('div','ur-list');
  raceRows(a,data.race);b.append(html('h4','ur-title',nearLabel()));nearRows(b,data,!news);
  columns.append(a,b);extra.append(columns);host.append(extra);
  if(data.next||data.xi){
   const label=[data.next?watchLabel():'',data.xi?xiLabel():''].filter(Boolean).join(' · ');
   const panel=fold(label,'ur-preview'),grid=html('div','ur-cols');
   if(data.next){
    const focus=html('div','ur-list');focusRows(focus,data,data.next,false);grid.append(focus);
   }
   if(data.xi){
    const changes=html('div','ur-list');changeRows(changes,data,data.xi);grid.append(changes);
   }
   panel.append(grid);host.append(panel);
  }
  host.append(weekly(data,!news));
  const year=yearPanel(data);if(year)host.append(year);
  if(news)newsSections(host,data);
  else for(const [id,type] of Object.entries({more:'shirt',preview:'tactics',week:'calendar',year:'trophy'})){
   const panel=host.querySelector('.ur-'+id);
   if(panel)decoratePanel(panel,type);
  }
  host.dataset.day=today(data.now);host.dataset.lang=lang();
  return host;
 }
 function home(){
  if(!fixtures?.size)return null;
  const old=document.querySelector('#utdFanHome > .ur-home');
  if(old&&old.dataset.lang===lang()&&old.dataset.day===today(Date.now()))return old;
  const box=fold(heading(),'ur-home');
  decoratePanel(box,'bars');
  box.dataset.lang=lang();box.dataset.day=today(Date.now());
  box.addEventListener('toggle',()=>{
   if(!box.open)return;
   const existing=box.querySelector('.ur-desk');
   if(existing?.dataset.day===today(Date.now())&&existing.dataset.lang===lang())return;
   existing?.remove();
   const content=desk();
   if(content)box.append(content);
  });
  return box;
 }
 function match(m){
  if(!fixtures?.size||!own(m)||m.forfeit||!valid(m))return null;
  const data=build(fixtures),xi=comparison(data.ours,m);
  const preview=ahead(m,data.now);
  if(!xi&&!preview)return null;
  const box=fold(xi?xiLabel():watchLabel(),'ur-match');
  const body=html('div','ur-list');box.append(body);
  if(xi)matchChanges(box,body,data,xi);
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
   const fresh=desk(!!el.closest('#chitekoNewsView'));if(!fresh)continue;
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
 root.UTDRecords={connect,desk,home,match,profile,hall,milestonePanel};
})(window);
