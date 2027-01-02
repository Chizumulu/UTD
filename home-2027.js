// Chizumulu home cards. Keep match identities and live updates in the app's data layer.
(() => {
  'use strict';
  const mobile = window.matchMedia('(max-width: 1199px)');
  const previousMarkup = new WeakMap();
  const html = escapeHtml;
  const tr = clubText;
  let metric = 'goals', liveKey = '', showSchedule = false, expanded = false;

  function paint(node, markup) {
    if (previousMarkup.get(node) === markup) return;
    const focused = node.contains(document.activeElement) ? document.activeElement : null;
    const scrollTop = node.querySelector('.cuw-scroll')?.scrollTop || 0;
    node.innerHTML = markup;
    previousMarkup.set(node, markup);
    if (focused) {
      const replacement = [...node.querySelectorAll('button, a, [tabindex]')].find(el =>
        el.tagName === focused.tagName && el.dataset.cuw === focused.dataset.cuw && el.href === focused.href);
      replacement?.focus({preventScroll: true});
    }
    const scroll = node.querySelector('.cuw-scroll');
    if (scroll && scrollTop) scroll.scrollTop = scrollTop;
  }

  function matchPath(m, team) {
    if (!m) return 'rounds';
    if (m.friendlyFixture?.id) return 'friendly/match/' + encodeURIComponent(m.friendlyFixture.id);
    if (m.cupFixture) {
      const f = m.cupFixture;
      const cup = f.cup || getDisplayCups().find(c => c.id === f.cupId);
      const round = f.round || cup?.rounds?.[f.cupRoundIndex];
      const match = f.match || round?.matches?.[f.cupMatchIndex];
      if (match) return cupMatchCenterPath(cup, round, match);
      return 'cup';
    }
    if (m.comp !== 'league') return 'rounds';
    const home = m.leagueFixture?.homeEn || (m.homeAway === 'H' ? team.nameEn : m.oppEn);
    const away = m.leagueFixture?.awayEn || (m.homeAway === 'H' ? m.oppEn : team.nameEn);
    const fixture = m.leagueFixture || matchCompareLeagueFixture(home, away, m.roundKey);
    return leagueFixturePath(home, away, fixture?.fixtureId) || 'rounds';
  }

  const icons = {
    match: '<rect x="4" y="2" width="16" height="20" rx="2"/><path d="M8 7h8M8 12h8M8 17h5"/>',
    predict: '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2" fill="currentColor"/>',
    club: '<path fill="currentColor" fill-rule="evenodd" stroke="none" d="M12 1 22 5q-1 12-10 18Q3 17 2 5ZM12 6.4l1.5 3.1 3.4.5-2.5 2.4.6 3.4-3-1.6-3 1.6.6-3.4L7.1 10l3.4-.5Z"/>'
  };
  function actions(team, last) {
    const links = [
      [matchPath(last, team), 'match', tr('지난 경기', 'Last match', 'Yapitalo')],
      ['predict/outlook', 'predict', tr('리그 예측', 'Predictions', 'Zoneneratu')],
      ['club/' + matchTeamSlug(team.nameEn), 'club', tr('구단 정보 보기', 'Club info', 'Za kilabu')]
    ];
    return links.map(([path, icon, label]) =>
      `<a href="#/${html(path)}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true">${icons[icon]}</svg>${label}</a>`).join('');
  }

  function resultLabel(m) {
    return isKorean ? ({W:'승', D:'무', L:'패'})[m.result] : m.result;
  }
  function score(m) {
    return [m.myGoals == null ? '' : m.myGoals + '–' + m.oppGoals, resultLabel(m)].filter(Boolean).join(' ');
  }
  function resultTitle(m) {
    return [m.kickoffDate, isKorean ? m.oppKo : m.oppEn, score(m), m.penalty ? 'PK ' + m.penalty.join('–') : ''].filter(Boolean).join(' · ');
  }
  function recent(team, games) {
    const label = tr('최근 ' + games.length + '경기', 'Last ' + games.length, 'Omaliza ' + games.length);
    const badges = games.map(m => {
      const title = html(resultTitle(m));
      return `<a class="cuw-tag cuw-${m.result}" href="#/${html(matchPath(m, team))}" title="${title}" aria-label="${title}">${resultLabel(m)}</a>`;
    });
    return `<strong>${games.length ? label : tr('최근 경기', 'Results', 'Zotsatira')}</strong>
      <small>${tr('친선 포함', 'Incl. friendlies', 'Ndi zaubwenzi')}</small><div>${badges.join('') || '—'}</div>`;
  }

  function scheduleRow(m, team) {
    const kst = isKorean || IS_SEOUL_TZ;
    const ms = kickoffUTCMillis(m.kickoffDate, m.kickoffTime);
    const date = Number.isFinite(ms) ? new Date(ms + (kst ? 9 : 2) * 3600000).toISOString() : m.kickoffDate;
    const tbd = tr('미정', 'TBD');
    const day = date ? date.slice(5, 10).replace('-', '.') : tbd;
    const time = date?.slice(11, 16) || tbd;
    const venue = !m.result && upcomingHaInfo(m, 'short');
    const cup = isKorean ? m.cupLabelKo : m.cupLabelEn;
    const comp = m.comp === 'cup' ? (cup || tr('컵', 'Cup')) :
      m.comp === 'friendly' ? tr('친선', 'Friendly') : tr('리그', 'League');
    const tag = m.result ? comp : venue?.label || comp;
    const title = m.result ? resultTitle(m) : [isKorean ? m.oppKo : m.oppEn, tag, day, time, time !== tbd && (kst ? 'KST' : 'CAT')].filter(Boolean).join(' · ');
    const logo = m.oppLogo ? `<img src="${html(m.oppLogo)}" alt="">` : '';
    return `<a href="#/${html(matchPath(m, team))}" class="cuw-match" title="${html(title)}" aria-label="${html(title)}">
      <span>${html(day)}</span><span class="cuw-opponent">${logo}<b>${html(homeMatchTeamName(m.oppEn, m.oppKo))}</b></span>
      <span class="cuw-tag cuw-${m.result ? 'played' : venue?.cls || 'neutral'}">${html(tag)}</span>
      <strong class="cuw-${m.result || 'kickoff'}">${html(m.result ? score(m) : time)}</strong></a>`;
  }
  function fixtures(team, last) {
    const primary = pickNextMatchesForStrip(team).primary;
    // The match above the action buttons already has its own scoreboard.
    const future = getMyUpcomingMatches(60).sort(compareUpcomingKickoff).filter(m =>
      !primary || m.comp !== primary.comp || m.oppEn !== primary.oppEn ||
      m.kickoffDate !== primary.kickoffDate || m.homeAway !== primary.homeAway ||
      (m.comp === 'cup' && m.cupFixture.cupId !== primary.cupId));
    const all = last ? [last, ...future] : future;
    const rows = (expanded ? all : all.slice(0, 6)).map(m => scheduleRow(m, team));
    const more = all.length > 6 ? `<button type="button" data-cuw="expand" aria-expanded="${expanded}" aria-controls="cuwFixtures">
      ${expanded ? tr('접기', 'Less', 'Chepetsa') : tr('펼치기', 'More', 'Zambiri')}</button>` : '';
    const title = `<h2>${tr('경기 일정', 'Fixtures', 'Ndandanda')}</h2>`;
    return `<div class="cuw-head">${liveKey ? liveToggle(false) : title + more}
      <a href="#/rounds">${tr('전체 보기', 'View all', 'Onse')} <span aria-hidden="true">›</span></a></div>
      <div id="cuwFixtures" class="cuw-fixtures cuw-scroll${expanded ? ' cuw-expanded' : ''}">
      ${rows.join('') || `<div class="cuw-empty">${tr('등록된 일정이 없습니다.', 'No scheduled fixtures.')}</div>`}</div>`;
  }

  function liveToggle(active) {
    return `<div class="cuw-tabs"><button type="button" data-cuw="live" aria-pressed="${active}">${tr('문자중계', 'Updates', 'Nkhani')}</button>
      <button type="button" data-cuw="schedule" aria-pressed="${!active}">${tr('경기 일정', 'Fixtures', 'Ndandanda')}</button></div>`;
  }
  function liveFeed(match) {
    const events = nmsLiveFeedRows(match, true, true);
    const ended = match.ended || match.status === 'full_time';
    const delayed = match.stale || (leagueLiveRefreshFailed && !match.realtime);
    const status = ended ? tr('종료', 'FT') : delayed ? tr('최근 소식', 'Latest') : 'LIVE';
    const head = mobile.matches ? `<h2>${tr('치유 문자중계', 'Chizumulu updates', 'Nkhani za Chizumulu')}</h2>` : liveToggle(true);
    const rows = events.map(row => `<div class="cuw-event">
      <b>${html(row.t)}</b><span aria-hidden="true">${row.icon}</span><span>${html(row.text)}</span></div>`).join('');
    const empty = ended ? tr('경기가 종료되었습니다.', 'Match ended.') : tr('경기 소식을 기다리는 중이에요', 'Waiting for match updates');
    return `<div class="cuw-head">${head}<strong class="${ended || delayed ? '' : 'cuw-live'}">${status}</strong></div>
      <div class="cuw-scroll cuw-feed" role="region" tabindex="0" aria-label="${tr('문자중계', 'Match updates')}">
      ${rows || `<div class="cuw-empty">${empty}</div>`}</div>
      <div class="cuw-checked">${html(leagueLiveRefreshText(match))}</div>`;
  }

  function leaders() {
    // squadPlayerStats is calculated from league lineups, excluding cups and friendlies.
    const entries = [...squadData, ...formerSquadData].map(player => {
      const id = (formerSquadData.includes(player) ? 'F' : '') + player.number;
      return {player, id, count: squadPlayerStats[id]?.[metric] || 0};
    }).filter(row => row.count > 0).sort((a, b) => b.count - a.count || a.player.number - b.player.number).slice(0, 5);
    const goals = metric === 'goals';
    const unit = isKorean ? (goals ? '골' : '도움') : '';
    let rank = 0;
    const rows = entries.map(({player, id, count}, i) => {
      if (!i || count !== entries[i - 1].count) rank = i + 1;
      const name = html(isKorean ? player.nameKo : player.nameEn);
      const portrait = id + 'L.png';
      const photo = !i && desktopPortraitFrames[portrait] ? portrait : player.photoSrc;
      const img = photo ? `<img src="${html(photo)}" alt="">` : '<span></span>';
      const link = `href="#/player/${encodeURIComponent(id)}" title="${name}"`;
      if (!i) return `<a class="cuw-winner" ${link}>${img}<div>
        <small>${tr('1위', '#1')} <span>/</span> ${html(player.position)} ${player.number}</small><b>${name}</b></div>
        <strong>${count}<small>${unit}</small></strong></a>`;
      return `<a class="cuw-player" ${link}><span>${rank}</span>${img}<b>${name}</b>
        <small>#${player.number}</small><strong>${count}${unit}</strong></a>`;
    }).join('');
    return `<div class="cuw-head"><h2>${tr('치유 리그 TOP 5', 'CU League Top 5', 'CU Top 5')}</h2>
      <div class="cuw-tabs"><button type="button" data-cuw="goals" aria-pressed="${goals}">${tr('득점', 'Goals', 'Zigoli')}</button>
      <button type="button" data-cuw="assists" aria-pressed="${!goals}">${tr('도움', 'Assists', 'Zothandiza')}</button></div></div>
      <div class="cuw-ranks">${rows || `<div class="cuw-empty">${tr('기록이 없습니다.', 'No records yet.')}</div>`}</div>`;
  }

  function render() {
    const schedule = document.getElementById('cuHomeSchedule');
    const form = document.getElementById('cuHomeRecent');
    const buttons = document.getElementById('cuHomeActions');
    const top = document.getElementById('cuHomeLeaders');
    if (!schedule || !form || !buttons || !top) return;
    const team = getMyRankedTeam()?.team;
    if (!team) return;
    const games = getMyRecentMatches(5);
    const last = games[games.length - 1];
    const match = findNextMatchStripLiveMatch();
    const key = match ? [nmsStripLiveCtx.cupId, nmsStripLiveCtx.kickoffMs, nmsStripLiveCtx.homeEn, nmsStripLiveCtx.awayEn].join('/') : '';
    if (key !== liveKey) {
      liveKey = key;
      showSchedule = expanded = false;
    }
    schedule.classList.toggle('cuw-has-live', !!match);
    const feed = match && (!showSchedule || mobile.matches);
    paint(schedule, feed ? liveFeed(match) : mobile.matches ? '' : fixtures(team, last));
    paint(form, mobile.matches ? '' : recent(team, games));
    paint(buttons, actions(team, last));
    paint(top, leaders());
  }

  document.addEventListener('click', event => {
    const action = event.target.closest('[data-cuw]')?.dataset.cuw;
    if (!action) return;
    if (action === 'goals' || action === 'assists') metric = action;
    if (action === 'expand') expanded = !expanded;
    if (action === 'schedule' || action === 'live') {
      showSchedule = action === 'schedule';
      expanded = showSchedule;
    }
    render();
  });
  window.renderCuHomeWidgets = render;
  mobile.addEventListener('change', render);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', render, {once: true});
  else render();
})();


/* Home page ticker. renderLeagueLiveTicker already normalizes and reconciles
   matches, updates the rankings and handles Chizumulu's own live strip. */
(function () {
  'use strict';

  const byId = id => document.getElementById(id);
  const wrap = byId('leagueLiveTicker');
  const track = byId('leagueLiveTickerScroller');
  const status = byId('leagueLiveRefreshStatus');
  if (!wrap || !track || !status) return;

  const head = wrap.querySelector('.llt-head');
  const title = head.querySelector('.llt-title');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const phone = matchMedia('(max-width: 880px)');
  const lang = () => isKorean ? 'ko' :
    ['ny','chichewa'].includes(new URLSearchParams(location.search).get('lang')?.toLowerCase()) ||
    document.documentElement.dataset.lang === 'ny' ? 'ny' : 'en';
  const t = (ko, en, ny) => lang() === 'ko' ? ko : lang() === 'ny' ? ny : en;
  const node = (name, cls, parent) => {
    const el = document.createElement(name);
    el.className = cls;
    parent.appendChild(el);
    return el;
  };
  wrap.classList.add('utd-ribbon');
  wrap.removeAttribute('aria-live');
  title.classList.remove('lbl');
  title.removeAttribute('data-ko');
  title.removeAttribute('data-en');
  const count = node('span','ur-count',head);
  const line = node('div','ur-line',wrap);
  line.append(head,track);
  const pause = node('button','ur-pause',line);
  pause.type='button';
  pause.hidden=true;
  track.replaceChildren();
  const rail = node('div','ur-rail',track);
  const detail = node('section','ur-detail',wrap);
  detail.hidden=true;
  detail.id='utdLeagueScorers';
  const summary=node('div','ur-summary',detail);
  const scorers=node('div','ur-sides',detail);
  const close=node('button','ur-close',detail);
  close.type='button';
  close.textContent='×';
  const announcement=node('span','ur-sr',wrap);
  announcement.setAttribute('role','status');
  wrap.appendChild(status);

  let rows=[], langKey='', openKey='', headIndex=0, distance=0, cell=0, slots=0;
  let paused=reduced.matches, hover=false, pressed=false, keyboard=false;
  let holdUntil=0, raf=0, previous=0, flash=0;
  const canMove=()=>rows.length>slots && slots>0 && !paused && !hover &&
    !pressed && !keyboard && !openKey && !document.hidden && wrap.style.display!=='none';

  function align(index){
    if (!rows.length) return;
    headIndex=(index+rows.length)%rows.length;
    distance=0;
    for (let i=0;i<rows.length;i++) rail.children[i].style.order=(i-headIndex+rows.length)%rows.length;
    rail.style.transform='translate3d(0,0,0)';
  }

  // Move the leftmost button to the right immediately after it leaves the
  // viewport. Each match keeps just one focusable control and one score.
  function animate(now){
    raf=0;
    if (!canMove()) return;
    if (now>=holdUntil && previous) {
      distance += Math.min(80,now-previous)*(phone.matches?32:40)/1000;
      if (distance>=cell) {
        const remainder=distance-cell;
        align(headIndex+1);
        distance=remainder;
      }
      rail.style.transform='translate3d('+(-distance)+'px,0,0)';
    }
    previous=now;
    raf=requestAnimationFrame(animate);
  }
  function syncMotion(){
    if (!canMove()) {
      cancelAnimationFrame(raf);
      raf=previous=0;
    } else if (!raf) {
      previous=0;
      raf=requestAnimationFrame(animate);
    }
  }
  function setMotionButton(){
    const label=paused ? t('리그 스코어 흐름 재생','Play scores','Yambitsani') :
      t('리그 스코어 흐름 일시정지','Pause scores','Imitsani');
    pause.title=label;
    pause.setAttribute('aria-label',label);
    pause.innerHTML=paused ? '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 3l11 7-11 7z"/></svg>' :
      '<svg viewBox="0 0 20 20" aria-hidden="true"><rect x="5" y="3" width="3.4" height="14" rx="1"/><rect x="11.6" y="3" width="3.4" height="14" rx="1"/></svg>';
  }
  function size(reset=false, preserve=false){
    if (!line.clientWidth || !rows.length || wrap.style.display==='none') {
      slots=0;
      syncMotion();
      return;
    }
    const width=line.clientWidth-head.offsetWidth-parseFloat(getComputedStyle(line).columnGap);
    const minimum=lang()==='ko'?(phone.matches?252:277):315;
    const fits=rows.length===1 || width>=rows.length*minimum;
    pause.hidden=fits;
    const w=parseFloat(getComputedStyle(track).width);
    const visible=fits?rows.length:Math.max(1,Math.floor(w/minimum));
    const next=w/visible;
    if (!reset && slots===visible && Math.abs(next-cell)<.01) return;
    slots=visible;
    cell=next;
    rail.style.setProperty('--ur-cell',cell+'px');
    rail.classList.toggle('ur-wrap',reduced.matches && paused && !fits);
    rail.classList.toggle('ur-small',cell<265 || (lang()!=='ko' && cell<310));
    rail.classList.toggle('ur-narrow',cell<335);
    rail.classList.toggle('ur-tiny',cell<222);
    align((reset && !preserve) || fits ? 0 : headIndex);
    syncMotion();
  }
  function clock(match){
    if (match.ended || match.status==='full_time') return t('종료','FT','FT');
    if (match.status==='half_time') return t('전반 종료','HT','HT');
    const minute=leagueTimedGoalMinuteKey(formatLeagueLiveMinute(match));
    return minute?minute+'′':t('진행 중','LIVE','LIVE');
  }
  function badge(row){
    if (row.done) return row.m.pendingTableResult ?
      t('반영 대기','Pending','Dikirani') : '';
    return row.delayed?t('마지막 확인','Last known','Pomaliza'):
      row.m.stale?t('최근 소식','Recent','Posachedwa'):'';
  }
  function buildRow(m){
    const home=getLeagueTeamDisplay(m.homeTeam), away=getLeagueTeamDisplay(m.awayTeam);
    if (home.isOurTeam || away.isOurTeam || m.cupId) return null;
    const key=leagueTeamPairKey(resolveLeagueTeamNameEn(m.homeTeam),resolveLeagueTeamNameEn(m.awayTeam));
    const goals=Array.isArray(m.goals)?m.goals.filter(Boolean):[];
    const h=m.score?.home??'–', a=m.score?.away??'–';
    const done=!!m.ended || m.status==='full_time';
    const delayed=!!(leagueLiveRefreshFailed && !m.realtime && !done);
    const row={m,key,goals,home,away,h,a,done,delayed,time:clock(m)};
    row.note=badge(row);
    // Never reorder on a poll timestamp, language switch or array permutation.
    row.signature=JSON.stringify([h,a,m.status,m.minute,done,!!m.stale,!!m.pendingTableResult,
      goals.map(g=>[g.isHome,g.minuteText,g.scorer])]);
    row.stamp=Number(m.sourceAt) || Date.parse(m.sourceTimestamp || m.updatedAt) || 0;
    row.label=[home.name,h,':',a,away.name,row.time,row.note].filter(Boolean).join(' ');
    return row;
  }
  const logo=side=>side.logo?`<img class="llt-team-logo" src="./${escapeHtml(side.logo)}" alt="">`:'';
  const short=side=>`<span class="llt-team-name" title="${escapeHtml(side.name)}">${escapeHtml(String(side.name).trim().split(/\s+/)[0])}</span>`;

  function draw(row,index){
    const b=node('button','llt-card ur-match',rail);
    b.type='button';
    b.dataset.index=index;
    b.classList.toggle('is-ended',row.done);
    b.classList.toggle('is-stale',!row.done && (row.m.stale || row.delayed));
    b.classList.toggle('ur-text',!!row.note || [row.home,row.away].some(
      side=>String(side.name).trim().split(/\s+/)[0].length>(isKorean?4:7)
    ));
    b.setAttribute('aria-expanded',String(row.key===openKey));
    b.setAttribute('aria-controls',detail.id);
    b.setAttribute('aria-label',row.label+' · '+t('득점자','Scorers','Agoletsa'));
    b.title=[row.label,row.m.pendingTableResult?pendingLeagueResultText():'',leagueLiveRefreshText(row.m)].filter(Boolean).join(' · ');
    const kind=row.done?'llt-ended-badge':row.note?'llt-stale-badge':'llt-minute';
    b.innerHTML=`<span class="ur-time ${kind}">${escapeHtml(row.time)}${row.note?`<small>${escapeHtml(row.note)}</small>`:''}</span>
      <span class="ur-team ur-home">${short(row.home)}${logo(row.home)}</span>
      <strong class="llt-score"><span class="llt-score-num">${escapeHtml(row.h)}</span> : <span class="llt-score-num">${escapeHtml(row.a)}</span></strong>
      <span class="ur-team">${logo(row.away)}${short(row.away)}</span>
      <span class="ur-caret" aria-hidden="true"></span>`;
    return b;
  }
  function sideGoals(row,isHome){
    const team=isHome?row.home:row.away, score=isHome?row.h:row.a;
    const goals=row.goals.filter(g=>!!g.isHome===isHome && String(g.scorer||'').trim());
    let note='';
    if (score==='–') note=t('스코어 확인 중','Awaiting score','Tikudikira zigoli');
    else if (+score===0) note=t('득점 없음','No goals','Palibe zigoli');
    else if (goals.length<+score) note=t('득점자 확인 중','Awaiting scorers','Tikudikira agoletsa');
    return `<div class="ur-side"><b>${logo(team)}${short(team)}</b><div>${+score===0?'':nmsLiveGoalsHtml(goals)}${note?`<span>${note}</span>`:''}</div></div>`;
  }
  function details(key){
    const row=rows.find(r=>r.key===key);
    openKey=row?key:'';
    for(const b of rail.children)b.setAttribute('aria-expanded',String(rows[b.dataset.index].key===openKey));
    detail.hidden=!row;
    if(row){
      const label=t('득점자','Scorers','Agoletsa');
      summary.innerHTML=`<b>${label}</b><small>${escapeHtml(row.m.pendingTableResult?pendingLeagueResultText():leagueLiveRefreshText(row.m))}</small>`;
      detail.setAttribute('aria-label',row.label+' · '+label);
      close.setAttribute('aria-label',t('득점자 접기','Hide scorers','Bisani agoletsa'));
      scorers.innerHTML=sideGoals(row,true)+sideGoals(row,false);
    }else scorers.replaceChildren();
    syncMotion();
  }
  function reveal(index){
    if(rows.length<=slots || rail.classList.contains('ur-wrap'))return;
    const position=(index-headIndex+rows.length)%rows.length;
    align(position<slots?headIndex:index);
  }
  function collapse(){
    const index=rows.findIndex(r=>r.key===openKey);
    if(index>=0){
      reveal(index);
      rail.children[index].focus({preventScroll:true});
    }
    details('');
  }

  pause.addEventListener('click',()=>{
    paused=!paused;
    if(paused)align(headIndex+(distance>cell/2?1:0));
    setMotionButton();
    size(true,true);
  });
  close.addEventListener('click',collapse);
  track.addEventListener('click',event=>{
    const b=event.target.closest('.ur-match');
    if(!b)return;
    const idx=+b.dataset.index, key=rows[idx].key;
    if(event.detail)keyboard=false;
    reveal(idx);
    details(openKey===key?'':key);
  });
  track.addEventListener('pointerenter',e=>{if(e.pointerType==='mouse'){hover=true;syncMotion()}});
  track.addEventListener('pointerleave',()=>{hover=pressed=false;syncMotion()});
  track.addEventListener('pointerdown',()=>{pressed=true;syncMotion()});
  for(const name of ['pointerup','pointercancel','blur']){
    window.addEventListener(name,()=>{if(pressed){pressed=false;syncMotion()}});
  }
  track.addEventListener('focusin',e=>{
    if(!e.target.matches('.ur-match:focus-visible'))return;
    keyboard=true;
    reveal(+e.target.dataset.index);
    syncMotion();
  });
  track.addEventListener('focusout',e=>{
    if(!track.contains(e.relatedTarget)){keyboard=false;syncMotion()}
  });
  wrap.addEventListener('keydown',e=>{
    if(e.key==='Escape' && openKey){e.preventDefault();collapse();return}
    if(!e.target.matches('.ur-match') || !['ArrowLeft','ArrowRight'].includes(e.key))return;
    e.preventDefault();
    const index=(+e.target.dataset.index+(e.key==='ArrowRight'?1:-1)+rows.length)%rows.length;
    reveal(index);
    rail.children[index].focus({preventScroll:true});
  });
  reduced.addEventListener?.('change',()=>{paused=reduced.matches;setMotionButton();size(true)});
  document.addEventListener('visibilitychange',syncMotion);
  if(typeof ResizeObserver==='function')new ResizeObserver(()=>size()).observe(line);
  else window.addEventListener('resize',()=>size());
  document.fonts?.ready.then(()=>size());

  window.UTDLeagueRibbon=function(matches,stripLiveMatch){
    if(currentView!=='rank'){
      byId('initialLeagueSpace')?.remove();
      wrap.style.display='none';
      hover=keyboard=pressed=false;
      syncMotion();
      return;
    }
    const incoming=matches.map(buildRow).filter(Boolean);
    const unavailable=leagueLiveRefreshFailed && getLeaguePollWindowState(Date.now()).inWindow;
    if(incoming.length || unavailable)byId('initialLeagueSpace')?.remove();
    status.textContent=leagueLiveRefreshText();
    head.title=status.textContent;
    status.hidden=!status.textContent;
    status.classList.toggle('ur-sr',incoming.length>0);
    if(!incoming.length){
      wrap.style.display=unavailable && !stripLiveMatch && !matches.length?'':'none';
      title.textContent=t('리그 실황','League scores','Zigoli');
      count.hidden=pause.hidden=track.hidden=true;
      rows=[];
      rail.replaceChildren();
      hover=pressed=keyboard=false;
      details('');
      return;
    }
    const wasHidden=wrap.style.display==='none';
    wrap.style.display='';
    count.hidden=track.hidden=false;
    title.textContent=t('리그 LIVE','LIVE','LIVE');
    count.textContent=String(incoming.length);
    count.dataset.unit=t('경기',' games',' masewero');
    const old=new Map(rows.map((row,i)=>[row.key,{...row,i}]));
    const changed=incoming.filter(r=>old.size && old.get(r.key)?.signature!==r.signature);
    // Same-poll changes take precedence by their source time, stable on ties.
    changed.sort((a,b)=>b.stamp-a.stamp);
    const priority=new Map(changed.map((r,i)=>[r.key,i]));
    const order=r=>priority.get(r.key)??(changed.length+(old.get(r.key)?.i??0));
    incoming.sort((a,b)=>order(a)-order(b));
    const refresh=wasHidden || langKey!==lang() || changed.length || rows.length!==incoming.length ||
      incoming.some((r,i)=>r.key!==rows[i]?.key || r.note!==rows[i]?.note);
    const focused=track.contains(document.activeElement)?rows[document.activeElement.dataset.index]?.key:null;
    rows=incoming;
    langKey=lang();
    if(!refresh){
      if(openKey)details(openKey);
      return;
    }
    clearTimeout(flash);
    rail.replaceChildren();
    rows.forEach(draw);
    setMotionButton();
    holdUntil=performance.now()+(changed.length?2550:1550);
    size(true);
    details(openKey);
    if(focused){
      const idx=rows.findIndex(row=>row.key===focused);
      if(idx>=0){reveal(idx);rail.children[idx].focus({preventScroll:true})}
    }
    if(changed.length){
      const updated=rail.firstElementChild;
      updated.classList.add('ur-updated');
      announcement.textContent=changed.map(row=>row.label).join(' · ');
      flash=setTimeout(()=>updated.classList.remove('ur-updated'),2700);
    }
  };
  if(leagueLiveRenderedCache.length || leagueLiveRefreshFailed)renderLeagueLiveTicker(leagueLiveRenderedCache);
})();


// 치주물루 홈 포스터. 일반 스크립트로 app.js 다음에 로드합니다.
(() => {
'use strict';
const desktop = matchMedia('(min-width: 1200px)');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const say = (ko,en,ny) => clubText(ko,en,ny);
const styles = ['blue','white','pink'];
const fixedKits = {blue:'A',white:'B',pink:'A'};
const codes = new Map([
 ['Chizumulu United FC','cu'],['Chibavi Real Stars FC','ch'],['Chilumba Barracks FC','cl'],
 ['Jenda United FC','ze'],['Euthini Veterans FC','eu'],['Chipolopolo Boys FC','bo'],
 ['Luviri FC','lu'],["M'mbelwa Warriors FC",'mb'],['Vision S Academy','vi'],['Chintheche United FC','ci']
]);
const code = team => codes.get(team) || team;
const validScore = n => Number.isInteger(n) && n>=0;
const expires = ms => kstMidnightUTCMillis(ms) + 33 * 3600000;
const short = (en,ko) => isKorean ? (en==='Vision S Academy'?'비전 S':(ko||en).split(' ')[0]) : en.replace(/ FC$/,'');
const labelFor = (fixture,week) => {
 const label = nextMatchNotchLabels(fixture,week);
 return say(label.ko,label.en,label.en.replace(/^League/,'Ligi').replace('WK ','Sabata '));
};

function recorded(row,now) {
 const kickoffMs = kickoffUTCMillis(row.kickoffDate,row.kickoffTime||'12:00');
 if (!kickoffMs || kickoffMs>now || expires(kickoffMs)<=now) return null;
 const cf = row.cupFixture, g = row.leagueFixture || cf?.match || row.friendlyFixture;
 if (!g || ![g.homeScore,g.awayScore].every(validScore)) return null;
 const {homeEn=g.home,awayEn=g.away,homeKo,awayKo,homeScore,awayScore} = g;
 const label = cf ? say([row.cupLabelKo,row.cupRoundKo].join(' · '),[row.cupLabelEn,row.cupRoundEn].join(' · ')) :
   row.leagueFixture ? labelFor(row,row.weekNum) : say('친선경기','Friendly','Masewera aubwenzi');
 const path = cf ? cupMatchCenterPath(cf.cup,cf.round,cf.match) :
   row.leagueFixture ? leagueFixturePath(homeEn,awayEn,g.fixtureId) : g.id ? 'friendly/match/'+encodeURIComponent(g.id) : '';
 return {homeEn,awayEn,homeKo,awayKo,homeScore,awayScore,kickoffMs,expiresAt:expires(kickoffMs),label,
         url:path?'#/'+path:'',match:row};
}

function liveState() {
 const ctx=nmsStripLiveCtx, game=ctx && findNextMatchStripLiveMatch();
 if (!game || ![game.score?.home,game.score?.away].every(validScore)) return null;
 const reversed = ctx.cupId ? mmbelwaLiveTeam(game.homeTeam.name)!==mmbelwaLiveTeam(ctx.homeEn) :
                             resolveLeagueTeamNameEn(game.homeTeam)!==ctx.homeEn;
 const {home,away} = game.score;
 return {ctx,game,reversed,homeScore:reversed?away:home,awayScore:reversed?home:away,ended:game.ended || game.status==='full_time'};
}

// 최종 데이터 반영 전에는 중계 종료 점수를 사용합니다. 같은 일정의 공식 결과가 들어오면 항상 우선합니다.
let lastBroadcast = null;
function lastResult() {
 if (typeof getMyRecentMatches!=='function' || document.body?.classList.contains('season-archive')) return null;
 const now=Date.now(), live=liveState();
 if (live && !live.ended) {lastBroadcast=null;return null}
 const official=getMyRecentMatches(3).map(row=>recorded(row,now)).filter(Boolean).at(-1);
 const ctx=nmsStripLiveCtx;
 if (ctx && now>=ctx.kickoffMs && now<expires(ctx.kickoffMs)) {
  const {homeEn,awayEn,kickoffMs}=ctx;
  const pending = !ctx.cupId && [...pendingLeagueResults.values()].find(item=>item.kickoffAt===kickoffMs &&
      item.match.homeEn===homeEn && item.match.awayEn===awayEn);
  if (live || pending) {
   const info=getMyRankedTeam(), nm=info && pickNextMatchesForStrip(info.team).primary;
   if (nm) {
    const homeKo=nm.homeAway==='H'?info.team.nameKo:nm.oppKo,awayKo=nm.homeAway==='H'?nm.oppKo:info.team.nameKo;
    const cup=ctx.cupId && getDisplayCups().find(c=>c.id===ctx.cupId);
    const round=cup?.rounds[nm.cupRoundIndex], g=round?.matches[nm.cupMatchIndex];
    const fixture=!cup && findNextLeagueFixture(info.team.nameEn,info.team.nameKo);
    const path=g?cupMatchCenterPath(cup,round,g):cup?'cup/'+encodeURIComponent(cup.id):leagueFixturePath(homeEn,awayEn,fixture?.found?.fixtureId);
    lastBroadcast={homeEn,awayEn,homeKo,awayKo,kickoffMs,expiresAt:expires(kickoffMs),
     homeScore:live?.homeScore??pending.score.home,awayScore:live?.awayScore??pending.score.away,
     label:labelFor(nm,fixture?.roundKey?roundKeyPos(fixture.roundKey):null),url:'#/'+path,match:null};
   }
  }
 }
 if (lastBroadcast && (now>=lastBroadcast.expiresAt || now<lastBroadcast.kickoffMs ||
     (official && official.kickoffMs>=lastBroadcast.kickoffMs))) lastBroadcast=null;
 return lastBroadcast || official || null;
}
window.cuHomeLastResult = lastResult;


// 이전 경기 포스터의 선발 중복 여부도 실제 경기 순서로 재현합니다.
const imageCache=new Map();
function imageAt(src) {
 if (!imageCache.has(src)) imageCache.set(src,new Promise(resolve=>{
  const image=new Image();
  image.onload=()=>resolve(image);
  image.onerror=()=>resolve(null);
  image.src=src;
 }));
 return imageCache.get(src);
}
async function portrait(number) {
 for (const ext of ['png','webp','jpg']) {
  const image=await imageAt(number+'L.'+ext);
  if (image) return image;
 }
 return null;
}
function squadIndex() {
 const aliases=new Map(),roster={};
 for (const p of squadData) {
  if (!Number.isInteger(p.number) || ['released','terminated','transferred','inactive'].includes(p.status)) continue;
  roster[p.number]=isKorean?p.nameKo:p.nameEn;
  for (const k of [p.nameEn,p.nameKo,...(p.aliasesEn||[]),...(p.aliasesKo||[])]) if (k) aliases.set(k.toUpperCase(),p.number);
 }
 const number=raw=>{
  if (Number.isInteger(raw) || /^\d+$/.test(raw)) return Number(raw);
  const k=String(raw||'').split('(')[0].trim().toUpperCase();
  return aliases.get(nameAliases[k]||k) || aliases.get(k);
 };
 return {roster,number};
}
function candidates(matches,fixtures,squad) {
 let previous=[],ordered=[];
 for (const row of matches) {
  const cup=row.cupFixture,g=cup?.match || row.friendlyFixture || row.leagueFixture;
  if (!g) continue;
  const key=cup?cup.cup.id+':'+g.id:row.roundKey;
  const lineup=cup?cupMatchLineups[key] || announcedMatchLineups[key] :
    row.roundKey?matchLineups[key] || announcedMatchLineups['league:'+key] : g.lineup || g.startingXISource;
  const motm=cup?cupMotmNumbers(cup.cup.id,g.id,key):teamAwards.motm[key]||[];
  const starters=(lineup?.starters||[]).map(p=>p.number);
  const players=[...(lineup?.starters||[]),...(lineup?.subsIn||[])];
  const goals=players.filter(p=>p.goals?.length).map(p=>p.number);
  const assists=players.flatMap(p=>p.assists||[]);
  if (row.leagueFixture) {
   const f=fixtures.find(m=>m.roundKey===key && m.homeEn===g.homeEn && m.awayEn===g.awayEn);
   const scorers=isMyTeamName(g.homeEn,g.homeKo)?f?.scorersHome:f?.scorersAway;
   goals.push(...String(scorers||'').split(',').filter(s=>!/자책골|\bOG\b/i.test(s)));
  }
  if (row.friendlyFixture) goals.push(...(g.goals||[]).map(item=>item.number));
  for (const goal of g.chizumuluScorers||[]) {
   goals.push(goal.name);
   if (goal.assist) assists.push(goal.assist);
  }
  const list=[...motm,...goals,...assists,...starters.filter(id=>!previous.includes(id)),...starters];
  const ranked=[...new Set(list.map(squad.number).filter(id=>squad.roster[id]))];
  if (ranked.length) {
   ordered=[...new Set([...ranked,...ordered])];
   previous=ordered.slice(0,3);
  }
 }
 return ordered;
}
async function getPhotos(model) {
 const {ids,squad}=model;
 const photos={}, picks=[];
 const badge=imageAt(model.logo);
 for (let start=0;start<ids.length && picks.length<3;) {
  const batch=ids.slice(start,start+3-picks.length);
  const portraits=await Promise.all(batch.map(portrait));
  batch.forEach((id,i)=>{
   if (!portraits[i]) return;
   photos['f'+id]=portraits[i];
   picks.push({id,name:squad.roster[id]});
  });
  start+=batch.length;
 }
 photos.cu=await badge;
 if (picks[1]?.id===21) [picks[1],picks[2]]=[picks[2],picks[1]];
 return {photos,picks};
}

function summarize(rows){
 let st={pts:0,rank:0,hw:0,hn:0,streak:0,aw:0,an:0,wins:0,n:0,cs:0,homeCS:0,awayCS:0,vs:{}};
 for(const [a,b,x,y] of [...rows].sort((a,b)=>a[4].localeCompare(b[4]))){
  if((a!=='cu'&&b!=='cu')||![x,y].every(Number.isInteger))continue;
  let home=a==='cu',gf=home?x:y,ga=home?y:x,w=+(gf>ga),clean=+(ga===0);
  st.n++;st.pts+=w*3+ +(gf===ga);st.wins+=w;st.cs+=clean;
  if(home){st.hn++;st.hw+=w;st.homeCS+=clean;st.streak=w?st.streak+1:0}
  else{st.an++;st.aw+=w;st.awayCS+=clean}
  st.vs[home?b:a]??=[gf,ga]
 }
 return st
}
function reader(team,results){
 const matches=results.filter(([a,b,x,y])=>(team===a||team===b)&&Number.isInteger(x)&&Number.isInteger(y));
 const h=matches.filter(g=>g[0]===team);
 return {oppN:matches.length,oppHome:h.length,oppWin:h.filter(g=>g[2]>g[3]).length,oppDraw:h.filter(g=>g[2]===g[3]).length,oppGA:h.reduce((s,g)=>s+g[3],0),
 oppPts:matches.reduce((t,[a,b,x,y])=>t+(x===y?1:((a===team?x>y:y>x)?3:0)),0)}
}
function typeFor(s){
 if(s.rank===1)return 0;
 const top=s.leaderPts;
 return top-s.pts<=3?1:2
}
function cards(m,state,players){
 const n=m.id,opp=m.short,s=state;
 const result=[],slots=players,t=m.league?typeFor(s):null;
 const add=(a,b,detail,kind)=>{
   const i=result.length,kit=styles[i];
   result.push({a,b,detail,kind,kit,edition:fixedKits[kit],player:slots[i],match:m,stats:s,copyType:t})
 };
 if(!m.league){
  switch(n){
 case 'dz':
  add('FA컵 본선 32강','1부 데자와 맞붙는다','치주물루 유나이티드  vs  데자 다이너모스   ·   10번 경기','본선 대진');
  add('카롱가를 넘은 치유','이젠 16강을 향해','북부 예선 2라운드   ·   카롱가전 1–0 승','예선 결과');
  add('데자전에서 이기면','16강도 치유가 홈팀','16강 상대는 빅 불리츠와 음주주 시티 해머스의 승자','다음 대진');
  break;
 case 'mm':{
  
  add('친테체전 4–1 승리','다음은 지역 2라운드','음벨와컵   ·   1라운드에서 터진 네 골','직전 라운드');
  add('본선 16강까지','이제 한 경기',m.pending?'지역 2라운드 대진 추첨 대기':'지역 2라운드   ·   '+m.short+'전','진출 조건');
  add('3·4부에 배정된 9자리',m.pending?'치유의 다음 상대는?':'다음 상대는 '+m.short,'본선 16강   ·   3·4부 9팀과 지역 예선 7팀','대진 추첨');
  break;
 }}
 return result
 }
 const p=s.pts,q=s.oppPts,diff=p-q,win=diff+3,remaining=s.total-s.n,back=Math.max(0,s.leaderPts-p);
 const finished=s.titleSettled===true||back>3*remaining;
 const lead=back?'선두와 '+back+'점 차':'선두와 승점 동률';
 const overview='치유 '+s.rank+'위   ·   '+s.n+'경기 '+p+'점   ·   잔여 '+remaining+'경기';
 const compare='치유 '+p+'점   ·   '+opp+' '+q+'점';
 const vs=diff===0?'나란히 승점 '+p+'점':diff>0?'치유가 '+diff+'점 앞선다':opp+'에 '+(-diff)+'점 뒤진 치유';
 const impact=win>0?'승리 시 '+win+'점 차 우위':win===0?'승리 시 승점 동률':'승리 시 '+(-win)+'점 차로 추격';
 const ifWin='치유 승점 '+p+'점   ·   승리 시 '+(p+3)+'점';
 const defHome='리그 홈 '+s.hn+'경기 '+s.hw+'승',defAway='리그 원정 '+s.an+'경기 '+s.aw+'승';
 const head=(s.vs[n]||[]).join('–'),first='첫 맞대결   ·   치유 '+head+' '+opp;
 const h=s.oppHome,w=s.oppWin,draws=s.oppDraw;
 const oppHome=()=>opp+' 홈 '+h+'경기 '+w+'승 '+draws+'무'+(h>w+draws?' '+(h-w-draws)+'패':'');
 const remDiff=s.n-s.oppN;
 const word=['','한','두','세','네','다섯','여섯','일곱','여덟','아홉','열'][Math.abs(remDiff)]||Math.abs(remDiff);
 const gamesLeft=remDiff?(remDiff>0?opp+'는 ':'치유는 ')+word+' 경기 더 남았다':'남은 경기도 '+remaining+'경기씩';
 const recentHome=s.hn===s.hw&&s.hn?'홈 '+s.hn+'전 전승':s.streak>=2?'홈 '+s.streak+'연승':'홈 '+s.hn+'경기 '+s.hw+'승';
 const projected=s.streak>0?'홈 '+(s.streak+1)+'연승 도전':'시즌 홈 '+(s.hw+1)+'승 도전';
 const form=back?'선두 '+s.leaderPts+'점   ·   치유 '+p+'점':'리그 '+s.rank+'위   ·   승점 '+p+'점';
 // Rows are independent, written for the fixture. Column order is Blue, White B, Pink A.
 function choose(first,near,chase){
   for(const copy of [first,near,chase][t])add(...copy)
 }
 switch(n){
 case 'cl':{
  const extra='남은 리그 경기   ·   치유 '+remaining+'경기   /   칠룸바 '+(s.total-s.oppN)+'경기';
  const walls='칠룸바 홈 '+h+'경기 '+s.oppGA+'실점';
  choose([
   ['선두 치유의 원정길','이번엔 칠룸바다',oppHome(),'원정 기록'],
   ['치테코에서 넣은 네 골','이번엔 칠룸바 홈에서',first+'   ·   '+walls,'첫 맞대결'],
   ['선두를 지키려면','칠룸바를 또 꺾어야 한다',compare+'   ·   '+impact,'선두 수성']
  ],[
   [lead,'칠룸바 원정이 고비다',overview,'선두 경쟁'],
   [vs,'칠룸바전 승리 시 '+(win>0?win+'점 앞선다':win===0?'동률':(-win)+'점 차'),extra,'맞대결 승점'],
   ['홈에서 꺾었던 칠룸바','원정에서도 이겨야 한다',first+'   ·   '+defAway,'승격 경쟁']
  ],[
   [walls,'치테코에선 한 경기 4실점','10월 첫 맞대결   ·   치유 4–0 칠룸바','첫 맞대결'],
   [vs,gamesLeft,extra,'남은 경기'],
   ['치바비도 음벨와도 졌다','우린 여기서 이겨야 한다','칠룸바 홈   ·   치바비전 1–0 승   /   음벨와전 1–0 승','승격 경쟁']
  ]);break
 }
 case 'ze':{
  const risk=diff>0&&diff<3?'지면 젠다가 앞선다':diff===0?'비기면 그대로 동률이다':diff<0?'비겨선 격차를 못 좁힌다':diff===3?'지면 젠다와 동률이다':'젠다가 쫓아오고 있다';
  choose([
   ['1위 치유가 간다','치바비를 꺾은 젠다로','8월 젠다 1–0 치바비   ·   '+oppHome(),'젠다 원정'],
   ['젠다를 무너뜨린 네 골','네 명이 한 골씩 넣었다',first,'첫 맞대결'],
   ['선두 싸움의 고비','젠다 원정은 꼭 이겨야 한다',compare+'   ·   '+impact,'선두 수성']
  ],[
   ['선두를 바짝 쫓는 치유','다음 상대는 젠다',form+'   ·   '+defAway,'선두 경쟁'],
   ['치테코에선 4–0','이번엔 젠다 안방이다',oppHome(),'원정 기록'],
   ['선두를 넘보려면','젠다부터 꺾어야 한다',compare+'   ·   '+impact,'승격 경쟁']
  ],[
   ['치바비가 패한 곳','젠다로 간다','8월 젠다 1–0 치바비   ·   '+oppHome(),'젠다 원정'],
   ['첫 대결은 4–0','네 골, 네 명의 득점자','피리   ·   디킨스 니렌다   ·   벤자민 니렌다   ·   카타파','첫 맞대결'],
   [risk,'젠다전은 반드시 이겨야 한다',compare+'   ·   '+impact,'승격 경쟁']
  ]);break
 }
 case 'ch':
  choose([
   ['1위 치유의 홈으로','치바비가 온다',recentHome+'   ·   '+compare,'선두 경쟁'],
   ['9월엔 한 골 차 패배','이번엔 우리 안방이다',first+'   ·   '+defHome,'첫 맞대결'],
   ['치바비를 꺾어야','선두를 굳힐 수 있다',compare+'   ·   '+impact,'선두 수성']
  ],[
   [lead,'치테코로 치바비가 온다',compare+'   ·   '+recentHome,'선두 경쟁'],
   ['원정에선 1–2','이번엔 홈에서 갚을 차례',first+'   ·   '+defHome,'첫 맞대결'],
   [win>0?'이기면 치바비를 앞선다':win===0?'이기면 치바비와 동률':'치바비와 정면승부','치테코에서 이겨야 한다',compare+'   ·   '+impact,'승격 경쟁']
  ],[
   [s.hw===s.hn&&s.hn>0&&w===h&&h>0?(h===s.hn?'나란히 홈 '+h+'전 전승':'두 팀 모두 홈 전승'):'9월엔 치바비가 웃었다','이번엔 치테코다','9월 첫 맞대결   ·   치바비 2–1 치주물루','홈 맞대결'],
   [diff<0?'치바비와 '+(-diff)+'점 차':vs,win<0?'이기면 '+(-win)+'점 차':win>0?'이기면 '+win+'점 앞선다':'이기면 승점 동률',compare,'맞대결 승점'],
   ['치바비와 마지막 맞대결','직접 꺾어야 한다',defHome+'   ·   '+ifWin,'승격 경쟁']
  ]);break;
 case 'eu':
  choose([
   ['선두 치유의 홈경기','에우티니가 온다',overview,'선두 경쟁'],
   ['첫 대결에서 내준 한 골','치테코에서 갚을 차례',first,'첫 맞대결'],
   ['1위 수성의 조건','에우티니전 승점 3점',defHome+'   ·   '+ifWin,'선두 수성']
  ],[
   [lead,'이번 무대는 치테코',form+'   ·   '+recentHome,'승점 차'],
   ['원정에선 0–1','홈에선 승부를 뒤집는다',defHome+'   ·   '+projected,'홈 기록'],
   ['에우티니를 잡고','선두를 압박한다',ifWin,'선두 경쟁']
  ],[
   [recentHome,projected,'에우티니와 두 번째 맞대결   ·   리그 '+s.rank+'위','홈 기록'],
   ['첫 대결은 '+head,'이번엔 치유 홈에서',defHome+'   ·   상대는 에우티니 베테랑스','첫 맞대결'],
   ['에우티니를 잡으면','승점 '+(p+3)+'점',overview,'승점']
  ]);break;
 case 'bo':
  choose([
   ['치폴로폴로와 첫 승부','두 팀 모두 골이 없었다',first,'첫 맞대결'],
   ['치폴로폴로와 두 번째 승부','치테코에서 한 골이 필요하다',recentHome+'   ·   '+overview,'홈 기록'],
   ['1위를 지키려면','이번엔 승점 3점이다',ifWin,'선두 수성']
  ],[
   [lead,'치폴로폴로와 홈 승부',form,'선두 경쟁'],
   ['원정에서 지킨 무실점','이번엔 득점이 필요하다',first+'   ·   '+defHome,'첫 맞대결'],
   ['0–0으로 끝난 첫 승부','비길 여유는 없다',ifWin,'승점']
  ],[
   ['지난 대결은 '+head,'이번엔 골문을 열어라',first,'첫 맞대결'],
   ['치폴로폴로를 막아낸 수비','홈에서도 무실점에 도전',defHome+'   ·   '+overview,'홈 기록'],
   ['원정에선 승점 1점','홈에선 3점이 필요하다',ifWin,'승점']
  ]);break;
 case 'lu':
  choose([
   ['1위로 떠나는 원정','상대는 루비리',overview,'선두 경쟁'],
   ['네 골을 넣고도','한 골도 내주지 않았다',first,'첫 맞대결'],
   ['루비리 원정에서도','승점 3점으로 선두를 지켜라',defAway+'   ·   '+ifWin,'선두 수성']
  ],[
   ['선두에 바짝 붙은 치유','루비리로 간다',form,'선두 경쟁'],
   ['치테코에선 4–0','루비리와 두 번째 승부',defAway,'첫 맞대결'],
   ['원정 '+(s.aw+1)+'승으로','선두를 쫓는다',ifWin,'원정 기록']
  ],[
   ['홈에서 터진 네 골','이번엔 루비리 원정',first+'   ·   '+defAway,'첫 맞대결'],
   ['루비리와 다시 만난다','루비리전 연속 무실점 도전','루비리와의 첫 리그 맞대결   ·   '+head+' 승','수비'],
   ['루비리에서 필요한 건','승점 3점이다',ifWin+'   ·   '+defAway,'승점']
  ]);break;
 case 'mb':
  choose([
   ['선두 치유의 안방에서','음벨와와 재대결',compare,'선두 경쟁'],
   ['원정 승부를 가른 한 골','치테코에서 다시 붙는다',first+'   ·   '+defHome,'첫 맞대결'],
   ['음벨와를 다시 꺾고','1위를 지켜라',compare+'   ·   '+impact,'선두 수성']
  ],[
   [lead,'음벨와전의 무게',form,'선두 경쟁'],
   ['첫 승부에선 치유가 웃었다','음벨와 원정 2–1 승리',defHome+'   ·   '+compare,'첫 맞대결'],
   ['선두를 다투려면','음벨와를 또 잡아야 한다',ifWin,'승격 경쟁']
  ],[
   [diff?'승점 '+Math.abs(diff)+'점 차':'나란히 승점 '+p+'점','음벨와와 정면승부',compare+'   ·   리그 '+m.round,'맞대결 승점'],
   ['원정에서 '+head+' 승','홈에서도 음벨와를 잡아라',defHome+'   ·   리그 '+s.rank+'위','첫 맞대결'],
   ['음벨와를 이기면',win>0?'승점 '+win+'점 차로 앞선다':win===0?'두 팀은 승점 동률':(-win)+'점 차로 좁힌다',ifWin,'승점']
  ]);break;
 case 'vi':
  choose([
   ['선두 치유의 다음 행선지','비전 S 원정',defAway+'   ·   '+overview,'원정 기록'],
   ['세 골 차로 잡은 비전 S','이번엔 원정에서 만난다',first,'첫 맞대결'],
   ['비전 S를 꺾고','시즌 '+(s.wins+1)+'승으로 선두를 지켜라',ifWin,'선두 수성']
  ],[
   [lead,'비전 S와 두 번째 승부',form,'선두 경쟁'],
   ['첫 대결 무실점 승리','원정에서도 지켜라',first+'   ·   '+defAway,'첫 맞대결'],
   ['선두를 따라붙을 기회','비전 S를 또 잡아야 한다',ifWin,'승점']
  ],[
   ['비전 S 원정에서','시즌 원정 '+(s.aw+1)+'승 도전',defAway+'   ·   리그 '+s.rank+'위','원정 기록'],
   ['홈에서 세 골을 넣었다','이번 무대는 비전 S 원정',first,'첫 맞대결'],
   ['승점 '+(p+3)+'점을 향해','원정 승리가 필요하다',overview,'승점']
  ]);break;
 case 'ci':
  choose([
   ['리그 1위 치유','친테체를 홈으로 부른다',overview,'선두 경쟁'],
   ['컵에서는 4–1 대승','리그에선 아직 무득점','친테체전   ·   리그 0–0   /   음벨와컵 4–1 승','두 대회'],
   ['선두를 지킬 승점 3점','친테체를 꺾어라',ifWin,'선두 수성']
  ],[
   ['친테체와 치테코에서','선두 싸움이 걸렸다',form,'선두 경쟁'],
   ['첫 대결은 0–0','컵에서 터진 네 골을 떠올려라',defHome+'   ·   음벨와컵 친테체전 4–1 승','두 대회'],
   ['이번엔 리그에서도','친테체를 이겨야 한다',ifWin,'승점']
  ],[
   ['리그 첫 대결은 '+head,'친테체 골문을 열어라',first+'   ·   '+defHome,'첫 맞대결'],
   ['컵에선 네 골','리그에서도 필요한 한 골','음벨와컵 친테체전 4–1 승   ·   치유 리그 '+s.rank+'위','컵 맞대결'],
   ['남은 리그 '+remaining+'경기','치테코에서 승점 3점을',ifWin,'남은 경기']
  ]);break;
 }
 if(finished){
  // No live promotion claim after a title outcome or mathematical elimination.
  const fallback=[[opp+'와 두 번째 승부',m.side==='원정'?'이번에는 원정이다':'이번에는 치테코다',first],
   ['리그 '+s.n+'경기 '+s.wins+'승',m.side==='홈'?defHome:defAway,overview],
   [opp+'전 승리로','시즌 '+(s.wins+1)+'승 도전',ifWin]];
  result.forEach((it,i)=>{[it.a,it.b,it.detail]=fallback[i];it.kind='시즌 기록';it.settled=true})
 }
 return result
}

const scoreText=(m,u,t,sep='–')=>(m.side==='원정'?[t,u]:[u,t]).join(sep);
function liveCard(m,events,photos,roster){
 const complete=events.filter(ev=>ev&&[m.id,'cu'].includes(ev.team)&&!ev.cancelled&&ev.confirmed!==false&&!ev.shootout);
 const seen=new Set(),goals=complete.filter(ev=>ev.id==null||(!seen.has(ev.id)&&seen.add(ev.id)));
 let us=0,them=0,lastLead=null;
 for(const e of goals){
  if(us!==them)lastLead=us>them?'cu':m.id;
  if(e.team==='cu')us++;else them++
 }
 const g=goals.at(-1),scored=g?.team==='cu',opp=m.short;
 const row={us,them,goals,match:m,live:true,scored,kit:'blue',edition:'A',minute:g?.minute??0,player:null,kind:'LIVE',eventKind:'킥오프'};
 if(!g)return {...row,a:'경기 진행 중',b:'치유와 '+opp+'의 맞대결',detail:'치유   ·   0–0   ·   '+opp,sub:'전반 진행 중'};
 const delta=scored?us-them:them-us,margin=Math.abs(delta);
 const changing=lastLead&&lastLead!==g.team;
 const kind=goals.length===1?(scored?'선제골':'선제 실점'):
   delta===0?(scored?'동점골':'동점 허용'):
   delta<0?(scored?'만회골':'추격골 허용'):
   delta>1?(scored?'추가골':'추가 실점'):
   changing?(scored?'역전골':'역전 허용'):(scored?'재리드':'다시 리드 허용');
 const pid=g.player,name=scored&&!g.ownGoal?(roster[pid]||g.playerName||''):'';
 let player=name&&roster[pid]&&photos['f'+pid]?{id:pid,name}:null;
 const scorer=g.ownGoal?(scored?'상대 자책골':'치유 자책골'):name||(scored?'치유':opp);
 const by=(tag)=>g.ownGoal?scorer:(name?name+', ':'치유 ')+tag;
 const trail={1:'한',2:'두',3:'세',4:'네'}[margin]||margin;
 const text={
   '선제골':[by('선제골'),'치유가 앞서간다'],
   '추가골':[by('추가골'),trail+' 골 차로 벌린다'],
   '만회골':[by('만회골'),'이제 '+trail+' 골 차다'],
   '동점골':[by('동점골'),'치유가 따라붙었다'],
   '역전골':[by('역전골'),'치유가 경기를 뒤집었다'],
   '재리드':[by('추가골'),'치유가 다시 앞선다'],
   '선제 실점':[opp+'에 선제골 허용','치유가 한 골 뒤진다'],
   '추격골 허용':[opp+'에 한 골 내줬다','치유가 '+trail+' 골 앞선다'],
   '동점 허용':[opp+'에 동점골 허용','승부는 다시 원점'],
   '역전 허용':[opp+'에 역전골 허용','한 골 차로 뒤진 치유'],
   '추가 실점':['치유, 추가 실점',trail+' 골 차로 벌어졌다'],
   '다시 리드 허용':[opp+'의 추가골','치유가 다시 한 골 뒤진다']
 }[kind];
 if(!scored&&g.ownGoal)text[0]='치유 자책골';
 const at=String(g.minute??'').trim(),time=at?at+'′':'시간 미확인';
 const before=scoreText(m,us-Number(scored),them-Number(!scored)),after=scoreText(m,us,them);
 const desc=(m.side==='원정'?opp+'  '+after+'  치유':'치유  '+after+'  '+opp);
 const small=scored&&!name&&!g.ownGoal?'득점자 확인 중':'';
 const note=g.ownGoal?scorer:scored?name||'득점자 확인 중':opp+' 득점';
 return {...row,eventKind:kind,kit:scored?(kind==='역전골'?'pink':'blue'):'white',edition:scored?'A':'B',
  minute:at,player,a:text[0],b:text[1],detail:time+'   ·   '+(m.side==='원정'?opp+' vs 치유':'치유 vs '+opp)+'       '+before+'   →   '+after+(small?'    ·    '+small:''),
  before,after,sub:time+'  '+note,scorer,description:desc}
}


function getModel() {
 const info=getMyRankedTeam();
 if (!info) return null;
 const final=lastResult(),live=final?null:liveState(),nm=pickNextMatchesForStrip(info.team).primary;
 if (!nm && !final) return null;
 const games=[], fixtures=[],squad=squadIndex();
 forEachLeagueScoringMatch(f=>{
  games.push([code(f.homeEn),code(f.awayEn),f.homeScore,f.awayScore,f.kickoffDate||'']);
  if (isMyTeamName(f.homeEn,f.homeKo)||isMyTeamName(f.awayEn,f.awayKo)) fixtures.push(f);
 });
 const ids=candidates(getMyRecentMatches(60),fixtures,squad);
 const model={logo:info.team.logoSrc,squad,ids};
 if (final) return {...model,final};
 const league=nm.comp==='league';
 const weekKey=league && (nm.roundKey || findNextLeagueFixture(info.team.nameEn,info.team.nameKo)?.roundKey);
 const week=weekKey?roundKeyPos(weekKey):null;
 const id=league?code(nm.oppEn):
   nm.cupId==='faCup2627' && nm.oppEn==='Dedza Dynamos FC' && /32/.test(nm.roundLabelKo)?'dz':
   nm.cupId==='mmbelwaCup' && /2\s*(?:R|라운드)/i.test(nm.roundLabelKo)?'mm':'cup';
 const m={id,league,side:nm.homeAway==='H'?'홈':'원정',round:league?wkKo(week):nm.roundLabelKo,
  short:short(nm.oppEn,nm.oppKo),label:labelFor(nm,week),pending:nm.oppEn==='TBD'};
 const own=isKorean?'치주물루':'Chizumulu';
 m.versus=(m.side==='홈'?[own,m.short]:[m.short,own]).join('  vs  ');
 m.header=m.label+'      '+m.versus;
 if (live && !live.ended) {
  const events=(live.game.goals||[]).map(goal=>{
   const mine=(live.reversed?!goal.isHome:goal.isHome)===(m.side==='홈');
   const minute=String(goal.minuteText||'').match(/\d+(?:\s*\+\s*\d+)?/)?.[0]||'';
   return {team:mine?'cu':id,minute,player:mine?squad.number(goal.scorer):null,ownGoal:goal.ownGoal};
  });
  const scorer=events.at(-1)?.player;
  if (scorer && squad.roster[scorer]) {
   if (ids.includes(scorer)) ids.splice(ids.indexOf(scorer),1);
   ids.unshift(scorer);
  }
  return {...model,m,events,live:{stale:live.game.stale,home:live.homeScore,away:live.awayScore}};
 }
 const table=getRankedTeams('all');
 const state={...summarize(games),...reader(id,games),rank:info.rank,pts:info.team.pts,
  leaderPts:table[0].pts,total:(info.total-1)*2};
 if (state.rank===1) state.titleSettled=table.slice(1).every(t=>t.pts+3*(state.total-t.played)<state.pts);
 return {...model,m,state};
}

function makeSlides(model,picks,photos) {
 const {final,m,state,live,events,squad}=model;
 if (final) {
  const home=isMyTeamName(final.homeEn,final.homeKo);
  const score=[final.homeScore,final.awayScore].join('–');
  const result=final.match?.result || (final.homeScore===final.awayScore?'D':(home?final.homeScore>final.awayScore:final.awayScore>final.homeScore)?'W':'L');
  const title=result==='W'?say('치유, 승리','Chizumulu win','Chizumulu yapambana'):
      result==='D'?say('무승부','A draw','Zafanana'):say('치유, 패배','Chizumulu lose','Chizumulu yagonja');
  const pso=final.match?.penalty, penalties=pso?(home?pso:pso.slice().reverse()):null;
  return [{header:say('경기 종료','Full time','Zatha')+'   ·   '+final.label,
     a:title,b:short(final.homeEn,final.homeKo)+'  '+score+'  '+short(final.awayEn,final.awayKo),
     detail:penalties?say('승부차기','Penalties','Mapenati')+' '+penalties.join('–'):
        [isKorean?final.homeKo:final.homeEn,isKorean?final.awayKo:final.awayEn].join('  vs  '),
     kit:'blue',player:picks[0]}];
 }
 if (live) {
  const header=(live.stale?say('마지막 확인','Last known','Zaposachedwa'):'LIVE')+'   ·   '+m.header;
  const slide=liveCard(m,events,photos,squad.roster);
  const latest=slide.player || picks.find(p=>p && (slide.kit!=='white'||p.id!==21));
  const agree=slide.us===(m.side==='홈'?live.home:live.away) && slide.them===(m.side==='홈'?live.away:live.home);
  if (isKorean && agree && !live.stale && (events.length<2 || events.every(e=>e.minute))) return [{...slide,header,player:latest}];
  return [{header,a:m.versus,b:live.home+' – '+live.away,detail:live.stale?header:say('경기 진행 중','Match in progress','Masewera ali mkati'),
    kit:'blue',live:true,player:picks[0]}];
 }
 // 이 시즌에만 쓰는 대진별 원고. 다른 시즌이나 새 대회는 실제 일정/전적을 조합합니다.
 if (isKorean && SEASON_START.startsWith('2026-') && (!m.league || state.vs[m.id])) {
  const items=cards(m,state,picks);
  if (items.length) return items.map(item=>({...item,header:
    (['ch','cl','ze'].includes(m.id)&&!item.settled?'승격 경쟁   ·   ':'')+m.header}));
 }
 const home=m.side==='홈';
 const context=home?say('홈 경기','At home','Kunyumba'):say('원정 경기','On the road','Kunjako');
 const counts=(games,wins)=>say(games+'경기 '+wins+'승',wins+' wins in '+games+' matches','Tapambana '+wins+' pa '+games);
 const pts=n=>say('승점 '+n+'점',n+' points','Mapointi '+n);
 const copy=[
   [say('다음 상대','Next up','Otsatira'),m.short,context+'   ·   '+m.label],
   [context,m.versus,m.league?counts(home?state.hn:state.an,home?state.hw:state.aw):m.label],
   m.league?[say('이기면','A win takes us to','Tikapambana'),pts(state.pts+3),counts(state.n,state.wins)+'   ·   '+pts(state.pts)]:
    [m.label,m.short,context]
 ];
 return copy.map(([a,b,detail],i)=>({header:m.header,a,b,detail,kit:styles[i],edition:fixedKits[styles[i]],player:picks[i]}));
}

function box(c,x,y,w,h,color,r=0){
 c.fillStyle=color;c.fillRect(x,y,w,h)
}
function mark(c,image,x,y,size){
 if(!image)return;
 let k=size/Math.max(image.width,image.height);c.drawImage(image,x-image.width*k/2,y-image.height*k/2,image.width*k,image.height*k)
}
function stops(g,colors){for(let [t,col] of colors)g.addColorStop(t,col);return g}
function linear(c,from,to,colors){return stops(c.createLinearGradient(...from,...to),colors)}
function polygon(c,points,color,sw=0){
 c.beginPath();for(let [x,y] of points)c.lineTo(x,y);
 if(sw){c.strokeStyle=color;c.lineWidth=sw;c.stroke()}else{c.closePath();c.fillStyle=color;c.fill()}
}
function figure(c,label,x,y,size,color,tracking,max,outline=0){
 c.save();c.font='900 '+size+'px "Arial Black",Arial,sans-serif';c.textBaseline='alphabetic';c.textAlign='center';c.letterSpacing=tracking+'px';
 if(outline){c.strokeStyle=color;c.lineWidth=outline;c.strokeText(label,x,y,max)}
 else{c.fillStyle=color;c.fillText(label,x,y,max)}
 c.restore()
}
const headroom={4:2,6:0,7:3,10:7,11:-3,13:-3,15:1,21:4,22:7,25:0,90:3,98:1};
const heightById={4:309,6:240,7:258,10:206,11:245,13:258,15:253,21:208,22:245,25:247,90:267,98:246};
const profiles={6:[.862,.536],7:[.856,.478],11:[.898,.535],13:[.876,.5],15:[.841,.496],22:[.868,.52],25:[.86,.49],98:[.871,.517]};
function subject(c,p,photos,kit){
 if(!p){mark(c,photos.cu,627,105,151);return}
 const pic=photos['f'+p.id],h=heightById[p.id]??245,w=h*pic.width/pic.height;
 const center=kit==='blue'?634:kit==='white'?139:466;
 const left=center-w/2,top=(headroom[p.id]??0)+1;
 c.save();c.translate(left,top);
 if(profiles[p.id]){
  const [edge,arm]=profiles[p.id];
  const at=(x,y)=>[w*x,h*y];
  c.beginPath();c.moveTo(0,0);c.lineTo(...at(1,0));c.lineTo(...at(1,.25));c.lineTo(...at(.748,.25));
  c.lineTo(...at(.748,arm-.144));
  c.bezierCurveTo(...at(edge-.018,arm-.129),...at(edge-.016,arm-.077),...at(edge,arm));
  c.bezierCurveTo(...at(edge+.017,arm+.068),...at(edge+.095,arm+.087),...at(.996,arm+.172));
  c.lineTo(w,h);c.lineTo(0,h);c.closePath();c.clip()
 }
 c.drawImage(pic,0,0,w,h);c.restore()
}
let fabricBase;
function stock(c,level){
 if(!fabricBase){
  let a=document.createElement('canvas');a.width=410;a.height=422;let b=a.getContext('2d'),data=b.createImageData(a.width,a.height);let state=99131;
  for(let i=0;i<data.data.length;i+=4){state=(Math.imul(state,1664525)+1013904223)>>>0;let v=state>>>24;data.data[i]=data.data[i+1]=data.data[i+2]=v;data.data[i+3]=255}
  b.putImageData(data,0,0);fabricBase=a
 }
 c.save();c.scale(.5,.5);c.globalAlpha=level;c.globalCompositeOperation='overlay';c.fillStyle=c.createPattern(fabricBase,'repeat');c.fillRect(0,0,c.canvas.width,416);c.restore()
}
function type(c,text,x,y,size,col,weight=700,maxW=420,align='left',space=-.04){
 c.save();c.textAlign=align;c.textBaseline='alphabetic';c.fillStyle=col;
 const set=()=>{c.font=weight+' '+size+'px "Pretendard Variable","Pretendard","Noto Sans KR","Apple SD Gothic Neo","Malgun Gothic",sans-serif';c.letterSpacing=(size*space)+'px'};
 set();let width=c.measureText(text).width;
 if(width>maxW){size*=maxW/width;set()}
 let metrics=c.measureText(text),dy=(metrics.actualBoundingBoxAscent-metrics.actualBoundingBoxDescent)/2;
 c.fillText(text,x,y+dy);c.restore()
}

function portraitAt(c,p,photos,center,scale=1){
 c.save();c.translate(center,0);c.scale(scale,scale);c.translate(-634,0);subject(c,p,photos,'blue');c.restore()
}
function lightPool(c,x,y,rx,ry,color){
 c.save();c.translate(x,y);c.scale(rx,ry);let k=c.createRadialGradient(0,0,0,0,0,1);
 k.addColorStop(0,color);k.addColorStop(1,color.slice(0,7)+'00');c.fillStyle=k;c.fillRect(-1,-1,2,2);c.restore()
}
// The artwork uses a 208-unit baseline. Short windows add horizontal space
// between the photograph and the copy instead of stretching the player.
function posterFrame(c,reverse=false){
 const width=c.canvas.width/2,extra=width-756;
 const inset=extra*(reverse ? .50 : .065);
 const text=(label,x,y,size,color,weight,max,align,spacing)=>{
  const scale=Math.min(size>=30?1.065:1.20,1+extra/1300);
  type(c,label,x+inset,y,size*scale,color,weight,max+extra*(reverse ? .42 : .52),align,spacing);
 };
 return {width,extra,inset,text,fill:color=>box(c,0,0,width,208,color)};
}
function alternate(c,slide,photos,names){
 const {kit,player:p,match:m,a,b,detail,stats:s}=slide, v=slide.edition||'A',w=kit==='white';
 const {width,extra,inset,text:t,fill}=posterFrame(c,v==='B');
 if(v==='A'){
  fill(linear(c,[70,16],[width-2,224],w?[[0,'#fcfdff'],[.55,'#edf4ff'],[1,'#bed8fc']]:[[0,'#410b2b'],[.55,'#921245'],[1,'#ed3d85']]));
  if(p)figure(c,''+p.id,553+extra*.68,205,267,w?'#366dd02d':'#ffb8d851',-20,321);
  stock(c,w?.061:.085);
  portraitAt(c,p,photos,634+extra*.88);
  if(p)mark(c,photos.cu,42+inset,29,25);
  t(names,p?65:30,29,13.4,w?'#255293':'#ffe0f0',650,390,'left',-.025);
  let sz=Math.min(41,425/Math.max(1,...[a,b].map(k=>k.replace(/\d| /g,'x').length))*1.24);
  t(a,28,77,sz,w?'#08275b':'#ffffff',850,437,'left',-.055);
  t(b,28,123,sz,w?'#08275b':'#ffffff',850,437,'left',-.055);
  t(detail,31,177,14.5,w?'#36567d':'#ffdaed',510,465);
 }else if(v==='B'){
  fill(linear(c,[18,0],[width,208],w?[[0,'#b2cbed'],[.37,'#f4f8ff'],[.75,'#fff'],[1,'#fafbfe']]:[[0,'#e83c83'],[.46,'#7e123f'],[.75,'#4b0c2c'],[1,'#310c25']]));
  c.save();c.translate(128+extra*.25,115);c.rotate(-.24);
  c.globalCompositeOperation=w?'multiply':'luminosity';c.globalAlpha=w?.135:.19;
  mark(c,photos.cu,0,0,369);c.restore();
  lightPool(c,149+extra*.25,98,159,168,w?'#f7fcffab':'#ffafc982');
  box(c,204+extra*.25,0,167,208,linear(c,[204+extra*.25,0],[368+extra*.25,0],w?[[0,'#f4f8ff00'],[.58,'#f7faffd9'],[1,'#f9fbff00']]:[[0,'#860c4300'],[.65,'#851344ba'],[1,'#7e123f00']]));
  stock(c,w?.07:.093);
  portraitAt(c,p,photos,137+extra*.25,1.025);
  const left=269,right=width-30;
  t(names,left,29,13.1,w?'#235396':'#ffd6e4',670,396,'left',-.024);
  if(!slide.live)mark(c,photos.cu,width-43,28,24);
  box(c,left+inset,49,right-left-inset,1,w?'#184c932f':'#ffd6e448');
  t(a,left-2,80,33.7,w?'#132950':'#fff7fb',730,452,'left',-.052);
  t(b,left-3,124,40.4,w?'#044eb7':'#ffb8d3',885,455,'left',-.055);
  t(detail,left,178,14.1,w?'#465e7f':'#ffe4f2',530,slide.live?456:348,'left',-.032);
 }
}
function paint(c,slide,photos){
 const {match:m,player:p,a,b,detail,kind,kit}=slide;
 const {width,extra,inset,text:t,fill}=posterFrame(c);
 const names=slide.header;
 c.save();c.beginPath();c.rect(0,0,width,208);c.clip();
 if(kit==='blue'){
  fill(linear(c,[70,16],[width-2,224],[[0,'#061e53'],[.55,'#073892'],[1,'#1762d1']]));
  if(p)figure(c,''+p.id,553+extra*.68,205,267,'#85b6ff3a',-20,321);
  stock(c,.085);
  portraitAt(c,p,photos,634+extra*.88);
  if(p)mark(c,photos.cu,42+inset,29,25);
  t(names,p?65:30,29,13.4,'#d7e7ff',650,390,'left',-.025);
  let sz=Math.min(41,425/Math.max(1,...[a,b].map(k=>k.replace(/\d| /g,'x').length)) * 1.24);
  t(a,28,77,sz,'#ffffff',850,437,'left',-.055);
  t(b,28,123,sz,'#ffffff',850,437,'left',-.055);
  t(detail,31,177,14.5,'#c7dfff',510,465);
 }else{alternate(c,slide,photos,names)}
 c.restore()
}


let posterResize;
let generation=0,lastKey='',lastRoot=null,timer=0,boundary=0,scheduled=0,paused=reduced.matches;
function mount(root,list,photosForPaint) {
 clearTimeout(timer);
 let active=0;
 const canvases=list.map((item,i)=>{
  const canvas=document.createElement('canvas');
  canvas.height=416;
  canvas.hidden=i!==0;
  canvas.setAttribute('role','img');
  canvas.setAttribute('aria-label',[item.header,item.a,item.b,item.detail,item.player?.name].filter(Boolean).join(' · '));
  return canvas;
 });
 posterResize?.disconnect();
 root.replaceChildren(...canvases);
 root.hidden=false;
 function repaint(){
  const {width,height}=root.getBoundingClientRect();
  if(!height||!width)return;
  const pixels=Math.max(1512,Math.round(width/height*416));
  canvases.forEach((canvas,i)=>{
   if(canvas.width===pixels)return;
   canvas.width=pixels;
   const ctx=canvas.getContext('2d');
   ctx.scale(2,2);
   paint(ctx,list[i],photosForPaint);
  });
 }
 repaint();
 posterResize=new ResizeObserver(repaint);
 posterResize.observe(root);
 if (list.length<2) return;
 const controls=document.createElement('div');
 controls.className='cu-poster-controls';
 function button(label,run) {
  const btn=document.createElement('button');
  btn.type='button';
  btn.setAttribute('aria-label',label);
  btn.title=label;
  btn.onclick=run;
  controls.append(btn);
  return btn;
 }
 const dots=list.map((item,i)=>button(say('포스터','Poster','Chithunzi')+' '+(i+1),()=>show(i)));
 const toggle=button('',()=>{paused=!paused;sync()});
 toggle.className='cu-poster-toggle';
 root.append(controls);
 function sync() {
  dots.forEach((btn,i)=>btn.setAttribute('aria-pressed',String(i===active)));
  toggle.title=paused?say('자동 재생','Play','Yambitsani'):say('일시정지','Pause','Imitsani');
  toggle.setAttribute('aria-label',toggle.title);
  toggle.classList.toggle('cu-play',paused);
  clearTimeout(timer);
  if (!paused) timer=setTimeout(()=>{
   if (!root.isConnected) return;
   if (document.hidden || !root.offsetWidth || root.matches(':hover') || root.querySelector('button:focus-visible')) sync();
   else show((active+1)%list.length);
  },7000);
 }
 function show(i) {
  const from=canvases[active],to=canvases[i];
  if (active===i) return;
  const direction=i===(active+1)%list.length?1:-1;
  active=i;
  sync();
  for (const node of canvases) {
   node.getAnimations?.().forEach(a=>a.cancel());
   node.hidden=node!==from && node!==to;
  }
  if (reduced.matches || !to.animate) {from.hidden=true;return}
  const opts={duration:560,easing:'cubic-bezier(.43,0,.17,1)'};
  const leaving=from.animate({transform:['translateX(0)','translateX('+(-100*direction)+'%)']},opts);
  to.animate({transform:['translateX('+(100*direction)+'%)','translateX(0)']},opts);
  leaving.onfinish=()=>{if (canvases[active]!==from) from.hidden=true};
 }
 controls.onkeydown=e=>{
  if (!['ArrowLeft','ArrowRight'].includes(e.key)) return;
  e.preventDefault();
  show((active+(e.key==='ArrowRight'?1:-1)+list.length)%list.length);
  dots[active].focus();
 };
 sync();
}

async function render() {
 const root=document.getElementById('cuHomePoster');
 if (!root) return;
 if (!desktop.matches || document.body.classList.contains('season-archive')) {
  clearTimeout(timer);clearTimeout(boundary);generation++;lastKey='';root.hidden=true;
  return;
 }
 if (typeof getMyRankedTeam!=='function') return;
 const model=getModel();
 const key=JSON.stringify([say('ko','en','ny'),model]);
 if (lastRoot===root && lastKey===key && root.childElementCount) return;
 lastKey=key;
 lastRoot=root;
 const ticket=++generation;
 clearTimeout(boundary);
 if (!model) {clearTimeout(timer);posterResize?.disconnect();root.replaceChildren();root.hidden=true;return}
 if (model.final) boundary=setTimeout(refresh,Math.max(100,model.final.expiresAt-Date.now()+50));
 const {photos,picks}=await getPhotos(model);
 if (document.fonts) await document.fonts.ready;
 if (ticket!==generation) return;
 mount(root,makeSlides(model,picks,photos),photos);
}
function refresh() {
 if (scheduled) return;
 scheduled=requestAnimationFrame(()=>{
  scheduled=0;
  render().catch(error=>{
   lastKey='';
   console.warn('Home poster unavailable',error);
  });
 });
}
function start() {
 const strip=document.getElementById('nextMatchStrip');
 const observer=new MutationObserver(changes=>{
  // 초 단위 카운트다운은 숫자만 바뀌므로 포스터 통계를 다시 계산하지 않습니다.
  if (changes.some(({target})=>!target.closest?.('.nmh-dday-clock, .ti-next-match-countdown'))) refresh();
 });
 if (strip) observer.observe(strip,{childList:true,subtree:true,attributeFilter:['data-live-state']});
 observer.observe(document.documentElement,{attributeFilter:['lang','data-lang']});
 desktop.addEventListener('change',refresh);
 reduced.addEventListener('change',()=>{paused=reduced.matches;lastKey='';refresh()});
 document.addEventListener('visibilitychange',()=>{if (!document.hidden) refresh()});
 window.addEventListener('pageshow',refresh);
 refresh();
}
window.cuHomePosterRefresh=refresh;
if (document.readyState==='loading') document.addEventListener('DOMContentLoaded',start,{once:true});
else start();
})();




// Choose one precision for both team names using the actual fonts and grid cells.
(() => {
  const strip = document.getElementById('nextMatchStrip');
  const desktop = matchMedia('(min-width:1200px)');
  if (!strip) return;
  function fit() {
    const names = [...strip.querySelectorAll(':scope > .nmh-top > .nmh-team .nm-full')];
    if (!desktop.matches || names.length !== 2 || !strip.clientWidth) return;
    const pair = names.map(name => {
      const box = name.parentElement, full = name.textContent;
      const core = full.replace(/\s+F\.?C\.?$/i,'');
      const range = document.createRange();
      range.selectNodeContents(name);
      const space = box.getBoundingClientRect().width - 1;
      const fits = range.getBoundingClientRect().width <= space;
      if (name.firstChild?.nodeType === 3 && name.childNodes.length === 1) range.setEnd(name.firstChild,core.length);
      const compact = range.getBoundingClientRect().width <= space;
      const short = core.split(' ')[0];
      const own = box.parentElement.classList.contains('nmh-team-mine');
      return {box,full,core,short:own ? short+' UTD' : short,level:fits ? 0 : compact ? 1 : 2};
    });
    const level = Math.max(...pair.map(side => side.level));
    for (const {box,full,core,short} of pair) {
      const label = level === 2 ? short : level === 1 ? core : full;
      if (label === full) delete box.dataset.cuName;
      else if (box.dataset.cuName !== label) box.dataset.cuName = label;
    }
  }
  const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(fit) : null;
  function bind() {
    observer?.disconnect();
    if (!desktop.matches) return;
    for (const name of strip.querySelectorAll('.nmh-team .nm-full')) observer?.observe(name.parentElement);
    fit();
  }
  new MutationObserver(changes => {
    if (changes.some(({target}) => target === strip || target.matches?.('.nmh-top,.nmh-team,.nm-full,.nmh-team > span:has(.nm-full)'))) bind();
  }).observe(strip,{childList:true,subtree:true});
  desktop.addEventListener('change',bind);
  if (!observer) window.addEventListener('resize',fit);
  document.fonts?.addEventListener('loadingdone',fit);
  bind();
})();

// Schedule one refresh per data change, even when the strip and the live feed
// are rendered in the same turn. The app's view router and match feed own state.
(() => {
  'use strict';
  const byId = id => document.getElementById(id);
  const result = byId('cuHomeResult');
  const small = matchMedia('(max-width:1199px)');
  let timer = 0, frame = 0, previous = '';
  function showFinal() {
    clearTimeout(timer);
    const game = window.cuHomeLastResult?.();
    result.hidden = !game;
    if (!game) return;
    timer = setTimeout(request, Math.max(100, game.expiresAt - Date.now() + 60));
    const home = isMyTeamName(game.homeEn, game.homeKo);
    const opponent = home ? game.awayEn : game.homeEn;
    const palette = TEAM_COLORS[opponent]?.main || '#f5f8fd';
    const mine = nmsTeamKit(home ? 'H' : 'A', palette);
    function side(key, own) {
      const en = game[key+'En'], ko = game[key+'Ko'];
      const name = (isKorean && ko) || en;
      const img = own ? './dd.svg' : getTeamLogo(en) || game.match?.oppLogo || '';
      const colors = nmsKitContrast(own ? mine : palette);
      return '<span class="cu-result-side" style="--tc:'+colors.background+';color:'+colors.foreground+'">'+
        (img ? '<img alt="" src="'+escapeHtml(img)+'">' : '')+
        '<b>'+escapeHtml(small.matches ? name.split(' ')[0] : name)+'</b></span>';
    }
    const markup = side('home', home) + '<span class="cu-score-final"><small>'+escapeHtml(game.label)+'</small><strong>'+
      game.homeScore+' : '+game.awayScore+'</strong><small>'+clubText('경기 종료','Full time','Zatha')+'</small></span>'+
      side('away', !home);
    if (previous !== markup) {
      result.innerHTML = markup;
      previous = markup;
    }
    result.href = game.url || '#/rounds';
  }
  function refresh() {
    frame = 0;
    if ((document.body.dataset.view || 'rank') !== 'rank' || document.body.classList.contains('season-archive')) return;
    try { showFinal(); } catch (error) { result.hidden = true; console.warn('Home result', error); }
    try { window.renderCuHomeWidgets?.(); } catch (error) { console.warn('Home cards', error); }
    window.cuHomePosterRefresh?.();
  }
  function request() {
    if (!frame) frame = requestAnimationFrame(refresh);
  }
  function positionFeed() {
    const schedule = byId('cuHomeSchedule');
    if (small.matches) byId('leagueLiveTicker').after(schedule);
    else byId('cuHomeActions').before(schedule);
    request();
  }
  window.scheduleCuHomeRefresh = request;
  small.addEventListener('change', positionFeed);
  new MutationObserver(request).observe(document.body, {attributes:true, attributeFilter:['data-view','class']});
  new MutationObserver(request).observe(document.documentElement, {attributes:true, attributeFilter:['data-lang','lang']});
  document.addEventListener('visibilitychange', () => { if (!document.hidden) request(); });
  window.addEventListener('pageshow', request);
  positionFeed();
})();
