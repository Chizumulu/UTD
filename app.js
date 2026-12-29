  // ===== 캐시 버스팅 버전 (Asset Versions) =====
  // index.html 맨 위에서 정의하는 window.ASSET_VERSIONS가 style.css/data.js/app.js
  // 버전의 유일한 출처입니다. data.js와 app.js가 서로 다른 시점에 따로 버전이 올라가도
  // (실제로 그렇게 운영 중이므로) predict-worker.js에게 "지금 로드된 data.js가 정확히
  // 몇 버전인지"를 정확하게 물려줄 수 있도록, app.js 자신의 버전이 아니라 이 객체에서
  // data 버전을 직접 읽어옵니다.
  const ASSET_VERSIONS = window.ASSET_VERSIONS || {};

  const optionalAssetLoads = new Map();
  let chitekoHub, chitekoModule, chitekoNavigation = 0, chitekoLoadAttempt = 0, chitekoReportActive = false;
  let syncChitekoArticlePath = () => {}, failedChitekoPath = null;
  const emptyChitekoFeed = {revision:'unavailable',articles:[],archive:[]};

  function loadOptionalAsset(url, ready, stylesheet = false, timeoutMs = 0) {
    if (optionalAssetLoads.has(url)) return optionalAssetLoads.get(url);
    const asset = document.createElement(stylesheet ? 'link' : 'script');
    if (stylesheet) {
      asset.rel = 'stylesheet';
      asset.href = url;
    } else {
      asset.src = url;
    }
    const pending = new Promise((resolve, reject) => {
      let timer;
      const fail = () => {
        clearTimeout(timer);
        asset.onload = asset.onerror = null;
        asset.remove();
        optionalAssetLoads.delete(url);
        reject(new Error('Could not load ' + url));
      };
      asset.onerror = fail;
      asset.onload = () => {
        clearTimeout(timer);
        if (!ready || ready()) resolve(); else fail();
      };
      if (timeoutMs) timer = setTimeout(fail, timeoutMs);
    });
    optionalAssetLoads.set(url, pending);
    document.head.appendChild(asset);
    return pending;
  }

  function loadFeatureScript(file, versionKey, ready) {
    const version = ASSET_VERSIONS[versionKey];
    return loadOptionalAsset(version ? file + '?v=' + encodeURIComponent(version) : file, ready);
  }

  function loadFeaturePanel(panel, load, render, retry = render) {
    if (panel.getAttribute('aria-busy') === 'true') return;
    panel.setAttribute('aria-busy', 'true');
    const status = document.createElement('p');
    status.className = 'report-empty lbl';
    status.dataset.ko = '불러오는 중…';
    status.dataset.en = 'Loading…';
    status.textContent = isKorean ? status.dataset.ko : status.dataset.en;
    panel.replaceChildren(status);
    load().then(() => {
      panel.removeAttribute('aria-busy');
      panel.replaceChildren();
      render();
    }).catch(error => {
      console.error(error);
      panel.removeAttribute('aria-busy');
      status.dataset.ko = '불러오지 못했어요.';
      status.dataset.en = 'Could not load this section.';
      status.textContent = isKorean ? status.dataset.ko : status.dataset.en;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'rmd-act-btn lbl';
      button.dataset.ko = '다시 시도';
      button.dataset.en = 'Retry';
      button.textContent = isKorean ? button.dataset.ko : button.dataset.en;
      button.onclick = retry;
      panel.replaceChildren(status, button);
    });
  }

  function loadVenueRoutes() {
    return loadFeatureScript('venue-routes.js', 'venueRoutes', () => typeof venueRoutes !== 'undefined');
  }

  function loadPathFinder() {
    return loadFeatureScript('pathfinder-engine.js', 'pathfinderEngine', () => typeof PathFinderEngine !== 'undefined');
  }

  // ===== 인라인 SVG 아이콘 (이모지 대체) =====
  // 24px viewBox, 선 스타일, currentColor — 사이드바 아이콘과 같은 규격입니다. 크기/색은 CSS(.ic)와 부모 글자 크기·색을 따라갑니다.
  const SVG_ICONS = {
    goal: '<path d="M2.5 18V6.5a1 1 0 0 1 1-1h17a1 1 0 0 1 1 1V18M6 9h12v3M6 9v6h4M10 9v6M6 12h8"/><circle cx="16.5" cy="16.5" r="3.3"/>',
    pin: '<path d="M19 10c0 5-7 11-7 11s-7-6-7-11a7 7 0 1 1 14 0Z"/><circle cx="12" cy="10" r="2.4"/>',
    paper: '<path d="M3 4h14v14a2 2 0 0 0 4 0V8h-4M3 4v14a2 2 0 0 0 2 2h14M7 8h6M7 12h6M7 16h3"/>',
    ball: '<circle cx="12" cy="12" r="9"/><path d="M12 7.8l3.8 2.8-1.45 4.5h-4.7L8.2 10.6z"/><path d="M12 3.2v4.6M15.8 10.6l4.4-1.4M14.35 15.1l2.7 3.7M9.65 15.1l-2.7 3.7M8.2 10.6L3.8 9.2"/>',
    flame: '<path d="M12 3c.6 3.4 5 5.6 5 10.2A5 5 0 0 1 7 13.2c0-1.9.9-3.1 2-4 .2 1.3.9 2.1 1.9 2.4C10.6 8.6 10.9 5.6 12 3z"/>',
    shield: '<path d="M12 3l7 3v5.5c0 4.4-2.9 7.7-7 9.5-4.1-1.8-7-5.1-7-9.5V6z"/>',
    glove: '<path d="M8 12.5V6.5a1.5 1.5 0 0 1 3 0V11"/><path d="M11 11V5a1.5 1.5 0 0 1 3 0v6"/><path d="M14 11V6.5a1.5 1.5 0 0 1 3 0V14c0 3.6-2.4 6-5.4 6-2.2 0-3.8-1.1-4.8-3L5 13.5a1.5 1.5 0 0 1 2.6-1.5L8 12.5"/>',
    'trend-up': '<path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/>',
    'trend-down': '<path d="M3 7l6 6 4-4 8 8"/><path d="M15 17h6v-6"/>',
    stadium: '<ellipse cx="12" cy="9" rx="9" ry="3.5"/><path d="M3 9v6c0 1.9 4 3.5 9 3.5s9-1.6 9-3.5V9"/><path d="M7 10.8v6.4M12 12.5v6M17 10.8v6.4"/>',
    plane: '<path d="M21 3L10 14"/><path d="M21 3l-7 18-4-7-7-4z"/>',
    burst: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M5.6 5.6l2.8 2.8M15.6 15.6l2.8 2.8M18.4 5.6l-2.8 2.8M8.4 15.6l-2.8 2.8"/>',
    user: '<circle cx="12" cy="8" r="3.6"/><path d="M4.8 20c1.2-3.8 3.9-5.8 7.2-5.8s6 2 7.2 5.8"/>',
    calendar: '<rect x="3" y="4.5" width="18" height="16.5" rx="3"/><path d="M3 9.5h18M8 2.5v4M16 2.5v4"/>',
    cloud: '<path d="M6 18a4 4 0 0 1-.6-8 6.5 6.5 0 0 1 12.4 1.2A3.4 3.4 0 1 1 18 18H6Z"/>',
    target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4.8"/><circle cx="12" cy="12" r="1" fill="currentColor"/>',
    injury: '<path d="M9.5 4h5v5.5H20v5h-5.5V20h-5v-5.5H4v-5h5.5z"/>',
    chat: '<path d="M4 5.5h16v11H10l-4.5 3.5v-3.5H4z"/>',
    swap: '<path d="M4 8h13"/><path d="M14 5l3 3-3 3"/><path d="M20 16H7"/><path d="M10 13l-3 3 3 3"/>',
    flag: '<path d="M5 21V4"/><path d="M5 4h11l-2 4 2 4H5"/>',
    alert: '<path d="M12 4l9.5 16.5h-19z"/><path d="M12 10v4.5M12 17.3v.2"/>',
    freekick: '<circle cx="15.5" cy="12" r="5.5"/><path d="M2.5 9h5M1.5 12h4.5M2.5 15h5"/>',
    zap: '<path d="M13 3L5 13.5h6L10 21l8-10.5h-6z"/>',
    tv: '<rect x="3" y="5" width="18" height="12" rx="2"/><path d="M8 21h8M12 17v4"/>',
    play: '<path d="M7 5l12 7-12 7z"/>',
    pause: '<path d="M8.5 5v14M15.5 5v14"/>',
    finish: '<path d="M5 21V4"/><path d="M5 4h14v9H5"/><path d="M10 4v9M15 4v9M5 8.5h14"/>',
    trophy: '<path d="M7 4h10v4.5a5 5 0 0 1-10 0V4Z"/><path d="M7 6H4.5v1.2A3 3 0 0 0 7.5 10.2M17 6h2.5v1.2a3 3 0 0 1-3 3M12 13.5V17M8.5 20h7M10 17h4"/>'
  };
  function svgIcon(name) {
    const body = SVG_ICONS[name];
    return body ? `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${body}</svg>` : '';
  }

  // ===== 전역 상태 (Global State) =====
  // URL에 ?lang=en 이 붙어 있으면 처음부터 영문으로 시작합니다.
  // 예: https://your-domain.com/?lang=en
  function getInitialLangIsKorean() {
    try {
      const params = new URLSearchParams(window.location.search);
      const lang = (params.get('lang') || '').toLowerCase();
      if (lang === 'en' || lang === 'english' || lang === 'ny' || lang === 'chichewa') return false; // ny: 영문 모드로 그린 뒤 lang-ny.js가 치체와어로 치환
      if (lang === 'ko' || lang === 'kr' || lang === 'korean') return true;
    } catch (e) {}
    return true;
  }
  let isKorean = getInitialLangIsKorean();
  function syncLangAttr() { document.documentElement.setAttribute('data-lang', isKorean ? 'ko' : 'en'); }
  syncLangAttr();
  let currentView = 'rank';
  let currentTeamInfoTab = 'overview';
  let statsData = {};
  let currentModalType = null;

  // ===== 리그 기록 - 카테고리 정의 (Stat Category Config) =====
  // id는 statsData / MODAL_CONFIG의 키와 동일해야 합니다.
  const STAT_CATEGORIES = [
    { id: 'goalsFor', labelKo: '경기당 득점', labelEn: 'Goals/Game', unitKo: '높은 순', unitEn: 'Highest first' },
    { id: 'goalsAgainst', labelKo: '경기당 실점', labelEn: 'Conceded/Game', unitKo: '낮은 순', unitEn: 'Lowest first' },
    { id: 'cs', labelKo: '무실점', labelEn: 'Clean Sheets', unitKo: '많은 순', unitEn: 'Highest first' },
    { id: 'fts', labelKo: '무득점', labelEn: 'Failed to Score', unitKo: '많은 순', unitEn: 'Highest first' },
    { id: 'ppg', labelKo: '경기당 승점', labelEn: 'Points/Game', unitKo: '높은 순', unitEn: 'Highest first', tier: 'advanced',
      infoKo: 'PPG(경기당 승점)는 승점을 경기수로 나눈 값이에요. 일반적으로 시즌 평균 PPG가 2.00을 넘으면 우승 경쟁권 페이스로 봐요. 경기수가 다른 팀끼리도 공정하게 비교할 수 있는 지표예요.',
      infoEn: 'PPG (Points Per Game) is points divided by games played. A season average above 2.00 is generally considered title-race pace. It lets you fairly compare teams that have played a different number of matches.' },
    { id: 'pythag', labelKo: '피타고리안 승점', labelEn: 'Pythagorean Pts', unitKo: '높은 순', unitEn: 'Highest first', tier: 'advanced',
      infoKo: '득점과 실점만으로 "이론상 받았어야 할 승점"을 추정하는 지표예요. 실제 승점이 기대치보다 높으면(+) 접전에서 운이 따랐거나 승부처에서 강했다는 뜻이고, 낮으면(-) 경기 내용에 비해 승점을 덜 챙겼다는 뜻이에요. 시즌이 진행될수록 실제 승점은 기대 승점 쪽으로 수렴하는 경향이 있어요.',
      infoEn: 'Estimates the points a team "should" have earned based purely on goals scored and conceded. A positive (+) difference means the team has outperformed its underlying numbers (close-game luck or clutch play); negative (-) means it\'s picking up fewer points than its output suggests. Over a season, actual points tend to drift back toward this expected value.' },
    { id: 'attackIdx', labelKo: '공격 지수', labelEn: 'Attack Index', unitKo: '높은 순', unitEn: 'Highest first', tier: 'advanced',
      infoKo: '슈팅 데이터 없이 골 기록만으로 만든 xG류 지표예요. 리그 전체 팀의 경기당 득점 평균을 100%로 놓고, 이 팀의 경기당 득점이 그 대비 몇 %인지를 보여줘요. 100%보다 높으면 평균보다 골을 잘 넣는 팀이라는 뜻이에요.',
      infoEn: 'An xG-style metric built purely from goal records (no shot data). League-wide average goals per game is set to 100%, and this shows this team\'s goals per game as a percentage of that average. Above 100% means the team scores more than the league average.' },
    { id: 'defenseIdx', labelKo: '수비 지수', labelEn: 'Defense Index', unitKo: '높은 순', unitEn: 'Highest first', tier: 'advanced',
      infoKo: '리그 평균 경기당 실점을 100%로 놓고, 이 팀이 그 대비 얼마나 덜 실점하는지를 보여주는 지표예요. 숫자가 높을수록 수비가 평균보다 견고하다는 뜻이고, 실점이 0인 팀은 \'무실점\'으로 표시돼요.',
      infoEn: 'League-wide average goals conceded per game is set to 100%, and this shows how much less this team concedes relative to that average. A higher number means a stronger-than-average defense; a team with zero goals conceded shows as \'Perfect\'.' },
    { id: 'scorerDep', labelKo: '득점 의존도', labelEn: 'Scorer Dependence', unitKo: '높은 순', unitEn: 'Highest first', tier: 'advanced',
      infoKo: '팀 전체 득점 중 팀 내 최다 득점자 한 명이 넣은 비율이에요. 높을수록 골이 한 선수에게 몰려 있다는 뜻이고(그 선수가 빠지면 타격이 큼), 낮을수록 여러 선수가 고르게 넣는 팀이에요. 상대 자책골은 팀 득점에는 포함되지만 선수 기록에는 없어서 비율이 조금 낮게 나올 수 있어요.',
      infoEn: 'The share of a team\'s total goals scored by its single top scorer. A high number means goals are concentrated in one player (a big hit if he is missing); a low number means the scoring is spread across the squad. Opponents\' own goals count toward the team total but not any player, so the share can read slightly low.' },
    { id: 'streakWin', labelKo: '연승', labelEn: 'Winning Streak', unitKo: '많은 순', unitEn: 'Highest first' },
    { id: 'streakLoss', labelKo: '연패', labelEn: 'Losing Streak', unitKo: '많은 순', unitEn: 'Highest first' },
    { id: 'streakDraw', labelKo: '연속 무승부', labelEn: 'Drawing Streak', unitKo: '많은 순', unitEn: 'Highest first' },
    { id: 'streakUnbeaten', labelKo: '무패 행진', labelEn: 'Unbeaten Streak', unitKo: '많은 순', unitEn: 'Highest first', tier: 'bonus',
      infoKo: '가장 최근 패배 이후 이어지고 있는 무패(승 또는 무) 경기 수예요. 연승과 연무를 합쳐서 팀의 안정적인 컨디션을 한눈에 보여줘요.',
      infoEn: 'Consecutive matches without a loss (win or draw) since the most recent defeat. Combines winning and drawing streaks to show a team\'s overall run of form.' },
    { id: 'streakScoring', labelKo: '연속 득점', labelEn: 'Scoring Streak', unitKo: '많은 순', unitEn: 'Highest first' },
    { id: 'streakConceding', labelKo: '연속 실점', labelEn: 'Conceding Streak', unitKo: '많은 순', unitEn: 'Highest first' },
    { id: 'volatility', labelKo: '기복 지수', labelEn: 'Volatility', unitKo: '기복 큰 순', unitEn: 'Most volatile first', tier: 'advanced',
      infoKo: '경기별 승점(승 3·무 1·패 0)의 표준편차예요. 숫자가 클수록 이겼다 졌다를 반복하는 \'롤러코스터\' 팀, 작을수록 결과가 꾸준한 팀이에요. 리그 안에서 상위 3분의 1은 롤러코스터, 하위 3분의 1은 꾸준으로 표시해요. 작년 값은 한 경기씩 결과가 확인되는 주차만 써서 계산하니 참고용으로 봐주세요. 올해는 최소 5경기를 치른 팀만 포함돼요.',
      infoEn: 'The standard deviation of points per game (win 3, draw 1, loss 0). A higher number means a roller-coaster team that swings between results; a lower number means steadier results. The top third of the league is tagged Roller-coaster and the bottom third Steady. Last season\'s value only uses weeks where a single match result can be identified, so treat it as a rough guide. Teams need at least 5 games this season.' },
    { id: 'ppgUp', labelKo: '작년보다 좋아진 팀', labelEn: 'Most Improved', unitKo: '경기당 승점 증가 순', unitEn: 'Biggest PPG gain', tier: 'bonus',
      infoKo: '작년(25/26) 최종 경기당 승점과 올해 현재 경기당 승점을 비교해, 올랐으면 가장 많이 오른 팀부터 보여줘요. 작년 기록이 있는 팀만 대상이고, 올해는 시즌이 진행 중이라 경기가 쌓이면 값이 바뀔 수 있어요.',
      infoEn: 'Compares last season\'s (25/26) final points per game with this season\'s current PPG and lists teams that improved, biggest gain first. Only teams with a 25/26 record are included, and values will move as this season progresses.' },
    { id: 'ppgDown', labelKo: '작년보다 떨어진 팀', labelEn: 'Biggest Decline', unitKo: '경기당 승점 감소 순', unitEn: 'Biggest PPG drop', tier: 'bonus',
      infoKo: '작년(25/26) 최종 경기당 승점과 올해 현재 경기당 승점을 비교해, 내려갔으면 가장 많이 내려간 팀부터 보여줘요. 작년 기록이 있는 팀만 대상이고, 올해는 시즌이 진행 중이라 경기가 쌓이면 값이 바뀔 수 있어요.',
      infoEn: 'Compares last season\'s (25/26) final points per game with this season\'s current PPG and lists teams that declined, biggest drop first. Only teams with a 25/26 record are included, and values will move as this season progresses.' }
  ];

  // ===== 리그 기록 - 지표별 한 줄 설명 =====
  // 선택한 지표 아래에 항상 보여줍니다. (긴 설명은 기존 ⓘ 툴팁에 그대로 남아 있습니다.)
  const STAT_DESC = {
    goalsFor:        { ko: '경기당 평균 득점이에요. 많을수록 공격력이 좋아요.', en: 'Average goals scored per game. Higher means a stronger attack.' },
    goalsAgainst:    { ko: '경기당 평균 실점이에요. 적을수록 수비가 단단해요.', en: 'Average goals conceded per game. Lower means a tighter defense.' },
    cs:              { ko: '한 골도 내주지 않고 끝낸 경기 수예요.', en: 'Matches finished without conceding a goal.' },
    fts:             { ko: '한 골도 넣지 못하고 끝낸 경기 수예요. 많을수록 공격이 막힌 날이 많았다는 뜻이에요.', en: 'Matches where the team failed to score. More means more blank days in attack.' },
    ppg:             { ko: '승점을 치른 경기 수로 나눈 값이에요. 경기 수가 다른 팀끼리도 공평하게 비교할 수 있어요.', en: 'Points divided by games played, so teams with different game counts compare fairly.' },
    pythag:          { ko: '득점과 실점으로 계산한 이론상 승점이에요. 팀별 순위에서 실제 승점과 얼마나 차이가 나는지도 볼 수 있어요.', en: 'Expected points based on goals scored and conceded. The team rankings also show the difference from actual points.' },
    attackIdx:       { ko: '리그 평균 득점력을 100%로 놓았을 때 이 팀의 득점력이에요. 100%보다 높으면 평균 이상이에요.', en: 'This team\'s scoring rate with the league average set to 100%. Above 100% means better than average.' },
    defenseIdx:      { ko: '리그 평균 실점을 100%로 놓았을 때 이 팀의 수비력이에요. 높을수록 평균보다 덜 내줘요.', en: 'This team\'s defense with the league average set to 100%. Higher means it concedes less than average.' },
    scorerDep:       { ko: '팀 득점 중 최다 득점자 한 명이 넣은 비율이에요. 높을수록 골이 한 선수에게 몰려 있어요.', en: 'Share of the team\'s goals scored by its top scorer. Higher means goals are concentrated in one player.' },
    streakWin:       { ko: '지금 이어지고 있는 연승 경기 수예요.', en: 'Current run of consecutive wins.' },
    streakLoss:      { ko: '지금 이어지고 있는 연패 경기 수예요.', en: 'Current run of consecutive losses.' },
    streakDraw:      { ko: '지금 이어지고 있는 연속 무승부 경기 수예요.', en: 'Current run of consecutive draws.' },
    streakUnbeaten:  { ko: '마지막 패배 이후 이어지고 있는 무패(승 또는 무) 경기 수예요.', en: 'Matches without a loss (win or draw) since the last defeat.' },
    streakScoring:   { ko: '지금 이어지고 있는, 매 경기 골을 넣은 경기 수예요.', en: 'Current run of consecutive matches in which the team scored.' },
    streakConceding: { ko: '지금 이어지고 있는, 매 경기 실점한 경기 수예요.', en: 'Current run of consecutive matches in which the team conceded.' },
    volatility:      { ko: '경기별 승점이 얼마나 들쭉날쭉한지 보여줘요. 클수록 이겼다 졌다를 반복하는 팀이에요.', en: 'How uneven a team\'s match-by-match points are. Higher means it swings between wins and losses.' },
    ppgUp:           { ko: '작년 최종 경기당 승점보다 올해 가장 많이 오른 팀이에요.', en: 'Teams whose points per game rose the most versus last season\'s final.' },
    ppgDown:         { ko: '작년 최종 경기당 승점보다 올해 가장 많이 떨어진 팀이에요.', en: 'Teams whose points per game fell the most versus last season\'s final.' }
  };
  let currentStatCategory = 'goalsFor';
  // 카테고리를 한 줄로 늘어놓지 않고 공격·수비·폼·심화 4그룹으로 묶어 보여줍니다.
  // 작년(25/26)과 비교하는 지표(ppgUp/ppgDown)는 '작년 비교' 탭의 카드로 옮겼습니다(renderPrevCompareBoards).
  // (예전의 심화/추천 태그는 그룹 이름으로 대체되어 더 이상 표시하지 않습니다.)
  const STAT_GROUPS = [
    { id: 'attack',  labelKo: '공격', labelEn: 'Attack',   cats: ['goalsFor', 'fts', 'attackIdx', 'scorerDep', 'streakScoring'] },
    { id: 'defense', labelKo: '수비', labelEn: 'Defense',  cats: ['goalsAgainst', 'cs', 'defenseIdx', 'streakConceding'] },
    { id: 'form',    labelKo: '폼',   labelEn: 'Form',     cats: ['streakWin', 'streakUnbeaten', 'streakDraw', 'streakLoss'] },
    { id: 'advanced', labelKo: '심화', labelEn: 'Advanced', cats: ['ppg', 'pythag', 'volatility'] }
  ];
  const statGroupLastCat = {};   // 그룹별로 마지막에 보던 카테고리 기억
  function statGroupOf(catId) {
    return STAT_GROUPS.find(g => g.cats.indexOf(catId) !== -1) || STAT_GROUPS[0];
  }
  let statBoardExpanded = false;
  let currentPlayerModalKey = null;
  let currentSquadPlayerModalNumber = null;
  // 선수 모달의 시즌 그래프에서 경기 상세로 넘어갔을 때, 경기 상세를 닫으면 그 선수 모달로 돌아오기 위한 메모
  let returnToPlayerAfterMatch = null;
  let lineupShowSubs = false;                       // 경기장 보기: 교체 카드 뒤집기 상태
  let lineupViewMode = 'pitch';                     // 경기 상세 라인업: 'pitch'(기본) | 'list'
  let currentMatchDetailLineup = null;
  let currentMatchDetailAway = false; // 지금 열린 경기 상세가 우리 원정 경기인지(원정이면 카드를 흰색으로)
  let squadViewMode = 'card';                       // 'card'(기본) | 'table'
  let squadTableSort = { key: 'pos', dir: 1 };      // 표 정렬 상태
  let currentTeamInfoKey = 'Chizumulu United FC';
  let selectedImpactPlayerNumber = null; // 핵심 선수 영향도 카드에서 선택된 선수 (null이면 첫 후보로 자동 선택)
  const otherTeamAccentCache = {};

  // ===== 다크 모드 (Dark Mode) =====
  const THEME_KEY = 'nrfa-theme';

  function isDarkTheme() {
    return document.documentElement.getAttribute('data-theme') === 'dark';
  }

  // SVG 차트에서 쓰는 하드코딩 색상은 CSS 변수를 못 쓰므로, 테마별 팔레트를 따로 둡니다.
  function chartTheme() {
    return isDarkTheme() ? {
      quadStrong: '#332c1a', quadAttack: '#15302f', quadDefense: '#1c2440', quadWeak: '#3a1f1f',
      quadStrongLabel: '#e0b84a', quadAttackLabel: '#4fd6d0', quadDefenseLabel: '#7fb3ea', quadWeakLabel: '#e57368',
      plotBorder: '#3a4058', guideLine: '#454c68', tickLine: '#565d7c',
      backdropCard: '#232838', backdropStripe: '#272d42', gridLine: '#333a54', gridBorder: '#3a4058',
      xgOver: '#4fd6d0', xgUnder: '#e57368', xgNeutral: '#7d859f', xgDiagLine: '#565d7c', xgMineRing: '#e0b84a'
    } : {
      quadStrong: '#fff9ec', quadAttack: '#eaf6f6', quadDefense: '#eef2fb', quadWeak: '#fdecea',
      quadStrongLabel: '#c99a2e', quadAttackLabel: '#079696', quadDefenseLabel: '#033990', quadWeakLabel: '#c0392b',
      plotBorder: '#e3e7f0', guideLine: '#c7cede', tickLine: '#b7bdca',
      backdropCard: '#f8f9fd', backdropStripe: '#eef1f8', gridLine: '#e1e5f0', gridBorder: '#dde1ee',
      xgOver: '#079696', xgUnder: '#c0392b', xgNeutral: '#9096a8', xgDiagLine: '#c7cede', xgMineRing: '#c99a2e'
    };
  }

  const THEME_META_COLORS = { light: '#FFFFFF', dark: '#12141d' };
  const THEME_MQ = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;

  function getSavedTheme() {
    try { return localStorage.getItem(THEME_KEY); } catch (e) { return null; }
  }

  function applyTheme(theme) {
    if (theme === 'dark') {
      document.documentElement.setAttribute('data-theme', 'dark');
    } else {
      document.documentElement.removeAttribute('data-theme');
    }
    // 모바일 주소창/PWA 상단바 색도 테마를 따라가도록 (index.html에는 라이트/다크 meta가 둘 다 있어 전부 갱신)
    const metaColor = THEME_META_COLORS[theme === 'dark' ? 'dark' : 'light'];
    document.querySelectorAll('meta[name="theme-color"]').forEach(m => m.setAttribute('content', metaColor));
    const themeBtn = document.getElementById('themeBtn');
    if (themeBtn) {
      themeBtn.title = theme === 'dark'
        ? (isKorean ? '라이트 모드로 전환' : 'Switch to light mode')
        : (isKorean ? '다크 모드로 전환' : 'Switch to dark mode');
      // 보이는 라벨("다크 모드"/"Dark Mode")과 같은 이름 + 눌림 상태로 스크린리더에 전달
      themeBtn.setAttribute('aria-label', isKorean ? '다크 모드' : 'Dark mode');
      themeBtn.setAttribute('aria-pressed', theme === 'dark' ? 'true' : 'false');
    }
  }

  // 하드코딩된 SVG 차트 색상은 테마 변경 시 다시 그려야 반영됩니다.
  function refreshThemeDependentViews() {
    if (currentView === 'stats') {
      buildStatsTables();
      if (currentModalType) openModal(currentModalType);
    } else if (currentView === 'predict') {
      renderRankHistoryChart();
      renderAiTrackRecord();
    } else if (currentView === 'venues' && venueViewMode === 'travel') {
      renderTravelImpactCard();
    }
  }

  function toggleTheme() {
    const next = isDarkTheme() ? 'light' : 'dark';
    applyTheme(next);
    try {
      // 고른 테마가 OS 설정과 같으면 저장값을 지워 "시스템 설정 따르기"로 되돌립니다.
      // (OS와 다른 테마를 고른 경우에만 그 선택을 기억합니다.)
      const systemTheme = THEME_MQ && THEME_MQ.matches ? 'dark' : 'light';
      if (THEME_MQ && next === systemTheme) localStorage.removeItem(THEME_KEY);
      else localStorage.setItem(THEME_KEY, next);
    } catch (e) {}
    refreshThemeDependentViews();
  }

  // 저장된 선택이 없을 때는 OS 다크모드 전환을 실시간으로 따라갑니다.
  if (THEME_MQ) {
    const onSystemThemeChange = (e) => {
      if (getSavedTheme()) return;
      applyTheme(e.matches ? 'dark' : 'light');
      try { refreshThemeDependentViews(); } catch (err) {}
    };
    if (THEME_MQ.addEventListener) THEME_MQ.addEventListener('change', onSystemThemeChange);
    else if (THEME_MQ.addListener) THEME_MQ.addListener(onSystemThemeChange);
  }

  // ===== PWA: "앱으로 저장"(홈 화면에 추가) 버튼 =====
  // 안드로이드/크롬 계열은 beforeinstallprompt 이벤트로 네이티브 설치 팝업을 띄우고,
  // iOS 사파리는 이 API 자체가 없어서 "공유 → 홈 화면에 추가" 안내로 대체합니다.
  let deferredInstallPrompt = null;

  function isStandaloneMode() {
    return (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone === true;
  }

  function isIOSDevice() {
    return /iPad|iPhone|iPod/.test(navigator.userAgent) && !window.MSStream;
  }

  function updateInstallBtnVisibility() {
    const btn = document.getElementById('installAppBtn');
    if (!btn) return;
    if (isStandaloneMode()) {
      btn.style.display = 'none';
      return;
    }
    btn.style.display = (deferredInstallPrompt || isIOSDevice()) ? 'inline-flex' : 'none';
  }

  window.addEventListener('beforeinstallprompt', function(e) {
    e.preventDefault();
    deferredInstallPrompt = e;
    updateInstallBtnVisibility();
    maybeShowInstallBanner();
  });

  window.addEventListener('appinstalled', function() {
    deferredInstallPrompt = null;
    updateInstallBtnVisibility();
    hideInstallBanner();
    showShareToast(isKorean ? '앱이 설치됐어요' : 'App installed');
    trackUtdAction('utd_pwa_install', 'browser');
  });

  async function installApp() {
    hideInstallBanner();
    if (deferredInstallPrompt) {
      nativeInstallPending = true;
      try {
        deferredInstallPrompt.prompt();
        await deferredInstallPrompt.userChoice;
      } catch (e) {} finally {
        nativeInstallPending = false;
        deferredInstallPrompt = null;
        updateInstallBtnVisibility();
        scheduleAutomaticNotices();
      }
      return;
    }
    if (isIOSDevice()) {
      openIosGuideModal();
      return;
    }
    showShareToast(isKorean ? '이 브라우저에서는 설치를 지원하지 않아요' : 'Install is not supported in this browser');
  }

  function openIosGuideModal() {
    const modal = document.getElementById('iosGuideModal');
    if (modal) showModalAnimated(modal);
  }

  function closeIosGuideModal() {
    const modal = document.getElementById('iosGuideModal');
    if (modal) closeModalAnimated(modal);
  }

  // ===== 모바일 하단 탭바 + 더보기 시트 =====
  // 자주 쓰는 4개 화면(메인/순위/일정/기록)은 하단 탭으로, 나머지는 "더보기" 바텀시트로 보냅니다.
  // 화면 전환은 기존 showView()를 그대로 쓰고, 현재 탭 표시는 상단 메뉴 버튼의 .active를
  // 따라가므로(아래 IIFE의 MutationObserver) 다른 경로로 화면이 바뀌어도 항상 맞습니다.
  function mobileTabGo(view) {
    const tab = document.querySelector('#mTabbar .m-tab[data-view="' + view + '"]');
    if (tab && tab.classList.contains('is-active')) {
      // 이미 보고 있는 탭을 다시 누르면 맨 위로 (iOS/토스 관례)
      window.scrollTo({ top: 0, behavior: (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) ? 'auto' : 'smooth' });
      return;
    }
    showView(view);
    window.scrollTo(0, 0);
  }
  let moreSearchTrigger = null;
  const MORE_SEARCH_RECENT_KEY = 'nrfa-search-recent';
  let moreSearchRecent = [];
  try {
    const saved = JSON.parse(localStorage.getItem(MORE_SEARCH_RECENT_KEY) || '[]');
    if (Array.isArray(saved)) {
      const keys = saved.filter(key => typeof key === 'string').map(key => {
        if (!key.startsWith('scorer:')) return key;
        const alias = key.slice('scorer:'.length);
        return Object.hasOwn(nameAliases, alias) ? 'scorer:' + nameAliases[alias] : key;
      });
      moreSearchRecent = [...new Set(keys)].slice(0, 4);
    }
  } catch (e) {}

  function saveMoreSearchRecent() {
    try { localStorage.setItem(MORE_SEARCH_RECENT_KEY, JSON.stringify(moreSearchRecent)); } catch (e) {}
  }

  function clearMoreSearchRecent() {
    moreSearchRecent = [];
    saveMoreSearchRecent();
    setMoreSearchQuery('');
  }

  function openMoreSheet(searchTrigger = null) {
    const modal = document.getElementById('moreSheetModal');
    if (!modal) return;
    moreSearchTrigger = searchTrigger;
    const input = document.getElementById('moreSearchInput');
    input.toggleAttribute('autofocus', Boolean(searchTrigger));
    modal.classList.toggle('is-search-only', Boolean(searchTrigger));
    const title = document.getElementById('moreSheetTitle');
    title.dataset.ko = searchTrigger ? '사이트 검색' : '더보기';
    title.dataset.en = searchTrigger ? 'Search site' : 'More';
    title.textContent = isKorean ? title.dataset.ko : title.dataset.en;
    renderMoreSearch();
    showModalAnimated(modal);
    if (searchTrigger) input.focus({ preventScroll: true });
  }

  const moreFeatureIcons = {
    fixtures:'calendar', calendar:'calendar', archive:'calendar', standings:'trophy', leagueInfo:'trophy',
    faCup:'trophy', mmbelwaCup:'trophy', cup:'trophy', predict:'trend-up', analysis:'trend-up', stats:'trend-up',
    teamCompare:'swap', players:'user', scorers:'goal', assists:'ball', 'attack-defense':'shield', scenarios:'target',
    venues:'pin', travel:'plane', report:'paper', news:'paper', squad:'shield'
  };
  function moreFeatureIcon(key) {
    return svgIcon(moreFeatureIcons[key] || 'ball');
  }

  // Use the same identifiers as the match centre. A moved fixture has one destination.
  function moreFixtureEntries() {
    const entries = new Map();
    const today = kstDateKey(Date.now());
    function add(m, path, comp, round, icon) {
      if (!path || entries.has(path) || m.cancelled || m.canceled) return;
      const {homeEn, awayEn, kickoffDate: date, kickoffTime: time} = m;
      if (!homeEn || !awayEn) return;
      const home = m.homeKo || homeEn, away = m.awayKo || awayEn;
      const ms = date && time ? kickoffUTCMillis(date, time) : null;
      const day = ms != null && isKorean ? kstDateKey(ms) : date;
      const clock = ms != null && isKorean
        ? new Date(ms + KST_OFFSET_MS).toISOString().slice(11,16) + ' KST'
        : time ? time + ' CAT' : '';
      const score = Number.isInteger(m.homeScore) && Number.isInteger(m.awayScore);
      const done = score || !!m.winnerSide;
      const state = m.postponed && !done ? (isKorean ? '연기' : 'Postponed')
        : !day ? (isKorean ? '날짜 미정' : 'Date TBD')
        : [day, !done && clock].filter(Boolean).join(' ');
      const versus = score ? ' ' + m.homeScore + '–' + m.awayScore + ' ' : ' vs ';
      const title = (a,b) => a.replace(/\s+FC$/i,'') + versus + b.replace(/\s+FC$/i,'');
      const names = [title(home,away), title(homeEn,awayEn), home, away, homeEn, awayEn,
        comp, round, day, day?.slice(5), date, time];
      const group = !m.postponed && day === today ? 0 : !m.postponed && !done && day > today ? 1 : done ? 2 : 3;
      entries.set(path, {
        key:'fixture:'+path, names:names.filter(Boolean), icon,
        detail:[comp,round,state].filter(Boolean).join(' · '),
        group, sortDate: (group === 2 ? -1 : 1) * (ms ?? (Date.parse(day) || 0)),
        open: () => window.UTDOpenContentLink('#/'+path)
      });
    }
    for (const cup of getCups()) for (const round of cup.rounds || []) {
      for (const m of round.matches || []) {
        if (!m || !chitekoConfirmedCupSide(m.home) || !chitekoConfirmedCupSide(m.away)) continue;
        add({...m, homeEn:m.home, awayEn:m.away, kickoffDate:m.date,
          kickoffTime:mmbelwaDisplayKickoff(cup.id,m), winnerSide:cupWinnerSide(m)},
          cupMatchCenterPath(cup,round,m), nmcCupName(cup), isKorean ? round.labelKo : round.labelEn, 'cup');
      }
    }
    for (const rk of allRoundKeysIncludingScheduled()) for (const m of buildRoundMatches(rk)) {
      if (m.isBye || m.movedToWeek || !m.fixtureId) continue;
      const week = rk.replace(/^round/,'');
      add(m, leagueFixturePath(m.homeEn,m.awayEn,m.fixtureId), isKorean ? '리그' : 'League',
        isKorean ? week+'주차' : 'Week '+week, 'fixtures');
    }
    return [...entries.values()].sort((a,b) => a.group-b.group || a.sortDate-b.sortDate);
  }

  function renderMoreSearch() {
    const input = document.getElementById('moreSearchInput');
    const results = document.getElementById('moreSearchResults');
    const recent = document.getElementById('moreSearchRecent');
    const recommended = document.getElementById('moreSearchRecommended');
    const hints = document.getElementById('moreSearchHints');
    const status = document.getElementById('moreSearchStatus');
    const menu = document.querySelector('#moreSheetModal .more-sheet-list');
    input.placeholder = isKorean ? '팀, 선수, 스탯, 일정 검색' : 'Search teams, players, stats or fixtures';
    document.getElementById('moreSearchClear').hidden = !input.value;
    const query = normalizeRoundSearch(input.value);
    const terms = input.value.split(/\s+/).map(normalizeRoundSearch).filter(Boolean);
    results.replaceChildren();
    hints.replaceChildren();
    hints.hidden = true;
    recent.hidden = true;
    recommended.hidden = true;
    results.hidden = true;
    status.hidden = !query;
    menu.hidden = Boolean(query);

    const club = leagueData.find(team => isMyTeamName(team.nameEn, team.nameKo));
    const clubName = isKorean ? club?.nameKo : club?.nameEn;
    const former = typeof formerSquadData === 'undefined' ? [] : formerSquadData;
    const roster = [...squadData, ...former];
    const playerNames = player => [player.nameKo, player.nameEn, ...(player.aliasesKo || []), ...(player.aliasesEn || [])];
    const rosterNames = new Set(roster.flatMap(playerNames).map(normalizeRoundSearch).filter(Boolean));
    const entries = leagueData.map(team => ({
      key: 'team:' + team.nameEn,
      names: [team.nameKo, team.nameEn],
      image: team.logoSrc,
      detail: isKorean ? '구단 정보' : 'Club info',
      open: () => goToTeamInfo(team.nameEn)
    }));
    roster.forEach(player => {
      const wasFormer = former.includes(player);
      const identifier = player.number == null ? player.nameEn : (wasFormer ? 'F' + player.number : player.number);
      entries.push({
        key: 'roster:' + identifier,
        names: playerNames(player),
        image: player.photoSrc || club?.logoSrc,
        portrait: Boolean(player.photoSrc),
        detail: wasFormer ? clubName + (isKorean ? ' · 이전 선수' : ' · Former player') : clubName,
        open: () => {
          showView('squad');
          showTeamInfoForKey(club.nameEn);
          applyTeamInfoTab('squad');
          window.scrollTo(0, 0);
          openSquadPlayerProfile(identifier);
        }
      });
    });
    const scorerNamesByKey = new Map();
    topScorersData.forEach(player => {
      const names = [player.nameKo, player.nameEn];
      if (isMyTeamName(player.teamEn, player.teamKo) && names.some(name => rosterNames.has(normalizeRoundSearch(name)))) return;
      scorerNamesByKey.set(player.key, names);
      entries.push({
        key: 'scorer:' + player.key,
        names,
        image: player.teamLogo,
        detail: isKorean ? player.teamKo + ' · 득점 기록' : player.teamEn + ' · Goal record',
        open: () => {
          showView('scorers');
          window.scrollTo(0, 0);
          openPlayerModal(player.key);
        }
      });
    });
    // Match alternate spellings without adding a second result or changing the display name.
    for (const [alias, key] of Object.entries(nameAliases)) {
      scorerNamesByKey.get(key)?.push(alias);
    }
    entries.push(...moreSearchFeatures(club));
    if (query || moreSearchRecent.some(key => key.startsWith('fixture:'))) entries.push(...moreFixtureEntries());

    let matches = query ? entries.flatMap(entry => {
      const offset = entry.key.startsWith('fixture:') ? 4 : 0;
      const names = entry.names.map(normalizeRoundSearch);
      if (names.includes(query)) return [{ entry, rank: offset }];
      if (names.some(name => name.startsWith(query))) return [{ entry, rank: offset + 1 }];
      if (names.some(name => name.includes(query))) return [{ entry, rank: offset + 2 }];
      return terms.every(term => names.some(name => name.includes(term))) ? [{ entry, rank: offset + 3 }] : [];
    }).sort((a, b) => a.rank - b.rank).map(({ entry }) => entry)
      : moreSearchRecent.map(key => entries.find(entry => entry.key === key)).filter(Boolean);
    if (!query) {
      recent.hidden = !matches.length;
      if (!matches.length) {
        matches = recommendedMoreSearchEntries(entries, club);
        recommended.hidden = !matches.length;
      }
    }
    const displayName = entry => entry.names[isKorean ? 0 : 1] || entry.names.find(Boolean);
    const initialQuery = input.value.normalize('NFC').replace(/\s+/g, '');
    const candidates = !query || matches.length ? [] : entries.filter(entry => !entry.key.startsWith('fixture:') && entry.names.some(name =>
      matchesSearchInitials(name, initialQuery) || matchesSearchTypo(normalizeRoundSearch(name), query)));
    const suggestions = [...new Set(candidates.map(displayName))]
      .filter(name => name && normalizeRoundSearch(name) !== query).slice(0, 5);
    for (const suggestion of suggestions) {
      const hint = document.createElement('button');
      hint.type = 'button';
      hint.textContent = suggestion;
      hint.addEventListener('click', () => setMoreSearchQuery(suggestion));
      hints.append(hint);
    }
    hints.hidden = !suggestions.length;
    status.textContent = matches.length
      ? (isKorean ? `검색 결과 ${matches.length}개` : `Results: ${matches.length}`)
      : suggestions.length ? (isKorean ? '추천 검색어를 선택해 보세요.' : 'Try a suggested search.')
      : (isKorean ? '검색 결과가 없어요.' : 'No matching teams, players or features.');
    results.hidden = !matches.length;
    matches.forEach(entry => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'more-sheet-item';
      const avatar = document.createElement('span');
      avatar.className = 'more-search-avatar';
      avatar.setAttribute('aria-hidden', 'true');
      if (entry.icon || entry.key.startsWith('feature:')) {
        const key = entry.icon || entry.key.slice(8);
        avatar.dataset.icon = key;
        avatar.innerHTML = moreFeatureIcon(key);
      } else if (entry.image) {
        const img = document.createElement('img');
        img.src = entry.image;
        img.alt = '';
        if (entry.portrait) avatar.classList.add('is-portrait');
        img.addEventListener('error', () => {
          avatar.textContent = displayName(entry)?.[0] || '';
          avatar.classList.remove('is-portrait');
        }, { once: true });
        avatar.append(img);
      } else {
        avatar.textContent = displayName(entry)?.[0] || '';
      }
      const text = document.createElement('span');
      text.className = 'more-search-result-text';
      const name = document.createElement('span');
      name.textContent = displayName(entry);
      const detail = document.createElement('small');
      if (entry.key.startsWith('feature:')) detail.className = 'search-shortcut-caption';
      detail.textContent = entry.detail;
      text.append(name, detail);
      button.append(avatar, text);
      button.addEventListener('click', () => {
        moreSearchRecent = [entry.key, ...moreSearchRecent.filter(key => key !== entry.key)].slice(0, 4);
        saveMoreSearchRecent();
        closeMoreSheet(false);
        input.value = '';
        entry.open();
      });
      results.append(button);
    });
  }

  function moreSearchFeatures(club) {
    const features = [
      ['stats', ['리그 기록', 'League Records', '스탯', '스텟', '통계', 'Stats', 'Statistics'], 'stats', () => setStatsTab('rank')],
      ['analysis', ['리그 기록 분석', 'League Stats Analysis', '스탯 분석'], 'stats', () => setStatsTab('analysis')],
      ['attack-defense', ['공격력·수비력', 'Attack vs Defense', '공격', '수비', '경기당 득점', '경기당 실점', 'Goals per game', 'Goals conceded'], 'stats', () => {
        setStatsTab('analysis');
        document.getElementById('leagueAttackDefense')?.scrollIntoView({ block: 'start' });
      }],
      ['standings', ['리그 순위', 'League Standings', '순위표', 'Table', 'Rankings'], 'leagueRank'],
      ['leagueInfo', ['리그 정보', '리그 소개', '승강 구조', 'League Info', 'League Structure', 'NRFA'], 'leagueInfo'],
      ['fixtures', ['리그 일정', 'League Schedule', '경기 일정', '경기 결과', 'Fixtures', 'Results'], 'rounds'],
      ['scorers', ['득점 순위', 'Top Scorers', '득점', '득점왕', '골 순위', 'Goals', 'Scoring'], 'scorers', () => setScorersGroupMode('flat')],
      ['teamCompare', ['팀 비교', 'Team Comparison', '상대 전적', '맞대결', 'Head to head'], 'teamCompare'],
      ['predict', ['리그 예측', 'League Projections', '순위 예측', '시뮬레이터', 'Predictions'], 'predict', () => setPredictTab('outlook')],
      ['scenarios', ['경우의 수', 'League Scenarios', '승격 확률', '강등 확률', '매직넘버'], 'predict', () => setPredictTab('race')],
      ['venues', ['구단 위치', 'Club Venues', '경기장 지도', '구장', 'Stadium map'], 'venues', () => setVenueMode('map')],
      ['travel', ['원정 거리', 'Away Distance', '이동 거리', '원정거리 분석', 'Travel distance'], 'venues', () => setVenueMode('travel')],
      ['report', ['주차별 리포트', 'Weekly Report', '라운드 리포트', '경기 요약'], 'report'],
      ['calendar', ['일정 캘린더', 'Fixtures Calendar', '캘린더 구독', '일정 구독', 'ICS'], 'rounds', openLeagueCalendarSubscription]
    ];
    if (club) {
      features.push(['assists', ['치주물루 도움 기록', 'Chizumulu Assists', '어시스트', '도움', '도움 순위', '공격포인트', 'Assist', 'Goal contributions'], 'squad', () => {
        showTeamInfoForKey(club.nameEn);
        applyTeamInfoTab('honors');
        document.getElementById('teamAssistRecords')?.scrollIntoView({ block: 'start' });
      }]);
      features.push(['players', ['선수 비교', 'Player Comparison', '선수 스탯 비교'], 'squad', () => {
        showTeamInfoForKey(club.nameEn);
        applyTeamInfoTab('analysis');
        scrollToPlayerComparison(club.nameEn);
      }]);
    }
    return features.map(([id, names, view, openSection]) => ({
      key: 'feature:' + id,
      names,
      detail: isKorean ? '바로가기' : 'Feature shortcut',
      open: () => {
        showView(view);
        window.scrollTo(0, 0);
        openSection?.();
      }
    }));
  }

  function recommendedMoreSearchEntries(entries, club) {
    const opponent = getMyRankedTeam()?.team?.nextMatch;
    const topScorer = topScorersData[0];
    const ourClub = entries.find(entry => entry.key === 'team:' + club?.nameEn);
    const nextClub = entries.find(entry => entry.key === 'team:' + opponent?.oppEn);
    const scorer = topScorer && (entries.find(entry => entry.key === 'scorer:' + topScorer.key) ||
      entries.find(entry => entry.key.startsWith('roster:') &&
        [topScorer.nameKo, topScorer.nameEn].some(name => name && entry.names.includes(name))));
    return [...new Set([ourClub, nextClub, scorer].filter(Boolean))];
  }

  function setMoreSearchQuery(value) {
    const input = document.getElementById('moreSearchInput');
    input.value = value;
    input.focus({ preventScroll: true });
    renderMoreSearch();
  }

  function matchesSearchInitials(name, query) {
    const initials = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
    if (![...query].some(char => initials.includes(char))) return false;
    const characters = [...String(name || '').normalize('NFC').replace(/[\s\p{P}]/gu, '')];
    return [...query].every((char, index) => {
      const text = characters[index];
      if (!text) return false;
      const offset = text.charCodeAt(0) - 0xAC00;
      return char === text || (offset >= 0 && offset < 11172 && char === initials[Math.floor(offset / 588)]);
    });
  }

  function matchesSearchTypo(name, query) {
    if (query.length < 4 && !(query.length === 3 && /[가-힣]/.test(query))) return false;
    return [query.length - 1, query.length, query.length + 1].some(length => {
      const prefix = name.slice(0, length);
      if (prefix.length !== length) return false;
      let index = 0;
      while (index < prefix.length && index < query.length && prefix[index] === query[index]) index++;
      if (prefix.length > query.length) return prefix.slice(index + 1) === query.slice(index);
      if (prefix.length < query.length) return prefix.slice(index) === query.slice(index + 1);
      return prefix.slice(index + 1) === query.slice(index + 1) ||
        (prefix[index] === query[index + 1] && prefix[index + 1] === query[index] &&
          prefix.slice(index + 2) === query.slice(index + 2));
    });
  }

  function handleMoreSearchKey(event) {
    if (event.isComposing || event.keyCode === 229 || (event.key !== 'ArrowDown' && event.key !== 'Enter')) return;
    const first = document.querySelector('#moreSearchResults button') || document.querySelector('#moreSearchHints button');
    if (!first) return;
    event.preventDefault();
    if (event.key === 'Enter') first.click();
    else first.focus();
  }

  function handleMoreSearchResultKey(event) {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    const result = event.target;
    if (result.tagName !== 'BUTTON') return;
    const next = event.key === 'ArrowDown' ? result.nextElementSibling
      : result.previousElementSibling || document.getElementById('moreSearchInput');
    if (!next) return;
    event.preventDefault();
    next.focus();
  }
  function closeMoreSheet(restoreFocus = true) {
    const modal = document.getElementById('moreSheetModal');
    const trigger = restoreFocus ? moreSearchTrigger : null;
    moreSearchTrigger = null;
    if (modal) closeModalAnimated(modal, trigger && (() => trigger.focus({ preventScroll: true })));
  }
  function openViewFromMore(view) {
    closeMoreSheet();
    if (view === 'report') openReportOrChitekoNews();
    else showView(view);
    window.scrollTo(0, 0);
  }

  // ===== PWA 설치 유도 배너 =====
  // 사람들이 방문 초반에는 배너를 무시하기 쉬워서, 사이트에 어느 정도
  // 관심을 보인 뒤(재방문 또는 일정 체류 시간 후)에만 배너를 띄워
  // 설치 전환율을 높입니다. 한 번 닫으면 7일간 다시 보이지 않습니다.
  const PWA_VISIT_KEY = 'nrfa-pwa-visit-count';
  const PWA_DISMISS_KEY = 'nrfa-pwa-banner-dismiss-until';
  const PWA_DISMISS_DAYS = 7;
  const PWA_MIN_VISITS = 2;
  const PWA_SHOW_DELAY_MS = 15000;

  function isMobileDevice() {
    return /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
  }

  function trackPwaVisit() {
    try {
      const count = Number(localStorage.getItem(PWA_VISIT_KEY) || '0') + 1;
      localStorage.setItem(PWA_VISIT_KEY, String(count));
      return count;
    } catch (e) {
      return PWA_MIN_VISITS; // localStorage 접근 불가 시 조건 통과로 처리
    }
  }

  function isInstallBannerDismissed() {
    try {
      const until = localStorage.getItem(PWA_DISMISS_KEY);
      return !!(until && Date.now() < Number(until));
    } catch (e) {
      return false;
    }
  }

  function dismissInstallBanner() {
    hideInstallBanner();
    try {
      const until = Date.now() + PWA_DISMISS_DAYS * 24 * 60 * 60 * 1000;
      localStorage.setItem(PWA_DISMISS_KEY, String(until));
    } catch (e) {}
  }

  let pwaBannerGeneration = 0;
  let pwaBannerHandled = false;
  function hideInstallBanner() {
    pwaBannerHandled = true;
    pwaBannerActive = false;
    const generation = ++pwaBannerGeneration;
    const banner = document.getElementById('pwaInstallBanner');
    if (!banner) return;
    banner.classList.remove('show');
    setTimeout(() => { if (generation === pwaBannerGeneration) banner.style.display = 'none'; }, 350);
  }

  function showInstallBanner() {
    const banner = document.getElementById('pwaInstallBanner');
    if (!banner) return;
    banner.style.display = 'flex';
    // display 적용 후 다음 프레임에 show 클래스를 붙여야 슬라이드 애니메이션이 재생됩니다.
    const generation = ++pwaBannerGeneration;
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (generation === pwaBannerGeneration && !pwaBannerHandled) banner.classList.add('show');
    }));
  }

  let pwaVisitCount = 0;

  // One shared queue for automatic notices. Eligibility is rechecked at display time.
  // A busy page delays a notice; it does not consume it.
  const automaticNotices = new Map();
  const completedAutomaticNotices = new Set();
  let automaticNoticeTimer = null;
  let automaticNoticePending = false;
  let automaticNoticeReady = false;
  let pwaBannerActive = false;
  let nativeInstallPending = false;

  function automaticModalBusy() {
    return nativeInstallPending || Array.from(document.querySelectorAll('.modal-overlay, dialog[open], #celebrateOverlay'))
      .some(el => el.isConnected && getComputedStyle(el).display !== 'none' && getComputedStyle(el).visibility !== 'hidden');
  }

  function suspendInstallBanner() {
    if (!pwaBannerActive || pwaBannerHandled) return;
    const banner = document.getElementById('pwaInstallBanner');
    if (!banner || banner.style.display === 'none') return;
    ++pwaBannerGeneration;
    banner.classList.remove('show');
    banner.style.display = 'none';
    pwaBannerActive = false;
    completedAutomaticNotices.delete('install');
    enqueueAutomaticNotice('install', 40, 0, showEligibleInstallBanner);
  }

  function scheduleAutomaticNotices(delay = 250) {
    if (!automaticNoticeReady || automaticNoticePending || automaticNoticeTimer !== null || !automaticNotices.size) return;
    automaticNoticeTimer = setTimeout(() => {
      automaticNoticeTimer = null;
      const installBanner = document.getElementById('pwaInstallBanner');
      if (document.hidden || automaticModalBusy() || pwaBannerActive ||
          (installBanner && getComputedStyle(installBanner).display !== 'none')) {
        scheduleAutomaticNotices();
        return;
      }
      const next = Array.from(automaticNotices.values()).sort((a,b) => a.priority-b.priority)[0];
      if (!next) return;
      if (Date.now() < next.due) { scheduleAutomaticNotices(Math.min(1000, next.due-Date.now())); return; }
      automaticNotices.delete(next.key);
      completedAutomaticNotices.add(next.key);
      try {
        const pending = next.show();
        if (pending && typeof pending.then === 'function') {
          automaticNoticePending = true;
          Promise.resolve(pending).catch(error => console.warn('Automatic notice failed:', next.key, error)).finally(() => {
            automaticNoticePending = false;
            scheduleAutomaticNotices();
          });
          return;
        }
      } catch (error) { console.warn('Automatic notice failed:', next.key, error); }
      scheduleAutomaticNotices();
    }, delay);
  }

  function enqueueAutomaticNotice(key, priority, delay, show) {
    if (automaticNotices.has(key) || completedAutomaticNotices.has(key)) return;
    automaticNotices.set(key, { key, priority, due: Date.now()+delay, show });
    scheduleAutomaticNotices(0);
  }
  window.enqueueUtdAutomaticNotice = enqueueAutomaticNotice;

  function canShowInstallBanner() {
    return !pwaBannerHandled && !isStandaloneMode() && isMobileDevice() &&
      !isInstallBannerDismissed() && !!(deferredInstallPrompt || isIOSDevice()) &&
      pwaVisitCount >= PWA_MIN_VISITS;
  }
  function showEligibleInstallBanner() {
    if (!canShowInstallBanner() || !document.getElementById('pwaInstallBanner')) return;
    pwaBannerActive = true;
    showInstallBanner();
  }
  function maybeShowInstallBanner() {
    if (canShowInstallBanner()) enqueueAutomaticNotice('install', 40, PWA_SHOW_DELAY_MS, showEligibleInstallBanner);
  }

  function startAutomaticNotices() {
    if (automaticNoticeReady) return;
    automaticNoticeReady = true;
    // Observe only the existing modal shells, not the entire application DOM.
    const observer = new MutationObserver(() => {
      if (automaticModalBusy()) suspendInstallBanner();
      scheduleAutomaticNotices();
    });
    document.querySelectorAll('.modal-overlay').forEach(el =>
      observer.observe(el, {attributes:true, attributeFilter:['style','class','hidden']}));
    document.addEventListener('visibilitychange', () => scheduleAutomaticNotices(0));
    scheduleAutomaticNotices(0);
  }

  // leagueData, topScorersData, SEASON_START 등은 data.js 파일에서 불러옵니다.
  // "N주차" 표기는 roundsData/scheduledRounds를 기반으로 자동 계산됩니다(아래 updateSeasonInfo 참고).


  // ===== 화면 전환 (View Switching) =====
  // 화면이 바뀔 때 새로 나타나는 뷰에 살짝 페이드+슬라이드업 애니메이션을 줍니다.
  // 이미 재생 중인 애니메이션이 있으면(연타 등) 리플로우로 강제 리스타트합니다.
  function playViewEnterAnimation(el) {
    if (!el) return;
    el.classList.remove('view-fade-in');
    void el.offsetWidth; // reflow — 클래스를 다시 붙였을 때 애니메이션이 처음부터 재생되도록 강제
    el.classList.add('view-fade-in');
  }

  // ===== 컵대회 (NRFA 음벨와컵 2026) =====
  // 모바일(제목 옆 알약)·PC(사이드바 버튼) 토글이 같은 함수를 씁니다.
  // 컵 화면 ↔ 리그 메인 화면을 오가며, 데이터는 data.js의 cupTournaments(배열)를 읽습니다.
  let cupMode = false;
  // 컵이 여러 개일 때 지금 보고 있는 컵의 id. 비어 있으면 배열의 첫 컵을 보여줍니다.
  let cupSelectedId = null;
  function cupHomeAwayKnown(match) {
    if (match.venueType === 'neutral') return false; // 중립 경기는 홈/원정이 없습니다
    return match.haConfirmed ?? !!(match.venueKo || match.venueEn);
  }
  // 우리 팀 입장에서 본 컵 경기의 장소 구분: 'home' | 'away' | 'neutral' | 'unknown'
  //  - 치주물루의 모든 컵 경기는 구장명 확정 여부와 무관하게 중립으로 표시합니다.
  //  - 대진의 home/away 순서는 결과와 API 매칭을 위해 유지합니다.
  function cupMyVenueType(isFaCup, m, iAmHome, cupId) {
    const isMine = iAmHome || isMyTeamName(m.away, m.awayKo);
    if (isMine) return 'neutral';
    if (isFaCup) return isMine && ['home', 'away'].includes(m.venueType) ? m.venueType : 'unknown';
    return cupHomeAwayKnown(m) ? (iAmHome ? 'home' : 'away') : 'unknown';
  }
  // 예정 경기 배지용 정보. form: 'short'(H/A/N) | 'caps'(HOME/AWAY/NEUTRAL) | 'title'(Home/Away/Neutral)
  // 홈/원정 미정이면 null 을 돌려줍니다. (리그 경기는 항상 홈/원정이 있습니다)
  function upcomingHaInfo(m, form) {
    const vt = m && m.comp === 'cup' ? m.venueType : null;
    if (vt === 'unknown') return null;
    const en = { short: ['H', 'A', 'N'], caps: ['HOME', 'AWAY', 'NEUTRAL'], title: ['Home', 'Away', 'Neutral'] }[form] || ['H', 'A', 'N'];
    if (vt === 'neutral') return { cls: 'neutral', label: isKorean ? '중립' : en[2] };
    const home = vt === 'home' || (vt !== 'away' && m.homeAway === 'H');
    return { cls: home ? 'home' : 'away', label: home ? (isKorean ? '홈' : en[0]) : (isKorean ? '원정' : en[1]) };
  }

  // M'mbelwa display convention: 15:00 CAT = 22:00 KST, not a confirmed kickoff.
  function mmbelwaDisplayKickoff(cupId, m) {
    if (m.time || cupId !== 'mmbelwaCup' || !m.date ||
        m.postponed || m.cancelled || m.canceled || m.forfeit ||
        (m.homeScore != null && m.awayScore != null) || cupWinnerSide(m)) return m.time;
    return '15:00';
  }

  // Display-only cup defaults. Keep registered facts (including news automation) unchanged.
  function getDisplayCups() {
    const venues = new Map();
    for (const v of registeredVenues()) {
      const key = venueKey(v.nameEn);
      if (!key || !v.nameKo) continue;
      if (venues.has(key) && venues.get(key) !== v.nameKo) venues.set(key, null);
      else venues.set(key, v.nameKo);
    }
    return getCups().map(cup => ({
      ...cup,
      rounds: (cup.rounds || []).map(round => ({
        ...round,
        matches: (round.matches || []).map(m => {
          if (!m) return m;
          const venueKo = m.venueKo || venues.get(venueKey(m.venueEn)) || m.venueEn;
          const mine = isMyTeamName(m.home, m.homeKo) || isMyTeamName(m.away, m.awayKo);
          const finished = (m.homeScore != null && m.awayScore != null) || cupWinnerSide(m);
          const time = cup.id === 'mmbelwaCup' ? mmbelwaDisplayKickoff(cup.id, m) :
            m.time || (mine && m.date && !m.postponed && !finished ? '15:00' : m.time);
          return { ...m, venueKo, time, ...(m.postponed ? { date: undefined, time: undefined } : {}), ...(mine ? { venueType: 'neutral' } : {}) };
        })
      }))
    }));
  }

  function venueKey(value) {
    return String(value || '').normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();
  }

  function registeredVenues() {
    return leagueData.flatMap(team => [team.venue, ...(team.venueHistory || []).map(h => h.venue)]).filter(Boolean)
      .concat({ nameEn: 'Rumphi Stadium', nameKo: '룸피 스타디움', lat: -11.02959, lng: 33.86949 });
  }

  function getSelectedCup() {
    const cups = getDisplayCups();
    return cups.find(function (x) { return x.id === cupSelectedId; }) || cups[0] || null;
  }
  let cupTab = 'about', cupStickyObs = null;
  // Mmbelwa uses the same current overall ranking as the league, including unposted live scores.
  function mmbelwaLeagueRanks() {
    const live = getMiniLiveMatches();
    const rows = live.length ? getLiveProjectedRanking(live).teams : getRankedTeams('all');
    return new Map(rows.map((team, i) => [team.nameEn, i + 1]));
  }
  function mmbelwaRankIndex(c) {
    const ranks = new Map(), league = mmbelwaLeagueRanks();
    for (const region of c.regionalQualifiers || []) for (const group of region.groups || []) {
      const tier = Number(group.labelKo?.match(/^(\d+)부\s*·/)?.[1]);
      if (tier !== 3 && tier !== 4) continue;
      for (const team of group.teams || []) {
        const info = {tier, canonical:team.en, rank:tier===3?league.get(team.en):team.clusterRank, cluster:team.cluster};
        for (const key of [team.en,...(team.aliases || [])]) if(key && !ranks.has(key)) ranks.set(key,info);
      }
    }
    return ranks;
  }
  function mmbelwaRankText(info, ko, includeTier) {
    const unknown = ko ? '순위 미확인' : 'Rank unknown';
    if (!info) return unknown;
    const rank = Number.isInteger(info.rank) && info.rank > 0 ? (ko ? info.rank+'위' : '#'+info.rank) : unknown;
    const detail = info.tier===4 && info.cluster ? (ko?'클러스터 ':'Cluster ')+info.cluster+' · '+rank : rank;
    const tier = ko ? info.tier+'부' : 'T'+info.tier;
    return (includeTier ? tier+' · ' : '')+detail;
  }
  function mmbelwaRankHtml(name, ranks, ko, includeTier) {
    if (!name || name.includes(' / ')) return '';
    const info = ranks.get(name);
    return '<small class="cup-mmbelwa-rank"'+(info?.tier===3?' data-mmbelwa-live-rank="'+cupEsc(info.canonical)+'" data-mmbelwa-include-tier="'+(includeTier?'1':'0')+'"':'')+'>'+cupEsc(mmbelwaRankText(info,ko,includeTier))+'</small>';
  }
  function refreshMmbelwaLiveRanks() {
    const root=document.getElementById('cupViewContent');
    const nodes=root?.querySelectorAll('[data-mmbelwa-live-rank]');
    if (!nodes?.length) return;
    const ranks=mmbelwaLeagueRanks();
    nodes.forEach(n=>{
      const text=mmbelwaRankText({tier:3,rank:ranks.get(n.dataset.mmbelwaLiveRank)},isKorean,n.dataset.mmbelwaIncludeTier==='1');
      if(n.textContent!==text)n.textContent=text;
    });
  }
  let cupRegionalView = 'bracket'; // 지역 플레이오프 보기 방식: 'bracket'(대진표로 보기) | 'table'(표로 보기)
  // Follow the site's sidebar breakpoint. Only reset the disclosure when crossing it.
  const faSeedDesktop = window.matchMedia?.('(min-width: 881px)');
  faSeedDesktop?.addEventListener?.('change', event => {
    const fold = document.querySelector('#cupViewContent .cup-seeds');
    if (fold) fold.open = event.matches;
  });

  function faSeedGuideHtml(c, ko, open, field) {
    if (c.id !== 'faCup2627' || !c.firstHalfSeeds?.length) return '';
    const teams = new Map(c.bracket[0].entrants.map(t => [t.en, t]));
    const list = c.firstHalfSeeds.map((seed, i) => {
      const team = teams.get(seed.team);
      const name = (ko ? seed.ko || team?.ko : seed.en || team?.en) || seed.team;
      const logo = cupLogoSrc(seed.team);
      return '<li class="cup-rq-team">' + cupRankBadge(i + 1, ko, '1부 전반기', 'Premiership at halfway') +
        (logo ? '<img src="' + cupEsc(logo) + '" alt="" width="36" height="36">' : '') +
        '<span class="cup-rq-tname">' + cupEsc(name) + '<small>' + (ko ? '승점 ' + seed.points : seed.points + ' pts') + '</small></span></li>';
    }).join('');
    return '<div class="cup-folds cup-rqb-fold"><details class="cup-fold cup-seeds"' + (open ? ' open' : '') + '>' +
      '<summary><span class="cup-fold-title">' + (ko ? '32강 시드와 추첨 방식' : 'Round of 32 seeds and draw') + '</span>' +
      '<span class="cup-fold-toggle"><span class="is-closed">' + (ko ? '펼쳐보기' : 'Show') + '</span><span class="is-open">' + (ko ? '접기' : 'Hide') + '</span></span></summary>' +
      '<div class="cup-fold-body"><p>' + (ko
        ? '1부 16팀은 모두 32강에 직행해요. 이 중 전반기 15경기를 마쳤을 때 1~8위였던 팀이 시드를 받아요.'
        : 'All 16 Premiership clubs enter the round of 32. The top eight after 15 matches receive seeds.') + '</p>' +
      '<ol class="cup-rq-grid" aria-label="' + (ko ? '1부 전반기 1~8위' : 'Premiership top eight at halfway') + '">' + list + '</ol>' +
      '<h4>' + (ko ? '추첨 예시 · 2025 FDH 뱅크컵' : 'Draw example · 2025 FDH Bank Cup') + '</h4>' +
      '<p>' + (ko
        ? '시드 8팀은 서로 만나지 않았어요. 먼저 비시드 24팀(1부 9~16위와 지역 예선 통과 16팀) 중에서 시드팀의 상대를 한 팀씩 뽑고, 남은 16팀끼리 8경기를 편성했어요.'
        : 'Each seed drew one of the 24 unseeded teams (the bottom eight in the top flight and 16 regional qualifiers). The remaining 16 teams were paired in eight matches.') + '</p>' +
      (field?.mine && !field.drawn ? '<p class="cup-seeds-odds">' + (ko
        ? '같은 방식으로 무작위 추첨하면 치유가 1부 팀을 만날 확률은 56.52%, 하부리그 팀을 만날 확률은 43.48%예요.'
        : 'Under the same random draw, Chizumulu have a 56.52% chance of facing a top-flight club and a 43.48% chance of facing a lower-league club.') + '</p>' : '') +
      '<p class="cup-br-note">' + (ko
        ? '이번 대회의 세부 추첨 방식과 홈·중립구장 배정 기준은 아직 확인되지 않았어요.'
        : 'The exact draw procedure and venue rules for this edition are unconfirmed.') + '</p>' +
      '<p class="cup-br-note"><a href="https://fam.mw/2026-2027-fa-cup-information-pack/" target="_blank" rel="noopener noreferrer">' + (ko ? '축협 대회 요강' : 'FAM competition format') +
      '</a> · <a href="https://www.maraviexpress.com/mighty-wanderers-most-crowd-pullers-in-fdh-bank-premiership-2026-first-round/" target="_blank" rel="noopener noreferrer">' + (ko ? '전반기 순위' : 'Halfway table') +
      '</a> · <a href="https://fam.mw/2025-fdh-bank-cup-national-draw-procedure/" target="_blank" rel="noopener noreferrer">' + (ko ? '지난해 추첨 방식' : '2025 draw procedure') + '</a></p></div></details></div>';
  }

  // data.js 에 divisionTwo 가 없을 때 쓰는 FA컵 2부 12팀 기본값 (data.js 의 divisionTwo 가 있으면 그쪽이 우선)
  const CUP_FA_DIV2_FALLBACK = [
    { en: 'Songwe Border United FC', ko: '송궤 보더 유나이티드 FC' }, { en: 'Mzuzu City Hammers FC', ko: '음주주 시티 해머스 FC' },
    { en: 'Extreme FC', ko: '익스트림 FC' }, { en: 'FOMO FC', ko: '포모 FC' },
    { en: 'Embangweni United FC', ko: '엠방궤니 유나이티드 FC' }, { en: 'Ntaja United FC', ko: '은타자 유나이티드 FC' },
    { en: 'Chilobwe United FC', ko: '칠롭웨 유나이티드 FC', logo: '칠롭웨.webp' }, { en: 'Namitete Zitha FC', ko: '나미테테 지타 FC' },
    { en: 'Ndirande Stars FC', ko: '은디란데 스타스 FC' }, { en: 'Mighty Tigers FC', ko: '마이티 타이거스 FC' },
    { en: 'Bangwe All Stars FC', ko: '방궤 올 스타스 FC' }, { en: 'Changalume Barracks FC', ko: '창갈루메 배럭스 FC' }
  ];
  // 2부(내셔널 디비전 리그) 순위: data.js divisionTwo 의 rank → { 팀 영문명: 순위 }
  function cupDivTwoRanks(c) {
    const map = new Map();
    (c && c.divisionTwo || []).forEach(function (t) { if (t && t.en && Number.isInteger(t.rank)) map.set(t.en, t.rank); });
    return map;
  }
  function cupRankBadge(rank, ko, leagueKo, leagueEn) {
    if (!Number.isInteger(rank)) return '';
    return '<span class="cup-rq-rank' + (rank <= 3 ? ' is-top' : '') + '" title="' + (ko ? (leagueKo || '리그') + ' ' + rank + '위' : (leagueEn || 'League') + ' #' + rank) + '">' + (ko ? rank + '위' : '#' + rank) + '</span>';
  }
  function cupDivisionTwoTeams(c) {
    return c.divisionTwo?.length ? c.divisionTwo : (c.id === 'faCup2627' ? CUP_FA_DIV2_FALLBACK : []);
  }

  function cupBracketTeamTiers(c) {
    const tiers = new Map();
    const add = (teams, tier, titleKo, titleEn) => {
      const district = !tier;
      const label = isKorean ? (district ? '지역컵' : `${tier}부`) : (district ? 'Dist.' : `T${tier}`);
      const title = isKorean ? titleKo : titleEn;
      for (const team of teams || []) {
        if (team.en && (!tiers.has(team.en) || (tiers.get(team.en).district && !district))) {
          tiers.set(team.en, { label, title, district, tier: Number(tier) || null });
        }
      }
    };
    add(c.bracket?.[0]?.entrants, 1, '슈퍼 리그 오브 말라위', 'Super League of Malawi');
    add(cupDivisionTwoTeams(c), 2, '내셔널 디비전 리그', 'National Division League');
    for (const region of c.regionalQualifiers || []) {
      for (const group of region.groups || []) {
        const tier = group.labelKo?.match(/^(\d+)부\s*·/)?.[1];
        if (tier || group.labelKo?.startsWith('디스트릭트 컵')) {
          add(group.teams, tier, group.labelKo, group.labelEn);
        }
      }
    }
    for (const t of c.confirmedQualifiers || []) {
      if (t.district) add([t], null, '지구 리그', 'District league');
      else if (t.tier) add([t], t.tier, t.tier + '부', 'Tier ' + t.tier);
    }
    return tiers;
  }
  function setCupTab(id) {
    cupTab = id;
    document.querySelectorAll('#cupTabsWrap .cup-tab-btn').forEach(function (b) {
      const on = b.getAttribute('data-cup-tab') === id;
      b.classList.toggle('active', on); b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    document.querySelectorAll('#cupViewContent .cup-panel').forEach(function (p) {
      const on = p.getAttribute('data-cup-panel') === id;
      p.classList.toggle('is-on', on); p.hidden = !on;
    });
    const recordFooter = document.querySelector('#cupViewContent .cup-club-record-footer');
    if (recordFooter) recordFooter.hidden = id === 'about';
    updateSegIndicator(document.getElementById('cupTabsWrap'));
    // 탭을 바꾸면 탭 바 바로 아래 내용 맨 위가 보이도록, 이미 스크롤된 경우에만 올려줍니다.
    const st = document.getElementById('cupTabsSticky');
    if (st) {
      const stuckTop = parseFloat(st.style.top) || 0, r = st.getBoundingClientRect();
      if (r.top <= stuckTop + 1) {
        const panel = document.querySelector('#cupViewContent .cup-panel.is-on');
        if (panel) { const y = panel.getBoundingClientRect().top - r.height - stuckTop - 8; if (y < 0) window.scrollBy(0, y); }
      }
    }
  }
  // 탭 바(.cup-tabs-sticky)만 화면 위에 고정합니다. 위쪽 메뉴가 붙어 있으면 그 아래에 붙습니다.
  function setupCupSticky() {
    const st = document.getElementById('cupTabsSticky');
    if (!st) return;
    let top = 8;
    const nav = document.getElementById('viewToggleFade');
    if (nav && nav.offsetParent !== null && getComputedStyle(nav).position === 'sticky') {
      top = (parseFloat(getComputedStyle(nav).top) || 0) + nav.getBoundingClientRect().height + 8;
    }
    st.style.top = Math.round(top) + 'px';
  }
  window.addEventListener('resize', function () { if (cupMode) setupCupSticky(); });
  function selectCup(id) {
    cupSelectedId = id;
    renderCupView();
  }
  function setCupMode(on) {
    cupMode = !!on;
    document.body.classList.toggle('cup-mode', cupMode);
    const pairs = [['cupToggleMobile', 'cupToggleMobileLbl', '컵대회', 'Cup', '리그', 'League'],
                   ['cupToggleSide', 'cupToggleSideLbl', '컵대회 보기', 'View Cup', '리그 보기', 'View League']];
    pairs.forEach(function (p) {
      const btn = document.getElementById(p[0]), lbl = document.getElementById(p[1]);
      if (!btn || !lbl) return;
      btn.classList.toggle('is-on', cupMode);
      btn.setAttribute('aria-pressed', cupMode ? 'true' : 'false');
      lbl.setAttribute('data-ko', cupMode ? p[4] : p[2]);
      lbl.setAttribute('data-en', cupMode ? p[5] : p[3]);
      lbl.textContent = isKorean ? lbl.getAttribute('data-ko') : lbl.getAttribute('data-en');
    });
  }
  function toggleCupView() {
    if (cupMode) showView('rank'); else showCupView();
    window.scrollTo(0, 0);
  }
  function showCupView() {
    if (currentView === 'match') dismissLinkedFixtureForNavigation();
    chitekoNavigation++;
    restoreStandaloneReport();
    rememberRoundScroll();
    setArchiveMode(false);
    currentView = 'cup';
    document.body.setAttribute('data-view', 'cup');
    ['rankView', 'leagueRankView', 'leagueInfoView', 'squadView', 'playerProfileView', 'roundsView', 'statsView', 'scorersView', 'predictView',
     'venuesView', 'teamCompareView', 'reportView', 'chitekoNewsView', 'nextMatchStrip', 'nextMatchPreviewCard'].forEach(function (id) {
      const el = document.getElementById(id);
      if (el) el.style.display = 'none';
    });
    document.querySelectorAll('#viewToggleWrap .view-toggle-btn').forEach(function (b) { b.classList.remove('active'); });
    const cv = document.getElementById('cupView');
    if (cv) cv.style.display = 'block';
    setCupMode(true);
    renderCupView();
    playViewEnterAnimation(cv);
    renderLeagueLiveTicker(leagueLiveRenderedCache); // 컵 화면에서는 리그 라이브 창을 숨김
    refreshScrollFadeHints();
  }
  function cupEsc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  // Final shootout only: never convert penalty scores into match goals.
  function cupPenaltyScoreHtml(m, ko, compact = true, extraClass = '') {
    if (!m || m.forfeit || m.postponed || m.cancelled || m.canceled ||
        !Number.isSafeInteger(m.homeScore) || m.homeScore < 0 ||
        m.homeScore !== m.awayScore || typeof m.pso !== 'string') return '';
    const match = m.pso.match(/^(\d+)\s*:\s*(\d+)$/);
    if (!match) return '';
    const [h,a] = match.slice(1).map(Number);
    if (![h,a].every(Number.isSafeInteger) || h === a ||
        (m.winnerSide && m.winnerSide !== (h > a ? 'home' : 'away'))) return '';
    const label = compact ? 'PK' : ko ? '승부차기' : 'Penalties';
    const number = (n,win) => '<span class="cup-pk-number'+(win?' is-winner':'')+'">'+n+'</span>';
    return '<span class="cup-pk-score'+(compact?'':' is-detail')+(extraClass?' '+extraClass:'')+'"><span>'+label+'</span>'+number(h,h>a)+'<span aria-hidden="true">:</span>'+number(a,a>h)+'</span>';
  }
  // ── 원화로 보기 토글 ─────────────────────────────────────────────────────────
  // 환산 문구는 항상 HTML에 그려 두고, #cupViewContent 의 .show-krw 클래스로만 보이고 숨깁니다.
  // (재렌더 없이 토글되므로 펼쳐 둔 접기 영역 등이 그대로 유지됩니다.) 선택은 localStorage에 기억합니다.
  let cupShowKrw = false;
  try { cupShowKrw = localStorage.getItem('cupShowKrw') === '1'; } catch (e) {}
  function applyCupKrw() {
    const root = document.getElementById('cupViewContent');
    if (root) root.classList.toggle('show-krw', cupShowKrw);
    const btn = document.getElementById('cupKrwToggle');
    if (btn) {
      btn.classList.toggle('is-on', cupShowKrw);
      btn.setAttribute('aria-checked', cupShowKrw ? 'true' : 'false');
    }
  }
  function toggleCupKrw() {
    cupShowKrw = !cupShowKrw;
    try { localStorage.setItem('cupShowKrw', cupShowKrw ? '1' : '0'); } catch (e) {}
    applyCupKrw();
  }
  // ── 콰차(MWK) → 원화(KRW) 환산 (상금 표시용, 참고값) ─────────────────────────
  // 콰차/달러는 참고 자료의 두 환율, 원/달러는 2026년 11월 중순 기준입니다.
  //   공식 약 1,750 MWK/USD / 비공식 약 4,300 MWK/USD / 원·달러 1,335원
  const CUP_KRW_PER_USD = 1335;
  const CUP_MWK_PER_USD_OFFICIAL = 1750;
  const CUP_MWK_PER_USD_PARALLEL = 4300;
  const CUP_KRW_PER_MWK_OFFICIAL = CUP_KRW_PER_USD / CUP_MWK_PER_USD_OFFICIAL;   // ≈ 0.76
  const CUP_KRW_PER_MWK_PARALLEL = CUP_KRW_PER_USD / CUP_MWK_PER_USD_PARALLEL;   // ≈ 0.31
  // 'K150M', 'K12.3M', 'K200K–300K' 같은 문자열 속 금액을 찾는 정규식 (뒤의 단위 M/K가 있어야 금액으로 봅니다)
  const CUP_MWK_RE = /K?(\d+(?:\.\d+)?)\s?([MK])(?![A-Za-z])/g;
  function cupMwkToNumber(num, unit) { return parseFloat(num) * (unit === 'M' ? 1e6 : 1e3); }
  function cupFormatKrw(n) {
    if (isKorean) {
      if (n >= 1e8) {
        let eok = Math.floor(n / 1e8), man = Math.round((n % 1e8) / 1e4);
        if (man >= 10000) { eok += 1; man = 0; }
        return eok + '억' + (man ? ' ' + man.toLocaleString('en-US') + '만' : '') + '원';
      }
      if (n >= 1e4) {
        const man = n / 1e4;
        return (man >= 100 ? Math.round(man).toLocaleString('en-US') : String(Math.round(man * 10) / 10)) + '만원';
      }
      return Math.round(n).toLocaleString('en-US') + '원';
    }
    if (n >= 1e6) return '₩' + String(Math.round(n / 1e5) / 10) + 'M';
    if (n >= 1e3) return '₩' + String(Math.round(n / 100) / 10) + 'K';
    return '₩' + Math.round(n);
  }
  // 'K200K–300K' 같은 범위는 '15.3만~22.9만원'처럼 앞뒤를 같이 환산합니다.
  function cupKrwOf(text, rate) {
    const vals = [];
    String(text == null ? '' : text).replace(CUP_MWK_RE, function (m, num, unit) { vals.push(cupMwkToNumber(num, unit) * rate); return m; });
    if (!vals.length) return '';
    if (vals.length === 1) return cupFormatKrw(vals[0]);
    const a = cupFormatKrw(vals[0]), b = cupFormatKrw(vals[vals.length - 1]);
    return isKorean ? a.replace(/원$/, '') + '~' + b : a + '–' + b;
  }
  // meta(오른쪽 금액) 아래에 붙는 두 줄짜리 환산 표시
  function cupKrwMetaHtml(meta) {
    const off = cupKrwOf(meta, CUP_KRW_PER_MWK_OFFICIAL);
    if (!off) return '';
    const par = cupKrwOf(meta, CUP_KRW_PER_MWK_PARALLEL);
    const ko = isKorean;
    return '<small class="cup-krw"><span class="cup-krw-line">' + (ko ? '공식환율 ' : 'Official rate ') + '≈ ' + cupEsc(off) + '</span>' +
      '<span class="cup-krw-line cup-krw-alt">' + (ko ? '비공식환율 ' : 'Unofficial rate ') + '≈ ' + cupEsc(par) + '</span></small>';
  }
  // 이름·주석 문장 속 금액(예: 'K2M', 'K466M') 뒤에는 공식 환율 환산만 짧게 붙입니다.
  function cupEscWithKrw(text) {
    return cupEsc(text).replace(CUP_MWK_RE, function (m, num, unit) {
      return m + '<span class="cup-krw-inline">(≈' + cupFormatKrw(cupMwkToNumber(num, unit) * CUP_KRW_PER_MWK_OFFICIAL) + ')</span>';
    });
  }
  // 올해 리그(leagueData)에 없는 컵대회 참가팀의 로고. 리그 팀은 leagueData의 logoSrc를 그대로 씁니다.
  const CUP_EXTRA_LOGO_SRC = {
    'Chimbiya Stars': './fa-chimbiya.webp',
    'Toleza Farm FC': './fa-toleza.webp',
    'Liberty FC': './fa-liberty.webp',
    'Dedza Soccer Saints FC': './fa-dedza.webp',
    'Salima Sparrows FC': './fa-salima.webp',
    'FC Thondwe': './fa-thondwe.webp',
    'Rutrand FC': './fa-rutrand.webp',
    'Chilobwe United FC': './칠롭웨.webp',
    'Embangweni United FC': './엠방웨니.png',
    'Changalume Barracks FC': './창갈루메.webp',
    'Bangwe All Stars FC': './방궤.png',
    'Mighty Tigers FC': './마이티타이거즈.png',
    'Ndirande Stars FC': './은디란데.webp',
    'Namitete Zitha FC': './나미테테.webp',
    'Ntaja United FC': './은타자.webp',
    'FOMO FC': './포모.webp',
    'Extreme FC': './익스트림.webp',
    'Songwe Border United FC': './송궤보더.webp',
    'Mzuzu City Hammers FC': './음주주해머스.webp',
    'Nyasa Big Bullets FC': './빅불렛츠.png',
    'Mighty Wanderers FC': './마이티원더러스.png',
    'Silver Strikers FC': './실버스트라이크즈.png',
    'Blue Eagles FC': './불루이글지.png',
    'Mitundu Baptist FC': './미툰두.png',
    'Chitipa United FC': './치티파.png',
    'Ekhaya FC': './에크하야.png',
    'Masters FC': './마스터즈.png',
    'Red Lions FC': './레드라이온즈.png',
    'Moyale Barracks FC': './모얄레.png',
    'CIVO United FC': './시보.png',
    'Dedza Dynamos FC': './다이너모스.png',
    'MAFCO FC': './마프코.png',
    'Karonga United FC': './카롱가.png',
    'Karonga Pirates FC': './karonga-pirates-v2.webp',
    'Kamuzu Barracks FC': './카무주.png',
    'Creck SC': './크렉.png'
  };
  // 공식 로고가 없는 마삼바는 이니셜이나 임시 배지 없이 정렬 공간만 유지합니다.
  function blankCrestSlot(nameEn, classes) {
    if (!/^Masamba Asiyana(?: FC)?$/i.test(String(nameEn || '').trim())) return '';
    return `<span class="${classes}" aria-hidden="true" style="visibility:hidden"></span>`;
  }

  function cupLogoSrc(nameEn) {
    const t = leagueData.find(function (x) { return x.nameEn === nameEn; });
    if (t && t.logoSrc) return t.logoSrc;
    return CUP_EXTRA_LOGO_SRC[nameEn] ? encodeURI(CUP_EXTRA_LOGO_SRC[nameEn]) : '';
  }
  // 그룹(g.teams + g.clusterExtra)에 cluster · clusterRank · stats 가 있으면 클러스터별 순위표(접이식)를 만듭니다.
  // stats = { p 경기, w 승, d 무, l 패, gf 득점, ga 실점, gd 득실차, pts 승점 }. clusterExtra 는 참가 명단엔 없지만 순위표엔 있는 팀(흐리게 표시).
  function cupClusterTablesHtml(g, ko) {
    const extraSet = new Set((g.clusterExtra || []).map(function (e) { return e.en; }));
    const all = (g.teams || []).concat(g.clusterExtra || []).filter(function (e) { return e && e.cluster && e.stats; });
    if (!all.length) return '';
    const letters = Array.from(new Set(all.map(function (e) { return e.cluster; }))).sort();
    const heads = ko ? ['순위', '팀', '경기', '승', '무', '패', '득점', '실점', '득실', '승점'] : ['#', 'Team', 'P', 'W', 'D', 'L', 'F', 'A', 'GD', 'Pts'];
    const gdText = function (n) { return (n > 0 ? '+' : '') + n; };
    const folds = letters.map(function (L) {
      const rows = all.filter(function (e) { return e.cluster === L; }).sort(function (x, y) { return (x.clusterRank || 99) - (y.clusterRank || 99); });
      const body = rows.map(function (e) {
        const s = e.stats;
        return '<tr' + (extraSet.has(e.en) ? ' class="is-extra"' : '') + '><td>' + (e.clusterRank || '') + '</td><th scope="row">' + cupEsc(ko ? (e.ko || e.en) : e.en) + '</th>' +
          [s.p, s.w, s.d, s.l, s.gf, s.ga].map(function (v) { return '<td>' + v + '</td>'; }).join('') +
          '<td>' + gdText(s.gd) + '</td><td class="cup-cl-pts">' + s.pts + '</td></tr>';
      }).join('');
      return '<details class="cup-fold"><summary><span class="cup-fold-title">' + (ko ? '클러스터 ' + L + ' 순위표' : 'Cluster ' + L + ' table') + '</span>' +
        '<span class="cup-fold-meta">' + rows.length + (ko ? '팀' : ' teams') + '</span>' +
        '<span class="cup-fold-toggle"><span class="is-closed">' + (ko ? '펼쳐보기' : 'Show') + '</span><span class="is-open">' + (ko ? '접기' : 'Hide') + '</span></span></summary>' +
        '<div class="cup-fold-body"><div class="cup-cl-wrap"><table class="cup-cl-table"><thead><tr>' +
        heads.map(function (h) { return '<th scope="col">' + h + '</th>'; }).join('') + '</tr></thead><tbody>' + body + '</tbody></table></div></div></details>';
    }).join('');
    const hasExtra = all.some(function (e) { return extraSet.has(e.en); });
    return '<div class="cup-folds cup-cl-folds">' + folds + '</div>' +
      '<p class="cup-rq-note">' + (ko ? '클러스터 순위표는 NRFA 리그 기준이에요.' : 'Cluster tables follow the NRFA league standings.') +
      (hasExtra ? (ko ? ' 흐리게 표시된 팀은 참가 명단에는 없는 팀이에요.' : ' Greyed-out teams are not on the entry list.') : '') + '</p>';
  }
  function cupTeamHtml(nameEn, nameKoOverride, away, rankHtml = '') {
    const t = leagueData.find(function (x) { return x.nameEn === nameEn; });
    const name = isKorean ? (nameKoOverride || (t && t.nameKo) || nameEn) : nameEn;
    const lsrc = cupLogoSrc(nameEn);
    const logo = lsrc ? '<img src="' + cupEsc(lsrc) + '" alt="">' : '';
    return '<div class="cup-team' + (away ? ' is-away' : '') + '">' + logo + (rankHtml ? '<span class="cup-mmbelwa-team-label"><span class="cup-mmbelwa-team-name">' + cupEsc(name) + '</span>' + rankHtml + '</span>' : '<span>' + cupEsc(name) + '</span>') + '</div>';
  }
  // 컵대회 소개 탭 맨 위: 치주물루가 낀 컵 경기 일정.
  // 카드 모양은 리그 일정/구단정보 경기결과의 "날짜 카드 + 경기 행"(rmd-day / rmd-row)을 그대로 씁니다.
  //  - 날짜(date)·시간(time)이 없으면 "일정 미정", 점수가 들어오면 "스코어 · 종료"로 바뀌고 헤더 오른쪽에 승/무/패 리본이 붙어요.
  //  - 버튼은 내용이 있을 때만 생겨요: 득점(scorersHome/scorersAway) · 하이라이트(highlight: 'URL').
  function cupMyMatchesHtml(c) {
    const ko = isKorean;
    const mine = [];
    (Array.isArray(c.rounds) ? c.rounds : []).forEach(function (r) {
      ((r && r.matches) || []).forEach(function (m) {
        if (!m || !m.home || !m.away) return;
        if (isMyTeamName(m.home, m.homeKo) || isMyTeamName(m.away, m.awayKo)) mine.push({ r: r, m: m });
      });
    });
    const title = '<h3 class="cup-round-title cup-mymatch-title">' + (ko ? '치주물루 경기 일정' : 'Chizumulu fixtures') + '</h3>';
    if (!mine.length) {
      return cupProgressHtml(c, mine) + cupClubRecordHtml(c, ko) + '<section class="cup-mymatch">' + title + '<p class="cup-br-note">' + (ko ? '치주물루의 컵 경기 대진이 나오면 이곳에 표시돼요.' : 'Chizumulu\'s cup fixtures will appear here once the draw is out.') + '</p></section>';
    }
    return cupProgressHtml(c, mine) + cupClubRecordHtml(c, ko) +
      '<section class="cup-mymatch">' + title + '<div class="round-match-list rmd-list cup-mymatch-list">' +
      mine.map(match => cupMatchCardHtml(match, undefined, c)).join('') + '</div></section>';
  }

  function announcedBenchHtml(lineup) {
    if (!lineup || !Array.isArray(lineup.bench) || !lineup.bench.length) return '';
    return `<div class="nmp-sec">
      <div class="nmp-sec-title">
        <span>${isKorean ? '교체 대기 명단' : 'Substitutes'}</span>
        <span class="nmp-sec-sub">${lineup.bench.length}${isKorean ? '명' : ' players'}</span>
      </div>
      <div class="nmp-chips">${lineup.bench.map(p => {
        const sq = nmpLookupPlayer(p);
        const name = isKorean
          ? p.nameKo
          : ((sq && sq.nameEn) || p.nameKo);
        return `<button type="button" class="nmp-chip lineup-squad-link" data-player-number="${cupEsc(p.number)}">${cupEsc(p.number)} · ${cupEsc(name)}</button>`;
      }).join('')}</div>
    </div>`;
  }

  function cupAnnouncedLineup(m, cupId, allowFinished = false) {
    if (!m || typeof announcedMatchLineups === 'undefined') return null;
    if (!['faCup2627','mmbelwaCup'].includes(cupId) || !m.date || m.postponed || m.forfeit || m.cancelled || m.canceled) return null;
    if (!allowFinished && ((m.homeScore != null && m.awayScore != null) || cupWinnerSide(m))) return null;

    const candidates = Object.values(announcedMatchLineups).filter(a =>
      a.competition === cupId &&
      (cupId !== 'mmbelwaCup' || (!!m.id && a.fixtureId === m.id)) &&
      a.date === m.date &&
      a.home === m.home &&
      a.away === m.away &&
      Array.isArray(a.starters) &&
      a.starters.length === 11
    );

    return candidates.length === 1 ? candidates[0] : null;
  }

  function cupAnnouncedLineupHtml(m, cupId, allowFinished = false) {
    return announcedStartingXIHtml(cupAnnouncedLineup(m, cupId, allowFinished));
  }

  function announcedStartingXIHtml(lineup, friendly = false) {
    if (!lineup || !Array.isArray(lineup.starters) || lineup.starters.length !== 11) return '';
    lineup = withResolvedStartingCaptain(lineup);
    const positions = lineup.starters.map(p => p.pos);
    const canField = positions.every(p => PITCH_COORDS[p]) &&
      new Set(positions).size === 11;

    const players = lineup.starters.map(p => {
      const sq = nmpLookupPlayer(p);
      const name = cupEsc(isKorean
        ? p.nameKo
        : ((sq && sq.nameEn) || p.nameKo));

      if (!canField) {
        return `<span class="nmp-chip">${cupEsc(p.number)} · ${name}${p.captain ? ' <i class="nmp-slot-cap">C</i>' : ''}</span>`;
      }

      const [x, y] = PITCH_COORDS[p.pos];
      return `<button type="button" class="nmp-slot lineup-squad-link"
        data-player-number="${cupEsc(p.number)}"
        style="left:${x}%;top:${y}%">
        <span class="nmp-slot-dot">${cupEsc(p.number)}${p.captain ? '<i class="nmp-slot-cap">C</i>' : ''}</span>
        <span class="nmp-slot-name">${name}</span>
      </button>`;
    }).join('');

    return `<div class="nmp-sec is-official-lineup">
      <div class="nmp-sec-title">
        <span>${isKorean ? '선발 라인업' : 'Starting XI'}</span>
        <span class="nmp-lineup-updated-badge">${friendly ? (isKorean ? '선발 확인' : 'Confirmed starters') : (isKorean ? '공식 발표' : 'Official')}</span>
        <span class="nmp-sec-sub">${cupEsc(lineup.formation || '')}</span>
      </div>
      <div class="${canField ? 'nmp-pitch' : 'nmp-chips'}">${players}</div>
      ${friendly ? `<p class="club-comp-note">${isKorean ? '칠룸바전 발표 명단과 동일한 선발 11명 · 이번 친선경기 한정 · 교체 기록 미확인' : 'Same starting XI as the Chilumba announcement · this friendly only · substitutions unconfirmed'}</p>` : announcedBenchHtml(lineup)}
    </div>`;
  }

  function matchCenterEntryLabels(state) {
    if (['finished', 'forfeit', 'result'].includes(state)) return {ko: '상세보기', en: 'Match details'};
    if (['live', 'last-known', 'result-pending', 'pending'].includes(state)) return {ko: '경기 현황', en: 'Match status'};
    if (state === 'postponed' || state === 'date-pending') return {ko: '경기 정보', en: 'Match info'};
    return {ko: '경기 미리보기', en: 'Match preview'};
  }
  function matchCenterEntryText(state, ko = isKorean) {
    const labels = matchCenterEntryLabels(state);
    return ko ? labels.ko : labels.en;
  }

  function resultForfeitFlag(win) {
    return `<span class="rmd-sub-flag ${win ? 'is-win' : 'is-loss'} lbl" data-en="${win ? 'Forfeit Win' : 'Forfeit Loss'}" data-ko="${win ? '몰수승' : '몰수패'}">${isKorean ? (win ? '몰수승' : '몰수패') : (win ? 'Forfeit Win' : 'Forfeit Loss')}</span> `;
  }

  function resultGoalsToggle() {
    return `<button type="button" class="rmd-toggle" aria-expanded="false"><span class="lbl" data-en="Goals" data-ko="득점">${isKorean ? '득점' : 'Goals'}</span><svg viewBox="0 0 24 24" width="14" height="14" fill="none" aria-hidden="true"><path d="M6 9l6 6 6-6" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg></button>`;
  }

  // 구단 경기결과에서만 리그의 배치와 유니폼 색을 사용합니다.
  // 중립 경기의 치주물루 색은 다음 경기 카드와 같이 파랑으로 두고 대진 순서는 유지합니다.
  function clubCupRowAttrs(m, iAmHome, venueType) {
    if (typeof getMatchKitColors !== 'function') return '';
    const side = venueType === 'away' ? 'A' : 'H';
    const kit = getMatchKitColors(iAmHome ? m.away : m.home, side);
    const mine = kit?.mine || (side === 'H' ? MY_TEAM_KIT.home : MY_TEAM_KIT.away);
    const opp = kit?.opp || 'var(--color-text-muted)';
    return ` style="--rk-home:${iAmHome ? mine : opp};--rk-away:${iAmHome ? opp : mine}"`;
  }

  function cupMatchCardHtml({ r, m, teamResults = false }, competition, cup, friendly = false) {
    const ko = isKorean;
    const pad2 = function (n) { return String(n).padStart(2, '0'); };
    const noFc = function (s) { return String(s == null ? '' : s).replace(/\s*FC\s*$/i, '').trim(); };
    const dateLabel = function (dateStr) {
      const p = String(dateStr).split('-').map(Number);
      if (p.length < 3 || p.some(isNaN)) return cupEsc(dateStr);
      const dow = new Date(Date.UTC(p[0], p[1] - 1, p[2])).getUTCDay();
      if (ko) return p[1] + '월 ' + p[2] + '일 (' + ['일', '월', '화', '수', '목', '금', '토'][dow] + ')';
      return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][dow] + ', ' + p[2] + ' ' + ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][p[1] - 1];
    };
    const kstOf = function (m) { // 말라위(CAT, UTC+2) → KST(UTC+9)
      if (!m.date || !m.time) return null;
      const d = String(m.date).split('-').map(Number), t = String(m.time).split(':').map(Number);
      if (d.length < 3 || t.length < 2 || d.concat(t).some(isNaN)) return null;
      const k = new Date(d[0], d[1] - 1, d[2], t[0] + 7, t[1]);
      return { time: pad2(k.getHours()) + ':' + pad2(k.getMinutes()), shifted: k.getDate() !== d[2] };
    };
    const logoOf = function (en, isMine, full) {
      if (isMine) return '<img class="rmd-logo" src="./dd.svg" alt="Chizumulu United FC">';
      const lsrc = cupLogoSrc(en);
      if (lsrc) return '<img class="rmd-logo" src="' + cupEsc(lsrc) + '" alt="' + cupEsc(en) + '">';
      return blankCrestSlot(en, 'rmd-logo cup-logo-fb') || '<span class="rmd-logo cup-logo-fb" aria-hidden="true">' + cupEsc(String(full || en || '?').trim().charAt(0).toUpperCase()) + '</span>';
    };
    const iAmHome = isMyTeamName(m.home, m.homeKo);
    const played = Number.isInteger(m.homeScore) && Number.isInteger(m.awayScore);
    const winner = cupWinnerSide(m), finished = played || !!winner;
    const roundLbl = ko ? (r.labelKo || r.labelEn) : (r.labelEn || r.labelKo);
    const homeName = noFc(ko ? (m.homeKo || m.home) : m.home), awayName = noFc(ko ? (m.awayKo || m.away) : m.away);
    const homeWin = winner === 'home', awayWin = winner === 'away';
    // 포스터에서 가져온 팀 순서는 홈·원정이 확정되기 전까지 사용하지 않습니다.
    const cupId = cup?.id || getSelectedCup()?.id;
    const isMine = iAmHome || isMyTeamName(m.away, m.awayKo);
    const cupVenue = friendly ? m.venueType : cupMyVenueType(cupId === 'faCup2627', m, iAmHome, cupId);
    const haKnown = cupVenue === 'home' || cupVenue === 'away';
    const physicalHome = cupVenue === 'home' ? iAmHome : !iAmHome;
    const venue = ko ? (m.venueKo || m.venueEn) : (m.venueEn || m.venueKo);
    const kst = kstOf(m);
    const seoul = (typeof IS_SEOUL_TZ !== 'undefined') && IS_SEOUL_TZ;

    // 헤더: 라운드가 큰 제목, 날짜가 보조 글씨. 끝난 경기는 오른쪽 리본에 승/무/패
    const sub = cupEsc(competition || (ko ? '컵대회' : 'Cup')) + (m.date && !m.postponed ? ' · ' + dateLabel(m.date) : '');
    let resCls = '', resHtml = '';
    if (finished && (homeWin || awayWin || m.homeScore === m.awayScore)) {
      const myWin = (iAmHome && homeWin) || (!iAmHome && awayWin);
      const res = (!homeWin && !awayWin) ? 'D' : (myWin ? 'W' : 'L');
      resCls = ' rmd-res-' + res.toLowerCase();
      resHtml = '<span class="rmd-day-res">' + (ko ? (res === 'W' ? '승' : (res === 'D' ? '무' : '패')) : res) + '</span>';
    }

    // 가운데: 종료는 "스코어 · 종료 · 스코어", 일정이 없으면 "일정 미정", 있으면 "예정"
    let mid;
    if (played) {
      mid = '<span class="rmd-num rmd-num-home' + (homeWin ? ' is-win' : (awayWin ? ' is-lose' : '')) + '">' + m.homeScore + '</span>' +
        matchStatusBadge('finished', 'rmd-status', ko) +
        '<span class="rmd-num rmd-num-away' + (awayWin ? ' is-win' : (homeWin ? ' is-lose' : '')) + '">' + m.awayScore + '</span>' +
        cupPenaltyScoreHtml(m, ko, true, 'rmd-result-note');
    } else if (winner) {
      mid = '<span class="rmd-num' + (homeWin ? ' is-win' : ' is-lose') + '">' + (ko ? (homeWin ? '승' : '패') : (homeWin ? 'W' : 'L')) + '</span>' + matchStatusBadge('finished', 'rmd-status', ko) + '<span class="rmd-num' + (awayWin ? ' is-win' : ' is-lose') + '">' + (ko ? (awayWin ? '승' : '패') : (awayWin ? 'W' : 'L')) + '</span>';
    } else if (m.postponed) {
      mid = matchStatusBadge('postponed', 'rmd-status', ko);
    } else if (m.date) {
      mid = matchStatusBadge('upcoming', 'rmd-status', ko);
    } else {
      mid = matchStatusBadge('date-pending', 'rmd-status', ko);
    }

    // 버튼은 내용이 있을 때만: 득점 · 하이라이트
    const scorerHtml = function (txt) { return (!txt || txt === '없음') ? '' : '<span class="rmd-sub-ico" aria-hidden="true">' + svgIcon('ball') + '</span>' + renderScorerNamesHtml(txt, ko); };
    const autoGoals = Array.isArray(m.chizumuluScorers)
      ? m.chizumuluScorers.filter(g =>
          g && typeof g.name === 'string' &&
          Number.isSafeInteger(g.count) && g.count > 0)
      : [];
    const autoSc = autoGoals.length
      ? '<span class="rmd-sub-ico" aria-hidden="true">' +
        svgIcon('ball') + '</span>' +
        autoGoals.map(g => cupEsc(g.name) +
          (g.count > 1 ? ' (' + g.count + ')' : '')).join(', ')
      : '';
    const homeSc = played
      ? (scorerHtml(m.scorersHome) || (iAmHome ? autoSc : '')) : '';
    const awaySc = played
      ? (scorerHtml(m.scorersAway) ||
         (isMyTeamName(m.away, m.awayKo) ? autoSc : '')) : '';
    const hasSc = !!(homeSc || awaySc);
    const hlUrl = (m.highlight && /^https?:\/\//i.test(m.highlight)) ? m.highlight : '';
    const roundIndex = cup?.rounds?.indexOf(r) ?? -1;
    const matchIndex = r.matches?.indexOf(m) ?? -1;
    const kickoff = kickoffUTCMillis(m.date, m.time);
    const live = !friendly && !finished && !m.postponed && !m.forfeit && cup && kickoff &&
      (cup.id === 'mmbelwaCup' || liveEngine2Enabled() && cup.id === 'faCup2627') ? cupLiveForFixture(cup.id,m.home,m.away,kickoff) : null;
    const state = finished || live?.ended ? 'finished' : live ? 'live' : matchCompareStatus({...m,kickoffDate:m.date,kickoffTime:m.time},true);
    const labels = matchCenterEntryLabels(state);
    const entry = `class="${teamResults ? 'rmd-act-btn' : 'rmd-btn'} rmd-match-center-btn lbl" data-match-center-entry data-en="${labels.en}" data-ko="${labels.ko}"`;
    let btns = cup && roundIndex >= 0 && matchIndex >= 0 ? `<button type="button" ${entry} data-cup-league-action="info" data-cup-id="${cupEsc(cup.id)}" data-cup-round="${roundIndex}" data-cup-match="${matchIndex}">${ko ? labels.ko : labels.en}</button>` : '';
    if (friendly && played) btns = `<button type="button" ${entry} data-cup-league-action="friendly-info" data-friendly-id="${cupEsc(m.id)}">${ko ? labels.ko : labels.en}</button>`;
    if (hasSc && teamResults) btns = resultGoalsToggle() + btns;
    else if (hasSc) btns += '<button type="button" class="rmd-toggle" aria-expanded="false"><span>' + (ko ? '득점' : 'Goals') + '</span><svg viewBox="0 0 24 24" width="14" height="14" fill="none" aria-hidden="true"><path d="M6 9l6 6 6-6" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg></button>';
    if (hlUrl) btns += '<a class="rmd-act-btn rmd-act-hl" href="' + cupEsc(hlUrl) + '" target="_blank" rel="noopener noreferrer"><svg viewBox="0 0 24 24" width="13" height="13" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg><span>' + (ko ? '하이라이트 보기' : 'Watch Highlights') + '</span></a>';

    const timeHtml = m.time && !m.postponed
      ? '<b class="rmd-t-cat">' + cupEsc(m.time) + '</b>' + (kst ? '<small class="rmd-t-kst">KST ' + kst.time + (kst.shifted ? ' <i>+1</i>' : '') + '</small>' : '')
      : '<b class="rmd-time-none">–</b>';
    const venueTxt = m.postponed ? (ko ? '새 일정 미정' : 'New date TBD') : venue ? cupEsc(venue) : (!m.date ? (ko ? '날짜·시간·장소 발표 대기' : 'Date, time and venue to be announced') : '');

    const lineupHtml = !friendly && isMine && !finished
      ? cupAnnouncedLineupHtml(m, cup?.id || getSelectedCup()?.id) : '';
    const lineupCard = teamResults && lineupHtml
      ? `<details class="is-official-lineup">
          <summary class="lbl" style="cursor:pointer;padding:10px 0;font-weight:600" data-ko="선발 라인업 보기" data-en="View starting XI">${ko ? '선발 라인업 보기' : 'View starting XI'}</summary>
          ${lineupHtml}
        </details>`
      : lineupHtml;
    const kit = teamResults ? clubCupRowAttrs(m, iAmHome, cupVenue) : '';
    const rowClass = 'rmd-row' + (finished ? '' : ' is-scheduled') + (teamResults ? ' rmd-tv' : '') + (kit ? ' rmd-kit-finished' : '');
    const flag = win => teamResults && m.forfeit && (homeWin || awayWin)
      ? '<div class="rmd-team-sub">' + resultForfeitFlag(win) + '</div>' : '';
    return '<section class="rmd-day rmd-cup-card' + resCls + '">' +
      '<div class="rmd-day-head"><span class="rmd-day-title">' + cupEsc(roundLbl) + '</span><span class="rmd-day-week">' + sub + '</span>' + resHtml + '</div>' +
      `<div class="rmd-day-body"><div class="${rowClass}"${kit}>` +
      '<div class="rmd-meta"><div class="rmd-time' + ((seoul && kst) ? ' rmd-kst-only' : '') + '">' + timeHtml + '</div>' +
      '<div class="rmd-venue">' + (venueTxt ? '<span class="rmd-venue-name">' + venueTxt + '</span>' : '') + '</div></div>' +
      '<div class="rmd-team rmd-home' + (homeWin ? ' is-winner' : '') + '"><div class="rmd-team-text"><div class="rmd-team-name"><span>' + cupEsc(homeName) + '</span>' +
        (haKnown && physicalHome ? '<span class="rmd-home-chip">' + (ko ? '홈' : 'HOME') + '</span>' : '') + '</div>' + flag(homeWin) + '</div>' + logoOf(m.home, iAmHome, homeName) + '</div>' +
      '<div class="rmd-mid' + (finished ? '' : ' is-single') + '">' + mid + '</div>' +
      '<div class="rmd-team rmd-away' + (awayWin ? ' is-winner' : '') + '">' + logoOf(m.away, !iAmHome, awayName) + '<div class="rmd-team-text"><div class="rmd-team-name"><span>' + cupEsc(awayName) + '</span>' +
        (haKnown && !physicalHome ? '<span class="rmd-home-chip">' + (ko ? '홈' : 'HOME') + '</span>' : '') + '</div>' + flag(awayWin) + '</div></div>' +
      (btns ? '<div class="rmd-end">' + btns + '</div>' : '') +
      lineupCard +
      (hasSc ? '<div class="rmd-sc rmd-sc-home">' + homeSc + '</div><div class="rmd-sc rmd-sc-away">' + awaySc + '</div>' : '') +
      '</div></div></section>';
  }

  function cupProgressHtml(cup, matches) {
    const ko = isKorean;
    const planned = [...(cup.progressRegionalRounds || []), ...(cup.bracket || [])];
    if (!planned.length && !matches.length) return '';
    const steps = new Map();
    const roundKey = round => round.labelKo || round.labelEn;
    for (const { r } of matches) {
      if (!planned.some(round => round.labelKo && round.labelKo === r.labelKo || round.labelEn && round.labelEn === r.labelEn)) {
        steps.set(roundKey(r), { round: r });
      }
    }
    for (const round of planned) steps.set(roundKey(round), { round });
    for (const { r, m } of matches) {
      const home = isMyTeamName(m.home, m.homeKo);
      const name = home ? m.away : m.home;
      const team = leagueData.find(t => t.nameEn === name);
      const opponent = ko ? (home ? m.awayKo : m.homeKo) || team?.nameKo || name : name;
      const played = Number.isInteger(m.homeScore) && Number.isInteger(m.awayScore);
      const [homePens, awayPens] = /^\d+\s*:\s*\d+$/.test(m.pso || '') ? m.pso.split(':').map(Number) : [0, 0];
      const winner = cupWinnerSide(m);
      const difference = winner ? (winner === 'home' ? 1 : -1) * (home ? 1 : -1) : 0;
      const state = !played && !winner ? 'next' : difference > 0 ? 'won' : difference < 0 ? 'lost' : 'played';
      const score = played ? (home ? `${m.homeScore}–${m.awayScore}` : `${m.awayScore}–${m.homeScore}`) : '';
      const round = planned.find(item => item.labelKo && item.labelKo === r.labelKo || item.labelEn && item.labelEn === r.labelEn) || r;
      Object.assign(steps.get(roundKey(round)), { opponent, state, score, postponed: !!m.postponed, drawPending: !!m.drawPending, penalties: difference && homePens !== awayPens && m.homeScore === m.awayScore });
    }
    const roadmap = [...steps.values()];
    const lastKnown = roadmap.findLastIndex(step => step.state);
    const active = roadmap.find(step => step.state === 'lost') || roadmap.find(step => step.state === 'next') ||
      (roadmap[lastKnown]?.state === 'won' ? roadmap[lastKnown + 1] : null) || roadmap[lastKnown] || roadmap[0];
    const labels = {
      next: ko ? '경기 전' : 'Pre-match', won: ko ? '승리' : 'Won',
      lost: ko ? '패배' : 'Lost', played: ko ? '경기 종료' : 'Played',
      passed: ko ? '통과' : 'Through', future: ko ? '이후 단계' : 'Later round',
      waiting: ko ? '대진 발표 대기' : 'Awaiting the draw'
    };
    const fullLabel = ({ round }) => ko ? round.labelKo || round.labelEn : round.labelEn || round.labelKo;
    const shortLabel = step => {
      const regional = /^지역\s*(\d+)\s*라운드$/.exec(step.round.labelKo || '');
      if (regional) return ko ? '지역 ' + regional[1] + 'R' : 'Regional ' + regional[1] + 'R';
      if (ko && step.round.labelKo === '32강') return '본선 32강';
      return fullLabel(step);
    };
    const status = step => step.postponed ? (ko ? '연기' : 'Postponed') : step.drawPending ? (ko ? '진출 확정 · 대진 발표 대기' : 'Qualified · awaiting draw') : labels[step.state] || labels.waiting;
    const result = step => status(step) + (step.score ? ' · ' + step.score : '') +
      (step.penalties ? (ko ? ' (승부차기)' : ' (pens)') : '');
    return `<section class="cup-progress">
      <h3>${ko ? '치주물루 진출 경로' : 'Chizumulu’s cup run'}</h3>
      <ol class="cup-progress-track">${roadmap.map((step, index) => {
        const state = step.state || (step === active ? 'waiting' : index < lastKnown ? 'passed' : 'future');
        const label = shortLabel(step);
        const marker = state === 'won' || state === 'passed' ? '✓' : state === 'lost' ? '×' : '';
        return `<li data-state="${state}"${step === active ? ' aria-current="step"' : ''} title="${cupEsc(fullLabel(step) + ' · ' + (step.state ? result(step) : labels[state]))}">
          <span class="cup-progress-dot" aria-hidden="true">${marker}</span>
          <span class="cup-progress-label">${cupEsc(label)}</span>
          <span class="sr-only"> · ${cupEsc(step.state ? result(step) : labels[state])}</span></li>`;
      }).join('')}</ol>
      <p class="cup-progress-detail"><b>${cupEsc(fullLabel(active))}</b>
        ${active.opponent ? `<span>vs ${cupEsc(active.opponent)}</span>` : ''}
        <small>${cupEsc(result(active))}</small></p>
    </section>`;
  }
  // 컵 카드의 동작은 컵 소개와 구단 경기 결과 화면에서 함께 사용합니다.
  document.addEventListener('click', function (e) {
    const tg = e.target.closest?.('.rmd-cup-card :is(.rmd-toggle, [data-cup-league-action])');
    if (!tg) return;
    const row = tg.closest('.rmd-row');
    if (!row) return;
    const action = tg.dataset.cupLeagueAction;
    if (!action) {
      tg.setAttribute('aria-expanded', String(row.classList.toggle('is-open')));
      return;
    }
    if (action === 'friendly-info') {
      e.preventDefault();
      const m = clubFriendlyResults().find(item => item.id === tg.dataset.friendlyId);
      if (m) openFriendlyLinkedFixture(m);
      return;
    }
    if (action === 'info') {
      const cup = getDisplayCups().find(c => c.id === tg.dataset.cupId);
      const r = cup?.rounds?.[Number(tg.dataset.cupRound)];
      const m = r?.matches?.[Number(tg.dataset.cupMatch)];
      if (cup && r && m?.home && m?.away) openCupLinkedFixture(cup, r, m);
      return;
    }
  });
  // Shared by the home summary and the on-demand cup bracket.
  function cupRegionalQualifierName(match, ko) {
    if (!match || match.cancelled || match.canceled || match.live ||
        ['live', 'in_play', 'in_progress', 'half_time', 'scheduled', 'upcoming', 'postponed', 'cancelled', 'canceled'].includes(match.status)) return '';
    const side = cupWinnerSide(match);
    if (!side || !chitekoConfirmedCupSide(match[side])) return '';
    const korean = match[side + 'Ko'];
    return ko && chitekoConfirmedCupSide(korean) ? korean : match[side];
  }
  // 말라위(CAT, UTC+2) 현지 시간 → KST(UTC+9): +7시간. 자정을 넘기면 '다음날'/'+1d'를 붙입니다. 날짜·시간이 없으면 ''.
  function cupKstLabel(m, ko) {
    const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(m && m.date || ''), t = /^(\d{1,2}):(\d{2})$/.exec(m && m.time || '');
    if (!d || !t) return '';
    const k = new Date(Date.UTC(+d[1], +d[2] - 1, +d[3], +t[1] + 7, +t[2]));
    const hhmm = String(k.getUTCHours()).padStart(2, '0') + ':' + String(k.getUTCMinutes()).padStart(2, '0');
    return (k.getUTCDate() !== +d[3] ? (ko ? '다음날 ' : '+1d ') : '') + hhmm + ' KST';
  }
  function cupBracketScore(m, side) {
    if (!m) return null;
    if (Number.isInteger(m.homeScore) && Number.isInteger(m.awayScore)) return m[side + 'Score'];
    const winner = cupWinnerSide(m);
    return winner ? (isKorean ? (winner === side ? '승' : '패') : (winner === side ? 'W' : 'L')) : null;
  }
  function cupBracketTeamHtml(tiers, nameEn, nameKo, score, isWin, rankHtml = '', base = null) {
    const ko = isKorean;
    if (!nameEn || nameEn === 'TBD') return '<div class="cup-br-team is-tbd"><span class="cup-br-name">' + (ko ? (nameKo || '미정') : 'TBD') + '</span></div>';
    if (nameEn.includes(' / ')) {
      return '<div class="cup-br-team is-tbd" title="' + cupEsc(ko ? (nameKo || nameEn) : nameEn) + '"><i class="cup-br-dot"></i><span class="cup-br-name">' + (ko ? '앞 경기 승자' : 'Winner TBD') + '</span></div>';
    }
    const team = leagueData.find(t => t.nameEn === nameEn);
    const name = cupEsc(ko ? (nameKo || team?.nameKo || nameEn) : nameEn);
    const lsrc = cupLogoSrc(nameEn);
    const logo = lsrc ? '<img src="' + cupEsc(lsrc) + '" alt="">' : blankCrestSlot(nameEn, 'cup-br-dot') || '<i class="cup-br-dot"></i>';
    const mine = isMyTeamName(nameEn, nameKo) ? ' is-mine' : '';
    const tier = tiers.get(nameEn);
    const badge = tier ? `<span class="cup-br-tier${tier.district ? ' is-district' : ''}" title="${cupEsc(tier.title || tier.label)}">${cupEsc(tier.label)}</span>` : '';
    if (base) {
      const place = cupEsc(ko ? base.ko : base.en);
      const note = base.venueOnly ? (ko ? ' (홈구장)' : ' (venue)') : '';
      return '<div class="cup-br-team' + mine + '">' + logo +
        '<span class="cup-fa-label"><span class="cup-br-name">' + name + '</span>' +
        '<span class="cup-fa-meta">' + badge + '<span>' + place + note + '</span></span></span></div>';
    }
    return '<div class="cup-br-team' + (isWin ? ' is-win' : '') + mine + '">' + logo +
      (rankHtml ? '<span class="cup-mmbelwa-br-label"><span class="cup-br-name" title="' + name + '">' + name + '</span>' + rankHtml + '</span>' : '<span class="cup-br-name" title="' + name + '">' + name + '</span>') + badge +
      (score != null ? '<span class="cup-br-score">' + cupEsc(score) + '</span>' : '') + '</div>';
  }

  // 이전 경기 승자와의 연결은 data.js의 awayWinnerOf를 따릅니다.
  // Mmbelwa: same regional bracket controls, but derive every edge from the actual match IDs.
  function cupMmbelwaDrawHtml(c, tiers, ranks) {
    const ko = isKorean;
    const rounds = c.rounds || [], po1 = rounds.find(r => r.labelEn === 'Play-off Round 1'), po2 = rounds.find(r => r.labelEn === 'Play-off Round 2'), r1 = rounds.find(r => r.labelEn === 'Round 1'), r2 = rounds.find(r => r.labelEn === 'Round 2');
    if (!po1 || !po2 || !r1 || !r2) return '';
    const PW=22.5, X=[0,25.833333,51.666667,77.5], HEAD=58, H=184, STEP=200;
    const ids=new Map(r1.matches.map((m,i)=>[m.id,{m,i}]));
    const feeders=new Map([...po1.matches.map((m,i)=>[m.id,{m,i,playoff:true}]),...ids]);
    const ordered=[], seen=new Set();
    for (const m of r2.matches) for (const ref of [m.homeWinnerOf,m.awayWinnerOf]) {
      if (ids.has(ref) && !seen.has(ref)) { seen.add(ref); ordered.push(ids.get(ref).m); }
    }
    for (const m of r1.matches) if (!seen.has(m.id)) ordered.push(m);
    const y=i=>HEAD+STEP*(i+.5), centers=new Map(ordered.map((m,i)=>[m.id,y(i)]));
    const gameNo=m=>m.id.split('-').pop();
    const team=(m,side)=>{
      const name=m[side], localized=ko?(m[side+'Ko']||name):name;
      const ref=m[side+'WinnerOf'], feeder=feeders.get(ref);
      if (feeder && typeof name==='string' && name.includes(' / ')) {
        const title=ko?(feeder.m.homeKo+' / '+feeder.m.awayKo):(feeder.m.home+' / '+feeder.m.away);
        return '<div class="cup-br-team is-tbd"><i class="cup-br-dot"></i><span class="cup-br-name" title="'+cupEsc(title)+'">'+(feeder.playoff?(ko?'플레이오프 1R 승자':'Play-off R1 winner'):'Game '+(feeder.i+1)+(ko?' 승자':' winner'))+'</span></div>';
      }
      if (typeof name==='string' && name.includes(' / ')) {
        return '<div class="cup-br-team is-tbd"><i class="cup-br-dot"></i><span class="cup-br-name" title="'+cupEsc(localized)+'">'+cupEsc(localized)+'</span></div>';
      }
      return cupBracketTeamHtml(tiers,name,m[side+'Ko'],cupBracketScore(m,side),cupWinnerSide(m)===side,mmbelwaRankHtml(name,ranks,ko,!tiers.has(name)));
    };
    const box=(m,x,cy,playoffLabel='')=>{
      const venue=ko?(m.venueKo||m.venueEn):(m.venueEn||m.venueKo);
      const when=m.postponed?(ko?'연기':'Postponed'):[m.date,m.time,cupKstLabel(m,ko)].filter(Boolean).join(' · ');
      const roundTwoWinner = r2.matches.includes(m) && cupWinnerSide(m);
      const label=playoffLabel||(m.drawPending?(ko?'2R 진출 확정':'Qualified for R2'):roundTwoWinner?(ko?'다음 라운드 진출':'Next round'):'Game '+gameNo(m));
      const meta=when||venue?'<div class="cup-br-meta"><span>'+cupEsc(when||(ko?'일정 미정':'Date TBD'))+'</span><span>'+cupEsc(venue||(ko?'장소 미정':'Venue TBD'))+'</span></div>':'<div class="cup-br-meta is-tbd"><span>'+(ko?'일정·장소 미정':'Date & venue TBD')+'</span></div>';
      return '<div class="cup-br-match cup-rd-box" data-mmbelwa-match="'+cupEsc(m.id)+'" style="left:'+x+'%;top:'+(cy-H/2)+'px;width:'+PW+'%"><div class="cup-mmbelwa-game-no">'+cupEsc(label)+(m.pso?' · '+cupPenaltyScoreHtml(m,ko):'')+'</div>'+team(m,'home')+team(m,'away')+meta+'</div>';
    };
    const h=(x1,x2,cy,attrs='')=>'<i class="cup-rd-l" '+attrs+' style="left:'+x1+'%;top:'+(cy-1)+'px;width:'+(x2-x1)+'%;height:2px"></i>';
    const v=(x,y1,y2)=>'<i class="cup-rd-l" style="left:'+x+'%;top:'+Math.min(y1,y2)+'px;width:2px;height:'+Math.abs(y1-y2)+'px"></i>';
    let html='';
    [po1,po2,r1,r2].forEach((r,i)=>{html+='<div class="cup-br-head cup-rd-head" style="left:'+X[i]+'%;width:'+PW+'%;height:'+HEAD+'px"><b>'+cupEsc(ko?r.labelKo:r.labelEn)+'</b><small>'+r.matches.length+(ko?'경기':' matches')+'</small></div>';});
    const poCenters=new Map(po1.matches.map((m,i)=>[m.id,y(i)]));
    po1.matches.forEach((m,i)=>{html+=box(m,X[0],y(i),ko?po1.labelKo:po1.labelEn);});
    po2.matches.forEach((m,i)=>{
      const ref=[m.homeWinnerOf,m.awayWinnerOf].find(id=>poCenters.has(id));
      const cy=ref?poCenters.get(ref):y(i);
      if(ref)html+=h(X[0]+PW,X[1],cy,'data-mmbelwa-feeder="'+cupEsc(ref)+'" data-mmbelwa-target="'+cupEsc(m.id)+'"');
      html+=box(m,X[1],cy,ko?po2.labelKo:po2.labelEn);
    });
    ordered.forEach((m,i)=>{html+=box(m,X[2],y(i));});
    r2.matches.forEach((m,i)=>{
      const refs=[m.homeWinnerOf,m.awayWinnerOf], ys=refs.map(ref=>centers.get(ref));
      const valid=ys.every(n=>typeof n==='number'), single=m.drawPending?ys.find(n=>typeof n==='number'):undefined, cy=valid?(ys[0]+ys[1])/2:(single??y(i*2));
      if(valid){
        const mid=(X[2]+PW+X[3])/2;
        refs.forEach((ref,j)=>{html+=h(X[2]+PW,mid,ys[j],'data-mmbelwa-feeder="'+cupEsc(ref)+'" data-mmbelwa-target="'+cupEsc(m.id)+'"');});
        html+=v(mid,ys[0],ys[1])+h(mid,X[3],cy);
      } else if(single!==undefined){
        const ref=refs[ys.indexOf(single)];
        html+=h(X[2]+PW,X[3],cy,'data-mmbelwa-feeder="'+cupEsc(ref)+'" data-mmbelwa-target="'+cupEsc(m.id)+'"');
      }
      html+=box(m,X[3],cy);
    });
    const note=ko?'공식 발표 대진을 우선 반영했어요. 치주물루는 지역 2라운드 진출 확정이며 상대·일정·장소는 미정이에요. 다른 미발표 대진도 확정되면 반영해요.':'Officially announced pairings take priority. Chizumulu have qualified for Regional Round 2; opponent, date and venue are TBD. Other unpublished pairings await confirmation.';
    return '<section class="cup-bracket cup-rdraw cup-mmbelwa-bracket"><div class="cup-br-hint" aria-hidden="true"><span>'+(ko?'옆으로 밀어서 다음 라운드 보기':'Swipe sideways to see more rounds')+'</span><i>›</i></div><div class="cup-mmbelwa-top-scroll" role="region" aria-label="'+(ko?'대진표 가로 스크롤':'Bracket horizontal scroll')+'" tabindex="0" hidden><div></div></div><div class="cup-br-scroll"><div class="cup-rd-canvas" style="height:'+(HEAD+STEP*Math.max(ordered.length,po1.matches.length,po2.matches.length)+8)+'px">'+html+'</div></div><p class="cup-br-note">'+cupEsc(note)+'</p></section>';
  }
  function setupMmbelwaTopScroll(root) {
    if (root._mmbelwaScrollObserver) root._mmbelwaScrollObserver.disconnect();
    root._mmbelwaScrollObserver = null;
    const section=root.querySelector('.cup-mmbelwa-bracket');
    if (!section) return;
    const top=section.querySelector('.cup-mmbelwa-top-scroll'), bottom=section.querySelector('.cup-br-scroll'), canvas=section.querySelector('.cup-rd-canvas');
    if (!top || !bottom || !canvas) return;
    const sync=()=> {
      if (!bottom.clientWidth) return;
      top.hidden=bottom.scrollWidth<=bottom.clientWidth+1;
      top.firstElementChild.style.width=bottom.scrollWidth+'px';
      top.scrollLeft=bottom.scrollLeft;
    };
    top.addEventListener('scroll',()=>{if(Math.abs(bottom.scrollLeft-top.scrollLeft)>1)bottom.scrollLeft=top.scrollLeft;});
    bottom.addEventListener('scroll',()=>{if(Math.abs(top.scrollLeft-bottom.scrollLeft)>1)top.scrollLeft=bottom.scrollLeft;});
    if (typeof ResizeObserver==='function') {
      root._mmbelwaScrollObserver=new ResizeObserver(sync);
      root._mmbelwaScrollObserver.observe(bottom);
      root._mmbelwaScrollObserver.observe(canvas);
    }
    sync();
  }
  function cupRegionalDrawHtml(c, tiers) {
    const ko = isKorean;
    const byLabel = function (labelKo) { return (c.rounds || []).find(function (r) { return r && r.labelKo === labelKo; }); };
    const po1 = byLabel('플레이오프 1라운드'), po2 = byLabel('플레이오프 2라운드'), r1 = byLabel('지역 1라운드'), r2 = byLabel('지역 2라운드');
    if (!po1 || !po2 || !r1 || (po1.matches || []).length < 1 || (po2.matches || []).length < 3 || (r1.matches || []).length < 8) return '';
    const PW = 22, PG = 4, HEAD = 56, M = 72, META = 46, MH = M + META, S = 140; // 가로는 % (열 너비 22% + 간격 4%) → 화면 폭에 맞춰 늘고 줄어요. 세로는 px
    const yR1 = function (i) { return HEAD + S * (i + 0.5); };
    const row = (nameEn, nameKo, score, isWin) => cupBracketTeamHtml(tiers, nameEn, nameKo, score, isWin);
    const MON_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const DOW_KO = ['일', '월', '화', '수', '목', '금', '토'], DOW_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const dateLabel = function (m) {
      const mt = /^(\d{4})-(\d{2})-(\d{2})$/.exec(m.date || '');
      if (!mt) return m.date ? cupEsc(m.date) : '';
      const dow = new Date(Date.UTC(+mt[1], +mt[2] - 1, +mt[3])).getUTCDay();
      return ko ? (+mt[2]) + '/' + (+mt[3]) + '(' + DOW_KO[dow] + ')' : MON_EN[+mt[2] - 1] + ' ' + (+mt[3]) + ' (' + DOW_EN[dow] + ')';
    };
    const kstLabel = function (m) { return cupKstLabel(m, ko); };
    // 일정·구장 영역. 첫 줄: 날짜·현지 시간(왼쪽) / KST 시간(오른쪽), 둘째 줄: 구장. 발표 전이면 '미정'으로 자리만 잡아 둡니다.
    const metaHtml = function (m) {
      const venue = ko ? (m.venueKo || m.venueEn) : (m.venueEn || m.venueKo);
      const when = m.postponed ? (ko ? '연기' : 'Postponed') : [dateLabel(m), m.time ? cupEsc(m.time) : ''].filter(Boolean).join(' ');
      const kst = m.postponed ? '' : kstLabel(m);
      const penalty = cupPenaltyScoreHtml(m, ko);
      if (!when && !venue && !penalty) return '<div class="cup-br-meta is-tbd"><span>' + (ko ? '일정·장소 미정' : 'Date & venue TBD') + '</span></div>';
      return '<div class="cup-br-meta">' +
        '<div class="cup-br-meta-row">' +
          (when ? '<span class="cup-br-when" title="' + (ko ? '현지(말라위) 시간' : 'Local time (Malawi)') + '">' + when + '</span>' : '<span class="cup-br-when is-tbd">' + (ko ? '일정 미정' : 'Date TBD') + '</span>') +
          (kst ? '<span class="cup-br-kst" title="' + (ko ? '한국 시간' : 'Korea Standard Time') + '">' + cupEsc(kst) + '</span>' : '') +
        '</div>' +
        '<div class="cup-br-meta-row">' +
          (venue ? '<span class="cup-br-venue" title="' + cupEsc(venue) + '">' + cupEsc(venue) + '</span>' : '<span class="cup-br-venue is-tbd">' + (ko ? '장소 미정' : 'Venue TBD') + '</span>') + penalty +
        '</div></div>';
    };
    const box = function (m, x, yc) {
      const w = cupWinnerSide(m);
      return '<div class="cup-br-match cup-rd-box" style="left:' + x + '%;top:' + (yc - MH / 2) + 'px;width:' + PW + '%">' +
        row(m.home, m.homeKo, cupBracketScore(m, 'home'), w === 'home') + row(m.away, m.awayKo, cupBracketScore(m, 'away'), w === 'away') + metaHtml(m) + '</div>';
    };
    const hl = function (x1, x2, y) { return '<i class="cup-rd-l" style="left:' + x1 + '%;top:' + (y - 1) + 'px;width:' + (x2 - x1) + '%;height:2px"></i>'; };
    const x1 = 0, x2 = PW + PG, x3 = 2 * (PW + PG), x4 = 3 * (PW + PG);
    let out = '';
    // 열 제목
    [[x1, po1], [x2, po2], [x3, r1]].forEach(function ([left, round]) {
      const count = round.matches.length;
      out += '<div class="cup-br-head cup-rd-head" style="left:' + left + '%;width:' + PW + '%;height:' + HEAD + 'px"><b>' + cupEsc(ko ? round.labelKo : round.labelEn) + '</b><small>' + count + (ko ? '경기' : (count === 1 ? ' match' : ' matches')) + '</small></div>';
    });
    // Regional quarter-finals: pair first-round rows by the confirmed winner links.
    out += '<div class="cup-br-head cup-rd-head" style="left:' + x4 + '%;width:' + PW + '%;height:' + HEAD + 'px"><b>' + (ko ? '지역 2라운드' : 'Regional Round 2') + '</b><small>' + (r2?.matches?.length ? r2.matches.length + (ko ? '경기' : ' matches') : (ko ? '대진 미정' : 'Draw TBD')) + '</small></div>';
    // 플레이오프 승자를 받는 경기를 위에 모으고, 각 연결 경기를 같은 높이에 배치합니다.
    const r1ById = new Map(r1.matches.map(m => [m.id, m]));
    const paired = (r2?.matches || []).flatMap(m => [r1ById.get(m.homeWinnerOf), r1ById.get(m.awayWinnerOf)]).filter(Boolean);
    const regionalRows = paired.length === r1.matches.length && new Set(paired).size === paired.length ? paired : [...r1.matches].sort((a, b) => Number(Boolean(b.awayWinnerOf)) - Number(Boolean(a.awayWinnerOf)));
    const r1Heights = new Map();
    const feederHeights = new Map();
    regionalRows.forEach(function (match, i) {
      const y = yR1(i);
      if (match.awayWinnerOf) feederHeights.set(match.awayWinnerOf, y);
      if (match.id) r1Heights.set(match.id, y);
      out += box(match, x3, y);
    });
    [[po2, x2, x3], [po1, x1, x2]].forEach(function ([round, left, nextLeft]) {
      round.matches.forEach(function (match, i) {
        const targetY = feederHeights.get(match.id);
        const y = targetY ?? yR1(i);
        if (match.awayWinnerOf) feederHeights.set(match.awayWinnerOf, y);
        out += box(match, left, y);
        if (targetY !== undefined) out += hl(left + PW, nextLeft, y);
      });
    });
    for (let k = 0; k < 4; k++) {
      const match = r2?.matches?.[k];
      const yh = r1Heights.get(match?.homeWinnerOf), ya = r1Heights.get(match?.awayWinnerOf);
      const linked = Number.isFinite(yh) && Number.isFinite(ya);
      const ym = linked ? (yh + ya) / 2 : (yR1(2 * k) + yR1(2 * k + 1)) / 2;
      if (match) {
        out += box(match, x4, ym);
        if (linked) {
          const mid = x3 + PW + PG / 2;
          out += hl(x3 + PW, mid, yh) + hl(x3 + PW, mid, ya) + hl(mid, x4, ym);
          out += '<i class="cup-rd-l" style="left:' + mid + '%;top:' + Math.min(yh, ya) + 'px;width:2px;height:' + Math.abs(yh - ya) + 'px"></i>';
        }
      } else out += '<div class="cup-br-match cup-rd-box is-empty" style="left:' + x4 + '%;top:' + (ym - M / 2) + 'px;width:' + PW + '%">' + row(null) + row(null) + '</div>';
    }
    const ch = HEAD + S * 8 + 8;
    return '<section class="cup-bracket cup-rdraw">' + '<div class="cup-br-hint" aria-hidden="true"><span>' + (ko ? '옆으로 밀어서 다음 라운드 보기' : 'Swipe sideways to see more rounds') + '</span><i>›</i></div>' +
      '<div class="cup-br-scroll"><div class="cup-rd-canvas" style="height:' + ch + 'px">' + out + '</div></div>' +
      '<p class="cup-br-note">' + (ko ? '한 경기에서 지면 탈락하는 토너먼트예요. 지역 2라운드 대진은 발표된 승자 연결을 따릅니다. 각 경기 카드 아래에 날짜·시간·장소가 표시되고, 미확정 정보는 ‘미정’으로 보여요.' : 'This is a knockout: lose once and you are out. Regional Round 2 follows the announced winner links. Each match card shows its date, time and venue; unconfirmed details read “TBD”.') + '</p></section>';
  }
  function setCupRegionalView(v) {
    cupRegionalView = v === 'table' ? 'table' : 'bracket';
    document.querySelectorAll('#cupViewContent .cup-view-toggle button').forEach(function (b) {
      const on = b.getAttribute('data-v') === cupRegionalView;
      b.classList.toggle('is-on', on); b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    document.querySelectorAll('#cupViewContent .cup-rview').forEach(function (p) {
      p.hidden = p.getAttribute('data-rview') !== cupRegionalView;
    });
  }
  // A list of entrants is not a draw. Only completed northern ties and
  // verified qualifiers from the other regions can fill regional places.
  function faClubBase(c, name) {
    const regional = c.qualifierBases?.[name];
    if (regional) return { ko: regional[0], en: regional[1], venueOnly: !!regional[2] };
    if (typeof topFlightVenueData === 'undefined') return null;
    const club = topFlightVenueData.clubs.find(t => t.nameEn === name);
    const place = topFlightVenueData.locations[club?.baseLocationId];
    if (!place) return null;
    const area = place.district || place.locality;
    return { ko: place.region.ko + ' · ' + area.ko,
      en: place.region.en.replace(/ Region$/, '') + ' · ' + area.en + (place.district ? ' District' : ' City') };
  }
  // Use the FA Cup qualifying zone, never the administrative region or venue.
  function faAssociation(team, ko) {
    if (team.tier === 1) return '';
    const zone = team.subKo?.split(' · ')[0];
    const labels = { 북부: 'Northern FA', 중부: 'Central FA', 남부: 'Southern FA', 동부: 'Eastern FA' };
    return Object.hasOwn(labels, zone) ? (ko ? zone + '협회' : labels[zone]) : '';
  }
  function faNationalField(c, tiers) {
    if (c.id !== 'faCup2627') return null;
    const first = c.bracket[0], total = 2 * first.count;
    const seeds = new Map(c.firstHalfSeeds.map((s, i) => [s.team, i + 1]));
    const teams = new Map();
    const add = t => {
      if (chitekoConfirmedCupSide(t.en) && !teams.has(t.en)) {
        teams.set(t.en, { ...t, base: faClubBase(c, t.en), seed: seeds.get(t.en), mine: isMyTeamName(t.en, t.ko) });
      }
    };
    for (const team of first.entrants) add({ ...team, tier: 1 });
    const finals = c.rounds.find(r => r.labelKo === '지역 2라운드');
    for (const m of finals?.matches || []) {
      if (!/^north-r2-[1-4]$/.test(m?.id)) continue;
      const en = cupRegionalQualifierName(m, false);
      if (!en) continue;
      const place = c.northLocations?.[en];
      add({ en, ko: cupRegionalQualifierName(m, true), tier: tiers.get(en)?.tier,
        subKo: place ? '북부 · ' + place[0] : '북부', subEn: place ? 'North · ' + place[1] : 'North' });
    }
    for (const t of c.confirmedQualifiers || []) add(t);
    const clubs = [...teams.values()].sort((a, b) => (a.tier || 99) - (b.tier || 99) || (a.seed || 99) - (b.seed || 99));
    const drawn = c.rounds.some(r => (r.labelKo === first.labelKo || r.labelEn === first.labelEn) &&
      r.matches?.some(m => chitekoConfirmedCupSide(m?.home) && chitekoConfirmedCupSide(m?.away)));
    const pending = total - clubs.length;
    const mine = clubs.find(t => t.mine);
    return { clubs, total, pending, drawn, mine, seeds: seeds.size };
  }
  function faFieldStatus(field, ko) {
    const { clubs, pending, total } = field;
    return (ko ? total + '강 진출 ' + clubs.length + '팀 확정' : clubs.length + ' of ' + total + ' teams confirmed') +
      (pending ? (ko ? ' · 미확정 ' + pending + '자리' : ' · ' + pending + (pending === 1 ? ' place pending' : ' places pending')) : '');
  }
  // FA Cup Teams only. League snapshot: rank, W/D/L, GF/GA, form, date, source.
  function faLeagueComparison(field, ko) {
    const records = {
      'Nyasa Big Bullets FC': [1,15,8,1,35,12,"WDWWD","12.28","EveryLeague"],
      'Silver Strikers FC': [2,13,8,3,36,17,"WDWWD","12.28","EveryLeague"],
      'Mighty Wanderers FC': [3,12,7,5,38,18,"LDLWL","12.28","EveryLeague"],
      'Blue Eagles FC': [4,13,3,8,35,27,"LLWDW","12.28","EveryLeague"],
      'Ekhaya FC': [5,9,9,6,25,19,"DWWWD","12.28","EveryLeague"],
      'Mitundu Baptist FC': [6,7,11,6,21,22,"WDDLD","12.28","EveryLeague"],
      'Chitipa United FC': [7,8,7,9,15,24,"WDDLD","12.28","EveryLeague"],
      'Masters FC': [8,8,6,10,27,29,"LLDLW","12.28","EveryLeague"],
      'CIVO United FC': [9,8,6,10,16,19,"DDLWW","12.28","EveryLeague"],
      'Red Lions FC': [10,7,8,9,19,21,"WWDLL","12.28","EveryLeague"],
      'Moyale Barracks FC': [11,6,9,9,25,30,"LDDLL","12.28","EveryLeague"],
      'MAFCO FC': [12,7,6,11,22,30,"WDWDW","12.28","EveryLeague"],
      'Creck SC': [13,6,7,11,20,25,"LWDWD","12.28","EveryLeague"],
      'Dedza Dynamos FC': [14,5,9,10,18,30,"LLLDW","12.28","EveryLeague"],
      'Kamuzu Barracks FC': [15,5,6,13,21,32,"DWLLL","12.28","EveryLeague"],
      'Karonga United FC': [16,4,8,12,20,38,"DLLDL","12.28","EveryLeague"],
      'Songwe Border United FC': [1,12,2,4,29,16,"DLWWL","12.28","EveryLeague"],
      'Extreme FC': [2,10,4,4,26,18,"DLWDW","12.28","EveryLeague"],
      'Mzuzu City Hammers FC': [3,9,6,3,24,14,"DDWDW","12.28","EveryLeague"],
      'FOMO FC': [4,8,7,3,22,12,"WWDWW","12.28","EveryLeague"],
      'Chilobwe United FC': [5,7,4,7,25,20,"LWLLW","12.28","EveryLeague"],
      'Embangweni United FC': [6,7,4,6,20,22,"WLDLD","12.28","EveryLeague"],
      'Ntaja United FC': [7,6,6,6,18,19,"WDWDL","12.28","EveryLeague"],
      'Liberty FC': [3,16,3,5,49,21,"WWWWW","12.28","EveryLeague"],
      'FC Thondwe': [6,11,6,7,37,30,"LLWLW","12.28","EveryLeague"],
      'Chizumulu United FC': [3,10,4,5,31,10,"DLWWL","12.28","EveryLeague"],
      'Chimbiya Stars': [1,10,5,0,26,7,null,"11.03","Wa Mpira"],
      'Rutrand FC': [1,14,2,3,38,20,null,"11.23","Malawi24 + Malawi Voice *"],
      'Toleza Farm FC': [8,7,4,8,22,24,"LWDWL","12.29","Chanco Radio"],
      'Salima Sparrows FC': [1,9,0,2,null,null,null,"10.26","Wa Mpira"],
      'Ntaja Rangers': [3,10,4,6,32,20,"WWDWD","12.29","Chanco Radio"],
      'Mpulula Stars': [2,10,5,1,30,15,"WWWLD","12.29","Chanco Radio *"]
    };
    const tr = (kr, en) => ko ? kr : en;
    const pct = p => (100 * p).toFixed(1) + '%';
    const stats = team => {
      const [rank,w,d,l,gf,ga,form,date,source] = records[team.en] || [];
      const n = w + d + l;
      const goals = Number.isFinite(gf) && Number.isFinite(ga);
      const gd = goals ? gf - ga : null;
      // Shrink league performance towards the tier average by eight matches.
      const strength = n ? ((3*w+d)/n - 1.35 + (goals ? gd/n : 0)) * n/(n+8) / 2 : 0;
      return { rank,w,d,l,gf,ga,form,date,source,n,goals,gd,strength };
    };
    const mine = stats(field.mine);
    const candidates = field.pending === 1 ? [
      { en:'Ntaja Rangers', ko:'은타자 레인저스', tier:3, subKo:'동부' },
      { en:'Mpulula Stars', ko:'음풀루라 스타즈', tier:4, subKo:'동부' }
    ] : [];
    // Independent Poisson goals. Split a drawn match equally in the shootout.
    function odds(team) {
      const opp = stats(team);
      const diff = mine.strength - opp.strength + 0.55 * ((team.tier || 4) - 3);
      const share = 1/(1+Math.exp(-diff));
      const a = 2.4 * share, b = 2.4 - a;
      let win = 0, draw = 0, below = 0;
      let x = Math.exp(-a), y = Math.exp(-b);
      for (let i = 0; i < 24; i++) {
        win += x * below;
        draw += x * y;
        below += y;
        x *= a/(i+1);
        y *= b/(i+1);
      }
      return { win, draw, advance:win+draw/2 };
    }
    const name = t => cupEsc(ko ? t.ko || t.en : t.en);
    function details(t, card) {
      const r = stats(t), p = odds(t);
      const form = r.form ? [...r.form].map(v => ko ? ({W:'승',D:'무',L:'패'})[v] : v).join(' ') : '—';
      const rates = s => [
        s.n ? pct(s.w/s.n) : '—',
        s.goals ? (s.gf/s.n).toFixed(2) : '—',
        s.goals ? (s.ga/s.n).toFixed(2) : '—'
      ];
      const self = rates(mine), other = rates(r);
      const summary = r.n ? tr(r.rank+'위 · '+(3*r.w+r.d)+'점', '#'+r.rank+' · '+(3*r.w+r.d)+' pts') : tr('기록 미확인','No record');
      const record = r.n ? tr(r.n+'경기 · '+r.w+'승 '+r.d+'무 '+r.l+'패',r.n+' played · W/D/L '+[r.w,r.d,r.l].join('/')) : '';
      const goals = r.goals ? tr('득점 '+r.gf+' · 실점 '+r.ga+' · 득실 ','GF '+r.gf+' · GA '+r.ga+' · GD ')+(r.gd>0?'+':'')+r.gd : tr('득실 미확인','Goals unavailable');
      const labels = ko ? ['승률','경기당 득점','경기당 실점'] : ['Win rate','Goals / game','Against / game'];
      const diff = r.goals ? tr('득실 ', 'GD ')+(r.gd>0?'+':'')+r.gd : tr('득실 미확인','GD —');
      return '<details class="fa-club"><summary>'+
        '<span class="fa-identity">'+card+'<span class="fa-chevron" aria-hidden="true"></span></span>'+
        '<span class="fa-line"><span>'+summary+'</span><b class="fa-chance">'+
          (t.mine ? tr('치유 기록', 'Our record') : tr('치유 승 ','CU win ')+pct(p.win))+'</b></span>'+
        (r.n ? '<span class="fa-line fa-record"><span>'+record+'</span><span>'+diff+'</span></span>' : '')+
        '</summary><div class="fa-comparison">'+goals+
        '<br>'+tr('최근 5경기 ','Last five ')+form+
        '<table style="width:100%;font-size:inherit;text-align:right"><thead><tr><th>'+tr('리그','League')+'</th><th>'+tr('치유','CU')+'</th>'+(t.mine?'':'<th>'+tr('상대','Rival')+'</th>')+'</tr></thead><tbody>'+
        labels.map((label,i)=>'<tr><th>'+label+'</th><td>'+self[i]+'</td>'+(t.mine?'':'<td>'+other[i]+'</td>')+'</tr>').join('')+'</tbody></table>'+
        (t.mine?'':'<b>'+tr('90분 승 / 무 / 패','90 min W/D/L')+'</b><br>'+[p.win,p.draw,1-p.win-p.draw].map(pct).join(' / ')+
        '<br><b>'+tr('치유 16강 진출 ','CU to R16 ')+pct(p.advance)+'</b>')+
        (!r.goals?'<br>'+tr('자료 부족 · 낮은 신뢰도','Limited data · low confidence'):'')+
        '<br><small>'+(r.date ? '2026.'+r.date+' · '+r.source : tr('12.29 확인 · 미집계','Dec 29 · unavailable'))+'</small></div></details>';
    }
    const unseeded = 16/24/23;
    const base = field.clubs.reduce((sum,t)=>t.mine ? sum : sum+odds(t).advance*(t.seed ? 1/24 : unseeded),0);
    const scenarios = candidates.map(t=>base+unseeded*odds(t).advance);
    const overall = scenarios.length ? (scenarios[0]+scenarios[1])/2 : base;
    const show = !field.drawn && field.seeds===8 && field.total===32 && [0,1].includes(field.pending);
    const header = '<section class="fa-forecast">'+
      (show ? '<h3>'+tr('치유 16강 진출 예상','CU to the last 16')+'<strong>'+pct(overall)+'</strong></h3>' : '')+
      '<p>'+tr('승리는 90분 기준, 진출은 승부차기 포함이에요.','Wins cover 90 minutes. Advancement includes penalties.')+'</p>'+
      '<details><summary>'+tr('예측 가정과 기록 기준','Model and data notes')+'</summary><p>'+
      tr('참고용 추정치로 실제 결과로 검증되지 않았어요. 중립 경기에서 총 2.4골, 승부차기 50%를 가정해요. 경기당 승점에서 1.35를 뺀 값과 경기당 득실차의 평균에 경기 수/(경기 수+8)을 곱해요. 디비전마다 0.55를 보정한 전력 차를 로지스틱 함수로 득점 비중으로 바꾸고 포아송 분포로 계산해요. 지구 리그는 4부로 가정하고 누락된 전력 요소는 0으로 둬요.',
      'Illustrative, unvalidated neutral model. Average points per game minus 1.35 and goal difference per game, scaled by games/(games+8). Add 0.55 per tier to the rating gap, apply logistic shares of 2.4 Poisson goals. Shootouts 50/50. District treated as tier 4, missing components zero.')+
      (show ? tr(' 전년도 방식 가정 시 시드별 1/24, 비시드별 16/24/23로 가중해요.',' Assumed draw weights per seed 1/24, per non-seed 16/24/23.') : '')+
      '</p><p>'+tr('리그별 집계일이 달라요. Chanco는 조회일 기준, *는 매체 간 기록 차이, —는 미확인이에요. 최근 5경기는 출처 표기 순서예요.','Dates vary. Chanco uses retrieval date. * disputed data, — unavailable. Form in source order.')+'</p></details></section>';
    const pending = !field.drawn && candidates.length ? '<section class="cup-info cup-rq"><h3 class="cup-round-title">'+tr('마지막 한 자리 · 후보별 시나리오','Final slot · scenarios')+'</h3><p>'+
      tr('두 팀에 각각 50%를 적용했어요. 후보별 전체 진출 예상은 ','Equal weighting. Overall CU advancement if each qualifies ') +
      candidates.map((t,i)=>name(t)+' '+pct(scenarios[i])).join(' · ')+'</p><div class="cup-rq-grid">'+
      candidates.map(t=>details(t,'<span class="cup-rq-tname"><b>'+name(t)+' · '+tr(t.tier+'부','Tier '+t.tier)+'</b><small>'+faAssociation(t, ko)+'</small></span>')).join('')+'</div></section>' : '';
    return { header, pending, details };
  }

  function faDrawOddsHtml(field, ko) {
    const { clubs, pending, total, seeds, mine, drawn } = field;
    if (drawn || !mine || mine.seed || pending < 0 || seeds !== 8 || total !== 32) return '';
    const pool = total - seeds;
    // Per opponent: a seed draws us with probability 1/pool. Otherwise we
    // survive the seed draw and meet one of the other unseeded clubs uniformly.
    const unseeded = (pool - seeds) / pool / (pool - 1);
    const groups = new Map();
    const add = (tier, probability) => groups.set(tier, (groups.get(tier) || 0) + probability);
    for (const club of clubs) {
      if (!club.mine) add(club.district ? 'district' : club.tier, club.seed ? 1 / pool : unseeded);
    }
    if (pending) add('pending', pending * unseeded);
    const stats = [...groups].map(([tier, chance]) => {
      const label = tier === 'pending' ? (ko ? '미확정 ' + pending + '자리' : pending + ' pending') :
        tier === 'district' ? (ko ? '지구 리그' : 'District league') :
        tier ? (ko ? tier + '부' : 'Tier ' + tier) : (ko ? '소속 미확인' : 'Tier unknown');
      return '<div><dt>' + label + '</dt><dd>' + (chance * 100).toFixed(2) + '%</dd></div>';
    }).join('');
    return '<section class="cup-fa-odds"><h4>' + (ko ? '치유의 32강 상대 확률' : 'Chizumulu’s round of 32 opponent') +
      '</h4><dl>' + stats + '</dl><p class="cup-br-note">' +
      (ko ? '2025 FDH 뱅크컵과 같은 추첨 방식을 가정한 추정치예요.' : 'Estimates assume the 2025 FDH Bank Cup draw procedure.') +
      (pending ? (ko ? ' 남은 자리는 리그별 확률에 포함하지 않았어요.' : ' Pending places are separate from the tier totals.') : '') +
      '</p></section>';
  }
  function faBeforeDrawHtml(c, field, tiers, ko) {
    const stages = c.bracket.map(r => '<div class="cup-br-head"><b>' + cupEsc(ko ? r.labelKo : r.labelEn) +
      '</b><small>' + cupEsc(ko ? r.dateKo : r.dateEn) + '</small></div>').join('');
    const list = field.clubs.map(t => cupBracketTeamHtml(tiers, t.en, t.ko, null, false, '', t.base)).join('');
    return '<section class="cup-bracket cup-fa-field"><div class="cup-fa-stages">' + stages + '</div>' +
      faDrawOddsHtml(field, ko) + '<h3 class="cup-round-title">' + faFieldStatus(field, ko) + '</h3>' +
      '<p class="cup-br-note">' + (ko ? '추첨 대기 중이에요. 아래는 소속 리그별 진출팀 명단이에요.' : 'Draw pending. Qualified clubs are grouped by tier.') +
      '</p><div class="cup-fa-clubs">' + list + '</div></section>';
  }
  function cupBracketHtml(c, tiers, field) {
    if (field && !field.drawn) return faBeforeDrawHtml(c, field, tiers, isKorean);
    const mmbelwa = c.id === 'mmbelwaCup';
    // Display-only main draw skeleton: no invented fixtures, teams or dates.
    const defs = mmbelwa && !c.bracket?.length ? [
      { labelKo: '본선 16강', labelEn: 'Round of 16', count: 8 },
      { labelKo: '본선 8강', labelEn: 'Quarter-finals', count: 4 },
      { labelKo: '본선 4강', labelEn: 'Semi-finals', count: 2 },
      { labelKo: '본선 결승', labelEn: 'Final', count: 1 }
    ] : c.bracket;
    if (!Array.isArray(defs) || !defs.length) return '';
    const ko = isKorean;
    const found = function (def) {
      return (c.rounds || []).find(function (r) { return r && (r.labelKo === def.labelKo || r.labelEn === def.labelEn); });
    };
    const winnerSide = m => ({home: 'h', away: 'a'})[cupWinnerSide(m)] || '';
    const row = (nameEn, nameKo, score, isWin) => cupBracketTeamHtml(tiers, nameEn, nameKo, score, isWin);
    let cols = '';
    defs.forEach(function (def, di) {
      const r = found(def), ms = (r && r.matches) || [];
      let cells = '';
      for (let i = 0; i < def.count; i++) {
        const m = ms[i], w = winnerSide(m);
        cells += '<div class="cup-br-cell"><div class="cup-br-match' + (def.count === 1 ? ' is-final' : '') + '">' +
          row(m && m.home, m && m.homeKo, cupBracketScore(m, 'home'), w === 'h') +
          row(m && m.away, m && m.awayKo, cupBracketScore(m, 'away'), w === 'a') + '</div></div>';
      }
      cols += '<div class="cup-br-col' + (di === defs.length - 1 ? ' is-last' : '') + '"><div class="cup-br-head"><b>' + cupEsc(ko ? def.labelKo : def.labelEn) +
        '</b><small>' + cupEsc((ko ? def.dateKo : def.dateEn) || (mmbelwa ? (ko ? '일정 미정' : 'Date TBD') : '')) + '</small></div><div class="cup-br-cells">' + cells + '</div></div>';
    });
    return '<section class="cup-bracket"><h3 class="cup-round-title">' + (ko ? '대진표' : 'Bracket') + '</h3>' +
      '<div class="cup-br-hint" aria-hidden="true"><span>' + (ko ? '옆으로 밀어서 다음 라운드 보기' : 'Swipe sideways to see more rounds') + '</span><i>›</i></div>' +
      '<div class="cup-br-scroll"><div class="cup-br-grid">' + cols + '</div></div>' +
      '<p class="cup-br-note">' + (mmbelwa ? (ko ? '3·4부 리그 지역 라운드 9팀 + 별도 지역별 예선 7팀이 본선 16강에 진출해요. 치티파·카롱가·음주주·룸피·음짐바·은카타베이·리코마에서 각 1팀씩 진출하며, 미확정 대진과 일정은 미정으로 표시해요.' : 'Nine teams from the tier 3/4 regional rounds and seven district qualifiers enter the Round of 16. One team each from Chitipa, Karonga, Mzuzu, Rumphi, Mzimba, Nkhata Bay and Likoma qualifies. Unconfirmed pairings and dates remain TBD.') : (ko ? '발표된 본선 대진만 표시해요. 아직 정해지지 않은 자리는 미정으로 남겨요.' : 'Only announced pairings are shown. Unconfirmed places remain TBD.')) + '</p></section>';
  }
  // Cup record: use registered results only, never projected or live scores.
  function cupClubRecord(cup) {
    const record = { played: 0, wins: 0, losses: 0, gf: 0, ga: 0, missing: 0, undecided: 0 };
    const seen = new Set();
    for (const round of cup.rounds || []) for (const m of round?.matches || []) {
      if (!m || m.postponed || m.cancelled || m.canceled ||
          ['live','in_play','in_progress','half_time','scheduled','upcoming'].includes(m.status)) continue;
      const home = isMyTeamName(m.home, m.homeKo), away = isMyTeamName(m.away, m.awayKo);
      if (home === away) continue;
      const winner = cupWinnerSide(m);
      const scored = Number.isInteger(m.homeScore) && m.homeScore >= 0 && Number.isInteger(m.awayScore) && m.awayScore >= 0;
      if (!winner && !scored) continue;
      const id = m.fixtureId || m.id;
      if (id && seen.has(id)) continue;
      if (id) seen.add(id);
      record.played++;
      if (winner) record[winner === (home ? 'home' : 'away') ? 'wins' : 'losses']++;
      else record.undecided++;
      if (scored) {
        record.gf += home ? m.homeScore : m.awayScore;
        record.ga += home ? m.awayScore : m.homeScore;
      } else record.missing++;
    }
    return record;
  }
  function cupClubRecordHtml(cup, ko) {
    const r = cupClubRecord(cup), gd = r.gf - r.ga;
    const incomplete = r.missing > 0, known = r.played > r.missing;
    const goals = value => incomplete ? (known ? String(value) + '*' : '—') : String(value);
    const stats = [
      [ko ? '경기' : 'P', String(r.played), ''],
      [ko ? '승' : 'W', String(r.wins), r.wins ? ' is-positive' : ''],
      [ko ? '패' : 'L', String(r.losses), r.losses ? ' is-negative' : ''],
      [ko ? '득점' : 'GF', goals(r.gf), ''],
      [ko ? '실점' : 'GA', goals(r.ga), ''],
      [ko ? '골득실' : 'GD', goals((gd > 0 ? '+' : '') + gd), known ? (gd > 0 ? ' is-positive' : gd < 0 ? ' is-negative' : '') : '']
    ];
    const notes = [];
    if (incomplete) notes.push(ko ? '* 스코어 미확인 ' + r.missing + '경기 제외 득실점' : '* Goal totals exclude ' + r.missing + ' match(es) with unknown scores');
    if (r.undecided) notes.push(ko ? '승패 미확정 ' + r.undecided + '경기' : r.undecided + ' match(es) with outcome unconfirmed');
    return '<section class="cup-club-record" aria-label="' + (ko ? '치주물루 대회 성적' : 'Chizumulu cup record') + '">' +
      '<h3 class="cup-club-record-title">' + (ko ? '치주물루 대회 성적' : 'Chizumulu cup record') + '</h3>' +
      '<dl class="cup-club-record-grid">' + stats.map(([label,value,cls]) => '<div class="cup-club-record-stat"><dt>' + label + '</dt><dd class="' + cls.trim() + '">' + value + '</dd></div>').join('') + '</dl>' +
      (notes.length ? '<p class="cup-club-record-note">' + notes.join(' · ') + '</p>' : '') + '</section>';
  }
  function renderCupView() {
    const root = document.getElementById('cupViewContent');
    const c = getSelectedCup();
    if (!root || !c) return;
    const ko = isKorean;
    const statusMap = {
      upcoming: ['개막', 'Coming soon'], live: ['진행 중', 'In progress'], finished: ['종료', 'Finished']
    };
    const st = statusMap[c.status] || statusMap.upcoming;
    let html = '';
    const cups = getDisplayCups();
    if (cups.length > 1) {
      html += '<div class="cup-chips" role="tablist" aria-label="' + (ko ? '컵대회 선택' : 'Select cup') + '">';
      cups.forEach(function (x) {
        const on = x.id === c.id;
        html += '<button type="button" role="tab" class="cup-chip' + (on ? ' is-on' : '') + '" aria-selected="' + (on ? 'true' : 'false') + '"' +
          ' onclick="selectCup(\'' + cupEsc(x.id) + '\')">' +
          (x.logoSrc ? '<img src="' + cupEsc(x.logoSrc) + '" alt="">' : '') +
          '<span>' + cupEsc(ko ? (x.chipKo || x.nameKo) : (x.chipEn || x.nameEn)) + '</span></button>';
      });
      html += '</div>';
    }
    const bracketTiers = cupBracketTeamTiers(c);
    const field = faNationalField(c, bracketTiers);
    const details = ko ? c.detailsKo : c.detailsEn;
    const statusHtml = '<span class="cup-status' + (c.status === 'live' ? ' is-live' : '') + '">' + (ko ? st[0] : st[1]) + '</span>';
    const introHtml = Array.isArray(details) && details.length
      ? '<div class="cup-hero-meta">' + statusHtml +
        '<details class="cup-hero-more"><summary>' +
          '<span class="is-closed">' + (ko ? '대회 설명 펼치기' : 'Show cup details') + '</span>' +
          '<span class="is-open">' + (ko ? '대회 설명 접기' : 'Hide cup details') + '</span></summary>' +
          '<dl>' + details.map(([title, text]) => '<dt>' + cupEsc(title) + '</dt><dd>' + cupEsc(text) + '</dd>').join('') + '</dl>' +
        '</details></div>'
      : statusHtml;
    let heroHtml = '';
    heroHtml += '<div class="cup-hero">' +
      (c.logoSrc ? '<img class="cup-hero-logo" src="' + cupEsc(c.logoSrc) + '" alt="' + cupEsc((ko ? c.organizerKo : c.organizerEn) || '') + '">' :
      '<svg class="cup-hero-icon" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M7 4h10v4.5a5 5 0 0 1-10 0V4Z" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M7 6H4.5v1.2A3 3 0 0 0 7.5 10.2M17 6h2.5v1.2a3 3 0 0 1-3 3M12 13.5V17M8.5 20h7M10 17h4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>') +
      (c.logoSrc2 ? '<img class="cup-hero-logo cup-hero-logo2" src="' + cupEsc(c.logoSrc2) + '" alt="' + cupEsc(ko ? c.nameKo : c.nameEn) + '">' : '') +
      '<div><div class="cup-hero-eyebrow">' + (c.eyebrowEn ? cupEsc(c.eyebrowEn) : cupEsc((ko ? c.organizerKo : c.organizerEn) || c.organizerEn || 'NRFA') + ' CUP') + '</div>' +
      '<h2 class="cup-hero-title">' + cupEsc(ko ? c.nameKo : c.nameEn) + '</h2>' +
      '<p class="cup-hero-desc">' + cupEsc(field && !field.drawn && field.mine
        ? (ko ? '치주물루 본선 진출 · ' : 'Chizumulu qualified · ') + faFieldStatus(field, ko)
        : ko ? c.descKo : c.descEn) + '</p>' +
      introHtml + '</div></div>';

    const infoRows = ko ? c.infoKo : c.infoEn, schedRows = ko ? c.scheduleKo : c.scheduleEn;
    // 값 하나를 화면용 HTML로 바꿉니다: 문자열 / 문자열 배열 / { tag, name, sub, meta, badge } 목록 / { note } / { teams }
    const kvValue = function (v) {
      if (v && !Array.isArray(v) && Array.isArray(v.folds)) {
        return '<div class="cup-folds">' + v.folds.map(function (f) {
          return '<details class="cup-fold"><summary><span class="cup-fold-title">' + cupEsc(f.title || '') + '</span>' +
            (f.meta ? '<span class="cup-fold-meta">' + cupEsc(f.meta) + '</span>' : '') + '</summary>' +
            '<div class="cup-fold-body">' + kvValue(f.list) + '</div></details>';
        }).join('') + '</div>';
      }
      if (v && !Array.isArray(v) && Array.isArray(v.teams)) {
        return '<div class="cup-team-chips">' + v.teams.map(function (en) {
          const t = leagueData.find(function (x) { return x.nameEn === en; });
          const nm = ko ? ((t && t.nameKo) || en) : en;
          return '<span class="cup-team-chip">' + (cupLogoSrc(en) ? '<img src="' + cupEsc(cupLogoSrc(en)) + '" alt="">' : '') + '<span>' + cupEsc(nm) + '</span></span>';
        }).join('') + '</div>';
      }
      if (Array.isArray(v) && v.some(function (x) { return x && typeof x === 'object'; })) {
        return '<ul class="cup-tiers">' + v.map(function (x) {
          if (x && x.note) return '<li class="cup-tier-note">' + cupEscWithKrw(x.note) + '</li>';
          if (!x || typeof x !== 'object') return '<li class="cup-tier-note">' + cupEsc(x) + '</li>';
          return '<li class="cup-tier' + (x.hl ? ' is-hl' : '') + '">' +
            (x.tag ? '<b class="cup-tier-tag">' + cupEsc(x.tag) + '</b>' : '') +
            '<span class="cup-tier-main"><span class="cup-tier-name">' + cupEscWithKrw(x.name || '') + '</span>' +
            (x.sub ? '<small>' + cupEscWithKrw(x.sub) + '</small>' : '') + '</span>' +
            (x.badge ? '<span class="cup-tier-badge">' + cupEsc(x.badge) + '</span>' : '') +
            (x.meta ? '<span class="cup-tier-meta">' + cupEsc(x.meta) + cupKrwMetaHtml(x.meta) + '</span>' : '') + '</li>';
        }).join('') + '</ul>';
      }
      return Array.isArray(v) ? v.map(cupEsc).join('<br>') : cupEsc(v);
    };
    // 원화로 보기 토글: 콰차 금액(meta)이 든 첫 번째 목록, 즉 '본선 상금' 항목 맨 위에 한 번만 넣습니다.
    let krwToggleDone = false;
    const krwToggleHtml = function () {
      return '<div class="cup-krw-bar"><span class="cup-krw-bar-text">' + (ko ? '원화로 보기' : 'Show in KRW') + '</span>' +
        '<button type="button" id="cupKrwToggle" class="cup-krw-switch' + (cupShowKrw ? ' is-on' : '') + '" role="switch" aria-checked="' + (cupShowKrw ? 'true' : 'false') + '"' +
        ' aria-label="' + (ko ? '원화로 보기' : 'Show in KRW') + '" onclick="toggleCupKrw()"><i></i></button></div>';
    };
    const hasMwkMeta = function (v) {
      return Array.isArray(v) && v.some(function (x) { return x && typeof x === 'object' && x.meta && String(x.meta).search(CUP_MWK_RE) >= 0; });
    };
    const kvBlock = function (title, rows) {
      if (!Array.isArray(rows) || !rows.length) return '';
      return '<section class="cup-info">' + (title ? '<h3 class="cup-round-title">' + title + '</h3>' : '') + '<dl class="cup-kv">' +
        rows.map(function (r) {
          let pre = '';
          if (!krwToggleDone && hasMwkMeta(r[1])) { krwToggleDone = true; pre = krwToggleHtml(); }
          return '<div class="cup-kv-row"><dt>' + cupEsc(r[0]) + '</dt><dd>' + pre + kvValue(r[1]) + '</dd></div>';
        }).join('') +
        '</dl></section>';
    };
    // 일정: 세로 타임라인. 끝난 일정은 흐리게, 아직 안 끝난 첫 일정에는 '다음' 표시, 결승은 골드로 강조합니다.
    const scheduleBlock = function (title, rows) {
      if (!Array.isArray(rows) || !rows.length) return '';
      const todayKey = kstDateKey(Date.now());
      let nextMarked = false;
      return '<section class="cup-info"><h3 class="cup-round-title">' + title + '</h3><ol class="cup-tl">' +
        rows.map(function (r) {
          const o = r[2] || {};
          const done = !!o.end && o.end < todayKey;
          let isNext = false;
          if (!done && !nextMarked) { isNext = true; nextMarked = true; }
          return '<li class="cup-tl-item' + (done ? ' is-done' : '') + (isNext ? ' is-next' : '') + (o.final ? ' is-final' : '') + '">' +
            '<span class="cup-tl-date">' + cupEsc(r[0]) + '</span>' +
            '<span class="cup-tl-text">' + cupEsc(r[1]) +
            (o.tag ? '<em class="cup-tl-tag">' + cupEsc(o.tag) + '</em>' : '') +
            (isNext ? '<em class="cup-tl-next">' + (ko ? '다음' : 'Next') + '</em>' : '') + '</span></li>';
        }).join('') + '</ol></section>';
    };
    // 탭 분류: 행 제목으로 '참가 팀' / '상금' / 나머지(소개)로 나눕니다.
    const TEAM_RE = /참가\s*팀|participating|teams/i, PRIZE_RE = /상금|지원금|prize/i;
    const allInfo = Array.isArray(infoRows) ? infoRows : [];
    // Keep the Mmbelwa format together in About, including English district slots.
    const formatLabels = new Set(['본선 진출 방식','별도 지역 예선 진출권 (7팀)','본선 진행','Main draw qualification','District qualifier slots (7 teams)','Main draw stages']);
    const formatRows = c.id === 'mmbelwaCup' ? allInfo.filter(r => formatLabels.has(String(r[0]))) : [];
    const standardInfo = allInfo.filter(r => !formatRows.includes(r));
    const rowsPrize = standardInfo.filter(function (r) { return PRIZE_RE.test(String(r[0])); });
    const rowsTeams = standardInfo.filter(function (r) { return !PRIZE_RE.test(String(r[0])) && TEAM_RE.test(String(r[0])); });
    const rowsAbout = standardInfo.filter(function (r) { return rowsPrize.indexOf(r) < 0 && rowsTeams.indexOf(r) < 0; });
    const mmbelwaFormatHtml = c.id === 'mmbelwaCup' ? kvBlock(ko ? '대회 진행 방식 · 본선 진출' : 'Competition format · Qualification', [
      ...formatRows.slice(0,1),
      [ko ? '예선 구분' : 'Qualification routes', [
        { tag: ko ? '리그' : 'League', name: ko ? '3·4부 리그 지역 라운드' : 'Tier 3/4 regional rounds', sub: ko ? '플레이오프 · 지역 1라운드 · 지역 2라운드 / 치주물루 참가 경로' : 'Play-offs · Regional Rounds 1 and 2 / Chizumulu’s route', meta: ko ? '9팀' : '9 teams' },
        { tag: ko ? '지역' : 'District', name: ko ? '별도 지역별 예선' : 'Separate district qualifiers', sub: ko ? '7개 지역에서 각 1팀씩 본선 진출' : 'One qualifier from each of seven areas', meta: ko ? '7팀' : '7 teams' },
        { tag: ko ? '본선' : 'Main', name: ko ? '본선 16강' : 'Main Round of 16', meta: ko ? '16팀' : '16 teams', hl: true }
      ]],
      ...formatRows.slice(1),
      [ko ? '확인 대기' : 'Pending confirmation', ko ? '9팀의 세부 선발 방식, 각 지역 진출팀, 본선 대진 및 일정은 추가 확인 후 반영합니다.' : 'The detailed selection process for the nine league qualifiers, district qualifiers, main draw and dates will be updated once confirmed.']
    ]) : '';
    // FA컵은 본선 진출이 확인된 팀만 소속 리그별로 보여줍니다.
    const comparison = field?.mine ? faLeagueComparison(field, ko) : null;
    const teamListSection = function (titleKo, titleEn, list, tagKo, tagEn, badgeKo, badgeEn, asOf, lgKo, lgEn) {
      if (!Array.isArray(list) || !list.length) return '';
      // 순위가 있으면 원본 배열을 변경하지 않고 정렬합니다.
      if (list.some(function (e) { return e && Number.isInteger(e.rank); })) {
        list = list.slice().sort(function (x, y) { return (Number.isInteger(x.rank) ? x.rank : 999) - (Number.isInteger(y.rank) ? y.rank : 999); });
      }
      const title = ko ? titleKo : titleEn;
      return '<section class="cup-info cup-rq"><div class="cup-rq-head"><div class="cup-rq-title">' + cupEsc(title) + '</div>' +
        '<div class="cup-rq-stats"><span class="cup-rq-stat"><b>' + list.length + '</b>' + (ko ? '팀 참가' : ' teams') + '</span>' +
        (badgeKo ? '<span class="cup-rq-stat is-hl">' + cupEsc(ko ? badgeKo : badgeEn) + '</span>' : '') + '</div></div>' +
        '<div class="cup-rq-grid">' + list.map(function (e) {
          const sub = ko ? e.subKo : e.subEn;
          const lg = e.logo || cupLogoSrc(e.en);
          const tag = comparison ? 'span' : 'div';
          const card = '<' + tag + ' class="cup-rq-team' + (Number.isInteger(e.rank) ? ' has-rank' : '') + '">' + cupRankBadge(e.rank, ko, lgKo, lgEn) + (lg ? '<img src="' + cupEsc(lg) + '" alt="">' : blankCrestSlot(e.en, 'cup-rq-ph') || '<span class="cup-rq-ph" aria-hidden="true"></span>') +
            '<span class="cup-rq-tname">' + cupEsc(ko ? (e.ko || e.en) : e.en) + (sub ? '<small>' + cupEsc(sub) + '</small>' : '') + '</span></' + tag + '>';
          return comparison ? comparison.details(e, card) : card;
        }).join('') + '</div>' +
        (asOf ? '<p class="cup-rq-note">' + (ko ? '순위는 ' + cupEsc(lgKo || '리그') + ' 기준이에요 (' + cupEsc(asOf.replace(/-/g, '.')) + ' 현재).' : 'Ranks are from the ' + cupEsc(lgEn || 'league') + ' (as of ' + cupEsc(asOf) + ').') + '</p>' : '') + '</section>';
    };
    const nationalTeamsHtml = field ? '<div class="cup-fa-teams"><h3 class="cup-round-title">' + faFieldStatus(field, ko) + '</h3>' + (comparison?.header || '') +
      [...new Set(field.clubs.map(t => t.district ? 'district' : t.tier))].map(tier => {
        const list = field.clubs.filter(t => tier === 'district' ? t.district : !t.district && t.tier === tier).map(t => ({
          ...t, rank: undefined, subKo: [t.seed && '시드 ' + t.seed, t.base?.ko || t.subKo, t.base?.venueOnly && '홈구장 기준', faAssociation(t, true)].filter(Boolean).join(' · '),
          subEn: [t.seed && 'Seed ' + t.seed, t.base?.en || t.subEn, t.base?.venueOnly && 'Home venue', faAssociation(t, false)].filter(Boolean).join(' · ')
        }));
        const titleKo = { 1: '1부 · 슈퍼 리그 오브 말라위', 2: '2부 · 내셔널 디비전 리그', 3: '3부 · 지역 리그 원', 4: '4부 · 지역 리그 투', district: '지구 리그' };
        const titleEn = { 1: 'Tier 1 · Super League of Malawi', 2: 'Tier 2 · National Division League', 3: 'Tier 3 · Regional League One', 4: 'Tier 4 · Regional League Two', district: 'District league' };
        return teamListSection(titleKo[tier] || (tier ? tier + '부' : '소속 미확인'), titleEn[tier] || (tier ? 'Tier ' + tier : 'Tier unknown'),
          list, '', '', tier === 1 ? '32강 자동 진출' : '지역 예선 통과', tier === 1 ? 'Auto Round of 32' : 'Regional qualifiers');
      }).join('') + (comparison?.pending || '') + '</div>' : '';
    // 지역 플레이오프(예선) 권역별 참가 팀: 토스 스타일 큰 카드 → 그룹(2부·3부·4부·지역) → 큰 팀 타일
    const regionalHtml = !field && (Array.isArray(c.regionalQualifiers) ? c.regionalQualifiers : []).map(function (rg) {
      const total = (rg.groups || []).reduce(function (n, g) { return n + (g.teams || []).length; }, 0);
      const head = '<div class="cup-rq-head"><div class="cup-rq-title">' + cupEsc(ko ? (rg.titleKo || rg.nameKo + ' 예선') : (rg.titleEn || rg.nameEn + ' qualifiers')) + '</div>' +
        '<div class="cup-rq-stats"><span class="cup-rq-stat"><b>' + total + '</b>' + (c.id === 'mmbelwaCup' ? (ko ? '팀 명단' : ' listed teams') : (ko ? '팀 참가' : ' teams')) + '</span>' +
        (rg.advance ? '<span class="cup-rq-stat is-hl"><b>' + rg.advance + '</b>' + (ko ? '팀 32강 진출' : ' advance to R32') + '</span>' : '') + '</div></div>';
      const body = (rg.groups || []).map(function (g) {
        const lbl = String(ko ? g.labelKo : g.labelEn);
        const m = lbl.match(/^(\d부)\s*·\s*(.+)$/);
        const tag = m ? m[1] : (ko ? '지역' : 'District');
        const name = m ? m[2] : lbl;
        const divRanks = m && m[1] === '2부' ? cupDivTwoRanks(c) : null;
        return '<div class="cup-rq-group"><div class="cup-rq-label"><span class="cup-rq-tag">' + cupEsc(tag) + '</span><span class="cup-rq-name">' + cupEsc(name) + '</span>' +
          '<span class="cup-rq-count">' + (g.teams || []).length + (ko ? '팀' : '') + '</span></div>' +
          '<div class="cup-rq-grid">' + (function () {
            // 순위: 팀의 rank 값 → 없으면 2부 순위표. 순위가 있으면 순위순으로 보여줍니다.
            const rankOf = function (e) { return Number.isInteger(e.rank) ? e.rank : (divRanks ? divRanks.get(e.en) : undefined); };
            const teams = (g.teams || []).slice();
            if (teams.some(function (e) { return Number.isInteger(rankOf(e)); })) {
              teams.sort(function (x, y) { return (Number.isInteger(rankOf(x)) ? rankOf(x) : 999) - (Number.isInteger(rankOf(y)) ? rankOf(y) : 999); });
            } else if (teams.length && teams.every(function (e) { return e.cluster && Number.isInteger(e.clusterRank); })) {
              // 그룹의 모든 팀에 클러스터가 있으면 클러스터(A→D) · 클러스터 내 순위 순으로 보여줍니다.
              teams.sort(function (x, y) { return String(x.cluster).localeCompare(String(y.cluster)) || (x.clusterRank - y.clusterRank); });
            }
            return teams;
          })().map(function (e) {
            const t = leagueData.find(function (x) { return x.nameEn === e.en; });
            const lg = e.logo || cupLogoSrc(e.en);
            const sub = ko ? e.subKo : e.subEn;
            const rk = Number.isInteger(e.rank) ? e.rank : (divRanks ? divRanks.get(e.en) : undefined);
            return '<div class="cup-rq-team' + (Number.isInteger(rk) ? ' has-rank' : '') + '">' + cupRankBadge(rk, ko, divRanks ? '내셔널 디비전' : name, divRanks ? 'National Division' : name) + (lg ? '<img src="' + cupEsc(lg) + '" alt="">' : blankCrestSlot(e.en, 'cup-rq-ph') || '<span class="cup-rq-ph" aria-hidden="true"></span>') +
              '<span class="cup-rq-tname">' + cupEsc(ko ? (e.ko || e.en) : e.en) + (sub ? '<small>' + cupEsc(sub) + '</small>' : '') +
              (e.cluster ? '<small class="cup-rq-cluster">' + (ko ? '클러스터 ' : 'Cluster ') + cupEsc(e.cluster) + (Number.isInteger(e.clusterRank) ? ' · ' + (ko ? e.clusterRank + '위' : '#' + e.clusterRank) : '') + '</small>' : '') + '</span></div>';
          }).join('') + '</div>' +
          (g.rankAsOf ? '<p class="cup-rq-note">' + (ko ? '순위는 ' + cupEsc(name) + ' 순위표 기준이에요 (' + cupEsc(g.rankAsOf.replace(/-/g, '.')) + ' 현재).' : 'Ranks are from the ' + cupEsc(name) + ' table (as of ' + cupEsc(g.rankAsOf) + ').') + '</p>' : '') +
          (g.clusterAsOf ? '<p class="cup-rq-note">' + (ko ? '클러스터 순위는 ' + cupEsc(g.clusterAsOf.replace(/-/g, '.')) + ' 현재 기준이에요.' : 'Cluster ranks as of ' + cupEsc(g.clusterAsOf) + '.') + '</p>' : '') + cupClusterTablesHtml(g, ko) + '</div>';
      }).join('');
      return '<section class="cup-info cup-rq">' + head + body + '</section>';
    }).join('');
    const isMmbelwaDraw = c.id === 'mmbelwaCup';
    const bracketHtml = cupBracketHtml(c, bracketTiers, field);
    const roundsList = (c.rounds || []).filter(function (r) {
      if (field && c.bracket.some(def => r?.labelKo === def.labelKo || r?.labelEn === def.labelEn)) return false;
      return r && r.matches && r.matches.length && (!isMmbelwaDraw || !/^(?:Round of 16|Quarter[- ]?finals?|Semi[- ]?finals?|Final)$/i.test(r.labelEn || '') && !/^(?:본선\s*)?(?:16강|8강|4강|준결승|결승)$/.test(r.labelKo || ''));
    });
    const panels = [
      { id: 'about', ko: '소개', en: 'About', html: heroHtml + cupMyMatchesHtml(c) + mmbelwaFormatHtml + kvBlock(ko ? '대회 안내' : 'About', rowsAbout) },
      { id: 'schedule', ko: '일정', en: 'Schedule', html: scheduleBlock(ko ? '일정' : 'Schedule', schedRows) },
      { id: 'teams', ko: '참가팀', en: 'Teams', html: nationalTeamsHtml || kvBlock('', rowsTeams) + regionalHtml },
      { id: 'prize', ko: '상금', en: 'Prize', html: kvBlock('', rowsPrize) },
      { id: 'bracket', ko: '대진표', en: 'Bracket', html: '__BRACKET__' }
    ].filter(function (t) { return t.html; });
    if (!panels.some(function (t) { return t.id === cupTab; })) cupTab = panels.length ? panels[0].id : 'about';
    html += '<div class="cup-tabs-sticky" id="cupTabsSticky"><div class="cup-tabs-wrap rank-filter-wrap" id="cupTabsWrap" role="tablist">' + panels.map(function (t) {
      return '<button type="button" role="tab" class="rank-filter-btn cup-tab-btn' + (t.id === cupTab ? ' active' : '') + '" data-cup-tab="' + t.id + '"' +
        ' aria-selected="' + (t.id === cupTab ? 'true' : 'false') + '" onclick="setCupTab(\'' + t.id + '\')">' + (ko ? t.ko : t.en) + '</button>';
    }).join('') + '</div></div>';   // 탭 바만 화면에 고정(대회 설명 배너는 스크롤되어 사라짐)

    // 경기 종료 순서와 무관하게 지역 2라운드 경기 번호와 진출 칸을 연결합니다.
    const regionalDates = (schedRows || []).find(row => row[1] === (ko ? '지역 플레이오프' : 'Regional play-offs'))?.[0];
    const regionalFinals = (c.rounds || []).find(r => r?.labelKo === '지역 2라운드');
    const regionalBracketHtml = (Array.isArray(c.regionalQualifiers) ? c.regionalQualifiers : []).map(function (rg) {
      // advance(본선 진출 팀 수)가 없는 대회(예: 음벨와컵)는 "N팀 → M팀 진출" 구조 카드를 만들지 않습니다.
      if (!rg.advance) return '';
      const total = (rg.groups || []).reduce(function (n, g) { return n + (g.teams || []).length; }, 0);
      const adv = rg.advance || 0;
      const rn = ko ? rg.nameKo : rg.nameEn;
      const pills = (rg.groups || []).map(function (g) {
        const lbl = String(ko ? g.labelKo : g.labelEn), m = lbl.match(/^(\d부)\s*·\s*(.+)$/);
        return '<div class="cup-rqb-pill"><span class="cup-rq-tag">' + cupEsc(m ? m[1] : (ko ? '지역' : 'District')) + '</span><span>' + cupEsc(m ? m[2].replace(/\s*\(.*\)$/, '') : lbl) + '</span><b>' + (g.teams || []).length + (ko ? '팀' : '') + '</b></div>';
      }).join('');
      let slots = '';
      for (let i = 1; i <= adv; i++) {
        const match = regionalFinals?.matches?.find(m => m?.id === rg.id + '-r2-' + i);
        const name = cupRegionalQualifierName(match, ko);
        slots += '<div class="cup-rqb-slot"><span>' + (ko ? '진출 ' + i : 'Slot ' + i) + '</span><b>' + cupEsc(name || (ko ? '미정' : 'TBD')) + '</b></div>';
      }
      return '<section class="cup-info cup-rq cup-rqb"><div class="cup-rq-head"><div class="cup-rq-title">' + cupEsc(ko ? rn + ' 예선 대진' : rn + ' qualifier draw') + '</div>' +
        '<div class="cup-rq-stats"><span class="cup-rq-stat"><b>' + total + '</b>' + (ko ? '팀 경쟁' : ' teams') + '</span>' +
        '<span class="cup-rq-stat is-hl"><b>' + adv + '</b>' + (ko ? '팀 32강 진출' : ' to Round of 32') + '</span></div></div>' +
        '<div class="cup-rqb-flow"><div class="cup-rqb-from"><div class="cup-rqb-cap">' + (ko ? '참가 ' + total + '팀' : total + ' teams') + '</div>' + pills + '</div>' +
        '<div class="cup-rqb-arrow" aria-hidden="true">›</div>' +
        '<div class="cup-rqb-to"><div class="cup-rqb-cap">' + (ko ? '32강 진출 ' + adv + '팀' : adv + ' advance') + '</div>' + slots + '</div></div>' +
        '<p class="cup-br-note">' + (ko
          ? '지역 플레이오프' + (regionalDates ? '(' + cupEsc(regionalDates) + ')' : '') + '는 단판 토너먼트예요. 아래 대진은 FAM 추첨 결과를 따르며, 각 경기의 날짜와 장소는 카드에서 확인할 수 있어요.'
          : 'The regional play-offs are single-elimination matches.' + (regionalDates ? ' Matches run ' + cupEsc(regionalDates) + '.' : '') + ' The bracket follows the FAM draw. Each match card shows the date and venue.') + '</p></section>';
    }).join('');
    // 본선 대진표(32강~결승)는 FA컵에서 기본으로 펼치고, 예선은 따로 접습니다.
    const mainOpen = field && (root.querySelector('.cup-fa-main')?.open ?? true);
    const historyOpen = field && root.querySelector('.cup-fa-history')?.open;
    const mainBracketFold = bracketHtml
      ? '<div class="cup-folds cup-rqb-fold"><details class="cup-fold' + (field ? ' cup-fa-main' : '') + '"' + (mainOpen ? ' open' : '') + '><summary><span class="cup-fold-title">' + (ko ? '본선 대진표' : 'Main bracket') + '</span>' +
        '<span class="cup-fold-meta">' + (isMmbelwaDraw ? (ko ? '16강 ~ 결승' : 'Round of 16 – Final') : (ko ? '32강 ~ 결승' : 'Round of 32 – Final')) + '</span>' +
        '<span class="cup-fold-toggle"><span class="is-closed">' + (ko ? '펼쳐보기' : 'Show') + '</span><span class="is-open">' + (ko ? '접기' : 'Hide') + '</span></span></summary>' +
        '<div class="cup-fold-body">' + bracketHtml + '</div></details></div>'
      : '';
    const seedGuide = faSeedGuideHtml(c, ko, root.querySelector('.cup-seeds')?.open ?? faSeedDesktop?.matches, field);
    const historyStart = field ? '<div class="cup-folds cup-rqb-fold"><details class="cup-fold cup-fa-history"' + (historyOpen ? ' open' : '') + '>' +
      '<summary><span class="cup-fold-title">' + (ko ? '북부 지역 예선 기록' : 'Northern qualifying results') + '</span>' +
      '<span class="cup-fold-toggle"><span class="is-closed">' + (ko ? '펼쳐보기' : 'Show') + '</span><span class="is-open">' + (ko ? '접기' : 'Hide') + '</span></span></summary>' +
      '<div class="cup-fold-body">' : '';
    let bracketPanel = mainBracketFold + seedGuide + historyStart + regionalBracketHtml;

    const rounds = roundsList;
    const mmbelwaRanks = isMmbelwaDraw ? mmbelwaRankIndex(c) : null;
    const mmbelwaFeeders = new Map(isMmbelwaDraw ? rounds.filter(r=>r.labelEn==='Round 1'||r.labelEn==='Play-off Round 1').flatMap(r=>r.matches.map((m,i)=>[m.id,{m,i,playoff:r.labelEn==='Play-off Round 1'}])) : []);
    const drawTeamHtml = (m, side) => {
      const name = m[side], nameKo = m[side + 'Ko'], away = side === 'away';
      const feeder = isMmbelwaDraw && typeof name === 'string' && name.includes(' / ') ? mmbelwaFeeders.get(m[side+'WinnerOf']) : null;
      if (!feeder) return cupTeamHtml(name, nameKo, away, isMmbelwaDraw ? mmbelwaRankHtml(name,mmbelwaRanks,ko,true) : '');
      const source = feeder.m;
      const label = feeder.playoff ? (ko?'플레이오프 1R 승자':'Play-off R1 winner') : 'Game ' + (feeder.i + 1) + (ko ? ' 승자' : ' winner');
      const candidates = ['home','away'].map(s => ko ? (source[s + 'Ko'] || source[s]) : source[s]);
      return '<div class="cup-team' + (away ? ' is-away' : '') + '"><span class="cup-mmbelwa-slot"><b class="cup-mmbelwa-slot-label">' +
        cupEsc(label) + '</b>' + candidates.map(n => '<span class="cup-mmbelwa-candidate">' + cupEsc(n) + '</span>').join('') + '</span></div>';
    };
    let rhtml = '';
    if (!rounds.length) {
      rhtml += '<div class="cup-empty"><div class="cup-empty-title">' + (ko ? '대진 발표 대기 중' : 'Draw not announced yet') + '</div>' +
        '<p>' + (ko ? '대진표와 경기 일정이 나오면 이곳에 표시돼요.' : 'The bracket and fixtures will be shown here once available.') + '</p>' +
        '<button type="button" class="cup-back-btn" onclick="showView(\'rank\')">' + (ko ? '리그 메인으로' : 'Back to league') + '</button></div>';
    } else {
      rounds.forEach(function (r) {
        rhtml += '<section class="cup-round' + (isMmbelwaDraw ? ' cup-mmbelwa-round' : '') + '"><h3 class="cup-round-title">' + cupEsc(ko ? (r.labelKo || r.labelEn) : (r.labelEn || r.labelKo)) + '</h3><div class="cup-match-list">';
        r.matches.forEach(function (m) {
          const played = m.homeScore != null && m.awayScore != null;
          const mid = m.postponed
            ? '<div class="cup-when">' + matchStatusBadge('postponed', '', ko) + '</div>'
            : played ? '<div class="cup-score">' + m.homeScore + ' : ' + m.awayScore + cupPenaltyScoreHtml(m, ko) + '</div>'
            : cupWinnerSide(m) ? '<div class="cup-score">' + cupBracketScore(m, 'home') + ' : ' + cupBracketScore(m, 'away') + '<small>' + (ko ? '종료 · 스코어 미확인' : 'FT · Score unknown') + '</small></div>'
            : '<div class="cup-when">' + cupEsc(m.date || 'TBD') + (m.time ? '<br>' + cupEsc(m.time) + (cupKstLabel(m, ko) ? ' <span class="cup-when-sep">|</span> <span class="cup-when-kst">' + cupEsc(cupKstLabel(m, ko)) + '</span>' : '') : '') + '</div>';
          const venue = ko ? (m.venueKo || m.venueEn) : (m.venueEn || m.venueKo);
          const advanceSide = isMmbelwaDraw && r.labelEn === 'Round 2' ? cupWinnerSide(m) : null;
          const advanceName = advanceSide ? (ko ? m[advanceSide + 'Ko'] || m[advanceSide] : m[advanceSide]) : '';
          const savePath = m.id && chitekoConfirmedCupSide(m.home) && chitekoConfirmedCupSide(m.away) && !played && !cupWinnerSide(m)
            ? cupMatchCenterPath(c,r,m) : '';
          rhtml += '<div class="cup-match">' + drawTeamHtml(m, 'home') + '<div class="cup-match-mid">' + mid + '</div>' +
            drawTeamHtml(m, 'away') +
            ((venue || isMyTeamName(m.home, m.homeKo) || isMyTeamName(m.away, m.awayKo)) ? '<div class="cup-venue">' + (venue ? cupEsc(venue) : '') +
               ((isMyTeamName(m.home, m.homeKo) || isMyTeamName(m.away, m.awayKo))
                 ? (venue ? ' · ' : '') + (ko ? '중립' : 'Neutral') : '') + '</div>' : '') +
            (advanceName ? '<div class="cup-venue">' + cupEsc(advanceName) + ' · ' + (ko ? '다음 라운드 진출' : 'Advances to next round') + '</div>' : '') +
            (c.id === 'faCup2627' && played &&
             !m.forfeit && !m.postponed &&
             (isMyTeamName(m.home, m.homeKo) ||
              isMyTeamName(m.away, m.awayKo))
              ? (() => {
                  const manual = isMyTeamName(m.home, m.homeKo)
                    ? m.scorersHome : m.scorersAway;
                  const goals = Array.isArray(m.chizumuluScorers)
                    ? m.chizumuluScorers.filter(g =>
                        g && typeof g.name === 'string' &&
                        Number.isSafeInteger(g.count) && g.count > 0)
                    : [];
                  const names = manual && manual !== '없음'
                    ? renderScorerNamesHtml(manual, ko)
                    : goals.map(g => cupEsc(g.name) +
                        (g.count > 1 ? ' (' + g.count + ')' : '')).join(', ');
                  return names
                    ? '<div class="cup-venue" style="color:var(--text-primary);font-size:12px">' +
                      svgIcon('ball') + ' ' + names + '</div>'
                    : '';
                })()
              : '') +
            (savePath ? '<div class="cup-venue" data-uf-cup="' + cupEsc(savePath) + '"></div>' : '') +
            '</div>';
        });
        rhtml += '</div></section>';
      });
    }
    const regionalDrawHtml = isMmbelwaDraw ? cupMmbelwaDrawHtml(c, bracketTiers, mmbelwaRanks) : cupRegionalDrawHtml(c, bracketTiers);
    if (isMmbelwaDraw) bracketPanel += '<h3 class="cup-round-title">' + (ko ? '지역 라운드 예선 대진표' : 'Regional league qualifier bracket') + '</h3>';
    if (regionalDrawHtml) {
      if (cupRegionalView !== 'table') cupRegionalView = 'bracket';
      const tgl = function (v, label) {
        return '<button type="button" role="tab" data-v="' + v + '" class="' + (cupRegionalView === v ? 'is-on' : '') + '" aria-selected="' + (cupRegionalView === v ? 'true' : 'false') + '" onclick="setCupRegionalView(\'' + v + '\')">' + label + '</button>';
      };
      bracketPanel += '<div class="cup-view-toggle" role="tablist">' + tgl('bracket', ko ? '대진표로 보기' : 'Bracket view') + tgl('table', ko ? '표로 보기' : 'List view') + '</div>' +
        '<div class="cup-rview" data-rview="bracket"' + (cupRegionalView === 'bracket' ? '' : ' hidden') + '>' + regionalDrawHtml + '</div>' +
        '<div class="cup-rview" data-rview="table"' + (cupRegionalView === 'table' ? '' : ' hidden') + '>' + rhtml + '</div>';
    } else {
      bracketPanel += rhtml;
    }
    if (field) bracketPanel += '</div></details></div>';
    html += '<div class="cup-panels">' + panels.map(function (t) {
      return '<div class="cup-panel' + (t.id === cupTab ? ' is-on' : '') + '" data-cup-panel="' + t.id + '"' + (t.id === cupTab ? '' : ' hidden') + '>' +
        (t.id === 'bracket' ? bracketPanel : t.html) + '</div>';
    }).join('') + '</div>';
    // Other tabs retain the record at the bottom; About places it below the progress path.
    html += '<div class="cup-club-record-footer"' + (cupTab === 'about' ? ' hidden' : '') + '>' + cupClubRecordHtml(c, ko) + '</div>';
    root.innerHTML = html;
    setupMmbelwaTopScroll(root);
    applyCupKrw();
    setupCupSticky();
    updateSegIndicator(document.getElementById('cupTabsWrap'));
  }

  function showView(view) {
    if (currentView === 'match' && view !== 'match') dismissLinkedFixtureForNavigation();
    chitekoNavigation++;
    const embeddedReport=view==='newsReport'&&chitekoHub;
    if(view==='newsReport')view='report';
    if(!embeddedReport)restoreStandaloneReport();
    chitekoReportActive=!!embeddedReport;
    const returningToRounds = view === 'rounds' && (currentView !== 'rounds' || archiveMode);
    if (view !== 'rounds') rememberRoundScroll();
    setArchiveMode(false); // 25/26 전용 화면에서 다른 화면으로 가면 항상 현재 시즌으로 복귀
    setCupMode(false);     // 컵대회 화면에서 다른 화면으로 가면 컵 모드 해제
    // 다른 화면으로 옮길 때는 맨 위에서 시작합니다. 사이드바·상단 메뉴·표에서 팀을 눌러 들어가는 경로 등
    // 어디서 불러도 같게 동작하도록 여기 한 곳에서 처리합니다(같은 화면을 다시 그릴 때는 스크롤을 유지).
    const prevView = currentView;
    currentView = view;
    document.body.setAttribute('data-view', view); // 후원 플로팅 버튼 등 화면별 CSS/JS 에서 사용
    if (view !== prevView) { try { window.scrollTo(0, 0); } catch (e) {} }
    prepareArchiveForView(view); // 작년 기록을 쓰는 화면이면 archive-2526.js를 이때 불러옵니다
    const rankView = document.getElementById('rankView');
    const leagueRankView = document.getElementById('leagueRankView');
    const leagueInfoView = document.getElementById('leagueInfoView');
    const squadView = document.getElementById('squadView');
    const playerProfileView = document.getElementById('playerProfileView');
    const matchCenterView = document.getElementById('matchCenterView');
    const roundsView = document.getElementById('roundsView');
    const statsView = document.getElementById('statsView');
    const scorersView = document.getElementById('scorersView');
    const predictView = document.getElementById('predictView');
    const venuesView = document.getElementById('venuesView');
    const teamCompareView = document.getElementById('teamCompareView');
    const reportView = document.getElementById('reportView');
    const chitekoView = document.getElementById('chitekoNewsView');
    const nextMatchStrip = document.getElementById('nextMatchStrip');
    const nextMatchPreviewCardEl = document.getElementById('nextMatchPreviewCard');
    const rankBtn = document.getElementById('viewRankBtn');
    const leagueRankBtn = document.getElementById('viewLeagueRankBtn');
    const leagueInfoBtn = document.getElementById('viewLeagueInfoBtn');
    const squadBtn = document.getElementById('viewSquadBtn');
    const roundsBtn = document.getElementById('viewRoundsBtn');
    const statsBtn = document.getElementById('viewStatsBtn');
    const scorersBtn = document.getElementById('viewScorersBtn');
    const predictBtn = document.getElementById('viewPredictBtn');
    const venuesBtn = document.getElementById('viewVenuesBtn');
    const teamCompareBtn = document.getElementById('viewTeamCompareBtn');
    const reportBtn = document.getElementById('viewReportBtn');

    rankView.style.display = 'none';
    if (leagueRankView) leagueRankView.style.display = 'none';
    if (leagueInfoView) leagueInfoView.style.display = 'none';
    squadView.style.display = 'none';
    if (playerProfileView) playerProfileView.style.display = 'none';
    if (matchCenterView) matchCenterView.style.display = 'none';
    roundsView.style.display = 'none';
    statsView.style.display = 'none';
    scorersView.style.display = 'none';
    predictView.style.display = 'none';
    if (venuesView) venuesView.style.display = 'none';
    if (teamCompareView) teamCompareView.style.display = 'none';
    if (reportView) reportView.style.display = 'none';
    if (chitekoView) chitekoView.style.display = 'none';
    { const cupViewEl = document.getElementById('cupView'); if (cupViewEl) cupViewEl.style.display = 'none'; }
    if (nextMatchStrip) nextMatchStrip.style.display = 'none';
    if (nextMatchPreviewCardEl) nextMatchPreviewCardEl.style.display = 'none';
    rankBtn.classList.remove('active');
    if (leagueRankBtn) leagueRankBtn.classList.remove('active');
    if (leagueInfoBtn) leagueInfoBtn.classList.remove('active');
    squadBtn.classList.remove('active');
    roundsBtn.classList.remove('active');
    statsBtn.classList.remove('active');
    scorersBtn.classList.remove('active');
    predictBtn.classList.remove('active');
    if (venuesBtn) venuesBtn.classList.remove('active');
    if (teamCompareBtn) teamCompareBtn.classList.remove('active');
    if (reportBtn) reportBtn.classList.remove('active');

    if (view === 'match' && matchCenterView) {
      matchCenterView.style.display = '';
      roundsBtn.classList.add('active');
    } else if (view === 'coach' && playerProfileView) {
      playerProfileView.style.display = '';
      squadBtn.classList.add('active');
      renderCoachProfile();
    } else if (view === 'player' && playerProfileView) {
      playerProfileView.style.display = '';
      squadBtn.classList.add('active');
      renderDesktopPlayerProfile();
    } else if (view === 'leagueInfo') {
      if (leagueInfoView) leagueInfoView.style.display = '';
      if (leagueInfoBtn) leagueInfoBtn.classList.add('active');
      renderLeagueInfoView();
      playViewEnterAnimation(leagueInfoView);
    } else if (view === 'squad') {
      squadView.style.display = '';
      squadBtn.classList.add('active');
      showTeamInfoForKey(currentTeamInfoKey);
      playViewEnterAnimation(squadView);
    } else if (view === 'rounds') {
      roundsView.style.display = '';
      roundsBtn.classList.add('active');
      renderRoundsView();
      if (returningToRounds && roundScroll?.selection === roundScrollSelection()) {
        window.scrollTo(0, roundScroll.top);
      } else {
        playViewEnterAnimation(roundsView);
      }
    } else if (view === 'stats') {
      statsView.style.display = 'block';
      statsBtn.classList.add('active');
      buildStatsTables();
      playViewEnterAnimation(statsView);
    } else if (view === 'scorers') {
      scorersView.style.display = '';
      scorersBtn.classList.add('active');
      renderScorersTable();
      updateSegIndicator(document.querySelector('#scorersView .rank-filter-wrap'));
      playViewEnterAnimation(scorersView);
    } else if (view === 'predict') {
      predictView.style.display = '';
      predictBtn.classList.add('active');
      renderPredictions(false);
      renderRankHistoryChart();
      renderPointsHistoryChart();
      renderTitleProbabilityHistoryChart();
      renderMagicNumberStats();
      renderAiTrackRecord();
      playViewEnterAnimation(predictView);
    } else if (view === 'teamCompare') {
      if (teamCompareView) teamCompareView.style.display = '';
      if (teamCompareBtn) teamCompareBtn.classList.add('active');
      renderTeamCompareView();
      playViewEnterAnimation(teamCompareView);
    } else if (view === 'venues') {
      if (venuesView) venuesView.style.display = '';
      if (venuesBtn) venuesBtn.classList.add('active');
      renderVenuesView();
      playViewEnterAnimation(venuesView);
    } else if (view === 'news') {
      chitekoHub?.showTab('news');
      chitekoView.style.display = '';
      if (reportBtn) reportBtn.classList.add('active');
      playViewEnterAnimation(chitekoView);
    } else if (view === 'report') {
      if (chitekoReportActive) {
        chitekoHub.showTab('report',reportView,chitekoReportLanguage());
        chitekoView.style.display = '';
      }
      if (reportView) reportView.style.display = '';
      if (reportBtn) reportBtn.classList.add('active');
      renderRoundResultReport();
      playViewEnterAnimation(reportView);
    } else if (view === 'leagueRank') {
      if (leagueRankView) leagueRankView.style.display = '';
      if (leagueRankBtn) leagueRankBtn.classList.add('active');
      renderLeagueTable();
      updateSegIndicator(document.querySelector('#leagueRankView .rank-filter-wrap'));
      playViewEnterAnimation(leagueRankView);
    } else {
      rankView.style.display = '';
      rankBtn.classList.add('active');
      if (nextMatchStrip) nextMatchStrip.style.display = '';
      if (nextMatchPreviewCardEl) nextMatchPreviewCardEl.style.display = '';
      renderMainMiniTable();
      playViewEnterAnimation(rankView);
    }

    // 라이브 창은 메인(순위) 화면 전용이라, 화면을 옮길 때마다 최신 캐시로 다시 그려서
    // rank로 돌아왔을 때만 보이고 다른 탭에서는 즉시 숨겨지도록 합니다.
    // leagueLiveMatchesCache(순수 라이브 목록)가 아니라 leagueLiveRenderedCache(직전에
    // 실제로 화면에 그려졌던 목록: stale/ended 경기 포함)를 써야 "종료" 배지가 붙은
    // 경기도 rank로 돌아왔을 때 그대로 복원됩니다.
    renderLeagueLiveTicker(leagueLiveRenderedCache);

    refreshScrollFadeHints();
    try { centerActiveTeamInfoTab(false); } catch (e) {}
  }

  // ===== Independent league information view =====
  function setLeagueInfoTab(key, focus = false) {
    const root = document.getElementById('leagueInfoView');
    if (!root) return;
    const tabs = Array.from(root.querySelectorAll('[data-li-tab]'));
    const selected = tabs.find(tab => tab.dataset.liTab === key) || tabs[0];
    if (!selected) return;
    tabs.forEach(tab => {
      const active = tab === selected;
      tab.setAttribute('aria-selected', String(active));
      tab.tabIndex = active ? 0 : -1;
      const panel = document.getElementById(tab.getAttribute('aria-controls'));
      if (panel) panel.hidden = !active;
    });
    if (focus) selected.focus();
    if (selected.dataset.liTab === 'clubs') renderLeagueInfoView();
  }

  function renderLeagueInfoView() {
    const root = document.getElementById('leagueInfoView');
    if (!root) return;
    const teams = leagueData.slice().sort((a, b) => a.nameEn.localeCompare(b.nameEn));
    const ny = !isKorean && ['ny','chichewa'].includes((new URLSearchParams(location.search).get('lang') || '').toLowerCase());
    const put = (id, value) => { const el = document.getElementById(id); if (el) el.textContent = String(value); };
    put('liClubCount', teams.length);
    const { promote, relegate } = LEAGUE_RULES;
    put('liPromote', isKorean ? '상위 ' + promote + '팀' : ny ? 'Matimu ' + promote + ' apamwamba' : 'Top ' + promote + (promote === 1 ? ' club' : ' clubs'));
    put('liRelegate', isKorean ? '하위 ' + relegate + '팀' : ny ? 'Matimu ' + relegate + ' omaliza' : 'Bottom ' + relegate + (relegate === 1 ? ' club' : ' clubs'));
    put('liGames', Math.max(0, (teams.length - 1) * 2));
    const grid = document.getElementById('liClubGrid');
    if (grid) {
      grid.replaceChildren();
      teams.forEach(team => {
        const card = document.createElement('button');
        card.type = 'button';
        card.className = 'li-club' + (isMyTeamName(team.nameEn, team.nameKo) ? ' is-mine' : '');
        const img = document.createElement('img');
        img.src = team.logoSrc;
        img.alt = '';
        img.width = 48;
        img.height = 48;
        img.loading = 'lazy';
        const text = document.createElement('span');
        const name = document.createElement('strong');
        name.textContent = isKorean ? team.nameKo : team.nameEn;
        const venue = document.createElement('small');
        venue.textContent = (isKorean ? team.venue?.nameKo : team.venue?.nameEn) || (isKorean ? '홈구장 미확인' : ny ? 'Bwalo silinatsimikizidwe' : 'Home ground unconfirmed');
        text.append(name, venue);
        card.append(img, text);
        card.addEventListener('click', () => goToTeamInfo(team.nameEn));
        grid.append(card);
      });
      attachImageFallback();
    }
    if (!root.dataset.liBound) {
      root.dataset.liBound = '1';
      const tablist = root.querySelector('.li-tabs');
      tablist.addEventListener('click', event => {
        const tab = event.target.closest('[data-li-tab]');
        if (tab) setLeagueInfoTab(tab.dataset.liTab);
      });
      tablist.addEventListener('keydown', event => {
        const tabs = Array.from(tablist.querySelectorAll('[data-li-tab]'));
        const idx = tabs.indexOf(event.target);
        if (idx < 0 || !['ArrowRight','ArrowLeft','Home','End'].includes(event.key)) return;
        event.preventDefault();
        const next = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 :
          (idx + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
        setLeagueInfoTab(tabs[next].dataset.liTab, true);
      });
    }
  }

  let predictionCache = null;
  let predictCountedRef = null; // 카운트업을 이미 보여준 시뮬레이션 결과(중복 재생 방지)
  let predictTableCountedRef = null;
  let predictWorker = null;
  let predictWorkerFailed = false; // 워커 생성/로드가 실패하는 환경(예: file://로 직접 열람)에서는 메인 스레드 계산으로 폴백합니다.
  let predictWorkerRequestSeq = 0;
  const PREDICT_WORKER_TIMEOUT_MS = 30000;
  const pendingPredictRequests = new WeakMap();
  let predictionRenderSeq = 0;
  let predictionRunning = false;

  // ===== 경기 예측 / 몬테카를로 시뮬레이션 (Match Projections) =====
  // 리그 몬테카를로 시뮬레이션 + Dixon-Coles ρ 추정 같은 무거운 수학 연산은
  // predict-worker.js(Web Worker) 안에서 돌립니다. data.js는 DOM/window를 전혀
  // 건드리지 않는 순수 계산 + 데이터라서 워커 스레드에서도 그대로 재사용할 수 있습니다.
  // 워커는 한 번만 띄워서 재사용하고(새로고침 버튼을 눌러도 매번 새로 만들지 않음),
  // 워커 생성 자체가 안 되는 구식/제한된 환경에서는 기존처럼 메인 스레드에서 계산합니다.
  function getPredictWorker() {
    if (predictWorker || predictWorkerFailed) return predictWorker;
    try {
      // predictWorker 버전(워커 파일 자체가 바뀌었을 때)과 dataV(워커 안에서 불러올
      // data.js 버전)를 각각 따로 넘깁니다 — 두 파일의 버전이 서로 달라도 항상 정확한
      // data.js를 불러오도록 하기 위해서입니다.
      const workerV = ASSET_VERSIONS.predictWorker || '001';
      const dataV = ASSET_VERSIONS.data || '007';
      predictWorker = new Worker('predict-worker.js?v=' + workerV + '&dataV=' + dataV);
      const worker = predictWorker;
      worker.onerror = function(err) {
        if (predictWorker !== worker) return;
        console.error('predict-worker 로드/실행 실패, 메인 스레드 계산으로 전환합니다.', err);
        worker.terminate();
        predictWorker = null;
        predictWorkerFailed = true;
      };
    } catch (e) {
      predictWorkerFailed = true;
    }
    return predictWorker;
  }

  // 워커에 작업 하나를 맡기고 결과를 Promise로 돌려줍니다.
  // payload: 워커로 보낼 내용({ iterations } 또는 { type: 'titleHistory', iterations }),
  // fallbackFn: 워커를 쓸 수 없을 때 메인 스레드에서 같은 계산을 하는 함수.
  function requestPredictWorker(payload, fallbackFn) {
    const worker = getPredictWorker();
    if (!worker) {
      // 폴백: 워커를 쓸 수 없는 환경에서는 예전처럼 메인 스레드에서 바로 계산합니다.
      return new Promise((resolve, reject) => {
        try { resolve(fallbackFn()); } catch (err) { reject(err); }
      });
    }
    const requestId = ++predictWorkerRequestSeq;
    let pending = pendingPredictRequests.get(worker);
    if (!pending) {
      pending = new Set();
      pendingPredictRequests.set(worker, pending);
    }
    return new Promise((resolve, reject) => {
      function cleanup() {
        clearTimeout(timeout);
        pending.delete(abort);
        worker.removeEventListener('message', handleMessage);
        worker.removeEventListener('error', handleError);
      }
      function abort(error) {
        cleanup();
        reject(error);
      }
      const timeout = setTimeout(() => {
        if (predictWorker === worker) predictWorker = null;
        worker.terminate();
        const error = new Error('Prediction timed out');
        error.name = 'TimeoutError';
        for (const cancel of pending) cancel(error);
      }, PREDICT_WORKER_TIMEOUT_MS);
      function handleMessage(e) {
        if (!e.data || e.data.requestId !== requestId) return; // 이전 요청의 응답은 무시
        cleanup();
        if (e.data.error) reject(new Error(e.data.error));
        else resolve(e.data.result);
      }
      // 워커 파일을 못 불러오거나(importScripts 실패 등) 실행 중 죽으면 message가 영영 오지
      // 않아서, 예전에는 예측표가 "시뮬레이션 실행 중..."에서 끝없이 멈춰 있었습니다.
      // (getPredictWorker의 onerror는 다음 요청부터만 메인 스레드 계산으로 바꿔줄 뿐,
      // 이미 보낸 요청은 구제하지 못합니다.) 이 요청도 메인 스레드 계산으로 다시 돌립니다.
      function handleError() {
        cleanup();
        try {
          resolve(fallbackFn());
        } catch (err) {
          reject(err);
        }
      }
      worker.addEventListener('message', handleMessage);
      worker.addEventListener('error', handleError);
      pending.add(abort);
      try {
        worker.postMessage(Object.assign({ requestId }, payload));
      } catch (err) {
        abort(err);
      }
    });
  }

  function runMonteCarloSimulationAsync(iterations) {
    return requestPredictWorker({ iterations }, () => runMonteCarloSimulation(iterations));
  }

  function computeTitleProbabilityHistoryAsync(iterations) {
    return requestPredictWorker({ type: 'titleHistory', iterations }, () => computeTitleProbabilityHistory(iterations));
  }

  function renderPredictions(forceRerun) {
    const tbody = document.getElementById('predictTableBody');
    const refreshBtn = document.getElementById('predictRefreshBtn');

    if (forceRerun) predictionCache = null;
    renderScenarioTable(); // 시뮬레이션 전에도 표 자체는 바로 보여줍니다(우승선/잔류선 구분은 결과 도착 후 추가)

    if (!predictionCache) {
      if (predictionRunning && !forceRerun) return;
      const renderSeq = ++predictionRenderSeq;
      predictionRunning = true;
      renderPredictMySummary(); // 결과가 오기 전에는 요약 카드를 '계산 중' 상태로 둡니다
      const rankSummary = document.getElementById('uxRankSummary');
      const rankFull = document.getElementById('uxRankFull');
      if (rankFull) rankFull.hidden = true;
      if (rankSummary) rankSummary.textContent = isKorean ? '순위별 확률을 계산하고 있어요.' : 'Calculating final positions…';
      tbody.innerHTML = `<tr><td colspan="7" class="predict-loading"><span class="predict-loading-inner"><span class="predict-spinner"></span><span>${isKorean ? '시뮬레이션 실행 중...' : 'Running simulation...'}</span></span></td></tr>`;
      refreshBtn.disabled = true;
      renderWhatIf();
      runMonteCarloSimulationAsync(LEAGUE_SIMULATION_ITERATIONS).then(result => {
        if (renderSeq !== predictionRenderSeq) return;
        predictionCache = result;
        drawPredictionTable();
      }).catch(err => {
        if (renderSeq !== predictionRenderSeq) return;
        console.error('몬테카를로 시뮬레이션 실행 중 오류:', err);
        const timedOut = err.name === 'TimeoutError';
        const message = timedOut
          ? (isKorean ? '시뮬레이션 응답 시간이 초과됐어요.' : 'The simulation timed out.')
          : (isKorean ? '시뮬레이션 실행에 실패했어요.' : 'The simulation failed.');
        if (rankSummary) {
          rankSummary.textContent = message;
          const retry = document.createElement('button');
          retry.className = 'ux-more';
          retry.type = 'button';
          retry.textContent = isKorean ? '다시 계산하기' : 'Retry';
          retry.onclick = () => renderPredictions(true);
          rankSummary.append(retry);
        }
        tbody.innerHTML = `<tr><td colspan="7" class="predict-loading">${message}
          <button type="button" class="analysis-share" onclick="renderPredictions(true)">${isKorean ? '다시 시도' : 'Retry'}</button></td></tr>`;
      }).finally(() => {
        if (renderSeq !== predictionRenderSeq) return;
        predictionRunning = false;
        refreshBtn.disabled = false;
        renderWhatIfQuick();
      });
    } else {
      drawPredictionTable();
    }
  }

  // ===== 리그 예측: 상단 탭 (전망 / 추이 / 경우의 수 / 모델 성적) =====
  // 한 페이지에 11개 카드가 세로로 쌓여 있던 화면을 4개 묶음으로 나눠 한 번에 보이는 양을 줄입니다.
  // 패널은 숨겨져 있어도 그대로 그려 두고(SVG는 viewBox 기반), 탭을 열 때 스크롤 힌트·차트 크기만 다시 계산합니다.
  let predictTab = 'outlook';
  function setPredictTab(tab) {
    if (!['outlook', 'trend', 'race', 'model'].includes(tab)) tab = 'outlook';
    predictTab = tab;
    document.querySelectorAll('#predictTabs .predict-tab').forEach(btn => {
      const on = btn.dataset.predictTab === tab;
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-selected', String(on));
    });
    document.querySelectorAll('#predictView .predict-panel').forEach(p => {
      p.classList.toggle('active', p.dataset.predictPanel === tab);
    });
    // 열린 ⓘ 툴팁은 닫고, 방금 보이게 된 패널의 스크롤 페이드·차트 크기를 다시 계산합니다.
    document.querySelectorAll('.info-tooltip.show').forEach(el => el.classList.remove('show'));
    requestAnimationFrame(() => {
      try { refreshScrollFadeHints(); } catch (e) {}
      window.dispatchEvent(new Event('resize'));
    });
    const panel = document.querySelector('#predictView .predict-panel.active');
    if (panel) playViewEnterAnimation(panel);
    if (tab === 'race') renderRaceAnswer();
    if (tab === 'outlook') renderWhatIfQuick();
  }

  // ===== 리그 예측: 내 팀(치주물루) 요약 카드 =====
  // 표에서 우리 팀 행을 찾지 않아도 우승·상위 3위·강등권 확률과 예상 순위/승점을 맨 위에서 바로 보여줍니다.
  function seasonRaceLimits(ranked, context) {
    if (!context) return new Map();
    const seasonFinished = ranked.every(team => team.played >= context.seasonGames);
    const maxPoints = new Map(ranked.map(team => [team.nameEn, context.maxPoints(team)]));
    return new Map(ranked.map((team, idx) => {
      if (seasonFinished) {
        return [team.nameEn, { promotionImpossible: idx >= context.promoteSlots, relegationImpossible: idx < context.safeSlots }];
      }
      const teamMax = maxPoints.get(team.nameEn);
      const opponents = ranked.filter(other => other.nameEn !== team.nameEn);
      // 승점 동률의 가능성을 남겨 두어 시즌 도중에는 순위가 확정됐다고 단정하지 않습니다.
      const guaranteedAhead = opponents.filter(other => other.pts > teamMax).length;
      const couldCatch = opponents.filter(other => maxPoints.get(other.nameEn) >= team.pts).length;
      return [team.nameEn, {
        promotionImpossible: guaranteedAhead >= context.promoteSlots,
        relegationImpossible: couldCatch < context.safeSlots
      }];
    }));
  }

  function seasonProbabilityLabel(pct, impossibleLabel = '') {
    return impossibleLabel || leagueProbabilityText(pct, isKorean);
  }

  function seasonRaceLabels(limits, teamEn) {
    const status = limits?.get(teamEn);
    return {
      promotion: status?.promotionImpossible ? (isKorean ? '승격 불가' : 'Promotion impossible') : '',
      relegation: status?.relegationImpossible ? (isKorean ? '강등 불가' : 'Relegation impossible') : ''
    };
  }

  function renderPredictMySummary(raceLimits) {
    const host = document.getElementById('predictMySummary');
    if (!host) return;
    if (!predictionCache) {
      host.innerHTML = `<div class="pms-loading"><span class="predict-spinner"></span><span>${isKorean ? '내 팀 예측을 계산하는 중...' : 'Calculating your team forecast...'}</span></div>`;
      host.style.display = '';
      return;
    }
    const r = predictionCache.results.find(x => isMyTeamName(x.nameEn, x.nameKo));
    if (!r) { host.innerHTML = ''; host.style.display = 'none'; return; }
    host.style.display = '';

    const info = getMyRankedTeam();
    const name = isKorean ? r.nameKo : r.nameEn;
    const subParts = [];
    if (info) {
      subParts.push(isKorean ? `현재 ${info.rank}위` : `Now #${info.rank}`);
      if (typeof info.team.pts === 'number') subParts.push(isKorean ? `승점 ${info.team.pts}` : `${info.team.pts} pts`);
    }
    const remaining = predictionCache.myRemainingGames;
    if (Number.isInteger(remaining)) subParts.push(isKorean ? `${remaining}경기 남음` : `${remaining} left`);

    const { promotion, relegation } = seasonRaceLabels(raceLimits, r.nameEn);
    const sampledNoRelegation = !relegation && r.relegatePct === 0 && predictionCache.remainingFixtureCount > 0;
    const hasRange = typeof r.ptsP10 === 'number' && typeof r.ptsP90 === 'number';
    const promotionDetail = promotion || (LEAGUE_RULES.promote > 1
      ? `${isKorean ? '승격 확률' : 'Promotion chance'} ${seasonProbabilityLabel(r.promotePct)}` : '');
    const tile = (cls, ko, en, value, subKo = '', subEn = '') => `
      <div class="pms-tile ${cls}">
        <div class="pms-tile-label">${isKorean ? ko : en}</div>
        <div class="pms-tile-value">${value}</div>
        ${subKo ? `<div class="pms-tile-sub">${isKorean ? subKo : subEn}</div>` : ''}
      </div>`;

    host.innerHTML = `
      <div class="pms-head">
        <img class="team-logo pms-logo" src="${r.logoSrc}" data-en-name="${r.nameEn}" alt="${r.nameEn}">
        <div class="pms-name">${name}</div>
      </div>
      <div class="pms-title">
        <h2 class="pms-title-label">${isKorean ? '우승 확률' : 'Title chance'}</h2>
        <div class="pms-title-value">${seasonProbabilityLabel(r.championPct)}</div>
        <div class="pms-sub">${subParts.join(' · ')}</div>
        ${promotionDetail ? `<div class="pms-sub">${promotionDetail}</div>` : ''}
      </div>
      <div class="pms-tiles">
        ${tile('pms-top3', '상위 3위 확률', 'Top-3 chance', seasonProbabilityLabel(r.top3Pct))}
        ${tile('pms-bot3', '강등 확률', 'Relegation chance', seasonProbabilityLabel(r.relegatePct, relegation),
          sampledNoRelegation ? `${predictionCache.iterations.toLocaleString()}회 중 0회` : '',
          sampledNoRelegation ? `0 of ${predictionCache.iterations.toLocaleString()} runs` : '')}
        ${tile('pms-rank', '예상 최종순위', 'Avg. final rank', r.avgFinalRank.toFixed(1) + (isKorean ? '위' : ''),
               hasRange ? `예상 승점 ${r.ptsP10}~${r.ptsP90}점` : '', hasRange ? `Proj. ${r.ptsP10}–${r.ptsP90} pts` : '')}
      </div>
      <button type="button" class="pms-title-action">${isKorean ? '우승하려면?' : 'What would it take to win?'} <span aria-hidden="true">›</span></button>`;

    host.querySelector('.pms-title-action').addEventListener('click', () => {
      raceQuestion = 'title';
      window.setPredictTab('race');
      document.querySelector('#raceAnswer [data-race-q="title"]')?.focus();
    });

    // 시뮬레이션 결과가 새로 나왔을 때만 숫자를 세어 올립니다 (언어 전환 같은 재렌더링에서는 그대로 표시).
    if (predictCountedRef !== predictionCache) {
      predictCountedRef = predictionCache;
      host.querySelectorAll('.pms-title-value, .pms-tile-value').forEach((el, k) => countUpTextWhenVisible(el, { delay: k * 70 }));
    }
  }

  function drawPredictionTable() {
    if (!predictionCache) return;
    const tbody = document.getElementById('predictTableBody');
    tbody.innerHTML = '';

    document.getElementById('predictMetaRuns').textContent =
      (isKorean ? '시뮬레이션 횟수: ' : 'Simulations: ') + predictionCache.iterations.toLocaleString() + (isKorean ? '회' : '');
    document.getElementById('predictMetaFixtures').textContent =
      (isKorean ? '남은 경기 수: ' : 'Remaining fixtures: ') + predictionCache.remainingFixtureCount;

    const ranked = getRankedTeams('all');
    const raceLimits = seasonRaceLimits(ranked, getMagicNumberContext(ranked));
    const projected = predictionCache.results.slice().sort((a, b) =>
      a.avgFinalRank - b.avgFinalRank || b.avgFinalPts - a.avgFinalPts || a.nameEn.localeCompare(b.nameEn));
    projected.forEach((r, idx) => {
      const rank = idx + 1;
      const tr = document.createElement('tr');
      if (rank <= LEAGUE_RULES.promote) tr.classList.add('promo');
      if (rank === 1) tr.classList.add('rank-1');
      else if (rank === 2) tr.classList.add('rank-2');
      else if (rank === 3) tr.classList.add('rank-3');
      if (rank > predictionCache.results.length - LEAGUE_RULES.relegate) tr.classList.add('releg');
      if (r.nameEn === 'Chizumulu United FC') tr.classList.add('my-team');

      const name = isKorean ? r.nameKo : r.nameEn;
      const shortName = name.split(" ")[0];

      // 예상 순서로 대상 팀을 정하고, 누적값 대신 같은 시뮬레이션의 개별 순위 빈도를 표시합니다.
      const teamCount = projected.length;
      const firstPlace = rank <= 5 ? 1 : rank > teamCount - 5 ? teamCount - 2 : 0;
      const places = firstPlace && r.rankPcts?.length === teamCount
        ? r.rankPcts.slice(firstPlace - 1, firstPlace + 2) : [];
      const placeIds = places.map((_, i) => `pt-place-${rank}-${i}`);

      function barCell(pct, cls, slot, impossibleLabel = '') {
        const width = impossibleLabel ? 0 : Math.max(pct, pct > 0 ? 3 : 0);
        const title = impossibleLabel || `${Math.round(pct * predictionCache.iterations / 100).toLocaleString()} / ${predictionCache.iterations.toLocaleString()}`;
        const bar = `<span class="pt-prob-bar-wrap">
          <span class="pt-prob-bar-fill ${cls}" style="width:${width}%;"></span>
          <span class="pt-prob-bar-label" title="${title}">${seasonProbabilityLabel(pct, impossibleLabel)}</span>
        </span>`;
        if (!places.length) return bar;
        const toggle = cls === (firstPlace === 1 ? 'top3' : 'bottom3');
        const place = firstPlace + slot;
        const detail = `<span class="pt-place" id="${placeIds[slot]}" hidden>
          <span>${isKorean ? place + '위' : '#' + place}</span>
          <strong>${seasonProbabilityLabel(places[slot])}</strong>
        </span>`;
        return (toggle ? `<button type="button" class="pt-rank-toggle" aria-expanded="false"
          aria-controls="${placeIds.join(' ')}">${bar}</button>` : bar) + detail;
      }

      // 모바일(≤600px)에서는 표가 카드형으로 바뀌므로, 각 칸에 위치 클래스와 라벨(data-label)을 달아둡니다.
      const lblChamp = LEAGUE_RULES.promote === 1 ? (isKorean ? '우승·승격' : 'Title/Promo') : (isKorean ? '승격' : 'Promotion');
      const lblTop3 = isKorean ? '상위 3위' : 'Top 3';
      const lblBot3 = isKorean ? '강등' : 'Relegation';
      const avgRankTxt = isKorean ? `예상 ${r.avgFinalRank.toFixed(1)}위` : `Avg. #${r.avgFinalRank.toFixed(1)}`;
      const { promotion, relegation } = seasonRaceLabels(raceLimits, r.nameEn);
      tr.innerHTML = `
        <td class="rank-cell pt-c-rank">${rank}</td>
        <td class="pt-team pt-c-team">
          <img class="team-logo" src="${r.logoSrc}" data-en-name="${r.nameEn}" alt="${r.nameEn}">
          <span class="pt-team-name-full">${name}</span>
          <span class="pt-team-name-short">${shortName}</span>
        </td>
        <td class="pt-prob-cell pt-c-champ" data-label="${lblChamp}">${barCell(r.promotePct, 'champ', 0, promotion)}</td>
        <td class="pt-prob-cell pt-c-top3" data-label="${lblTop3}">${barCell(r.top3Pct, 'top3', 1)}</td>
        <td class="pt-prob-cell pt-c-bot3" data-label="${lblBot3}">${barCell(r.relegatePct, 'bottom3', 2, relegation)}</td>
        <td class="pt-c-avgrank">${r.avgFinalRank.toFixed(1)}</td>
        <td class="pt-pts-cell pt-c-pts">${r.avgFinalPts.toFixed(1)}${(typeof r.ptsP10 === 'number' && typeof r.ptsP90 === 'number') ? `<small class="pt-pts-range" title="${isKorean ? '시뮬레이션 결과의 80% 구간 (하위 10% ~ 상위 10% 제외)' : 'Middle 80% of simulated outcomes'}">${r.ptsP10}~${r.ptsP90}</small>` : ''}<small class="pt-avgrank-inline">${avgRankTxt}</small></td>
      `;
      const toggle = tr.querySelector('.pt-rank-toggle');
      if (toggle) {
        const range = isKorean ? `${firstPlace}~${firstPlace + 2}위 개별 확률` : `Chances for places ${firstPlace}–${firstPlace + 2}`;
        const total = toggle.querySelector('.pt-prob-bar-label').textContent;
        toggle.setAttribute('aria-label', `${name} · ${toggle.parentElement.dataset.label} ${total} · ${range}`);
        toggle.title = range;
        toggle.addEventListener('click', () => {
          const open = toggle.getAttribute('aria-expanded') !== 'true';
          toggle.setAttribute('aria-expanded', String(open));
          tr.querySelectorAll('.pt-place').forEach(el => { el.hidden = !open; });
        });
      }
      tbody.appendChild(tr);
    });

    // 확률 막대가 차오르는 동안 퍼센트 숫자도 같이 올라가게 합니다 (결과가 새로 나왔을 때만).
    if (predictTableCountedRef !== predictionCache) {
      predictTableCountedRef = predictionCache;
      tbody.querySelectorAll('.pt-prob-bar-label').forEach(el => countUpTextWhenVisible(el, { duration: 700 }));
    } else {
      // 같은 결과를 다시 그릴 때는 막대 성장 애니메이션도 건너뛰어 숫자와 어긋나지 않게 합니다.
      tbody.querySelectorAll('.pt-prob-bar-fill').forEach(el => { el.style.animation = 'none'; });
    }
    renderPredictMySummary(raceLimits);
    renderRankProbMatrix();
    renderScenarioTable();
    renderRankLines();
    renderPromoOdds();
    renderWhatIf();
    try { renderNextMatchPreviewCard(); } catch (e) {}
    attachImageFallback();
    refreshScrollFadeHints();
  }

  // ===== 우승·잔류 라인 예상 승점 =====
  // 시뮬레이션이 낸 rankLines(순위별 최종 승점의 10/50/90% 분위)를 1위·3위·잔류선(12위)만
  // 골라 범위 막대로 보여줍니다. 치주물루의 현재 승점은 금색 세로선으로 겹쳐 그립니다.
  function renderRankLines() {
    const host = document.getElementById('rankLinesBody');
    if (!host || !predictionCache || !Array.isArray(predictionCache.rankLines)) return;
    const lines = predictionCache.rankLines;
    const teamCount = lines.length;
    if (teamCount < 4) { host.innerHTML = ''; return; }

    const safeRank = teamCount - LEAGUE_RULES.relegate;
    const defs = [
      { rank: 1, ko: '우승 라인', en: 'Title line', subKo: '1위 최종 승점', subEn: '1st-place total', cls: 'rl-title' },
      { rank: 3, ko: '3위 라인', en: 'Top-3 line', subKo: '3위 최종 승점', subEn: '3rd-place total', cls: 'rl-top3' },
      { rank: safeRank, ko: '잔류 라인', en: 'Safety line', subKo: `${safeRank}위 최종 승점`, subEn: `${safeRank}th-place total`, cls: 'rl-safe' }
    ].map(d => Object.assign({}, d, { line: lines[d.rank - 1] })).filter(d => d.line);
    if (!defs.length) { host.innerHTML = ''; return; }

    const ranked = getRankedTeams('all');
    const me = ranked.find(t => t.nameEn === 'Chizumulu United FC');
    const myPts = me ? me.pts : null;

    // 작년(25/26) 같은 '역할'의 순위 승점을 올해 경기 수로 환산합니다.
    //  - 작년은 16팀·팀당 30경기, 올해는 teamCount팀·팀당 (teamCount-1)*2경기라 그대로 비교하면 안 됩니다.
    //  - 잔류 라인은 순위 번호가 아니라 '마지막 잔류 순위'로 맞춥니다(작년은 14~16위 강등 → 13위).
    const prevInfo = (function() {
      if (typeof ARCHIVE_2526 === 'undefined' || !ARCHIVE_2526.weeks || !ARCHIVE_2526.weeks.length) return null;
      const finalRows = ARCHIVE_2526.weeks[ARCHIVE_2526.weeks.length - 1].rows;
      const prevSafeRank = finalRows.length - ((ARCHIVE_2526.relegated || []).length || 3);
      const thisGames = (teamCount - 1) * 2;
      const map = {};
      defs.forEach(d => {
        const role = d.rank === safeRank ? prevSafeRank : d.rank;
        const row = finalRows.find(r => r.pos === role);
        if (!row || !row.p) return;
        const scaled = row.pts / row.p * thisGames;
        map[d.rank] = { raw: row.pts, games: row.p, scaled: Math.round(scaled * 10) / 10, role };
      });
      return Object.keys(map).length ? map : null;
    })();

    let lo = Math.min.apply(null, defs.map(d => d.line.p10));
    let hi = Math.max.apply(null, defs.map(d => d.line.p90));
    if (prevInfo) Object.keys(prevInfo).forEach(k => { lo = Math.min(lo, prevInfo[k].scaled); hi = Math.max(hi, prevInfo[k].scaled); });
    if (myPts !== null) lo = Math.min(lo, myPts);
    lo = Math.max(0, Math.floor(lo / 10) * 10 - 10);
    hi = Math.ceil(hi / 10) * 10 + 10;
    const span = Math.max(1, hi - lo);
    const pos = v => ((v - lo) / span * 100).toFixed(2);

    const ticks = [];
    const tickStep = span > 40 ? 10 : 5;
    for (let v = lo; v <= hi; v += tickStep) ticks.push(v);

    const myLineHtml = (myPts !== null)
      ? `<div class="rl-me-line" style="left:calc(var(--rl-label-w) + var(--rl-gap) + (100% - var(--rl-label-w) - var(--rl-val-w) - 2 * var(--rl-gap)) * ${(pos(myPts) / 100).toFixed(4)})"><span class="rl-me-tag">${isKorean ? '현재 ' : 'Now '}${myPts}</span></div>`
      : '';

    const rowsHtml = defs.map(d => {
      const L = d.line;
      const left = pos(L.p10), width = Math.max(1.2, pos(L.p90) - pos(L.p10));
      const pv = prevInfo && prevInfo[d.rank];
      const prevMark = pv ? `<div class="rl-prev-mark" style="left:${pos(pv.scaled)}%" title="${isKorean ? `작년 ${pv.role}위 ${pv.raw}점(${pv.games}경기) → ${pv.scaled}점 환산` : `Last season #${pv.role}: ${pv.raw} pts (${pv.games} games) → ${pv.scaled} scaled`}"></div>` : '';
      const prevVal = pv ? `<em class="rl-prev-val">${isKorean ? '작년 ' : 'LY '}${pv.scaled}</em>` : '';
      return `
        <div class="rl-row">
          <div class="rl-label">
            <b>${isKorean ? d.ko : d.en}</b>
            <span>${isKorean ? d.subKo : d.subEn}</span>
          </div>
          <div class="rl-track">
            <div class="rl-range ${d.cls}" style="left:${left}%;width:${width}%"></div>
            <div class="rl-median" style="left:${pos(L.p50)}%"></div>
            ${prevMark}
          </div>
          <div class="rl-val">
            <b>${L.p50}${isKorean ? '점' : ' pts'}</b>
            <span>${L.p10}~${L.p90}</span>
            ${prevVal}
          </div>
        </div>`;
    }).join('');

    const axisHtml = ticks.map(v => `<span style="left:${pos(v)}%">${v}</span>`).join('');

    // 치주물루 한 줄 요약: 현재 승점에서 각 라인 중앙값까지 필요한 추가 승점
    let summary = '';
    if (me) {
      const need = d => Math.max(0, d.line.p50 - myPts);
      const t = defs.find(d => d.rank === 1), sf = defs.find(d => d.rank === safeRank);
      const parts = [];
      if (t) parts.push(isKorean ? `우승 라인까지 +${need(t)}점` : `+${need(t)} to the title line`);
      if (sf) parts.push(sf.line.p50 <= myPts
        ? (isKorean ? `예상 잔류선 중앙값 ${sf.line.p50}점 도달` : `At or above the simulated safety median of ${sf.line.p50}`)
        : (isKorean ? `예상 잔류선 중앙값까지 +${need(sf)}점` : `+${need(sf)} to the simulated safety median`));
      summary = `<div class="rl-summary">${isKorean ? '치주물루' : 'Chizumulu'} ${isKorean ? '현재 ' : 'now '}${myPts}${isKorean ? '점' : ' pts'} · ${parts.join(' · ')} <span class="rl-summary-note">${isKorean ? '(중앙값 기준)' : '(vs. median)'}</span></div>`;
    }

    // 작년 기준선 범례 + 작년(환산) 대비 올해 중앙값 차이 (+ 면 올해 라인이 더 높음)
    let prevLegend = '';
    if (prevInfo) {
      const thisGames = (teamCount - 1) * 2;
      const diffs = defs.filter(d => prevInfo[d.rank]).map(d => {
        const diff = Math.round((d.line.p50 - prevInfo[d.rank].scaled) * 10) / 10;
        const sign = diff > 0 ? '+' : '';
        return `${isKorean ? d.ko.replace(' 라인', '') : d.en.replace(' line', '')} ${sign}${diff}`;
      });
      prevLegend = `
        <div class="rl-legend">
          <span class="rl-legend-item"><i class="rl-legend-mark"></i>${isKorean ? `작년(25/26) 같은 순위 승점 · ${thisGames}경기 기준 환산` : `Last season (25/26), same line · scaled to ${thisGames} games`}</span>
          <span class="rl-legend-diff">${isKorean ? '올해 중앙값 − 작년' : 'This yr median − last yr'}: ${diffs.join(' · ')}</span>
        </div>`;
    }

    host.innerHTML = `
      <div class="rl-plot">
        ${rowsHtml}
        <div class="rl-axis"><div class="rl-axis-inner">${axisHtml}</div></div>
        ${myLineHtml}
      </div>
      ${prevLegend}
      ${summary}`;
  }

  // ===== 남은 경기 결과별 승격 확률 ("3승 1무로 끝나면 승격 확률 몇 %") =====
  // 시뮬레이션이 센 치주물루의 '남은 경기 승·무·패 조합별 승격 횟수'(myRecordCurve)를 그대로 보여줍니다.
  // 표본이 너무 적은 조합은 빼고, 승격 확률이 갈리는 구간(50% 부근) 위주로 최대 8줄만 고릅니다.
  // 어떤 상대를 이기느냐는 구분하지 않은 시뮬레이션 평균이에요(경기별 영향은 '만약에 시뮬레이터').
  function renderPromoOdds() {
    const host = document.getElementById('promoOddsBody');
    if (!host) return;
    host.innerHTML = '';
    if (!predictionCache || !Array.isArray(predictionCache.myRecordCurve) || !predictionCache.myRecordCurve.length) return;
    const remaining = predictionCache.myRemainingGames || 0;
    if (remaining <= 0) return;
    const me = (predictionCache.results || []).find(r => r.nameEn === 'Chizumulu United FC');
    if (!me) return;
    const mine = getMyRankedTeam();
    const myPts = mine ? mine.team.pts : null;

    const totalRuns = predictionCache.iterations || predictionCache.myRecordCurve.reduce((a, r) => a + r.n, 0);
    const MIN_SAMPLE = Math.max(10, Math.round(totalRuns * 0.005)); // 표본이 너무 적은 조합은 제외
    const rows = predictionCache.myRecordCurve
      .filter(r => r.n >= MIN_SAMPLE)
      .map(r => Object.assign({}, r, { pct: r.promoted / r.n * 100, pts: r.w * 3 + r.d }))
      .sort((a, b) => b.pts - a.pts || b.w - a.w);

    // 승격 확률이 50%를 처음 밑도는 지점 주변 8줄
    const firstBelow = rows.findIndex(r => r.pct < 50);
    const anchor = firstBelow === -1 ? rows.length : firstBelow;
    const start = Math.max(0, Math.min(anchor - 4, rows.length - 8));
    const shown = rows.slice(start, start + 8);

    const label = r => {
      const parts = [];
      if (r.w) parts.push(isKorean ? `${r.w}승` : `${r.w}W`);
      if (r.d) parts.push(isKorean ? `${r.d}무` : `${r.d}D`);
      if (r.l) parts.push(isKorean ? `${r.l}패` : `${r.l}L`);
      return parts.join(' ');
    };

    const promo = me.promotePct;
    const barHtml = `
      <div class="po-big">${seasonProbabilityLabel(promo)}</div>
      <div class="po-bar"><div class="po-bar-fill" style="width:${Math.max(0, Math.min(100, promo)).toFixed(1)}%"></div></div>
      <div class="po-bar-legend"><span class="po-yes">${isKorean ? '승격' : 'Promoted'} ${seasonProbabilityLabel(promo)}</span><span class="po-no">${isKorean ? '미승격' : 'Not promoted'} ${seasonProbabilityLabel((100 - promo))}</span></div>`;

    const rowsHtml = shown.length ? shown.map(r => `
        <div class="po-row">
          <div class="po-record">${label(r)}<span>${isKorean ? `최종 ${myPts === null ? '' : myPts + r.pts}점` : `${myPts === null ? '' : myPts + r.pts} pts`}</span></div>
          <div class="po-pct">${r.pct === 100 || r.pct === 0 ? r.pct + '%' : seasonProbabilityLabel(r.pct)}</div>
        </div>`).join('') : `<div class="po-empty">${isKorean ? '표본이 부족해 아직 보여줄 결과가 없어요.' : 'Not enough simulated outcomes to show yet.'}</div>`;

    host.innerHTML = `
      <div class="po-top">
        <div class="po-top-title">${isKorean ? '치주물루의 최종 승격 확률' : "Chizumulu's promotion odds"}</div>
        ${barHtml}
      </div>
      <div class="po-sub">${isKorean ? `남은 ${remaining}경기 결과별 예상` : `By result of the ${remaining} games left`}</div>
      <div class="po-head"><span>${isKorean ? '결과' : 'Result'}</span><span>${isKorean ? '승격 확률' : 'Promotion odds'}</span></div>
      ${rowsHtml}
      <div class="rl-summary-note po-note">${isKorean ? '시뮬레이션 평균이며, 어떤 상대를 이기느냐는 구분하지 않아요. 표본이 적은 조합은 숨겼어요.' : 'Simulation average; it does not distinguish which opponents you beat. Rare outcomes are hidden.'}</div>`;
  }

  // ===== 만약에 시뮬레이터 (What-if) =====
  // 남은 경기의 결과를 사용자가 직접 고정(승/무/패)하고, 그 가정으로 몬테카를로를 다시 돌려
  // 기본 예측과 나란히 비교합니다. 계산은 기존 예측과 같은 워커(requestPredictWorker)를 쓰고,
  // 고정한 결과는 { "홈팀||원정팀": 'H'|'D'|'A' } 형태로 넘깁니다(data.js runMonteCarloSimulation 참고).
  // 후반기(재대결) 경기는 날짜/순서가 아직 없어도 대진은 확정이라 그대로 고를 수 있고,
  // 일정이 정해진 경기는 날짜를 함께 보여줍니다(데이터에 일정이 들어오면 자동 반영).
  const WHATIF_ITERATIONS = LEAGUE_SIMULATION_ITERATIONS;
  const WHATIF_MY_TEAM_EN = 'Chizumulu United FC';
  const WHATIF_FLAT_PCT = 1.0;  // 두 번의 몬테카를로 사이의 무작위 오차(약 ±1%p) 안쪽 변화는 '변화 없음'으로 표시
  const WHATIF_FLAT_PTS = 0.5;
  const whatIfState = { teamEn: WHATIF_MY_TEAM_EN, picks: {}, result: null, running: false, failed: false, wired: false };
  const wiTitleScenarioViews = ['W', 'D', 'L'];
  const wiTitleScenarioCache = new Map();
  const wiPendingOutcomes = new Map();
  let whatIfFixturesCache = null;
  // 경기별 '결과 → 우승확률 변화' 미리보기. 경기 ID(H/D/A 저장값 기준)로 캐시해서 팀을 바꿔도 겹치는 경기는 재사용합니다.
  // cache[fxId] = { H: {팀영문명: 우승%}, D: {...}, A: {...} } — 기준은 predictionCache(기본 예측)이고, 그것이 새로 계산되면 캐시를 버립니다.
  const whatIfImpact = { cache: {}, baseRef: null, running: false, done: 0, total: 0, failed: false, metric: null }; // metric: 'promo'(우승·승격) | 'rel'(강등) | null(팀 상황에 맞춰 자동)
  // cache[fxId] = { H, D, A: {팀: 우승·승격%}, rel: { H, D, A: {팀: 강등%} } } — 같은 시뮬레이션 한 번으로 두 지표를 함께 담습니다.

  function wiEsc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }


  // ===== 승점 6점짜리 경기 판정 (다음 경기 카드 / 경기 비교 창 / 만약에 시뮬레이터가 같은 기준을 씁니다) =====
  // 두 팀의 승점 차가 SIX_PT_GAP 이하이고, 같은 목표선(상위 3위 또는 하위 3위)을 다투는 경기.
  //  - 시뮬레이션 결과(predictionCache)가 있으면: 두 팀 모두 그 선에 들 확률이 5~95% 사이일 때
  //  - 아직 없으면: 두 팀 모두 상위 6위 이내(상위권) / 하위 6위 이내(강등권)일 때
  const SIX_PT_GAP = 3;
  const SIX_PCT_MIN = 5, SIX_PCT_MAX = 95;
  function sixPointerInfo(homeEn, awayEn) {
    try {
      const ranked = getRankedTeams('all');
      const n = ranked.length;
      if (n < 4) return null;
      const ia = ranked.findIndex(t => t.nameEn === homeEn);
      const ib = ranked.findIndex(t => t.nameEn === awayEn);
      if (ia < 0 || ib < 0) return null;
      const gap = Math.abs(ranked[ia].pts - ranked[ib].pts);
      if (gap > SIX_PT_GAP) return null;
      const rows = predictionCache && predictionCache.results;
      const ra = rows && rows.find(r => r.nameEn === homeEn);
      const rb = rows && rows.find(r => r.nameEn === awayEn);
      const inBand = v => typeof v === 'number' && v >= SIX_PCT_MIN && v <= SIX_PCT_MAX;
      let zone = null;
      if (ra && rb) {
        if (inBand(ra.top3Pct) && inBand(rb.top3Pct)) zone = 'top';
        else if (inBand(ra.bottom3Pct) && inBand(rb.bottom3Pct)) zone = 'bottom';
      } else {
        if (ia < 6 && ib < 6) zone = 'top';
        else if (ia >= n - 6 && ib >= n - 6) zone = 'bottom';
      }
      return zone ? { zone, gap } : null;
    } catch (e) { return null; }
  }
  function sixTagHtml(info) {
    if (!info) return '';
    const tip = sixNoteText(info);
    return `<span class="six-tag" title="${wiEsc(tip)}">${isKorean ? '6점짜리' : '6-pointer'}</span>`;
  }
  function sixNoteText(info) {
    const gapTxt = info.gap === 0 ? (isKorean ? '승점 동률' : 'level on points') : (isKorean ? `승점 차 ${info.gap}점` : `${info.gap} pt${info.gap === 1 ? '' : 's'} apart`);
    if (isKorean) {
      const zone = info.zone === 'top' ? '상위 3위 경쟁' : '강등권(하위 3위) 경쟁';
      return `${zone}을 하는 팀끼리의 맞대결이에요 (${gapTxt}). 이기면 내가 +3점, 상대는 +0점이라 결과에 따라 두 팀의 승점 차가 최대 6점 달라져요.`;
    }
    const zone = info.zone === 'top' ? 'the top-3 race' : 'the relegation (bottom-3) race';
    return `Both teams are in ${zone} (${gapTxt}). A win is +3 for you and +0 for them, so the result can swing the gap between them by up to 6 points.`;
  }

  function wiFixtures() {
    if (!whatIfFixturesCache) {
      whatIfFixturesCache = (typeof listRemainingFixturesForWhatIf === 'function') ? listRemainingFixturesForWhatIf() : [];
    }
    return whatIfFixturesCache;
  }

  function wiTeamName(en) {
    const t = leagueData.find(x => x.nameEn === en);
    return t ? (isKorean ? t.nameKo : t.nameEn) : en;
  }

  function wiSig(picks) {
    return Object.keys(picks).sort().map(k => k + '=' + picks[k]).join('|');
  }

  // 선택한 팀 기준 '승(W)/무(D)/패(L)' ↔ 실제 저장값(H=홈승, D=무, A=원정승) 변환
  function wiPickFromView(fx, teamEn, view) {
    if (view === 'D') return 'D';
    return ((view === 'W') === (fx.homeEn === teamEn)) ? 'H' : 'A';
  }
  function wiViewFromPick(fx, teamEn, pick) {
    if (pick === 'D') return 'D';
    return ((pick === 'H') === (fx.homeEn === teamEn)) ? 'W' : 'L';
  }

  function wiSimulateFixture(fixtureId, pick) {
    const key = fixtureId + '=' + pick;
    const pending = wiPendingOutcomes.get(key);
    if (pending) return pending;
    const overrides = { [fixtureId]: pick };
    const simulation = requestPredictWorker({ iterations: WHATIF_ITERATIONS, overrides },
      () => runMonteCarloSimulation(WHATIF_ITERATIONS, overrides))
      .finally(() => wiPendingOutcomes.delete(key));
    wiPendingOutcomes.set(key, simulation);
    return simulation;
  }

  function wiDateText(fx) {
    if (!fx.kickoffDate) return null;
    const [y, mo, d] = fx.kickoffDate.split('-').map(Number);
    const dt = new Date(y, mo - 1, d);
    const time = fx.kickoffTime ? ' ' + fx.kickoffTime : '';
    if (isKorean) return `${mo}.${d}(${WEEKDAY_KO[dt.getDay()]})${time}`;
    return `${dt.toLocaleDateString('en-US', { month: 'short' })} ${d}${time}`;
  }

  // 팀의 남은 경기: 일정이 정해진 경기를 날짜순으로 먼저, 나머지는 상대의 현재 순위순
  function wiTeamFixtures(teamEn) {
    const rankMap = {};
    getRankedTeams('all').forEach((t, i) => { rankMap[t.nameEn] = i; });
    return wiFixtures()
      .filter(fx => fx.homeEn === teamEn || fx.awayEn === teamEn)
      .sort((a, b) => {
        const da = a.kickoffDate ? a.kickoffDate + ' ' + (a.kickoffTime || '') : null;
        const db = b.kickoffDate ? b.kickoffDate + ' ' + (b.kickoffTime || '') : null;
        if (da && db) return da < db ? -1 : (da > db ? 1 : 0);
        if (da) return -1;
        if (db) return 1;
        const oa = a.homeEn === teamEn ? a.awayEn : a.homeEn;
        const ob = b.homeEn === teamEn ? b.awayEn : b.homeEn;
        return (rankMap[oa] || 0) - (rankMap[ob] || 0);
      });
  }

  function wiDeltaChip(delta, isPts, invert) {
    const flat = Math.abs(delta) < (isPts ? WHATIF_FLAT_PTS : WHATIF_FLAT_PCT);
    if (flat) return '<small class="wi-delta wi-delta-flat">≈</small>';
    const good = invert ? delta < 0 : delta > 0;
    const sign = delta > 0 ? '+' : '−';
    const txt = isPts ? Math.abs(delta).toFixed(1) : Math.abs(delta).toFixed(1) + '%p';
    return `<small class="wi-delta ${good ? 'wi-delta-good' : 'wi-delta-bad'}">${sign}${txt}</small>`;
  }

  function wiResultHtml(stale) {
    const res = whatIfState.result;
    if (!res || !predictionCache) return '';
    const baseBy = {};
    predictionCache.results.forEach(r => { baseBy[r.nameEn] = r; });

    // 선택한 팀의 한 줄 요약
    const focusEn = res.focusEn;
    const fs = res.data.results.find(r => r.nameEn === focusEn);
    const fb = baseBy[focusEn];
    let headline = '';
    if (fs && fb) {
      const name = wiTeamName(focusEn);
      const d = fs.promotePct - fb.promotePct;
      const dTxt = Math.abs(d) < WHATIF_FLAT_PCT ? (isKorean ? '변화 없음' : 'no real change') : `${d > 0 ? '+' : '−'}${Math.abs(d).toFixed(1)}%p`;
      headline = isKorean
        ? `<strong>${name}</strong> 우승·승격 확률 ${seasonProbabilityLabel(fb.promotePct)} → <strong>${seasonProbabilityLabel(fs.promotePct)}</strong> (${dTxt})`
        : `<strong>${name}</strong> title / promotion chance ${seasonProbabilityLabel(fb.promotePct)} → <strong>${seasonProbabilityLabel(fs.promotePct)}</strong> (${dTxt})`;
      // 강등 확률이 의미 있는 크기(1% 이상)일 때만 한 줄 덧붙입니다.
      if (fs.relegatePct >= 1 || fb.relegatePct >= 1) {
        const dr = fs.relegatePct - fb.relegatePct;
        const drTxt = Math.abs(dr) < WHATIF_FLAT_PCT ? (isKorean ? '변화 없음' : 'no real change') : `${dr > 0 ? '+' : '−'}${Math.abs(dr).toFixed(1)}%p`;
        headline += isKorean
          ? ` · 강등 확률 ${seasonProbabilityLabel(fb.relegatePct)} → <strong>${seasonProbabilityLabel(fs.relegatePct)}</strong> (${drTxt})`
          : ` · relegation chance ${seasonProbabilityLabel(fb.relegatePct)} → <strong>${seasonProbabilityLabel(fs.relegatePct)}</strong> (${drTxt})`;
      }
    }

    const rows = res.data.results.map(r => {
      const b = baseBy[r.nameEn];
      const name = wiTeamName(r.nameEn);
      const shortName = name.split(' ')[0];
      const cls = [r.nameEn === focusEn ? 'wi-focus' : '', r.nameEn === WHATIF_MY_TEAM_EN ? 'my-team' : ''].join(' ').trim();
      const cell = (val, baseVal, invert) => `<td class="wi-num"><span class="wi-val">${seasonProbabilityLabel(val)}</span>${b ? wiDeltaChip(val - baseVal, false, invert) : ''}</td>`;
      return `<tr class="${cls}">
        <td class="wi-team"><img class="team-logo team-logo-sm" src="${wiEsc(r.logoSrc)}" alt=""><span class="wi-name-full">${name}</span><span class="wi-name-short">${shortName}</span></td>
        ${cell(r.promotePct, b ? b.promotePct : 0, false)}
        ${cell(r.top3Pct, b ? b.top3Pct : 0, false)}
        ${cell(r.relegatePct, b ? b.relegatePct : 0, true)}
        <td class="wi-num"><span class="wi-val">${r.avgFinalPts.toFixed(1)}</span>${(typeof r.ptsP10 === 'number') ? `<small class="wi-range">${r.ptsP10}~${r.ptsP90}</small>` : ''}${b ? wiDeltaChip(r.avgFinalPts - b.avgFinalPts, true, false) : ''}</td>
      </tr>`;
    }).join('');

    const staleNote = stale
      ? `<p class="wi-stale">${isKorean ? '경기 선택이 바뀌었어요. 아래 결과는 이전 선택 기준이에요 — 다시 계산해 주세요.' : 'Your picks changed. The result below reflects the previous picks, so recalculate to update.'}</p>`
      : '';

    return `
      <div class="wi-result${stale ? ' is-stale' : ''}">
        ${staleNote}
        ${headline ? `<p class="wi-headline">${headline}</p>` : ''}
        <div class="table-wrap wi-result-wrap">
          <table class="stats-table wi-result-table">
            <thead><tr>
              <th>${isKorean ? '팀' : 'TEAM'}</th>
              <th>${isKorean ? '우승·승격' : 'TITLE/PROMO'}</th>
              <th>${isKorean ? '상위 3위' : 'TOP 3'}</th>
              <th>${isKorean ? '강등' : 'RELEGATION'}</th>
              <th>${isKorean ? '예상 승점' : 'AVG PTS'}</th>
            </tr></thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
        <p class="wi-foot">${isKorean
          ? `고정한 ${res.fixedCount}경기를 반영해 ${res.data.iterations.toLocaleString()}회 시뮬레이션했어요. 작은 숫자는 기본 예측 대비 변화이며, ±1%p 안쪽(≈)은 시뮬레이션 오차 범위예요.`
          : `${res.data.iterations.toLocaleString()} simulations with ${res.fixedCount} fixed result(s). Small figures show the change vs. the base forecast; changes within ±1%p (≈) are simulation noise.`}</p>
      </div>`;
  }

  function wiImpactValid() {
    if (whatIfImpact.baseRef !== predictionCache) {
      whatIfImpact.cache = {};
      whatIfImpact.baseRef = predictionCache;
    }
    return !!predictionCache;
  }

  // 영향을 어떤 지표로 볼지: 사용자가 고른 값이 있으면 그것, 없으면 강등 위험이 승격 가능성보다 큰 팀은 강등, 아니면 우승·승격.
  function wiImpactMetric(teamEn) {
    if (whatIfImpact.metric) return whatIfImpact.metric;
    const baseRow = predictionCache && predictionCache.results.find(r => r.nameEn === teamEn);
    return (baseRow && baseRow.relegatePct > baseRow.promotePct) ? 'rel' : 'promo';
  }

  // 선택한 팀 기준 승/무/패 각각의 우승·승격(또는 강등) 확률 변화(%p). 캐시가 없으면 null.
  function wiImpactDeltas(fx, teamEn) {
    if (!wiImpactValid()) return null;
    const c = whatIfImpact.cache[fx.id];
    const baseRow = predictionCache.results.find(r => r.nameEn === teamEn);
    if (!c || !baseRow) return null;
    const isRel = wiImpactMetric(teamEn) === 'rel';
    const src = isRel ? c.rel : c;
    const base = isRel ? baseRow.relegatePct : baseRow.promotePct;
    const out = {};
    for (const view of ['W', 'D', 'L']) {
      const v = src[wiPickFromView(fx, teamEn, view)][teamEn];
      out[view] = (typeof v === 'number' ? v : 0) - base;
    }
    return out;
  }

  function runWiImpact() {
    if (whatIfImpact.running || !wiImpactValid()) return;
    const teamEn = whatIfState.teamEn;
    const todo = wiTeamFixtures(teamEn).filter(fx => !whatIfImpact.cache[fx.id]);
    if (!todo.length) { renderWhatIf(); return; }
    const baseRef = predictionCache;
    whatIfImpact.running = true;
    whatIfImpact.failed = false;
    whatIfImpact.done = 0;
    whatIfImpact.total = todo.length;
    renderWhatIf();
    const toMap = (data, key) => {
      const m = {};
      data.results.forEach(r => { m[r.nameEn] = r[key]; });
      return m;
    };
    (async function () {
      try {
        // 스피너가 먼저 그려진 뒤에 계산을 시작합니다(워커를 못 쓰는 환경 대비).
        await new Promise(resolve => requestAnimationFrame(() => setTimeout(resolve, 30)));
        for (const fx of todo) {
          const entry = { rel: {} };
          for (const pick of ['H', 'D', 'A']) {
            const data = await wiSimulateFixture(fx.id, pick);
            entry[pick] = toMap(data, 'promotePct');
            entry.rel[pick] = toMap(data, 'relegatePct');
          }
          if (whatIfImpact.baseRef !== baseRef) break; // 계산 도중 기본 예측이 새로 계산됨 → 낡은 값은 버림
          whatIfImpact.cache[fx.id] = entry;
          whatIfImpact.done++;
          renderWhatIf();
        }
      } catch (err) {
        console.error('경기별 우승확률 영향 계산 중 오류:', err);
        whatIfImpact.failed = true;
      } finally {
        whatIfImpact.running = false;
        renderWhatIf();
      }
    })();
  }

  function wiNextScheduledFixture() {
    const now = Date.now();
    return wiFixtures().find(fx => (fx.homeEn === WHATIF_MY_TEAM_EN || fx.awayEn === WHATIF_MY_TEAM_EN)
      && fx.kickoffDate && kickoffUTCMillis(fx.kickoffDate, fx.kickoffTime || '23:59') > now
      && !pendingLeagueResultForFixture(fx));
  }

  function wiTitleScenarioState(signature) {
    if (!wiTitleScenarioCache.has(signature)) {
      const model = prsState.model?.sig === signature ? prsState.model : prsLoadCache(signature);
      const cached = model?.scen;
      const outcomes = wiTitleScenarioViews.every(view => Number.isFinite(cached?.[view])) ? cached : null;
      wiTitleScenarioCache.set(signature, { outcomes, pending: null, failed: false });
    }
    return wiTitleScenarioCache.get(signature);
  }

  function wiLoadTitleScenarios(fx, state) {
    if (state.outcomes) return Promise.resolve(state.outcomes);
    if (state.pending) return state.pending;
    state.failed = false;
    state.pending = (async () => {
      const outcomes = {};
      for (const view of wiTitleScenarioViews) {
        const data = await wiSimulateFixture(fx.id, wiPickFromView(fx, WHATIF_MY_TEAM_EN, view));
        const pct = prsChampPct(data, WHATIF_MY_TEAM_EN);
        if (!Number.isFinite(pct) || data.whatIfFixedCount !== 1) throw new Error('The requested match result was not simulated');
        outcomes[view] = pct;
      }
      state.outcomes = outcomes;
      return outcomes;
    })().catch(error => {
      state.failed = true;
      throw error;
    }).finally(() => {
      state.pending = null;
      if (currentView === 'predict' && predictTab === 'outlook') renderWhatIfQuick();
    });
    return state.pending;
  }

  function renderWhatIfQuick() {
    const host = document.getElementById('whatIfQuick');
    const resultHost = document.getElementById('whatIfQuickResult');
    if (!host || !resultHost) return;
    const fx = wiNextScheduledFixture();
    if (!fx) {
      host.replaceChildren();
      const hasRemaining = wiTeamFixtures(WHATIF_MY_TEAM_EN).length > 0;
      resultHost.textContent = hasRemaining
        ? (isKorean ? '날짜가 정해진 다음 리그 경기가 아직 없어요.' : 'The next league fixture does not have a confirmed date yet.')
        : (isKorean ? '남은 리그 경기가 없어요.' : 'There are no league matches remaining.');
      return;
    }
    const base = prsChampPct(predictionCache, WHATIF_MY_TEAM_EN);
    const hasBase = Number.isFinite(base);
    const state = hasBase ? wiTitleScenarioState(prsSignature(getRankedTeams('all'), fx)) : null;
    const load = () => wiLoadTitleScenarios(fx, state).catch(error => console.warn('Next-match scenarios failed:', error));
    if (state && !state.outcomes && !state.pending && !state.failed && currentView === 'predict' && predictTab === 'outlook') load();

    const home = fx.homeEn === WHATIF_MY_TEAM_EN;
    const opponent = home ? fx.awayEn : fx.homeEn;
    const opponentLogo = home ? fx.awayLogo : fx.homeLogo;
    const date = formatKickoff(fx) || wiDateText(fx);
    const upcoming = isKorean ? (home ? '홈' : '원정') : (home ? 'Home' : 'Away');
    const options = isKorean ? { W: '승리', D: '무승부', L: '패배' } : { W: 'Win', D: 'Draw', L: 'Loss' };
    const outcomes = state?.outcomes;
    const baseText = hasBase ? seasonProbabilityLabel(base) : '';
    const tiles = wiTitleScenarioViews.map(view => {
      const value = outcomes ? seasonProbabilityLabel(outcomes[view]) : '–';
      const delta = outcomes ? parseFloat(value) - parseFloat(baseText) : 0;
      const change = `${delta > 0 ? '+' : ''}${delta.toFixed(1)}${isKorean ? '%p' : ' pp'}`;
      return `<div class="pms-tile" data-wi-quick-outcome="${view}">
        <div class="pms-tile-label">${options[view]}</div>
        <div class="pms-tile-value">${value}</div>
        ${outcomes ? `<div class="pms-tile-sub">${isKorean ? '기본 대비' : 'vs base'} ${change}</div>` : ''}
      </div>`;
    }).join('');
    const baseHtml = hasBase ? `${isKorean ? '기본 우승 확률' : 'Base title chance'} <strong>${baseText}</strong>` : '';
    const status = state?.failed
      ? (isKorean ? '결과별 확률 계산에 실패했어요.' : 'Could not calculate the result scenarios.')
      : !hasBase && !predictionRunning
        ? (isKorean ? '아래에서 기본 예측을 다시 계산해 주세요.' : 'Re-run the base forecast below to continue.')
        : !outcomes ? (isKorean ? '결과별 우승 확률을 계산하는 중이에요.' : 'Calculating the title chances…') : '';
    const headline = `${baseHtml ? `<span>${baseHtml}</span>` : ''}${status ? `<span>${status}</span>` : ''}`;
    host.innerHTML = `
      <div class="wi-quick-fixture">
        ${opponentLogo ? `<img class="team-logo" src="${wiEsc(opponentLogo)}" alt="">` : ''}
        <div><strong>vs ${wiEsc(wiTeamName(opponent))}</strong><p class="wi-quick-note">${wiEsc(date)} · ${upcoming}</p></div>
      </div>
      <div class="pms-tiles wi-quick-outcomes" role="group" aria-label="${isKorean ? '다음 경기 결과별 우승 확률' : 'Title chances by next match result'}">
        ${tiles}
      </div>
      ${state?.failed ? `<button type="button" class="wi-btn wi-quick-retry">${isKorean ? '다시 시도' : 'Retry'}</button>` : ''}`;
    if (resultHost.innerHTML !== headline) resultHost.innerHTML = headline;
    const retry = host.querySelector('.wi-quick-retry');
    if (retry) retry.onclick = () => {
      if (wiNextScheduledFixture()?.id === fx.id) load();
      renderWhatIfQuick();
    };
  }

  function renderWhatIf() {
    renderWhatIfQuick();
    const advanced = document.getElementById('whatIfAdvanced');
    if (!advanced) return;
    advanced.ontoggle = () => { if (advanced.open) renderWhatIf(); };
    if (!advanced.open) return;
    const body = document.getElementById('whatIfBody');
    if (!body) return;
    wiWire(body);

    const fixtures = wiFixtures();
    if (!fixtures.length) {
      body.innerHTML = `<p class="wi-empty">${isKorean ? '남은 경기가 없어요.' : 'No remaining fixtures.'}</p>`;
      return;
    }

    const teamEn = whatIfState.teamEn;
    const teamFx = wiTeamFixtures(teamEn);
    const teamNameTxt = wiTeamName(teamEn);
    const picks = whatIfState.picks;
    const totalPicks = Object.keys(picks).length;
    const teamPicks = teamFx.filter(fx => picks[fx.id]).length;
    const otherPicks = totalPicks - teamPicks;

    const teamOptions = getRankedTeams('all').map(t =>
      `<option value="${wiEsc(t.nameEn)}"${t.nameEn === teamEn ? ' selected' : ''}>${isKorean ? t.nameKo : t.nameEn}</option>`
    ).join('');

    // 경기별 우승확률 영향(캐시된 것만): 가장 크게 갈리는 경기를 '승부처'로 표시
    const impactMap = {};
    let keyId = null, keySwing = WHATIF_FLAT_PCT;
    teamFx.forEach(fx => {
      const d = wiImpactDeltas(fx, teamEn);
      if (!d) return;
      impactMap[fx.id] = d;
      const swing = Math.max(d.W, d.D, d.L) - Math.min(d.W, d.D, d.L);
      if (swing >= keySwing) { keySwing = swing; keyId = fx.id; }
    });
    const impactCached = teamFx.filter(fx => impactMap[fx.id]).length;
    const impactAll = impactCached === teamFx.length && teamFx.length > 0;
    const impactMetric = wiImpactMetric(teamEn);
    const impactIsRel = impactMetric === 'rel';
    const impactLabel = whatIfImpact.running
      ? (isKorean ? `계산 중... ${whatIfImpact.done}/${whatIfImpact.total}` : `Calculating... ${whatIfImpact.done}/${whatIfImpact.total}`)
      : (impactAll ? (isKorean ? '경기별 영향 계산 완료' : 'Impact calculated')
        : (isKorean ? '경기별 승격·강등 확률 영향 보기' : 'Show promotion / relegation impact per game'));
    const impactCanRun = !!predictionCache && !whatIfImpact.running && !impactAll;
    const metricToggle = `<span class="wi-metric" role="group">
          <button type="button" class="wi-chip${impactIsRel ? '' : ' is-on'}" data-wi-action="metric-promo" aria-pressed="${!impactIsRel}">${isKorean ? '우승·승격' : 'Title/Promo'}</button>
          <button type="button" class="wi-chip${impactIsRel ? ' is-on' : ''}" data-wi-action="metric-rel" aria-pressed="${impactIsRel}">${isKorean ? '강등' : 'Relegation'}</button>
        </span>`;
    const impactBar = `<div class="wi-impact-bar">
        <button type="button" class="wi-chip" data-wi-action="impact"${impactCanRun ? '' : ' disabled'}>${impactLabel}</button>
        ${metricToggle}
        <span class="wi-impact-note">${whatIfImpact.failed
          ? (isKorean ? '계산에 실패했어요. 다시 시도해 주세요.' : 'Calculation failed. Please try again.')
          : (impactCached
            ? (isKorean ? `각 버튼 아래 숫자는 그 경기만 고정했을 때 ${teamNameTxt}의 ${impactIsRel ? '강등' : '우승·승격'} 확률 변화(기본 예측 대비)예요.${impactIsRel ? ' 강등은 내려갈수록(초록) 좋은 변화예요.' : ''} 다른 경기를 이미 골랐어도 값은 그대로예요.` : `Numbers under each button show the change in ${teamNameTxt}'s ${impactIsRel ? 'relegation' : 'title / promotion'} chance if only that game is fixed (vs. the base forecast), regardless of your other picks.`)
            : (isKorean ? '경기당 3번씩 시뮬레이션해서 시간이 조금 걸려요(처음 한 번만).' : 'Runs 3 simulations per game, so it takes a moment (first time only).'))}</span>
      </div>`;

    const rowsHtml = teamFx.map(fx => {
      const isHome = fx.homeEn === teamEn;
      const oppEn = isHome ? fx.awayEn : fx.homeEn;
      const oppLogo = isHome ? fx.awayLogo : fx.homeLogo;
      const cur = picks[fx.id] ? wiViewFromPick(fx, teamEn, picks[fx.id]) : null;
      const dateTxt = wiDateText(fx);
      const dl = impactMap[fx.id] || null;
      const btn = (view, labelKo, labelEn, cls) =>
        `<div class="wi-cell"><button type="button" class="wi-btn ${cls}${cur === view ? ' is-on' : ''}" data-wi-id="${wiEsc(fx.id)}" data-wi-view="${view}" aria-pressed="${cur === view}">${isKorean ? labelKo : labelEn}</button>${dl ? wiDeltaChip(dl[view], false, impactIsRel) : ''}</div>`;
      const isKey = !!dl && fx.id === keyId;
      return `<div class="wi-row${cur ? ' is-picked' : ''}${isKey ? ' is-key' : ''}">
        <div class="wi-match">
          <img class="team-logo team-logo-sm" src="${wiEsc(oppLogo)}" alt="">
          <span class="wi-opp">${wiTeamName(oppEn)}</span>
          <span class="wi-ha ${isHome ? 'wi-ha-home' : 'wi-ha-away'}">${isHome ? (isKorean ? '홈' : 'H') : (isKorean ? '원정' : 'A')}</span>
          <span class="wi-date${dateTxt ? '' : ' wi-date-tbd'}">${dateTxt || (isKorean ? '일정 미정' : 'TBD')}</span>
          ${sixTagHtml(sixPointerInfo(fx.homeEn, fx.awayEn))}
          ${isKey ? `<span class="wi-key-tag">${isKorean ? '승부처' : 'Key game'}</span>` : ''}
        </div>
        <div class="wi-btns" role="group">
          ${btn('W', '승', 'W', 'wi-btn-w')}${btn('D', '무', 'D', 'wi-btn-d')}${btn('L', '패', 'L', 'wi-btn-l')}
        </div>
      </div>`;
    }).join('');

    const canRun = !!predictionCache && totalPicks > 0 && !whatIfState.running;
    const stale = !!(whatIfState.result && whatIfState.result.sig !== wiSig(picks));
    const runLabel = whatIfState.running
      ? (isKorean ? '계산 중...' : 'Calculating...')
      : (isKorean ? '이 시나리오로 다시 계산' : 'Recalculate with these picks');
    const hint = !predictionCache
      ? (isKorean ? '기본 예측 계산이 끝나면 사용할 수 있어요.' : 'Available once the base forecast finishes.')
      : (totalPicks === 0 ? (isKorean ? '경기 결과를 하나 이상 골라 주세요.' : 'Pick at least one result.') : '');

    body.innerHTML = `
      <div class="wi-controls">
        <label class="wi-select-wrap"><span class="wi-select-label">${isKorean ? '팀 선택' : 'Team'}</span>
          <select id="whatIfTeamSelect" class="wi-select">${teamOptions}</select>
        </label>
        <div class="wi-presets">
          <button type="button" class="wi-chip" data-wi-action="all-win">${isKorean ? '전승' : 'Win all'}</button>
          <button type="button" class="wi-chip" data-wi-action="home-win">${isKorean ? '홈 전승' : 'Win all home'}</button>
          <button type="button" class="wi-chip" data-wi-action="all-loss">${isKorean ? '전패' : 'Lose all'}</button>
          <button type="button" class="wi-chip wi-chip-ghost" data-wi-action="clear-team">${isKorean ? '이 팀 선택 해제' : 'Clear this team'}</button>
        </div>
      </div>
      <p class="wi-sub">${isKorean
        ? `${teamNameTxt} 남은 ${teamFx.length}경기 · 결과는 ${teamNameTxt} 기준이에요. 고르지 않은 경기는 시뮬레이션에 맡겨요.`
        : `${teamNameTxt}: ${teamFx.length} remaining games · results are from ${teamNameTxt}'s side. Unpicked games are simulated as usual.`}</p>
      ${impactBar}
      <div class="wi-list">${rowsHtml}</div>
      <div class="wi-actions">
        <span class="wi-count">${isKorean
          ? `고정한 경기 ${totalPicks}개${otherPicks > 0 ? ` (다른 팀 경기 ${otherPicks}개 포함)` : ''}`
          : `${totalPicks} fixed${otherPicks > 0 ? ` (${otherPicks} from other teams)` : ''}`}</span>
        <button type="button" class="wi-chip wi-chip-ghost" data-wi-action="reset"${totalPicks ? '' : ' disabled'}>${isKorean ? '전체 초기화' : 'Reset all'}</button>
        <button type="button" class="wi-run" data-wi-action="run"${canRun ? '' : ' disabled'}>${runLabel}</button>
      </div>
      ${hint ? `<p class="wi-hint">${hint}</p>` : ''}
      ${whatIfState.failed ? `<p class="wi-hint wi-error">${isKorean ? '계산에 실패했어요. 잠시 후 다시 시도해 주세요.' : 'Calculation failed. Please try again.'}</p>` : ''}
      ${wiResultHtml(stale)}`;
    attachImageFallback();
    refreshScrollFadeHints();
  }

  function wiWire(body) {
    if (whatIfState.wired) return;
    whatIfState.wired = true;
    body.addEventListener('change', e => {
      if (e.target && e.target.id === 'whatIfTeamSelect') {
        whatIfState.teamEn = e.target.value;
        renderWhatIf();
      }
    });
    body.addEventListener('click', e => {
      const t = e.target.closest('[data-wi-view],[data-wi-action]');
      if (!t || t.disabled) return;
      const teamEn = whatIfState.teamEn;
      const byId = {};
      wiFixtures().forEach(fx => { byId[fx.id] = fx; });

      if (t.dataset.wiView) {
        const fx = byId[t.dataset.wiId];
        if (!fx) return;
        const pick = wiPickFromView(fx, teamEn, t.dataset.wiView);
        if (whatIfState.picks[fx.id] === pick) delete whatIfState.picks[fx.id];
        else whatIfState.picks[fx.id] = pick;
        renderWhatIf();
        return;
      }

      const teamFx = wiTeamFixtures(teamEn);
      switch (t.dataset.wiAction) {
        case 'all-win':
          teamFx.forEach(fx => { whatIfState.picks[fx.id] = wiPickFromView(fx, teamEn, 'W'); });
          break;
        case 'all-loss':
          teamFx.forEach(fx => { whatIfState.picks[fx.id] = wiPickFromView(fx, teamEn, 'L'); });
          break;
        case 'home-win':
          // 홈 경기는 승리로 고정하고, 원정 경기는 선택을 풀어 시뮬레이션에 맡깁니다.
          teamFx.forEach(fx => {
            if (fx.homeEn === teamEn) whatIfState.picks[fx.id] = 'H';
            else delete whatIfState.picks[fx.id];
          });
          break;
        case 'clear-team':
          teamFx.forEach(fx => { delete whatIfState.picks[fx.id]; });
          break;
        case 'reset':
          whatIfState.picks = {};
          whatIfState.result = null;
          break;
        case 'run':
          runWhatIfSimulation();
          return;
        case 'impact':
          runWiImpact();
          return;
        case 'metric-promo':
          whatIfImpact.metric = 'promo';
          break;
        case 'metric-rel':
          whatIfImpact.metric = 'rel';
          break;
        default:
          return;
      }
      renderWhatIf();
    });
  }

  function runWhatIfSimulation() {
    if (whatIfState.running || !predictionCache) return;
    const picks = Object.assign({}, whatIfState.picks);
    const fixedCount = Object.keys(picks).length;
    if (!fixedCount) return;
    const focusEn = whatIfState.teamEn;
    whatIfState.running = true;
    whatIfState.failed = false;
    renderWhatIf();
    requestPredictWorker({ iterations: WHATIF_ITERATIONS, overrides: picks }, () => runMonteCarloSimulation(WHATIF_ITERATIONS, picks))
      .then(data => {
        whatIfState.result = { data, sig: wiSig(picks), fixedCount, focusEn };
      })
      .catch(err => {
        console.error('만약에 시뮬레이션 실행 중 오류:', err);
        whatIfState.failed = true;
      })
      .then(() => {
        whatIfState.running = false;
        renderWhatIf();
      });
  }

  // ===== 순위별 확률표 (팀 × "N위 이내") =====
  // 칸 값은 몬테카를로 결과(predictionCache.results[].rankPcts)의 누적 확률입니다.
  // 승점만으로 이미 정해진 칸은 확률 대신 "확보"/"불가"로 덮어씁니다 (매직넘버와 같은
  // 보수적 가정: 동률은 미정으로 취급, 팀 간 맞대결은 고려하지 않음).
  //  - 확보: 내가 남은 경기를 전부 져도(승점 그대로), 나를 넘을 수 있는 팀이 N-1팀 이하
  //  - 불가: 내가 남은 경기를 전부 이겨도, 이미 나를 확실히 앞선 팀이 N팀 이상
  function renderRankProbMatrix() {
    const table = document.getElementById('rankProbMatrix');
    if (!table || !predictionCache) return;

    const results = predictionCache.results || [];
    const teamCount = results.length;
    const overview = document.getElementById('uxRankSummary');
    if (overview) overview.replaceChildren();
    if (teamCount < 2) {
      table.innerHTML = '';
      if (overview) overview.textContent = isKorean ? '비교할 팀이 부족해요.' : 'Not enough teams to compare.';
      return;
    }

    const ranked = getRankedTeams('all');
    const ctx = getMagicNumberContext(ranked);
    const byEn = {};
    ranked.forEach(t => { byEn[t.nameEn] = t; });

    const releg1st = LEAGUE_RULES.relegate > 0 ? teamCount - LEAGUE_RULES.relegate + 1 : null;
    const promoEdge = LEAGUE_RULES.promote > 0 ? LEAGUE_RULES.promote + 1 : null;
    const cols = [];
    for (let k = teamCount - 1; k >= 1; k--) cols.push(k); // 14위 ... 1위 (꼴찌=15위 칸은 항상 '확보'라 표시하지 않음)

    const lockLabel = isKorean ? '확보' : 'Locked';
    const outLabel = isKorean ? '불가' : 'Out';

    let html = '<thead><tr><th class="rpm-team-h">' + (isKorean ? '팀' : 'TEAM') + '</th>';
    cols.forEach(k => {
      const cls = k === promoEdge ? ' rpm-col-promo' : (k === releg1st ? ' rpm-col-safe' : '');
      html += `<th class="rpm-col${cls}">${isKorean ? k + '위' : k}</th>`;
    });
    html += '</tr></thead><tbody>';

    results.forEach(r => {
      const team = byEn[r.nameEn];
      const name = isKorean ? r.nameKo : r.nameEn;
      const shortName = name.split(' ')[0];
      const mine = r.nameEn === 'Chizumulu United FC' ? ' rpm-mine' : '';

      let better = 0, worse = 0;
      if (team) {
        const myMax = ctx.maxPoints(team);
        ranked.forEach(o => {
          if (o.nameEn === team.nameEn) return;
          if (ctx.maxPoints(o) >= team.pts) better++;   // 최악의 경우 나를 넘거나 동률 가능
          if (o.pts > myMax) worse++;                   // 이미 확실히 나보다 위
        });
      }

      html += `<tr class="${mine.trim()}"><td class="rpm-team"><img class="team-logo" src="${r.logoSrc}" data-en-name="${r.nameEn}" alt="${r.nameEn}"><span class="pt-team-name-full">${name}</span><span class="pt-team-name-short">${shortName}</span></td>`;

      cols.forEach(k => {
        const colCls = k === promoEdge ? ' rpm-col-promo' : (k === releg1st ? ' rpm-col-safe' : '');
        if (team && better + 1 <= k) {
          html += `<td class="rpm-cell rpm-lock${colCls}">${lockLabel}</td>`;
        } else if (team && worse + 1 > k) {
          html += `<td class="rpm-cell rpm-out${colCls}">${outLabel}</td>`;
        } else if (Array.isArray(r.rankPcts)) {
          let p = 0;
          for (let i = 0; i < k; i++) p += r.rankPcts[i] || 0;
          p = Math.min(100, p);
          let txt;
          if (p >= 99.5) txt = '>99';
          else if (p > 0 && p < 0.5) txt = '<1';
          else txt = String(Math.round(p));
          const alpha = (Math.min(100, p) / 100 * 0.5).toFixed(3);
          const strong = p >= 50 ? ' rpm-strong' : '';
          html += `<td class="rpm-cell rpm-pct${strong}${colCls}" style="--rpm-a:${alpha}">${txt}</td>`;
        } else {
          html += `<td class="rpm-cell rpm-out${colCls}">-</td>`;
        }
      });
      html += '</tr>';
    });
    html += '</tbody>';
    table.innerHTML = html;
    const club = results.find(r => r.nameEn === 'Chizumulu United FC');
    const full = document.getElementById('uxRankFull');
    if (full) full.hidden = false;
    if (full) full.ontoggle = () => { if (full.open) refreshScrollFadeHints(); };
    if (overview && Array.isArray(club?.rankPcts)) {
      const bars = [1,2,3,5].filter(n => n < teamCount).map(n => {
        const pct = Math.min(100,club.rankPcts.slice(0,n).reduce((sum,value)=>sum+value,0));
        const label = isKorean ? (n === 1 ? '우승' : n+'위 이내') : (n === 1 ? 'Title' : 'Top '+n);
        const value = pct > 0 && pct < .05 ? '&lt;0.1' : pct < 100 && pct >= 99.95 ? '&gt;99.9' : pct.toFixed(1);
        return `<div class="ux-rate"><span>${label}</span><i aria-hidden="true"><i style="width:${pct}%"></i></i><b>${value}%</b></div>`;
      });
      overview.innerHTML = `<div class="ux-ranks"><strong>${isKorean ? '치유의 최종 순위 전망' : 'Chizumulu · projected finish'}</strong>
        ${bars.join('')}<small>${isKorean ? '상위 순위에 들 확률을 포함한 누적 확률이에요.' : 'Each bar includes all higher finishes.'}</small></div>`;
    } else if (full) full.open = true;
  }

  // ===== 경우의 수 표 (팀별 최종 승점 시나리오 비교) =====
  // 남은 경기를 어떻게 치르면 최종 승점이 몇 점이 되는지를, 고른 팀(최대 4팀)끼리 같은 행(=같은 최종 승점)에
  // 맞춰 나란히 보여줍니다. 같은 승점을 만드는 W-D-L 조합은 여러 개라 승수가 가장 많은 조합만 표시합니다.
  // 우승선/잔류선은 몬테카를로 결과(rankLines)의 중앙값을 그대로 씁니다(시뮬레이션 전에는 구분선 없이 표만 보여줌).
  const SCENARIO_MAX_TEAMS = 4;
  const SCENARIO_ACCENTS = [
    { a: '#2b3d73', bg: 'rgba(43, 61, 115, 0.14)' },
    { a: '#1f6fb5', bg: 'rgba(31, 111, 181, 0.14)' },
    { a: '#d9601a', bg: 'rgba(217, 96, 26, 0.15)' },
    { a: '#2e7d6b', bg: 'rgba(46, 125, 107, 0.15)' }
  ];
  let scenarioSelected = null; // 선택된 팀 nameEn 배열
  let scenarioPickerBound = false;
  let scenarioShowDanger = false; // 우승선 미만 행 펼침 여부 (기본: 접힘)

  function scenarioDefaultSelection(ranked) {
    const meIdx = ranked.findIndex(t => t.nameEn === 'Chizumulu United FC');
    if (meIdx < 0) return ranked.slice(0, SCENARIO_MAX_TEAMS).map(t => t.nameEn);
    const picks = [meIdx];
    for (let d = 1; picks.length < SCENARIO_MAX_TEAMS && d < ranked.length; d++) {
      if (meIdx - d >= 0 && picks.length < SCENARIO_MAX_TEAMS) picks.push(meIdx - d);
      if (meIdx + d < ranked.length && picks.length < SCENARIO_MAX_TEAMS) picks.push(meIdx + d);
    }
    picks.sort((x, y) => x - y);
    return picks.map(i => ranked[i].nameEn);
  }

  // gain점을 n경기로 만드는 승·무·패 (승수 최대 조합). 만들 수 없으면 null
  function scenarioRecord(gain, n) {
    if (gain < 0 || gain > 3 * n) return null;
    const w = Math.floor(gain / 3), d = gain % 3;
    if (w + d > n) return null; // 예: 3n-1점은 n경기로 만들 수 없음
    return { w, d, l: n - w - d };
  }

  function bindScenarioPicker() {
    if (scenarioPickerBound) return;
    const picker = document.getElementById('scenarioPicker');
    if (!picker) return;
    scenarioPickerBound = true;
    const tbl = document.getElementById('scenarioTable');
    if (tbl) tbl.addEventListener('click', function(e) {
      if (!e.target.closest('[data-sc-toggle]')) return;
      scenarioShowDanger = !scenarioShowDanger;
      renderScenarioTable();
    });
    picker.addEventListener('click', function(e) {
      const btn = e.target.closest('button');
      if (!btn) return;
      const ranked = getRankedTeams('all');
      if (btn.hasAttribute('data-reset')) {
        scenarioSelected = scenarioDefaultSelection(ranked);
      } else {
        const key = btn.getAttribute('data-team');
        if (!key) return;
        scenarioSelected = (scenarioSelected || []).slice();
        const at = scenarioSelected.indexOf(key);
        if (at >= 0) {
          if (scenarioSelected.length > 1) scenarioSelected.splice(at, 1);
        } else {
          scenarioSelected.push(key);
          if (scenarioSelected.length > SCENARIO_MAX_TEAMS) scenarioSelected.shift();
        }
      }
      renderScenarioTable();
    });
  }

  function renderScenarioTable() {
    const table = document.getElementById('scenarioTable');
    const picker = document.getElementById('scenarioPicker');
    if (!table || !picker) return;
    bindScenarioPicker();

    const ranked = getRankedTeams('all');
    const ctx = getMagicNumberContext(ranked);
    if (!ctx) { table.innerHTML = ''; picker.innerHTML = ''; return; }

    const names = ranked.map(t => t.nameEn);
    if (!scenarioSelected) scenarioSelected = scenarioDefaultSelection(ranked);
    scenarioSelected = scenarioSelected.filter(n => names.indexOf(n) >= 0);
    if (!scenarioSelected.length) scenarioSelected = scenarioDefaultSelection(ranked);

    // 팀 선택 칩 (순위순)
    picker.innerHTML = ranked.map((t, i) => {
      const nm = isKorean ? t.nameKo : t.nameEn;
      const on = scenarioSelected.indexOf(t.nameEn) >= 0;
      const mine = t.nameEn === 'Chizumulu United FC';
      return `<button type="button" class="sc-chip-btn${on ? ' active' : ''}${mine ? ' mine' : ''}" data-team="${t.nameEn}"><b>${i + 1}</b>${nm.split(' ')[0]}</button>`;
    }).join('') + `<button type="button" class="sc-reset" data-reset="1">${isKorean ? '초기화' : 'Reset'}</button>`;

    // 선택 팀을 현재 순위순으로 정렬해 열 구성
    const cols = ranked
      .map((t, i) => ({ t, rank: i + 1 }))
      .filter(o => scenarioSelected.indexOf(o.t.nameEn) >= 0)
      .map((o, ci) => {
        const n = Math.max(0, ctx.seasonGames - o.t.played);
        return { team: o.t, rank: o.rank, n, pts: o.t.pts, maxPts: o.t.pts + n * 3, accent: SCENARIO_ACCENTS[ci % SCENARIO_ACCENTS.length] };
      });

    const topPts = Math.max.apply(null, cols.map(c => c.maxPts));
    const lowPts = Math.min.apply(null, cols.map(c => c.pts));

    // 우승선/잔류선 (시뮬레이션 중앙값)
    let titleLine = null, safeLine = null;
    if (predictionCache && Array.isArray(predictionCache.rankLines)) {
      const lines = predictionCache.rankLines;
      titleLine = lines[0] ? lines[0].p50 : null;
      safeLine = LEAGUE_RULES.relegate > 0 ? lines[ctx.safeSlots - 1]?.p50 ?? null : null;
    }

    // 헤더
    let head = `<thead><tr><th class="sc-pts-h" rowspan="2">${isKorean ? '최종 승점' : 'FINAL PTS'}</th>`;
    cols.forEach(c => {
      const nm = isKorean ? c.team.nameKo : c.team.nameEn;
      const mine = c.team.nameEn === 'Chizumulu United FC' ? ' sc-mine' : '';
      head += `<th class="sc-team-h${mine}" colspan="3" style="--sc-a:${c.accent.a}">${isKorean ? `현재 ${c.rank}위` : `#${c.rank}`} · ${c.pts}${isKorean ? '점' : ' pts'}<br><img class="team-logo" src="${c.team.logoSrc}" data-en-name="${c.team.nameEn}" alt="${c.team.nameEn}">${nm.split(' ')[0]}<small>${isKorean ? `잔여 ${c.n}경기` : `${c.n} left`}</small></th>`;
    });
    head += '</tr><tr>';
    cols.forEach(() => {
      head += `<th class="sc-sub-h sc-sub-first">${isKorean ? '승' : 'W'}</th><th class="sc-sub-h">${isKorean ? '무' : 'D'}</th><th class="sc-sub-h">${isKorean ? '패' : 'L'}</th>`;
    });
    head += '</tr></thead>';

    // 본문: 최종 승점 내림차순
    let body = '<tbody>';
    let prevZone = null;
    let rowCount = 0;
    let dangerTotal = 0;
    for (let F = topPts; F >= lowPts; F--) {
      const recs = cols.map(c => scenarioRecord(F - c.pts, c.n));
      if (!recs.some(r => r)) continue;

      let zone = '';
      if (titleLine !== null && safeLine !== null) {
        zone = F >= titleLine ? 'title' : (F >= safeLine ? 'safe' : 'danger');
      }
      const edge = zone && prevZone !== null && zone !== prevZone;
      const tag = (zone && zone !== prevZone && (zone === 'title' || zone === 'safe'))
        ? `<em>${zone === 'title' ? (isKorean ? '우승선' : 'TITLE') : (isKorean ? '잔류선' : 'SAFE')}</em>` : '';
      if (zone) prevZone = zone;
      if (zone === 'safe' || zone === 'danger') {
        dangerTotal++; // 우승선 미만(잔류선 위·아래 모두) 행 개수
        if (!scenarioShowDanger) continue; // 접힌 상태에서는 우승선 미만 행을 건너뜀
      }

      body += `<tr class="${zone ? 'sc-zone-' + zone : ''}${edge ? ' sc-edge' : ''}"><td class="sc-pts">${F}${tag}</td>`;
      recs.forEach((r, ci) => {
        const st = `style="--sc-bg:${cols[ci].accent.bg}"`;
        if (!r) {
          body += `<td class="sc-team-first"></td><td></td><td></td>`;
        } else {
          body += `<td class="sc-rec sc-w sc-team-first" ${st}>${r.w}</td><td class="sc-rec sc-d" ${st}>${r.d}</td><td class="sc-rec sc-l" ${st}>${r.l}</td>`;
        }
      });
      body += '</tr>';
      rowCount++;
    }
    if (dangerTotal > 0) {
      const label = scenarioShowDanger
        ? (isKorean ? '우승선 미만 접기 ▲' : 'Hide below title line ▲')
        : (isKorean ? `우승선 미만 ${dangerTotal}개 승점 펼치기 ▼` : `Show ${dangerTotal} more point totals below the title line ▼`);
      body += `<tr class="sc-toggle-row"><td colspan="${1 + cols.length * 3}"><button type="button" class="sc-toggle-btn" data-sc-toggle="1" aria-expanded="${scenarioShowDanger}">${label}</button></td></tr>`;
    }
    body += '</tbody>';

    table.innerHTML = (rowCount + dangerTotal)
      ? head + body
      : `<tbody><tr><td class="sc-empty-msg">${isKorean ? '표시할 경우의 수가 없어요.' : 'No scenarios to show.'}</td></tr></tbody>`;

    attachImageFallback();
    refreshScrollFadeHints();
  }

  // ===== 예상 득점(xG) vs 실제 득점 산점도 =====
  // AI 트랙레코드(computeAiPredictionTrackRecord)가 이미 갖고 있는 "그 경기 직전까지의
  // 데이터로 예측했다면"의 기대 득점(expectedHomeGoals/expectedAwayGoals — 반올림 전
  // 연속값이라 xG에 가깝습니다)과 실제 스코어를 그대로 재사용합니다. 경기 하나당
  // 홈/원정 쪽에서 한 점씩, 총 두 점을 찍습니다. 새 차트 인프라를 만들지 않고
  // renderScatterPlot()과 같은 svgEl()/chartTheme()/CSS 클래스를 그대로 씁니다.
  function renderXgScatterPlot(track) {
    const svg = document.getElementById('xgScatterSvg');
    if (!svg) return;
    svg.innerHTML = '';

    const rows = (track && track.rows) || [];
    const points = [];
    rows.forEach(r => {
      points.push({
        expected: r.expectedHomeGoals, actual: r.homeScore, weekNum: r.weekNum,
        isMine: r.homeEn === 'Chizumulu United FC', isHome: true, lowConfidence: r.lowConfidence,
        teamKo: r.homeKo, teamEn: r.homeEn, oppKo: r.awayKo, oppEn: r.awayEn
      });
      points.push({
        expected: r.expectedAwayGoals, actual: r.awayScore, weekNum: r.weekNum,
        isMine: r.awayEn === 'Chizumulu United FC', isHome: false, lowConfidence: r.lowConfidence,
        teamKo: r.awayKo, teamEn: r.awayEn, oppKo: r.homeKo, oppEn: r.homeEn
      });
    });

    const emptyEl = document.getElementById('xgScatterEmpty');
    const bodyEl = document.getElementById('xgScatterBody');
    if (!points.length) {
      if (emptyEl) emptyEl.style.display = '';
      if (bodyEl) bodyEl.style.display = 'none';
      return;
    }
    if (emptyEl) emptyEl.style.display = 'none';
    if (bodyEl) bodyEl.style.display = '';

    const W = 560, H = 560;
    const margin = { top: 22, right: 22, bottom: 50, left: 46 };
    const plotW = W - margin.left - margin.right;
    const plotH = H - margin.top - margin.bottom;

    const maxVal = Math.max.apply(null, points.map(p => Math.max(p.expected, p.actual)).concat([2]));
    const domain = Math.max(4, Math.ceil(maxVal + 0.5));

    function xPos(v) { return margin.left + (v / domain) * plotW; }
    function yPos(v) { return margin.top + plotH - (v / domain) * plotH; }

    const ct = chartTheme();

    // plot border
    svg.appendChild(svgEl('rect', { x: margin.left, y: margin.top, width: plotW, height: plotH, fill: 'none', stroke: ct.plotBorder, 'stroke-width': 1.5 }));

    // 대각선 기준선 (예상 = 실제)
    svg.appendChild(svgEl('line', {
      x1: xPos(0), y1: yPos(0), x2: xPos(domain), y2: yPos(domain),
      stroke: ct.xgDiagLine, 'stroke-width': 1.4, 'stroke-dasharray': '5,4'
    }));

    // axis ticks
    const steps = domain <= 6 ? domain : 5;
    for (let i = 0; i <= steps; i++) {
      const v = (domain / steps) * i;
      const x = xPos(v);
      svg.appendChild(svgEl('line', { x1: x, y1: margin.top + plotH, x2: x, y2: margin.top + plotH + 5, stroke: ct.tickLine, 'stroke-width': 1 }));
      const tx = svgEl('text', { x: x, y: margin.top + plotH + 18, 'text-anchor': 'middle', class: 'scatter-tick-label' });
      tx.textContent = v.toFixed(1);
      svg.appendChild(tx);

      const y = yPos(v);
      svg.appendChild(svgEl('line', { x1: margin.left - 5, y1: y, x2: margin.left, y2: y, stroke: ct.tickLine, 'stroke-width': 1 }));
      const ty = svgEl('text', { x: margin.left - 9, y: y + 3, 'text-anchor': 'end', class: 'scatter-tick-label' });
      ty.textContent = v.toFixed(1);
      svg.appendChild(ty);
    }

    // axis titles
    const xTitle = svgEl('text', { x: margin.left + plotW / 2, y: H - 8, 'text-anchor': 'middle', class: 'scatter-axis-label' });
    xTitle.textContent = isKorean ? '예상 득점 →' : 'Expected Goals →';
    svg.appendChild(xTitle);

    const yTitle = svgEl('text', { x: 14, y: margin.top + plotH / 2, 'text-anchor': 'middle', class: 'scatter-axis-label', transform: `rotate(-90 14 ${margin.top + plotH / 2})` });
    yTitle.textContent = isKorean ? '실제 득점 →' : 'Actual Goals →';
    svg.appendChild(yTitle);

    // data points — 완전히 같은 값끼리 겹치지 않도록 아주 살짝(±3.5px) 지터를 줍니다.
    // 매번 같은 위치가 나오도록 랜덤 대신 결정론적 시드를 씁니다(테마 전환 시 안 튐).
    const EPS = 0.15;
    points.forEach(p => {
      const seed = p.weekNum * 7 + (p.isHome ? 1 : 2) + (p.isMine ? 100 : 0);
      const jx = ((seed * 9301 + 49297) % 233280) / 233280 - 0.5;
      const jy = ((seed * 4423 + 17431) % 233280) / 233280 - 0.5;
      const cx = xPos(p.expected) + jx * 3.5;
      const cy = yPos(p.actual) + jy * 3.5;

      const diff = p.actual - p.expected;
      const color = diff > EPS ? ct.xgOver : (diff < -EPS ? ct.xgUnder : ct.xgNeutral);
      const r = p.isMine ? 5.5 : 3.6;
      const opacity = p.lowConfidence ? 0.35 : (p.isMine ? 0.95 : 0.6);

      const g = svgEl('g', {});
      const dot = svgEl('circle', {
        cx: cx.toFixed(1), cy: cy.toFixed(1), r,
        fill: color, opacity: opacity.toFixed(2),
        stroke: p.isMine ? ct.xgMineRing : 'none', 'stroke-width': p.isMine ? 2 : 0
      });
      const title = svgEl('title', {});
      const teamName = isKorean ? p.teamKo : p.teamEn;
      const oppName = isKorean ? p.oppKo : p.oppEn;
      const haTxt = isKorean ? (p.isHome ? '홈' : '원정') : (p.isHome ? 'H' : 'A');
      title.textContent = isKorean
        ? `${wkKo(p.weekNum)} · ${teamName}(${haTxt}) vs ${oppName} — 예상 ${p.expected.toFixed(2)}골 / 실제 ${p.actual}골`
        : `${wkEn(p.weekNum, 'WK', '')} · ${teamName} (${haTxt}) vs ${oppName}: expected ${p.expected.toFixed(2)}, actual ${p.actual}`;
      g.appendChild(dot);
      g.appendChild(title);
      svg.appendChild(g);
    });
  }

  // ===== AI 예측 성적표 (Prediction Track Record / Backtest) =====
  // 이미 끝난 모든 경기에 대해, 그 경기 직전까지의 데이터만으로 AI가
  // 예측했다면 어떤 결과가 나왔을지 재계산(computeAiPredictionTrackRecord,
  // data.js)한 뒤 실제 스코어와 비교해서 보여줍니다.
  function renderAiTrackRecord() {
    const summaryEl = document.getElementById('aiTrackSummary');
    const bodyEl = document.getElementById('aiTrackTableBody');
    if (!summaryEl || !bodyEl) return;
    if (typeof computeAiPredictionTrackRecord !== 'function') return;

    const track = computeAiPredictionTrackRecord();
    renderXgScatterPlot(track);
    const s = track.summary;

    function fmtPct(v) { return v.toFixed(1) + '%'; }

    if (!s) {
      summaryEl.innerHTML = `<div class="ai-track-empty">${isKorean ? '두 팀 모두 이전 경기 기록이 있어야 적중률을 계산할 수 있어요.' : 'Both teams need a previous result before we can measure accuracy.'}</div>`;
      bodyEl.innerHTML = '';
      document.getElementById('aiTrackSurprise').replaceChildren();
      document.getElementById('aiTrackDetails').hidden = true;
      return;
    }

    document.getElementById('aiTrackDetails').hidden = false;
    const accuracy = (label, pct) => {
      const hits = Math.round(s.n * pct / 100);
      return `<div class="ai-track-chip">
        <span class="ai-track-chip-lbl">${label}</span>
        <strong class="ai-track-chip-val">${fmtPct(pct)}</strong>
        <div class="ux-meter" aria-hidden="true"><i style="width:${pct}%"></i></div>
        <span class="ux-caption">${isKorean ? `${s.n}경기 중 ${hits}경기 적중` : `${hits} of ${s.n} correct`}</span>
      </div>`;
    };
    summaryEl.innerHTML = accuracy(isKorean ? '승무패 적중률' : 'Win/Draw/Loss accuracy', s.wdlAccuracyPct)
      + accuracy(isKorean ? '스코어 적중률' : 'Exact score accuracy', s.exactScoreAccuracyPct);
    document.getElementById('uxTrackErrors').innerHTML = `
      <div class="ai-track-chip"><span class="ai-track-chip-lbl">${isKorean ? '팀당 평균 득점 오차' : 'Mean goal error per team'}</span><b class="ai-track-chip-val">${s.avgGoalError.toFixed(2)}${isKorean ? '골' : ''}</b></div>
      <div class="ai-track-chip"><span class="ai-track-chip-lbl">${isKorean ? '브라이어 점수' : 'Brier score'}</span><b class="ai-track-chip-val">${s.avgBrierScore.toFixed(3)}</b></div>
      <div class="ai-track-chip"><span class="ai-track-chip-lbl">${isKorean ? '로그 손실' : 'Log loss'}</span><b class="ai-track-chip-val">${s.avgLogLoss.toFixed(3)}</b></div>`;


    renderAiAutoCorrection(track, track.summaryRaw);
    renderAiDCCorrection(track);
    renderAiSurprise();

    const wdlLabel = { H: isKorean ? '홈승' : 'Home', D: isKorean ? '무승부' : 'Draw', A: isKorean ? '원정승' : 'Away' };
    const rowsSorted = track.rows.slice().reverse();

    bodyEl.innerHTML = rowsSorted.map(r => {
      const homeName = isKorean ? r.homeKo : r.homeEn;
      const awayName = isKorean ? r.awayKo : r.awayEn;
      const homeShort = homeName.split(' ')[0];
      const awayShort = awayName.split(' ')[0];
      const lowConfTag = r.lowConfidence
        ? `<span class="ai-track-lowconf lbl" data-en="early season" data-ko="개막 초반">${isKorean ? '개막 초반' : 'early season'}</span>`
        : '';

      return `
        <tr class="${r.lowConfidence ? 'ai-track-row-lowconf' : ''}">
          <td class="ai-track-week" title="${isKorean ? wkKo(r.weekNum) : wkEn(r.weekNum, 'Week', ' ')}">${isMakeupPos(r.weekNum) ? (isKorean ? '연기' : 'MU') : regularWkNum(r.weekNum)}</td>
          <td class="ai-track-match">${homeShort} vs ${awayShort}${lowConfTag}</td>
          <td class="ai-track-pick">${wdlLabel[r.predictedResult]} · ${r.predictedHomeGoals}-${r.predictedAwayGoals}</td>
          <td class="ai-track-actual">${wdlLabel[r.actualResult]} · ${r.homeScore}-${r.awayScore}</td>
          <td class="ai-track-check"><span class="ai-track-badge ${r.wdlCorrect ? 'ai-track-badge-ok' : 'ai-track-badge-no'}">${r.wdlCorrect ? '✓' : '✗'}</span></td>
          <td class="ai-track-check"><span class="ai-track-badge ${r.exactScoreCorrect ? 'ai-track-badge-ok' : 'ai-track-badge-no'}">${r.exactScoreCorrect ? '✓' : '✗'}</span></td>
          <td class="ai-track-err">${((r.goalErrorHome + r.goalErrorAway) / 2).toFixed(2)}</td>
          <td class="ai-track-err">${r.brierScore.toFixed(3)}</td>
        </tr>`;
    }).join('');

    refreshScrollFadeHints();
  }

  // ===== 예측 대비 결과: 이변 지수 & 팀별 기대 승점 =====
  // computePredictionSurprise()(data.js)가 트랙레코드의 "경기 전 확률"로 계산합니다.
  // 1) 가장 의외였던 경기 TOP N (실제 결과의 사전 확률이 낮은 순)
  // 2) 우세 팀이 못 이긴 경기 수 / 확률 20% 미만 결과 수 (모델 기대치와 비교 = 모델이 과신하는지 점검)
  // 3) 팀별 실제 승점 vs 기대 승점(상대 전력·홈/원정이 반영된 값)
  function renderAiSurprise() {
    const el = document.getElementById('aiTrackSurprise');
    if (!el) return;
    if (typeof computePredictionSurprise !== 'function') { el.innerHTML = ''; return; }
    const S = computePredictionSurprise();
    if (!S.n) { el.innerHTML = ''; return; }

    const nameOf = (en, ko) => (isKorean ? ko : en).split(' ')[0];
    const pct = (p) => Math.round(p * 100);
    const resLabel = { H: isKorean ? '홈승' : 'Home win', D: isKorean ? '무승부' : 'Draw', A: isKorean ? '원정승' : 'Away win' };
    const weekTxt = (w) => isMakeupPos(w) ? (isKorean ? '연기' : 'MU') : (isKorean ? regularWkNum(w) + '주차' : 'Wk ' + regularWkNum(w));
    const sgn = (v) => (v > 0 ? '+' : '') + v.toFixed(1);

    const chip = (label, val, note) => `<div class="ai-track-chip">
      <span class="ai-track-chip-lbl">${label}</span><b class="ai-track-chip-val">${val}</b>
      <span class="ux-caption">${note}</span></div>`;
    const chips = chip(isKorean ? '예측이 빗나간 경기' : 'Favorites that missed',
      isKorean ? `${S.favoriteUpsets}경기` : S.favoriteUpsets,
      isKorean ? `예측 확률 50% 이상인 ${S.favoriteGames}경기 중` : `Of ${S.favoriteGames} matches with a 50%+ pick`)
      + chip(isKorean ? '확률 20% 미만의 결과' : 'Results rated under 20%',
        isKorean ? `${S.lowProbCount}경기` : S.lowProbCount,
        isKorean ? `예상 ${S.expectedLowProb.toFixed(1)}경기` : `Expected ${S.expectedLowProb.toFixed(1)}`);

    const rows = S.topSurprises.map(m => {
      const home = nameOf(m.homeEn, m.homeKo), away = nameOf(m.awayEn, m.awayKo);
      const chances = [['H',m.pH],['D',m.pD],['A',m.pA]];
      return `<li class="ux-upset">
        <div class="ux-line">
          <span>${weekTxt(m.weekNum)}${m.favoriteUpset ? (isKorean ? ' · 이변' : ' · Upset') : ''}</span>
          <b>${resLabel[m.actualResult]} ${pct(m.pActual)}%</b>
        </div>
        <div class="ux-scoreline"><span>${escapeHtml(home)}</span><b>${m.homeScore} – ${m.awayScore}</b><span>${escapeHtml(away)}</span></div>
        <div class="ux-odds" aria-hidden="true">${chances.map(([key,p]) =>
          `<i style="flex:${p}" class="${key === m.actualResult ? 'is-actual' : ''}"></i>`).join('')}</div>
        <div class="ux-chances">${chances.map(([key,p]) =>
          `<span class="${key === m.actualResult ? 'is-actual' : ''}">${resLabel[key]} ${pct(p)}%</span>`).join('')}</div>
      </li>`;
    }).join('');

    const teamRows = S.teams.map(t => {
      const cls = t.diff > 0.05 ? 'ai-surp-pos' : (t.diff < -0.05 ? 'ai-surp-neg' : '');
      const us = isOurTeamLabel(t.nameKo) || isOurTeamLabel(t.nameEn);
      return `<tr class="${us ? 'ai-surp-us' : ''}">
        <td class="ai-track-match">${nameOf(t.nameEn, t.nameKo)}</td>
        <td>${t.played}</td><td>${t.pts}</td><td>${t.xPts.toFixed(1)}</td>
        <td class="${cls}"><b>${sgn(t.diff)}</b></td>
      </tr>`;
    }).join('');

    const ours = S.teams.find(t => isOurTeamLabel(t.nameKo) || isOurTeamLabel(t.nameEn));
    const comparison = ours ? `<div class="ux-club-pts">
      <div class="ux-line"><b>${isKorean ? '치유의 예측 대상 경기 승점' : 'Chizumulu points'}</b>
        <span>${isKorean ? `${ours.played}경기 기준` : `${ours.played} evaluated games`}</span></div>
      <div class="ux-stats">
        <div class="ux-stat">${isKorean ? '실제' : 'Actual'}<b>${ours.pts}</b></div>
        <div class="ux-stat">${isKorean ? '기대' : 'Expected'}<b>${ours.xPts.toFixed(1)}</b></div>
        <div class="ux-stat">${isKorean ? '차이' : 'Gap'}<b>${sgn(ours.diff)}</b></div>
      </div></div>` : '';
    const noteKo = `개막 초반을 뺀 ${S.n}경기 기준이에요. 경기별 기대 승점은 승리 확률에 3을 곱한 뒤 무승부 확률을 더한 값이에요. 실제 승점과의 차이에는 운과 예측 오차도 영향을 줘요.`;
    const noteEn = `Based on ${S.n} games excluding early matches. Expected points are the sum of three times the win probability plus the draw probability for each game. A positive gap means more points than expected. Chance and model error both affect it.`;

    el.innerHTML = `
      <h3>${isKorean ? '예상을 뒤집은 경기' : 'Biggest surprises'}</h3>
      <div class="ai-track-summary">${chips}</div>
      <p class="ux-caption">${isKorean ? '파란색은 실제 결과예요. 경기 전 예상 확률이 낮은 순으로 모았어요.' : 'Lowest pre-match chances first. Actual results are in blue.'}</p>
      <ol class="ux-upsets">${rows}</ol>
      ${comparison}
      <details class="ux-fold ai-surp-details">
        <summary>${isKorean ? '전 구단 실제 승점과 기대 승점' : 'Actual vs expected points by team'}</summary>
        <p class="ux-caption">${isKorean ? noteKo : noteEn}</p>
        <div class="table-wrap ai-track-table-wrap">
          <table class="stats-table ai-track-table">
            <thead><tr>
              <th class="lbl" data-en="TEAM" data-ko="팀">${isKorean ? '팀' : 'TEAM'}</th>
              <th class="lbl" data-en="GP" data-ko="경기">${isKorean ? '경기' : 'GP'}</th>
              <th class="lbl" data-en="PTS" data-ko="실제 승점">${isKorean ? '실제 승점' : 'PTS'}</th>
              <th class="lbl" data-en="xPTS" data-ko="기대 승점">${isKorean ? '기대 승점' : 'xPTS'}</th>
              <th class="lbl" data-en="DIFF" data-ko="차이">${isKorean ? '차이' : 'DIFF'}</th>
            </tr></thead>
            <tbody>${teamRows}</tbody>
          </table>
        </div>
      </details>`;
  }

  // ===== AI 자동 보정 (Auto-Correction) 요약 렌더링 =====
  // computeAiPredictionTrackRecord()가 함께 계산해주는 두 가지를 보여줍니다.
  // 1) currentCorrection: 지금 이 순간 앞으로의 예측(경기 예측 카드, 몬테카를로
  //    시뮬레이션)에 실제로 적용되는 홈/원정 보정 계수.
  // 2) summaryCorrected: "만약 자동 보정을 계속 켜뒀다면" 라운드별로 다시 계산한
  //    walk-forward 백테스트 성적 — 위쪽에 이미 표시된 보정 없는 성적(rawSummary)과
  //    나란히 비교해서, 보정이 실제로 도움이 되고 있는지 눈으로 확인할 수 있습니다.
  function renderAiAutoCorrection(track, rawSummary) {
    const corrEl = document.getElementById('aiTrackCorrectionSummary');
    const compEl = document.getElementById('aiTrackCorrectedSummary');
    if (!corrEl || !compEl) return;

    const mode = track.correctionModeUsed;
    const isAdditive = mode === 'additive';
    const c = isAdditive ? track.currentAdditiveCorrection : track.currentCorrection;
    const sc = isAdditive ? track.summaryAdditive : track.summaryCorrected;

    function fmtFactor(f) {
      const pct = Math.round((f - 1) * 100);
      const sign = pct > 0 ? '+' : '';
      return `×${f.toFixed(2)} (${sign}${pct}%)`;
    }
    function fmtOffset(o) {
      const sign = o > 0 ? '+' : '';
      return isKorean ? `${sign}${o.toFixed(2)}골` : `${sign}${o.toFixed(2)} goals`;
    }
    // invert=true는 "평균 득점 오차"처럼 값이 낮을수록 좋은 지표용입니다
    // (그런 지표는 감소가 초록색 개선 표시가 되어야 합니다).
    function deltaHtml(correctedVal, rawVal, isPct, invert) {
      const diff = correctedVal - rawVal;
      const improved = invert ? diff < -0.05 : diff > 0.05;
      const worsened = invert ? diff > 0.05 : diff < -0.05;
      const cls = improved ? 'ai-track-delta-up' : (worsened ? 'ai-track-delta-down' : 'ai-track-delta-flat');
      const sign = diff > 0 ? '+' : '';
      const txt = isPct ? `${sign}${diff.toFixed(1)}%p` : `${sign}${diff.toFixed(2)}`;
      return `<span class="ai-track-delta ${cls}">${txt}</span>`;
    }

    if (!c || !c.active) {
      const minSamples = (typeof AUTO_CORRECTION_MIN_SAMPLES === 'number') ? AUTO_CORRECTION_MIN_SAMPLES : 8;
      const soFar = c ? c.n : 0;
      const msgKo = `${minSamples}경기부터 보정 효과를 비교해요. 지금까지 ${soFar}경기를 치렀어요.`;
      const msgEn = `Correction options are compared after ${minSamples} scored matches. There are ${soFar} so far.`;
      corrEl.innerHTML = `<div class="ai-track-empty lbl" data-en="${msgEn}" data-ko="${msgKo}">${isKorean ? msgKo : msgEn}</div>`;
      compEl.innerHTML = '';
      const wrapEl = document.getElementById('aiTrackTeamCorrectionWrap');
      if (wrapEl) wrapEl.style.display = 'none';
      return;
    }

    const selectedKo = mode === 'off' ? '보정 없이 예측' : (isAdditive ? '기대 득점에 일정한 값을 더해요' : '기대 득점에 배율을 곱해요');
    const selectedEn = mode === 'off' ? 'Unadjusted baseline' : (isAdditive ? 'Additive goal correction' : 'Goal ratio correction');
    const modelLabel = `<div class="ai-track-note lbl" data-ko="현재 모델 · ${selectedKo}" data-en="Current model · ${selectedEn}">${isKorean ? '현재 모델 · ' + selectedKo : 'Current model · ' + selectedEn}</div>`;
    corrEl.innerHTML = mode === 'off' ? modelLabel : `
      ${modelLabel}
      <div class="ai-track-chip ai-track-chip-correction">
        <span class="ai-track-chip-val">${isAdditive ? fmtOffset(c.homeOffset) : fmtFactor(c.homeFactor)}</span>
        <span class="ai-track-chip-lbl lbl" data-en="Home goal correction" data-ko="홈 득점 보정">${isKorean ? '홈 득점 보정' : 'Home goal correction'}</span>
      </div>
      <div class="ai-track-chip ai-track-chip-correction">
        <span class="ai-track-chip-val">${isAdditive ? fmtOffset(c.awayOffset) : fmtFactor(c.awayFactor)}</span>
        <span class="ai-track-chip-lbl lbl" data-en="Away goal correction" data-ko="원정 득점 보정">${isKorean ? '원정 득점 보정' : 'Away goal correction'}</span>
      </div>
      <div class="ai-track-chip ai-track-chip-correction ai-track-chip-n">
        <span class="ai-track-chip-val">${c.n}</span>
        <span class="ai-track-chip-lbl lbl" data-en="Matches used" data-ko="반영한 경기">${isKorean ? '반영한 경기' : 'Matches used'}</span>
      </div>
    `;

    if (mode === 'off') {
      const wrapEl = document.getElementById('aiTrackTeamCorrectionWrap');
      if (wrapEl) wrapEl.style.display = 'none';
    } else {
      renderAiTeamCorrections(track);
    }

    if (!sc || !rawSummary) {
      compEl.innerHTML = '';
      return;
    }

    compEl.innerHTML = `
      <div class="ai-track-chip ai-track-chip-corrected">
        <span class="ai-track-chip-val">${sc.wdlAccuracyPct.toFixed(1)}%</span>
        ${deltaHtml(sc.wdlAccuracyPct, rawSummary.wdlAccuracyPct, true)}
        <span class="ai-track-chip-lbl lbl" data-en="W/D/L accuracy w/ correction" data-ko="승무패 적중률">${isKorean ? '승무패 적중률' : 'W/D/L accuracy w/ correction'}</span>
      </div>
      <div class="ai-track-chip ai-track-chip-corrected">
        <span class="ai-track-chip-val">${sc.exactScoreAccuracyPct.toFixed(1)}%</span>
        ${deltaHtml(sc.exactScoreAccuracyPct, rawSummary.exactScoreAccuracyPct, true)}
        <span class="ai-track-chip-lbl lbl" data-en="Exact score accuracy w/ correction" data-ko="스코어 적중률">${isKorean ? '스코어 적중률' : 'Exact score accuracy w/ correction'}</span>
      </div>
      <div class="ai-track-chip ai-track-chip-corrected">
        <span class="ai-track-chip-val">${sc.avgGoalError.toFixed(2)}</span>
        ${deltaHtml(sc.avgGoalError, rawSummary.avgGoalError, false, true)}
        <span class="ai-track-chip-lbl lbl" data-en="Avg. goal error w/ correction" data-ko="평균 득점 오차">${isKorean ? '평균 득점 오차' : 'Avg. goal error w/ correction'}</span>
      </div>
      <div class="ai-track-chip ai-track-chip-corrected">
        <span class="ai-track-chip-val">${sc.avgBrierScore.toFixed(3)}</span>
        ${deltaHtml(sc.avgBrierScore, rawSummary.avgBrierScore, false, true)}
        <span class="ai-track-chip-lbl lbl" data-en="Brier score w/ correction" data-ko="브라이어 점수">${isKorean ? '브라이어 점수' : 'Brier score w/ correction'}</span>
      </div>
      <div class="ai-track-chip ai-track-chip-corrected">
        <span class="ai-track-chip-val">${sc.avgLogLoss.toFixed(3)}</span>
        ${deltaHtml(sc.avgLogLoss, rawSummary.avgLogLoss, false, true)}
        <span class="ai-track-chip-lbl lbl" data-en="Log loss w/ correction" data-ko="로그 손실">${isKorean ? '로그 손실' : 'Log loss w/ correction'}</span>
      </div>
    `;
  }

  // ===== 팀별(Local) 보정 계수 테이블 렌더링 =====
  // track.currentTeamCorrections(data.js)에 담긴 "팀마다 축소추정된 홈/원정
  // 보정 계수"를 표로 보여줍니다. 리그 전역 계수(위 칩)에서 얼마나 벗어나
  // 있는지, 그리고 표본이 몇 경기인지(표본이 적을수록 전역값에 가깝게
  // 눌려있음)를 함께 표시합니다.
  function renderAiTeamCorrections(track) {
    const wrapEl = document.getElementById('aiTrackTeamCorrectionWrap');
    const bodyEl = document.getElementById('aiTrackTeamCorrectionBody');
    if (!wrapEl || !bodyEl) return;

    const mode = track.correctionModeUsed || 'ratio';
    const isAdditive = mode === 'additive';
    const teamCorr = isAdditive ? (track.currentTeamAdditiveCorrections || {}) : (track.currentTeamCorrections || {});
    const teamNames = Object.keys(teamCorr);
    if (!teamNames.length || typeof leagueData === 'undefined') {
      wrapEl.style.display = 'none';
      bodyEl.innerHTML = '';
      return;
    }

    function fmtFactor(f) {
      const pct = Math.round((f - 1) * 100);
      const sign = pct > 0 ? '+' : '';
      return `×${f.toFixed(2)} (${sign}${pct}%)`;
    }
    function fmtOffset(o) {
      const sign = o > 0 ? '+' : '';
      return isKorean ? `${sign}${o.toFixed(2)}골` : `${sign}${o.toFixed(2)} goals`;
    }
    function factorCls(f) {
      if (f > 1.02) return 'ai-track-delta-up';
      if (f < 0.98) return 'ai-track-delta-down';
      return 'ai-track-delta-flat';
    }
    function offsetCls(o) {
      if (o > 0.03) return 'ai-track-delta-up';
      if (o < -0.03) return 'ai-track-delta-down';
      return 'ai-track-delta-flat';
    }

    const rows = teamNames
      .map(nameEn => {
        const team = leagueData.find(t => t.nameEn === nameEn);
        const label = team ? (isKorean ? team.nameKo : team.nameEn) : nameEn;
        return { label, c: teamCorr[nameEn] };
      })
      .sort((a, b) => a.label.localeCompare(b.label));

    wrapEl.style.display = '';
    bodyEl.innerHTML = rows.map(({ label, c }) => `
      <tr>
        <td class="ai-track-match">${label}</td>
        <td><span class="ai-track-delta ${isAdditive ? offsetCls(c.homeOffset) : factorCls(c.homeFactor)}">${isAdditive ? fmtOffset(c.homeOffset) : fmtFactor(c.homeFactor)}</span> <span class="ai-track-chip-lbl">${c.homeN}${isKorean ? '경기' : ' games'}</span></td>
        <td><span class="ai-track-delta ${isAdditive ? offsetCls(c.awayOffset) : factorCls(c.awayFactor)}">${isAdditive ? fmtOffset(c.awayOffset) : fmtFactor(c.awayFactor)}</span> <span class="ai-track-chip-lbl">${c.awayN}${isKorean ? '경기' : ' games'}</span></td>
      </tr>
    `).join('');
  }

  // ===== Dixon-Coles 저득점 보정(ρ) 요약 렌더링 =====
  // 자동 보정(홈/원정 배율) 위에 ρ까지 켰을 때(summaryDC)와, ρ 없이 자동 보정만
  // 켰을 때(summaryCorrected)를 나란히 비교해서 ρ가 "추가로" 도움이 되는지
  // 눈으로 확인할 수 있게 합니다 — renderAiAutoCorrection의 위/아래 비교 패턴과 동일합니다.
  function renderAiDCCorrection(track) {
    const rhoEl = document.getElementById('aiTrackDCSummary');
    const compEl = document.getElementById('aiTrackDCComparedSummary');
    if (!rhoEl || !compEl) return;

    const baseline = track.summaryCorrected; // ρ 적용 "전" 기준선(자동 보정만 적용된 상태)
    const withDC = track.summaryDC;          // ρ 적용 "후"

    function deltaHtml(newVal, baseVal, isPct, invert) {
      const diff = newVal - baseVal;
      const improved = invert ? diff < -0.05 : diff > 0.05;
      const worsened = invert ? diff > 0.05 : diff < -0.05;
      const cls = improved ? 'ai-track-delta-up' : (worsened ? 'ai-track-delta-down' : 'ai-track-delta-flat');
      const sign = diff > 0 ? '+' : '';
      const txt = isPct ? `${sign}${diff.toFixed(1)}%p` : `${sign}${diff.toFixed(2)}`;
      return `<span class="ai-track-delta ${cls}">${txt}</span>`;
    }

    if (!track.currentDCActive) {
      const minSamples = (typeof DC_RHO_MIN_SAMPLES === 'number') ? DC_RHO_MIN_SAMPLES : 8;
      const soFar = track.currentDCSampleSize || 0;
      let msgKo, msgEn;
      if (!track.dcSampleOk) {
        // 표본 자체가 아직 부족한 경우
        msgKo = `저득점 보정값은 ${minSamples}경기부터 계산해요. 지금까지 ${soFar}경기를 치렀어요.`;
        msgEn = `ρ estimation turns on once at least ${minSamples} matches build up (${soFar} so far).`;
      } else {
        // 추정할 표본은 충분하지만 현재 모델이 저득점 보정을 쓰지 않는 경우
        const wouldBeRho = (typeof track.estimatedDCRho === 'number') ? track.estimatedDCRho.toFixed(3) : '0';
        msgKo = `지금은 저득점 보정을 쓰지 않아요. ${soFar}경기로 계산한 보정값(ρ)은 ${wouldBeRho}예요.`;
        msgEn = `The selected model leaves low-score correction off. The estimate from ${soFar} matches is ρ=${wouldBeRho}.`;
      }
      rhoEl.innerHTML = `<div class="ai-track-empty lbl" data-en="${msgEn}" data-ko="${msgKo}">${isKorean ? msgKo : msgEn}</div>`;
      // 표본이 충분하면(dcSampleOk) "적용했다면" 백테스트 비교는 그래도 보여줍니다.
      if (!track.dcSampleOk) {
        compEl.innerHTML = '';
        return;
      }
    } else {
      rhoEl.innerHTML = `
        <div class="ai-track-chip ai-track-chip-correction">
          <span class="ai-track-chip-val">${track.currentDCRho.toFixed(3)}</span>
          <span class="ai-track-chip-lbl lbl" data-en="Estimated ρ (MLE)" data-ko="저득점 보정값(ρ)">${isKorean ? '저득점 보정값(ρ)' : 'Estimated ρ (MLE)'}</span>
        </div>
        <div class="ai-track-chip ai-track-chip-correction ai-track-chip-n">
          <span class="ai-track-chip-val">${track.currentDCSampleSize}</span>
          <span class="ai-track-chip-lbl lbl" data-en="Matches used" data-ko="반영한 경기">${isKorean ? '반영한 경기' : 'Matches used'}</span>
        </div>
      `;
    }

    if (!withDC || !baseline) {
      compEl.innerHTML = '';
      return;
    }

    compEl.innerHTML = `
      <div class="ai-track-chip ai-track-chip-corrected">
        <span class="ai-track-chip-val">${withDC.wdlAccuracyPct.toFixed(1)}%</span>
        ${deltaHtml(withDC.wdlAccuracyPct, baseline.wdlAccuracyPct, true)}
        <span class="ai-track-chip-lbl lbl" data-en="W/D/L accuracy w/ ρ (vs correction only)" data-ko="승무패 적중률">${isKorean ? '승무패 적중률' : 'W/D/L accuracy w/ ρ (vs correction only)'}</span>
      </div>
      <div class="ai-track-chip ai-track-chip-corrected">
        <span class="ai-track-chip-val">${withDC.exactScoreAccuracyPct.toFixed(1)}%</span>
        ${deltaHtml(withDC.exactScoreAccuracyPct, baseline.exactScoreAccuracyPct, true)}
        <span class="ai-track-chip-lbl lbl" data-en="Exact score accuracy w/ ρ (vs correction only)" data-ko="스코어 적중률">${isKorean ? '스코어 적중률' : 'Exact score accuracy w/ ρ (vs correction only)'}</span>
      </div>
      <div class="ai-track-chip ai-track-chip-corrected">
        <span class="ai-track-chip-val">${withDC.avgBrierScore.toFixed(3)}</span>
        ${deltaHtml(withDC.avgBrierScore, baseline.avgBrierScore, false, true)}
        <span class="ai-track-chip-lbl lbl" data-en="Brier score w/ ρ (vs correction only)" data-ko="브라이어 점수">${isKorean ? '브라이어 점수' : 'Brier score w/ ρ (vs correction only)'}</span>
      </div>
    `;
  }

  // ===================================================================


  // ===== 리포트 문장 생성 로직은 report.js 로 분리되었습니다 =====
  // 리포트 화면을 열면 결과·예측 문장을 만드는 모듈을 불러옵니다.
  // 이 파일에는 화면을 그리는 render* 함수와 REPORT_TEAM_* 상수만 남아 있습니다.
  const REPORT_TEAM_EN = 'Chizumulu United FC';
  const REPORT_TEAM_KO = '치주물루 유나이티드 FC';

  function ordinalEn(n) {
    const suffixes = ['th', 'st', 'nd', 'rd'];
    const lastTwo = n % 100;
    return n + (suffixes[(lastTwo - 20) % 10] || suffixes[lastTwo] || suffixes[0]);
  }

  // Keep these summaries tied to their own match period, even on a later visit.
  function statTile(label, value, hint = '') {
    return `<div class="ux-stat"><span>${escapeHtml(String(label))}</span><b>${escapeHtml(String(value))}</b>${hint ? `<small>${escapeHtml(hint)}</small>` : ''}</div>`;
  }

  function reportSnapshotHtml(report) {
    const tr = (ko,en) => isKorean ? ko : en;
    const games = (report.clubResults || []).map(g => {
      const team = (side) => escapeHtml(g[side + (isKorean ? 'Ko' : '')] || g[side]);
      const scorers = g.stars.map(s => {
        const player = squadData.find(p => p.nameEn?.toUpperCase() === s.name.toUpperCase());
        return escapeHtml(isKorean && player ? player.nameKo : s.name) + ' ' + s.count + tr('골',' G');
      });
      return `<div class="ux-result"><div><span>${team('home')}</span><b>${g.score.join(' – ')}</b><span>${team('away')}</span></div>
        ${g.forfeit ? tr('몰수 경기','Forfeit') : scorers.length ? tr('치유 득점 · ','Chizumulu goals · ')+scorers.join(', ') : ''}</div>`;
    }).join('');
    const change = report.rankBefore == null ? null : report.rankBefore - report.rankAfter;
    const delta = change == null ? '' : change ? (change > 0 ? '▲ ' : '▼ ') + Math.abs(change) : tr('순위 유지','No change');
    const rival = report.rivalGap;
    const tiles = report.rankAfter == null ? '' : [
      statTile(tr('리그 순위','Rank'), report.rankAfter+tr('위',''),delta),
      statTile(tr('승점','Points'), report.ptsAfter, report.ptsBefore == null ? '' : tr('직전 ','Prev. ')+report.ptsBefore),
      rival ? statTile(tr('승점 차','Gap'),rival.points+tr('점',' pts'), (tr(rival.nameKo,rival.nameEn)||'').split(' ')[0] + (rival.played ? tr(` · 치유 ${Math.abs(rival.played)}경기 ${rival.played>0?'더':'덜'} 치름`,` · ${rival.played>0?'+':''}${rival.played} GP`) : '')) : ''
    ].join('');
    const status = report.pendingCount ? tr(`${report.pendingCount}경기 결과 대기`,`${report.pendingCount} pending`) : tr('결과 집계 완료','All results in');
    return `<div class="ux-week">${games || tr('이번 주는 쉬어가요','Bye week')}
      ${tiles ? `<div class="ux-stats">${tiles}</div>` : ''}
      <span class="ux-caption">${tr(wkKo(report.weekNum),wkEn(report.weekNum,'Week',' '))} · ${report.resultsCount}${tr('경기 반영',' results')} · ${status}</span></div>`;
  }

  function renderRoundResultReport() {
    const container = document.getElementById('reportViewContent');
    if (!container) return;
    if (typeof buildRoundResultReport !== 'function') {
      loadFeaturePanel(container,
        () => loadFeatureScript('report.js', 'report', () => typeof buildRoundResultReport === 'function'),
        renderRoundResultReport);
      return;
    }
    const roundKey = latestReportReadyRoundKey();
    if (!roundKey) {
      container.innerHTML = `<div class="report-empty lbl" data-en="Not enough matches played yet this round. The report appears automatically once at least 6 of the 7 fixtures are in." data-ko="아직 이번 주차 결과가 충분히 모이지 않았어요. 7경기 중 6경기 이상 스코어가 채워지면 리포트가 자동으로 생성돼요.">${isKorean ? '아직 이번 주차 결과가 충분히 모이지 않았어요. 7경기 중 6경기 이상 스코어가 채워지면 리포트가 자동으로 생성돼요.' : 'Not enough matches played yet this round. The report appears automatically once at least 6 of the 7 fixtures are in.'}</div>`;
      return;
    }
    const report = buildRoundResultReport(roundKey);
    if (!report) { container.innerHTML = ''; return; }

    const resultBadgeCls = report.isBye ? 'report-badge-bye'
      : (report.result === 'W' ? 'report-badge-win' : report.result === 'D' ? 'report-badge-draw' : 'report-badge-loss');
    const resultBadgeText = report.isBye ? 'BYE'
      : (report.result === 'W' ? (isKorean ? '승' : 'W') : report.result === 'D' ? (isKorean ? '무' : 'D') : (isKorean ? '패' : 'L'));

    const published = isKorean ? publishedChitekoWeeklyReport(roundKey) : null;
    const paragraphsHtml = published
      ? published.ko.paragraphs.map(p => `<p class="report-paragraph">${escapeHtml(p)}</p>`).join('')
      : report.paragraphs.map(p => `<p class="report-paragraph">${isKorean ? p.ko : p.en}</p>`).join('');

    const headline = published ? escapeHtml(published.ko.title) : (isKorean ? report.headline.ko : report.headline.en);
    const rivalItems = (report.rivalWatch || []).filter(r => r.sentence);
    const rivalHtml = rivalItems.map(r => `
      <div class="report-rival-item">
        <span class="report-rival-tag ${r.isAbove ? 'report-rival-above' : 'report-rival-below'}">${r.isAbove ? (isKorean ? '위 순위' : 'Above') : (isKorean ? '아래 순위' : 'Below')}</span>
        <span class="report-rival-text">${isKorean ? r.sentence.ko : r.sentence.en}</span>
      </div>
    `).join('');

    const resultCardHtml = `
      <section class="report-card report-card-result">
        <div class="report-card-head">
          <span class="report-kicker lbl" data-en="Weekly Report" data-ko="주차별 결과 리포트">${isKorean ? '주차별 결과 리포트' : 'Weekly Report'}</span>
          <span class="report-badge ${resultBadgeCls}">${resultBadgeText}</span>
        </div>
        <h3 class="report-headline">${headline}</h3>
        ${reportSnapshotHtml(report)}
        <details class="ux-fold"><summary>${isKorean ? '주차별 리포트 전문' : 'Full weekly report'}</summary>
          <div class="report-body">${paragraphsHtml}</div>
        </details>
        ${rivalItems.length ? `<div class="report-rival-block">
          <div class="report-rival-title lbl" data-en="What it means for the race" data-ko="다른 팀 결과가 미친 영향">${isKorean ? '다른 팀 결과가 미친 영향' : 'What it means for the race'}</div>
          ${rivalHtml}
        </div>` : ''}
        <button class="export-img-btn report-poster-btn" id="resultPosterBtn" onclick="downloadMatchPoster('result','resultPosterBtn')">
          <svg class="export-icon" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M12 3V16M12 16L7 11M12 16L17 11" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/><path d="M4 17V18C4 19.657 5.343 21 7 21H17C18.657 21 20 19.657 20 18V17" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>
          <span class="lbl" data-en="Download Poster" data-ko="포스터 다운로드">${isKorean ? '포스터 다운로드' : 'Download Poster'}</span>
        </button>
      </section>
    `;

    const predictionCardHtml = renderRoundPredictionReportHtml();

    container.innerHTML = `
      ${buildReportHalfReviewToggleHtml()}
      <div class="report-grid">
        ${resultCardHtml}
        ${predictionCardHtml}
      </div>
    `;

    const hrToggle = document.getElementById('reportHalfToggle');
    if (hrToggle) hrToggle.addEventListener('toggle', () => { reportHalfReviewOpen = hrToggle.open; });
  }


  function renderRoundPredictionReportHtml() {
    const pred = buildRoundPredictionReport();

    if (!pred) {
      return `<section class="report-card report-card-prediction report-card-prediction-empty">
        <div class="report-card-head">
          <span class="report-kicker lbl" data-en="Prediction Report" data-ko="다음 주차 예측 리포트">${isKorean ? '다음 주차 예측 리포트' : 'Prediction Report'}</span>
        </div>
        <div class="report-empty-inline lbl" data-en="No upcoming fixture yet. It will show up here once scheduled." data-ko="다음 경기 일정이 아직 없어요. 일정이 나오면 여기에 보여드릴게요.">${isKorean ? '다음 경기 일정이 아직 없어요. 일정이 나오면 여기에 보여드릴게요.' : 'No upcoming fixture yet. It will show up here once scheduled.'}</div>
      </section>`;
    }

    const weekLabel = isKorean ? `${wkKo(pred.weekNum)}` : `${wkEn(pred.weekNum, 'Round', ' ')}`;

    if (pred.isBye) {
      return `<section class="report-card report-card-prediction">
        <div class="report-card-head">
          <span class="report-kicker lbl" data-en="Prediction Report" data-ko="다음 주차 예측 리포트">${isKorean ? '다음 주차 예측 리포트' : 'Prediction Report'}</span>
          <span class="report-badge report-badge-bye">BYE</span>
        </div>
        <h3 class="report-headline">${isKorean ? `${weekLabel}: 다음 주는 부전승 주간` : `${weekLabel}: Bye week`}</h3>
        <div class="report-body"><p class="report-paragraph">${isKorean
          ? '다음 라운드에는 치주물루의 경기가 없어요. 다른 팀들의 결과를 지켜보며 그다음 경기를 준비할 시간이에요.'
          : 'Chizumulu have no fixture next round, a chance to rest up before the following match.'}</p></div>
      </section>`;
    }

    const oppName = isKorean ? pred.oppKo : pred.oppEn;
    const haText = pred.homeAway === 'H' ? (isKorean ? '홈' : 'Home') : (isKorean ? '원정' : 'Away');
    const kickoffTxt = (pred.kickoffDate && pred.kickoffTime) ? formatKickoff(pred) : '';

    const home = getTeamCompareSnapshot(pred.homeEn, pred.homeKo);
    const away = getTeamCompareSnapshot(pred.awayEn, pred.awayKo);
    const aiHtml = (typeof aiPredictionBlockHtml === 'function')
      ? aiPredictionBlockHtml(pred.homeEn, pred.homeKo, pred.awayEn, pred.awayKo, home, away)
      : '';

    const narrativeParagraphs = buildPredictionReportNarrative(pred, home, away);
    const narrativeHtml = narrativeParagraphs.length
      ? `<div class="report-body report-body-prediction">${narrativeParagraphs.map(p => `<p class="report-paragraph">${isKorean ? p.ko : p.en}</p>`).join('')}</div>`
      : '';

    const watchFixtureHtml = renderWatchFixtureHtml(pred);

    return `
      <section class="report-card report-card-prediction">
        <div class="report-card-head">
          <span class="report-kicker lbl" data-en="Prediction Report" data-ko="다음 주차 예측 리포트">${isKorean ? '다음 주차 예측 리포트' : 'Prediction Report'}</span>
          <span class="report-badge report-badge-predict">${haText}</span>
        </div>
        <h3 class="report-headline">${weekLabel} · ${escapeHtml(isKorean ? pred.homeKo : pred.homeEn)} vs ${escapeHtml(isKorean ? pred.awayKo : pred.awayEn)}</h3>
        ${kickoffTxt ? `<div class="report-kickoff">${kickoffTxt}</div>` : ''}
        ${aiHtml}
        ${narrativeHtml ? `<details class="ux-fold"><summary>${isKorean ? '경기 전망 자세히 보기' : 'Read the preview'}</summary>${narrativeHtml}</details>` : ''}
        ${watchFixtureHtml}
        <button class="export-img-btn report-poster-btn" id="previewPosterBtn" onclick="downloadMatchPoster('preview','previewPosterBtn')">
          <svg class="export-icon" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M12 3V16M12 16L7 11M12 16L17 11" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/><path d="M4 17V18C4 19.657 5.343 21 7 21H17C18.657 21 20 19.657 20 18V17" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>
          <span class="lbl" data-en="Download Poster" data-ko="포스터 다운로드">${isKorean ? '포스터 다운로드' : 'Download Poster'}</span>
        </button>
      </section>
    `;
  }


  function renderWatchFixtureHtml(pred) {
    const watch = findWatchFixture(pred);
    if (!watch) return '';
    const { match, isAbove, rivalNameKo, rivalNameEn, gap } = watch;

    const homeName = isKorean ? match.homeKo : match.homeEn;
    const awayName = isKorean ? match.awayKo : match.awayEn;
    const kickoffTxt = (match.kickoffDate && match.kickoffTime) ? formatKickoff(match) : '';

    const rival = koShort(rivalNameKo);
    const diff = watch.gamesApart;
    const gamesKo = diff ? ` ${koIGa(rival)} ${Math.abs(diff)}경기를 ${diff > 0 ? '덜' : '더'} 치렀어요.` : '';
    const gamesEn = diff ? ` ${rivalNameEn} have played ${Math.abs(diff)} ${diff > 0 ? 'fewer' : 'more'} ${Math.abs(diff) === 1 ? 'game' : 'games'}.` : '';
    const noteHtml = gap === 0
      ? {ko: `치유와 ${rival} 모두 승점 ${watch.points}점이에요.${gamesKo}`,
         en: `Chizumulu and ${rivalNameEn} are level on ${watch.points} points.${gamesEn}`}
      : {ko: `${koIGa(rival)} 치유보다 승점 ${gap}점 ${isAbove ? '앞서 있어요.' : '뒤져 있어요.'}${gamesKo}`,
         en: `${rivalNameEn} are ${gap} ${gap === 1 ? 'point' : 'points'} ${isAbove ? 'ahead of' : 'behind'} Chizumulu.${gamesEn}`};

    const home = getTeamCompareSnapshot(match.homeEn, match.homeKo);
    const away = getTeamCompareSnapshot(match.awayEn, match.awayKo);
    const aiHtml = (typeof aiPredictionBlockHtml === 'function')
      ? aiPredictionBlockHtml(match.homeEn, match.homeKo, match.awayEn, match.awayKo, home, away)
      : '';

    return `
      <div class="report-watch-block">
        <div class="report-watch-title lbl" data-en="Also worth watching this round" data-ko="이번 주차 함께 주목할 경기">${isKorean ? '이번 주차 함께 주목할 경기' : 'Also worth watching this round'}</div>
        <div class="report-watch-match">${homeName} vs ${awayName}</div>
        ${kickoffTxt ? `<div class="report-kickoff">${kickoffTxt}</div>` : ''}
        <p class="report-paragraph">${escapeHtml(isKorean ? noteHtml.ko : noteHtml.en)}</p>
        ${aiHtml}
      </div>
    `;
  }


  // ===== 득점 순위 렌더링 (Top Scorers) =====
  // ===== 선수단(스쿼드) 렌더링 (Squad View) =====
  const POSITION_ORDER = ['GK', 'DF', 'MF', 'FW'];
  const POSITION_LABEL = {
    GK: { ko: '골키퍼', en: 'Goalkeepers' },
    DF: { ko: '수비수', en: 'Defenders' },
    MF: { ko: '미드필더', en: 'Midfielders' },
    FW: { ko: '공격수', en: 'Forwards' }
  };

  // ===== 킥오프 일시 포맷 (말라위 표준시 UTC+2 → KST UTC+9 병기) =====
  const WEEKDAY_KO = ['일', '월', '화', '수', '목', '금', '토'];
  // 접속한 기기의 시간대가 한국(Asia/Seoul)인지. 한국에서 접속했을 때만 현지(CAT) 시간을 숨기고 KST만 보여주는 데 씁니다.
  const IS_SEOUL_TZ = (() => {
    try { return Intl.DateTimeFormat().resolvedOptions().timeZone === 'Asia/Seoul'; } catch (e) { return false; }
  })();
  // ===== 득점자 이름을 클릭 가능한 링크로 렌더링 =====
  // scorerText 예: "STEVEN PHIRI, DICKIES NYIRENDA (2골)"
  // topScorersData 에 등록된 선수(=득점 순위표에 있는 선수)는 클릭 시
  // 선수 득점 타임라인 모달이 뜨도록 .player-name-link 로 감싸서 반환합니다.
  function renderScorerNamesHtml(scorerText, isKorean) {
    if (!scorerText || scorerText === '없음') return scorerText;

    return scorerText.split(',').map(rawSegment => {
      const segment = rawSegment.trim();
      if (!segment) return segment;

      const parenMatch = segment.match(/^(.+?)\s*(\([^)]*\))?\s*$/);
      const rawName = (parenMatch ? parenMatch[1] : segment).trim();
      const note = (parenMatch && parenMatch[2]) ? parenMatch[2] : '';

      let key = rawName.toUpperCase();
      if (typeof nameAliases !== 'undefined' && nameAliases[key]) key = nameAliases[key];

      const info = (typeof playerDirectory !== 'undefined') ? playerDirectory[key] : null;
      const displayName = info ? (isKorean ? info.nameKo : info.nameEn) : rawName;

      // 득점 개수(N골)나 자책골 표기는 언어에 맞게 번역하고, PK처럼 언어 구분이
      // 필요 없는 표기는 그대로 둡니다.
      let noteHtml = '';
      if (note) {
        const inner = note.slice(1, -1).trim();
        const goalCountMatch = inner.match(/^(\d+)\s*골$/);
        let displayNote;
        if (goalCountMatch) {
          displayNote = isKorean ? `${goalCountMatch[1]}골` : `${goalCountMatch[1]} goals`;
        } else if (inner === '자책골') {
          displayNote = isKorean ? '자책골' : 'OG';
        } else {
          displayNote = inner;
        }
        noteHtml = ` (${displayNote})`;
      }

      const isLinkable = info && topScorersData.some(p => p.key === key);
      if (isLinkable) {
        return `<span class="lbl player-name-link" data-en="${info.nameEn}" data-ko="${info.nameKo}" data-player-key="${key}">${displayName}</span>${noteHtml}`;
      }
      return `${displayName}${noteHtml}`;
    }).join(', ');
  }

  // 한국(Asia/Seoul) 시간대 기기에서는 KST만, 그 외에는 CAT · KST를 함께 보여줍니다.
  // forceBoth=true 이면(공유 문구 등 다른 사람에게 보내는 텍스트) 시간대와 상관없이 둘 다 표기합니다.
  function formatKickoff(nextMatch, forceBoth) {
    if (!nextMatch.kickoffDate || !nextMatch.kickoffTime) return '';
    const [y, mo, d] = nextMatch.kickoffDate.split('-').map(Number);
    const [hh, mm] = nextMatch.kickoffTime.split(':').map(Number);

    const dateObj = new Date(y, mo - 1, d);
    const weekdayKo = WEEKDAY_KO[dateObj.getDay()];
    const weekdayEn = dateObj.toLocaleDateString('en-US', { weekday: 'short' });
    const monthEn = dateObj.toLocaleDateString('en-US', { month: 'short' });

    // 말라위(CAT, UTC+2) → KST(UTC+9)는 +7시간
    const kstDate = new Date(y, mo - 1, d, hh + 7, mm);
    const kstMo = kstDate.getMonth() + 1;
    const kstD = kstDate.getDate();
    const kstWeekdayKo = WEEKDAY_KO[kstDate.getDay()];
    const kstWeekdayEn = kstDate.toLocaleDateString('en-US', { weekday: 'short' });
    const kstMonthEn = kstDate.toLocaleDateString('en-US', { month: 'short' });
    const kstTime = `${String(kstDate.getHours()).padStart(2, '0')}:${String(kstDate.getMinutes()).padStart(2, '0')}`;
    const dayShifted = kstD !== d;

    if (IS_SEOUL_TZ && !forceBoth) {
      return isKorean
        ? `${kstMo}.${kstD}(${kstWeekdayKo}) ${kstTime} KST`
        : `${kstWeekdayEn}, ${kstMonthEn} ${kstD} · ${kstTime} KST`;
    }

    if (isKorean) {
      if (!dayShifted) {
        return `${mo}.${d}(${weekdayKo}) ${nextMatch.kickoffTime} CAT · ${kstTime} KST`;
      }
      const catTxt = `${mo}.${d}(${weekdayKo}) ${nextMatch.kickoffTime} CAT`;
      const kstTxt = `${kstMo}.${kstD}(${kstWeekdayKo}) ${kstTime} KST`;
      return `${catTxt}<br>${kstTxt}`;
    }
    if (!dayShifted) {
      return `${weekdayEn}, ${monthEn} ${d} · ${nextMatch.kickoffTime} CAT / ${kstTime} KST`;
    }
    const catTxt = `${weekdayEn}, ${monthEn} ${d} · ${nextMatch.kickoffTime} CAT`;
    const kstTxt = `${kstWeekdayEn}, ${kstMonthEn} ${kstD} · ${kstTime} KST`;
    return `${catTxt}<br>${kstTxt}`;
  }

  // ===== 다음 경기 미니 스트립 (메뉴 바 ~ 순위표 사이) =====

  // ===== 컵대회 다음 경기 (data.js cupTournaments 연동) =====
  // cupTournaments[].rounds[].matches[] 중 우리 팀이 낀 경기에서, 점수가 아직 없고 날짜(date)가 있는 것 가운데
  // 킥오프가 가장 빠른 경기를 리그 nextMatch와 같은 모양으로 돌려줍니다. 컵 데이터가 비어 있으면 null.
  function cupKickoffKey(x) { return (x.kickoffDate || '9999-12-31') + ' ' + (x.kickoffTime || '99:99'); }

  // Same-day fixtures without a usable kickoff remain date-only; club cup defaults are applied for display.
  function compareUpcomingKickoff(a, b) {
    if (a.kickoffDate && a.kickoffDate === b.kickoffDate && a.comp !== b.comp) {
      if (a.comp === 'cup' && !a.kickoffTime) return -1;
      if (b.comp === 'cup' && !b.kickoffTime) return 1;
    }
    return cupKickoffKey(a).localeCompare(cupKickoffKey(b));
  }

  function listMyCupFixtures(onlyCup) {
    const out = [];
    (onlyCup ? [onlyCup] : getDisplayCups()).forEach(function (cup) {
    (Array.isArray(cup.rounds) ? cup.rounds : []).forEach(function (r) {
      ((r && r.matches) || []).forEach(function (m) {
        if (!m || !m.home || !m.away || !m.date || m.postponed) return;
        if ((m.homeScore != null && m.awayScore != null) || cupWinnerSide(m)) return; // 이미 끝난 경기
        const iAmHome = isMyTeamName(m.home, m.homeKo);
        if (!iAmHome && !isMyTeamName(m.away, m.awayKo)) return;
        const oppEn = iAmHome ? m.away : m.home;
        const oppTeam = leagueData.find(function (x) { return x.nameEn === oppEn; });
        out.push({
          isBye: false, comp: 'cup', homeAway: iAmHome ? 'H' : 'A',
          cupId: cup.id, cupRoundIndex: cup.rounds.indexOf(r), cupMatchIndex: r.matches.indexOf(m),
          venueType: cupMyVenueType(cup.id === 'faCup2627', m, iAmHome, cup.id),
          oppEn: oppEn, oppKo: (iAmHome ? m.awayKo : m.homeKo) || (oppTeam && oppTeam.nameKo) || oppEn,
          oppLogo: cupLogoSrc(oppEn),
          kickoffDate: m.date, kickoffTime: m.time,
          homeEn: m.home, homeKo: m.homeKo || (iAmHome ? '치주물루 유나이티드 FC' : ((oppTeam && oppTeam.nameKo) || m.home)),
          awayEn: m.away, awayKo: m.awayKo || (iAmHome ? ((oppTeam && oppTeam.nameKo) || m.away) : '치주물루 유나이티드 FC'),
          roundLabelKo: r.labelKo || r.labelEn || '', roundLabelEn: r.labelEn || r.labelKo || '',
          notchNameKo: cup.notchNameKo || cup.chipKo || cup.nameKo || '',
          notchNameEn: cup.notchNameEn || cup.chipEn || cup.nameEn || '',
          venueKo: m.venueKo, venueEn: m.venueEn,
          compKo: (cup.nameKo || '컵대회'), compEn: (cup.nameEn || 'Cup')
        });
      });
    });
    });
    out.sort(function (a, b) { return cupKickoffKey(a) < cupKickoffKey(b) ? -1 : cupKickoffKey(a) > cupKickoffKey(b) ? 1 : 0; });
    return out;
  }

  // 상단 다음경기 카드용: 리그 다음 경기와 컵 다음 경기 중 킥오프가 빠른 쪽이 primary, 다른 쪽은 secondary.
  function pickNextMatchesForStrip(team) {
    const lg = (team && team.nextMatch && !team.nextMatch.isBye) ? Object.assign({ comp: 'league' }, team.nextMatch) : null;
    const cup = listMyCupFixtures()[0] || null;
    if (lg && cup) return compareUpcomingKickoff(cup, lg) < 0 ? { primary: cup, secondary: lg } : { primary: lg, secondary: cup };
    return { primary: lg || cup, secondary: null };
  }

  // 다음 경기 노치만 대회 표시명과 라운드명으로 조합합니다. 새 컵도 동일한 데이터 계약을 사용합니다.
  function cupLiveRoundLabel(match) {
    const name = isKorean ? (match.notchNameKo || match.compKo) : (match.notchNameEn || match.compEn);
    let round = String((isKorean ? match.roundLabelKo || match.roundLabelEn : match.roundLabelEn || match.roundLabelKo) || '').trim();
    round = round.replace(/(\d+)\s*라운드/g, '$1R').replace(/\bRound\s+(\d+)\b/gi, 'R$1');
    return [name, round].filter(Boolean).join(' ');
  }
  function nextMatchNotchLabels(match, week) {
    const join = (name, round) => [name, round].map(v => String(v || '').trim()).filter(Boolean).join(' · ');
    if (!match || match.comp !== 'cup') {
      return { ko: join('리그', wkKo(week)), en: join('League', wkEn(week, 'WK', ' ')) };
    }
    const koRound = String(match.roundLabelKo || match.roundLabelEn || '').trim().replace(/^지역\s*(\d+)\s*라운드$/, '지역 $1R');
    const enRound = String(match.roundLabelEn || match.roundLabelKo || '').trim();
    return {
      ko: join(match.notchNameKo || match.notchNameEn || '다음경기', koRound),
      en: join(match.notchNameEn || match.notchNameKo || 'Next', enRound)
    };
  }

  // 다음 경기 카드에서만 쓰는, 등록 구장에 없는 컵대회 장소의 한글 표기.
  const nextMatchVenueNamesKo = new Map([
    ['chisumbu', '치숨부'],
    ['kakuyu ground', '카쿠유 구장'],
    ['kapando primary school ground', '카판도 초등학교 구장'],
    ['kazomba ground', '카좀바 구장'],
    ['lupaso ground', '루파소 구장'],
    ['masamba asiyana', '마삼바 아시야나'],
    ['masamba asiyana ground', '마삼바 아시야나 구장'],
    ['mkondezi ground', '므콘데지 구장'],
    ['mpamba ground', '음팜바 구장'],
    ['rumphi', '룸피'],
    ['rumphi stadium', '룸피 스타디움'],
    ['thazima ground', '타지마 구장'],
    ['thumbi ground', '툼비 구장']
  ]);

  // PC 전용 실황 합치기: 위 카드가 지금 보여주는 "리그 다음 경기"의 홈/원정/킥오프 정보.
  // 카드를 통째로 다시 그릴 때마다 갱신되고, 컵 경기이거나 경기가 없으면 null입니다.
  let nmsStripLiveCtx = null;

  function nmsRankTypographyHtml(value) {
    const text = String(value || '');
    const match = /^(#?)(\d+)(위?)$/.exec(text);
    if (!match) return escapeHtml(text);
    return (match[1] ? '<span class="nms-rank-unit">#</span>' : '') +
      '<span class="nms-rank-number">' + match[2] + '</span>' +
      (match[3] ? '<span class="nms-rank-unit">위</span>' : '');
  }

  function nmsKitContrast(hex) {
    if (typeof hex !== 'string' || !/^#[0-9a-f]{6}$/i.test(hex)) return null;
    const rgb = hex.slice(1).match(/../g).map(v => parseInt(v, 16));
    const lum = channels => {
      const linear = channels.map(v => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
      return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
    };
    const original = lum(rgb);
    // Keep the broadcast-style white type on moderately bright team colours.
    // Darken the panel only as far as needed, with a small margin above AA.
    const darkText = original > 0.3;
    const foreground = darkText ? '#111827' : '#FFFFFF';
    let panel = rgb;
    if (!darkText) {
      for (let step = 1; 1.05 / (lum(panel) + 0.05) < 4.8 && step <= 100; step++) {
        panel = rgb.map(v => Math.floor(v * (1 - step / 100)));
      }
    }
    return { background: '#' + panel.map(v => v.toString(16).padStart(2, '0')).join('').toUpperCase(), foreground, darkText, corrected: panel !== rgb };
  }

  // Home card only. Compare rendered panel colours with opaque crest pixels.
  function nmsCrestPanel(pixels, current, alternate, other) {
    const linear = v => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    const luminance = (r, g, b) => 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
    const samples = [];
    for (let i = 0; i < pixels.length; i += 4) {
      if (pixels[i + 3] >= 192) samples.push(luminance(pixels[i], pixels[i+1], pixels[i+2]));
    }
    if (!samples.length) return current;
    const coverage = hex => {
      const bg = luminance(...nmsKitContrast(hex).background.slice(1).match(/../g).map(v => parseInt(v, 16)));
      return samples.filter(v => (Math.max(bg, v) + 0.05) / (Math.min(bg, v) + 0.05) >= 3).length / samples.length;
    };
    let best = current, score = coverage(current);
    if (score >= 0.5) return current;
    for (const hex of [alternate, '#FFFFFF', '#111827']) {
      const panel = nmsKitContrast(hex);
      if (!panel || kitColorDistance(panel.background, nmsKitContrast(other).background) < KIT_SIMILAR_DISTANCE) continue;
      const next = coverage(hex);
      if (next > score) { best = hex; score = next; }
      if (score >= 0.5) break;
    }
    return best;
  }

  function nmsCheckCrests(el, kit, opponent) {
    const palette = TEAM_COLORS[opponent];
    const panels = { ...kit };
    el.querySelectorAll('.nmh-team.nmh-kit img.nmh-crest').forEach(img => {
      const team = img.closest('.nmh-team');
      const mine = team.classList.contains('nmh-team-mine');
      const side = mine ? 'mine' : 'opp';
      const colors = mine ? { main: MY_TEAM_KIT.home, sub: MY_TEAM_KIT.away } : palette;
      const alternate = colors && (kit[side] === colors.main ? colors.sub : colors.main);
      const check = () => {
        if (!el.contains(img) || !img.naturalWidth) return;
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 32;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        let pixels;
        try {
          ctx.drawImage(img, 0, 0, 32, 32);
          pixels = ctx.getImageData(0, 0, 32, 32).data;
        } catch { return; } // Keep the original kit for unreadable images.
        const hex = nmsCrestPanel(pixels, kit[side], alternate, panels[mine ? 'opp' : 'mine']);
        if (hex === kit[side]) return;
        panels[side] = hex;
        const panel = nmsKitContrast(hex);
        team.style.setProperty('--tc', panel.background);
        team.style.setProperty('--nmh-kit-fg', panel.foreground);
        team.classList.toggle('nmh-kit-light', panel.darkText);
        team.classList.toggle('nmh-kit-white', panel.background === '#FFFFFF');
      };
      if (img.complete) check();
      else img.addEventListener('load', check, { once: true });
    });
  }

  function renderNextMatchStripInner() {
    const el = document.getElementById('nextMatchStrip');
    if (!el) return;
    el.removeAttribute('aria-busy');
    // 카드를 통째로 새로 그리면 실황 표시도 초기화됩니다(끝에서 applyNextMatchStripLive가 다시 입힘).
    el.classList.remove('nms-live');
    el.removeAttribute('data-live-state');
    el.style.minHeight = '';
    el._nmsLiveOrig = null;
    nmsStripLiveCtx = null;
    const info = getMyRankedTeam();
    if (!info) { el.innerHTML = ''; return; }
    const t = info.team;
    const preview = (typeof computeNextMatchPreview === 'function')
      ? computeNextMatchPreview(t.nameEn, t.nameKo)
      : null;
    const nextWeek = preview && preview.roundKey
      ? parseInt(preview.roundKey.replace('round', ''), 10)
      : (sortedRoundKeys().length + 1);
    const weekLbl = isKorean ? `${wkKo(nextWeek)}` : `${wkEn(nextWeek, 'WK', ' ')}`;

    const sel = pickNextMatchesForStrip(t);
    const nmx = sel.primary;           // 화면에 크게 보여줄 다음 경기(리그 또는 컵)
    const isCupNext = !!(nmx && nmx.comp === 'cup');

    if (!nmx) {
      el.classList.remove('nms-matchday');
      const liveBarNone = document.getElementById('nextMatchLiveBar');
      if (liveBarNone) liveBarNone.removeAttribute('data-kickoff-utc');
      if (t.nextMatch && t.nextMatch.isBye) {
        el.innerHTML = `
        <div class="nmh-eyebrow lbl" data-en="${escapeHtml(nextMatchNotchLabels(null, nextWeek).en)}" data-ko="${escapeHtml(nextMatchNotchLabels(null, nextWeek).ko)}">${escapeHtml(nextMatchNotchLabels(null, nextWeek)[isKorean ? 'ko' : 'en'])}</div>
        <div class="nmh-bye lbl" data-en="Bye week: no match this round" data-ko="이번 라운드는 쉬는 주예요">${isKorean ? '이번 라운드는 쉬는 주예요' : 'Bye week: no match this round'}</div>`;
      } else {
        // 남은 일정이 아직 등록되지 않았으면(nextMatch === null) 에러 대신 안내 문구를 보여줍니다.
        const tbdKo = '후반기 리그 일정이 아직 발표되지 않았어요<br>일정이 정해지는 대로 반영할게요.';
        const tbdEn = 'Second-half league fixtures have not been announced yet.<br>We will update as soon as the schedule is set.';
        // [임시] data.js의 seasonOpeningNotice(후반기 개막일)가 있고 아직 지나지 않았으면 D-day를 크게 보여줍니다.
        // 개막일 기준은 한국 달력 날짜(KST)입니다. 날짜가 지나면 위 기본 안내 문구로 자동 복귀합니다.
        let openDays = null, openDate = null;
        if (typeof seasonOpeningNotice !== 'undefined' && seasonOpeningNotice && seasonOpeningNotice.date) {
          const mm = String(seasonOpeningNotice.date).match(/^(\d{4})-(\d{2})-(\d{2})$/);
          if (mm) {
            const openMs = Date.UTC(+mm[1], +mm[2] - 1, +mm[3]) - 9 * 3600000; // 그날 KST 0시
            openDays = Math.round((kstMidnightUTCMillis(openMs) - kstMidnightUTCMillis(Date.now())) / 86400000);
            openDate = new Date(+mm[1], +mm[2] - 1, +mm[3]);
          }
        }
        if (openDays !== null && openDays >= 0) {
          const od = openDate;
          const dateKo = `${od.getMonth() + 1}월 ${od.getDate()}일 (${WEEKDAY_KO[od.getDay()]})`;
          const dateEn = od.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
          const eyeKo = seasonOpeningNotice.labelKo || '후반기 리그 개막';
          const eyeEn = seasonOpeningNotice.labelEn || 'Second-half league kickoff';
          const ddTxt = openDays === 0 ? 'D-DAY' : `D-${openDays}`;
          const subKo = '상세 경기 일정은 정해지는 대로 반영할게요.';
          const subEn = 'Match schedule will be added as soon as it is set.';
          el.innerHTML = `
        <div class="nmh-eyebrow lbl" data-en="${eyeEn}" data-ko="${eyeKo}">${isKorean ? eyeKo : eyeEn}</div>
        <div class="nmh-opening-dday">${ddTxt}</div>
        <div class="nmh-opening-date lbl" data-en="${dateEn}" data-ko="${dateKo}">${isKorean ? dateKo : dateEn}</div>
        <div class="nmh-opening-sub lbl" data-en="${subEn}" data-ko="${subKo}">${isKorean ? subKo : subEn}</div>`;
        } else {
          el.innerHTML = `
        <div class="nmh-eyebrow lbl" data-en="Next" data-ko="다음경기">${isKorean ? '다음경기' : 'Next'}</div>
        <div class="nmh-bye lbl" data-en="${tbdEn}" data-ko="${tbdKo}">${isKorean ? tbdKo : tbdEn}</div>`;
        }
      }
      updateNextMatchLiveBar();
      return;
    }

    const notchLabels = nextMatchNotchLabels(nmx, nextWeek);

    const ranked = getRankedTeams('all');
    const oppIdx = ranked.findIndex(rt => rt.nameEn === nmx.oppEn);
    const oppRank = oppIdx !== -1 ? oppIdx + 1 : null;
    const oppRankTxt = oppRank ? (isKorean ? `${oppRank}위` : `#${oppRank}`) : '';
    const myRankTxt = info.rank ? (isKorean ? `${info.rank}위` : `#${info.rank}`) : '';
    const haInfoX = upcomingHaInfo(nmx, 'caps');
    const haClass = haInfoX ? 'ha-' + (isCupNext && haInfoX.cls === 'neutral' ? 'home' : haInfoX.cls) : 'ha-tbd';
    const haLabel = haInfoX ? haInfoX.label : (isKorean ? '홈/원정 미정' : 'TBD');
    const oppNameFull = isKorean ? nmx.oppKo : nmx.oppEn;
    const myNameFull = isKorean ? t.nameKo : t.nameEn;
    const oppName = oppNameFull.split(' ')[0];
    const myName = myNameFull.split(' ')[0];
    // 모바일은 짧은 이름(첫 단어), PC·태블릿(>600px)은 정식 이름을 CSS로 골라 보여줍니다.
    const nmNameHtml = (full) => `<span class="nm-short">${String(full).split(' ')[0]}</span><span class="nm-full">${full}</span>`;
    const nmEscAttr = (h) => h.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const kickoffTxt = formatKickoff(nmx).replace(/(\d{2}:\d{2}) (KST|CAT)\b/g, '$1\u00a0$2');
    const nextMatchHomeEn = nmx.homeAway === 'H' ? t.nameEn : nmx.oppEn;
    const nextMatchVenue = isCupNext
      ? { nameKo: nmx.venueKo, nameEn: nmx.venueEn }
      : getTeamVenue(nextMatchHomeEn, nextWeek);
    const { nameKo: venueKo, nameEn: venueEn } = nextMatchVenue || {};
    const venueAliasKo = nextMatchVenueNamesKo.get(venueKey(venueEn || venueKo));
    const nextMatchVenueName = isKorean
      ? (/[가-힣]/.test(venueKo || '') ? venueKo : venueAliasKo || venueKo || venueEn)
      : venueEn || (isCupNext ? venueKo : '');
    const weatherHtml = matchWeatherPlaceholderHtml(
      nextMatchHomeEn,
      nmx.kickoffDate, nmx.kickoffTime,
      'nms-weather', true, isCupNext ? matchCompareVenue(nmx) : undefined
    );
    const kickoffMs = (typeof kickoffUTCMillis === 'function')
      ? kickoffUTCMillis(nmx.kickoffDate, nmx.kickoffTime) : null;
    // KST 달력 기준 날짜 차이로 계산합니다(예: 킥오프가 "내일"이면 지금이 몇 시든 항상 D-1).
    const daysLeft = kickoffMs
      ? Math.max(0, Math.round((kstMidnightUTCMillis(kickoffMs) - kstMidnightUTCMillis(Date.now())) / 86400000))
      : null;
    const ddayTxt = daysLeft === null ? '' : (daysLeft === 0 ? (isKorean ? 'D-DAY' : 'D-DAY') : `D-${daysLeft}`);
    nmsStripLiveCtx = ((!isCupNext || nmx.cupId === 'mmbelwaCup' || (liveEngine2Enabled()&&nmx.cupId==='faCup2627')) && kickoffMs) ? {
      cupId: isCupNext ? nmx.cupId : null,
      homeEn: nmx.homeAway === 'H' ? t.nameEn : nmx.oppEn,
      awayEn: nmx.homeAway === 'H' ? nmx.oppEn : t.nameEn,
      kickoffMs: kickoffMs,
      weekLbl: isCupNext ? cupLiveRoundLabel(nmx) : weekLbl
    } : null;
    // 경기가 있는 당일(또는 이미 시작됨)이면 카드 테두리에 은은하게 맥동하는
    // 그라데이션 빛을 둘러서 "오늘 경기 있음"을 한눈에 알아볼 수 있게 합니다.
    el.classList.toggle('nms-matchday', daysLeft === 0);

    // 홈이면 우리 팀이 왼쪽, 원정이면 우리 팀이 오른쪽에 오도록 팀 블록의 순서를 바꿉니다.
    // 팀 색상: 치주물루는 홈=파랑/원정=흰색, 상대는 로고 대표색(우리와 비슷하면 보조색). 컵 상대의 색 정보가 없으면 흰색으로 표시합니다.
    // 컵은 중립 구장에서도 치주물루 홈 유니폼색을 사용합니다. 팀 순서와 장소 구분은 변경하지 않습니다.
    const kit = (typeof getMatchKitColors === 'function')
      ? (getMatchKitColors(nmx.oppEn, isCupNext ? 'H' : nmx.homeAway) ||
        (isCupNext ? { mine: MY_TEAM_KIT.home, opp: '#FFFFFF' } : null))
      : null;
    // Approved Luviri pairing, independent of home/away order.
    const luviri = nmx.oppEn === 'Luviri FC';
    if (kit && luviri) Object.assign(kit, { opp: '#FDE8E8', mine: '#073B91' });
    const kitAttr = (hex) => {
      const colors = nmsKitContrast(hex);
      return colors ? ` style="--tc:${colors.background};--nmh-kit-fg:${colors.foreground}"` : '';
    };
    const kitCls = (hex) => {
      const colors = nmsKitContrast(hex);
      return colors ? ` nmh-kit${hex.toUpperCase() === '#FFFFFF' ? ' nmh-kit-white' : ''}${colors.darkText ? ' nmh-kit-light' : ''}` : '';
    };
    const myTeamHtml = `
        <div class="nmh-team nmh-team-mine${kitCls(kit && kit.mine)}"${kitAttr(kit && kit.mine)}>
          <img class="team-logo nmh-crest" src="./dd.svg" alt="Chizumulu United FC">
          <span class="lbl" data-en="${nmEscAttr(nmNameHtml(t.nameEn))}" data-ko="${nmEscAttr(nmNameHtml(t.nameKo))}" title="${myNameFull}">${nmNameHtml(myNameFull)}</span>
          ${myRankTxt ? `<span class="nms-opp-rank">${nmsRankTypographyHtml(myRankTxt)}</span>` : ''}
        </div>`;
    const oppTeamHtml = `
        <div class="nmh-team${kitCls(kit && kit.opp)}"${kitAttr(kit && kit.opp)}>
          ${nmx.oppLogo ? `<img class="team-logo nmh-crest opp-logo" data-en-name="${nmx.oppEn}" data-ko-name="${nmx.oppKo}" title="${oppNameFull}" src="${nmx.oppLogo}" alt="${nmx.oppEn}">` : blankCrestSlot(nmx.oppEn, 'team-logo nmh-crest opp-logo nmh-crest-fallback') || `<span class="team-logo nmh-crest opp-logo nmh-crest-fallback" title="${oppNameFull}">${String(nmx.oppEn || '?').trim().charAt(0).toUpperCase()}</span>`}
          <span title="${oppNameFull}">${nmNameHtml(oppNameFull)}</span>
          ${oppRankTxt ? `<span class="nms-opp-rank">${nmsRankTypographyHtml(oppRankTxt)}</span>` : ''}
        </div>`;
    // 모바일: 날짜와 날씨를 같은 줄(캘린더·공유 버튼 왼쪽)에 보여주기 위한 날씨 사본(기본은 CSS로 숨김, 모바일에서만 표시).
    const inlineWeatherHtml = weatherHtml
      ? weatherHtml.replace('class="match-weather nms-weather"', 'class="match-weather nms-weather nms-weather-inline"')
      : '';
    const leftTeamHtml = nmx.homeAway === 'H' ? myTeamHtml : oppTeamHtml;
    const rightTeamHtml = nmx.homeAway === 'H' ? oppTeamHtml : myTeamHtml;

    el.innerHTML = `
      <div class="nmh-eyebrow"><span class="lbl" data-en="${escapeHtml(notchLabels.en)}" data-ko="${escapeHtml(notchLabels.ko)}">${escapeHtml(isKorean ? notchLabels.ko : notchLabels.en)}</span>${ddayTxt ? `<span class="nmh-eyebrow-dday">${ddayTxt}</span>` : ''}</div>
      <div class="nmh-top">
        ${leftTeamHtml}
        <div class="nmh-center">
          ${ddayTxt ? `<div class="nmh-dday">${ddayTxt}</div>` : ''}
          ${(daysLeft === 0 && kickoffMs) ? `<div class="nmh-dday-clock" data-kickoff-utc="${kickoffMs}">${nmsKickoffClockText(kickoffMs)}</div>` : ''}
          <div class="nmh-meta-line">
            <div class="nmh-meta">${kickoffTxt || ''}</div>
            ${inlineWeatherHtml}
          </div>
          ${nextMatchVenueName ? `<div class="nmh-venue">${svgIcon('stadium')} ${escapeHtml(nextMatchVenueName)}</div>` : ''}
        </div>
        ${rightTeamHtml}
      </div>
      
      <div class="nmh-bottom">
        <span class="ha-badge ${haClass} nms-ha">${haLabel}</span>
        ${weatherHtml}
        <div class="nms-impact" id="nmsImpact" hidden></div>
        <span class="nms-action-group">
          <button class="nms-action-btn" onclick="downloadNextMatchICS()" aria-label="${isKorean ? '이 경기만 캘린더에 추가' : 'Add to calendar'}" title="${isKorean ? '이 경기만 캘린더에 추가' : 'Add to calendar'}">
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M3 9H21M7 3V5M17 3V5M6.2 5H17.8C19 5 20 6 20 7.2V18.8C20 20 19 21 17.8 21H6.2C5 21 4 20 4 18.8V7.2C4 6 5 5 6.2 5Z" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M12 12v6m-3-3h6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>
          </button>
          <button type="button" class="nms-action-btn" onclick="openLeagueCalendarSubscription()" aria-haspopup="dialog" aria-label="${isKorean ? '리그 일정 캘린더' : 'League fixtures calendar'}" title="${isKorean ? '리그 일정 캘린더' : 'League fixtures calendar'}">
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M3 9H21M7 3V5M17 3V5M6.2 5H17.8C19 5 20 6 20 7.2V18.8C20 20 19 21 17.8 21H6.2C5 21 4 20 4 18.8V7.2C4 6 5 5 6.2 5Z" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M8 13H16M8 17H13" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>
          </button>
          <button class="nms-action-btn" onclick="shareNextMatch()" aria-label="${isKorean ? '경기 공유' : 'Share'}" title="${isKorean ? '공유하기' : 'Share'}">
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M8.6 13.5L15.4 17.5M15.4 6.5L8.6 10.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><circle cx="18" cy="5" r="2.4" stroke="currentColor" stroke-width="1.6"/><circle cx="6" cy="12" r="2.4" stroke="currentColor" stroke-width="1.6"/><circle cx="18" cy="19" r="2.4" stroke="currentColor" stroke-width="1.6"/></svg>
          </button>
        </span>
      </div>`;

    if (kit && !luviri) nmsCheckCrests(el, kit, nmx.oppEn);
    const liveBar = document.getElementById('nextMatchLiveBar');
    if (liveBar) {
      const kickoffMs = kickoffUTCMillis(nmx.kickoffDate, nmx.kickoffTime);
      if (kickoffMs) liveBar.setAttribute('data-kickoff-utc', kickoffMs);
      else liveBar.removeAttribute('data-kickoff-utc');
    }
    updateNextMatchLiveBar();
    hydrateWeatherWidgets();
    try { applyNextMatchStripLive(); } catch (e) { /* 실황 합치기는 부가 기능: 실패해도 기본 카드는 유지 */ }
  }

  // ===== PC 전용: 치주물루 경기 실황을 위쪽 '다음경기' 카드에서 보여주기 =====
  // api.chizumulu.net이 준 경기(진행 중 / 최근 소식 / 종료) 중, 지금 위 카드가 보여주는 리그 다음 경기와
  // 같은 경기가 있으면 가운데 D-DAY 블록만 스코어로 바꿔치기합니다. API가 아무것도 안 주면 기존 카드 그대로입니다.
  // 같은 경기가 아래 라이브 티커에 또 나오지 않도록 renderLeagueLiveTicker에서 이 경기는 뺍니다.
  // 카드 전체를 다시 그리지 않고 가운데 블록(.nmh-center)·머리말·득점자만 갈아끼우므로
  // 날씨 위젯이나 D-DAY 시계는 폴링 때마다 깜빡이거나 재시작되지 않습니다.
  const NMS_LIVE_PC_MQ = window.matchMedia ? window.matchMedia('(min-width: 1200px)') : null; // 컵 패널이 우측 카드로 보이는 폭(경기 진행 소식을 거기서 보여줌)
  function nmsLiveIsPc() { return !!(NMS_LIVE_PC_MQ && NMS_LIVE_PC_MQ.matches); }

  function findNextMatchStripLiveMatch() {
    const ctx = nmsStripLiveCtx;
    if (!ctx) return null;
    const now = Date.now();
    if(ctx.cupId)return cupLiveForFixture(ctx.cupId,ctx.homeEn,ctx.awayEn,ctx.kickoffMs,now);
    if (now < ctx.kickoffMs || now > ctx.kickoffMs + LEAGUE_LIVE_FORCE_CLOSE_MS ||
        isRecordedLeagueForfeit(ctx.homeEn, ctx.awayEn, now)) return null;
    const list = Array.isArray(leagueLiveRenderedCache) ? leagueLiveRenderedCache : [];
    // API가 홈/원정을 data.js 일정과 반대로 줄 때도 같은 경기로 인정합니다(스코어·득점자 좌우는 apply에서 맞바꿈).
    const pairKey = leagueTeamPairKey(ctx.homeEn, ctx.awayEn);
    return list.find(m => m
      && leagueTeamPairKey(resolveLeagueTeamNameEn(m.homeTeam) || '', resolveLeagueTeamNameEn(m.awayTeam) || '') === pairKey) || null;
  }

  function nmsLiveGoalsHtml(sideGoals) {
    const fmtMin = (txt) => {
      if (!txt) return '';
      const mm = String(txt).match(/(\d+)\s*(?:\+\s*(\d+))?/);
      if (!mm) return String(txt);
      const num = mm[2] ? `${mm[1]}+${mm[2]}` : mm[1];
      return isKorean ? `${num}분` : `${num}'`;
    };
    const localize = (name) => {
      const raw = String(name || '').trim();
      if (!raw) return raw;
      let key = raw.toUpperCase();
      if (typeof nameAliases !== 'undefined' && nameAliases[key]) key = nameAliases[key];
      const info = (typeof playerDirectory !== 'undefined') ? playerDirectory[key] : null;
      return info ? (isKorean ? info.nameKo : info.nameEn) : raw;
    };
    const groups = new Map();
    sideGoals.forEach((g, i) => {
      const scorer = String(g.scorer || '').trim();
      const key = scorer ? scorer.toLowerCase() : 'unknown-' + i;
      if (!groups.has(key)) groups.set(key, { scorer: scorer, goals: [] });
      groups.get(key).goals.push(g);
    });
    return Array.from(groups.values()).map(gr => {
      const mins = gr.goals.map(g => fmtMin(g.minuteText)).filter(Boolean).join(', ');
      const cnt = gr.goals.length;
      return `<div class="nmh-live-goal">${svgIcon('ball')} ${escapeHtml(mins ? mins + ' ' : '')}${escapeHtml(localize(gr.scorer))}${cnt > 1 ? ` <b>×${cnt}</b>` : ''}</div>`;
    }).join('');
  }

  // 실황 중 위 카드의 경기 진행 소식(문자중계)을 오른쪽 컵대회 카드 자리에서 보여줍니다.
  // 라이브 창이 사라지면(= 위 카드가 평소 D-DAY 모드로 돌아가면) 컵대회 카드를 원래대로 복원합니다.
  function nmsLiveFeedRows(m, includeGoals = false, mobile = false) {
    const fmtMin = (txt) => {
      if (!txt) return '';
      const mm = String(txt).match(/(\d+)\s*(?:\+\s*(\d+))?/);
      if (!mm) return String(txt);
      const num = mm[2] ? `${mm[1]}+${mm[2]}` : mm[1];
      return isKorean ? `${num}분` : `${num}'`;
    };
    const com = Array.isArray(m.commentary) ? m.commentary : [];
    const posts = com.slice().reverse().map(c => {
      const meta = c.type ? leagueEventMeta(c) : null;
      const icon = (meta && meta.icon !== '•') ? meta.icon : svgIcon('chat');
      return { t: fmtMin(c.minuteText) || formatLeagueCommentaryClock(c.ts), icon, text: isKorean ? c.ko : c.en };
    });
    if (posts.length && !includeGoals) return posts;

    const events = Array.isArray(m.events) ? [...m.events] : [];
    if (includeGoals && Array.isArray(m.goals)) {
      for (const goal of m.goals) {
        events.push({ type: 'goal', minuteText: goal.minuteText, players: [goal.scorer].filter(Boolean) });
      }
      // Period markers on the scoreboard often have no minute. Keep their
      // ordering between halves without inventing a displayed minute.
      const order = ev => {
        if (mobile) {
          if (ev.type === 'half_time') return 45.8;
          if (ev.type === 'second_half_kickoff' || ev.type === 'second_half') return 45.9;
          if (ev.type === 'full_time') return Infinity;
        }
        return parseMinuteForSort(ev.minuteText, -1);
      };
      events.sort((a, b) => order(b) - order(a));
    } else events.reverse();
    const postedEvents = new Set(com.filter(c => c.minuteText)
      .map(c => leagueEventMeta(c).en + '|' + leagueTimedGoalMinuteKey(c.minuteText)));
    const recorded = events.flatMap(ev => {
      const meta = mobile && (ev.type === 'second_half_kickoff' || ev.type === 'second_half')
        ? { icon: svgIcon('play'), ko: '후반 시작', en: 'Second half begins' }
        : leagueEventMeta(ev);
      const minute = leagueTimedGoalMinuteKey(ev.minuteText);
      if (minute && postedEvents.has(meta.en + '|' + minute)) return [];
      const who = (ev.players || []).join(isKorean ? ' ↔ ' : ' / ');
      return [{ t: fmtMin(ev.minuteText), icon: meta.icon, text: [isKorean ? meta.ko : meta.en, who].filter(Boolean).join(' ') }];
    });
    return posts.concat(recorded);
  }

  function nmsSyncPanelLive() {
    const panel = document.getElementById('nmCupPanel');
    if (!panel) return;
    nmcSyncCupLiveStates(panel);
    const m = nmsLiveIsPc() ? findNextMatchStripLiveMatch() : null;
    const rows = m ? nmsLiveFeedRows(m,!!m.cupId) : [];
    // 진행 중이면 소식이 아직 없어도 자리를 잡아두고, 최근 소식/종료는 소식이 있을 때만 보여줍니다.
    const takeOver = !!m && (rows.length > 0 || (!m.cupId && !m.ended && !m.stale));
    // 실황 중에는 좌우 비율을 7:3으로 넓혀서 소식이 읽기 편하게 합니다(끝나면 기본 8.5:1.5로 복귀).
    const heroEl = panel.closest('.nm-hero');
    if (heroEl) heroEl.classList.toggle('nm-hero-live', takeOver);
    if (!takeOver) {
      if (panel.classList.contains('nmc-live-feed')) {
        panel.classList.remove('nmc-live-feed');
        panel._nmsFeedHtml = null;
        renderCupHeroPanel();
      }
      return;
    }
    const rowsHtml = rows.length
      ? rows.map(r => `<div class="nmc-feed-row"><span class="nmc-feed-time">${escapeHtml(r.t || '')}</span><span class="nmc-feed-text"><span class="nmc-feed-icon">${r.icon}</span>${escapeHtml(r.text || '')}</span></div>`).join('')
      : `<div class="nmc-feed-empty">${isKorean ? '경기 소식을 기다리는 중이에요' : 'Waiting for match updates'}</div>`;
    const html = `<div class="nmc-feed-head">${(!m.ended && !m.stale) ? '<i class="nmh-live-dot" aria-hidden="true"></i>' : ''}<span>${isKorean ? '경기 진행' : 'Match Events'}${m.cupId && nmsStripLiveCtx ? ' · ' + escapeHtml(nmsStripLiveCtx.weekLbl) + ' · ' + escapeHtml(nmcLiveState(m).label) : ''}</span></div><div class="nmc-feed"><div class="nmc-feed-list">${rowsHtml}</div></div>`;
    if (panel.classList.contains('nmc-live-feed') && panel._nmsFeedHtml === html) return;
    const oldList = panel.querySelector('.nmc-feed-list');
    const keepScroll = oldList ? oldList.scrollTop : 0;
    panel.hidden = false;
    panel.classList.add('nmc-live-feed');
    panel._nmsFeedHtml = html;
    panel.innerHTML = html;
    const newList = panel.querySelector('.nmc-feed-list');
    if (newList && keepScroll) newList.scrollTop = keepScroll;
  }

  function nmsSyncMobileFeed(el, m) {
    let feed = el.querySelector('.nms-mobile-feed');
    if (!m || nmsLiveIsPc()) { if (feed) feed.remove(); return; }
    const rows = nmsLiveFeedRows(m, true, true);
    if(m.cupId&&!rows.length){if(feed)feed.remove();return;}
    const rowHtml = r => `<div class="nmc-feed-row"><span class="nmc-feed-time">${escapeHtml(r.t || '')}</span><span class="nmc-feed-text"><span class="nmc-feed-icon" aria-hidden="true">${r.icon}</span>${escapeHtml(r.text || '')}</span></div>`;
    const ended = m.ended || m.status === 'full_time';
    const live = !ended && !m.stale && !leagueLiveRefreshFailed;
    const label = ended ? (isKorean ? '기록' : 'Recap') : (isKorean ? '중계' : live ? 'Live' : 'Updates');
    const latest = rows[0];
    const text = latest ? latest.text : (isKorean ? '아직 경기 소식이 없어요' : 'No match updates yet');
    const headline = `<span class="nms-feed-tag${live ? ' is-live' : ''}">${label}</span>
      <span class="nms-mobile-feed-latest${latest ? '' : ' nmc-feed-empty'}" aria-live="polite" aria-atomic="true">${latest?.t ? `<span class="nms-feed-minute">${escapeHtml(latest.t)}</span>` : ''}${escapeHtml(text || '')}</span>`;
    const html = latest
      ? `<details><summary class="nms-feed-line">${headline}<span class="nms-feed-all">${isKorean ? '전체' : 'All'} ${rows.length}</span></summary>
          <div class="nmc-feed-list">${rows.map(rowHtml).join('')}</div></details>`
      : `<div class="nms-feed-line">${headline}</div>`;
    if (!feed) { feed = document.createElement('section'); feed.className = 'nms-mobile-feed'; el.appendChild(feed); }
    if (feed._html === html) return;
    const old = feed.querySelector('details');
    const opened = old && old.open;
    const list = feed.querySelector('.nmc-feed-list');
    const scroll = list ? list.scrollTop : 0;
    const focused = feed.contains(document.activeElement);
    feed.innerHTML = html; feed._html = html;
    if (rows.length) {
      feed.querySelector('details').open = !!opened;
      feed.querySelector('.nmc-feed-list').scrollTop = scroll;
      if (focused) feed.querySelector('summary').focus({preventScroll:true});
    }
  }

  function applyNextMatchStripLive() {
    try { nmsSyncPanelLive(); } catch (e) { console.warn('cup panel live feed', e); }
    const el = document.getElementById('nextMatchStrip');
    if (!el) return;
    const ctx = nmsStripLiveCtx;
    const m = findNextMatchStripLiveMatch();
    const center = el.querySelector('.nmh-center');
    const eyebrow = el.querySelector('.nmh-eyebrow');
    const teams = el.querySelectorAll('.nmh-top > .nmh-team');
    const clearLive = () => {
      nmsSyncMobileFeed(el, null);
      if (!el.classList.contains('nms-live')) return;
      const orig = el._nmsLiveOrig;
      if (orig && center) center.innerHTML = orig.centerHtml;
      if (orig && eyebrow) eyebrow.innerHTML = orig.eyebrowHtml;
      el.querySelectorAll('.nmh-live-goals').forEach(n => n.remove());
      el.querySelectorAll('.nms-opp-rank[data-orig]').forEach(n => {
        n.innerHTML = nmsRankTypographyHtml(n.getAttribute('data-orig'));
        n.removeAttribute('data-orig');
        n.classList.remove('nmh-rank-live');
      });
      el.classList.remove('nms-live');
      el.removeAttribute('data-live-state');
      el.style.minHeight = '';
      el._nmsLiveOrig = null;
      try { hydrateWeatherWidgets(); } catch (e) {}
    };
    if (!m || !ctx || !center || !eyebrow || teams.length < 2) {
      clearLive();
      const clock=el.querySelector('.nmh-dday-clock[data-kickoff-utc]');
      if(clock)clock.textContent=nmsKickoffClockText(Number(clock.dataset.kickoffUtc));
      return;
    }

    if (!el.classList.contains('nms-live')) {
      el._nmsLiveOrig = { centerHtml: center.innerHTML, eyebrowHtml: eyebrow.innerHTML };
      // 실황으로 바뀌어도 카드 높이는 기본(D-DAY) 카드 크기 그대로 유지합니다(보이는 상태일 때만 측정).
      const baseH = el.offsetHeight;
      if (baseH > 0) el.style.minHeight = baseH + 'px';
    }
    const venueEl = el.querySelector('.nmh-center .nmh-venue');
    const venueHtml = venueEl ? venueEl.outerHTML
      : ((el._nmsLiveOrig && /nmh-venue/.test(el._nmsLiveOrig.centerHtml))
        ? (el._nmsLiveOrig.centerHtml.match(/<div class="nmh-venue">[\s\S]*?<\/div>/) || [''])[0] : '');

    // 카드의 왼쪽은 항상 data.js 일정상의 홈팀입니다. API 홈/원정이 반대면 스코어와 득점자 좌우를 맞바꿉니다.
    const swapped = m.cupId ? mmbelwaLiveTeam(m.homeTeam.name)!==mmbelwaLiveTeam(ctx.homeEn) : resolveLeagueTeamNameEn(m.homeTeam) !== ctx.homeEn;
    const apiHs = (m.score && m.score.home != null) ? m.score.home : '-';
    const apiAs = (m.score && m.score.away != null) ? m.score.away : '-';
    const hs = swapped ? apiAs : apiHs;
    const as = swapped ? apiHs : apiAs;
    const state = m.ended || m.status === 'full_time' ? 'ended' : (m.stale ? 'stale' : 'live');
    const legacyDelayed=leagueLiveRefreshFailed&&!m.realtime;
    const stateLbl = state === 'ended' ? (isKorean ? '종료' : 'Full time')
      : legacyDelayed ? (isKorean ? '마지막 확인' : 'Last known')
      : state === 'stale' ? (isKorean ? '최근 소식' : 'Recent update') : 'LIVE';
    const pillHtml = state === 'ended'
      ? `<span class="nmh-live-pill is-ended">${isKorean ? '종료' : 'FT'}${m.pendingTableResult ? ' · ' + pendingLeagueResultText() : ''}</span>`
      : (state === 'stale'
        ? `<span class="nmh-live-pill is-stale">${isKorean ? '최근 소식' : 'Recent'}</span><span class="nmh-live-pill">${escapeHtml(formatLeagueLiveMinute(m))}</span>`
        : `<span class="nmh-live-pill">${escapeHtml(formatLeagueLiveMinute(m))}</span>`);

    el.classList.add('nms-live');
    el.setAttribute('data-live-state', state);
    eyebrow.innerHTML = `<span class="nmh-live-eyebrow is-${state}">${state === 'live' && !legacyDelayed ? '<i class="nmh-live-dot" aria-hidden="true"></i>' : ''}<b class="nmh-live-state">${stateLbl}</b><span class="nmh-live-week">${escapeHtml(ctx.weekLbl)}</span></span>`;
    center.innerHTML = `
          <div class="nmh-live-score"><span class="nmh-live-num">${hs}</span><span class="nmh-live-sep">:</span><span class="nmh-live-num">${as}</span></div>
          <div class="nmh-live-status">${pillHtml}</div>
          ${venueHtml}
          <div class="nmh-live-src">${escapeHtml(leagueLiveRefreshText(m))}</div>`;

    // 득점자: 홈(왼쪽 팀) / 원정(오른쪽 팀) 아래에
    const goals = Array.isArray(m.goals) ? m.goals : [];
    [[teams[0], true], [teams[teams.length - 1], false]].forEach(([teamEl, isHome]) => {
      let box = teamEl.querySelector('.nmh-live-goals');
      const html = nmsLiveGoalsHtml(goals.filter(g => (swapped ? !g.isHome : !!g.isHome) === isHome));
      if (!html) { if (box) box.remove(); return; }
      if (!box) { box = document.createElement('div'); box.className = 'nmh-live-goals'; teamEl.appendChild(box); }
      if (box.innerHTML !== html) box.innerHTML = html;
    });

    nmsSyncMobileFeed(el, m);

    if(m.cupId)return; // Cup scores must never affect league rank previews.
    // 순위: 정적 "5위" → 현재 스코어 기준 "5위 → 4위"(티커와 같은 계산, 동시 경기 반영)
    try {
      const prevs = computeLiveRankPreviews((leagueLiveRenderedCache || []).map(x => ({
        homeEn: resolveLeagueTeamNameEn(x.homeTeam),
        awayEn: resolveLeagueTeamNameEn(x.awayTeam),
        hs: (x.score && typeof x.score.home === 'number') ? x.score.home : null,
        as: (x.score && typeof x.score.away === 'number') ? x.score.away : null
      })));
      const pv = prevs[resolveLeagueTeamNameEn(m.homeTeam) + '|' + resolveLeagueTeamNameEn(m.awayTeam)];
      const pvLeft = pv && (swapped ? pv.away : pv.home), pvRight = pv && (swapped ? pv.home : pv.away);
      [[teams[0], pvLeft], [teams[teams.length - 1], pvRight]].forEach(([teamEl, r]) => {
        const rk = teamEl.querySelector('.nms-opp-rank');
        if (!rk || !r || !r.before || !r.after) return;
        if (!rk.hasAttribute('data-orig')) rk.setAttribute('data-orig', rk.textContent);
        if (r.before === r.after) { rk.innerHTML = nmsRankTypographyHtml(rk.getAttribute('data-orig')); rk.classList.remove('nmh-rank-live'); return; }
        const fmt = (n) => isKorean ? `${n}위` : `#${n}`;
        const up = r.after < r.before;
        rk.innerHTML = `<span class="r-from">${fmt(r.before)}</span><span class="r-arrow">→</span><span class="r-to">${up ? '▲' : '▼'} ${fmt(r.after)}</span>`;
        rk.classList.add('nmh-rank-live');
        rk.classList.toggle('is-up', r.after < r.before);
        rk.classList.toggle('is-down', r.after > r.before);
      });
    } catch (e) { /* 순위 미리보기는 부가 정보 */ }
  }

  // 화면 폭이 PC ↔ 모바일 경계를 넘나들면 카드와 티커를 모두 다시 맞춥니다.
  if (NMS_LIVE_PC_MQ) {
    const nmsLiveMqChange = () => {
      try { applyNextMatchStripLive(); } catch (e) {}
      try { renderLeagueLiveTicker(leagueLiveRenderedCache); } catch (e) {}
    };
    if (NMS_LIVE_PC_MQ.addEventListener) NMS_LIVE_PC_MQ.addEventListener('change', nmsLiveMqChange);
    else if (NMS_LIVE_PC_MQ.addListener) NMS_LIVE_PC_MQ.addListener(nmsLiveMqChange);
  }

  // ===== 공유하기 (Web Share API + 클립보드 폴백) =====
  // ===== 토스트 =====
  // showToast(msg, { action: { label, onClick }, tone: 'error', duration })
  // - action이 있으면 메시지 오른쪽에 "다시 시도" 같은 버튼이 붙고, 조금 더 오래 떠 있습니다.
  // - 브라우저 기본 alert() 대신 쓰는 용도입니다 (화면을 막지 않고, 읽는 사람에게는 role="status"로 안내됩니다).
  function showToast(msg, opts) {
    opts = opts || {};
    let toast = document.getElementById('shareToast');
    if (!toast) {
      toast = document.createElement('div');
      toast.id = 'shareToast';
      toast.className = 'share-toast';
      toast.setAttribute('role', 'status');
      toast.setAttribute('aria-live', 'polite');
      document.body.appendChild(toast);
    }
    toast.textContent = '';
    const text = document.createElement('span');
    text.className = 'share-toast-msg';
    text.textContent = msg;
    toast.appendChild(text);
    const hasAction = !!(opts.action && opts.action.label && typeof opts.action.onClick === 'function');
    if (hasAction) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'share-toast-action';
      btn.textContent = opts.action.label;
      btn.addEventListener('click', function () {
        clearTimeout(toast._hideTimer);
        toast.classList.remove('show');
        opts.action.onClick();
      });
      toast.appendChild(btn);
    }
    toast.classList.toggle('has-action', hasAction);
    toast.classList.toggle('is-error', opts.tone === 'error');
    toast.classList.add('show');
    clearTimeout(toast._hideTimer);
    toast._hideTimer = setTimeout(() => toast.classList.remove('show'), opts.duration || (hasAction ? 5000 : 2200));
  }
  // 기존 호출부 호환용
  function showShareToast(msg, duration) { showToast(msg, { duration: duration }); }
  function toastRetry(fn) {
    return { label: isKorean ? '다시 시도' : 'Retry', onClick: fn };
  }

  // ===== 안내 시트 (alert 대체: 긴 설명이나 복사할 상세 내용이 있을 때) =====
  // showNoticeSheet({ title, desc, detail }) — 모바일에서는 아래에서 올라오는 시트, PC에서는 가운데 모달.
  // detail이 있으면 "자세한 상태 보기"로 접어 두고, "상태 복사" 버튼으로 문의할 때 붙여넣을 수 있게 합니다.
  function showNoticeSheet(opts) {
    opts = opts || {};
    const modal = document.getElementById('noticeSheetModal');
    if (!modal) {
      window.alert([opts.title, opts.desc, opts.detail].filter(Boolean).join('\n\n'));
      return;
    }
    document.getElementById('noticeSheetTitle').textContent = opts.title || '';
    const desc = document.getElementById('noticeSheetDesc');
    desc.textContent = opts.desc || '';
    desc.style.display = opts.desc ? '' : 'none';
    const details = document.getElementById('noticeSheetDetails');
    const detailText = document.getElementById('noticeSheetDetailText');
    const copyBtn = document.getElementById('noticeSheetCopyBtn');
    const hasDetail = !!opts.detail;
    details.style.display = hasDetail ? '' : 'none';
    details.open = false;
    detailText.textContent = hasDetail ? opts.detail : '';
    copyBtn.style.display = hasDetail ? '' : 'none';
    copyBtn._detail = opts.detail || '';
    showModalAnimated(modal);
    const ok = modal.querySelector('.notice-sheet-ok');
    if (ok) ok.focus();
  }
  function closeNoticeSheet() {
    const modal = document.getElementById('noticeSheetModal');
    if (modal) closeModalAnimated(modal);
  }
  async function copyNoticeSheetDetail() {
    const btn = document.getElementById('noticeSheetCopyBtn');
    const text = btn && btn._detail;
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      if (window.hapticTap) window.hapticTap();
      showToast(isKorean ? '상태를 복사했어요' : 'Copied');
    } catch (e) {
      showToast(isKorean ? '복사하지 못했어요. 내용을 길게 눌러 직접 복사해 주세요' : 'Could not copy. Select the text and copy it manually');
    }
  }

  async function shareContent(title, text, url) {
    const shareUrl = url || window.location.href;
    if (navigator.share) {
      try {
        await navigator.share({ title, text, url: shareUrl });
        trackUtdAction('utd_share_complete', 'native');
      } catch (e) {
        // 사용자가 공유 시트를 취소한 경우는 조용히 무시합니다.
      }
      return;
    }
    try {
      await navigator.clipboard.writeText(`${text}\n${shareUrl}`);
      trackUtdAction('utd_share_complete', 'clipboard');
      if (window.hapticTap) window.hapticTap();
      showShareToast(isKorean ? '클립보드에 복사했어요' : 'Copied to clipboard');
    } catch (e) {
      showShareToast(isKorean ? '공유에 실패했어요' : 'Share failed');
    }
  }

  function shareAnalysisView(section) {
    const url = new URL(location.href);
    let path;
    let title;
    if (section === 'player-comparison') {
      const team = String(currentTeamInfoKey).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
      path = 'club/' + team + '/analysis/player-comparison';
      title = isKorean ? '선수 비교' : 'Player Comparison';
    } else if (section === 'attack-defense') {
      path = 'stats/analysis/attack-defense';
      title = isKorean ? '공격·수비 비교' : 'Attack vs Defense';
    } else if (currentView === 'stats') {
      path = 'stats/' + statsTab;
      title = isKorean ? '리그 기록' : 'League Records';
    } else if (currentView === 'predict') {
      path = 'predict/' + predictTab;
      title = isKorean ? '리그 예측' : 'League Projections';
    } else {
      return;
    }
    url.hash = '/' + path;
    return shareContent(title, title, url.href);
  }

  function scrollToPlayerComparison(team) {
    const ready = typeof TeamAnalysis !== 'undefined' ? Promise.resolve()
      : loadFeatureScript('team-analysis.js', 'teamAnalysis', () => typeof TeamAnalysis !== 'undefined');
    ready.then(() => requestAnimationFrame(() => {
      if (currentView === 'squad' && currentTeamInfoKey === team && currentTeamInfoTab === 'analysis') {
        const comparison = document.getElementById('taSecPlayers');
        if (comparison) {
          comparison.open = true;
          comparison.scrollIntoView({ block: 'start' });
        }
      }
    })).catch(() => {});
  }

  // 현재 순위표 상위 5팀(+내 팀 순위)을 공유합니다.
  function shareRankTable() {
    const ranked = getRankedTeams('all');
    const info = getMyRankedTeam();
    const ptsLabel = isKorean ? '점' : ' pts';
    const lines = ranked.slice(0, 5).map((t, i) => `${i + 1}. ${isKorean ? t.nameKo : t.nameEn} · ${t.pts}${ptsLabel}`);
    let text = (isKorean ? '📊 NRFA 리그 원 순위표 TOP 5\n' : '📊 NRFA League One: Top 5\n') + lines.join('\n');
    if (info && info.rank > 5) {
      text += `\n...\n${info.rank}. ${isKorean ? info.team.nameKo : info.team.nameEn} · ${info.team.pts}${ptsLabel}`;
    }
    shareContent(isKorean ? 'NRFA 리그 원 순위표' : 'NRFA League One Standings', text);
  }

  // 현재 선택된 라운드의 확정된 경기 결과를 공유합니다.
  function shareRoundResults() {
    if (!currentRoundKey) return;
    const weekNum = allRoundKeysIncludingScheduled().indexOf(currentRoundKey) + 1;
    const weekLabel = isKorean ? `${wkKo(weekNum)}` : `${wkEn(weekNum, 'Week', ' ')}`;
    const matches = buildRoundMatches(currentRoundKey).filter(m => !m.isBye && !m.isScheduled);
    if (!matches.length) {
      showShareToast(isKorean ? '공유할 결과가 아직 없어요' : 'No results to share yet');
      return;
    }
    const lines = matches.map(m => {
      const home = isKorean ? m.homeKo : m.homeEn;
      const away = isKorean ? m.awayKo : m.awayEn;
      return `${home} ${m.homeScore} : ${m.awayScore} ${away}`;
    });
    const text = (isKorean ? `⚽ NRFA 리그 원 ${weekLabel} 결과\n` : `⚽ NRFA League One ${weekLabel} Results\n`) + lines.join('\n');
    shareContent(isKorean ? `NRFA 리그 원 ${weekLabel} 결과` : `NRFA League One ${weekLabel} Results`, text);
  }

  // 우리 팀(치주물루)의 다음 경기 정보를 공유합니다.
  function matchTeamSlug(name) {
    return String(name || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  }

  function leagueFixturePath(home, away, fixtureId) {
    if (fixtureId) return 'match/id/' + encodeURIComponent(fixtureId);
    if (!home || !away) return '';
    return 'match/' + SEASON_START.slice(0, 4) + '/' + matchTeamSlug(home) + '/' + matchTeamSlug(away);
  }

  function fixtureUrl(path) {
    const url = new URL(location.href);
    url.hash = '#/' + path;
    return url.href;
  }

  function findLinkedFixture(parts) {
    const [mode, home, away, observedDate] = parts;
    const live = mode === 'live';
    const byId = mode === 'id';
    if ((!live && !byId && mode !== SEASON_START.slice(0, 4)) || !home || (!byId && !away)) return null;
    if (live && !/^\d{4}-\d{2}-\d{2}$/.test(observedDate || '')) return null;

    const fixtures = allRoundKeysIncludingScheduled().flatMap(roundKey =>
      buildRoundMatches(roundKey).filter(m => !m.isBye && !m.movedToWeek).map(m => ({ ...m, roundKey })));
    if (byId) return fixtures.find(m => m.fixtureId === home) || null;
    if (!live) {
      const oldId = `utd-${mode}.${home}.${away}`;
      return fixtures.find(m => m.fixtureId === oldId) ||
        fixtures.find(m => matchTeamSlug(m.homeEn) === home && matchTeamSlug(m.awayEn) === away) || null;
    }

    const homeEn = resolveLeagueTeamNameEn({name: home});
    const awayEn = resolveLeagueTeamNameEn({name: away});
    if (!homeEn || !awayEn || homeEn === awayEn) return null;
    const pair = leagueTeamPairKey(homeEn, awayEn);
    const seen = Date.parse(observedDate);
    return fixtures
      .filter(m => m.kickoffDate && leagueTeamPairKey(m.homeEn, m.awayEn) === pair &&
        Math.abs(Date.parse(m.kickoffDate) - seen) <= 2 * 86400000)
      .sort((a, b) => Math.abs(Date.parse(a.kickoffDate) - seen) - Math.abs(Date.parse(b.kickoffDate) - seen))[0] || null;
  }

  let activeMatchPath = '';
  let activeLinkedFixture = null;
  let syncMatchPath = () => {};
  let matchCenterFixture = null;
  let matchCenterTab = 'details';
  let matchCenterOrigin = null;
  let matchCenterDetailArgs = null;

  function isMatchCenterPath(path) {
    return /^(?:match\/|cup\/[^/]+\/match\/|friendly\/match\/)/.test(path || '');
  }
  function cupMatchCenterPath(cup, round, match) {
    const index = cup.rounds.indexOf(round);
    const slug = value => String(value ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    const key = typeof match.id === 'string' && /^[a-zA-Z0-9._-]{1,128}$/.test(match.id)
      ? match.id : 'r' + index + '-' + slug(match.home) + '-' + slug(match.away);
    return 'cup/' + encodeURIComponent(cup.id) + '/match/' + encodeURIComponent(key);
  }
  function matchCenterRoute() {
    return activeMatchPath ? activeMatchPath + (matchCenterTab === 'details' ? '' : '?tab=' + matchCenterTab) : '';
  }
  function shareOpenFixture() {
    if (!activeMatchPath) return;
    const m = matchCenterFixture;
    const title = m ? (isKorean ? m.homeKo : m.homeEn) + ' vs ' + (isKorean ? m.awayKo : m.awayEn) : document.getElementById('matchDetailTitle').textContent;
    shareContent(title, title, fixtureUrl(matchCenterRoute()));
  }
  function setActiveMatchPath(match, competitionPath) {
    const path = competitionPath ?? (match ? leagueFixturePath(match.homeEn, match.awayEn, match.fixtureId) : '');
    if (currentView !== 'match') {
      const hash = location.hash.replace(/^#\/?/, '');
      matchCenterOrigin = isMatchCenterPath(hash) ? history.state?.matchOrigin || null : {hash, top:window.scrollY};
    }
    if (currentView !== 'match' || path !== activeMatchPath || !path) {
      closeMatchCompareModal(false);
      document.getElementById('matchDetailBody').replaceChildren();
      matchCenterTab = 'details';
      matchCenterDetailArgs = null;
    }
    matchCenterFixture = match;
    activeMatchPath = path;
    document.getElementById('matchDetailShareBtn').style.display = activeMatchPath ? '' : 'none';
  }
  function matchCenterScoreState(match) {
    const cup = match.comp === 'cup', friendly = match.comp === 'friendly';
    const played = Number.isInteger(match.homeScore) && Number.isInteger(match.awayScore);
    const winner = cup ? cupWinnerSide({...match, home: match.homeEn, away: match.awayEn}) : '';
    const pending = cup || friendly || played ? null : pendingLeagueResultForFixture(match);
    const kickoffAt = kickoffUTCMillis(match.kickoffDate, match.kickoffTime);
    const inLiveWindow = !cup && !friendly && kickoffAt && Date.now() >= kickoffAt && Date.now() < kickoffAt + LEAGUE_LIVE_WINDOW_AFTER_MS;
    const live = cup ? (!played&&!winner&&!match.postponed&&!match.forfeit&&(match.cupId==='mmbelwaCup'||liveEngine2Enabled()&&match.cupId==='faCup2627') ?
      cupLiveForFixture(match.cupId,match.homeEn,match.awayEn,kickoffAt):null) : played || pending || !inLiveWindow ? null : leagueLiveRenderedCache.find(item =>
      resolveLeagueTeamNameEn(item.homeTeam) === match.homeEn &&
      resolveLeagueTeamNameEn(item.awayTeam) === match.awayEn && isLeagueMatchInLiveWindow(item));
    const score = played ? { home: match.homeScore, away: match.awayScore } : pending || live?.score;
    let status;
    if (match.forfeit) {
      status = `<span class="match-center-forfeit" data-match-status="forfeit">${isKorean ? '몰수 경기' : 'Forfeit'}</span>`;
    } else if (played || winner || pending) {
      status = matchStatusBadge('finished', '');
    } else if (live) {
      const stale = (leagueLiveRefreshFailed || live.stale) && !live.ended;
      status = `<span data-match-status="${live.ended?'finished':stale?'last-known':'live'}">${escapeHtml(stale ? (isKorean ? '마지막 확인' : 'Last known') : formatLeagueLiveMinute(live))}</span>`;
    } else {
      status = matchStatusBadge(matchCompareStatus(match,cup), '');
    }
    const scoreText = score ? `${score.home ?? '–'} : ${score.away ?? '–'}` : winner ? (isKorean ? (winner === 'home' ? '승 : 패' : '패 : 승') : (winner === 'home' ? 'W : L' : 'L : W')) : '';
    const note = friendly ? '' : cup ? (!played && winner ? (isKorean ? '스코어 미확인' : 'Score unknown') : '') : played ? recordedLeagueResultText() : pending ? pendingLeagueResultText() : live ? leagueLiveRefreshText() : '';
    return {played,winner,pending,inLiveWindow,live,scoreText,status,note};
  }

  function renderMatchCenterIdentity() {
    const match = matchCenterFixture;
    const el = document.getElementById('matchCenterIdentity');
    if (!el) return;
    if (!match) { el.replaceChildren(); return; }
    const cup = match.comp === 'cup', friendly = match.comp === 'friendly';
    const {scoreText,status,note} = matchCenterScoreState(match);
    const home = isKorean ? match.homeKo || match.homeEn : match.homeEn;
    const away = isKorean ? match.awayKo || match.awayEn : match.awayEn;
    const teams = [[match.homeEn, home], [match.awayEn, away]];
    const venue = cup ? (matchCompareVenue(match.cupFixture || match,match.roundKey) || matchCompareVenue(match,match.roundKey)) : friendly ? {nameKo:match.venueKo || match.venueEn,nameEn:match.venueEn || match.venueKo} : getTeamVenue(match.homeEn, roundKeyPos(match.roundKey));
    const venueName = venue?.[isKorean ? 'nameKo' : 'nameEn'] || (isKorean ? '구장 미정' : 'Venue TBD');
    const venueType = cup ? match.cupVenue : friendly ? match.venueType : isMyTeamName(match.homeEn,match.homeKo) ? 'home' : isMyTeamName(match.awayEn,match.awayKo) ? 'away' : '';
    const venueLabel = {home:isKorean?'홈':'HOME',away:isKorean?'원정':'AWAY',neutral:isKorean?'중립':'NEUTRAL'}[venueType] || '';
    const kickoffTime = cup ? mmbelwaDisplayKickoff(match.cupId,{...match,date:match.kickoffDate,time:match.kickoffTime}) : match.kickoffTime;
    const kickoff = matchCompareDateHtml(match.postponed || match.movedToWeek ? '' : match.kickoffDate,kickoffTime);
    const crest = (nameEn, name) => {
      const logo = cup || friendly ? cupLogoSrc(nameEn) : getTeamLogo(nameEn);
      return logo ? `<img class="team-logo fixture-info-crest" src="${escapeHtml(logo)}" data-en-name="${escapeHtml(nameEn)}" alt="" decoding="async">`
        : blankCrestSlot(nameEn, 'fixture-info-crest fixture-info-crest-fallback') || `<span class="fixture-info-crest fixture-info-crest-fallback" aria-hidden="true">${escapeHtml(String(name || '?').trim().charAt(0) || '?')}</span>`;
    };
    const teamPanel = ([nameEn, name], side) => `<div class="fixture-info-side fixture-info-${side}">
      ${crest(nameEn, name)}<span class="fixture-info-side-name">${escapeHtml(name)}</span>
    </div>`;
    const competition = linkedFixtureHeading(match).replace(/^리그(?= ·|$)/,'NRFA 리그 원').replace(/^League(?= ·|$)/,'NRFA League One');
    el.innerHTML = `<div class="match-center-competition">${escapeHtml(competition)}</div>
      <div class="linked-fixture-info match-center-common">
        <div class="fixture-info-hero${match.forfeit ? ' is-forfeit' : ''}">
          ${teamPanel(teams[0],'home')}
          <div class="fixture-info-score"><strong>${escapeHtml(scoreText || 'VS')}</strong><div class="fixture-info-status">${status}</div>
          ${note ? `<p class="fixture-info-note">${escapeHtml(note)}</p>` : ''}
          ${cup ? cupPenaltyScoreHtml(match,isKorean,false) : ''}</div>
          ${teamPanel(teams[1],'away')}
        </div>
        <dl class="match-center-meta"><div><dt class="lbl" data-ko="경기일시" data-en="Kickoff">${isKorean?'경기일시':'Kickoff'}</dt>${kickoff}</div><div><dt class="lbl" data-ko="경기장" data-en="Venue">${isKorean?'경기장':'Venue'}</dt><dd><span class="mc-info-value">${escapeHtml(venueName)}</span>${venueLabel ? `<span class="mc-info-sub match-center-venue-type">${venueLabel}</span>` : ''}</dd></div></dl>
      </div>`;
    // A live result can arrive while the comparison panel is already open.
    if (matchCompareWeatherHidden(el.querySelector('[data-match-status]')?.dataset.matchStatus)) {
      document.querySelector('#matchCompareBody .match-center-weather')?.remove();
    }
  }
  // Round-based highlight links belong to Chizumulu's actual completed
  // fixture, not every match in the same round or a rescheduled placeholder.
  function matchCenterHighlightLink(match) {
    const own = m => isMyTeamName(m.homeEn,m.homeKo) || isMyTeamName(m.awayEn,m.awayKo);
    if (!match || !own(match) || match.forfeit || match.postponed || match.movedToWeek) return '';
    const completed = validLeagueResultScore(match.homeScore,match.awayScore);
    if (!completed && !(match.comp === 'cup' && cupWinnerSide(match.cupFixture || match))) return '';
    if (match.comp === 'cup' || match.comp === 'friendly') return match.highlight || match.cupFixture?.highlight || '';
    if (!match.roundKey || !matchHighlights[match.roundKey]) return '';
    const candidates = buildRoundMatches(match.roundKey).filter(m => !m.isBye && own(m) &&
      !m.postponed && !m.movedToWeek && !m.forfeit && validLeagueResultScore(m.homeScore,m.awayScore));
    const same = m => m && m.homeEn === match.homeEn && m.awayEn === match.awayEn &&
      (!m.fixtureId || !match.fixtureId || m.fixtureId === match.fixtureId) &&
      (!m.kickoffDate || !match.kickoffDate || m.kickoffDate === match.kickoffDate);
    if(candidates.length === 1 && same(candidates[0])) return matchHighlights[match.roundKey];
    const lineup = matchLineups[match.roundKey];
    if (!lineup?.opponentKo) return '';
    const associated = candidates.filter(m => (isMyTeamName(m.homeEn,m.homeKo) ? m.awayKo : m.homeKo) === lineup.opponentKo);
    return associated.length === 1 && same(associated[0]) ? matchHighlights[match.roundKey] : '';
  }

  // Only known YouTube hosts and exact video IDs become player URLs.
  // Other valid web links retain a large external-link fallback.
  function matchCenterHighlightSource(value) {
    let url;
    try { url = new URL(value); } catch (_) { return null; }
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) return null;
    const host = url.hostname.toLowerCase();
    const youtube = ['youtube.com','www.youtube.com','m.youtube.com','youtube-nocookie.com','www.youtube-nocookie.com','youtu.be'].includes(host);
    let id = youtube ? (host === 'youtu.be' ? url.pathname.split('/')[1] :
      url.pathname === '/watch' ? url.searchParams.get('v') : /^\/(?:embed|shorts|live)\/([A-Za-z0-9_-]{11})\/?$/.exec(url.pathname)?.[1]) : null;
    if (!/^[A-Za-z0-9_-]{11}$/.test(id || '')) id = null;
    const time = url.searchParams.get('start') || url.searchParams.get('t') || '';
    const hms = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/.exec(time);
    const seconds = /^\d+$/.test(time) ? Number(time) : hms && time ? Number(hms[1] || 0)*3600 + Number(hms[2] || 0)*60 + Number(hms[3] || 0) : 0;
    const start = Number.isSafeInteger(seconds) && seconds > 0 ? seconds : 0;
    return {url:url.href, id, start};
  }

  function clearMatchCenterHighlight() {
    const section = document.getElementById('matchCenterHighlight');
    if (!section) return;
    section.hidden = true;
    section.replaceChildren();
    delete section.dataset.fixtureVideo;
  }

  function renderMatchCenterHighlight() {
    const section = document.getElementById('matchCenterHighlight');
    if (!section) return;
    const source = currentView === 'match' && matchCenterTab === 'details'
      ? matchCenterHighlightSource(matchCenterHighlightLink(matchCenterFixture)) : null;
    if (!source) { clearMatchCenterHighlight(); return; }
    const key = activeMatchPath + '|' + source.url;
    if (section.dataset.fixtureVideo === key) {
      section.hidden = false;
      for (const el of section.querySelectorAll('.lbl[data-ko][data-en]')) el.textContent = isKorean ? el.dataset.ko : el.dataset.en;
      const iframe = section.querySelector('iframe');
      if(iframe) iframe.title = isKorean ? '경기 하이라이트' : 'Match highlights';
      return;
    }
    clearMatchCenterHighlight();
    section.dataset.fixtureVideo = key;
    section.hidden = false;
    const heading = isKorean ? '경기 하이라이트' : 'Match highlights';
    const externalKo = source.id ? 'YouTube에서 보기' : '외부 영상 열기';
    const externalEn = source.id ? 'Watch on YouTube' : 'Open external video';
    section.innerHTML = `
      <h3 id="matchCenterHighlightTitle" class="match-highlight-title">
        <button type="button" class="match-highlight-toggle" aria-expanded="false" aria-controls="matchCenterHighlightContent">
          <span class="match-highlight-toggle-icon" aria-hidden="true">▶</span>
          <span class="lbl" data-ko="경기 하이라이트" data-en="Match highlights">${heading}</span>
          <span class="match-highlight-toggle-action lbl" data-ko="영상 보기" data-en="Show video">${isKorean ? '영상 보기' : 'Show video'}</span>
          <span class="match-highlight-chevron" aria-hidden="true"></span>
        </button>
      </h3>
      <div id="matchCenterHighlightContent" class="match-highlight-content" hidden></div>`;
    const toggle = section.querySelector('.match-highlight-toggle');
    const content = section.querySelector('.match-highlight-content');
    const action = toggle.querySelector('.match-highlight-toggle-action');
    toggle.addEventListener('click', () => {
      const expanded = toggle.getAttribute('aria-expanded') !== 'true';
      toggle.setAttribute('aria-expanded', String(expanded));
      content.hidden = !expanded;
      action.dataset.ko = expanded ? '접기' : '영상 보기';
      action.dataset.en = expanded ? 'Collapse' : 'Show video';
      action.textContent = isKorean ? action.dataset.ko : action.dataset.en;
      // Removing the iframe stops playback and prevents background audio.
      if (!expanded) { content.replaceChildren(); return; }
      content.innerHTML = `
      <div class="match-highlight-head">
        <a class="rmd-act-btn rmd-act-hl match-highlight-external lbl" href="${escapeHtml(source.url)}" target="_blank" rel="noopener noreferrer" data-ko="${externalKo}" data-en="${externalEn}">${isKorean ? externalKo : externalEn}</a>
      </div>
      ${source.id ? `<div class="match-highlight-player">
        <button type="button" class="match-highlight-play">
          <img src="https://i.ytimg.com/vi/${source.id}/hqdefault.jpg" alt="" loading="lazy" referrerpolicy="no-referrer">
          <span class="match-highlight-play-icon" aria-hidden="true"><svg viewBox="0 0 24 24" width="30" height="30" fill="currentColor"><path d="M8 5v14l11-7z"/></svg></span>
          <span class="match-highlight-play-label lbl" data-ko="하이라이트 재생" data-en="Play highlights">${isKorean ? '하이라이트 재생' : 'Play highlights'}</span>
        </button>
      </div>` : `<a class="match-highlight-player match-highlight-link" href="${escapeHtml(source.url)}" target="_blank" rel="noopener noreferrer"><span class="match-highlight-play-icon" aria-hidden="true"><svg viewBox="0 0 24 24" width="30" height="30" fill="currentColor"><path d="M8 5v14l11-7z"/></svg></span><span class="lbl" data-ko="외부에서 하이라이트 보기" data-en="Watch highlights externally">${isKorean ? '외부에서 하이라이트 보기' : 'Watch highlights externally'}</span></a>`}`;
    const play = content.querySelector('.match-highlight-play');
    if (!play) return;
    play.querySelector('img')?.addEventListener('error',event=>{event.currentTarget.hidden=true;},{once:true});
    play.addEventListener('click',()=>{
      const player = document.createElement('iframe');
      player.title = isKorean ? '경기 하이라이트' : 'Match highlights';
      player.src = 'https://www.youtube-nocookie.com/embed/' + source.id + '?autoplay=1&rel=0' + (source.start ? '&start=' + source.start : '');
      player.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
      player.allowFullscreen = true;
      player.referrerPolicy = 'strict-origin-when-cross-origin';
      play.replaceWith(player);
      trackUtdAction('utd_highlight_click','youtube');
      player.focus();
    },{once:true});
    });
  }

  function matchCenterComparisonArgs() {
    const m = matchCenterFixture;
    if (!m || m.comp === 'friendly') return null;
    const played = Number.isInteger(m.homeScore) && Number.isInteger(m.awayScore) ? {homeScore:m.homeScore,awayScore:m.awayScore} : null;
    const pending = !m.comp || m.comp === 'league' ? pendingLeagueResultForFixture(m) : null;
    return [m.homeEn,m.homeKo,m.awayEn,m.awayKo,m.roundKey,played || (pending ? {homeScore:pending.home,awayScore:pending.away} : undefined),m.comp === 'cup' ? {cupVenue:m.cupVenue,cupFixture:m.cupFixture} : {}];
  }
  function renderMatchCenterLimitedComparison() {
    const m = matchCenterFixture;
    if (!m) return;
    const prior = getPastSeasonMeetingsForMatch(m.homeEn,m.homeKo,m.awayEn,m.awayKo,null,m.kickoffDate);
    document.getElementById('matchCompareBody').innerHTML = `<div class="mc-compare-meet">${priorMeetingsSectionHtml(prior,true) || `<p class="mc-h2h-note">${isKorean ? '확인된 맞대결 기록이 없습니다.' : 'No confirmed meetings available.'}</p>`}</div><div class="match-center-limited-compare"><p class="mc-played-note">${isKorean ? '비교 가능한 리그 통계가 부족합니다.' : 'Comparable league statistics are unavailable.'}</p></div>`;
  }
  function setMatchCenterTab(tab, focus = false, refresh = false) {
    if (currentView !== 'match') return;
    matchCenterTab = ['details','h2h','compare'].includes(tab) ? tab : 'details';
    const root = document.getElementById('matchCenterView');
    root.dataset.tab = matchCenterTab;
    for (const button of root.querySelectorAll('[data-match-center-tab]')) {
      const selected = button.dataset.matchCenterTab === matchCenterTab;
      button.setAttribute('aria-selected', String(selected));
      button.tabIndex = selected ? 0 : -1;
      if (selected && focus) button.focus({preventScroll:true});
    }
    document.getElementById('matchDetailModal').style.display = matchCenterTab === 'details' ? 'block' : 'none';
    const compare = document.getElementById('matchCompareModal');
    compare.style.display = matchCenterTab === 'details' ? 'none' : 'block';
    compare.setAttribute('aria-labelledby', matchCenterTab === 'h2h' ? 'matchCenterH2hTab' : 'matchCenterCompareTab');
    if (matchCenterTab !== 'details') {
      const body = document.getElementById('matchCompareBody');
      const args = matchCenterComparisonArgs();
      // A tab switch or background refresh must not abandon an in-flight
      // load or silently retry a failed optional asset. The retry control owns
      // that transition; opening a different fixture clears the old state.
      if (body.getAttribute('aria-busy') !== 'true' && body.dataset.matchCompareLoad !== 'error' &&
          (!body.hasChildNodes() || refresh)) {
        if (args && ((leagueData.some(t=>t.nameEn===args[0]) && leagueData.some(t=>t.nameEn===args[2])) || args[6].cupFixture)) renderMatchCenterCompare(...args);
        else renderMatchCenterLimitedComparison();
      }
    }
    renderMatchCenterHighlight();
    syncMatchPath();
  }
  function showMatchCenterDetail() {
    // A direct fixture-to-fixture navigation dismisses the previous match
    // without changing currentView. Reopen the hidden container in that case.
    if (currentView !== 'match' || document.getElementById('matchCenterView').style.display === 'none') {
      showView('match');
    }
    renderMatchCenterIdentity();
    setMatchCenterTab(matchCenterTab);
  }
  document.addEventListener('keydown', event => {
    const button = event.target.closest?.('[data-match-center-tab]');
    if (!button || !['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) return;
    const tabs = ['details','h2h','compare'];
    const i = tabs.indexOf(button.dataset.matchCenterTab);
    event.preventDefault();
    setMatchCenterTab(tabs[event.key === 'Home' ? 0 : event.key === 'End' ? 2 : (i + (event.key === 'ArrowRight' ? 1 : 2)) % 3],true);
  });

  function shareNextMatch() {
    const info = getMyRankedTeam();
    if (!info) return;
    const nm = pickNextMatchesForStrip(info.team).primary;
    if (!nm) return;
    const oppName = isKorean ? nm.oppKo : nm.oppEn;
    const haInfoT = upcomingHaInfo(nm, 'title');
    const haTxt = haInfoT ? haInfoT.label : (isKorean ? '홈/원정 미정' : 'Venue TBD');
    const kickoffTxt = formatKickoff(nm, true).replace(/<br>\s*/g, ' / ');
    const compTxt = nm.comp === 'cup' ? (isKorean ? `[${nm.compKo}${nm.roundLabelKo ? ' ' + nm.roundLabelKo : ''}] ` : `[${nm.compEn}${nm.roundLabelEn ? ' ' + nm.roundLabelEn : ''}] `) : '';
    const text = isKorean
      ? `⚽ 치주물루 유나이티드 FC 다음 경기\n${compTxt}${haTxt} vs ${oppName}\n${kickoffTxt}`
      : `⚽ Chizumulu United FC: Next Match\n${compTxt}${haTxt} vs ${oppName}\n${kickoffTxt}`;
    const us = info.team.nameEn;
    const path = nm.comp === 'cup' ? 'cup' : leagueFixturePath(
      nm.homeAway === 'H' ? us : nm.oppEn, nm.homeAway === 'H' ? nm.oppEn : us, nm.fixtureId);
    shareContent(isKorean ? '치주물루 다음 경기' : 'Chizumulu Next Match', text, fixtureUrl(path));
  }

  // ===== 다음 경기 캘린더 등록 (.ics 다운로드) =====
  // 브라우저 알림 대신, 어떤 캘린더 앱(구글/애플/아웃룩)에도 바로 등록 가능한 표준 .ics 파일을 생성합니다.
  function openLeagueCalendarSubscription() {
    const dialog = document.getElementById('calendarSubscriptionDialog');
    const input = document.getElementById('calendarSubscriptionUrl');
    const status = document.getElementById('calendarSubscriptionMessage');
    input.value = '';
    dialog.querySelector('details').open = !matchMedia('(max-width:880px)').matches;
    status.textContent = '';
    try {
      const url = new URL('/calendar/chizumulu.ics', window.UTD_PUSH_API_URL);
      if (url.protocol === 'https:') input.value = url.href;
    } catch (error) {
      console.warn('Calendar subscription URL is unavailable', error);
    }
    dialog.querySelectorAll('[onclick="openLeagueCalendarApp()"], [onclick="copyLeagueCalendarUrl()"]')
      .forEach(button => { button.disabled = !input.value; });
    if (!input.value) {
      status.textContent = isKorean ? '구독 주소를 사용할 수 없어요.' : 'The subscription URL is unavailable.';
    }
    if (!dialog.open) dialog.showModal();
  }

  function openLeagueCalendarApp() {
    const url = document.getElementById('calendarSubscriptionUrl').value;
    if (url.startsWith('https://')) location.href = url.replace(/^https:/, 'webcal:');
  }

  async function copyLeagueCalendarUrl() {
    const input = document.getElementById('calendarSubscriptionUrl');
    const status = document.getElementById('calendarSubscriptionMessage');
    try {
      await navigator.clipboard.writeText(input.value);
      status.textContent = isKorean ? '구독 주소를 복사했어요.' : 'Subscription URL copied.';
    } catch (error) {
      input.closest('details').open = true;
      input.focus();
      input.select();
      status.textContent = isKorean ? '선택한 주소를 직접 복사해 주세요.' : 'Copy the selected URL.';
    }
  }

  function toICSDate(ms) {
    return new Date(ms).toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
  }

  function icsEscape(str) {
    return String(str).replace(/\\/g, '\\\\').replace(/([,;])/g, '\\$1').replace(/\r?\n/g, '\\n');
  }

  // RFC 5545: 한 줄은 75옥텟을 넘기면 안 되므로, 넘으면 CRLF + 공백으로 접어줍니다(한글은 UTF-8 3바이트).
  function foldICSLine(line) {
    const enc = new TextEncoder();
    let out = '', cur = '', bytes = 0, limit = 75;
    for (const ch of line) {
      const b = enc.encode(ch).length;
      if (bytes + b > limit) { out += cur + '\r\n '; cur = ''; bytes = 1; limit = 75; }
      cur += ch; bytes += b;
    }
    return out + cur;
  }

  // 경기 한 건 → VEVENT 줄 배열. UID를 \"홈팀-vs-원정팀\"으로만 만들기 때문에
  // 킥오프 날짜/시간이 바뀐 뒤 같은 파일을 다시 가져오면 중복 생성 대신 기존 일정이 갱신됩니다.
  // m: { homeEn, homeKo, awayEn, awayKo, kickoffDate, kickoffTime }, roundPos: 구장 이력 판단용 라운드 순서(선택)
  function buildMatchVEvent(m, roundPos) {
    const startMs = kickoffUTCMillis(m.kickoffDate, m.kickoffTime);
    if (!startMs) return null;
    const endMs = startMs + 2 * 60 * 60 * 1000; // 경기 시간 2시간으로 가정
    const iAmHome = isMyTeamName(m.homeEn, m.homeKo);
    const oppName = iAmHome ? (isKorean ? m.awayKo : m.awayEn) : (isKorean ? m.homeKo : m.homeEn);
    const haTxt = iAmHome ? (isKorean ? '홈' : 'Home') : (isKorean ? '원정' : 'Away');
    const compTag = isKorean ? (m.compKo || 'NRFA') : (m.compEn || 'NRFA');
    const summary = isKorean
      ? `[${compTag}] 치주물루 유나이티드 FC vs ${oppName} (${haTxt})`
      : `[${compTag}] Chizumulu United FC vs ${oppName} (${haTxt})`;
    const description = isKorean
      ? '치주물루 유나이티드 FC 팬사이트에서 등록한 일정이에요.'
      : 'Added from the Chizumulu United FC fan site.';
    const uid = `chizumulu-${m.compEn ? 'cup-' : ''}${m.homeEn}-vs-${m.awayEn}`.replace(/\s+/g, '').toLowerCase();
    const venue = getTeamVenue(m.homeEn, roundPos);
    const lines = [
      'BEGIN:VEVENT',
      `UID:${uid}@chizumulu.github.io`,
      `DTSTAMP:${toICSDate(Date.now())}`,
      `SEQUENCE:${Math.floor(Date.now() / 1000)}`,
      `DTSTART:${toICSDate(startMs)}`,
      `DTEND:${toICSDate(endMs)}`,
      `SUMMARY:${icsEscape(summary)}`,
      `DESCRIPTION:${icsEscape(description)}`
    ];
    if (venue) lines.push(`LOCATION:${icsEscape(isKorean ? venue.nameKo : venue.nameEn)}`);
    const path = m.compEn ? 'cup' : leagueFixturePath(m.homeEn, m.awayEn, m.fixtureId);
    lines.push(`URL:${fixtureUrl(path)}`, 'END:VEVENT');
    return lines;
  }

  function saveICSFile(eventLines, filename, calName) {
    const head = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//Chizumulu United FC Fan Site//NRFA//KO',
      'CALSCALE:GREGORIAN'
    ];
    if (calName) head.push(`X-WR-CALNAME:${icsEscape(calName)}`);
    const ics = head.concat(eventLines, ['END:VCALENDAR']).map(foldICSLine).join('\r\n') + '\r\n';
    const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    // 사파리(특히 iOS)는 클릭 직후 바로 revoke하면 다운로드/캘린더 추가 창이 취소되는 경우가 있어
    // 잠깐 뒤에 해제합니다. (아래 PNG 저장 함수들과 같은 방식)
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  function downloadNextMatchICS() {
    const info = getMyRankedTeam();
    if (!info) return;
    const nm = pickNextMatchesForStrip(info.team).primary;
    if (!nm) return;
    const iAmHome = nm.homeAway === 'H';
    const ev = buildMatchVEvent({
      homeEn: iAmHome ? 'Chizumulu United FC' : nm.oppEn, homeKo: iAmHome ? '치주물루 유나이티드 FC' : nm.oppKo,
      awayEn: iAmHome ? nm.oppEn : 'Chizumulu United FC', awayKo: iAmHome ? nm.oppKo : '치주물루 유나이티드 FC',
      fixtureId: nm.fixtureId,
      kickoffDate: nm.kickoffDate, kickoffTime: nm.kickoffTime,
      compKo: nm.comp === 'cup' ? nm.compKo : undefined, compEn: nm.comp === 'cup' ? nm.compEn : undefined
    });
    if (!ev) {
      showShareToast(isKorean ? '경기 일정을 아직 알 수 없어요' : 'Kickoff time not confirmed yet');
      return;
    }
    saveICSFile(ev, 'chizumulu-next-match.ics');
    trackUtdAction('utd_calendar_download', 'next');
    showShareToast(isKorean ? '캘린더 파일을 내려받았어요' : 'Calendar file downloaded');
  }

  // 남은 경기 전체(.ics 한 파일). scheduledRounds에서 아직 스코어가 없고 연기되지 않은 우리 경기를
  // 킥오프 날짜·시간이 있는 것만 모읍니다. 일정이 바뀌면 이 버튼으로 다시 받아 가져오면 됩니다.
  function downloadRemainingFixturesICS() {
    const byRoundNum = (a, b) => parseInt(a.replace('round', ''), 10) - parseInt(b.replace('round', ''), 10);
    const keys = Object.keys(scheduledRounds || {}).filter(k => !roundsData[k]).sort(byRoundNum);
    const events = [];
    let undated = 0;
    keys.forEach(k => {
      const pos = parseInt(k.replace('round', ''), 10);
      (scheduledRounds[k] || []).forEach(m => {
        if (m.byeKo || m.byeEn || !m.homeEn || !m.awayEn) return;
        if (!isMyTeamName(m.homeEn, m.homeKo) && !isMyTeamName(m.awayEn, m.awayKo)) return;
        if (typeof m.homeScore === 'number' && typeof m.awayScore === 'number') return;
        if (m.postponed) return;
        const ev = buildMatchVEvent(m, pos);
        if (ev) events.push(ev); else undated++;
      });
    });
    // 컵대회(cupTournaments) 예정 경기도 함께 담습니다. 데이터가 없으면 아무것도 추가되지 않습니다.
    listMyCupFixtures().forEach(c => {
      const ev = buildMatchVEvent({
        homeEn: c.homeEn, homeKo: c.homeKo, awayEn: c.awayEn, awayKo: c.awayKo,
        kickoffDate: c.kickoffDate, kickoffTime: c.kickoffTime, compKo: c.compKo, compEn: c.compEn
      });
      if (ev) events.push(ev); else undated++;
    });
    if (!events.length) {
      showShareToast(isKorean ? '캘린더에 담을 확정 일정이 아직 없어요' : 'No confirmed upcoming fixtures yet');
      return;
    }
    saveICSFile([].concat.apply([], events), 'chizumulu-remaining-fixtures.ics',
      isKorean ? '치주물루 유나이티드 FC 남은 경기' : 'Chizumulu United FC Remaining Fixtures');
    trackUtdAction('utd_calendar_download', 'remaining');
    const tail = undated
      ? (isKorean ? ` (일정 미정 ${undated}경기 제외)` : ` (${undated} TBD excluded)`)
      : '';
    showShareToast((isKorean ? `남은 경기 ${events.length}건을 내려받았어요` : `Downloaded ${events.length} fixtures`) + tail);
  }


  function getMyRankedTeam() {
    const ranked = getRankedTeams('all');
    const idx = ranked.findIndex(t => isMyTeamName(t.nameEn, t.nameKo));
    if (idx === -1) return null;
    return { team: ranked[idx], rank: idx + 1, total: ranked.length };
  }

  function renderTeamInfoHeader() {
    const info = getMyRankedTeam();
    const wrap = document.getElementById('teamInfoQuickStats');
    if (!info || !wrap) return;
    const t = info.team;
    const hometownEl = document.getElementById('myTeamHometown');
    if (hometownEl && t.hometown) {
      hometownEl.dataset.ko = t.hometown.nameKo;
      hometownEl.dataset.en = t.hometown.nameEn;
      hometownEl.textContent = isKorean ? t.hometown.nameKo : t.hometown.nameEn;
    }
    const rb = rollBaseline(t, info.rank);
    const stats = [
      { ko: '순위', en: 'RANK', value: (rb ? rollSpan('team:rank:' + t.nameEn, rb.rank, info.rank) : info.rank) + (isKorean ? '위' : ''), highlight: true },
      { ko: '승점', en: 'PTS', value: rb ? rollSpan('team:pts:' + t.nameEn, rb.pts, t.pts) : t.pts },
      { ko: '경기', en: 'PLAYED', value: t.played },
      { ko: '승', en: 'W', value: t.won },
      { ko: '무', en: 'D', value: t.drawn },
      { ko: '패', en: 'L', value: t.lost }
    ];
    const rankLabel = isKorean ? info.total + '팀 중' : 'Rank / ' + info.total;
    wrap.innerHTML = stats.map(s => `
      <div class="ti-stat${s.highlight ? ' ti-stat-highlight' : ''}">
        <span class="ti-stat-value">${s.value}</span>
        <span class="ti-stat-label lbl" data-en="${s.en}" data-ko="${s.ko}">${isKorean ? s.ko : s.en}</span>
        ${s.highlight ? `<span class="cu-league-label ti-stat-label lbl" data-ko="${info.total}팀 중" data-en="Rank / ${info.total}">${rankLabel}</span>` : ''}
      </div>
    `).join('');
    animateStatValues(wrap);
    playNumberRolls(wrap);
  }

  // ===== 다음 경기 카운트다운 (말라위 표준시 CAT = UTC+2 고정, 서머타임 없음) =====
  function kickoffUTCMillis(kickoffDate, kickoffTime) {
    if (!kickoffDate || !kickoffTime) return null;
    const [y, mo, d] = kickoffDate.split('-').map(Number);
    const [hh, mm] = kickoffTime.split(':').map(Number);
    return Date.UTC(y, mo - 1, d, hh - 2, mm, 0);
  }

  // ===== KST(UTC+9) 기준 "자정" 시각(ms) 계산 =====
  // D-day 배지는 "몇 시간 남았는지"가 아니라 "KST 달력으로 며칠 남았는지"를 보여줘야
  // 하므로, 보는 사람의 브라우저 타임존과 무관하게 항상 한국 표준시 기준으로 날짜를
  // 계산합니다. utcMs를 KST로 shift한 뒤 그 날짜의 00:00(KST)에 해당하는 UTC ms를 구합니다.
  const KST_OFFSET_MS = 9 * 60 * 60 * 1000;
  function kstMidnightUTCMillis(utcMs) {
    const shifted = new Date(utcMs + KST_OFFSET_MS);
    return Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate()) - KST_OFFSET_MS;
  }

  // 리그 일정 카드용 "오늘" 배지. 메인 D-DAY와 같은 기준(KST 달력)으로, 킥오프가 오늘인 경기에만 붙습니다.
  // 날짜가 확정되지 않은 연기 경기는 kickoffDate가 없으므로 자동으로 제외됩니다.
  function todayBadgeHtml(m) {
    if (!m || !m.kickoffDate || !m.kickoffTime) return '';
    const ms = kickoffUTCMillis(m.kickoffDate, m.kickoffTime);
    if (!ms || kstMidnightUTCMillis(ms) !== kstMidnightUTCMillis(Date.now())) return '';
    return `<div class="rmc-today-badge lbl" data-en="TODAY" data-ko="오늘"><span class="rmc-today-dot" aria-hidden="true"></span>${isKorean ? '오늘' : 'TODAY'}</div>`;
  }

  // 메인 '다음경기' 카드의 D-DAY 아래 시계 텍스트 (경기 당일에만 표시됨). 킥오프 이후에는 "킥오프!"로 바뀝니다.
  function ddayClockText(kickoffMs) {
    const diffMs = kickoffMs - Date.now();
    if (diffMs <= 0) return isKorean ? '킥오프!' : 'KICK-OFF!';
    const totalSec = Math.floor(diffMs / 1000);
    const pad = (n) => String(n).padStart(2, '0');
    return `${pad(Math.floor(totalSec / 3600))}:${pad(Math.floor((totalSec % 3600) / 60))}:${pad(totalSec % 60)}`;
  }

  // Kickoff is a local display boundary, not proof that the match started.
  // Reuse the existing countdown tick; never request data from this path.
  let nmsKickoffBoundaryKey = '';
  function nmsKickoffPhase(ctx,now=Date.now()){
    if(!ctx||!Number.isFinite(ctx.kickoffMs))return 'none';
    return now<ctx.kickoffMs?'before':now<=ctx.kickoffMs+LEAGUE_LIVE_FORCE_CLOSE_MS?'waiting':'expired';
  }
  function nmsKickoffClockText(kickoffMs){
    const ctx=nmsStripLiveCtx;
    if(liveEngine2Enabled()&&ctx?.kickoffMs===kickoffMs&&nmsKickoffPhase(ctx)==='waiting'){
      return isKorean?'중계 연결 중':'Connecting to live coverage';
    }
    return ddayClockText(kickoffMs);
  }
  function reevaluateLiveKickoffBoundary(now=Date.now()){
    if(!liveEngine2Enabled()||document.hidden)return;
    const ctx=nmsStripLiveCtx,phase=nmsKickoffPhase(ctx,now);
    const key=ctx?[ctx.cupId||'league',ctx.homeEn,ctx.awayEn,ctx.kickoffMs,phase].join('|'):'none';
    const changed=key!==nmsKickoffBoundaryKey;
    nmsKickoffBoundaryKey=key;
    if((changed&&(phase==='waiting'||phase==='expired'))||now>=liveEngine2ProjectionAt){
      liveEngine2Redraw();
    }
  }

  // 화면에 떠 있는 모든 카운트다운 엘리먼트를 1초마다 갱신합니다.
  function updateAllNextMatchCountdowns() {
    reevaluateLiveKickoffBoundary();
    document.querySelectorAll('.nmh-dday-clock[data-kickoff-utc]').forEach(el => {
      const kickoffMs = Number(el.getAttribute('data-kickoff-utc'));
      if (!kickoffMs) return;
      const diffMs = kickoffMs - Date.now();
      el.textContent = nmsKickoffClockText(kickoffMs);
      el.classList.toggle('is-urgent', diffMs > 0 && diffMs <= 60 * 60 * 1000);
      el.classList.toggle('is-live', diffMs <= 0);
    });
    document.querySelectorAll('.ti-next-match-countdown[data-kickoff-utc]').forEach(el => {
      const kickoffMs = Number(el.getAttribute('data-kickoff-utc'));
      if (!kickoffMs) return;
      const diffMs = kickoffMs - Date.now();
      el.innerHTML = countdownScoreboardHtml(kickoffMs);
      el.classList.toggle('is-urgent', diffMs > 0 && diffMs <= 60 * 60 * 1000);
      el.classList.toggle('is-live', diffMs <= 0);
    });
    updateNextMatchLiveBar();
  }

  // '다음 경기' 카드의 카운트다운 스코어보드(D-N 칩 / HH:MM:SS 디지털 박스) 마크업을 만듭니다.
  // 킥오프 시각에 도달하면 숫자 대신 "⚽ 킥오프!" 배지로 전환됩니다.
  function countdownScoreboardHtml(kickoffMs) {
    if (!kickoffMs) return '';
    const diffMs = kickoffMs - Date.now();
    if (diffMs <= 0) {
      return `<span class="cd-live">${svgIcon('ball')} ${isKorean ? '킥오프!' : 'KICK-OFF!'}</span>`;
    }
    const totalSec = Math.floor(diffMs / 1000);
    const days = Math.floor(totalSec / 86400);
    const hours = Math.floor((totalSec % 86400) / 3600);
    const mins = Math.floor((totalSec % 3600) / 60);
    const secs = totalSec % 60;
    const pad = (n) => String(n).padStart(2, '0');
    const dayChip = days > 0
      ? `<span class="cd-daychip"><b>${days}</b><small>${isKorean ? '일 전' : 'D'}</small></span>`
      : '';
    return `${dayChip}<span class="cd-clock">
        <span class="cd-seg"><span class="cd-num">${pad(hours)}</span><small>${isKorean ? '시간' : 'H'}</small></span>
        <span class="cd-colon">:</span>
        <span class="cd-seg"><span class="cd-num">${pad(mins)}</span><small>${isKorean ? '분' : 'M'}</small></span>
        <span class="cd-colon">:</span>
        <span class="cd-seg"><span class="cd-num">${pad(secs)}</span><small>${isKorean ? '초' : 'S'}</small></span>
      </span>`;
  }

  // ===== 홈: 최근 5경기 / 예정 5경기 미니 카드 =====
  // 경기 상세보기(라인업)·하이라이트는 라운드 키(roundN) 하나에 하나씩만 저장돼 있습니다.
  // 한 라운드에 우리 경기가 둘 이상(예: 연기경기주차의 루비리전 + 비전 S전)이면 다른 경기를 눌러도
  // 같은 라인업이 열리므로, ① 몰수 경기는 열지 않고 ② 라인업의 상대팀과 이 경기의 상대팀이 같을 때만 엽니다.
  function isMatchDetailAvailable(roundKey, oppKo, forfeit) {
    if (forfeit) return false;
    if (typeof matchLineups === 'undefined' || !matchLineups[roundKey]) return false;
    const lu = matchLineups[roundKey];
    return !oppKo || !lu.opponentKo || lu.opponentKo === oppKo;
  }

  function getMyRecentMatches(n) {
    const out = [];
    for (const m of collectPlayedMatches()) {
      const home = isMyTeamName(m.homeEn, m.homeKo);
      if (!home && !isMyTeamName(m.awayEn, m.awayKo)) continue;
      const oppEn = home ? m.awayEn : m.homeEn;
      const oppKo = home ? m.awayKo : m.homeKo;
      const myGoals = home ? m.homeScore : m.awayScore;
      const oppGoals = home ? m.awayScore : m.homeScore;
      out.push({
        comp: 'league', oppEn, oppKo, oppLogo: getTeamLogo(oppEn),
        weekNum: roundKeyPos(m.roundKey), roundKey: m.roundKey,
        kickoffDate: m.kickoffDate, kickoffTime: m.kickoffTime,
        myGoals, oppGoals, result: myGoals > oppGoals ? 'W' : myGoals < oppGoals ? 'L' : 'D',
        forfeit: m.forfeit, leagueFixture: {...m}
      });
    }
    const seen = new Set();
    getDisplayCups().forEach(cup => (cup.rounds || []).forEach(round => (round.matches || []).forEach(m => {
      if (!m?.home || !m.away || m.postponed || m.cancelled || m.canceled) return;
      if (/\s\/\s/.test(m.home) || /\s\/\s/.test(m.away)) return;
      const home = isMyTeamName(m.home, m.homeKo);
      if (!home && !isMyTeamName(m.away, m.awayKo)) return;
      const scored = [m.homeScore, m.awayScore].every(v => Number.isSafeInteger(v) && v >= 0);
      const winner = cupWinnerSide(m);
      if (!scored && !winner) return;
      const key = cup.id + ':' + (m.id || JSON.stringify([round.labelEn, round.labelKo, m.home, m.away, m.date]));
      if (seen.has(key)) return;
      seen.add(key);
      const oppEn = home ? m.away : m.home;
      const oppKo = (home ? m.awayKo : m.homeKo) || leagueData.find(t => t.nameEn === oppEn)?.nameKo || oppEn;
      const myGoals = scored ? (home ? m.homeScore : m.awayScore) : null;
      const oppGoals = scored ? (home ? m.awayScore : m.homeScore) : null;
      const result = winner ? ((winner === 'home') === home ? 'W' : 'L') : 'D';
      const penalty = scored && cupPenaltyScoreHtml(m, isKorean) ? m.pso.split(':').map(Number) : null;
      out.push({
        comp: 'cup', oppEn, oppKo, oppLogo: cupLogoSrc(oppEn),
        kickoffDate: m.date, kickoffTime: m.time, myGoals, oppGoals, result,
        forfeit: m.forfeit, penalty: penalty ? (home ? penalty : penalty.slice().reverse()) : null,
        cupLabelKo: cup.id === 'mmbelwaCup' ? '음벨와컵' : (cup.notchNameKo || cup.chipKo || cup.nameKo || '컵'),
        cupLabelEn: cup.id === 'mmbelwaCup' ? "M'mbelwa Cup" : (cup.notchNameEn || cup.chipEn || cup.nameEn || 'Cup'),
        cupRoundKo: round.labelKo || round.labelEn || '', cupRoundEn: round.labelEn || round.labelKo || '',
        cupFixture: { cup, round, match: m }
      });
    })));
    if (typeof CLUB_FRIENDLIES !== 'undefined') for (const m of CLUB_FRIENDLIES) {
      if (!m?.home || !m.away || m.postponed || m.cancelled || m.canceled || ![m.homeScore,m.awayScore].every(v=>Number.isSafeInteger(v)&&v>=0)) continue;
      const home = isMyTeamName(m.home,m.homeKo);
      if (!home && !isMyTeamName(m.away,m.awayKo)) continue;
      const key = 'friendly:' + (m.id || JSON.stringify([m.home,m.away,m.date,m.time]));
      if (seen.has(key)) continue; seen.add(key);
      const oppEn = home ? m.away : m.home, oppKo = (home ? m.awayKo : m.homeKo) || oppEn;
      const myGoals = home ? m.homeScore : m.awayScore, oppGoals = home ? m.awayScore : m.homeScore;
      out.push({ comp:'friendly', oppEn, oppKo, oppLogo:cupLogoSrc(oppEn), kickoffDate:m.date, kickoffTime:m.time, myGoals, oppGoals, result:myGoals>oppGoals?'W':myGoals<oppGoals?'L':'D', friendlyFixture:m });
    }
    return out.sort(compareMatchKickoff).slice(-n);
  }

  function openUpcomingCupCenter(index) {
    const m = getMyUpcomingMatches(5)[index]?.cupFixture;
    if (!m) return;
    const cup = getDisplayCups().find(c => c.id === m.cupId);
    const round = cup?.rounds?.[m.cupRoundIndex];
    const match = round?.matches?.[m.cupMatchIndex];
    if (match?.home === m.homeEn && match?.away === m.awayEn) openCupLinkedFixture(cup,round,match);
  }
  function getMyUpcomingMatches(n) {
    const info = getMyRankedTeam();
    if (!info) return [];
    const t = info.team;
    if (typeof scheduledRounds === 'undefined') return [];
    const nameEn = t.nameEn, nameKo = t.nameKo;
    const keys = Object.keys(scheduledRounds).sort((a, b) => {
      return parseInt(a.replace('round', ''), 10) - parseInt(b.replace('round', ''), 10);
    });
    const out = [];
    keys.forEach(roundKey => {
      const matches = scheduledRounds[roundKey] || [];
      // 재편성(movedFromWeek)으로 한 라운드에 우리 경기가 둘 이상일 수 있으므로
      // 첫 번째 경기만 보지 않고 전부 모아서, 아직 안 치렀고 연기되지 않은 경기만
      // 킥오프 순으로 넣습니다. (연기된 경기는 새 날짜가 확정되기 전까지 제외)
      const mine = matches.filter(m => !(m.byeKo || m.byeEn) &&
        (m.homeEn === nameEn || m.homeKo === nameKo || m.awayEn === nameEn || m.awayKo === nameKo))
        .filter(m => !(typeof m.homeScore === 'number' && typeof m.awayScore === 'number') && !m.postponed)
        .sort((a, b) => ((a.kickoffDate || '9999') + ' ' + (a.kickoffTime || '')).localeCompare((b.kickoffDate || '9999') + ' ' + (b.kickoffTime || '')));
      mine.forEach(found => {
        if (out.length >= n) return;
        const isHome = found.homeEn === nameEn || found.homeKo === nameKo;
        const oppEn = isHome ? found.awayEn : found.homeEn;
        const oppKo = isHome ? found.awayKo : found.homeKo;
        out.push({
          comp: 'league',
          oppEn, oppKo,
          oppLogo: getTeamLogo(oppEn),
          homeAway: isHome ? 'H' : 'A',
          kickoffDate: found.kickoffDate,
          kickoffTime: found.kickoffTime,
          roundKey
        });
      });
    });
    // 컵대회(cupTournaments) 예정 경기를 합치고, 대회 구분 없이 킥오프 순으로 정렬합니다.
    // 컵 데이터가 없으면 위의 리그 목록을 그대로 돌려줍니다.
    const cups = listMyCupFixtures();
    if (!cups.length) return out;
    cups.forEach(c => out.push({
      comp: 'cup', oppEn: c.oppEn, oppKo: c.oppKo, oppLogo: c.oppLogo, homeAway: c.homeAway, venueType: c.venueType,
      kickoffDate: c.kickoffDate, kickoffTime: c.kickoffTime, roundKey: null,
      cupRoundKo: c.roundLabelKo, cupRoundEn: c.roundLabelEn, cupFixture: c
    }));
    return out.sort(compareUpcomingKickoff).slice(0, n);
  }

  // ===== 메인 순위표: 승격 레이스 =====
  // 새 계산 로직은 없습니다. 기존 getTeamMagicNumbers / runMonteCarloSimulation(Async) /
  // ensureTitleProbabilityHistory 결과를 이어 붙여서 보여줍니다.
  //  - 1위와의 승점 차, 남은 경기 : 즉시 계산(동기)
  //  - 우승 확률 + 지난주 대비 변화 : 몬테카를로 기본 결과 + 우승확률 추이(워커)
  //  - 다음 경기 승/무/패별 우승 확률 : '만약에 시뮬레이터'와 같은 overrides 방식으로 3번 더 시뮬레이션(워커)
  // 워커 계산은 비용이 있으므로 화면에 먼저 즉시 계산분만 그리고, 비동기 값이 도착하면 다시 그립니다.
  // 결과는 (승점·경기수·다음 경기·data 버전)이 같은 동안 localStorage에 캐시해서, 재방문 시 재계산하지 않습니다.
  const PRS_CACHE_KEY = 'prs-cache-v5'; // 승격 모형과 반복 횟수가 바뀌면 이전 계산을 재사용하지 않습니다.
  const prsState = { model: null, running: false, timer: null, failedSig: null };

  function prsSignature(ranked, fx) {
    const teams = ranked.map(t => [t.nameEn, t.pts, t.played, t.goalsFor || 0, t.goalsAgainst || 0].join(':')).join('|');
    return [ASSET_VERSIONS.data || '', fx ? fx.id : 'none', teams].join('#');
  }

  function prsNextLeagueFixture(myEn) {
    const nm = getMyUpcomingMatches(8).find(m => m.comp === 'league');
    if (!nm) return null;
    const homeEn = nm.homeAway === 'H' ? myEn : nm.oppEn;
    const awayEn = nm.homeAway === 'H' ? nm.oppEn : myEn;
    const id = whatIfFixtureId(homeEn, awayEn);
    // 남은 경기 목록에 없는 대진(재편성 중 등)은 결과 고정이 불가능하므로 제외
    if (!wiFixtures().some(f => f.id === id)) return null;
    return { id, homeEn, awayEn, oppEn: nm.oppEn, oppKo: nm.oppKo, homeAway: nm.homeAway };
  }

  function prsLoadCache(sig) {
    try {
      const raw = JSON.parse(localStorage.getItem(PRS_CACHE_KEY) || 'null');
      return raw && raw.sig === sig ? raw : null;
    } catch (e) { return null; }
  }
  function prsSaveCache(model) {
    try { localStorage.setItem(PRS_CACHE_KEY, JSON.stringify(model)); } catch (e) {}
  }

  let prsBasePromise = null;
  function prsEnsureBase() {
    if (predictionCache) return Promise.resolve(predictionCache);
    if (!prsBasePromise) {
      prsBasePromise = runMonteCarloSimulationAsync(LEAGUE_SIMULATION_ITERATIONS)
        .then(r => { if (!predictionCache) predictionCache = r; return predictionCache; })
        .catch(err => { console.warn('승격 레이스: 기본 시뮬레이션 실패', err); return null; })
        .then(r => { prsBasePromise = null; return r; });
    }
    return prsBasePromise;
  }

  function prsChampPct(data, teamEn) {
    const row = data && data.results ? data.results.find(r => r.nameEn === teamEn) : null;
    return row ? row.championPct : null;
  }

  function prsCompute(sig, myEn, fx) {
    if (prsState.running) return;
    prsState.running = true;
    (async function () {
      try {
        const base = await prsEnsureBase();
        const basePct = prsChampPct(base, myEn);
        if (basePct === null) { prsState.failedSig = sig; return; }

        // 최신 두 주차는 같은 반복 횟수로 계산하므로 차트의 직전 값과 직접 비교합니다.
        const hist = await ensureTitleProbabilityHistory();
        const prev = hist?.at(-2)?.championPct[myEn];
        const delta = Number.isFinite(prev) ? basePct - prev : null;

        // 다음 경기 승/무/패별 우승 확률 (내 팀 기준 W/D/L → 홈/원정 H/D/A로 변환)
        const scen = fx ? await wiLoadTitleScenarios(fx, wiTitleScenarioState(sig)) : null;
        prsState.model = { sig, base: basePct, delta, scen };
        prsSaveCache(prsState.model);
      } catch (err) {
        console.warn('승격 레이스 계산 실패', err);
        prsState.failedSig = sig;
      } finally {
        prsState.running = false;
        renderPromoRaceStrip();
      }
    })();
  }

  function prsDeltaHtml(d, unitSuffix) {
    if (d === null || d === undefined) return '';
    const unit = isKorean ? '%p' : 'pp';
    if (Math.abs(d) < 0.05) return `<em class="prs-delta flat">–${unitSuffix || ''}</em>`;
    const up = d > 0;
    return `<em class="prs-delta ${up ? 'up' : 'down'}">${up ? '▲' : '▼'}${Math.abs(d).toFixed(1)}${unit}</em>`;
  }

  // ===== 승격 레이스 뉴스 티커 =====
  // 한 줄 바 안에서 슬라이드가 하나씩 아래에서 올라왔다가 위로 사라집니다.
  //   우승 확률(+추이 미니 그래프) → 이 경기 결과별 우승 확률 → 순위 경쟁 → 상대 최근 → 오늘의 포인트
  // - 티커 DOM은 한 번만 만들고, 워커 계산이 끝나서 다시 그릴 때는 슬라이드 내용만 갈아끼웁니다(현재 슬라이드 유지).
  // - PC/모바일 모두 자동 순환하며, 키보드 포커스일 때만 일시정지합니다. 점/화살표로 직접 이동할 수 있습니다.
  // - 탭이 숨겨져 있으면 멈춥니다. 동작 줄이기는 이동/숫자 애니메이션만 끄고 정보 순환은 유지합니다.
  const PRS_DWELL_MS = 4000;       // 슬라이드 하나가 머무는 시간
  const PRS_DWELL_LONG_MS = 5500;  // 우승 확률 / 결과별 우승 확률은 읽을 숫자가 많아서 조금 더 오래
  const PRS_TICK_MS = 100;
  const PRS_EXTRA_MAX = 3;         // '해당될 때만 나오는' 슬라이드는 한 번에 최대 3개까지만
  const prsTicker = { idx: 0, key: null, elapsed: 0, paused: false, timer: null, slides: [], html: {}, dotsSig: '' };

  function prsReduceMotion() {
    try { return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) { return false; }
  }

  // 숫자 count-up (슬라이드가 나타날 때 0 → 값). data-count / data-dec / data-suf 를 가진 요소가 대상입니다.
  function prsCountUp(node) {
    if (!node || prsReduceMotion()) return;
    node.querySelectorAll('[data-count]').forEach(n => {
      const to = parseFloat(n.getAttribute('data-count'));
      if (!isFinite(to)) return;
      const dec = parseInt(n.getAttribute('data-dec') || '0', 10);
      const suf = n.getAttribute('data-suf') || '';
      if (n._prsRaf) cancelAnimationFrame(n._prsRaf);
      const t0 = performance.now(), dur = 650;
      const step = (now) => {
        const p = Math.min(1, (now - t0) / dur);
        const e = 1 - Math.pow(1 - p, 3);
        n.textContent = p === 1 && suf === '%' ? leagueProbabilityText(to, isKorean) : (to * e).toFixed(dec) + suf;
        if (p < 1) n._prsRaf = requestAnimationFrame(step); else n._prsRaf = null;
      };
      n._prsRaf = requestAnimationFrame(step);
    });
  }

  function prsGoTo(idx) {
    const el = document.getElementById('promoRaceStrip');
    const T = prsTicker;
    if (!el || !T.slides.length) return;
    idx = ((idx % T.slides.length) + T.slides.length) % T.slides.length;
    const vp = el.querySelector('.prs-viewport');
    if (!vp) return;
    const key = T.slides[idx].key;
    const target = vp.querySelector('.prs-slide[data-key="' + key + '"]');
    if (!target) return;
    const prev = vp.querySelector('.prs-slide.is-active');
    T.idx = idx; T.key = key; T.elapsed = 0;
    if (prev !== target) {
      if (prev) {
        prev.classList.remove('is-active');
        if (!prsReduceMotion()) {
          prev.classList.add('is-leaving');
          setTimeout(() => prev.classList.remove('is-leaving'), 420);
        } else prev.classList.remove('is-leaving');
      }
      target.classList.remove('is-leaving');
      target.classList.add('is-active');
      target.setAttribute('aria-hidden', 'false');
      if (prev) prev.setAttribute('aria-hidden', 'true');
      prsCountUp(target);
    }
    el.querySelectorAll('.prs-dot').forEach((d, i) => {
      const on = i === idx;
      d.classList.toggle('is-on', on);
      if (on) d.setAttribute('aria-current', 'true'); else d.removeAttribute('aria-current');
    });
    const bar = el.querySelector('.prs-progress i');
    if (bar) {
      bar.style.transition = 'none';
      bar.style.width = '0%';
    }
  }

  // dir: +1 다음, -1 이전. 계산 중(pending)인 슬라이드는 건너뜁니다.
  function prsStep(dir) {
    const T = prsTicker;
    const n = T.slides.length;
    if (n < 2) return;
    let i = T.idx;
    for (let k = 0; k < n; k++) {
      i = (i + dir + n) % n;
      if (!T.slides[i].pending) { prsGoTo(i); return; }
    }
  }

  function prsTick() {
    const el = document.getElementById('promoRaceStrip');
    const T = prsTicker;
    if (!el || el.hidden || document.hidden || T.slides.length < 2) return;
    // Re-evaluate real keyboard focus instead of keeping a stale pause latch.
    // Reduced motion affects animation only, never whether information advances.
    const active = document.activeElement;
    T.paused = !!(active && el.contains(active) && active.matches(':focus-visible'));
    el.classList.toggle('is-paused', T.paused);
    if (T.paused) return;
    T.elapsed += PRS_TICK_MS;
    const cur = T.slides[T.idx];
    const dwell = cur && cur.dwell ? cur.dwell : PRS_DWELL_MS;
    const bar = el.querySelector('.prs-progress i');
    if (bar) {
      bar.style.removeProperty('transition');
      bar.style.width = Math.min(100, (T.elapsed / dwell) * 100) + '%';
    }
    if (T.elapsed >= dwell) prsStep(1);
  }

  function prsBindTickerOnce(el) {
    if (el._prsBound) return;
    el._prsBound = true;
    const pause = () => { prsTicker.paused = true; el.classList.add('is-paused'); };
    const resume = () => { prsTicker.paused = false; el.classList.remove('is-paused'); };
    // Hover and pointer clicks must not stop desktop rotation. Keep keyboard accessibility.
    const syncFocus = () => {
      const active = document.activeElement;
      if (active && el.contains(active) && active.matches(':focus-visible')) pause();
      else resume();
    };
    el.addEventListener('pointerdown', resume);
    el.addEventListener('focusin', syncFocus);
    el.addEventListener('focusout', () => setTimeout(syncFocus, 0));
    el.addEventListener('keydown', () => { setTimeout(syncFocus, 0); });
    // 모바일: 티커를 좌우로 밀어서 이전/다음 정보로 넘깁니다.
    let sx = null, sy = null;
    el.addEventListener('touchstart', (ev) => { const t = ev.touches[0]; sx = t.clientX; sy = t.clientY; }, { passive: true });
    el.addEventListener('touchend', (ev) => {
      if (sx === null) return;
      const t = ev.changedTouches[0], dx = t.clientX - sx, dy = t.clientY - sy;
      sx = sy = null;
      if (Math.abs(dx) > 36 && Math.abs(dx) > Math.abs(dy) * 1.5) prsStep(dx < 0 ? 1 : -1);
    }, { passive: true });
    el.addEventListener('click', (ev) => {
      const btn = ev.target.closest('button');
      if (!btn || !el.contains(btn)) return;
      if (btn.classList.contains('prs-prev')) prsStep(-1);
      else if (btn.classList.contains('prs-next-btn')) prsStep(1);
      else if (btn.classList.contains('prs-dot')) prsGoTo(parseInt(btn.getAttribute('data-i'), 10));
      if (ev.detail > 0) resume();
      else syncFocus();
    });
    if (!prsTicker.timer) prsTicker.timer = setInterval(prsTick, PRS_TICK_MS);
  }

  // 슬라이드 목록을 DOM에 반영합니다(있는 슬라이드는 내용만 교체, 없어진 슬라이드는 제거).
  function prsApplySlides(el, slides) {
    const T = prsTicker;
    const vp = el.querySelector('.prs-viewport');
    const dotsEl = el.querySelector('.prs-dots');
    const keys = slides.map(s => s.key);
    // 사라진 슬라이드 제거
    Array.from(vp.children).forEach(n => { if (keys.indexOf(n.getAttribute('data-key')) < 0) { n.remove(); delete T.html[n.getAttribute('data-key')]; } });
    slides.forEach((s, i) => {
      let node = vp.querySelector('.prs-slide[data-key="' + s.key + '"]');
      let changed = false;
      if (!node) {
        node = document.createElement('div');
        node.className = 'prs-slide';
        node.setAttribute('data-key', s.key);
        node.setAttribute('aria-hidden', 'true');
        vp.appendChild(node);
        changed = true;
      }
      if (T.html[s.key] !== s.html) { node.innerHTML = s.html; T.html[s.key] = s.html; changed = true; }
      if (vp.children[i] !== node) vp.insertBefore(node, vp.children[i] || null);
      // 지금 보이는 슬라이드의 값이 계산 완료로 바뀌었으면 count-up을 다시 보여줍니다.
      if (changed && node.classList.contains('is-active')) prsCountUp(node);
    });
    T.slides = slides.map(s => ({ key: s.key, dwell: s.dwell, pending: s.pending }));
    const sig = slides.map(s => s.key + ':' + s.label).join('|');
    if (T.dotsSig !== sig) {
      T.dotsSig = sig;
      dotsEl.innerHTML = slides.map((s, i) => `<button type="button" class="prs-dot" data-i="${i}" aria-label="${wiEsc(s.label)}" title="${wiEsc(s.label)}"></button>`).join('');
    }
    // 현재 슬라이드 유지, 없으면(처음/사라짐) 계산이 끝난 첫 슬라이드부터
    let idx = T.key ? keys.indexOf(T.key) : -1;
    if (idx < 0) {
      idx = slides.findIndex(s => !s.pending);
      if (idx < 0) idx = 0;
      T.key = null;
    }
    const active = vp.querySelector('.prs-slide.is-active');
    if (!active || T.key === null) prsGoTo(idx);
    else { T.idx = idx; el.querySelectorAll('.prs-dot').forEach((d, i) => d.classList.toggle('is-on', i === idx)); }
    const multi = slides.length > 1;
    el.classList.toggle('is-single', !multi);
  }

  function renderPromoRaceStrip() {
    const el = document.getElementById('promoRaceStrip');
    if (!el) return;
    // 결과별 우승 확률은 이제 티커 안에 있으므로 다음경기 카드 하단 칸은 항상 비워 둡니다.
    const impactSlot = document.getElementById('nmsImpact');
    if (impactSlot) { impactSlot.innerHTML = ''; impactSlot.hidden = true; }
    const hide = () => { el.hidden = true; el.innerHTML = ''; prsTicker.html = {}; prsTicker.dotsSig = ''; prsTicker.key = null; prsTicker.slides = []; };
    try {
      const info = getMyRankedTeam();
      const ranked = getRankedTeams('all');
      const ctx = getMagicNumberContext(ranked);
      if (!info || !ctx || ranked.length < 2) { hide(); return; }
      const t = info.team;
      const mn = getTeamMagicNumbers(t, ranked, ctx);
      if (mn.remainingGames <= 0) { hide(); return; } // 시즌 종료 후에는 숨깁니다

      // --- 1) 즉시 계산: 1위와의 승점 차 / 남은 경기 ---
      const leader = ranked[0];
      let gapKey, gapVal, gapCls, gapTip;
      if (info.rank === 1) {
        const d = t.pts - ranked[1].pts;
        gapKey = isKorean ? '2위와 승점차' : 'Lead over 2nd';
        gapVal = String(d);
        gapCls = 'is-lead';
        gapTip = isKorean ? `2위 ${ranked[1].nameKo}와 ${d}점 차 선두` : `${d} pts clear of ${ranked[1].nameEn}`;
      } else {
        const d = leader.pts - t.pts;
        gapKey = isKorean ? '1위와 승점차' : 'Behind 1st';
        gapVal = String(d);
        gapCls = '';
        gapTip = isKorean ? `1위 ${leader.nameKo}와 ${d}점 차` : `${d} pts behind ${leader.nameEn}`;
      }
      const rankTxt = isKorean ? `${info.rank}위` : `${info.rank}${['th','st','nd','rd'][(info.rank % 100 > 10 && info.rank % 100 < 14) ? 0 : Math.min(info.rank % 10, 4) % 4] || 'th'}`;

      // --- 2) 비동기 모델 (캐시 → 없으면 워커 계산 예약) ---
      const fx = prsNextLeagueFixture(t.nameEn);
      const sig = prsSignature(ranked, fx);
      let model = (prsState.model && prsState.model.sig === sig) ? prsState.model : null;
      if (!model) {
        model = prsLoadCache(sig);
        if (model) prsState.model = model;
      }
      const alive = mn.title.status === 'alive';
      const needsModel = alive && !model;
      if (needsModel && !prsState.running && !prsState.timer && prsState.failedSig !== sig) {
        // 워커 생성을 시도만 해 둡니다. 실패해도 requestPredictWorker가 메인 스레드 계산으로 폴백하므로
        // getPredictWorker()의 반환값(null)으로 계산 예약 자체를 막지 않습니다.
        getPredictWorker();
        // 첫 화면 렌더/다른 카드 로딩과 겹치지 않도록 살짝 미뤄서 시작
        prsState.timer = setTimeout(() => { prsState.timer = null; prsCompute(sig, t.nameEn, fx); }, 700);
      }
      const pendingHtml = '<span class="prs-skel" aria-hidden="true"></span><span class="prs-sr">' + (isKorean ? '계산 중' : 'Calculating') + '</span>';
      // 같은 데이터로 계산이 실패했을 때만 '–'로 고정합니다(무한 재시도 방지).
      const noWorker = alive && needsModel && prsState.failedSig === sig;
      const waiting = needsModel && !noWorker; // 계산 결과를 기다리는 중

      const countB = (v, cls) => `<b class="prs-v prs-count ${cls || ''}" data-count="${v}" data-dec="1" data-suf="%">${leagueProbabilityText(v, isKorean)}</b>`;
      const slides = [];

      // --- 슬라이드 1) 우승 확률 + 지난주 대비 ---
      let probHtml;
      if (mn.title.status === 'clinched') {
        probHtml = `<b class="prs-v is-lead">${isKorean ? '우승 확정' : 'Clinched'}</b>`;
      } else if (mn.title.status === 'eliminated') {
        probHtml = `<b class="prs-v is-out">${isKorean ? '탈락' : 'Out'}</b>`;
      } else if (model) {
        probHtml = `${countB(model.base)}${prsDeltaHtml(model.delta)}`;
      } else {
        probHtml = noWorker ? '<b class="prs-v">–</b>' : pendingHtml;
      }
      const probTip = isKorean
        ? `몬테카를로 ${LEAGUE_SIMULATION_ITERATIONS.toLocaleString()}회 기준 1위(승격) 확률. 증감은 추이 차트의 직전 주차 대비 변화예요.`
        : `Chance of finishing 1st (promotion) from ${LEAGUE_SIMULATION_ITERATIONS.toLocaleString()} Monte Carlo runs. Change is measured against the previous week in the trend chart.`;
      slides.push({
        key: 'odds', dwell: PRS_DWELL_LONG_MS, pending: alive && waiting,
        label: isKorean ? '우승 확률' : 'Title odds',
        html: `<span class="prs-slide-in" title="${wiEsc(probTip)}"><span class="prs-k">${isKorean ? '우승 확률' : 'Title odds'}</span>${probHtml}</span>`
      });

      // --- 슬라이드 2) 다음 경기 승/무/패별 우승 확률 ---
      const heroPrimary = pickNextMatchesForStrip(t).primary;
      if (fx && alive) {
        const oppName = homeMatchTeamName(fx.oppEn, fx.oppKo);
        const labels = { W: isKorean ? '승' : 'W', D: isKorean ? '무' : 'D', L: isKorean ? '패' : 'L' };
        const chips = ['W', 'D', 'L'].map(k => {
          if (model && model.scen) {
            const p = model.scen[k];
            return `<span class="prs-sc is-${k}"><i>${labels[k]}</i>${countB(p)}${prsDeltaHtml(p - model.base)}</span>`;
          }
          return `<span class="prs-sc is-${k}"><i>${labels[k]}</i>${noWorker ? '<b>–</b>' : '<span class="prs-skel prs-skel-sm" aria-hidden="true"></span>'}</span>`;
        }).join('');
        const scTip = isKorean
          ? `다음 경기(vs ${oppName})를 이기거나 비기거나 졌을 때의 우승 확률과, 현재 확률 대비 변화예요.`
          : `Title chance if the next match (vs ${oppName}) is won, drawn or lost, and the change from the current chance.`;
        // 위 카드가 이 리그 경기를 보여주고 있으면 "이 경기", 컵 경기가 먼저면 상대 이름을 붙여서 구분합니다.
        const heroIsThis = !heroPrimary || heroPrimary.comp !== 'cup';
        const lbl = heroIsThis
          ? (isKorean ? '이 경기 결과에 따른 우승 확률' : 'Title odds by result')
          : (isKorean ? `다음 리그 경기(vs ${oppName}) 결과에 따른 우승 확률` : `Title odds by result · next league match vs ${oppName}`);
        slides.push({
          key: 'scen', dwell: PRS_DWELL_LONG_MS, pending: waiting || !(model && model.scen),
          label: isKorean ? '결과별 우승 확률' : 'Odds by result',
          html: `<span class="prs-slide-in" title="${wiEsc(scTip)}"><span class="prs-k prs-k-long">${lbl}</span><span class="prs-k prs-k-short">${isKorean ? '결과별' : 'By result'}</span><span class="prs-scs">${chips}</span></span>`
        });
      }

      // --- 슬라이드 3) 순위 경쟁: 승점차 · 남은 경기 · 매직넘버 ---
      let magicHtml = '';
      if (alive && mn.title.number > 0) {
        magicHtml = `<span class="prs-sep prs-opt" aria-hidden="true"></span><span class="prs-item-in prs-opt"><span class="prs-k">${isKorean ? '승격 확정까지' : 'To clinch'}</span><b class="prs-v">${isKorean ? mn.title.number + '점' : mn.title.number + ' pts'}</b></span>`;
      }
      slides.push({
        key: 'race', dwell: PRS_DWELL_MS, pending: false,
        label: isKorean ? '순위 경쟁' : 'The race',
        html: `<span class="prs-slide-in"><span class="prs-item-in" title="${wiEsc(gapTip)}"><span class="prs-k">${gapKey}</span><b class="prs-v ${gapCls}">${gapVal}</b></span><span class="prs-sep" aria-hidden="true"></span><span class="prs-item-in"><span class="prs-k">${isKorean ? '남은 경기' : 'Games left'}</span><b class="prs-v">${mn.remainingGames}</b></span>${magicHtml}</span>`
      });

      // --- 슬라이드 4) 상대 최근 5경기 ---
      try {
        const opp = heroPrimary && heroPrimary.oppEn ? heroPrimary : (fx ? { oppEn: fx.oppEn, oppKo: fx.oppKo } : null);
        const form = (opp && typeof computeFormGuide === 'function') ? computeFormGuide(opp.oppEn, opp.oppKo) : null;
        const rf = form && form.recentForm ? form.recentForm : [];
        if (rf.length) {
          const cnt = { W: 0, D: 0, L: 0 };
          rf.forEach(m => { if (cnt[m.result] !== undefined) cnt[m.result]++; });
          const dots = rf.map(m => {
            const lbl = m.result === 'W' ? (isKorean ? '승' : 'W') : (m.result === 'L' ? (isKorean ? '패' : 'L') : (isKorean ? '무' : 'D'));
            return `<i class="nmp-form-dot is-${m.result}">${lbl}</i>`;
          }).join('');
          const oppName = homeMatchTeamName(opp.oppEn, opp.oppKo);
          const recTxt = isKorean
            ? `${cnt.W}승 ${cnt.D}무 ${cnt.L}패`
            : `${cnt.W}W ${cnt.D}D ${cnt.L}L`;
          slides.push({
            key: 'form', dwell: PRS_DWELL_MS, pending: false,
            label: isKorean ? '상대 최근' : 'Opponent form',
            html: `<span class="prs-slide-in"><span class="prs-k">${isKorean ? '상대 최근' : 'Opp. form'}</span><b class="prs-opp">${wiEsc(oppName)}</b><span class="nmp-form prs-form">${dots}</span><span class="prs-sub prs-opt">${recTxt}</span></span>`
          });
        }
      } catch (e) { /* 상대 최근을 못 만들어도 나머지 슬라이드는 보여줍니다 */ }

      // --- 해당될 때만 나오는 슬라이드 풀 ---
      // 항상 나오는 슬라이드(우승 확률·결과별·순위 경쟁·상대 최근) 뒤에, 아래 후보 중 지금 의미 있는 것만
      // 우선순위대로 최대 PRS_EXTRA_MAX개만 돌립니다. (한 바퀴가 너무 길어지지 않게)
      //   우선순위: 오늘의 포인트 > 기록 한 줄 > 순위 변동 > 상대 전적 > 선두 동향
      const extraPool = {};
      const tName = (en, ko) => wiEsc(homeMatchTeamName(en, ko));

      // (a) 오늘의 포인트: 6점짜리 > 승리 시 우승 확률 배수 > 확정까지 최소 승수
      if (alive) {
        let note = '';
        const six = fx ? sixPointerInfo(t.nameEn, fx.oppEn) : null;
        if (six) {
          note = isKorean
            ? (six.zone === 'top' ? '다음 경기는 상위권 경쟁팀끼리의 6점짜리 승부예요' : '다음 경기는 강등권 경쟁팀끼리의 6점짜리 승부예요')
            : (six.zone === 'top' ? 'Next up: a 6-pointer in the top-3 race' : 'Next up: a 6-pointer in the relegation race');
        }
        if (!note && model && model.scen && model.base >= 0.5) {
          const ratio = model.scen.W / model.base;
          if (ratio >= 1.5) {
            const opponent = fx ? tName(fx.oppEn, fx.oppKo) : '';
            if (opponent) note = isKorean ? `${opponent}전에서 이기면 우승 확률 ${leagueProbabilityText(model.scen.W,true)}` : `League win vs ${opponent} · ${ratio.toFixed(1)}× title chance`;
          }
        }
        if (!note && typeof mn.title.wins === 'number' && mn.title.wins > 0) {
          note = isKorean ? `승격 확정까지 최소 ${mn.title.wins}승이 필요해요` : `${mn.title.wins} more win${mn.title.wins > 1 ? 's' : ''} needed to clinch promotion`;
        }
        if (note) {
          extraPool.note = {
            key: 'note', dwell: PRS_DWELL_MS, pending: false,
            label: isKorean ? '오늘의 포인트' : 'Key point',
            html: `<span class="prs-slide-in"><span class="prs-note-tag">${isKorean ? '포인트' : 'Note'}</span><span class="prs-note">${wiEsc(note)}</span></span>`
          };
        }
      }

      // (b) 기록 한 줄: 연승 / 무패 / 연패 (우리 팀 현재 흐름)
      try {
        const g = (typeof computeFormGuide === 'function') ? computeFormGuide(t.nameEn, t.nameKo) : null;
        if (g && g.sequence && g.sequence.length) {
          let lossRun = 0;
          for (let i = g.sequence.length - 1; i >= 0 && g.sequence[i].result === 'L'; i--) lossRun++;
          const ws = g.currentWinStreak, ub = g.currentUnbeatenStreak;
          let rec = '';
          if (ws >= 2) {
            const best = g.longestWinStreak && g.longestWinStreak.count === ws;
            rec = isKorean ? `${ws}연승 중이에요${best ? ', 시즌 최다 연승이에요' : ''}` : `${ws} straight wins${best ? ' · season best' : ''}`;
          } else if (ub >= 4) {
            rec = isKorean ? `${ub}경기 연속 무패 행진 중이에요` : `Unbeaten in ${ub} straight`;
          } else if (lossRun >= 2) {
            rec = isKorean ? `${lossRun}경기 연속 패배 중, 반등이 필요해요` : `${lossRun} straight defeats, time to bounce back`;
          }
          if (rec) {
            extraPool.record = {
              key: 'record', dwell: PRS_DWELL_MS, pending: false,
              label: isKorean ? '기록' : 'Record',
              html: `<span class="prs-slide-in"><span class="prs-note-tag">${isKorean ? '기록' : 'Record'}</span><span class="prs-note">${wiEsc(rec)}</span></span>`
            };
          }
        }
      } catch (e) { /* 기록을 못 만들어도 나머지는 보여줍니다 */ }

      // (c) 순위 변동: 직전 라운드 대비 내 순위 (순위표의 ▲▼ 와 같은 기준)
      try {
        const rc = (typeof getRankChangeDisplayData === 'function') ? getRankChangeDisplayData() : null;
        const prevRank = rc && rc.previousRanks ? rc.previousRanks[t.nameEn] : undefined;
        if (typeof prevRank === 'number' && prevRank !== info.rank) {
          const d = prevRank - info.rank;   // 양수 = 상승
          const up = d > 0;
          const delta = `<em class="prs-delta ${up ? 'up' : 'down'}">${up ? '▲' : '▼'}${Math.abs(d)}</em>`;
          extraPool.rank = {
            key: 'rank', dwell: PRS_DWELL_MS, pending: false,
            label: isKorean ? '순위 변동' : 'Rank change',
            html: `<span class="prs-slide-in prs-rankchg"><span class="prs-k">${isKorean ? '지난 라운드보다' : 'Since last round'}</span>${delta.replace('prs-delta', 'prs-delta prs-delta-lg')}<span class="prs-sub-strong">${isKorean ? `${prevRank}위 → ${info.rank}위` : `${prevRank} → ${info.rank}`}</span></span>`
          };
        }
      } catch (e) { /* 순위 변동을 못 만들어도 나머지는 보여줍니다 */ }

      // (d) 상대 전적: 다음 경기 상대와의 통산 전적
      try {
        const opp = heroPrimary && heroPrimary.oppEn ? heroPrimary : (fx ? { oppEn: fx.oppEn, oppKo: fx.oppKo } : null);
        const list = (opp && typeof computeH2HHistory === 'function') ? computeH2HHistory({ includeFriendlies: true }) : null;
        const rec = list ? list.find(r => r.nameEn === opp.oppEn || r.nameKo === opp.oppKo) : null;
        if (rec && rec.played > 0) {
          const gd = rec.goalsFor - rec.goalsAgainst;
          const gdTxt = gd > 0 ? '+' + gd : String(gd);
          const u = isKorean ? ['승', '무', '패'] : ['W', 'D', 'L'];
          extraPool.h2h = {
            key: 'h2h', dwell: PRS_DWELL_MS, pending: false,
            label: isKorean ? '상대 전적' : 'Head to head',
            html: `<span class="prs-slide-in"><span class="prs-k">${isKorean ? '상대 전적' : 'H2H'}</span><b class="prs-opp">${tName(opp.oppEn, opp.oppKo)}</b><span class="prs-wdl"><b class="w">${rec.won}${u[0]}</b><b class="d">${rec.drawn}${u[1]}</b><b class="l">${rec.lost}${u[2]}</b></span><span class="prs-sub prs-opt">${isKorean ? '득실 ' : 'GD '}${gdTxt}</span></span>`
          };
        }
      } catch (e) { /* 상대 전적을 못 만들어도 나머지는 보여줍니다 */ }

      // (e) 선두 동향: 선두(내가 1위면 2위 추격자)의 우승 확률 + 최근 폼
      try {
        const rival = info.rank === 1 ? ranked[1] : leader;
        const prow = predictionCache && predictionCache.results ? predictionCache.results.find(r => r.nameEn === rival.nameEn) : null;
        if (alive && rival && prow && typeof prow.championPct === 'number') {
          const rg = (typeof computeFormGuide === 'function') ? computeFormGuide(rival.nameEn, rival.nameKo) : null;
          const rf = rg && rg.recentForm ? rg.recentForm : [];
          const dots = rf.map(m => {
            const lbl = m.result === 'W' ? (isKorean ? '승' : 'W') : (m.result === 'L' ? (isKorean ? '패' : 'L') : (isKorean ? '무' : 'D'));
            return `<i class="nmp-form-dot is-${m.result}">${lbl}</i>`;
          }).join('');
          const role = info.rank === 1 ? (isKorean ? '추격 2위' : '2nd') : (isKorean ? '선두' : 'Leader');
          extraPool.leader = {
            key: 'leader', dwell: PRS_DWELL_MS, pending: false,
            label: isKorean ? (info.rank === 1 ? '추격팀 동향' : '선두 동향') : (info.rank === 1 ? 'Chaser' : 'Leader'),
            html: `<span class="prs-slide-in"><span class="prs-k">${role}</span><b class="prs-opp">${tName(rival.nameEn, rival.nameKo)}</b><span class="prs-k prs-opt">${isKorean ? '우승 확률' : 'Title odds'}</span><b class="prs-v">${leagueProbabilityText(prow.championPct, isKorean)}</b>${dots ? `<span class="nmp-form prs-form prs-opt">${dots}</span>` : ''}</span>`
          };
        }
      } catch (e) { /* 선두 동향을 못 만들어도 나머지는 보여줍니다 */ }

      // 우선순위대로 최대 PRS_EXTRA_MAX개 고르고, 화면에는 정해진 흐름 순서로 붙입니다.
      const PRS_EXTRA_PRIORITY = ['note', 'record', 'rank', 'h2h', 'leader'];
      const PRS_EXTRA_ORDER = ['rank', 'h2h', 'leader', 'record', 'note'];
      const picked = PRS_EXTRA_PRIORITY.filter(k => extraPool[k]).slice(0, PRS_EXTRA_MAX);
      PRS_EXTRA_ORDER.forEach(k => { if (picked.indexOf(k) >= 0) slides.push(extraPool[k]); });

      // --- 티커 뼈대(한 번만) + 슬라이드 반영 ---
      el.hidden = false;
      el.setAttribute('aria-live', 'off');   // 자동으로 바뀌는 내용을 스크린리더가 계속 읽지 않도록
      el.setAttribute('aria-busy', String(waiting));
      if (!el.querySelector('.prs-ticker')) {
        el.innerHTML = `
          <span class="prs-title">
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" aria-hidden="true"><path d="M5 21V4m0 0h12l-2.5 4L17 12H5" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>
            <span class="prs-title-txt"></span>
            <span class="prs-rank"></span>
          </span>
          <div class="prs-ticker" role="group" aria-roledescription="carousel"><div class="prs-viewport"></div></div>
          <div class="prs-ctrl">
            <button type="button" class="prs-arrow prs-prev"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" aria-hidden="true"><path d="M15 6l-6 6 6 6" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
            <span class="prs-dots"></span>
            <button type="button" class="prs-arrow prs-next-btn"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" aria-hidden="true"><path d="M9 6l6 6-6 6" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
          </div>
          <span class="prs-progress" aria-hidden="true"><i></i></span>`;
        prsTicker.html = {}; prsTicker.dotsSig = ''; prsTicker.key = null;
      }
      prsBindTickerOnce(el);
      el.setAttribute('aria-label', isKorean ? '승격 레이스' : 'Promotion race');
      el.querySelector('.prs-title-txt').textContent = isKorean ? '승격 레이스' : 'Promotion Race';
      el.querySelector('.prs-rank').textContent = rankTxt;
      el.querySelector('.prs-ticker').setAttribute('aria-label', isKorean ? '승격 레이스 정보 (자동으로 넘어가요)' : 'Promotion race info (rotates automatically)');
      el.querySelector('.prs-prev').setAttribute('aria-label', isKorean ? '이전 정보' : 'Previous');
      el.querySelector('.prs-next-btn').setAttribute('aria-label', isKorean ? '다음 정보' : 'Next');
      prsApplySlides(el, slides);
    } catch (e) {
      console.warn('renderPromoRaceStrip failed', e);
      hide();
    }
  }

  function shortDateLabel(dateStr) {
    if (!dateStr) return '';
    const parts = dateStr.split('-');
    if (parts.length !== 3) return dateStr;
    return `${parts[1]}.${parts[2]}`;
  }

  function homeMatchTeamName(en, ko) {
    const full = isKorean ? (ko || en) : (en || ko);
    // 다른 곳(순위표 축약 라벨 등)과 동일하게 팀명 첫 단어만 간략하게 사용
    return full ? full.split(' ')[0] : full;
  }

  // Keep unknown teams distinct from real crests and preserve the mobile placeholder.
  function homeCrestFallback(team) {
    const slot = blankCrestSlot(team, 'team-logo home-match-crest crest-fallback');
    if (!slot) return '';
    return '<span class="team-logo home-match-crest crest-fallback home-crest-empty" aria-hidden="true">' +
      '<svg viewBox="0 0 32 32" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2"><path d="M16 3L28 7V15Q28 24 16 29Q4 24 4 15V7Z"/><path d="M10 12h12m-12 5h12m-9 5h6"/></svg></span>';
  }

  // Below 721px the entire results/fixtures row is display:none. Let the visible
  // standings paint first. Flush on a width change before the row becomes visible.
  let initialHomeCards = true;
  let pendingHomeCards = null;
  function renderHomeMatchCards() {
    const narrow = window.matchMedia('(max-width: 720px)');
    if (initialHomeCards) {
      initialHomeCards = false;
      if (narrow.matches && !location.hash && narrow.addEventListener) {
        const flush = () => {
          narrow.removeEventListener('change', flush);
          if (pendingHomeCards !== flush) return;
          renderHomeMatchCards();
          attachImageFallback();
        };
        pendingHomeCards = flush;
        narrow.addEventListener('change', flush, { once: true });
        requestAnimationFrame(() => setTimeout(flush, 0));
        return;
      }
    }
    pendingHomeCards = null;
    const recentEl = document.getElementById('homeRecentStrip');
    const upcomingEl = document.getElementById('homeUpcomingStrip');
    if (!recentEl && !upcomingEl) return;

    if (recentEl) {
      const recent = getMyRecentMatches(5);
      recentEl.innerHTML = recent.map(m => {
        const resultClass = m.result === 'W' ? 'win' : (m.result === 'L' ? 'loss' : 'draw');
        const resultLabel = m.result === 'W' ? (isKorean ? '승' : 'W') : (m.result === 'L' ? (isKorean ? '패' : 'L') : (isKorean ? '무' : 'D'));
        const oppName = homeMatchTeamName(m.oppEn, m.oppKo);
        const isCup = m.comp === 'cup';
        const cupLabel = isKorean ? m.cupLabelKo : m.cupLabelEn;
        const cupRound = isKorean ? m.cupRoundKo : m.cupRoundEn;
        const shortRound = String(cupRound || '').replace(/(\d+)\s*라운드/g, '$1R').replace(/\bRound\s+(\d+)\b/gi, 'R$1');
        const weekTxt = m.comp === 'friendly' ? (isKorean ? '친선경기' : 'Friendly') : isCup ? [cupLabel, shortRound].filter(Boolean).join(' · ') : (isKorean ? wkKo(m.weekNum) : wkEn(m.weekNum, 'WK', ''));
        const scoreText = m.myGoals == null || m.oppGoals == null ? '–' : m.myGoals + '-' + m.oppGoals;
        const pkText = m.penalty ? 'PK ' + m.penalty.join('-') : '';
        // Any actual completed fixture has a result summary even when a lineup is not recorded.
        const canOpen = !!m.leagueFixture;
        const detailHint = isKorean ? '경기 상세보기' : 'Match details';
        const openAttrs = m.comp === 'friendly'
          ? ` is-clickable" role="button" tabindex="0" title="${detailHint}" aria-label="${escapeHtml(oppName + ' ' + scoreText + ' ' + detailHint)}" data-home-recent-friendly="${recent.indexOf(m)}`
          : isCup
          ? ` is-clickable" role="button" tabindex="0" title="${detailHint}" aria-label="${escapeHtml(oppName + ' ' + scoreText + ' ' + detailHint)}" data-home-recent-cup="${recent.indexOf(m)}`
          : canOpen
          ? ` is-clickable" role="button" tabindex="0" title="${detailHint}" aria-label="${escapeHtml(oppName + ' ' + scoreText + ' ' + detailHint)}" data-home-recent-league="${recent.indexOf(m)}`
          : '';
        return `
          <div class="home-match-item${openAttrs}">
            ${m.oppLogo ? `<img class="team-logo home-match-crest" src="${m.oppLogo}" alt="${escapeHtml(m.oppEn)}" title="${escapeHtml(oppName)}">` : homeCrestFallback(m.oppEn) || `<span class="team-logo home-match-crest crest-fallback" aria-hidden="true">${escapeHtml(String(oppName || '?').charAt(0))}</span>`}
            <span class="home-match-name" title="${escapeHtml(oppName)}">${escapeHtml(oppName)}</span>
            <span class="home-match-score">${scoreText}</span>
            <span class="home-match-result ${resultClass}">${resultLabel}</span>
            ${pkText ? `<span class="home-match-date">${pkText}</span>` : ''}
            <span class="home-match-date" title="${escapeHtml(weekTxt)}">${escapeHtml(weekTxt)}</span>
          </div>`;
      }).join('') || `<div class="home-match-empty lbl" data-en="No matches played yet. Results will show up here once games finish." data-ko="아직 치른 경기가 없어요. 경기가 끝나면 여기에 보여드릴게요.">${isKorean ? '아직 치른 경기가 없어요. 경기가 끝나면 여기에 보여드릴게요.' : 'No matches played yet. Results will show up here once games finish.'}</div>`;
      recentEl.querySelectorAll('[data-home-recent-league]').forEach(el => {
        const f = recent[Number(el.dataset.homeRecentLeague)]?.leagueFixture;
        if (!f) return;
        const open = () => openLinkedFixture(f);
        el.addEventListener('click',open);
        el.addEventListener('keydown',event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();open();}});
      });
      recentEl.querySelectorAll('[data-home-recent-cup]').forEach(el => {
        const f = recent[Number(el.dataset.homeRecentCup)]?.cupFixture;
        if (!f) return;
        const open = () => openCupLinkedFixture(f.cup, f.round, f.match);
        el.addEventListener('click', open);
        el.addEventListener('keydown', event => {
          if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); open(); }
        });
      });
      recentEl.querySelectorAll('[data-home-recent-friendly]').forEach(el => {
        const f = recent[Number(el.dataset.homeRecentFriendly)]?.friendlyFixture;
        if (!f) return;
        const open = () => openFriendlyLinkedFixture(f);
        el.addEventListener('click', open);
        el.addEventListener('keydown', event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); open(); } });
      });
      if (!narrow.matches) animateEntranceIn(recentEl, '.home-match-item');
    }

    if (upcomingEl) {
      const upcoming = getMyUpcomingMatches(5);
      const myInfo = getMyRankedTeam();
      const jsq = (v) => String(v || '').replace(/'/g, "\\'");
      upcomingEl.innerHTML = upcoming.map((m, index) => {
        const oppName = homeMatchTeamName(m.oppEn, m.oppKo);
        const haInfo = upcomingHaInfo(m, 'short');   // 중립이면 '중립', 홈/원정 미정이면 null(배지 없음)
        const haBadgeHtml = haInfo ? `<span class="home-match-ha ${haInfo.cls}">${haInfo.label}</span>` : '';
        const isCup = m.comp === 'cup';
        const weekNum = isCup ? NaN : parseInt(String(m.roundKey).replace('round', ''), 10);
        const weekTxt = isCup
          ? (isKorean ? (m.cupRoundKo || '') : (m.cupRoundEn || ''))
          : (isKorean ? `${wkKo(weekNum)}` : `${wkEn(weekNum, 'WK', '')}`);
        // 경기 성격 배지: 홈/원정 오른쪽에 리그/컵을 표시합니다.
        const compClass = isCup ? 'cup' : 'league';
        const compLabel = isCup ? (isKorean ? '컵' : 'Cup') : (isKorean ? '리그' : 'League');
        // 누르면 두 팀의 '전적 비교' 상세 창이 열립니다. (홈/원정 순서는 실제 경기 기준)
        // 컵 경기는 실제 컵 경기 정보를 공통 비교 창에 전달합니다.
        let openAttrs = '';
        if (isCup) {
          const call = 'openUpcomingCupCenter(' + index + ')';
          openAttrs = ` is-clickable" role="button" tabindex="0" onclick="${call}" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();${call};}`;
        } else if (myInfo) {
          const me = myInfo.team;
          const isH = m.homeAway === 'H';
          const hEn = isH ? me.nameEn : m.oppEn, hKo = isH ? me.nameKo : m.oppKo;
          const aEn = isH ? m.oppEn : me.nameEn, aKo = isH ? m.oppKo : me.nameKo;
          const call = `openLeagueMatchCenter('${jsq(hEn)}', '${jsq(aEn)}', '${jsq(m.roundKey)}')`;
          const hint = matchCenterEntryText('upcoming');
          openAttrs = ` is-clickable" role="button" tabindex="0" title="${hint}" aria-label="${oppName} ${hint}" onclick="${call}" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();${call};}`;
        }
        return `
          <div class="home-match-item${openAttrs}">
            ${m.oppLogo ? `<img class="team-logo home-match-crest" src="${m.oppLogo}" alt="${m.oppEn}" title="${oppName}">` : homeCrestFallback(m.oppEn) || `<span class="team-logo home-match-crest crest-fallback" title="${oppName}">${String(m.oppEn || '?').trim().charAt(0).toUpperCase()}</span>`}
            <span class="home-match-name" title="${oppName}">${oppName}</span>
            <span class="home-match-badges">${haBadgeHtml}<span class="home-match-comp ${compClass}">${compLabel}</span></span>
            <span class="home-match-date">${weekTxt}</span>
          </div>`;
      }).join('') || `<div class="home-match-empty lbl" data-en="Second-half league fixtures are not out yet. They will show up here once announced." data-ko="후반기 리그 일정이 아직 없어요. 발표되면 여기에 보여드릴게요.">${isKorean ? '후반기 리그 일정이 아직 없어요. 발표되면 여기에 보여드릴게요.' : 'Second-half league fixtures are not out yet. They will show up here once announced.'}</div>`;
      if (!narrow.matches) animateEntranceIn(upcomingEl, '.home-match-item');
    }
  }

  // ===== 메인: 다음 경기 미리보기 카드 =====
  // 예상 라인업(직전 경기 선발 기준) · 키 플레이어(우리 팀 + 상대 팀 주목할 선수) ·
  // 앞으로 5경기 체감 난이도(FDR) 막대를 한 카드로 묶어 메인 화면에 요약합니다.
  // 새로 입력할 데이터는 없고, matchLineups / squadPlayerStats / topScorersData /
  // computeKeyPlayerImpactCandidates() / computeFixtureDifficulty()에서 자동으로 계산됩니다.
  // 예상 라인업은 최근 선발 빈도 기준이며, 확인된 부상 선수는 후보에서 제외합니다. 징계 정보는 미반영입니다.
  function nmpFirstName(full) {
    return String(full || '').trim().split(/\s+/)[0];
  }

  function nmpLookupPlayer(st) {
    if (typeof st.statKey === 'string' && /^F\d+$/.test(st.statKey)) {
      const former = (typeof formerSquadData !== 'undefined' && Array.isArray(formerSquadData)) ? formerSquadData : [];
      return former.find(p => p.number === parseInt(st.statKey.slice(1), 10)) || null;
    }
    return squadData.find(p => p.number === st.number) || null;
  }

  // Use only identifiable, completed matches with a recorded full starting XI.
  function nmpLineupHistory(nm) {
    const rows = [];
    const played = m => m && !m.postponed && !m.forfeit && !m.cancelled && !m.canceled &&
      Number.isInteger(m.homeScore) && Number.isInteger(m.awayScore);
    const add = (id, date, lineup, labelKo, labelEn) => {
      if (!lineup || !Array.isArray(lineup.starters) || lineup.starters.length !== 11 ||
          new Set(lineup.starters.map(p => String(p.statKey || p.number))).size !== 11 ||
          !lineup.starters.every(p => Number.isInteger(p.number) && typeof p.pos === 'string') ||
          !/^\d{4}-\d{2}-\d{2}$/.test(date || '') ||
          (nm?.kickoffDate && date >= nm.kickoffDate) || rows.some(r => r.id === id)) return;
      rows.push({id,date,lineup,labelKo,labelEn});
    };
    for (const [key,lu] of Object.entries(typeof matchLineups === 'undefined' ? {} : matchLineups)) {
      const m = findOurLineupMatch(key,lu);
      if (!played(m)) continue;
      const week = parseInt(key.replace('round',''),10);
      add('league:'+key,m.kickoffDate,lu,wkKo(week),wkEn(week,'WK',' '));
    }
    const manual = collectCupAnalysisLineups(collectClubCupFixtures(),'Chizumulu United FC');
    getDisplayCups().forEach((cup,ci) => (cup.rounds || []).forEach((round,ri) =>
      (round.matches || []).forEach((m,mi) => {
        if (!played(m) || (!isMyTeamName(m.home,m.homeKo) && !isMyTeamName(m.away,m.awayKo))) return;
        const key = 'cup-'+ci+'-'+ri+'-'+mi;
        const lu = manual[key] || cupAnnouncedLineup(m,cup.id,true);
        add(cup.id+':'+(m.id || key),m.date,lu,
          [cup.chipKo || cup.nameKo,round.labelKo].filter(Boolean).join(' '),
          [cup.chipEn || cup.nameEn,round.labelEn].filter(Boolean).join(' '));
      })));
    return rows.sort((a,b)=>b.date.localeCompare(a.date)||a.id.localeCompare(b.id)).slice(0,5);
  }

  function nmpPredictLineup(history,squad) {
    const recent = history.slice(0,5);
    if (!recent.length) return null;
    const weights = [8,5,3,2,1];
    const formations = new Map();
    const validShape = lu => lu.formation && lu.starters.every(p=>PITCH_COORDS[p.pos]) &&
      new Set(lu.starters.map(p=>p.pos)).size===11;
    for (const [i,row] of recent.entries()) {
      const lu = row.lineup;
      if (validShape(lu)) formations.set(lu.formation,(formations.get(lu.formation)||0)+weights[i]+(i===0?5:0));
    }
    const active = new Map(squad.filter(p=>Number.isInteger(p.number) && !p.isInjured &&
      !['released','terminated','transferred','inactive'].includes(p.status)).map(p=>[p.number,p]));
    const eligible = p=>!/^F\d+$/.test(String(p.statKey||''))&&active.has(p.number);
    for (const [formation] of [...formations].sort((a,b)=>b[1]-a[1])) {
      const anchor = recent.find(row=>row.lineup.formation===formation&&validShape(row.lineup));
      const slots = anchor.lineup.starters.map(p=>p.pos);
      const candidates = new Map();
      for (const [i,row] of recent.entries()) for (const p of row.lineup.starters) {
        if (!eligible(p)) continue;
        const rec = candidates.get(p.number)||{player:active.get(p.number),scores:{},starts:0,minutes:0};
        rec.starts += weights[i];
        if (slots.includes(p.pos)) rec.scores[p.pos]=(rec.scores[p.pos]||0)+weights[i]*(row.lineup.formation===formation?2:1);
        // Missing substitution information is not proof of 90 minutes.
        const out = String(p.outMin??'').match(/^(\d{1,3})'?$/);
        if (out&&Number(out[1])<=120) rec.minutes+=weights[i]*Number(out[1])/120;
        candidates.set(p.number,rec);
      }
      // Maximum-weight assignment; never duplicate a player or invent a position.
      let states=new Map([[0,{score:0,players:[]}]]);
      for (const rec of candidates.values()) {
        const next=new Map(states);
        for (const [mask,state] of states) for (const [i,pos] of slots.entries()) {
          if ((mask&(1<<i))||!rec.scores[pos]) continue;
          const newMask=mask|(1<<i),score=state.score+rec.scores[pos]+rec.starts*.12+rec.minutes*.02;
          if (!next.has(newMask)||score>next.get(newMask).score)
            next.set(newMask,{score,players:[...state.players,{...rec.player,pos}]});
        }
        states=next;
      }
      const full=states.get((1<<slots.length)-1);
      if (!full) continue;
      const starters=slots.map(pos=>full.players.find(p=>p.pos===pos));
      return withResolvedStartingCaptain({formation,starters,anchor,fallback:false});
    }
    const fallback=recent.find(row=>row.lineup.starters.every(eligible));
    return fallback?{...fallback.lineup,anchor:fallback,fallback:true}:null;
  }

  function nmpOfficialLineup(nm) {
    if (nm?.comp === 'cup') {
      const cup=getDisplayCups().find(c=>c.id===nm.cupId);
      const fixture=cup?.rounds?.[nm.cupRoundIndex]?.matches?.[nm.cupMatchIndex];
      if (!fixture||fixture.date!==nm.kickoffDate||fixture.home!==nm.homeEn||fixture.away!==nm.awayEn) return null;
      return cupAnnouncedLineup(fixture,cup.id);
    }
    const roundKey = nm && nm.roundKey;
    const officialMap = (typeof upcomingMatchLineups !== 'undefined' && upcomingMatchLineups)
      ? upcomingMatchLineups : {};
    const announced = typeof announcedMatchLineups !== 'undefined'
      ? Object.values(announcedMatchLineups).find(a =>
          a.competition === 'league' &&
          a.round === roundKey &&
          a.date === nm?.kickoffDate &&
          (a.home === 'Chizumulu United FC'
            ? a.away === nm?.oppEn
            : a.home === nm?.oppEn)
        )
      : null;
    const officialCandidate = (roundKey ? officialMap[roundKey] : null) ||
      (announced ? {
        ...announced,
        opponentKo: nm.oppKo,
        opponentEn: nm.oppEn,
        updatedAt: announced.approvedAt?.slice(0, 10)
      } : null);
    const normalizeOpponent = value => String(value || '').toLowerCase().replace(/\bfc\b/g, '').replace(/[^a-z0-9가-힣]/g, '');
    const fixtureOpponent = normalizeOpponent((nm && (nm.oppKo || nm.oppEn)) || '');
    const officialOpponent = normalizeOpponent(officialCandidate && (officialCandidate.opponentKo || officialCandidate.opponentEn));
    // 실제 선발은 라운드 키와 상대팀이 모두 일치하고, 11명 전체가 들어온 경우에만 사용합니다.
    const official = officialCandidate && officialOpponent && fixtureOpponent === officialOpponent &&
      Array.isArray(officialCandidate.starters) && officialCandidate.starters.length === 11
      ? officialCandidate : null;

    return official;
  }

  function nmpLineupHtml(nm) {
    const official=nmpOfficialLineup(nm);
    const recent=official?[]:nmpLineupHistory(nm);
    const predicted=official?null:nmpPredictLineup(recent,squadData);
    const last=withResolvedStartingCaptain(official||predicted);
    if (!last) return '';
    const keyOf=s=>s.statKey||s.number;
    const positions = last.starters.map(s => s.pos);
    const canField = positions.every(p => PITCH_COORDS[p]) && new Set(positions).size === positions.length;

    const nameOf = (st, sq) => nmpFirstName(isKorean
      ? (st.nameKo || (sq && sq.nameKo))
      : ((sq && sq.nameEn) || st.nameEn || st.nameKo));
    const startsOf = st => recent.filter(row => row.lineup.starters.some(s => keyOf(s) === keyOf(st))).length;
    const showCnt = !official && recent.length >= 1;

    let body;
    if (canField) {
      body = `<div class="nmp-pitch">${last.starters.map(st => {
        const sq = nmpLookupPlayer(st);
        const [x, y] = PITCH_COORDS[st.pos];
        const cnt = showCnt ? `<span class="nmp-slot-cnt">${startsOf(st)}/${recent.length}</span>` : '';
        return `
          <button type="button" class="nmp-slot lineup-squad-link" data-player-number="${keyOf(st)}" style="left:${x}%;top:${y}%">
            <span class="nmp-slot-dot">${st.number != null ? st.number : ''}${st.captain ? '<i class="nmp-slot-cap">C</i>' : ''}</span>
            <span class="nmp-slot-name">${nameOf(st, sq)}</span>
            ${cnt}
          </button>`;
      }).join('')}</div>`;
    } else {
      body = `<div class="nmp-chips">${last.starters.map(st => {
        const sq = nmpLookupPlayer(st);
        return `<button type="button" class="nmp-chip lineup-squad-link" data-player-number="${keyOf(st)}">${st.pos} · ${nameOf(st, sq)}${st.captain ? ' <i class="nmp-slot-cap">C</i>' : ''}</button>`;
      }).join('')}</div>`;
    }

    const note = isKorean
      ? `선수 이름 아래 숫자는 최근 리그·컵 ${recent.length}경기에서 선발로 뛴 횟수예요. 부상이 확인된 선수는 제외했어요. 징계 여부는 반영하지 않았어요.`
      : `Based on ${recent.length} recorded league/cup XIs. Numbers show starts; confirmed injuries are included, suspensions are not.`;
    const updatedAt = official && (official.updatedAt || official.updatedAtLabel)
      ? String(official.updatedAtLabel || official.updatedAt)
      : '';
    const officialSub = official
      ? (updatedAt ? `${last.formation || ''} · ${updatedAt}` : (last.formation || (isKorean ? '공식 발표' : 'Official')))
      : `${last.formation || ''} · ${predicted.fallback ? (isKorean ? '직전 선발 명단 기준' : 'Last recorded XI') : (isKorean ? '최근 '+recent.length+'경기 기준' : 'Recent-match weighted XI')}`;
    return `
      <div class="nmp-sec${official ? ' is-official-lineup' : ''}">
        <div class="nmp-sec-title">
          <span>${isKorean ? (official ? '선발 라인업' : '예상 라인업') : (official ? 'Starting XI' : 'Predicted XI')}</span>
          ${official ? `<span class="nmp-lineup-updated-badge">${isKorean ? '업데이트' : 'Updated'}</span>` : ''}
          <span class="nmp-sec-sub">${officialSub}</span>
        </div>
        ${body}
        ${official ? announcedBenchHtml(official) : ''}
        <div class="nmp-note">${showCnt ? note + ' ' + (isKorean ? '마지막 경기 · ' : 'Latest basis: ') + escapeHtml((isKorean ? predicted.anchor.labelKo : predicted.anchor.labelEn) + ' · ' + predicted.anchor.date) : ''}</div>
      </div>`;
  }

  function nmpPlayerCardHtml(opts) {
    // opts: { attrs, photoSrc, name, tag, value, sub }
    const photo = opts.photoSrc
      ? `<img src="${opts.photoSrc}" alt="" onerror="this.remove()">`
      : '';
    return `
      <button type="button" class="nmp-kp ${opts.cls || ''}" ${opts.attrs}>
        <span class="nmp-kp-photo">${photo}</span>
        <span class="nmp-kp-info">
          <span class="nmp-kp-name">${opts.name}</span>
          <span class="nmp-kp-tag">${opts.tag}</span>
          ${opts.sub ? `<span class="nmp-kp-sub">${opts.sub}</span>` : ''}
        </span>
        <span class="nmp-kp-val">${opts.value}</span>
      </button>`;
  }

  function nmpKeyPlayersHtml(nm) {
    const pn = (p) => isKorean ? p.nameKo : (p.nameEn || p.nameKo);
    const rows = squadData.filter(p => p.number != null)
      .map(p => ({ p, s: squadPlayerStats[p.number] || {} }));
    const best = (field) => rows.filter(r => (r.s[field] || 0) > 0)
      .sort((x, y) => (y.s[field] - x.s[field]) || (x.p.number - y.p.number))[0];

    const mine = [];
    const g = best('goals');
    const as = best('assists');
    const both = g && as && g.p.number === as.p.number;
    const scoringTag = isKorean ? '리그 · 팀 득점 1위' : 'League · Top scorer';
    const assistsTag = isKorean ? '리그 · 팀 도움 1위' : 'League · Top assists';
    const goalText = g && g.s.goals + '<small>' + (isKorean ? '골' : ' G') + '</small>';
    const assistText = as && as.s.assists + '<small>' + (isKorean ? '도움' : ' A') + '</small>';
    if (both) mine.push(nmpPlayerCardHtml({
      cls: 'lineup-squad-link nmp-combined', attrs: 'data-player-number="' + g.p.number + '"', photoSrc: g.p.photoSrc,
      name: pn(g.p), tag: isKorean ? '리그 · 팀 득점·도움 1위' : 'League · Goals & assists leader',
      value: goalText + ' · ' + assistText
    }));
    const leaderClass = 'lineup-squad-link' + (both ? ' nmp-separate' : '');
    if (g) mine.push(nmpPlayerCardHtml({
      cls: leaderClass, attrs: 'data-player-number="' + g.p.number + '"', photoSrc: g.p.photoSrc,
      name: pn(g.p), tag: scoringTag, value: goalText
    }));
    if (as) mine.push(nmpPlayerCardHtml({
      cls: leaderClass, attrs: 'data-player-number="' + as.p.number + '"', photoSrc: as.p.photoSrc,
      name: pn(as.p), tag: assistsTag, value: assistText
    }));
    try {
      const imp = (typeof computeKeyPlayerImpactCandidates === 'function') ? computeKeyPlayerImpactCandidates()[0] : null;
      if (imp && imp.impactScore > 0) {
        const w = Number(imp.impact.with.ptsPerGame).toFixed(1);
        const wo = Number(imp.impact.without.ptsPerGame).toFixed(1);
        mine.push(nmpPlayerCardHtml({
          cls: 'lineup-squad-link', attrs: `data-player-number="${imp.number}"`, photoSrc: imp.photoSrc,
          name: isKorean ? imp.nameKo : (imp.nameEn || imp.nameKo),
          tag: isKorean ? '경기당 승점 차이' : 'Most impactful',
          sub: isKorean ? `선발 시 ${w}점 · 결장 시 ${wo}점` : `Starts ${w} · Absent ${wo} pts/gm`,
          value: `+${imp.impactScore.toFixed(1)}`
        }));
      }
    } catch (e) { /* 영향력 계산 실패 시 이 카드만 생략 */ }

    let oppHtml = '';
    if (nm && !nm.isBye) {
      const oppScorers = (typeof topScorersData !== 'undefined' ? topScorersData : [])
        .filter(p => p.teamEn === nm.oppEn)
        .slice().sort((x, y) => y.goals - x.goals).slice(0, 2);
      const cards = oppScorers.map(p => nmpPlayerCardHtml({
        cls: 'nmp-kp-opp player-name-link', attrs: `data-player-key="${p.key}"`, photoSrc: p.photoSrc,
        name: isKorean ? p.nameKo : p.nameEn, tag: isKorean ? '경계 대상' : 'Watch out',
        value: `${p.goals}<small>${isKorean ? '골' : ' G'}</small>`
      }));
      if (cards.length) oppHtml = `
        <div class="nmp-kp-group-title">${isKorean ? '상대 팀 주목할 선수' : 'Opponent to watch'}</div>
        <div class="nmp-kp-list">${cards.join('')}</div>`;
    }

    if (!mine.length && !oppHtml) return '';
    return `
      <div class="nmp-sec">
        <div class="nmp-sec-title"><span>${isKorean ? '키 플레이어' : 'Key Players'}</span></div>
        ${mine.length ? `<div class="nmp-kp-list">${mine.join('')}</div>` : ''}
        ${oppHtml}
      </div>`;
  }

  function nmpFdrHtml(t) {
    if (typeof computeFixtureDifficulty !== 'function') return '';
    const fx = computeFixtureDifficulty(t.nameEn, t.nameKo, 5);
    if (!fx.length) return '';
    const avg = fx.reduce((s, f) => s + f.score, 0) / fx.length;
    const avgLevel = Math.max(1, Math.min(5, Math.round(avg)));
    const avgTier = avgLevel <= 2 ? 'easy' : (avgLevel === 3 ? 'mid' : 'hard');

    const rowsHtml = fx.map((f, i) => {
      const wk = isKorean ? wkKo(f.week) : wkEn(f.week, 'WK', ' ');
      const name = nmpFirstName(isKorean ? f.oppKo : f.oppEn);
      const ha = f.isHome ? (isKorean ? '홈' : 'H') : (isKorean ? '원정' : 'A');
      return `
        <div class="nmp-fdr-row${i === 0 ? ' is-next' : ''}">
          <span class="nmp-fdr-wk">${wk}</span>
          <span class="nmp-fdr-opp">
            ${f.oppLogo ? `<img src="${f.oppLogo}" alt="">` : ''}
            <span class="nmp-fdr-opp-name">${name}</span>
            <span class="nmp-fdr-ha ${f.isHome ? 'home' : 'away'}">${ha}</span>
          </span>
          <span class="nmp-fdr-bar" title="${fdrTierLabel(f.tier)}"><i class="is-${f.tier}" style="width:${f.level * 20}%"></i></span>
          <b class="nmp-fdr-num is-${f.tier}">${f.level}</b>
        </div>`;
    }).join('');

    const summary = isKorean
      ? `앞으로 ${fx.length}경기 평균 ${avg.toFixed(1)} · ${fdrTierLabel(avgTier)}`
      : `Next ${fx.length}: avg ${avg.toFixed(1)} · ${fdrTierLabel(avgTier)}`;
    const note = isKorean
      ? '상대 순위와 최근 성적, 홈·원정을 반영했어요. 5에 가까울수록 어려워요. 평균은 반올림 전 점수로 계산해요.'
      : 'Perceived difficulty from opponent rank, form and venue (1 easy – 5 hard).';
    return `
      <div class="nmp-sec">
        <div class="nmp-sec-title">
          <span>${isKorean ? '남은 리그 일정' : 'Upcoming Difficulty'}</span>
          <span class="nmp-sec-sub nmp-fdr-avg is-${avgTier}">${summary}</span>
        </div>
        <div class="nmp-fdr">${rowsHtml}</div>
        <div class="nmp-note">${note}</div>
      </div>`;
  }

  // 접기/펼치기 상태: 기본은 접힘. 언어 전환 등으로 카드가 다시 그려져도, 새로고침해도 유지합니다.
  let nmpOpenState = null;
  function nmpIsOpen() {
    if (nmpOpenState === null) {
      try { nmpOpenState = localStorage.getItem('nmp-open') === '1'; } catch (e) { nmpOpenState = false; }
    }
    return nmpOpenState;
  }
  function nmpToggleText(open) {
    return open ? (isKorean ? '접기' : 'Hide') : (isKorean ? '자세히 보기' : 'Details');
  }
  // Keep the grid and accessible toggle mounted. A replacement preview gets
  // its own body, so an old fixture or language can never populate a new card.
  const pendingPreviewBodies = new WeakMap();
  const previewPhone = window.matchMedia('(max-width: 720px)');
  function populateMatchPreview(el) {
    const inner = el?.querySelector('.nmp-body-inner');
    if (!inner || !pendingPreviewBodies.has(inner)) return;
    inner.innerHTML = pendingPreviewBodies.get(inner);
    pendingPreviewBodies.delete(inner);
    attachImageFallback();
  }
  // Wider screens use the full preview for intrinsic column sizing.
  previewPhone.addEventListener?.('change', () => {
    if (!previewPhone.matches) populateMatchPreview(document.getElementById('nextMatchPreviewCard'));
  });
  function toggleNextMatchPreview() {
    const el = document.getElementById('nextMatchPreviewCard');
    if (!el) return;
    nmpOpenState = !nmpIsOpen();
    try { localStorage.setItem('nmp-open', nmpOpenState ? '1' : '0'); } catch (e) {}
    if (nmpOpenState) populateMatchPreview(el);
    el.classList.toggle('is-open', nmpOpenState);
    const tg = el.querySelector('.nmp-toggle');
    if (tg) tg.setAttribute('aria-expanded', String(nmpOpenState));
    const txt = el.querySelector('.nmp-toggle-txt');
    if (txt) txt.textContent = nmpToggleText(nmpOpenState);
  }
  document.addEventListener('click', function(event) {
    if (event.target.closest('#nextMatchPreviewCard .nmp-toggle')) toggleNextMatchPreview();
  });
  document.addEventListener('keydown', function(event) {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    const tg = event.target.closest && event.target.closest('#nextMatchPreviewCard .nmp-toggle');
    if (tg && event.target === tg) { event.preventDefault(); toggleNextMatchPreview(); }
  });

  // ===== 모바일(≤720px): "다음 경기 미리보기"를 위쪽 다음 경기 카드 안의 접이식 영역으로 합침 =====
  // 같은 경기 정보(상대·홈/원정·D-day)가 두 번 나오던 것을 없애기 위해, 모바일에서는
  // #nextMatchPreviewCard를 #nextMatchStrip 안쪽으로 옮기고(.nmp-merged), 데스크톱에서는 원래 자리로 되돌립니다.
  // 렌더 함수가 strip.innerHTML을 통째로 갈아엎기 때문에, 그 전에 카드를 밖으로 빼놓고 렌더 후 다시 넣습니다.
  const NMP_MOBILE_MQ = window.matchMedia ? window.matchMedia('(max-width: 720px)') : null;
  function nmpMoveCardHome(card, strip) {
    const ticker = document.getElementById('leagueLiveTicker');
    if (ticker && ticker.parentNode) { ticker.parentNode.insertBefore(card, ticker); return; }
    const liveBar = document.getElementById('nextMatchLiveBar');
    if (liveBar && liveBar.parentNode) liveBar.parentNode.insertBefore(card, liveBar.nextSibling);
    else if (strip && strip.parentNode) strip.parentNode.insertBefore(card, strip.nextSibling);
  }
  function nmpDetachCard() {
    const strip = document.getElementById('nextMatchStrip');
    const card = document.getElementById('nextMatchPreviewCard');
    if (strip && card && card.parentNode === strip) nmpMoveCardHome(card, strip);
  }
  function nmpPlaceCard() {
    const strip = document.getElementById('nextMatchStrip');
    const card = document.getElementById('nextMatchPreviewCard');
    if (!strip || !card) return;
    // 데스크톱에서도 위 다음경기 카드 안의 접이식 영역으로 합칩니다(같은 상대·주차·홈/원정 정보가 따로 한 번 더 나오던 것을 없앰).
    const wantMerged = true;
    const stripHasContent = Array.prototype.some.call(strip.children, c => c !== card);
    if (wantMerged && stripHasContent) {
      if (card.parentNode !== strip) strip.appendChild(card);
      card.classList.add('nmp-merged');
      strip.classList.add('nms-merged');
    } else {
      if (card.parentNode === strip) nmpMoveCardHome(card, strip);
      card.classList.remove('nmp-merged');
      strip.classList.remove('nms-merged');
    }
  }
  if (NMP_MOBILE_MQ) {
    if (NMP_MOBILE_MQ.addEventListener) NMP_MOBILE_MQ.addEventListener('change', nmpPlaceCard);
    else if (NMP_MOBILE_MQ.addListener) NMP_MOBILE_MQ.addListener(nmpPlaceCard);
  }


  // ===== PC 상단 우측: 컵대회 요약 패널 (#nmCupPanel) =====
  // 로고 · 대회 단계(예선→본선 진행 바) · 다음 컵 경기(상대·날짜). 데이터는 cupTournaments(data.js)에서 읽습니다.
  // 컵 경기가 아직 없으면(대진 발표 전) 일정표(scheduleKo/En)의 다음 일정을 대신 보여줍니다. PC(1101px↑)에서만 보입니다.
  function nmcStageIdx(label) {
    const s = String(label || '').toLowerCase();
    if (/32/.test(s)) return 1;
    if (/16/.test(s)) return 2;
    if (/quarter|8강/.test(s)) return 3;
    if (/semi|4강/.test(s)) return 4;
    if (/플레이오프|예선|지역|play-?off|qualif|regional/.test(s)) return 0;
    if (/final|결승/.test(s)) return 5;
    return -1;
  }
  function nmcKst(ms) { return new Date(ms + KST_OFFSET_MS); }
  function nmcDayNum(d) { return Math.floor(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) / 86400000); }
  function nmcDdayLabel(diff) { return diff === 0 ? 'D-DAY' : (diff > 0 ? 'D-' + diff : ''); }
  function nmcMyRegion(cup) {
    const regs = Array.isArray(cup.regionalQualifiers) ? cup.regionalQualifiers : [];
    for (let i = 0; i < regs.length; i++) {
      let n = 0, mine = false;
      (regs[i].groups || []).forEach(function (g) {
        (g.teams || []).forEach(function (t) { n++; if (isMyTeamName(t.en, t.ko)) mine = true; });
      });
      if (mine) return { nameKo: regs[i].nameKo, nameEn: regs[i].nameEn, advance: regs[i].advance, count: n };
    }
    return null;
  }
  function nmcMyMatches(cup) {
    const out = [];
    (cup.rounds || []).forEach(function (r) {
      ((r && r.matches) || []).forEach(function (m) {
        if (!m || !(isMyTeamName(m.home, m.homeKo) || isMyTeamName(m.away, m.awayKo))) return;
        out.push({ m: m, r: r });
      });
    });
    out.sort(function (x, y) { return String(x.m.date || '').localeCompare(String(y.m.date || '')); });
    return out;
  }
  // 메인 컵 패널의 "자세히" 버튼: 누른 컵의 상세 화면으로 바로 들어갑니다.
  function nmcOpenCup(id) {
    cupSelectedId = id;
    if (cupMode) renderCupView(); else showCupView();
    window.scrollTo(0, 0);
  }
  // PC 컵 패널(2분할)용 한 칸의 내용: 컵 이름 / 예선·본선 단계 / 상대(또는 다음 일정) + D-day(날짜 미정이면 '미정')
  // Display-only shorthand for the home cup summary, never for fixture data or other views.
  function nmcCompactOpponent(name) {
    return String(name || '').replace(/유나이티드/g, 'UTD').replace(/\bUnited\b/gi, 'UTD');
  }
  // Only the phone-size home cup bar uses the first word of long team names.
  // Keep pending-draw labels, the existing wider label, and official names intact.
  function nmcMobileOpponentShort(name) {
    const text = nmcCompactOpponent(String(name || '').trim().replace(/\s+FC$/i, ''));
    if (/^Opponent (?:TBD|TBC)$/i.test(text)) return text.split(/\s+/).at(-1);
    if (!text || /^(?:상대 미정|상대 미확정|TBD|TBC)$/i.test(text) || nmcPendingOpponent(text)) return text;
    const words = text.split(/\s+/);
    const limit = /[가-힣]/.test(text) ? 6 : 10;
    return words.length > 1 && Array.from(text.replace(/\s/g, '')).length > limit ? words[0] : text;
  }
  // Compare the full label with the space left after the round, status and button.
  function nmcFitOpponent(box) {
    box.classList.remove('nmc-use-short');
    if (box.clientWidth && box.scrollWidth > box.clientWidth) box.classList.add('nmc-use-short');
  }
  const nmcOpponentObserver = typeof ResizeObserver === 'function'
    ? new ResizeObserver(entries => entries.forEach(({target}) => nmcFitOpponent(target)))
    : null;
  function nmcFitOpponents() {
    nmcOpponentObserver?.disconnect();
    document.querySelectorAll('#nmCupPanel > .nmc-sec .nmc-opp-full').forEach(label => {
      const box = label.closest('b');
      nmcFitOpponent(box);
      nmcOpponentObserver?.observe(box);
    });
  }
  document.fonts?.addEventListener('loadingdone', nmcFitOpponents);
  if (!nmcOpponentObserver) window.addEventListener('resize', nmcFitOpponents);

  function nmcMobileOpponentHtml(name, registeredName = name) {
    const display = nmcCompactOpponent(name);
    const compact = nmcMobileOpponentShort(display);
    const original = cupEsc(display).replace(/(\s+FC)$/i, '<span class="nmc-opp-suffix">$1</span>');
    const label = compact !== display.replace(/\s+FC$/i, '')
      ? '<span class="nmc-opp-full">' + original + '</span><span class="nmc-opp-short">' + cupEsc(compact) + '</span>'
      : original;
    return '<span class="nmc-opp" title="' + cupEsc(registeredName) + '">' + label + '</span>';
  }
  // A winner placeholder is display-only. Never shorten a registered team or mutate a fixture.
  function nmcPendingOpponent(name) {
    const text = String(name || '').trim();
    return /(?:승자|\bwinner)\s*$/i.test(text) || /^winner\s+of\b/i.test(text) ? text : '';
  }
  function nmcPendingOpponentHtml(name) {
    const full = nmcPendingOpponent(name);
    if (!full) return '';
    const label = isKorean ? '상대 미정' : 'Opponent TBC';
    return '<button type="button" class="nmc-opp nmc-opp-pending" style="font:inherit;color:inherit;border:0;background:none;padding:0;cursor:pointer;white-space:nowrap;text-align:left;max-width:100%" title="' + cupEsc(full) + '" aria-label="' + cupEsc(label + ': ' + full) + '" aria-haspopup="dialog" data-opponent="' + cupEsc(full) + '" onclick="nmcShowPendingOpponent(event,this)" onkeydown="event.stopPropagation()">' + cupEsc(label) + ' <span aria-hidden="true" style="font-size:.85em">ⓘ</span></button>';
  }
  function nmcShowPendingOpponent(event, button) {
    event.stopPropagation();
    const full = button.dataset.opponent;
    const title = isKorean ? '상대 후보' : 'Possible opponents';
    const caption = isKorean ? '해당 경기 승자와 대결' : 'Will face the winner of this match';
    const old = document.getElementById('nmcOpponentPopover');
    if (old) { if (old.matches(':popover-open')) old.hidePopover(); old.remove(); }
    const pop = document.createElement('div');
    if (typeof pop.showPopover !== 'function') { window.alert(title + '\\n\\n' + full); return; }
    pop.id = 'nmcOpponentPopover';
    pop.setAttribute('popover','auto');
    pop.setAttribute('role','dialog');
    pop.setAttribute('aria-label',title);
    pop.style.cssText = 'position:fixed;inset:auto;margin:0;box-sizing:border-box;width:max-content;max-width:min(300px,calc(100vw - 24px));padding:12px 14px;border:1px solid GrayText;border-radius:12px;background:Canvas;color:CanvasText;box-shadow:0 8px 24px #0003;white-space:normal;font-size:13px;line-height:1.45';
    const heading = document.createElement('div');
    heading.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:16px;margin-bottom:8px;font-weight:700';
    const headingText = document.createElement('span'); headingText.textContent = title;
    const close = document.createElement('button'); close.type = 'button'; close.textContent = '×';
    close.setAttribute('aria-label', isKorean ? '닫기' : 'Close');
    close.style.cssText = 'font:inherit;font-size:18px;color:inherit;background:none;border:0;cursor:pointer;padding:2px 4px';
    close.onclick = () => { pop.hidePopover(); if (button.isConnected) button.focus(); };
    heading.append(headingText,close); pop.append(heading);
    const names = full.replace(/(?:승자|\bwinner)\s*$/i,'').replace(/^winner\s+of\s+/i,'').trim().split(/\s*\/\s*/);
    const detail = document.createElement('div');
    detail.style.cssText = 'font-weight:600;overflow-wrap:anywhere';
    if (names.length === 2 && names.every(Boolean)) {
      const a = document.createElement('div'), vs = document.createElement('div'), b = document.createElement('div');
      a.textContent = names[0]; b.textContent = names[1]; vs.textContent = 'VS'; vs.style.cssText = 'font-size:11px;opacity:.7;margin:3px 0';
      detail.append(a,vs,b);
    } else { detail.textContent = full; }
    const note = document.createElement('div'); note.textContent = caption; note.style.cssText = 'font-size:11px;opacity:.8;margin-top:8px';
    pop.append(detail,note); document.body.append(pop); pop.showPopover();
    const anchor = button.getBoundingClientRect(), bounds = pop.getBoundingClientRect();
    pop.style.left = Math.max(12, Math.min(anchor.left, window.innerWidth - bounds.width - 12)) + 'px';
    pop.style.top = Math.max(12, anchor.bottom + bounds.height + 20 <= window.innerHeight ? anchor.bottom + 8 : anchor.top - bounds.height - 8) + 'px';
    pop.addEventListener('toggle', e => { if (e.newState === 'closed') pop.remove(); });
  }
  function nmcAwaitingFaDraw(cup, mine) {
    if (cup.id !== 'faCup2627' || cup.status === 'finished') return false;
    // Once a national tie is registered (even undated or played), use its
    // actual fixture state. A placeholder without an opponent is not a tie.
    if (mine.some(({r, m}) => nmcStageIdx(r.labelKo + ' ' + r.labelEn) > 0 && !m.drawPending)) return false;
    return mine.some(({r, m}) => r.labelKo === '지역 2라운드' && /^north-r2-[1-4]$/.test(m.id) &&
      isMyTeamName(cupRegionalQualifierName(m, false), cupRegionalQualifierName(m, true)));
  }
  function nmcCupInfo(cup, elim) {
    const ko = isKorean;
    const nowK = nmcKst(Date.now());
    const todayNum = nmcDayNum(nowK);
    const todayStr = nowK.toISOString().slice(0, 10);
    const info = { chip: ko ? (cup.chipKo || cup.nameKo) : String(cup.chipEn || cup.nameEn || '').replace(/^Presidential\s+/i, ''), stage: ko ? '대진 발표 전' : 'Fixtures TBA', opp: '', main: '', dday: '', tbd: false };
    const stageText = function (rl) {
      const label = ko ? (rl.ko || rl.en || '') : (rl.en || rl.ko || '');
      const si = nmcStageIdx((rl.ko || '') + ' ' + (rl.en || ''));
      const pre = si === 0 ? (ko ? '예선' : 'Qual.') : si >= 1 ? (ko ? '본선' : 'Knockout') : '';
      let l = String(label).replace(/\s*\(.*\)/, '');
      if (ko) l = l.replace(/(\d+)\s*라운드/g, '$1R'); // 지역 1라운드 → 지역 1R
      else {
        const ORD = { first: 1, second: 2, third: 3, fourth: 4 };
        l = l.replace(/(First|Second|Third|Fourth)\s+Round\s*[–-]\s*Regional/i, function (_, o) { return 'Reg. R' + ORD[o.toLowerCase()]; })
             .replace(/(First|Second|Third|Fourth)\s+Round/i, function (_, o) { return 'R' + ORD[o.toLowerCase()]; })
             .replace(/Round of (\d+)/i, 'R$1').replace(/Quarter-?finals?/i, 'QF').replace(/Semi-?finals?/i, 'SF'); // First Round – Regional → Reg. R1
      }
      if (!l) return pre;
      return !pre || l.indexOf(pre) >= 0 ? l : pre + ' · ' + l;
    };
    const dayDiff = function (ymd) {
      const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(ymd || ''));
      return m ? Math.floor(Date.UTC(+m[1], +m[2] - 1, +m[3]) / 86400000) - todayNum : null;
    };
    if (elim) { info.stage = ko ? '탈락' : 'Eliminated'; return info; }
    const next = listMyCupFixtures(cup)[0] || null;
    const mine = nmcMyMatches(cup);
    const undated = mine.find(({ m }) => m.home && m.away && m.homeScore == null && m.awayScore == null && !cupWinnerSide(m) && !m.date);
    if (!next && (!undated || (undated.m.drawPending && !undated.m.postponed)) && nmcAwaitingFaDraw(cup, mine)) {
      // Do not count down to a tournament-wide deadline as if it were our game.
      return { ...info, qualified32: true, stage: ko ? '대진 발표 대기' : 'Awaiting draw',
        main: ko ? '본선 32강 진출' : 'Qualified for the Round of 32' };
    }
    if (next) {
      info.stage = stageText({ ko: next.roundLabelKo, en: next.roundLabelEn }) || info.stage;
      info.opp = ko ? next.oppKo : next.oppEn;
      const ms = kickoffUTCMillis(next.kickoffDate, next.kickoffTime);
      info.dday = nmcMobileStateLabel(cup, 'upcoming', '');
      if (!info.dday) info.tbd = ms == null;
    } else if (undated) {
      const pm = undated.m, iAmHome = isMyTeamName(pm.home, pm.homeKo);
      const oEn = iAmHome ? pm.away : pm.home, oKo = iAmHome ? pm.awayKo : pm.homeKo;
      const oTeam = leagueData.find(function (x) { return x.nameEn === oEn; });
      info.drawPending = !!pm.drawPending;
      info.postponed = !!pm.postponed;
      info.stage = stageText({ ko: undated.r.labelKo, en: undated.r.labelEn }) || info.stage;
      info.opp = ko ? (oKo || (oTeam && oTeam.nameKo) || oEn) : oEn;
      info.tbd = true;
    } else {
      const sched = (ko ? cup.scheduleKo : cup.scheduleEn) || [];
      const item = sched.find(function (x) { return !(x[2] && x[2].end) || x[2].end >= todayStr; });
      if (item) {
        const tag = item[2] && item[2].tag;
        info.main = tag ? (ko ? tag + ' 예정' : tag) : item[1];
        const d = dayDiff(item[2] && item[2].end);
        if (d == null) info.tbd = true; else info.dday = nmcDdayLabel(d);
      } else {
        info.main = ko ? '일정 대기 중' : 'Awaiting schedule';
      }
    }
    info.pendingOpp = nmcPendingOpponent(info.opp);
    info.fullOpponent = info.opp; // keep the registered label for the mobile bar's title
    info.opp = nmcCompactOpponent(info.opp.replace(/\s+FC$/i, '')); // 요약 카드에서만 FC 생략, United → UTD
    if (!ko && !/\bUTD\b/.test(info.opp)) info.opp = info.opp === 'TBD' ? 'Opponent TBD' : info.opp.split(/\s+/)[0]; // 기존 영문 축약 유지 (United 구단은 UTD까지 표시)
    return info;
  }
  function nmcPcCupBlock(cup, info, alt) {
    const esc = cupEsc;
    const logo = cup.logoSrc2 || cup.logoSrc;
    const logoHtml = logo
      ? `<img class="nmc-logo${alt ? ' nmc-logo-alt' : ''}" src="${esc(logo)}" alt="" onerror="this.outerHTML='<span class=&quot;nmc-logo nmc-logo-ph&quot;>🏆</span>'">`
      : '<span class="nmc-logo nmc-logo-ph">🏆</span>';
    const who = info.pendingOpp ? nmcPendingOpponentHtml(info.pendingOpp) : info.opp
      ? `<span class="nmc-opp">${esc(info.opp)}</span>`
      : `<span class="nmc-main">${esc(info.main)}</span>`;
    const pill = info.dday ? `<i class="nmc-sep">|</i><span class="nmc-dday">${esc(info.dday)}</span>`
      : info.tbd && (!info.drawPending || info.postponed) ? `<i class="nmc-sep">|</i><span class="nmc-dday is-tbd">${info.postponed ? (isKorean ? '연기' : 'Postponed') : (isKorean ? '미정' : 'TBD')}</span>` : '';
    const id = esc(cup.id);
    return `<div class="nmc-pc-item${isKorean ? '' : ' nmc-en'}" data-cup="${id}"${info.qualified32 ? ' data-fa-qualified' : ''} role="button" tabindex="0" title="${esc(isKorean ? cup.nameKo : cup.nameEn)}" onclick="nmcOpenCup('${id}')" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();nmcOpenCup('${id}')}">
        <div class="nmc-pc-head">${logoHtml}<i class="nmc-sep">|</i><b>${esc(info.chip)}</b></div>
        <div class="nmc-pc-stage">${esc(info.stage)}</div>
        <div class="nmc-pc-next">${who}${pill}</div>
      </div>`;
  }
  // 모바일·태블릿(1199px↓) 컵 바: 대통령배 FA컵 ↔ 음벨와컵을 뉴스 바처럼 번갈아 보여줍니다(4초, 아래에서 올라오고 위로 사라짐).
  let nmcActiveIdx = 0, nmcRotateTimer = null;
  const NMC_ROTATE_MS = 4000;
  function nmcMobileStateLabel(cup, state, fallback) {
    if (state !== 'upcoming') return fallback;
    const next = listMyCupFixtures(cup)[0];
    const date = next?.kickoffDate;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '')) return fallback;
    const ms = next.kickoffTime ? kickoffUTCMillis(date, next.kickoffTime) : null;
    const day = ms != null ? nmcDayNum(nmcKst(ms)) : Math.floor(Date.parse(date + 'T00:00:00Z') / 86400000);
    const diff = day - nmcDayNum(nmcKst(Date.now()));
    return Number.isFinite(diff) && diff >= 0 ? (diff === 0 ? 'D-DAY' : 'D-' + diff) : fallback;
  }
  // The tournament may be underway between fixtures. Only nmcSyncCupLiveStates
  // can mark an individual match live, after matching its teams and kickoff.
  function nmcFixtureState(cup, next) {
    if (cup.status === 'finished') return 'finished';
    if (next) return 'upcoming';
    const pending = nmcMyMatches(cup).find(({m}) => m.home && m.away && m.homeScore == null && m.awayScore == null && !cupWinnerSide(m) && (!m.date || m.postponed));
    return pending?.m.postponed ? 'postponed' : 'date-pending';
  }
  function nmcFixtureLabel(cup, state, opponentKnown) {
    if (state === 'finished') return isKorean ? '종료' : 'Finished';
    if (state === 'postponed') return isKorean ? '연기' : 'Postponed';
    if (state === 'date-pending') return opponentKnown
      ? (isKorean ? '날짜 미정' : 'Date TBD') : (isKorean ? '대진 대기' : 'Draw TBD');
    return nmcMobileStateLabel(cup, state, isKorean ? '경기 전' : 'Pre-match');
  }
  function nmcCupName(cup) {
    return isKorean ? cup.notchNameKo || cup.chipKo || cup.nameKo : cup.notchNameEn || cup.chipEn || cup.nameEn;
  }
  function nmcMobileCupNameHtml(cup) {
    // Drop only the redundant Cup suffix on the smallest English screens.
    const name = nmcCupName(cup);
    return !isKorean && name.length > 9 && /\s+Cup$/i.test(name)
      ? cupEsc(name.replace(/\s+Cup$/i, '')) + '<span class="nmc-tag-suffix"> Cup</span>'
      : cupEsc(name);
  }
  function nmcMobileCupBlock(cup, info) {
    const ko = isKorean, esc = cupEsc;
    const logo = cup.logoSrc2 || cup.logoSrc;
    const logoHtml = logo
      ? `<img class="nmc-logo nmc-logo-alt" src="${esc(logo)}" alt="" onerror="this.outerHTML='<span class=&quot;nmc-logo nmc-logo-ph&quot;>🏆</span>'">`
      : '<span class="nmc-logo nmc-logo-ph">🏆</span>';
    const cupState = nmcFixtureState(cup, listMyCupFixtures(cup)[0]);
    const nextInner = info.pendingOpp ? nmcPendingOpponentHtml(info.pendingOpp) : info.opp
      ? `<span class="nmc-vs">vs</span> ${nmcMobileOpponentHtml(info.opp, info.fullOpponent || info.opp)}`
      : esc(info.main);
    return `
      <div class="nmc-head" title="${esc(ko ? cup.nameKo : cup.nameEn)}">${logoHtml}<span class="nmc-tag">${nmcMobileCupNameHtml(cup)}</span></div>
      <div class="nmc-body">
        <p class="nmc-stage" title="${esc(info.stage)}">${esc(info.stage.replace(/^(?:예선|Qual\.) · /, '').replace(/^Round (\d+)$/i, 'R$1'))}</p>
        <span class="nmc-state nmc-state-mobile nmc-state-${esc(cupState)}${info.drawPending && cupState === 'date-pending' ? ' is-through' : ''}">${esc(info.drawPending && cupState === 'date-pending' ? (ko ? '진출 확정' : 'Through') : nmcFixtureLabel(cup, cupState, info.opp && !info.pendingOpp && !info.drawPending))}</span>
        ${matchStatusBadge(cupState, 'nmc-state nmc-state-desktop', ko)}
        <div class="nmc-next nmc-next-fixture"><b>${nextInner}</b></div>
      </div>
      <button type="button" class="nmc-btn" aria-label="${ko ? '자세히' : 'Details'}" onclick="nmcOpenCup('${esc(cup.id)}')">${ko ? '자세히' : 'Details'}</button>`;
  }
  // Use the same exact fixture match as the main card. Display only:
  // never mutate tournament/fixture status or invent a result from the clock.
  function nmcLiveState(row) {
    if (row.ended || row.status === 'full_time') return {state:'finished',label:isKorean?'경기 종료':'Full time'};
    if (row.stale) return {state:'last-known',label:isKorean?'최근 소식':'Recent update'};
    return {state:'live',label:isKorean?'진행 중':'Live'};
  }
  function nmcSyncCupLiveStates(panel) {
    const cups = getDisplayCups();
    for (const section of panel.querySelectorAll('[data-cup].nmc-sec,[data-cup].nmc-pc-item')) {
      const cup = cups.find(c=>c.id===section.dataset.cup);
      const next = cup && listMyCupFixtures(cup)[0];
      const ms = next && kickoffUTCMillis(next.kickoffDate,next.kickoffTime);
      const row = ms && cupLiveForFixture(cup.id,next.homeEn,next.awayEn,ms);
      const info = row ? nmcLiveState(row) : null;
      const mobile = section.querySelector('.nmc-state-mobile');
      const desktop = section.querySelector('.nmc-state-desktop');
      if (mobile && desktop) {
        if (!mobile._cupBase) mobile._cupBase = {className:mobile.className,text:mobile.textContent,desktop:desktop.outerHTML};
        const base = mobile._cupBase;
        const cls = info ? 'nmc-state nmc-state-mobile nmc-state-'+info.state : base.className;
        const label = info ? info.label : base.text;
        if (mobile.className!==cls) mobile.className=cls;
        if (mobile.textContent!==label) mobile.textContent=label;
        mobile.title = label;
        const html = info ? matchStatusBadge(info.state,'nmc-state nmc-state-desktop',isKorean) : base.desktop;
        if (desktop.outerHTML!==html) desktop.outerHTML=html;
      }
      const pc = section.querySelector('.nmc-pc-next');
      if (pc) {
        const original = pc.querySelector('.nmc-dday:not([data-cup-live-pill])');
        const sep = original && original.previousElementSibling;
        if (original) original.style.display=info?'none':'';
        if (sep && sep.classList.contains('nmc-sep')) sep.style.display=info?'none':'';
        let pill=pc.querySelector('[data-cup-live-pill]');
        if (!info) { if(pill)pill.remove(); }
        else {
          if(!pill){pill=document.createElement('span');pill.dataset.cupLivePill='';pc.appendChild(pill);}
          pill.className='match-status nmc-dday';
          pill.dataset.matchStatus=info.state;
          if(pill.textContent!==info.label)pill.textContent=info.label;
        }
      }
    }
  }
  function nmcRotateTick() {
    const el = document.getElementById('nmCupPanel');
    if (!el || el.hidden || document.hidden || !el.classList.contains('nmc-dual') || el.classList.contains('nmc-live-feed')) return;
    if (!(window.matchMedia && window.matchMedia('(max-width: 1199px)').matches)) return;
    if (typeof prsReduceMotion === 'function' && prsReduceMotion()) return; // '동작 줄이기'면 뉴스 바처럼 자동 전환 안 함
    const secs = el.querySelectorAll(':scope > .nmc-sec');
    if (secs.length < 2) return;
    const from = secs[nmcActiveIdx], to = secs[1 - nmcActiveIdx];
    nmcActiveIdx = 1 - nmcActiveIdx;
    from.classList.remove('is-active'); from.classList.add('is-leaving');
    to.classList.remove('is-leaving'); to.classList.add('is-active');
    setTimeout(function () { from.classList.remove('is-leaving'); }, 420);
  }
  function renderCupHeroPanel() {
    const el = document.getElementById('nmCupPanel');
    if (!el) return;
    el.classList.remove('nmc-live-feed', 'nmc-dual');
    el._nmsFeedHtml = null;
    const heroForReset = el.closest('.nm-hero');
    if (heroForReset) heroForReset.classList.remove('nm-hero-live');
    const cupsAll = getDisplayCups();
    const cup = cupsAll.find(function (c) { return c.id === 'faCup2627'; }) || cupsAll[0] || null;
    if (!cup) { el.hidden = true; el.innerHTML = ''; return; }
    // PC(1200px↑)에서는 패널을 위/아래로 나눠 아래 칸에 음벨와컵을 보여줍니다. 모바일·태블릿은 CSS가 아래 칸을 숨겨 지금 모습 그대로입니다.
    const cup2 = cupsAll.find(function (c) { return c.id === 'mmbelwaCup' && c !== cup; }) || cupsAll.find(function (c) { return c !== cup; }) || null;
    const ko = isKorean;
    const esc = cupEsc;
    const nowK = nmcKst(Date.now());
    const todayNum = nmcDayNum(nowK);
    const todayStr = nowK.toISOString().slice(0, 10);
    const WD = ko ? ['일', '월', '화', '수', '목', '금', '토'] : ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

    // --- 단계 ---
    const steps = ko ? ['예선', '32강', '16강', '8강', '4강', '결승'] : ['Qual.', 'R32', 'R16', 'QF', 'SF', 'Final'];
    const fixtures = listMyCupFixtures(cup);
    const next = fixtures[0] || null;
    const mine = nmcMyMatches(cup);
    const undatedNext = mine.find(({ m }) => m.home && m.away && m.homeScore == null && m.awayScore == null && !cupWinnerSide(m) && !m.date);
    let stage = 0, eliminated = false, stageTitle = '', stageSub = '';
    const region = nmcMyRegion(cup);
    if (next) {
      const si = nmcStageIdx(next.roundLabelKo + ' ' + next.roundLabelEn);
      if (si >= 0) stage = si;
      stageTitle = ko ? (next.roundLabelKo || steps[stage]) : (next.roundLabelEn || steps[stage]);
    } else if (undatedNext) {
      const round = undatedNext.r;
      const si = nmcStageIdx((round.labelKo || '') + ' ' + (round.labelEn || ''));
      if (si >= 0) stage = si;
      stageTitle = ko ? (round.labelKo || steps[stage]) : (round.labelEn || steps[stage]);
    } else if (mine.length) {
      const last = mine[mine.length - 1];
      const si = nmcStageIdx((last.r.labelKo || '') + ' ' + (last.r.labelEn || ''));
      if (si >= 0) stage = si;
      const m = last.m;
      if (cupWinnerSide(m)) {
        eliminated = cupWinnerSide(m) !== (isMyTeamName(m.home, m.homeKo) ? 'home' : 'away');
      } else if (m.homeScore != null && m.awayScore != null) {
        const iAmHome = isMyTeamName(m.home, m.homeKo);
        let myW = iAmHome ? m.homeScore > m.awayScore : m.awayScore > m.homeScore;
        const draw = m.homeScore === m.awayScore;
        if (draw && m.pso && /^\d+\s*:\s*\d+$/.test(m.pso)) { const p = m.pso.split(':').map(Number); myW = iAmHome ? p[0] > p[1] : p[1] > p[0]; }
        else if (draw) myW = true;
        if (!myW) eliminated = true; // 예선(지역 플레이오프)도 토너먼트라 한 경기 패배로 탈락
      }
      stageTitle = ko ? (last.r.labelKo || steps[stage]) : (last.r.labelEn || steps[stage]);
    }
    if (!stageTitle) stageTitle = ko ? '예선 (지역 플레이오프)' : 'Qualifiers (regional play-offs)';
    if (eliminated) stageSub = ko ? '탈락' : 'Eliminated';
    else if (stage === 0 && region) {
      stageSub = ko
        ? `${region.nameKo.replace(/\s*지역$/, '')} ${region.count}팀`
        : `${region.nameEn.replace(/\s*Region$/, '')} ${region.count} teams`;
    } else if (stage >= 1) stageSub = ko ? '본선 토너먼트' : 'Knockout stage';

    const primaryInfo = nmcCupInfo(cup, eliminated);
    const qualified32 = primaryInfo.qualified32;
    // --- 다음 경기 / 다음 일정 (토스 스타일: 회색 라벨 + 굵은 본문 + 회색 부가정보) ---
    let nextLabel = '', nextMain = '', nextSub = '';
    if (qualified32) {
      nextMain = primaryInfo.stage;
    } else if (next) {
      const ms = kickoffUTCMillis(next.kickoffDate, next.kickoffTime);
      let when = '';
      if (ms != null) {
        const k = nmcKst(ms);
        when = `${k.getUTCMonth() + 1}.${k.getUTCDate()}(${WD[k.getUTCDay()]}) ${String(k.getUTCHours()).padStart(2, '0')}:${String(k.getUTCMinutes()).padStart(2, '0')}`;
      }
      nextLabel = ko ? '다음 경기' : 'Next match';
      nextMain = 'vs ' + (ko ? next.oppKo : next.oppEn);
      nextSub = when;
    } else {
      const sched = (ko ? cup.scheduleKo : cup.scheduleEn) || [];
      const item = sched.find(function (x) { return !(x[2] && x[2].end) || x[2].end >= todayStr; });
      // 날짜가 아직 안 나온 우리 경기(예: 지역 1라운드)가 있으면 상대 팀을 보여주고, 날짜 자리에는 지역 플레이오프 기간을 대신 넣습니다.
      if (undatedNext) {
        const pm = undatedNext.m, iAmHome = isMyTeamName(pm.home, pm.homeKo);
        const oEn = iAmHome ? pm.away : pm.home, oKo = iAmHome ? pm.awayKo : pm.homeKo;
        const oTeam = leagueData.find(function (x) { return x.nameEn === oEn; });
        const poItem = sched.find(function (x) { return /플레이오프|play-?off/i.test(String(x[1])) && !/추첨|draw|발표|announce/i.test(String(x[1])); }); // '지역 플레이오프' 경기 기간 줄 (추첨·발표 줄 제외)
        nextLabel = ko ? '다음 경기' : 'Next match';
        nextMain = 'vs ' + (ko ? (oKo || (oTeam && oTeam.nameKo) || oEn) : oEn);
        nextSub = !pm.postponed && stage === 0 && poItem ? poItem[0].replace(/\s*[–-]\s*/, ' ~ ') : (ko ? '날짜 미정' : 'Date TBC');
      } else {
        nextLabel = ko ? '다음 일정' : 'Next date';
        nextMain = item ? item[1] : (ko ? '대진 발표 대기 중' : 'Awaiting fixtures');
        nextSub = item ? item[0] : '';
      }
    }
    const logo = cup.logoSrc2 || cup.logoSrc;
    const logoHtml = logo
      ? `<img class="nmc-logo" src="${esc(logo)}" alt="" onerror="this.outerHTML='<span class=&quot;nmc-logo nmc-logo-ph&quot;>🏆</span>'">`
      : '<span class="nmc-logo nmc-logo-ph">🏆</span>';
    let stageLine = eliminated ? (ko ? '탈락' : 'Eliminated') : [stageTitle.replace(/\s*\(.*\)/, ''), stageSub].filter(Boolean).join(' · ');
    // 예선(지역 플레이오프) 단계에서는 "북부 | 지역 1라운드" 형태로 권역을 앞에 보여줍니다.
    if (!eliminated && stage === 0 && region) {
      const regShort = ko ? region.nameKo.replace(/\s*지역$/, '') : region.nameEn.replace(/\s*Region$/, '');
      stageLine = regShort + ' | ' + stageTitle.replace(/\s*\(.*\)/, '');
    }
    // 예선(지역 플레이오프)은 리그가 아니라 토너먼트라 승/무/패 대신 단계와 다음 경기만 보여줍니다.
    const stageSubLine = '';
    const compactStageTitle = ko && !eliminated && stage === 0 && region
      ? stageTitle.replace(/\s*\(.*\)/, '')
      : stageLine;
    const compactStage = ko ? compactStageTitle.replace(/(\d+)\s*라운드/g, '$1R')
      : compactStageTitle.replace(/^.*?\|\s*/, '').replace(/(First|Second|Third|Fourth) Round.*$/i,
          (_, n) => 'Reg. R' + ({first:1,second:2,third:3,fourth:4})[n.toLowerCase()]);
    const stageHtml = qualified32 ? (ko ? '본선 32강' : 'R32') : compactStage === stageLine ? esc(stageLine)
      : `<span class="nmc-stage-full">${esc(stageLine)}</span><abbr class="nmc-stage-compact" title="${esc(stageLine)}">${esc(compactStage)}</abbr>`;
    const opponent = nextMain.startsWith('vs ') ? nextMain.slice(3) : '';
    const opponentHtml = nmcMobileOpponentHtml(opponent);
    const pendingOpponentHtml = nmcPendingOpponentHtml(opponent);
    const cupState = nmcFixtureState(cup, next);
    const through = qualified32 || (undatedNext?.m.drawPending && cupState === 'date-pending');
    const stateLabel = qualified32 ? (ko ? '진출' : 'Through') : through ? (ko ? '진출 확정' : 'Through')
      : nmcFixtureLabel(cup, cupState, opponent && !pendingOpponentHtml && !undatedNext?.m.drawPending);
    el.hidden = false;
    el.setAttribute('role', 'group');
    el.onclick = function (e) { if (window.matchMedia('(max-width: 1199px)').matches && !cupMode && !(e.target.closest && e.target.closest('.nmc-btn'))) { const act = el.querySelector(':scope > .nmc-sec.is-active'); if (act && act.dataset.cup) nmcOpenCup(act.dataset.cup); else toggleCupView(); } }; // nmc-click: 모바일 슬림 바는 바 전체가 버튼
    el.classList.toggle('nmc-dual', !!cup2);
    el.innerHTML = `
      <div class="nmc-sec nmc-sec-1${nmcActiveIdx === 0 || !cup2 ? ' is-active' : ''}" data-cup="${esc(cup.id)}">
      <div class="nmc-head" title="${esc(ko ? cup.nameKo : cup.nameEn)}">${logoHtml}<span class="nmc-tag">${nmcMobileCupNameHtml(cup)}</span></div>
      <div class="nmc-body"${qualified32 ? ' title="' + esc(primaryInfo.main) + '"' : ''}>
        <p class="nmc-stage">${stageHtml}</p>
        <span class="nmc-state nmc-state-mobile nmc-state-${esc(cupState)}${through ? ' is-through' : ''}">${esc(stateLabel)}</span>
        ${matchStatusBadge(cupState, 'nmc-state nmc-state-desktop', ko)}${stageSubLine ? `<p class="nmc-stage-sub">${esc(stageSubLine)}</p>` : ''}
        <div class="nmc-next${opponent || qualified32 ? ' nmc-next-fixture' : ''}"><b>${pendingOpponentHtml || (opponent ? `<span class="nmc-vs">vs</span> ${opponentHtml}` : esc(nextMain))}</b>${nextSub ? `<small>${esc(nextSub)}</small>` : ''}</div>
      </div>
      <button type="button" class="nmc-btn" aria-label="${ko ? '자세히' : 'Details'}" onclick="nmcOpenCup('${esc(cup.id)}')">${ko ? '자세히' : 'Details'}</button>
      </div>${cup2 ? `
      <div class="nmc-sec nmc-sec-2${nmcActiveIdx === 1 ? ' is-active' : ''}" data-cup="${esc(cup2.id)}">${nmcMobileCupBlock(cup2, nmcCupInfo(cup2, false))}</div>` : ''}${cup2 ? `
      <div class="nmc-pcwrap">${nmcPcCupBlock(cup, primaryInfo, false)}${nmcPcCupBlock(cup2, nmcCupInfo(cup2, false), true)}</div>` : ''}`;
    nmcFitOpponents();
    if (cup2 && !nmcRotateTimer) nmcRotateTimer = setInterval(nmcRotateTick, NMC_ROTATE_MS);
    try { nmsSyncPanelLive(); } catch (e) { /* 실황 소식은 부가 기능 */ }
  }


  // 좁은 화면은 문자중계 바를 컵 바 앞에, 넓은 화면은 다음경기 영역 뒤에 둡니다.
  const NMC_NARROW_MQ = window.matchMedia ? window.matchMedia('(max-width: 1199px)') : null;
  function nmcPlaceLiveBar() {
    const live = document.getElementById('nextMatchLiveBar');
    if (!live) return;
    if (NMC_NARROW_MQ && NMC_NARROW_MQ.matches) {
      const panel = document.getElementById('nmCupPanel');
      if (panel?.parentNode && live.nextElementSibling !== panel) panel.parentNode.insertBefore(live, panel);
    } else {
      const hero = document.getElementById('nmHero');
      if (hero?.parentNode && live.previousElementSibling !== hero) hero.parentNode.insertBefore(live, hero.nextSibling);
    }
  }
  if (NMC_NARROW_MQ) {
    if (NMC_NARROW_MQ.addEventListener) NMC_NARROW_MQ.addEventListener('change', nmcPlaceLiveBar);
    else if (NMC_NARROW_MQ.addListener) NMC_NARROW_MQ.addListener(nmcPlaceLiveBar);
  }

  function renderNextMatchStrip() {
    nmpDetachCard();
    try { renderNextMatchStripInner(); } finally { nmpPlaceCard(); }
    try { renderCupHeroPanel(); } catch (e) { console.warn('cup hero panel', e); }
    try { nmcPlaceLiveBar(); } catch (e) {}
    try { renderPromoRaceStrip(); } catch (e) {}
  }
  function renderNextMatchPreviewCard() {
    try { renderNextMatchPreviewCardInner(); } finally {
      nmpPlaceCard();
      document.getElementById('nmHero')?.removeAttribute('data-home-pending');
    }
  }

  function renderNextMatchPreviewCardInner() {
    const el = document.getElementById('nextMatchPreviewCard');
    if (!el) return;
    try {
      const info = getMyRankedTeam();
      if (!info) { el.innerHTML = ''; return; }
      const t = info.team;
      const leaguePreview = computeNextMatchPreview(t.nameEn, t.nameKo);
      const primary = pickNextMatchesForStrip(t).primary;
      const nm = primary?.comp === 'cup' ? primary : leaguePreview;
      if (!nm) { el.innerHTML = ''; return; }

      const weekNum = parseInt(String(nm.roundKey).replace('round', ''), 10);
      const weekTxt = nm.comp === 'cup' ? cupLiveRoundLabel(nm) : (isKorean ? wkKo(weekNum) : wkEn(weekNum, 'WK', ' '));

      let headHtml;
      let sixNoteHtml = '';
      if (nm.isBye) {
        headHtml = `
          <div class="nmp-head">
            <span class="nmp-title"><span class="nmp-title-full">${isKorean ? '다음 경기 미리보기' : 'Next Match Preview'}</span><span class="nmp-title-short">${isKorean ? '다음경기' : 'Next'}</span></span>
            <span class="nmp-opp">${weekTxt} · ${isKorean ? '휴식주' : 'Bye week'}</span>
          </div>`;
      } else {
        const form = (typeof computeOfficialFormGuide === 'function') ? computeOfficialFormGuide(nm.oppEn, nm.oppKo) : null;
        const dots = (form && form.recentForm ? form.recentForm : []).map(m => {
          const lbl = m.result === 'W' ? (isKorean ? '승' : 'W') : (m.result === 'L' ? (isKorean ? '패' : 'L') : (isKorean ? '무' : 'D'));
          return `<i class="nmp-form-dot is-${m.result}${m.forfeit ? ' is-forfeit' : ''}"${m.forfeit ? ` title="${isKorean ? '몰수 경기' : 'Forfeit'}" aria-label="${lbl} · ${isKorean ? '몰수' : 'Forfeit'}"` : ''}>${lbl}</i>`;
        }).join('');
        // D-day: 상단 다음경기 칸과 같은 방식(KST 달력 기준 날짜 차이). 모바일에서만 CSS로 노출합니다.
        const kickoffMs = (typeof kickoffUTCMillis === 'function') ? kickoffUTCMillis(nm.kickoffDate, nm.kickoffTime) : null;
        const daysLeft = kickoffMs
          ? Math.max(0, Math.round((kstMidnightUTCMillis(kickoffMs) - kstMidnightUTCMillis(Date.now())) / 86400000))
          : null;
        const ddayTxt = daysLeft === null ? '' : (daysLeft === 0 ? 'D-DAY' : `D-${daysLeft}`);
        const sixInfo = nm.comp === 'cup' ? null : sixPointerInfo(t.nameEn, nm.oppEn);
        sixNoteHtml = sixInfo ? `<p class="nmp-six-note">${sixNoteText(sixInfo)}</p>` : '';
        const oppName = isKorean ? nm.oppKo : nm.oppEn;
        const ha = nm.venueType === 'neutral' ? (isKorean ? '중립' : 'NEUTRAL') : nm.homeAway === 'H' ? (isKorean ? '홈' : 'HOME') : (isKorean ? '원정' : 'AWAY');
        headHtml = `
          <div class="nmp-head">
            <span class="nmp-title"><span class="nmp-title-full">${isKorean ? '다음 경기 미리보기' : 'Next Match Preview'}</span><span class="nmp-title-short">${isKorean ? '다음경기' : 'Next'}</span></span>
            <span class="nmp-opp">
              ${nm.oppLogo ? `<img src="${nm.oppLogo}" alt="">` : ''}
              <span class="nmp-opp-text"><span class="nmp-opp-wk">${weekTxt} · vs </span><span class="nmp-opp-full">${oppName}</span><span class="nmp-opp-short">${nmpFirstName(oppName)}</span></span>
              <span class="nmp-ha ${nm.venueType === 'neutral' || nm.homeAway === 'H' ? 'home' : 'away'}">${ha}</span>
              ${ddayTxt ? `<span class="nmp-dday">${ddayTxt}</span>` : ''}
              ${sixTagHtml(sixInfo)}
            </span>
            ${dots ? `<span class="nmp-form"><span class="nmp-form-lbl">${isKorean ? '상대 최근' : 'Opp. form'}</span>${dots}</span>` : ''}
          </div>`;
      }

      const lineup = nm.isBye ? '' : nmpLineupHtml(nm);
      const key = nm.isBye ? '' : nmpKeyPlayersHtml(nm);
      const fdr = nmpFdrHtml(t);
      if (!lineup && !key && !fdr) { el.innerHTML = ''; return; }

      const right = key + fdr;
      const open = nmpIsOpen();
      const deferDetails = !open && previewPhone.matches && !!previewPhone.addEventListener;
      const details = `
          ${sixNoteHtml}
          <div class="nmp-grid${lineup && right ? '' : ' is-single'}">
            ${lineup ? `<div class="nmp-col nmp-col-left">${lineup}</div>` : ''}
            ${right ? `<div class="nmp-col nmp-col-right">${right}</div>` : ''}
          </div>`;
      el.classList.toggle('is-open', open);
      el.innerHTML = `
        <div class="nmp-toggle" role="button" tabindex="0" aria-expanded="${open}" aria-controls="nmpBody">
          ${headHtml}
          <span class="nmp-toggle-hint"><span class="nmp-toggle-txt">${nmpToggleText(open)}</span><svg class="nmp-chevron" viewBox="0 0 24 24" width="16" height="16" fill="none" aria-hidden="true"><path d="M6 9l6 6 6-6" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg></span>
        </div>
        <div class="nmp-body" id="nmpBody"><div class="nmp-body-inner">${deferDetails ? '' : details}</div></div>`;
      if (deferDetails) pendingPreviewBodies.set(el.querySelector('.nmp-body-inner'), details);
    } catch (e) {
      console.warn('renderNextMatchPreviewCard failed', e);
      el.innerHTML = '';
    }
  }

  // ===== 다음 경기 문자중�
... 660168 bytes omitted ...
�� ' : 'same point ') + Math.round(prevSame.drawPct) + '%',
        cur: Math.round(nowDraw) + '%', chg: chg(nowDraw - prevSame.drawPct, 0, '%p', 'pp'), chgSub: isKorean ? '작년 같은 시점 대비' : 'vs same point' },
      { ko: '팀당 경기 수 (시즌 전체)', en: 'GAMES PER TEAM (full season)',
        prev: String(prevGamesPerTeam), prevSub: '',
        cur: String(nowGamesPerTeam), chg: chg(nowGamesPerTeam - prevGamesPerTeam, 0, '경기', ' games'), chgSub: isKorean ? '올해는 현재 진행 중' : 'in progress' },
      { ko: '참가 팀 수', en: 'TEAMS',
        prev: String(prevTeamCount), prevSub: '',
        cur: String(teamCount), chg: chg(teamCount - prevTeamCount, 0, '팀', ''), chgSub: '' }
    ];

    const titleKo = '두 시즌 리그 비교 (25/26 vs 26/27)', titleEn = 'Season Comparison (25/26 vs 26/27)';
    const noteKo = `올해 팀당 평균 ${nowMeanP.toFixed(1)}경기를 치른 시점과 비교해요. 증감은 반올림하기 전 값으로 계산했어요. 올해는 ${teamCount}팀이 참가해요.`;
    const noteEn = `We compare the same stage (${nowMeanP.toFixed(1)} games per team). Changes use unrounded figures. This season has ${teamCount} teams.`;
    const comparison = rows.slice(0,2).map((row,i) => {
      const previous = i ? prevSame.drawPct : prevSame.goalsPerMatch;
      const current = i ? nowDraw : nowGoals;
      const max = Math.max(current,previous) || 1;
      const before = i ? Math.round(previous) + '%' : previous.toFixed(2);
      const delta = row.chg.txt === '–' ? (isKorean ? '변동 없음' : 'No change') : row.chg.txt;
      return `<section class="ux-metric">
        <h3>${isKorean ? row.ko : i ? 'Draw rate' : 'Goals per match'}</h3>
        <div><b>${row.cur}</b><span>${delta}</span></div>
        <div class="ux-baseline">25/26<i aria-hidden="true"><i style="width:${previous/max*100}%"></i></i>${before}</div>
        <div class="ux-baseline">26/27<i aria-hidden="true"><i style="width:${current/max*100}%"></i></i>${row.cur}</div>
      </section>`;
    }).join('');

    host.innerHTML = `
      <div class="scatter-card season-compare-card">
        <div class="stats-title"><span class="lbl" data-en="${titleEn}" data-ko="${titleKo}">${isKorean ? titleKo : titleEn}</span></div>
        <div class="sc-body">
          <div class="sc-verdict lbl" data-en="${verdictEn}" data-ko="${verdictKo}">${isKorean ? verdictKo : verdictEn}</div>
          <div class="ux-metrics">${comparison}</div>
          <details class="ux-fold"><summary>${isKorean?'시즌 전체 기록과 비교 기준':'Full season data and methodology'}</summary>
          <div class="sc-grid" role="table">
            <div class="sc-head" role="row"><span></span><span>25/26</span><span>26/27</span><span class="lbl" data-en="CHANGE" data-ko="변화">${isKorean ? '변화' : 'CHANGE'}</span></div>
            ${rows.map(function(r) { return `
            <div class="sc-row" role="row">
              <span class="sc-label lbl" data-en="${r.en}" data-ko="${r.ko}">${isKorean ? r.ko : r.en}</span>
              <span class="sc-val">${r.prev}${r.prevSub ? `<small>${r.prevSub}</small>` : ''}</span>
              <span class="sc-val sc-val-now">${r.cur}</span>
              <span class="sc-chg">${r.chg.txt}${r.chgSub ? `<small>${r.chgSub}</small>` : ''}</span>
            </div>`; }).join('')}
          </div>
          <div class="sc-note lbl" data-en="${noteEn}" data-ko="${noteKo}">${isKorean ? noteKo : noteEn}</div>
          </details>
        </div>
      </div>`;
  }

  // ===== 작년 운 vs 올해 변화 카드 =====
  // 운 = 실제 승점 - 피타고리안 기대 승점 (경기당으로 환산). 양수면 득실에 비해 승점을 많이 챙긴 팀.
  function renderLuckChangeCard(teams) {
    const host = document.getElementById('luckChangeCard');
    if (!host) return;
    const rows = [];
    teams.forEach(function(t) {
      const row = prevSeasonFinalRow(t.nameEn);
      if (!row || !row.p || !t.played) return;
      const prevLuck = (row.pts - pythagPointsFor(row.f, row.a, row.p)) / row.p;
      const nowLuck = t.pythagDiff / t.played;
      const ppgDelta = t.ppg - row.pts / row.p;
      rows.push({ t: t, prevLuck: prevLuck, nowLuck: nowLuck, ppgDelta: ppgDelta });
    });
    if (rows.length < 3) { host.innerHTML = ''; return; }
    rows.sort(function(a, b) { return b.prevLuck - a.prevLuck; });

    // 상관계수(피어슨): 작년 운 vs 올해 경기당 승점 변화
    const n = rows.length;
    const mx = rows.reduce(function(s, r) { return s + r.prevLuck; }, 0) / n;
    const my = rows.reduce(function(s, r) { return s + r.ppgDelta; }, 0) / n;
    let sxy = 0, sxx = 0, syy = 0;
    rows.forEach(function(r) { sxy += (r.prevLuck - mx) * (r.ppgDelta - my); sxx += (r.prevLuck - mx) * (r.prevLuck - mx); syy += (r.ppgDelta - my) * (r.ppgDelta - my); });
    const corr = (sxx > 0 && syy > 0) ? sxy / Math.sqrt(sxx * syy) : 0;

    let summaryKo, summaryEn;
    if (corr <= -0.3) {
      summaryKo = '작년에 예상보다 승점을 더 챙긴 팀일수록 올해 경기당 승점이 줄어드는 경향이 있어요.';
      summaryEn = 'Teams above expectations last year tend to have a larger drop in points per game this year.';
    } else if (corr >= 0.3) {
      summaryKo = '작년에 예상보다 승점을 더 챙긴 팀일수록 올해 경기당 승점도 더 많이 늘어나는 경향이 있어요.';
      summaryEn = 'Teams above expectations last year tend to have a larger rise in points per game this year.';
    } else {
      summaryKo = '작년의 실제·기대 승점 차이와 올해 승점 변화 사이에는 뚜렷한 관계가 없어요.';
      summaryEn = 'Last season’s gap shows no clear link to the change in points per game.';
    }
    const corrTxt = (corr > 0 ? '+' : '') + corr.toFixed(2);
    const fmt = function(v) { return (v > 0 ? '+' : '') + v.toFixed(2); };
    const cls = function(v) { return v > 0.005 ? 'stat-val-pos' : (v < -0.005 ? 'stat-val-neg' : ''); };
    const titleKo = '경기당 승점 · 실제와 기대의 차이', titleEn = 'Points per game · actual minus expected';
    const noteKo = '실제 승점에서 득실로 계산한 기대 승점(피타고리안)을 빼고 경기 수로 나눠요. 양수면 예상보다 승점을 더 얻었다는 뜻이에요. 두 시즌에 모두 참가한 ' + n + '팀을 비교했어요.';
    const noteEn = 'Actual points minus Pythagorean expected points, divided by games. Positive values mean extra points compared with the estimate. Based on ' + n + ' returning teams.';

    host.innerHTML = `
      <div class="scatter-card luck-card">
        <div class="stats-title"><span class="lbl" data-en="${titleEn}" data-ko="${titleKo}">${isKorean ? titleKo : titleEn}</span></div>
        <div class="luck-body">
          <div class="ux-caption">${isKorean?'양수는 예상보다 더 얻은 승점, 음수는 덜 얻은 승점이에요.':'Positive means more points than expected, negative means fewer.'}</div>
          <div class="luck-table-wrap">
            <table class="luck-table">
              <thead><tr>
                <th class="lbl" data-en="TEAM" data-ko="팀">${isKorean ? '팀' : 'TEAM'}</th>
                <th class="lbl" data-en="Last gap" data-ko="작년 차이">${isKorean ? '작년 차이' : 'Last gap'}</th>
                <th class="lbl" data-en="PPG change" data-ko="승점 변화">${isKorean ? '승점 변화' : 'PPG change'}</th>
                <th class="lbl" data-en="Now gap" data-ko="올해 차이">${isKorean ? '올해 차이' : 'Now gap'}</th>
              </tr></thead>
              <tbody>
                ${rows.map(function(r) {
                  const name = isKorean ? r.t.nameKo : r.t.nameEn;
                  const mine = r.t.nameEn === 'Chizumulu United FC' ? ' class="my-team"' : '';
                  const logo = r.t.logoSrc ? `<img class="team-logo team-logo-sm" src="${r.t.logoSrc}" alt="${name}">` : '';
                  return `<tr${mine}>
                    <td class="luck-team">${logo}<span><span class="stat-name-full">${name}</span><span class="stat-name-short">${name.split(' ')[0]}</span></span></td>
                    <td class="${cls(r.prevLuck)}">${fmt(r.prevLuck)}</td>
                    <td class="${cls(r.ppgDelta)}">${r.ppgDelta > 0.005 ? '▲ ' : (r.ppgDelta < -0.005 ? '▼ ' : '')}${fmt(r.ppgDelta)}</td>
                    <td class="${cls(r.nowLuck)}">${fmt(r.nowLuck)}</td>
                  </tr>`;
                }).join('')}
              </tbody>
            </table>
          </div>
          <details class="ux-fold"><summary>${isKorean?'계산 방법과 두 시즌의 관계':'Method and correlation'}</summary>
            <div class="luck-summary">${isKorean ? summaryKo : summaryEn} (r = ${corrTxt})</div>
          <div class="luck-note lbl" data-en="${noteEn}" data-ko="${noteKo}">${isKorean ? noteKo : noteEn}</div>
          </details>
        </div>
      </div>`;
    attachImageFallback();
  }


  // ===== SVG 차트 - 공통 헬퍼 (Chart Helpers) =====
  function svgEl(tag, attrs) {
    const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const k in attrs) el.setAttribute(k, attrs[k]);
    return el;
  }


  // ===== SVG 차트 - 공격/수비 산점도 (Scatter Plot) =====
  // 각 팀의 "이전 라운드까지의" 누적 경기당 득점/실점을 라운드 순서대로 계산합니다.
  // (마지막 한 경기는 현재 위치이므로 제외하고, 너무 난잡해지지 않도록 직전 3경기까지만 궤적으로 씁니다)
  const TRAIL_MAX_STEPS = 3;

  // 팀마다 구분되는 궤적 색상 팔레트 (leagueData 순서 기준으로 고정 배정)
  const TEAM_TRAIL_COLORS = [
    '#e6194b', '#3cb44b', '#4363d8', '#f58231', '#911eb4',
    '#17b8c7', '#f032e6', '#9acd32', '#fa8072', '#469990',
    '#b19cd9', '#c2872b', '#4a4ae8', '#8a8a8a'
  ];
  function teamTrailColor(idx) { return TEAM_TRAIL_COLORS[idx % TEAM_TRAIL_COLORS.length]; }

  // 팀 로고를 클릭하면 해당 팀의 궤적만 강조 표시 (다시 클릭하면 해제)
  let scatterTeamsCache = null;
  let scatterHighlightIdx = null;
  function toggleScatterHighlight(idx) {
    scatterHighlightIdx = (scatterHighlightIdx === idx) ? null : idx;
    if (scatterTeamsCache) renderScatterPlots(scatterTeamsCache);
  }
  function renderScatterPlots(teams) {
    scatterTeamsCache = teams;
    renderScatterPlot(teams, { svgId: 'scatterSvg', compare: scatterCompareOn });
  }
  // ===== 직전 시즌(25/26)과 비교: 작년 최종 경기당 득점/실점 위치 =====
  let scatterCompareOn = false;
  function prevSeasonScatterPos(team) {
    const lt = leagueData.find(x => x.nameEn === team.nameEn);
    const arch = lt ? archiveNameForTeam(lt) : null;
    if (!arch) return null;
    const finalWeek = ARCHIVE_2526.weeks[ARCHIVE_2526.weeks.length - 1];
    const row = finalWeek.rows.find(r => r.team === arch);
    if (!row || !row.p) return null;
    return { gf: row.f / row.p, ga: row.a / row.p };
  }
  function toggleScatterCompare() {
    scatterCompareOn = !scatterCompareOn;
    const btn = document.getElementById('scatterCompareBtn');
    const note = document.getElementById('scatterCompareNote');
    if (btn) { btn.classList.toggle('active', scatterCompareOn); btn.setAttribute('aria-pressed', scatterCompareOn ? 'true' : 'false'); }
    if (note) note.style.display = scatterCompareOn ? '' : 'none';
    if (scatterTeamsCache) renderScatterPlots(scatterTeamsCache);
  }
  function computeTeamTrailStats(team) {
    const log = team.matchHistory || [];
    if (log.length < 2) return [];
    const trail = [];
    let cumGF = 0, cumGA = 0;
    for (let i = 0; i < log.length - 1; i++) {
      cumGF += log[i].gf;
      cumGA += log[i].ga;
      const played = i + 1;
      trail.push({ gf: cumGF / played, ga: cumGA / played });
    }
    return trail.slice(-TRAIL_MAX_STEPS);
  }

  function renderScatterPlot(teams, opts) {
    opts = opts || {};
    const compareMode = !!opts.compare;             // true: 작년 최종 위치 → 올해 위치 화살표
    const showTrails = opts.trails !== false;       // false: 이전 라운드 궤적은 그리지 않음
    const clipPrefix = opts.idPrefix || 'scatterClip-';
    const svg = document.getElementById(opts.svgId || 'scatterSvg');
    if (!svg) return;
    scatterTeamsCache = teams;
    svg.innerHTML = '';

    const W = 700, H = 520;
    const margin = { top: 16, right: 26, bottom: 56, left: 56 };
    const plotW = W - margin.left - margin.right;
    const plotH = H - margin.top - margin.bottom;

    // 직전 시즌과 비교가 켜져 있으면, 작년 위치도 축 범위에 포함시킵니다.
    const prevPosByTeam = {};
    if (compareMode) {
      teams.forEach(t => { const pp = prevSeasonScatterPos(t); if (pp) prevPosByTeam[t.nameEn] = pp; });
    }
    const prevList = Object.keys(prevPosByTeam).map(k => prevPosByTeam[k]);
    const maxGF = Math.max.apply(null, teams.map(t => t.goalsForPerGame).concat(prevList.map(pp => pp.gf)).concat([0.5]));
    const maxGA = Math.max.apply(null, teams.map(t => t.goalsAgainstPerGame).concat(prevList.map(pp => pp.ga)).concat([0.5]));
    const domainY = Math.ceil(maxGF * 1.2 * 5) / 5;
    const domainX = Math.ceil(maxGA * 1.2 * 5) / 5;

    const avgGF = teams.reduce((s, t) => s + t.goalsForPerGame, 0) / teams.length;
    const avgGA = teams.reduce((s, t) => s + t.goalsAgainstPerGame, 0) / teams.length;

    // X축(실점)은 반전: 실점이 적을수록 오른쪽 → 오른쪽 위가 "강팀"이 되도록
    function xPos(v) { return margin.left + plotW - (v / domainX) * plotW; }
    function yPos(v) { return margin.top + plotH - (v / domainY) * plotH; }

    const avgX = xPos(avgGA);
    const avgY = yPos(avgGF);

    const ct = chartTheme();

    // quadrant background rects
    // (X축이 반전돼 있으므로) 왼쪽 = 실점 많음, 오른쪽 = 실점 적음
    const quads = [
      { x: margin.left, y: margin.top, w: avgX - margin.left, h: avgY - margin.top, fill: ct.quadAttack, labelColor: ct.quadAttackLabel,
        ko: '공격형', en: 'ATTACKING', lx: margin.left + (avgX - margin.left) / 2, ly: margin.top + 18 },
      { x: avgX, y: margin.top, w: margin.left + plotW - avgX, h: avgY - margin.top, fill: ct.quadStrong, labelColor: ct.quadStrongLabel,
        ko: '강팀', en: 'STRONG', lx: avgX + (margin.left + plotW - avgX) / 2, ly: margin.top + 18 },
      { x: margin.left, y: avgY, w: avgX - margin.left, h: margin.top + plotH - avgY, fill: ct.quadWeak, labelColor: ct.quadWeakLabel,
        ko: '약팀', en: 'WEAK', lx: margin.left + (avgX - margin.left) / 2, ly: margin.top + plotH - 10 },
      { x: avgX, y: avgY, w: margin.left + plotW - avgX, h: margin.top + plotH - avgY, fill: ct.quadDefense, labelColor: ct.quadDefenseLabel,
        ko: '수비형', en: 'DEFENSIVE', lx: avgX + (margin.left + plotW - avgX) / 2, ly: margin.top + plotH - 10 }
    ];

    quads.forEach(q => {
      if (q.w <= 0 || q.h <= 0) return;
      svg.appendChild(svgEl('rect', { x: q.x, y: q.y, width: q.w, height: q.h, fill: q.fill }));
    });

    // plot border
    svg.appendChild(svgEl('rect', { x: margin.left, y: margin.top, width: plotW, height: plotH, fill: 'none', stroke: ct.plotBorder, 'stroke-width': 1.5 }));

    // average guide lines
    svg.appendChild(svgEl('line', { x1: avgX, y1: margin.top, x2: avgX, y2: margin.top + plotH, stroke: ct.guideLine, 'stroke-width': 1.4, 'stroke-dasharray': '5,4' }));
    svg.appendChild(svgEl('line', { x1: margin.left, y1: avgY, x2: margin.left + plotW, y2: avgY, stroke: ct.guideLine, 'stroke-width': 1.4, 'stroke-dasharray': '5,4' }));

    // quadrant labels
    quads.forEach(q => {
      if (q.w <= 0 || q.h <= 0) return;
      const t = svgEl('text', { x: q.lx, y: q.ly, 'text-anchor': 'middle', class: 'scatter-quad-label' });
      t.setAttribute('fill', q.labelColor);
      t.textContent = isKorean ? q.ko : q.en;
      svg.appendChild(t);
    });

    // axis ticks
    const stepsX = 5, stepsY = 5;
    for (let i = 0; i <= stepsX; i++) {
      const v = (domainX / stepsX) * i;
      const x = xPos(v);
      svg.appendChild(svgEl('line', { x1: x, y1: margin.top + plotH, x2: x, y2: margin.top + plotH + 5, stroke: ct.tickLine, 'stroke-width': 1 }));
      const t = svgEl('text', { x: x, y: margin.top + plotH + 18, 'text-anchor': 'middle', class: 'scatter-tick-label' });
      t.textContent = v.toFixed(1);
      svg.appendChild(t);
    }
    for (let i = 0; i <= stepsY; i++) {
      const v = (domainY / stepsY) * i;
      const y = yPos(v);
      svg.appendChild(svgEl('line', { x1: margin.left - 5, y1: y, x2: margin.left, y2: y, stroke: ct.tickLine, 'stroke-width': 1 }));
      const t = svgEl('text', { x: margin.left - 9, y: y + 3, 'text-anchor': 'end', class: 'scatter-tick-label' });
      t.textContent = v.toFixed(1);
      svg.appendChild(t);
    }

    // axis titles
    const xTitle = svgEl('text', { x: margin.left + plotW / 2, y: H - 10, 'text-anchor': 'middle', class: 'scatter-axis-label' });
    xTitle.textContent = isKorean ? '경기당 실점 (적을수록 →)' : 'Goals Against / Game (fewer →)';
    svg.appendChild(xTitle);

    const yTitle = svgEl('text', { x: 14, y: margin.top + plotH / 2, 'text-anchor': 'middle', class: 'scatter-axis-label', transform: `rotate(-90 14 ${margin.top + plotH / 2})` });
    yTitle.textContent = isKorean ? '경기당 득점 →' : 'Goals For / Game →';
    svg.appendChild(yTitle);

    // data points
    const points = teams.map((team, idx) => {
      const isMine = team.nameEn === 'Chizumulu United FC' || team.nameKo === '치주물루 유나이티드 FC';
      let ringColor;
      if (team.goalsAgainstPerGame <= avgGA && team.goalsForPerGame > avgGF) ringColor = '#c99a2e';
      else if (team.goalsAgainstPerGame > avgGA && team.goalsForPerGame > avgGF) ringColor = '#079696';
      else if (team.goalsAgainstPerGame <= avgGA && team.goalsForPerGame <= avgGF) ringColor = '#033990';
      else ringColor = '#c0392b';

      const shortName = (isKorean ? team.nameKo : team.nameEn).split(' ')[0];
      const labelText = isMine ? '★ ' + shortName : shortName;
      const charW = isKorean ? 10.5 : 6.3;
      const labelW = labelText.length * charW + 4;

      return {
        team, idx, isMine, ringColor, labelText, labelW, labelH: 12,
        trailColor: teamTrailColor(idx),
        r: isMine ? 12 : 10,
        cx: xPos(team.goalsAgainstPerGame),
        cy: yPos(team.goalsForPerGame)
      };
    });

    // separate dots that sit too close together (near-duplicate stats)
    for (let iter = 0; iter < 120; iter++) {
      let moved = false;
      for (let i = 0; i < points.length; i++) {
        for (let j = i + 1; j < points.length; j++) {
          const a = points[i], b = points[j];
          let dx = b.cx - a.cx, dy = b.cy - a.cy;
          let dist = Math.sqrt(dx * dx + dy * dy);
          const minDist = a.r + b.r + 4;
          if (dist < minDist) {
            moved = true;
            if (dist < 0.01) { dx = 0.6; dy = 0.6; dist = Math.sqrt(dx * dx + dy * dy); }
            const push = (minDist - dist) / 2 + 0.3;
            const ux = dx / dist, uy = dy / dist;
            a.cx -= ux * push; a.cy -= uy * push;
            b.cx += ux * push; b.cy += uy * push;
          }
        }
      }
      if (!moved) break;
    }

    // 실점이 적은 팀이 이제 오른쪽 끝에 몰리므로, 라벨이 차트 밖으로 넘칠 것 같으면 점의 왼쪽에 둡니다.
    const labelRightLimit = W - 6;
    points.forEach(p => {
      p.labelLeft = (p.cx + p.r + 5 + p.labelW) > labelRightLimit;
      p.lx = p.labelLeft ? p.cx - p.r - 5 : p.cx + p.r + 5;
      p.ly = p.cy + 3.5;
    });

    // simple iterative label declutter (push apart overlapping label boxes)
    for (let iter = 0; iter < 80; iter++) {
      let moved = false;
      for (let i = 0; i < points.length; i++) {
        for (let j = i + 1; j < points.length; j++) {
          const a = points[i], b = points[j];
          const ax1 = a.labelLeft ? a.lx - a.labelW : a.lx - 2, ax2 = a.labelLeft ? a.lx + 2 : a.lx + a.labelW, ay1 = a.ly - 9, ay2 = a.ly + 3;
          const bx1 = b.labelLeft ? b.lx - b.labelW : b.lx - 2, bx2 = b.labelLeft ? b.lx + 2 : b.lx + b.labelW, by1 = b.ly - 9, by2 = b.ly + 3;
          const overlapX = Math.min(ax2, bx2) - Math.max(ax1, bx1);
          const overlapY = Math.min(ay2, by2) - Math.max(ay1, by1);
          if (overlapX > 0 && overlapY > 0) {
            moved = true;
            const push = Math.min(overlapY, 6) / 2 + 0.4;
            if (a.ly <= b.ly) { a.ly -= push; b.ly += push; }
            else { a.ly += push; b.ly -= push; }
          }
        }
      }
      if (!moved) break;
    }

    const defs = svgEl('defs', {});
    svg.appendChild(defs);

    // 태풍 경로처럼: 이전 라운드까지의 위치를 흐린 점 + 옅은 선으로 먼저 그려서
    // 실제 팀 로고/현재 위치 마커보다 아래(뒤)에 깔리도록 합니다.
    const trailGroup = svgEl('g', { class: 'scatter-trail-group' });
    svg.appendChild(trailGroup);
    // 강조된 팀이 있으면 그 팀의 궤적을 맨 마지막에 그려서 다른 궤적 위로 올라오게 합니다.
    const trailOrder = scatterHighlightIdx === null
      ? points
      : points.slice().sort((a, b) => (a.idx === scatterHighlightIdx ? 1 : 0) - (b.idx === scatterHighlightIdx ? 1 : 0));
    trailOrder.forEach(p => {
      const trailStats = showTrails ? computeTeamTrailStats(p.team) : [];
      if (!trailStats.length) return;
      const isSelected = scatterHighlightIdx === p.idx;
      const isDimmed = scatterHighlightIdx !== null && !isSelected;
      const lineW = isSelected ? 3 : 1.5;
      const dotR = isSelected ? 4.2 : 3.2;
      const opacityMul = isDimmed ? 0.22 : 1;
      const opacityBoost = isSelected ? 0.28 : 0;

      const trailPts = trailStats.map(pt => ({ cx: xPos(pt.ga), cy: yPos(pt.gf) }));
      trailPts.push({ cx: p.cx, cy: p.cy }); // 현재 위치로 이어붙여서 궤적을 완성
      const n = trailPts.length;

      for (let i = 0; i < n - 1; i++) {
        const t = (i + 1) / n; // 0(과거)~1(현재 직전)
        trailGroup.appendChild(svgEl('line', {
          x1: trailPts[i].cx.toFixed(1), y1: trailPts[i].cy.toFixed(1),
          x2: trailPts[i + 1].cx.toFixed(1), y2: trailPts[i + 1].cy.toFixed(1),
          stroke: p.trailColor, 'stroke-width': lineW, 'stroke-linecap': 'round',
          opacity: (Math.min(1, 0.1 + t * 0.32 + opacityBoost) * opacityMul).toFixed(2)
        }));
      }
      trailPts.slice(0, -1).forEach((pt, i) => {
        const t = (i + 1) / n;
        trailGroup.appendChild(svgEl('circle', {
          cx: pt.cx.toFixed(1), cy: pt.cy.toFixed(1), r: dotR,
          fill: p.trailColor, opacity: (Math.min(1, 0.16 + t * 0.34 + opacityBoost) * opacityMul).toFixed(2)
        }));
      });
    });

    // ===== 시즌 간 이동: 작년 최종 위치(흐린 점) → 올해 현재 위치(화살표) =====
    // 로고 마커보다 아래에 깔리도록 궤적 그룹 다음, 마커 이전에 그립니다.
    if (compareMode) {
      const cmpGroup = svgEl('g', { class: 'scatter-compare-group' });
      svg.appendChild(cmpGroup);
      points.forEach(p => {
        const pp = prevPosByTeam[p.team.nameEn];
        if (!pp) return;
        const isSelected = scatterHighlightIdx === p.idx;
        const isDimmed = scatterHighlightIdx !== null && !isSelected;
        const mul = isDimmed ? 0.25 : 1;
        const px = xPos(pp.ga), py = yPos(pp.gf);
        const dx = p.cx - px, dy = p.cy - py;
        const dist = Math.sqrt(dx * dx + dy * dy);
        const g = svgEl('g', { opacity: mul });
        const name = isKorean ? p.team.nameKo : p.team.nameEn;
        const tip = svgEl('title', {});
        tip.textContent = isKorean
          ? `${name} · 작년 득점 ${pp.gf.toFixed(2)} / 실점 ${pp.ga.toFixed(2)} → 올해 득점 ${p.team.goalsForPerGame.toFixed(2)} / 실점 ${p.team.goalsAgainstPerGame.toFixed(2)}`
          : `${name} · last season GF ${pp.gf.toFixed(2)} / GA ${pp.ga.toFixed(2)} → now GF ${p.team.goalsForPerGame.toFixed(2)} / GA ${p.team.goalsAgainstPerGame.toFixed(2)}`;
        g.appendChild(tip);
        if (dist > p.r + 8) {
          const ux = dx / dist, uy = dy / dist;
          const ex = p.cx - ux * (p.r + 3), ey = p.cy - uy * (p.r + 3);
          const sx = px + ux * 6, sy = py + uy * 6;
          g.appendChild(svgEl('line', { x1: sx.toFixed(1), y1: sy.toFixed(1), x2: ex.toFixed(1), y2: ey.toFixed(1), stroke: p.trailColor, 'stroke-width': isSelected ? 2.6 : 1.8, 'stroke-dasharray': '5,3', 'stroke-linecap': 'round', opacity: 0.75 }));
          const hl = 8, hw = 4.5; // 화살촉 길이/폭
          const bx = ex - ux * hl, by = ey - uy * hl;
          g.appendChild(svgEl('polygon', { points: `${ex.toFixed(1)},${ey.toFixed(1)} ${(bx - uy * hw).toFixed(1)},${(by + ux * hw).toFixed(1)} ${(bx + uy * hw).toFixed(1)},${(by - ux * hw).toFixed(1)}`, fill: p.trailColor, opacity: 0.85 }));
        }
        g.appendChild(svgEl('circle', { cx: px.toFixed(1), cy: py.toFixed(1), r: 6, fill: p.trailColor, 'fill-opacity': 0.22, stroke: p.trailColor, 'stroke-width': 1.4, 'stroke-dasharray': '2,2' }));
        const shortName = (isKorean ? p.team.nameKo : p.team.nameEn).split(' ')[0];
        const lbl = svgEl('text', { x: (px + 9).toFixed(1), y: (py + 3).toFixed(1), class: 'scatter-prev-label', fill: p.trailColor });
        lbl.textContent = shortName + ' 25/26';
        g.appendChild(lbl);
        cmpGroup.appendChild(g);
      });
    }

    // 강조된 팀의 마커를 맨 나중에 그려서 다른 마커 위로 올라오게 합니다.
    const markerOrder = scatterHighlightIdx === null
      ? points
      : points.slice().sort((a, b) => (a.idx === scatterHighlightIdx ? 1 : 0) - (b.idx === scatterHighlightIdx ? 1 : 0));

    markerOrder.forEach(p => {
      const isSelected = scatterHighlightIdx === p.idx;
      const isDimmed = scatterHighlightIdx !== null && !isSelected;

      const g = svgEl('g', { class: 'scatter-marker-group', opacity: isDimmed ? '0.35' : '1' });
      g.style.cursor = 'pointer';
      const clipId = clipPrefix + p.idx;

      const clipPath = svgEl('clipPath', { id: clipId });
      clipPath.appendChild(svgEl('circle', { cx: p.cx, cy: p.cy, r: p.r - 1.5 }));
      defs.appendChild(clipPath);

      // selected 팀 강조용 헤일로
      if (isSelected) {
        g.appendChild(svgEl('circle', {
          cx: p.cx, cy: p.cy, r: p.r + 4.5, fill: 'none',
          stroke: p.trailColor, 'stroke-width': 2.5, opacity: '0.55'
        }));
      }

      // white backdrop behind logo (covers transparent-background logos)
      g.appendChild(svgEl('circle', { cx: p.cx, cy: p.cy, r: p.r - 1.5, fill: '#fff' }));

      const img = svgEl('image', {
        x: p.cx - p.r + 1.5, y: p.cy - p.r + 1.5, width: (p.r - 1.5) * 2, height: (p.r - 1.5) * 2,
        'clip-path': `url(#${clipId})`, preserveAspectRatio: 'xMidYMid slice'
      });
      img.setAttributeNS('http://www.w3.org/1999/xlink', 'href', p.team.logoSrc);
      img.setAttribute('href', p.team.logoSrc);

      img.addEventListener('error', function handleErr() {
        img.removeEventListener('error', handleErr);
        const cleanName = (p.team.nameEn || 'Team').replace(/\s+FC$/i, '').replace(/\s+Academy$/i, '').trim();
        const initials = cleanName.split(' ').map(w => w[0]).join('').substring(0, 3).toUpperCase();
        const fallback = `https://placehold.co/40x40/033990/FFFFFF?text=${initials}`;
        img.setAttributeNS('http://www.w3.org/1999/xlink', 'href', fallback);
        img.setAttribute('href', fallback);
      });

      const ring = svgEl('circle', {
        cx: p.cx, cy: p.cy, r: p.r - 1, fill: 'none',
        stroke: isSelected ? p.trailColor : p.ringColor, 'stroke-width': isSelected ? 3.5 : (p.isMine ? 3 : 2)
      });

      const title = svgEl('title', {});
      const name = isKorean ? p.team.nameKo : p.team.nameEn;
      title.textContent = `${name} · ${isKorean ? '경기당 득점' : 'GF/g'}: ${p.team.goalsForPerGame.toFixed(2)}, ${isKorean ? '경기당 실점' : 'GA/g'}: ${p.team.goalsAgainstPerGame.toFixed(2)}` +
        (compareMode ? (isKorean ? ' (클릭해서 강조)' : ' (click to highlight)') : (isKorean ? ' (클릭해서 궤적 강조)' : ' (click to highlight trail)'));

      g.appendChild(img);
      g.appendChild(ring);
      g.appendChild(title);
      g.addEventListener('click', () => toggleScatterHighlight(p.idx));
      svg.appendChild(g);

      const labelHomeX = p.labelLeft ? p.cx - p.r - 5 : p.cx + p.r + 5;
      if (Math.abs(p.ly - (p.cy + 3.5)) > 4 || Math.abs(p.lx - labelHomeX) > 4) {
        svg.appendChild(svgEl('line', {
          x1: p.labelLeft ? p.cx - p.r : p.cx + p.r, y1: p.cy, x2: p.labelLeft ? p.lx + 2 : p.lx - 2, y2: p.ly - 3,
          stroke: ct.guideLine, 'stroke-width': 0.8
        }));
      }

      const label = svgEl('text', {
        x: p.lx, y: p.ly,
        'text-anchor': p.labelLeft ? 'end' : 'start',
        class: p.isMine ? 'scatter-dot-label-mine' : 'scatter-dot-label',
        opacity: isDimmed ? '0.4' : '1'
      });
      label.textContent = p.labelText;
      svg.appendChild(label);
    });
  }

  // ===== 구단 위치 (Club Venues Map — Leaflet / OpenStreetMap) =====
  let venueLeafletMap = null;
  let venueMarkersByIdx = {};
  let venueLeafletMapLarge = null;
  let venueMarkersByIdxLarge = {};
  // 구장 목록에서 누른 구장의 이동 경로(치주물루 → 배 → 은카타베이 항구 → 도로 → 구장)를 지도에 겹쳐 그립니다.
  // activeVenueRouteIdx: 지금 경로를 보여주는 구장의 idx(문자열), null이면 경로 없음
  // venueRouteLayers: 지도 인스턴스별로 그린 레이어/범례 컨트롤 보관 { top: {...}, large: {...} }
  let activeVenueRouteIdx = null;
  const venueRouteLayers = { top: null, large: null };
  // 구단 위치 목록 정렬 기준: 'name'(이름순) | 'straight'(직선거리순) | 'road'(육로거리순) | 'time'(소요시간순)
  let venueSortMode = 'name';

  // 두 좌표 간 직선거리 (Haversine, km 단위)
  function haversineDistanceKm(lat1, lng1, lat2, lng2) {
    const R = 6371;
    const toRad = deg => deg * Math.PI / 180;
    const dLat = toRad(lat2 - lat1);
    const dLng = toRad(lng2 - lng1);
    const a = Math.sin(dLat / 2) ** 2 +
      Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  function getHomeVenue() {
    const mineTeam = leagueData.find(t => t.nameEn === 'Chizumulu United FC');
    return (mineTeam && mineTeam.venue) ? mineTeam.venue : null;
  }

  function formatDistanceLabel(team, homeVenue, isMine) {
    if (isMine) return isKorean ? '홈' : 'Home';
    if (!homeVenue || !team.venue) return '';
    const km = haversineDistanceKm(homeVenue.lat, homeVenue.lng, team.venue.lat, team.venue.lng);
    return `${Math.round(km).toLocaleString()}km`;
  }

  // ===== 실제 이동 경로 (치주물루 → 배 → 은카타베이 항구 → 도로 → 구장) =====
  // venue-routes.js(scripts/fetch-venue-routes.js가 생성)의 venueRoutes를 읽습니다.
  // 파일이 없거나 해당 구장 값이 없으면 null을 돌려주고, 화면에는 기존 직선거리만 표시됩니다.
  // - 도로 거리/시간은 은카타베이 항구 기준(OSRM 최단시간 경로 = 간선도로 우선)
  // - 총 소요시간 = 배편(boatHours) + 도로 소요시간 × roadTimeFactor (비포장 도로 보정)
  function formatHoursFromMin(min) {
    const h = Math.round(min / 30) / 2; // 0.5시간 단위 반올림
    return String(h);
  }

  // 분 단위 범위(lo~hi)를 "10~15분" 또는 "1.5~2시간"처럼 읽기 쉽게 만듭니다.
  // 상한이 60분 미만이면 5분 단위 '분', 아니면 0.5시간 단위 '시간'으로 표시합니다.
  function formatDurationRange(loMin, hiMin) {
    if (hiMin < 60) {
      const a = Math.max(5, Math.round(loMin / 5) * 5), b = Math.max(5, Math.round(hiMin / 5) * 5);
      const r = a === b ? String(a) : `${a}~${b}`;
      return isKorean ? `${r}분` : `${r} min`;
    }
    const a = Math.max(0.5, Math.round(loMin / 30) / 2), b = Math.round(hiMin / 30) / 2;
    const r = a === b ? String(a) : `${a}~${b}`;
    return isKorean ? `${r}시간` : `${r} h`;
  }

  function getVenueRouteInfo(venue) {
    if (typeof venueRoutes === 'undefined' || !venueRoutes || !venueRoutes.routes || !venue) return null;
    const r = venueRoutes.routes[venue.lat.toFixed(5) + ',' + venue.lng.toFixed(5)];
    if (!r) return null;
    const boat = venueRoutes.boatHours || [4, 6];
    const f = venueRoutes.roadTimeFactor || [1.2, 1.5];
    // 현지에서 확인한 실제 육로 소요시간(realMin: [최소, 최대] 분)이 있으면 그 값을 우선 쓰고,
    // 없으면 OSRM 시간 × 보정계수 범위를 씁니다.
    const hasReal = Array.isArray(r.realMin) && r.realMin.length === 2;
    const roadLo = hasReal ? r.realMin[0] : r.roadMin * f[0];
    const roadHi = hasReal ? r.realMin[1] : r.roadMin * f[1];
    const lowMin = boat[0] * 60 + roadLo;
    const highMin = boat[1] * 60 + roadHi;
    const lo = formatHoursFromMin(lowMin), hi = formatHoursFromMin(highMin);
    const range = lo === hi ? lo : `${lo}~${hi}`;
    const roadKm = Math.round(r.roadKm).toLocaleString();
    return {
      roadKm,
      roadKmNum: r.roadKm,           // 정렬용 숫자 값
      totalMinLow: lowMin,           // 정렬용(소요시간 하한/상한, 분)
      totalMinHigh: highMin,
      boatTime: formatDurationRange(boat[0] * 60, boat[1] * 60),
      roadTime: formatDurationRange(roadLo, roadHi),
      totalTime: isKorean ? `약 ${range}시간` : `~${range} h`,
      roadText: isKorean ? `항구에서 도로 ${roadKm}km` : `${roadKm} km by road from port`,
      portName: isKorean ? '은카타베이 항구' : 'Nkhata Bay Port'
    };
  }

  function renderVenuesView() {
    renderVenuesList();
    applyVenueMode();
  }

  // 구단 위치 화면 상단 토글: 'map'(지도+구장 목록) / 'travel'(원정거리 분석·구단별 표)
  let venueViewMode = 'map';
  function applyVenueMode() {
    const mapPane = document.getElementById('venueModeMap');
    const travelPane = document.getElementById('venueModeTravel');
    if (!mapPane || !travelPane) return;
    mapPane.style.display = venueViewMode === 'map' ? '' : 'none';
    travelPane.style.display = venueViewMode === 'travel' ? '' : 'none';
    document.querySelectorAll('.venue-mode-btn').forEach(btn => {
      const on = btn.dataset.mode === venueViewMode;
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    // 숨겨져 있던 지도는 다시 보일 때 크기를 다시 계산해야 타일이 깨지지 않습니다
    if (venueViewMode === 'map') renderVenueLeafletMap();
    else renderTravelImpactCard();
  }
  function setVenueMode(mode) {
    venueViewMode = mode === 'travel' ? 'travel' : 'map';
    applyVenueMode();
  }

  // ===== 원정거리 × 성적 분석 카드 (travel-analysis.js / venue-matrix.js) =====
  // roundsData·scheduledRounds 에 스코어가 채워진 경기는 새로고침만 하면 자동으로 반영됩니다.
  // 구장은 getTeamVenue(팀, 라운드)로 찾기 때문에 구장 변경 이력(venueHistory)도 그대로 따라갑니다.
  function renderTravelImpactCard() {
    const wrap = document.getElementById('travelImpactWrap');
    if (!wrap) return;
    if (typeof TravelAnalysis === 'undefined' || typeof venueMatrix === 'undefined' || typeof venueRoutes === 'undefined') {
      loadFeaturePanel(wrap, () => Promise.all([
        loadFeatureScript('travel-analysis.js', 'travelAnalysis', () => typeof TravelAnalysis !== 'undefined'),
        loadFeatureScript('venue-matrix.js', 'venueMatrix', () => typeof venueMatrix !== 'undefined'),
        loadVenueRoutes()
      ]), () => {
        if (currentView === 'venues' && venueViewMode === 'travel') renderTravelImpactCard();
      }, renderTravelImpactCard);
      return;
    }
    const prevMore = wrap.querySelector('.ti-more');
    const wasOpen = !!(prevMore && prevMore.open);
    const showTrips = !!wrap.querySelector('.ux-all-trips[open]');
    // 분석에서만 "전 경기를 현재 홈구장(leagueData.venue)에서 치른 것"으로 가정할 팀 목록입니다.
    // (data.js 의 venueHistory 는 그대로 두므로 달력·지도·구단 위치 목록에는 영향이 없습니다.)
    // 가정을 없애려면 아래 배열을 비우세요 → data.js 의 구장 변경 이력을 그대로 따릅니다.
    const TRAVEL_CURRENT_VENUE_ONLY = ["M'mbelwa Warriors FC"];
    const travelVenueOf = (nameEn, weekNum) => {
      if (TRAVEL_CURRENT_VENUE_ONLY.indexOf(nameEn) >= 0) {
        const t = leagueData.find(x => x.nameEn === nameEn);
        if (t && t.venue) return t.venue;
      }
      return getTeamVenue(nameEn, weekNum);
    };
    const assumedTeams = TRAVEL_CURRENT_VENUE_ONLY
      .map(en => leagueData.find(x => x.nameEn === en))
      .filter(t => t && Array.isArray(t.venueHistory) && t.venueHistory.length)
      .map(t => ({ name: isKorean ? t.nameKo.replace(/\s*FC\s*$/i, '') : t.nameEn.replace(/\s*FC\s*$/i, ''), venue: isKorean ? t.venue.nameKo : t.venue.nameEn }));
    const travelOpts = {
      roundsData: roundsData,
      scheduledRounds: typeof scheduledRounds !== 'undefined' ? scheduledRounds : null,
      getTeamVenue: travelVenueOf,
      matrix: venueMatrix,
      venueRoutes: typeof venueRoutes !== 'undefined' ? venueRoutes : null
    };
    let analysisCard = '';
    try {
      const res = TravelAnalysis.compute(travelOpts);
      const body = TravelAnalysis.render(res, { isKorean: isKorean, theme: chartTheme(), open: wasOpen, assumed: assumedTeams });
      analysisCard =
        '<div class="scatter-card ti-card">' +
          '<div class="stats-title"><span>' + (isKorean ? '원정거리 × 성적 분석' : 'Away Distance × Results') + '</span></div>' +
          '<div class="ti-body">' + body + '</div>' +
        '</div>';
    } catch (e) {
      console.warn('원정거리 분석 계산 중 오류:', e);
    }
    // 분석 카드 바로 아래: 구단별 원정거리 정보 표
    let clubCard = '';
    try {
      const clubRes = TravelAnalysis.computeClubs(Object.assign({ teams: leagueData }, travelOpts));
      if (clubRes) {
        const clubBody = TravelAnalysis.renderClubs(clubRes, { isKorean: isKorean, assumed: assumedTeams });
        clubCard =
          '<div class="scatter-card ti-card ti-club-card">' +
            '<div class="stats-title"><span>' + (isKorean ? '구단별 원정거리 정보' : 'Away Travel by Club') + '</span></div>' +
            '<div class="ti-body">' + clubBody + '</div>' +
          '</div>';
      }
    } catch (e) {
      console.warn('구단별 원정거리 표 계산 중 오류:', e);
    }
    wrap.innerHTML = analysisCard + clubCard;
    const trips = wrap.querySelector('.ux-all-trips');
    if (trips) trips.open = showTrips;
  }

  // leagueData(팀별 현재 홈구장)에 extraVenues(구단 위치 화면에만 추가로 보여줄 보조 구장)를 합쳐서
  // 지도/목록에서 공통으로 쓸 엔트리 목록을 만듭니다. idx는 마커·목록 매칭용 고유 키입니다.
  // - leagueData 항목: idx가 leagueData 배열의 숫자 인덱스 (기존 동작 그대로 유지)
  // - extraVenues 항목: idx가 "extra-N" 형태의 문자열 (leagueData 인덱스와 절대 겹치지 않음)
  function getVenueEntries() {
    const entries = [];
    leagueData.forEach((team, idx) => {
      if (!team.venue || typeof team.venue.lat !== 'number' || typeof team.venue.lng !== 'number') return;
      entries.push({
        idx, nameKo: team.nameKo, nameEn: team.nameEn, logoSrc: team.logoSrc,
        venue: team.venue, isMine: team.nameEn === 'Chizumulu United FC'
      });
    });
    if (Array.isArray(typeof extraVenues !== 'undefined' ? extraVenues : null)) {
      extraVenues.forEach((extra, i) => {
        if (!extra.venue || typeof extra.venue.lat !== 'number' || typeof extra.venue.lng !== 'number') return;
        const refTeam = leagueData.find(t => t.nameEn === extra.refNameEn);
        if (!refTeam) return;
        entries.push({
          idx: `extra-${i}`, nameKo: refTeam.nameKo, nameEn: refTeam.nameEn, logoSrc: refTeam.logoSrc,
          venue: extra.venue, isMine: refTeam.nameEn === 'Chizumulu United FC', isExtra: true
        });
      });
    }
    // 한 팀의 구장이 2곳 이상이면, leagueData의 venue(=현재 홈구장)에 "현구장" 표시(isCurrent)를 붙입니다.
    const venueCount = {};
    entries.forEach(e => { venueCount[e.nameEn] = (venueCount[e.nameEn] || 0) + 1; });
    entries.forEach(e => { e.isCurrent = venueCount[e.nameEn] > 1 && !e.isExtra; });
    return entries;
  }

  // 마커 구성 로직을 map 인스턴스별로 공유합니다 (기본 지도 / 확대보기 모달 지도 공용)
  function populateVenueMap(mapInstance, markerStore) {
    const teams = getVenueEntries();
    if (teams.length === 0) return;

    const homeVenue = getHomeVenue();

    // 기존 마커 정리 후 다시 그리기 (언어 전환 시 팝업 텍스트 갱신 목적)
    Object.values(markerStore).forEach(m => mapInstance.removeLayer(m));
    Object.keys(markerStore).forEach(k => delete markerStore[k]);

    const bounds = [];
    teams.forEach(team => {
      const idx = team.idx;
      const isMine = team.isMine;
      const teamName = isKorean ? team.nameKo : team.nameEn;
      const venueName = isKorean ? team.venue.nameKo : team.venue.nameEn;
      const distLabel = formatDistanceLabel(team, homeVenue, isMine);
      const shortTeamName = isKorean ? team.nameKo.split(' ')[0] : team.nameEn.split(' ')[0];

      const icon = L.divIcon({
        className: 'venue-leaflet-icon' + (isMine ? ' venue-leaflet-icon-mine' : ''),
        html: `<div class="venue-pin-wrap">` +
          `<div class="venue-pin"><img src="${team.logoSrc}" alt="" onerror="this.style.display='none';this.parentNode.classList.add('venue-pin-noimg')"></div>` +
          `<div class="venue-pin-name${isMine ? ' venue-pin-name-mine' : ''}">${shortTeamName}</div>` +
          (team.isCurrent ? `<div class="venue-current-tag">${isKorean ? '현구장' : 'Current'}</div>` : '') +
          `</div>`,
        iconSize: [64, 54],
        iconAnchor: [32, 17],
        popupAnchor: [0, -20]
      });

      const marker = L.marker([team.venue.lat, team.venue.lng], { icon }).addTo(mapInstance);
      const routeInfo = (!isMine) ? getVenueRouteInfo(team.venue) : null;
      const distPopupLine = (!isMine && homeVenue)
        ? `<br><span class="venue-popup-distance">${isKorean ? '치주물루로부터 직선 ' : 'From Chizumulu (straight line): '}${distLabel}</span>` +
          (routeInfo
            ? `<br><span class="venue-popup-route">${isKorean ? '실제 이동: 배 → ' : 'Actual trip: boat → '}${routeInfo.portName}${isKorean ? ' → 도로 ' : ' → road '}${routeInfo.roadKm}km<br>${isKorean ? '총 ' : 'Total '}<strong>${routeInfo.totalTime}</strong><br>${isKorean ? '배 ' : 'Boat '}${routeInfo.boatTime} · ${isKorean ? '육로 ' : 'Road '}${routeInfo.roadTime}</span>`
            : '')
        : '';
      marker.bindPopup(
        `<div class="venue-popup"><strong>${teamName}</strong><br>${venueName}${team.isCurrent ? ` <span class="venue-current-tag venue-current-tag-inline">${isKorean ? '현구장' : 'Current'}</span>` : ''}<br>` +
        `<span class="venue-popup-coords">${team.venue.lat.toFixed(5)}, ${team.venue.lng.toFixed(5)}</span>${distPopupLine}</div>`
      );
      marker.on('click', () => highlightVenueMarker(idx, 'map', markerStore, mapInstance));
      markerStore[idx] = marker;
      bounds.push([team.venue.lat, team.venue.lng]);
    });

    if (bounds.length > 0) {
      mapInstance.fitBounds(bounds, { padding: [32, 32], maxZoom: 12 });
    }
  }

  let venueMapAssetsReady = false;
  function loadVenueMapAssets() {
    const leaflet = 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.';
    return Promise.all([
      loadOptionalAsset(leaflet + 'css', null, true),
      loadOptionalAsset(leaflet + 'js', () => typeof L !== 'undefined'),
      loadVenueRoutes()
    ]).then(() => { venueMapAssetsReady = true; });
  }

  function renderVenueLeafletMap() {
    const mapEl = document.getElementById('venueLeafletMap');
    if (!mapEl) return;
    if (!venueMapAssetsReady) {
      loadFeaturePanel(mapEl, loadVenueMapAssets, () => {
        if (currentView !== 'venues' || venueViewMode !== 'map') return;
        renderVenuesList();
        renderVenueLeafletMap();
      }, renderVenueLeafletMap);
      return;
    }

    if (!venueLeafletMap) {
      venueLeafletMap = L.map('venueLeafletMap', { scrollWheelZoom: false });
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 18,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>'
      }).addTo(venueLeafletMap);
    }

    populateVenueMap(venueLeafletMap, venueMarkersByIdx);
    redrawActiveVenueRoute();

    // 탭이 숨겨진 상태에서 초기화됐을 수 있으므로, 보여진 뒤 크기를 다시 계산
    setTimeout(() => { if (venueLeafletMap) venueLeafletMap.invalidateSize(); }, 60);
  }

  // ===== 구단 위치 지도 크게 보기 모달 =====
  function renderVenueLeafletMapLarge() {
    const mapEl = document.getElementById('venueLeafletMapLarge');
    if (!mapEl) return;
    if (!venueMapAssetsReady) {
      loadFeaturePanel(mapEl, loadVenueMapAssets, () => {
        if (document.getElementById('venueMapModal').style.display === 'flex') renderVenueLeafletMapLarge();
      }, renderVenueLeafletMapLarge);
      return;
    }

    if (!venueLeafletMapLarge) {
      venueLeafletMapLarge = L.map('venueLeafletMapLarge', { scrollWheelZoom: true });
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 18,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>'
      }).addTo(venueLeafletMapLarge);
    }

    populateVenueMap(venueLeafletMapLarge, venueMarkersByIdxLarge);
    // 보고 있던 경로가 있으면 크게 보기 지도에도 같이 그림 (크기가 확정된 뒤 openVenueMapModal에서 맞춤)
    const activeEntry = activeVenueRouteIdx !== null ? getVenueEntryByIdx(activeVenueRouteIdx) : null;
    if (activeEntry) drawVenueRouteOn('large', venueLeafletMapLarge, activeEntry, false);
    setTimeout(() => {
      venueLeafletMapLarge.invalidateSize();
      fitVenueRouteOn('large');
    }, 80);
  }

  function openVenueMapModal() {
    const modal = document.getElementById('venueMapModal');
    if (!modal) return;
    showModalAnimated(modal);
    renderVenueLeafletMapLarge();
  }

  function closeVenueMapModal() {
    const modal = document.getElementById('venueMapModal');
    if (modal) closeModalAnimated(modal);
  }

  // ===== 구장 이동 경로 표시 =====
  // venue-routes.js 의 line(polyline 압축 문자열, 정밀도 5)을 [위도, 경도] 배열로 풉니다.
  function decodeRoutePolyline(str) {
    const pts = [];
    let i = 0, lat = 0, lng = 0;
    while (i < str.length) {
      let b, shift = 0, result = 0;
      do { b = str.charCodeAt(i++) - 63; result |= (b & 0x1f) << shift; shift += 5; } while (b >= 0x20);
      lat += (result & 1) ? ~(result >> 1) : (result >> 1);
      shift = 0; result = 0;
      do { b = str.charCodeAt(i++) - 63; result |= (b & 0x1f) << shift; shift += 5; } while (b >= 0x20);
      lng += (result & 1) ? ~(result >> 1) : (result >> 1);
      pts.push([lat / 1e5, lng / 1e5]);
    }
    return pts;
  }

  function clearVenueRouteOn(slot) {
    const st = venueRouteLayers[slot];
    if (!st) return;
    if (st.map) {
      if (st.group) st.map.removeLayer(st.group);
      if (st.ctrl) st.map.removeControl(st.ctrl);
    }
    venueRouteLayers[slot] = null;
  }

  // 한 지도(top: 기본 지도 / large: 크게 보기 모달)에 경로를 그립니다. fit=true면 경로 전체가 보이게 지도를 맞춥니다.
  function drawVenueRouteOn(slot, mapInstance, entry, fit) {
    clearVenueRouteOn(slot);
    const home = getHomeVenue();
    if (!mapInstance || !home || !entry || !entry.venue || entry.isMine) return;

    const rd = (typeof venueRoutes !== 'undefined' && venueRoutes && venueRoutes.routes)
      ? venueRoutes.routes[entry.venue.lat.toFixed(5) + ',' + entry.venue.lng.toFixed(5)] : null;
    const port = (typeof venueRoutes !== 'undefined' && venueRoutes && venueRoutes.port) ? venueRoutes.port : null;
    const info = getVenueRouteInfo(entry.venue);
    const group = L.layerGroup();
    const allPts = [[home.lat, home.lng], [entry.venue.lat, entry.venue.lng]];
    let legendKind = 'straight';

    if (rd && port) {
      // 1) 배편: 치주물루 → 은카타베이 항구 (점선)
      const boatPts = [[home.lat, home.lng], [port.lat, port.lng]];
      L.polyline(boatPts, { color: '#ffffff', weight: 7, opacity: 0.85, lineCap: 'round', interactive: false }).addTo(group);
      L.polyline(boatPts, { color: '#1f6fb2', weight: 3.5, opacity: 0.95, dashArray: '2 9', lineCap: 'round' })
        .bindTooltip(info ? (isKorean ? `배편 ${info.boatTime}` : `Boat ${info.boatTime}`) : (isKorean ? '배편' : 'Boat'), { sticky: true, className: 'venue-route-tip' })
        .addTo(group);
      allPts.push([port.lat, port.lng]);

      // 2) 육로: 항구 → 구장 (실선, 도로 경로선이 있으면 그 모양대로)
      let roadPts;
      if (rd.line) {
        roadPts = [[port.lat, port.lng]].concat(decodeRoutePolyline(rd.line), [[entry.venue.lat, entry.venue.lng]]);
        legendKind = 'road';
      } else {
        roadPts = [[port.lat, port.lng], [entry.venue.lat, entry.venue.lng]];
        legendKind = 'roadStraight';   // 경로선 데이터 없음 → 직선으로 대체 (fetch-venue-routes.js 다시 실행하면 해결)
      }
      L.polyline(roadPts, { color: '#ffffff', weight: 8, opacity: 0.85, lineJoin: 'round', interactive: false }).addTo(group);
      L.polyline(roadPts, {
        color: legendKind === 'road' ? '#0f8a8a' : '#6b8f8f', weight: 4.5, opacity: 0.95, lineJoin: 'round',
        dashArray: legendKind === 'road' ? null : '8 8'
      }).bindTooltip(info ? (isKorean ? `육로 ${info.roadKm}km · ${info.roadTime}` : `Road ${info.roadKm} km · ${info.roadTime}`) : (isKorean ? '육로' : 'Road'), { sticky: true, className: 'venue-route-tip' })
        .addTo(group);
      if (legendKind === 'road') roadPts.forEach(pt => allPts.push(pt));

      // 항구 지점 표시
      L.circleMarker([port.lat, port.lng], { radius: 6, color: '#fff', weight: 2, fillColor: '#1f6fb2', fillOpacity: 1 })
        .bindTooltip(isKorean ? port.nameKo : port.nameEn, { permanent: true, direction: 'bottom', offset: [0, 4], className: 'venue-route-port-label' })
        .addTo(group);
    } else {
      // 도로 데이터가 아예 없는 구장: 치주물루 → 구장 직선 (점선)
      const pts = [[home.lat, home.lng], [entry.venue.lat, entry.venue.lng]];
      L.polyline(pts, { color: '#ffffff', weight: 7, opacity: 0.85, interactive: false }).addTo(group);
      L.polyline(pts, { color: '#6b8f8f', weight: 3.5, opacity: 0.95, dashArray: '8 8' }).addTo(group);
    }
    group.addTo(mapInstance);

    // 범례 + 닫기 버튼 (지도 왼쪽 아래)
    const ctrl = L.control({ position: 'bottomleft' });
    ctrl.onAdd = function () {
      const div = L.DomUtil.create('div', 'venue-route-legend');
      const teamName = isKorean ? entry.nameKo : entry.nameEn;
      const venueName = isKorean ? entry.venue.nameKo : entry.venue.nameEn;
      let body = '';
      if (rd && port && info) {
        body =
          `<div class="vrl-row"><i class="vrl-line vrl-boat"></i><span>${isKorean ? '배' : 'Boat'} ${info.boatTime}</span></div>` +
          `<div class="vrl-row"><i class="vrl-line ${legendKind === 'road' ? 'vrl-road' : 'vrl-road-straight'}"></i><span>${isKorean ? '육로' : 'Road'} ${info.roadKm}km · ${info.roadTime}</span></div>` +
          `<div class="vrl-total">${isKorean ? '총 ' : 'Total '}<strong>${info.totalTime}</strong></div>` +
          (legendKind === 'roadStraight' ? `<div class="vrl-note">${isKorean ? '도로 경로선 데이터가 없어 직선으로 표시' : 'No road line data, shown as a straight line'}</div>` : '');
      } else {
        const km = haversineDistanceKm(home.lat, home.lng, entry.venue.lat, entry.venue.lng);
        body = `<div class="vrl-row"><i class="vrl-line vrl-road-straight"></i><span>${isKorean ? '직선 ' : 'Straight '}${Math.round(km).toLocaleString()}km</span></div>` +
          `<div class="vrl-note">${isKorean ? '이동 경로 데이터 없음' : 'No route data'}</div>`;
      }
      div.innerHTML =
        `<button type="button" class="vrl-close" aria-label="${isKorean ? '경로 닫기' : 'Hide route'}">✕</button>` +
        `<div class="vrl-title">${teamName}</div><div class="vrl-sub">${venueName}</div>${body}`;
      L.DomEvent.disableClickPropagation(div);
      div.querySelector('.vrl-close').addEventListener('click', () => clearVenueRoute());
      return div;
    };
    ctrl.addTo(mapInstance);

    venueRouteLayers[slot] = { map: mapInstance, group, ctrl, pts: allPts };
    if (fit) fitVenueRouteOn(slot);
  }

  function fitVenueRouteOn(slot) {
    const st = venueRouteLayers[slot];
    if (st && st.map && st.pts && st.pts.length > 1) {
      st.map.fitBounds(st.pts, { padding: [40, 40], maxZoom: 13 });
    }
  }

  function getVenueEntryByIdx(idx) {
    return getVenueEntries().find(e => String(e.idx) === String(idx)) || null;
  }

  function syncVenueListActive() {
    document.querySelectorAll('.venue-list-item.active').forEach(el => el.classList.remove('active'));
    if (activeVenueRouteIdx === null) return;
    const row = document.querySelector('.venue-list-item[data-venue-idx="' + activeVenueRouteIdx + '"]');
    if (row) row.classList.add('active');
  }

  function clearVenueRoute() {
    activeVenueRouteIdx = null;
    clearVenueRouteOn('top');
    clearVenueRouteOn('large');
    syncVenueListActive();
  }

  // 언어 전환·정렬 변경으로 지도/목록이 다시 그려진 뒤, 보고 있던 경로를 그대로 다시 그립니다(지도 위치는 유지).
  function redrawActiveVenueRoute() {
    if (activeVenueRouteIdx === null) return;
    const entry = getVenueEntryByIdx(activeVenueRouteIdx);
    if (!entry) { clearVenueRoute(); return; }
    if (venueLeafletMap) drawVenueRouteOn('top', venueLeafletMap, entry, false);
    const modal = document.getElementById('venueMapModal');
    if (venueLeafletMapLarge && modal && modal.style.display === 'flex') {
      drawVenueRouteOn('large', venueLeafletMapLarge, entry, false);
    }
  }

  // 구장 목록의 행을 눌렀을 때: 그 구장까지의 이동 경로를 위쪽 지도에 표시(같은 행을 다시 누르면 닫기)
  function onVenueListClick(idx) {
    const entry = getVenueEntryByIdx(idx);
    if (!entry || entry.isMine || !venueLeafletMap) {
      // 홈구장(치주물루)이거나 지도를 쓸 수 없으면 기존처럼 마커만 강조
      clearVenueRoute();
      highlightVenueMarker(idx, 'list');
      return;
    }
    if (activeVenueRouteIdx === String(idx)) { clearVenueRoute(); return; }

    activeVenueRouteIdx = String(idx);
    syncVenueListActive();
    drawVenueRouteOn('top', venueLeafletMap, entry, true);
    const modal = document.getElementById('venueMapModal');
    if (venueLeafletMapLarge && modal && modal.style.display === 'flex') {
      drawVenueRouteOn('large', venueLeafletMapLarge, entry, true);
    }
    // 지도가 목록 위쪽에 있으니, 화면 밖이면 지도가 보이도록 부드럽게 스크롤
    const mapEl = document.getElementById('venueLeafletMap');
    if (mapEl) {
      const r = mapEl.getBoundingClientRect();
      if (r.top < 0 || r.bottom > window.innerHeight) mapEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }

  function highlightVenueMarker(idx, source, markerStore, mapInstance) {
    markerStore = markerStore || venueMarkersByIdx;
    mapInstance = mapInstance || venueLeafletMap;
    document.querySelectorAll('.venue-list-item.active').forEach(el => el.classList.remove('active'));
    const listRow = document.querySelector('.venue-list-item[data-venue-idx="' + idx + '"]');
    if (listRow) {
      listRow.classList.add('active');
      if (source === 'map') listRow.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
    const marker = markerStore[idx];
    if (marker && mapInstance) {
      mapInstance.flyTo(marker.getLatLng(), Math.max(mapInstance.getZoom(), 11), { duration: 0.6 });
      if (source === 'list') marker.openPopup();
    }
  }

  function setVenueSort(mode) {
    venueSortMode = mode;
    renderVenuesList();
  }

  function renderVenuesList() {
    const wrap = document.getElementById('venuesList');
    if (!wrap) return;
    wrap.innerHTML = '';

    const homeVenue = getHomeVenue();
    // 정렬 값: 홈(치주물루)은 항상 맨 앞, 값이 없는 구장(도로 데이터 없음)은 맨 뒤, 같으면 이름순
    const sortValue = (e) => {
      if (e.isMine) return -1;
      if (venueSortMode === 'straight') {
        return homeVenue ? haversineDistanceKm(homeVenue.lat, homeVenue.lng, e.venue.lat, e.venue.lng) : Infinity;
      }
      const info = getVenueRouteInfo(e.venue);
      if (!info) return Infinity;
      if (venueSortMode === 'road') return info.roadKmNum;
      if (venueSortMode === 'time') return (info.totalMinLow + info.totalMinHigh) / 2;
      return 0;
    };
    const teams = getVenueEntries().slice().sort((a, b) => {
      if (venueSortMode !== 'name') {
        const d = sortValue(a) - sortValue(b);
        if (d !== 0 && !Number.isNaN(d)) return d;
      }
      const an = isKorean ? a.nameKo : a.nameEn;
      const bn = isKorean ? b.nameKo : b.nameEn;
      return an.localeCompare(bn);
    });
    document.querySelectorAll('.venue-sort-btn').forEach(btn => {
      btn.classList.toggle('active', btn.getAttribute('data-sort') === venueSortMode);
    });

    teams.forEach(team => {
      const idx = team.idx;
      const row = document.createElement('div');
      row.className = 'venue-list-item';
      row.setAttribute('data-venue-idx', idx);
      const teamName = isKorean ? team.nameKo : team.nameEn;
      const venueName = isKorean ? team.venue.nameKo : team.venue.nameEn;
      const isMine = team.isMine;
      const distLabel = formatDistanceLabel(team, homeVenue, isMine);
      const listRoute = isMine ? null : getVenueRouteInfo(team.venue);
      row.innerHTML = `
        <img class="team-logo venue-list-logo" src="${team.logoSrc}" data-en-name="${team.nameEn}" alt="${team.nameEn}">
        <div class="venue-list-text">
          <span class="venue-list-team lbl" data-en="${team.nameEn}" data-ko="${team.nameKo}">${teamName}</span>
          <span class="venue-list-ground-row">
            <span class="venue-list-ground lbl" data-en="${team.venue.nameEn}" data-ko="${team.venue.nameKo}">${venueName}</span>
            ${team.isCurrent ? `<span class="venue-current-tag lbl" data-en="Current" data-ko="현구장">${isKorean ? '현구장' : 'Current'}</span>` : ''}
          </span>
        </div>
        <div class="venue-list-meta">
          <span class="venue-list-coords">${team.venue.lat.toFixed(4)}, ${team.venue.lng.toFixed(4)}</span>
          ${distLabel ? `<span class="venue-list-distance${isMine ? ' venue-list-distance-mine' : ''}">${isMine ? '' : (isKorean ? '직선 ' : 'Straight ')}${distLabel}</span>` : ''}
          ${listRoute ? `<span class="venue-list-route venue-list-route-road" title="${listRoute.portName}">${isKorean ? '항구에서 도로 ' : 'Road from port '}${listRoute.roadKm}km</span><span class="venue-list-route">${isKorean ? '총 ' : 'Total '}<strong>${listRoute.totalTime}</strong></span><span class="venue-list-route venue-list-route-split">${isKorean ? '배 ' : 'Boat '}${listRoute.boatTime} · ${isKorean ? '육로 ' : 'Road '}${listRoute.roadTime}</span>` : ''}
        </div>
      `;
      if (activeVenueRouteIdx !== null && String(idx) === activeVenueRouteIdx) row.classList.add('active');
      row.addEventListener('click', () => onVenueListClick(idx));
      wrap.appendChild(row);
    });

    attachImageFallback();
  }

  const RANK_HIST_COLORS = [
    '#e63946', '#f4a261', '#e9c46a', '#8ab17d', '#2a9d8f',
    '#3fc4c4', '#118ab2', '#5b5fc7', '#9b5de5', '#f15bb5',
    '#ef476f', '#ff7f51', '#8d6a4f', '#6c7a89', '#495867'
  ];

  function straightPath(coords) {
    if (coords.length === 0) return '';
    return coords.map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(2)} ${c.y.toFixed(2)}`).join(' ');
  }

  let rankHistHighlighted = null;
  let pointsHistHighlighted = null;
  let titleProbHistHighlighted = null;


  // ===== SVG 차트 - 주차별 순위 변동 (Rank History Chart) =====
  // renderRankHistoryChart()가 하던 일을 역할별로 나눈 헬퍼 함수들입니다:
  //   computeRankHistDimensions  - 차트 크기/좌표 변환 함수 계산
  //   drawRankHistBackdrop       - 배경 카드 + 짝수 순위 줄무늬
  //   drawRankHistGridlines      - 가로(순위)/세로(주차) 격자선 + 라벨 + 테두리
  //   drawRankHistAxisTitles     - X/Y축 제목
  //   addRankHistGlowFilter      - 강조 시 사용하는 그림자(glow) 필터 정의
  //   buildRankHistTeamLines     - 팀별 좌표/색상 데이터 계산 (DOM 없음)
  //   drawRankHistTeamLine       - 팀 한 명 분의 선/점/로고/약어를 그림
  //   applyRankHistHighlight     - 특정 팀 강조 표시 on/off
  //   buildRankHistLegend        - 하단 팀 칩(legend) 생성 + 클릭 핸들러

  function computeRankHistDimensions(history) {
    const teamCount = leagueData.length;
    const weekCount = history.length;
    const W = 820, H = 40 + teamCount * 34;
    const margin = { top: 26, right: 118, bottom: 42, left: 42 };
    const plotW = W - margin.left - margin.right;
    const plotH = H - margin.top - margin.bottom;
    const logoColX = margin.left + plotW + 26;

    function xPos(week) {
      return weekCount > 1
        ? margin.left + ((week - 1) / (weekCount - 1)) * plotW
        : margin.left + plotW / 2;
    }
    function yPos(rank) {
      return margin.top + ((rank - 1) / (teamCount - 1)) * plotH;
    }

    return { teamCount, weekCount, weeks: history.map(h => h.week), W, H, margin, plotW, plotH, logoColX, xPos, yPos };
  }

  function drawRankHistBackdrop(svg, dims) {
    const { margin, plotW, plotH, teamCount, yPos } = dims;
    const ct = chartTheme();

    // 둥근 배경 카드
    svg.appendChild(svgEl('rect', { x: margin.left, y: margin.top, width: plotW, height: plotH, rx: 10, fill: ct.backdropCard }));

    // 홀수 순위 줄에 옅은 배경 (가독성용 줄무늬)
    const rowH = teamCount > 1 ? plotH / (teamCount - 1) : plotH;
    for (let r = 1; r <= teamCount; r++) {
      if (r % 2 === 0) continue;
      const yTop = yPos(r) - rowH / 2;
      svg.appendChild(svgEl('rect', {
        x: margin.left, y: Math.max(margin.top, yTop), width: plotW,
        height: Math.min(rowH, margin.top + plotH - Math.max(margin.top, yTop)),
        fill: ct.backdropStripe
      }));
    }
  }

  function drawRankHistGridlines(svg, dims) {
    const { margin, plotW, plotH, teamCount, weekCount, xPos, yPos } = dims;
    const ct = chartTheme();

    // 가로 순위 격자선 + 좌측 순위 숫자
    for (let r = 1; r <= teamCount; r++) {
      const y = yPos(r);
      svg.appendChild(svgEl('line', { x1: margin.left, y1: y, x2: margin.left + plotW, y2: y, stroke: ct.gridLine, 'stroke-width': 1 }));
      const t = svgEl('text', { x: margin.left - 10, y: y + 4, 'text-anchor': 'end', class: 'rank-hist-week-label' });
      t.textContent = r;
      svg.appendChild(t);
    }

    // 세로 주차 격자선 + 하단 주차 라벨
    for (let w = 1; w <= weekCount; w++) {
      const x = xPos(w);
      svg.appendChild(svgEl('line', { x1: x, y1: margin.top, x2: x, y2: margin.top + plotH, stroke: ct.gridLine, 'stroke-width': 1, 'stroke-dasharray': '3,4' }));
      const t = svgEl('text', { x: x, y: margin.top + plotH + 20, 'text-anchor': 'middle', class: 'rank-hist-week-label' });
      t.textContent = wkAxis(dims.weeks[w - 1]);
      svg.appendChild(t);
    }

    // 플롯 테두리
    svg.appendChild(svgEl('rect', { x: margin.left, y: margin.top, width: plotW, height: plotH, rx: 10, fill: 'none', stroke: ct.gridBorder, 'stroke-width': 1.5 }));
  }

  function drawRankHistAxisTitles(svg, dims) {
    const { margin, plotW, plotH, H } = dims;

    const yTitle = svgEl('text', { x: 12, y: margin.top + plotH / 2, 'text-anchor': 'middle', class: 'rank-hist-axis-label', transform: `rotate(-90 12 ${margin.top + plotH / 2})` });
    yTitle.textContent = isKorean ? '순위 →' : 'Rank →';
    svg.appendChild(yTitle);

    const xTitle = svgEl('text', { x: margin.left + plotW / 2, y: H - 6, 'text-anchor': 'middle', class: 'rank-hist-axis-label' });
    xTitle.textContent = isKorean ? '주차 →' : 'Week →';
    svg.appendChild(xTitle);
  }

  function addRankHistGlowFilter(defs) {
    const glow = svgEl('filter', { id: 'rankHistGlow', x: '-60%', y: '-60%', width: '220%', height: '220%' });
    glow.innerHTML = '<feDropShadow dx="0" dy="1.5" stdDeviation="2.5" flood-color="#000" flood-opacity="0.28"/>';
    defs.appendChild(glow);
  }

  // 팀별 색상 + 주차별 (x, y) 좌표를 계산합니다. DOM을 건드리지 않는 순수 데이터 계산 단계입니다.
  function buildRankHistTeamLines(history, dims) {
    const { xPos, yPos } = dims;
    let colorCursor = 0;
    return leagueData.map((team) => {
      const isMine = team.nameEn === 'Chizumulu United FC';
      const color = isMine ? '#0454e0' : RANK_HIST_COLORS[colorCursor++ % RANK_HIST_COLORS.length];
      const coords = history.map((h, index) => ({
        week: h.week,
        rank: h.ranks[team.nameEn],
        x: xPos(index + 1),
        y: yPos(h.ranks[team.nameEn])
      }));
      return { team, color, isMine, coords };
    });
  }

  // 팀 한 명 분의 연결선, 순위선, 주차별 점, 로고, 구단 약어를 그립니다.
  function drawRankHistTeamLine(lineGroup, defs, tl, tlIdx, logoColX) {
    const lastCoord = tl.coords[tl.coords.length - 1];

    // 마지막 점에서 로고 칼럼까지 이어지는 얇은 연결선
    const connector = svgEl('line', {
      x1: lastCoord.x, y1: lastCoord.y, x2: logoColX, y2: lastCoord.y,
      stroke: tl.color, 'stroke-width': tl.isMine ? 2.4 : 1.6, 'stroke-dasharray': '2,3', opacity: 0.75
    });
    connector.classList.add('rank-hist-line');
    connector.dataset.teamKey = tl.team.nameEn;
    lineGroup.appendChild(connector);
    tl.connectorEl = connector;

    // 주차별 순위를 잇는 선
    const pathD = straightPath(tl.coords);
    const path = svgEl('path', { d: pathD, stroke: tl.color, fill: 'none', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
    path.classList.add('rank-hist-line');
    if (tl.isMine) path.classList.add('highlighted');
    path.dataset.teamKey = tl.team.nameEn;
    lineGroup.appendChild(path);
    tl.pathEl = path;

    // 주차별 점(dot)
    tl.dotEls = tl.coords.map((c) => {
      const dot = svgEl('circle', { cx: c.x, cy: c.y, r: tl.isMine ? 5 : 3.6, fill: tl.color, stroke: '#fff', 'stroke-width': 1.6 });
      dot.classList.add('rank-hist-dot');
      dot.dataset.teamKey = tl.team.nameEn;
      const title = svgEl('title', {});
      const name = isKorean ? tl.team.nameKo : tl.team.nameEn;
      const weekLabel = isKorean ? `${wkKo(c.week)}` : `${wkEn(c.week, 'Week', ' ')}`;
      const rankLabel = isKorean ? `${c.rank}위` : `Rank ${c.rank}`;
      title.textContent = `${name} · ${weekLabel}: ${rankLabel}`;
      dot.appendChild(title);
      lineGroup.appendChild(dot);
      return dot;
    });

    // 로고 칼럼: 마지막 순위 자리에 구단 로고 배치
    const r = tl.isMine ? 14 : 12;
    const g = svgEl('g', {});
    g.dataset.teamKey = tl.team.nameEn;
    g.classList.add('rank-hist-dot');

    const clipId = 'rankHistClip-' + tlIdx;
    const clipPath = svgEl('clipPath', { id: clipId });
    clipPath.appendChild(svgEl('circle', { cx: logoColX, cy: lastCoord.y, r: r - 2 }));
    defs.appendChild(clipPath);

    g.appendChild(svgEl('circle', { cx: logoColX, cy: lastCoord.y, r: r - 2, fill: '#fff' }));

    const img = svgEl('image', {
      x: logoColX - r + 2, y: lastCoord.y - r + 2, width: (r - 2) * 2, height: (r - 2) * 2,
      'clip-path': `url(#${clipId})`, preserveAspectRatio: 'xMidYMid slice'
    });
    img.setAttributeNS('http://www.w3.org/1999/xlink', 'href', tl.team.logoSrc);
    img.setAttribute('href', tl.team.logoSrc);
    img.addEventListener('error', function handleErr() {
      img.removeEventListener('error', handleErr);
      const cleanName = (tl.team.nameEn || 'Team').replace(/\s+FC$/i, '').replace(/\s+Academy$/i, '').trim();
      const initials = cleanName.split(' ').map(w => w[0]).join('').substring(0, 3).toUpperCase();
      const fallback = `https://placehold.co/40x40/033990/FFFFFF?text=${initials}`;
      img.setAttributeNS('http://www.w3.org/1999/xlink', 'href', fallback);
      img.setAttribute('href', fallback);
    });

    const ring = svgEl('circle', { cx: logoColX, cy: lastCoord.y, r: r - 1, fill: 'none', stroke: tl.color, 'stroke-width': tl.isMine ? 3 : 2 });

    const title = svgEl('title', {});
    const name = isKorean ? tl.team.nameKo : tl.team.nameEn;
    title.textContent = `${name} · ${isKorean ? '현재' : 'Current'}: ${lastCoord.rank}${isKorean ? '위' : ''}`;

    g.appendChild(img);
    g.appendChild(ring);
    g.appendChild(title);
    lineGroup.appendChild(g);
    tl.logoEl = g;

    // 로고 오른쪽에 구단 약어 표시
    const shortName = (isKorean ? tl.team.nameKo : tl.team.nameEn).split(' ')[0];
    const abbrText = svgEl('text', {
      x: logoColX + r + 5, y: lastCoord.y + 4,
      class: tl.isMine ? 'rank-hist-abbr-mine rank-hist-dot' : 'rank-hist-abbr rank-hist-dot'
    });
    abbrText.dataset.teamKey = tl.team.nameEn;
    abbrText.textContent = shortName;
    abbrText.style.fill = tl.color;
    lineGroup.appendChild(abbrText);
    tl.abbrEl = abbrText;
  }

  // ===== 차트가 스크롤로 화면에 들어올 때 콜백을 "딱 한 번" 실행 =====
  // 라인 드로잉 애니메이션들이 공용으로 사용합니다. IntersectionObserver를
  // 지원하지 않는 환경에서는 그냥 즉시 실행합니다.
  function playWhenScrolledIntoView(el, callback) {
    if (!el) return;
    if (!('IntersectionObserver' in window)) { callback(); return; }
    const observer = new IntersectionObserver((entries) => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          observer.disconnect();
          callback();
        }
      });
    }, { root: null, rootMargin: '0px 0px -10% 0px', threshold: 0.15 });
    observer.observe(el);
  }

  // 순위 변동 추이 차트 전용: 선(rank line) + 점 + 로고 + 팀 약어까지 모두 갖춘
  // 구조라 animateHistoryLines보다 요소가 많습니다. 같은 dataset.animated 플래그로
  // "처음 그리는 차트인지"를 판단하는 건 동일하고, 추가로 로고/약어/연결선은
  // 선이 다 그려진 뒤에 톡 나타나도록 했습니다.
  // 실제 재생 시점은 즉시가 아니라, 차트가 스크롤로 화면에 들어오는 순간입니다
  // (playWhenScrolledIntoView). dataset.animated는 "재생을 예약했는지"를
  // 나타내므로, 아직 화면 밖이라 재생 전이어도 재렌더링 시 다시 예약되지 않습니다.
  function animateRankHistLines(svg, teamLines) {
    if (!svg) return;
    const alreadyAnimated = svg.dataset.animated === '1';
    const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const shouldAnimate = !!window.anime && !alreadyAnimated && !reduceMotion;
    if (!shouldAnimate) { svg.dataset.animated = '1'; return; }

    // 재생 전에는 "다 그려지기 전" 상태(선 안 보임, 점/로고/약어 투명)로 고정해둡니다.
    teamLines.forEach(tl => {
      const len = tl.pathEl.getTotalLength();
      tl.pathEl.style.strokeDasharray = len;
      tl.pathEl.style.strokeDashoffset = len;
      tl.dotEls.forEach(dot => { dot.style.opacity = '0'; });
      if (tl.connectorEl) tl.connectorEl.style.opacity = '0';
      if (tl.logoEl) tl.logoEl.style.opacity = '0';
      if (tl.abbrEl) tl.abbrEl.style.opacity = '0';
    });
    svg.dataset.animated = '1';

    playWhenScrolledIntoView(svg, () => {
      const lineDuration = 900;
      teamLines.forEach((tl, tlIdx) => {
        const lineDelay = tlIdx * 90;
        const len = tl.pathEl.getTotalLength();
        tl.pathEl.style.strokeDasharray = len;
        tl.pathEl.style.strokeDashoffset = len;
        window.anime.animate(tl.pathEl, {
          strokeDashoffset: [len, 0],
          duration: lineDuration,
          delay: lineDelay,
          ease: 'outQuad'
        });
        tl.dotEls.forEach((dot, i) => {
          const progress = tl.coords.length > 1 ? i / (tl.coords.length - 1) : 1;
          dot.style.opacity = '0';
          window.anime.animate(dot, {
            opacity: [0, 1],
            duration: 220,
            delay: lineDelay + progress * lineDuration,
            ease: 'outQuad',
            onComplete: () => { dot.style.opacity = ''; }
          });
        });
        // 연결선 → 로고 → 약어 순으로, 선이 다 그려진 직후에 톡 나타나게
        const afterLine = lineDelay + lineDuration;
        const popEls = [
          { el: tl.connectorEl, to: 0.75 }, // 연결선은 원래도 완전 불투명이 아니라 0.75로 그려짐
          { el: tl.logoEl, to: 1 },
          { el: tl.abbrEl, to: 1 }
        ];
        popEls.forEach(({ el, to }, i) => {
          if (!el) return;
          el.style.opacity = '0';
          window.anime.animate(el, {
            opacity: [0, to],
            duration: 260,
            delay: afterLine + i * 70,
            ease: 'outQuad',
            onComplete: () => { el.style.opacity = ''; }
          });
        });
      });
    });
  }

  // teamKey가 있으면 해당 팀 선/점/로고/칩만 강조하고 나머지는 흐리게, null이면 전체 강조 해제
  function applyRankHistHighlight(teamLines, teamKey) {
    teamLines.forEach(tl => {
      const active = !teamKey || tl.team.nameEn === teamKey;
      tl.pathEl.classList.toggle('dimmed', !active);
      tl.pathEl.classList.toggle('highlighted', !!teamKey && active);
      tl.connectorEl.classList.toggle('dimmed', !active);
      tl.pathEl.style.filter = (teamKey && active) ? 'url(#rankHistGlow)' : '';
      tl.dotEls.forEach(d => d.classList.toggle('dimmed', !active));
      tl.logoEl.classList.toggle('dimmed', !active);
      tl.abbrEl.classList.toggle('dimmed', !active);
    });
    document.querySelectorAll('.rank-hist-chip').forEach(chip => {
      const active = !teamKey || chip.dataset.teamKey === teamKey;
      chip.classList.toggle('dimmed', !active);
    });
  }

  // legend chips: 클릭하면 해당 팀 선만 강조, 다시 클릭하면 해제
  function buildRankHistLegend(legendEl, teamLines) {
    teamLines.forEach(tl => {
      const chip = document.createElement('div');
      chip.className = 'rank-hist-chip';
      chip.dataset.teamKey = tl.team.nameEn;
      const dot = document.createElement('span');
      dot.className = 'chip-dot';
      dot.style.background = tl.color;
      const label = document.createElement('span');
      label.textContent = (isKorean ? tl.team.nameKo : tl.team.nameEn).replace(/\s*FC$/i, '');
      chip.appendChild(dot);
      chip.appendChild(label);
      chip.addEventListener('click', () => {
        rankHistHighlighted = rankHistHighlighted === tl.team.nameEn ? null : tl.team.nameEn;
        applyRankHistHighlight(teamLines, rankHistHighlighted);
      });
      legendEl.appendChild(chip);
    });
  }

  function renderRankHistoryChart() {
    const svg = document.getElementById('rankHistorySvg');
    const legendEl = document.getElementById('rankHistLegend');
    if (!svg || !legendEl) return;
    svg.innerHTML = '';
    legendEl.innerHTML = '';

    const history = computeStandingsHistory();
    if (!history.length) return;

    const dims = computeRankHistDimensions(history);
    svg.setAttribute('viewBox', `0 0 ${dims.W} ${dims.H}`);

    drawRankHistBackdrop(svg, dims);
    drawRankHistGridlines(svg, dims);
    drawRankHistAxisTitles(svg, dims);

    const defs = svgEl('defs', {});
    svg.appendChild(defs);
    addRankHistGlowFilter(defs);

    const teamLines = buildRankHistTeamLines(history, dims);

    const lineGroup = svgEl('g', {});
    svg.appendChild(lineGroup);
    teamLines.forEach((tl, tlIdx) => drawRankHistTeamLine(lineGroup, defs, tl, tlIdx, dims.logoColX));
    animateRankHistLines(svg, teamLines);

    buildRankHistLegend(legendEl, teamLines);
    applyRankHistHighlight(teamLines, rankHistHighlighted);
  }

  // ===== SVG 차트 - 라운드별 누적 승점 추이 =====
  // computeStandingsHistory()의 동일 스냅샷(points)을 사용하므로, 경기 결과가
  // 갱신되면 순위 변동 그래프와 함께 자동으로 최신 상태로 다시 그려집니다.
  function pointsHistoryColor(team, colorIndex) {
    return team.nameEn === 'Chizumulu United FC' ? '#0454e0' : RANK_HIST_COLORS[colorIndex % RANK_HIST_COLORS.length];
  }

  // ===== 작년(25/26) 같은 경기 수 시점 승점 페이스 =====
  // 25/26 아카이브는 '주차'마다 팀별 경기 수가 달라서(휴식 주간 등) 주차 번호로 맞추면 어긋납니다.
  // 그래서 "N경기를 치른 시점의 누적 승점"으로 올해와 맞춥니다. 기록이 없는 팀은 null.
  let pacePrevEnabled = true;
  function buildPrevSeasonPaceSeries(team, history) {
    const arch = archiveNameForTeam(team);
    if (!arch || !history.length) return null;
    const ptsAtGames = { 0: 0 };
    ARCHIVE_2526.weeks.forEach(w => {
      const row = w.rows.find(r => r.team === arch);
      if (row && ptsAtGames[row.p] === undefined) ptsAtGames[row.p] = row.pts;
    });
    const series = history.map(h => {
      const games = h.played ? h.played[team.nameEn] : undefined;
      const prev = games === undefined ? undefined : ptsAtGames[games];
      return { games: games, pts: prev === undefined ? null : prev };
    });
    return series.some(s => s.pts !== null) ? series : null;
  }

  function renderPointsHistorySvg(svg, teams, legendEl) {
    if (!svg) return;
    svg.innerHTML = '';
    if (legendEl) legendEl.innerHTML = '';
    const history = computeStandingsHistory();
    if (!history.length || !teams.length) return;

    const compact = teams.length === 1;
    const paceSeries = compact ? buildPrevSeasonPaceSeries(teams[0], history) : null;
    const showPace = !!paceSeries && pacePrevEnabled;
    const W = compact ? 700 : 820;
    const H = compact ? 300 : 410;
    const margin = { top: 24, right: 22, bottom: 42, left: 46 };
    const plotW = W - margin.left - margin.right;
    const plotH = H - margin.top - margin.bottom;
    const rawMax = Math.max.apply(null, teams.flatMap(team => history.map(h => (h.points && h.points[team.nameEn]) || 0)));
    const paceMax = showPace ? Math.max.apply(null, paceSeries.map(s => s.pts || 0)) : 0;
    const maxPts = Math.max(3, Math.ceil(Math.max(rawMax, paceMax) / 3) * 3);
    const xPos = index => history.length > 1 ? margin.left + (index / (history.length - 1)) * plotW : margin.left + plotW / 2;
    const yPos = points => margin.top + plotH - (points / maxPts) * plotH;
    const ct = chartTheme();
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.appendChild(svgEl('rect', { x: margin.left, y: margin.top, width: plotW, height: plotH, rx: 10, fill: ct.backdropCard }));

    for (let i = 0; i <= 5; i++) {
      const value = Math.round((maxPts / 5) * i);
      const y = yPos(value);
      svg.appendChild(svgEl('line', { x1: margin.left, y1: y, x2: margin.left + plotW, y2: y, stroke: ct.gridLine, 'stroke-width': 1 }));
      const label = svgEl('text', { x: margin.left - 9, y: y + 4, 'text-anchor': 'end', class: 'rank-hist-week-label' });
      label.textContent = value;
      svg.appendChild(label);
    }
    history.forEach((h, index) => {
      const x = xPos(index);
      svg.appendChild(svgEl('line', { x1: x, y1: margin.top, x2: x, y2: margin.top + plotH, stroke: ct.gridLine, 'stroke-width': 1, 'stroke-dasharray': '3,4' }));
      const label = svgEl('text', { x, y: margin.top + plotH + 20, 'text-anchor': 'middle', class: 'rank-hist-week-label' });
      label.textContent = wkAxis(h.week);
      svg.appendChild(label);
    });
    svg.appendChild(svgEl('rect', { x: margin.left, y: margin.top, width: plotW, height: plotH, rx: 10, fill: 'none', stroke: ct.gridBorder, 'stroke-width': 1.5 }));
    const yTitle = svgEl('text', { x: 13, y: margin.top + plotH / 2, 'text-anchor': 'middle', class: 'rank-hist-axis-label', transform: `rotate(-90 13 ${margin.top + plotH / 2})` });
    yTitle.textContent = isKorean ? '누적 승점 →' : 'Points →';
    svg.appendChild(yTitle);

    // ===== 작년 같은 경기 수 시점 점선 (기록이 있는 팀만, 칩으로 켜고 끔) =====
    if (paceSeries) {
      const chipLabel = isKorean ? '작년 페이스 비교' : 'Last season pace';
      const chipW = isKorean ? 118 : 124;
      const chip = svgEl('g', { class: 'points-pace-chip', transform: `translate(${W - margin.right - chipW}, 3)`, role: 'button', tabindex: 0, 'aria-pressed': showPace ? 'true' : 'false' });
      chip.appendChild(svgEl('rect', { width: chipW, height: 18, rx: 9, fill: showPace ? '#8a94a6' : 'none', stroke: '#8a94a6', 'stroke-width': 1.2 }));
      chip.appendChild(svgEl('line', { x1: 9, y1: 9, x2: 21, y2: 9, stroke: showPace ? '#fff' : '#8a94a6', 'stroke-width': 2, 'stroke-dasharray': '3,2' }));
      const chipText = svgEl('text', { x: 27, y: 13, class: 'rank-hist-week-label', fill: showPace ? '#fff' : '#8a94a6', style: 'font-weight:700' });
      chipText.textContent = chipLabel;
      chip.appendChild(chipText);
      const toggle = () => { pacePrevEnabled = !pacePrevEnabled; renderPointsHistorySvg(svg, teams, legendEl); };
      chip.addEventListener('click', toggle);
      chip.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } });
      svg.appendChild(chip);
    }
    if (showPace) {
      const paceCoords = paceSeries.map((s, index) => ({ x: xPos(index), y: s.pts === null ? null : yPos(s.pts), s, index })).filter(c => c.y !== null);
      svg.appendChild(svgEl('path', { d: straightPath(paceCoords), stroke: '#8a94a6', fill: 'none', 'stroke-width': 2.2, 'stroke-dasharray': '6,4', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', class: 'points-pace-line' }));
      paceCoords.forEach(c => {
        const thisPts = (history[c.index].points && history[c.index].points[teams[0].nameEn]) || 0;
        const diff = thisPts - c.s.pts;
        const dot = svgEl('circle', { cx: c.x, cy: c.y, r: 2.8, fill: '#8a94a6', class: 'points-pace-dot' });
        const title = svgEl('title', {});
        title.textContent = isKorean
          ? `작년 ${c.s.games}경기 시점: ${c.s.pts}점 (올해 ${diff >= 0 ? '+' : ''}${diff}점)`
          : `Last season after ${c.s.games} games: ${c.s.pts} pts (this season ${diff >= 0 ? '+' : ''}${diff})`;
        dot.appendChild(title);
        svg.appendChild(dot);
      });
    }

    let colorIndex = 0;
    const lines = teams.map(team => {
      const color = pointsHistoryColor(team, colorIndex++);
      const coords = history.map((h, index) => ({ week: h.week, points: (h.points && h.points[team.nameEn]) || 0, x: xPos(index) }));
      coords.forEach(c => { c.y = yPos(c.points); });
      return { team, color, coords };
    });
    lines.forEach(line => {
      const path = svgEl('path', { d: straightPath(line.coords), stroke: line.color, fill: 'none', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', class: 'points-hist-line' });
      path.dataset.teamKey = line.team.nameEn;
      svg.appendChild(path);
      line.dots = line.coords.map(c => {
        const dot = svgEl('circle', { cx: c.x, cy: c.y, r: compact ? 4.5 : 3.5, fill: line.color, stroke: '#fff', 'stroke-width': 1.4, class: 'points-hist-dot' });
        dot.dataset.teamKey = line.team.nameEn;
        const title = svgEl('title', {});
        title.textContent = `${isKorean ? line.team.nameKo : line.team.nameEn} · ${isKorean ? `${wkKo(c.week)}` : `${wkEn(c.week, 'Week', ' ')}`}: ${c.points}${isKorean ? '점' : ' pts'}`;
        dot.appendChild(title);
        svg.appendChild(dot);
        return dot;
      });
      line.path = path;
    });

    // ===== 라인 드로잉 애니메이션: 이 SVG가 "처음" 그려질 때만 재생 =====
    // 이 함수는 필터/언어 전환, 데이터 갱신 등으로 자주 다시 호출되는데, 매번
    // stroke-dashoffset 애니메이션을 재생하면 이미 보고 있던 차트가 계속 다시
    // 그려지는 것처럼 보여 거슬립니다. svg.innerHTML은 매번 비워도 <svg> 엘리먼트
    // 자체(및 거기 붙은 dataset)는 그대로 유지되므로, dataset.animated 플래그를
    // 심어두면 "이 SVG로는 처음 그리는 차트인지"를 안정적으로 판단할 수 있습니다.
    animateHistoryLines(svg, lines);

    const applyHighlight = teamKey => {
      lines.forEach(line => {
        const active = !teamKey || line.team.nameEn === teamKey;
        line.path.classList.toggle('dimmed', !active);
        line.path.classList.toggle('highlighted', !!teamKey && active);
        line.dots.forEach(dot => dot.classList.toggle('dimmed', !active));
      });
      if (legendEl) legendEl.querySelectorAll('.points-hist-chip').forEach(chip => chip.classList.toggle('dimmed', !!teamKey && chip.dataset.teamKey !== teamKey));
    };
    if (legendEl) {
      lines.forEach(line => {
        const chip = document.createElement('div');
        chip.className = 'rank-hist-chip points-hist-chip';
        chip.dataset.teamKey = line.team.nameEn;
        chip.innerHTML = `<span class="chip-dot" style="background:${line.color}"></span><span>${(isKorean ? line.team.nameKo : line.team.nameEn).replace(/\s*FC$/i, '')}</span>`;
        chip.addEventListener('click', () => {
          pointsHistHighlighted = pointsHistHighlighted === line.team.nameEn ? null : line.team.nameEn;
          applyHighlight(pointsHistHighlighted);
        });
        legendEl.appendChild(chip);
      });
      applyHighlight(pointsHistHighlighted);
    }
  }

  function renderPointsHistoryChart() {
    renderPointsHistorySvg(document.getElementById('pointsHistorySvg'), leagueData, document.getElementById('pointsHistLegend'));
  }

  // ===== SVG 차트 - 우승확률 추이(타임머신) =====
  // computeTitleProbabilityHistory()는 계산 비용이 있으므로(라운드마다 독립적으로
  // 시즌을 끝까지 재시뮬레이션) 한 번 계산한 결과를 캐싱해뒀다가 재사용합니다.
  // roundsData는 페이지 로드 후 바뀌지 않는 정적 데이터라, 캐시 무효화 로직 없이
  // "최초 1회만 계산"해도 항상 최신 상태입니다.
  // 계산은 predict-worker.js(Web Worker)에서 하므로, 결과가 오기 전(cache === null)에는
  // 차트 자리에 "계산 중..."만 보여주고, 도착하면 차트를 다시 그립니다.
  let titleProbHistoryCache = null;
  let titleProbHistoryFailed = false;
  let titleProbHistoryPromise = null; // 계산 중인 요청(중복 요청 방지)
  function ensureTitleProbabilityHistory() {
    if (titleProbHistoryCache !== null) return Promise.resolve(titleProbHistoryCache);
    if (typeof computeTitleProbabilityHistory !== 'function') {
      titleProbHistoryCache = [];
      return Promise.resolve(titleProbHistoryCache);
    }
    if (!titleProbHistoryPromise) {
      titleProbHistoryPromise = computeTitleProbabilityHistoryAsync(600)
        .then(h => { titleProbHistoryCache = h || []; return titleProbHistoryCache; })
        .catch(err => {
          console.error('우승확률 추이 계산 중 오류:', err);
          titleProbHistoryFailed = true;
          return null;
        })
        .then(h => { titleProbHistoryPromise = null; return h; });
    }
    return titleProbHistoryPromise;
  }

  function retryTitleProbabilityHistory() {
    titleProbHistoryFailed = false;
    renderTitleProbabilityHistoryChart();
  }

  function titleProbColor(nameEn, colorIndex) {
    return nameEn === 'Chizumulu United FC' ? '#0454e0' : RANK_HIST_COLORS[colorIndex % RANK_HIST_COLORS.length];
  }

  function renderTitleProbabilityHistoryChart() {
    const svg = document.getElementById('titleProbHistorySvg');
    const legendEl = document.getElementById('titleProbHistLegend');
    if (!svg) return;
    svg.innerHTML = '';
    if (legendEl) legendEl.innerHTML = '';
    const retry = document.getElementById('titleProbHistoryRetry');
    retry.hidden = !titleProbHistoryFailed;

    const history = titleProbHistoryCache;
    if (history === null) {
      const loading = svgEl('text', { x: 410, y: 205, 'text-anchor': 'middle', class: 'rank-hist-axis-label' });
      loading.textContent = titleProbHistoryFailed
        ? (isKorean ? '우승확률 추이를 계산하지 못했어요.' : 'Could not calculate title probability history.')
        : (isKorean ? '계산 중...' : 'Calculating...');
      svg.appendChild(loading);
      if (!titleProbHistoryFailed) ensureTitleProbabilityHistory().then(() => renderTitleProbabilityHistoryChart());
      return;
    }
    if (!history.length) return;

    const teamByEn = {};
    leagueData.forEach(t => { teamByEn[t.nameEn] = t; });

    // 15개 팀 전부를 선으로 그리면 대부분 0% 근처에서 겹쳐 읽기 어려우므로,
    // "라운드 중 단 한 번이라도 눈에 띄는 확률(2% 이상)을 찍어본 팀"은 전부
    // 그리고, 나머지(항상 2% 미만이었던 팀)만 생략합니다. 개수 제한은 두지
    // 않습니다 — 2%를 넘긴 팀이 몇 개든 다 보여줍니다. 우리 팀(치주물루)은
    // 2%를 못 넘겼어도 항상 포함합니다.
    const latest = history[history.length - 1].championPct;
    const maxByTeam = {};
    leagueData.forEach(t => {
      maxByTeam[t.nameEn] = Math.max.apply(null, history.map(h => h.championPct[t.nameEn] || 0));
    });
    let candidates = leagueData
      .filter(t => maxByTeam[t.nameEn] >= 2)
      .sort((a, b) => (latest[b.nameEn] || 0) - (latest[a.nameEn] || 0))
      .map(t => t.nameEn);
    if (!candidates.includes('Chizumulu United FC') && teamByEn['Chizumulu United FC']) {
      candidates.push('Chizumulu United FC');
    }
    const teams = candidates.map(nameEn => teamByEn[nameEn]).filter(Boolean);
    if (!teams.length) return;

    const compact = teams.length === 1;
    const W = compact ? 700 : 820;
    const H = compact ? 300 : 410;
    const margin = { top: 24, right: 22, bottom: 42, left: 46 };
    const plotW = W - margin.left - margin.right;
    const plotH = H - margin.top - margin.bottom;
    const xPos = index => history.length > 1 ? margin.left + (index / (history.length - 1)) * plotW : margin.left + plotW / 2;
    const yPos = pct => margin.top + plotH - (pct / 100) * plotH;
    const ct = chartTheme();
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.appendChild(svgEl('rect', { x: margin.left, y: margin.top, width: plotW, height: plotH, rx: 10, fill: ct.backdropCard }));

    for (let i = 0; i <= 4; i++) {
      const value = 25 * i;
      const y = yPos(value);
      svg.appendChild(svgEl('line', { x1: margin.left, y1: y, x2: margin.left + plotW, y2: y, stroke: ct.gridLine, 'stroke-width': 1 }));
      const label = svgEl('text', { x: margin.left - 9, y: y + 4, 'text-anchor': 'end', class: 'rank-hist-week-label' });
      label.textContent = value + '%';
      svg.appendChild(label);
    }
    history.forEach((h, index) => {
      const x = xPos(index);
      svg.appendChild(svgEl('line', { x1: x, y1: margin.top, x2: x, y2: margin.top + plotH, stroke: ct.gridLine, 'stroke-width': 1, 'stroke-dasharray': '3,4' }));
      const label = svgEl('text', { x, y: margin.top + plotH + 20, 'text-anchor': 'middle', class: 'rank-hist-week-label' });
      label.textContent = wkAxis(h.round);
      svg.appendChild(label);
    });
    svg.appendChild(svgEl('rect', { x: margin.left, y: margin.top, width: plotW, height: plotH, rx: 10, fill: 'none', stroke: ct.gridBorder, 'stroke-width': 1.5 }));
    const yTitle = svgEl('text', { x: 13, y: margin.top + plotH / 2, 'text-anchor': 'middle', class: 'rank-hist-axis-label', transform: `rotate(-90 13 ${margin.top + plotH / 2})` });
    yTitle.textContent = isKorean ? '우승확률 →' : 'Title chance →';
    svg.appendChild(yTitle);

    let colorIndex = 0;
    const lines = teams.map(team => {
      const color = titleProbColor(team.nameEn, colorIndex++);
      const coords = history.map((h, index) => ({ round: h.round, pct: h.championPct[team.nameEn] || 0, x: xPos(index) }));
      coords.forEach(c => { c.y = yPos(c.pct); });
      return { team, color, coords };
    });
    lines.forEach(line => {
      const path = svgEl('path', { d: straightPath(line.coords), stroke: line.color, fill: 'none', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', class: 'points-hist-line' });
      path.dataset.teamKey = line.team.nameEn;
      svg.appendChild(path);
      line.dots = line.coords.map(c => {
        const dot = svgEl('circle', { cx: c.x, cy: c.y, r: compact ? 4.5 : 3.5, fill: line.color, stroke: '#fff', 'stroke-width': 1.4, class: 'points-hist-dot' });
        dot.dataset.teamKey = line.team.nameEn;
        const title = svgEl('title', {});
        title.textContent = `${isKorean ? line.team.nameKo : line.team.nameEn} · ${isKorean ? `${wkKo(c.round)}` : `${wkEn(c.round, 'Week', ' ')}`}: ${leagueProbabilityText(c.pct, isKorean)}`;
        dot.appendChild(title);
        svg.appendChild(dot);
        return dot;
      });
      line.path = path;
    });
    animateHistoryLines(svg, lines);
    const applyHighlight = teamKey => {
      lines.forEach(line => {
        const active = !teamKey || line.team.nameEn === teamKey;
        line.path.classList.toggle('dimmed', !active);
        line.path.classList.toggle('highlighted', !!teamKey && active);
        line.dots.forEach(dot => dot.classList.toggle('dimmed', !active));
      });
      if (legendEl) legendEl.querySelectorAll('.points-hist-chip').forEach(chip => chip.classList.toggle('dimmed', !!teamKey && chip.dataset.teamKey !== teamKey));
    };
    if (legendEl) {
      lines.forEach(line => {
        const chip = document.createElement('div');
        chip.className = 'rank-hist-chip points-hist-chip';
        chip.dataset.teamKey = line.team.nameEn;
        chip.innerHTML = `<span class="chip-dot" style="background:${line.color}"></span><span>${(isKorean ? line.team.nameKo : line.team.nameEn).replace(/\s*FC$/i, '')}</span>`;
        chip.addEventListener('click', () => {
          titleProbHistHighlighted = titleProbHistHighlighted === line.team.nameEn ? null : line.team.nameEn;
          applyHighlight(titleProbHistHighlighted);
        });
        legendEl.appendChild(chip);
      });
      applyHighlight(titleProbHistHighlighted);
    }
  }

  function renderTeamPointsHistoryChart(svgId, team) {
    renderPointsHistorySvg(document.getElementById(svgId), team ? [team] : [], null);
  }


  // ===== 통계 상세 모달 (Stat Detail Modal) =====

  // 모달 종류별 설정. 새 통계 항목을 추가하려면 이 객체에 항목만 추가하면 됩니다.
  // (statsData의 key와 동일한 이름을 사용)
  const MODAL_CONFIG = {
    goalsFor: {
      titleKo: "경기당 득점 (전체)", titleEn: "GOALS PER GAME (Full List)",
      header1Ko: "총 득점", header1En: "TOTAL",
      header2Ko: "경기당", header2En: "PER GAME",
    },
    goalsAgainst: {
      titleKo: "경기당 실점 (전체)", titleEn: "GOALS CONCEDED PER GAME (Full List)",
      header1Ko: "총 실점", header1En: "TOTAL",
      header2Ko: "경기당", header2En: "PER GAME",
    },
    cs: {
      titleKo: "무실점 경기수 (전체)", titleEn: "CLEAN SHEETS (Full List)",
      header1Ko: "무실점", header1En: "CLEAN SHEETS",
      // header2 없음 (단일 컬럼 통계)
    },
    fts: {
      titleKo: "무득점 경기수 (전체)", titleEn: "FAILED TO SCORE (Full List)",
      header1Ko: "무득점", header1En: "FAILED TO SCORE",
    },
    ppg: {
      titleKo: "경기당 승점 (전체)", titleEn: "POINTS PER GAME (Full List)",
      header1Ko: "승점", header1En: "PTS",
      header2Ko: "경기당", header2En: "PPG",
    },
    pythag: {
      titleKo: "피타고리안 승점 (전체)", titleEn: "PYTHAGOREAN POINTS (Full List)",
      header1Ko: "기대 승점", header1En: "EXPECTED",
      header2Ko: "실제 대비", header2En: "+/-",
    },
    attackIdx: {
      titleKo: "공격 지수 (전체)", titleEn: "ATTACK INDEX (Full List)",
      header1Ko: "공격 지수", header1En: "ATTACK INDEX",
    },
    defenseIdx: {
      titleKo: "수비 지수 (전체)", titleEn: "DEFENSE INDEX (Full List)",
      header1Ko: "수비 지수", header1En: "DEFENSE INDEX",
    },
    scorerDep: {
      titleKo: "득점 의존도 (전체)", titleEn: "SCORER DEPENDENCE (Full List)",
      header1Ko: "의존도", header1En: "SHARE",
      header2Ko: "최다 득점자", header2En: "TOP SCORER",
    },
    streakWin: {
      titleKo: "연승 (전체)", titleEn: "WINNING STREAK (Full List)",
      header1Ko: "연승", header1En: "STREAK",
    },
    streakLoss: {
      titleKo: "연패 (전체)", titleEn: "LOSING STREAK (Full List)",
      header1Ko: "연패", header1En: "STREAK",
    },
    streakDraw: {
      titleKo: "연속 무승부 (전체)", titleEn: "DRAWING STREAK (Full List)",
      header1Ko: "연무", header1En: "STREAK",
    },
    streakUnbeaten: {
      titleKo: "무패 행진 (전체)", titleEn: "UNBEATEN STREAK (Full List)",
      header1Ko: "무패", header1En: "STREAK",
    },
    streakScoring: {
      titleKo: "연속 득점 (전체)", titleEn: "SCORING STREAK (Full List)",
      header1Ko: "연속 득점", header1En: "STREAK",
    },
    streakConceding: {
      titleKo: "연속 실점 (전체)", titleEn: "CONCEDING STREAK (Full List)",
      header1Ko: "연속 실점", header1En: "STREAK",
    },
  };

  function openModal(type) {
    const config = MODAL_CONFIG[type];
    if (!config) return;

    currentModalType = type;
    const modal = document.getElementById('statModal');
    const title = document.getElementById('modalTitle');
    const header1 = document.getElementById('modalStatHeader1');
    const header2 = document.getElementById('modalStatHeader2');

    title.textContent = isKorean ? config.titleKo : config.titleEn;
    header1.textContent = isKorean ? config.header1Ko : config.header1En;

    const hasHeader2 = config.header2Ko !== undefined;
    header2.style.display = hasHeader2 ? '' : 'none';
    if (hasHeader2) {
      header2.textContent = isKorean ? config.header2Ko : config.header2En;
    }

    renderStatsTable('modalTableBody', statsData[type], type);
    showModalAnimated(modal);
  }

  function closeModal() {
    currentModalType = null;
    closeModalAnimated(document.getElementById('statModal'));
  }

  // ===== 선수 득점 타임라인 모달 (Player Goal Timeline Modal) =====
  function openPlayerModal(key) {
    const player = topScorersData.find(p => p.key === key);
    if (!player) return;

    const newPlayerOpen = currentPlayerModalKey !== key;
    currentPlayerModalKey = key;

    const timeline = (playerGoalTimelines[key] || []).slice();

    document.getElementById('playerModalLogo').src = player.teamLogo;
    document.getElementById('playerModalLogo').alt = player.teamEn;
    document.getElementById('playerModalName').textContent = isKorean ? player.nameKo : player.nameEn;
    document.getElementById('playerModalTeam').textContent = isKorean ? player.teamKo : player.teamEn;
    document.getElementById('playerModalTotalGoals').textContent = player.goals;
    document.getElementById('playerModalMatches').textContent = timeline.length;

    const listEl = document.getElementById('playerTimeline');
    listEl.innerHTML = '';

    timeline.forEach(entry => {
      const weekLabel = isKorean ? `${wkKo(entry.weekNum)}` : `${wkEn(entry.weekNum, 'Week', ' ')}`;
      const oppName = isKorean ? entry.oppKo : entry.oppEn;
      const haClass = entry.homeAway === 'H' ? 'ha-home' : 'ha-away';
      const scoreLine = entry.homeAway === 'H'
        ? `${entry.homeScore} : ${entry.awayScore}`
        : `${entry.awayScore} : ${entry.homeScore}`;
      const pkTag = entry.isPk ? `<span class="timeline-pk-tag">PK</span>` : '';
      const goalsLabel = isKorean ? `${entry.goals}골` : (entry.goals > 1 ? `${entry.goals} goals` : `${entry.goals} goal`);

      const row = document.createElement('div');
      row.className = 'timeline-row';
      row.innerHTML = `
        <div class="timeline-round">
          <span class="timeline-round-label">${weekLabel}</span>
          ${entry.movedFromWeek ? `<span class="timeline-moved-tag">${isKorean ? `${wkKo(entry.movedFromWeek)} 경기` : `Wk ${entry.movedFromWeek} match`}</span>` : ''}
        </div>
        <div class="timeline-match">
          <span class="ha-badge ${haClass}">${entry.homeAway}</span>
          ${entry.oppLogo ? `<img class="team-logo team-logo-sm" src="${entry.oppLogo}" alt="${entry.oppEn}">` : ''}
          <span class="timeline-opp-name">${oppName}</span>
          <span class="timeline-score">${scoreLine}</span>
        </div>
        <div class="timeline-goals">
          <span class="timeline-goals-badge">${goalsLabel}</span>
          ${pkTag}
        </div>
      `;
      listEl.appendChild(row);
    });

    if (timeline.length === 0) {
      listEl.innerHTML = `<div class="timeline-empty">${isKorean ? '득점 기록이 없어요.' : 'No goal records.'}</div>`;
    }

    attachImageFallback();
    showModalAnimated(document.getElementById('playerModal'));
    if (newPlayerOpen) trackUtdAction('utd_player_open', 'scorer');
  }

  function closePlayerModal() {
    currentPlayerModalKey = null;
    closeModalAnimated(document.getElementById('playerModal'));
  }

  document.addEventListener('click', function(event) {
    const link = event.target.closest('.player-name-link');
    if (link && link.dataset.playerKey) {
      openRosterPlayerFromScorer(link.dataset.playerKey);
    }
  });

  // ===== 분석 이벤트 (GA4 + Microsoft Clarity) =====
  // index.html 에 이미 설치된 gtag(GA4)와 clarity 로 같은 이벤트를 한 번에 보냅니다.
  // - GA4: params 가 이벤트 매개변수로 전달됩니다(보고서에서 보려면 GA4 관리 > 맞춤 정의에서 등록 필요).
  // - Clarity: 이벤트는 이름만 받으므로 구분이 필요한 값은 clarityName 에 접미사로 넣습니다.
  // 두 도구가 차단되었거나(광고 차단 등) 아직 로드되지 않았어도 사이트 동작에는 영향이 없도록 조용히 건너뜁니다.
  // 개인정보는 보내지 않고 팀/선수 키, 칩 종류 같은 값만 사용합니다.
  function trackUtdAction(name, kind) {
    try { window.UTDAnalytics?.action(name, kind); } catch (_) { /* analytics must not interrupt UI */ }
  }

  function trackEvent(name, params, clarityName) {
    try {
      if (typeof window.gtag === 'function') window.gtag('event', name, params || {});
    } catch (e) { /* 분석 실패가 화면 동작을 막지 않도록 무시 */ }
    try {
      if (typeof window.clarity === 'function') window.clarity('event', clarityName || name);
    } catch (e) { /* 위와 동일 */ }
  }

  // Feature links can be rendered asynchronously; delegation covers both league and cup cards.
  function trackHighlightClick(event) {
    try {
      const a = event.target.closest?.('a.rmc-highlight-btn, a.rmd-act-hl');
      if (!a || (event.type === 'auxclick' && event.button !== 1)) return;
      const host = new URL(a.href).hostname.toLowerCase();
      if (['youtube.com','www.youtube.com','m.youtube.com','youtu.be'].includes(host)) trackUtdAction('utd_highlight_click','youtube');
    } catch (_) {}
  }
  document.addEventListener('click',trackHighlightClick);
  document.addEventListener('auxclick',trackHighlightClick);

  // ===== 경기 카드의 팀 이름/로고 → 팀 페이지 이동 =====
  // 카드 HTML에는 data-team-link(팀 영문명)만 심어두고, 실제 이동은 아래 위임 핸들러가
  // 처리합니다. 팀 이름에 따옴표가 들어가도(예: M'mbelwa) onclick 문자열 이스케이프 문제가 없습니다.
  function teamLinkAttrs(nameEn) {
    if (!nameEn) return '';
    return ` data-team-link="${escapeHtml(nameEn)}" role="link" tabindex="0"`;
  }

  function openTeamFromCardLink(el) {
    const nameEn = el && el.dataset ? el.dataset.teamLink : null;
    if (!nameEn) return;
    // 리그 순위표에 없는 팀이면 빈 화면으로 넘어가지 않도록 이동하지 않습니다.
    if (!leagueData.some(t => t.nameEn === nameEn)) return;
    trackEvent('team_link_click', {
      team_name: nameEn,
      source: el.classList.contains('round-bye-card') ? 'bye_card' : 'match_card',
      from_view: currentView
    });
    goToTeamInfo(nameEn);
  }

  document.addEventListener('click', function(event) {
    const el = event.target.closest('[data-team-link]');
    if (el) openTeamFromCardLink(el);
  });

  document.addEventListener('keydown', function(event) {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    const el = event.target.closest && event.target.closest('[data-team-link]');
    if (!el) return;
    event.preventDefault();
    openTeamFromCardLink(el);
  });

  // ===== 국가대표 뱃지용 국기 SVG 아이콘 (이모지 미지원 환경 대응) =====
  // countryCode: 'MW' 등 ISO 국가 코드. 필요한 국기가 늘어나면 이 함수에 case만 추가하면 됩니다.
  function getNationalFlagSvg(countryCode) {
    if (countryCode === 'MW') return buildMalawiFlagSvg();
    return '';
  }

  function buildMalawiFlagSvg() {
    const w = 30, h = 20;
    const stripeH = h / 3;
    const cx = w / 2, cy = stripeH / 2;
    const rInner = 2.2;
    const rOuter = stripeH / 2 - 0.3;
    const rayCount = 31; // 말라위 국기 태양의 광선 수
    const rays = [];
    for (let i = 0; i < rayCount; i++) {
      const a1 = (i / rayCount) * 2 * Math.PI;
      const aMid = ((i + 0.5) / rayCount) * 2 * Math.PI;
      const a2 = ((i + 1) / rayCount) * 2 * Math.PI;
      const x1 = (cx + rInner * Math.cos(a1)).toFixed(2);
      const y1 = (cy + rInner * Math.sin(a1)).toFixed(2);
      const xm = (cx + rOuter * Math.cos(aMid)).toFixed(2);
      const ym = (cy + rOuter * Math.sin(aMid)).toFixed(2);
      const x2 = (cx + rInner * Math.cos(a2)).toFixed(2);
      const y2 = (cy + rInner * Math.sin(a2)).toFixed(2);
      rays.push(`<polygon points="${x1},${y1} ${xm},${ym} ${x2},${y2}" fill="#CE1126"/>`);
    }
    return `<svg class="national-flag-icon" viewBox="0 0 ${w} ${h}" width="18" height="12" xmlns="http://www.w3.org/2000/svg">
      <rect x="0" y="0" width="${w}" height="${stripeH}" fill="#000000"/>
      <rect x="0" y="${stripeH}" width="${w}" height="${stripeH}" fill="#CE1126"/>
      <rect x="0" y="${stripeH * 2}" width="${w}" height="${stripeH}" fill="#339E35"/>
      ${rays.join('')}
      <circle cx="${cx}" cy="${cy}" r="${rInner}" fill="#CE1126"/>
    </svg>`;
  }

  // ===== 선수 모달: 도움 관계 =====
  // The modal and season tab share the league-only assist cards.
  function renderSquadPlayerAssistRelations(statsKey, hasNumber) {
    const titleEl = document.getElementById('squadPlayerModalAssistTitle');
    const bodyEl = document.getElementById('squadPlayerModalAssistBody');
    if (!titleEl || !bodyEl) return;
    const html = hasNumber ? uxPlayerAssists(computeAssistRelationsForPlayer(statsKey)) : '';
    bodyEl.innerHTML = html;
    titleEl.style.display = bodyEl.style.display = html ? '' : 'none';
  }

  // ===== 선수 모달: 팀 성적과의 관계 =====
  // 새로 입력할 데이터 없이 matchLineups(리그 라인업·결과)만으로 계산합니다.
  //  1) 선발과 결장 비교는 구단과 동일한 computeKeyPlayerImpact를 사용합니다.
  //  2) 골 넣은 경기: 이 선수가 골을 넣은 경기의 팀 승/무/패
  //  3) 함께 선발: 같은 경기에 같이 선발이었던 선수 중, 그때 팀 성적(경기당 승점)이 좋았던 순
  //     (거의 매 경기 선발인 선수가 항상 1~2위가 되지 않도록 횟수가 아니라 성적으로 정렬)
  // 선발 조합은 함께 네 경기 이상 선발로 뛴 선수 중에서 찾습니다.
  const SPM_IMPACT_PARTNERS = 3;
  const SPM_IMPACT_PARTNER_MIN = 4;   // 함께 선발이 이보다 적으면 우연일 수 있어 제외
  function computeSquadPlayerTeamResults(statsKey) {
    const key = String(statsKey);
    const keyOf = (p) => String(p.statKey || p.number);
    const rec = () => ({ n: 0, w: 0, d: 0, l: 0 });
    const add = (r, outcome) => { r.n++; if (outcome === 'W') r.w++; else if (outcome === 'D') r.d++; else r.l++; };
    const scored = rec();
    const partners = {};
    Object.keys(matchLineups || {}).forEach(roundKey => {
      const lu = matchLineups[roundKey];
      const parsed = lu ? parseLineupResult(lu.result) : null;
      if (!parsed) return;
      const me = (lu.starters || []).find(p => keyOf(p) === key);
      const sub = (lu.subsIn || []).find(p => keyOf(p) === key);
      if (me) {

        (lu.starters || []).forEach(p => {
          const k = keyOf(p);
          if (k === key) return;
          if (!partners[k]) partners[k] = rec();
          add(partners[k], parsed.outcome);
        });

      }
      const goals = ((me && me.goals) || []).length + ((sub && sub.goals) || []).length;
      if (goals > 0) add(scored, parsed.outcome);
    });
    const ppg = (r) => r.n ? (r.w * 3 + r.d) / r.n : 0;
    const partnerList = Object.keys(partners)
      .map(k => Object.assign({ key: k }, partners[k]))
      .filter(r => r.n >= SPM_IMPACT_PARTNER_MIN)
      .sort((a, b) => (ppg(b) - ppg(a)) || (b.n - a.n))
      .slice(0, SPM_IMPACT_PARTNERS);
    return { scored, partners: partnerList };
  }

  function renderSquadPlayerTeamResults(statsKey, hasNumber) {
    const titleEl = document.getElementById('squadPlayerModalImpactTitle');
    const bodyEl = document.getElementById('squadPlayerModalImpactBody');
    if (!titleEl || !bodyEl) return;
    const hide = () => { titleEl.style.display = 'none'; bodyEl.style.display = 'none'; bodyEl.innerHTML = ''; };
    if (!hasNumber || typeof parseLineupResult !== 'function') { hide(); return; }

    const r = computeSquadPlayerTeamResults(statsKey);
    const record = x => isKorean ? `${x.n}경기 · ${x.w}승 ${x.d}무 ${x.l}패` : `${x.n} games · ${x.w}W ${x.d}D ${x.l}L`;
    const parts = [uxTeamSplit(computeKeyPlayerImpact(statsKey))];
    if (r.scored.n) {
      const pct = Math.round(100 * r.scored.w / r.scored.n);
      parts.push(`<div class="ux-player ux-tile">
        <div class="ux-line"><span>${isKorean ? '득점한 날 팀 승률' : 'Win rate when scoring'}</span><strong>${pct}%</strong></div>
        <div class="ux-meter" aria-hidden="true"><i style="width:${pct}%"></i></div>
        <div class="ux-caption">${record(r.scored)}</div></div>`);
    }
    if (r.partners.length) {
      parts.push(`<div class="ux-player">
        <b>${isKorean ? '함께 선발로 뛴 동료' : 'Starting partners'}</b>
        ${r.partners.map(p => uxTeammate(p.key, record(p))).join('')}
        <div class="ux-caption">${isKorean ? `동시 선발 ${SPM_IMPACT_PARTNER_MIN}경기 이상 · 경기당 승점 순` : `At least ${SPM_IMPACT_PARTNER_MIN} starts together · ranked by points per match`}</div>
      </div>`);
    }
    if (!parts.some(Boolean)) { hide(); return; }
    bodyEl.innerHTML = parts.join('');
    titleEl.style.display = bodyEl.style.display = '';
  }

  // ===== 스쿼드 선수 통산 기록 모달 (Squad Player Career Stats Modal) =====
  // ===== Standalone squad player profile (PC-first, existing mobile modal retained) =====
  let desktopPlayerIdentifier = null;
  let desktopPlayerTab = 'overview';
  let desktopPlayerSeason = '26/27';
  let desktopPlayerIncludeFriendlies = false;
  function profileFriendlyToggleHtml(enabled) {
    return '<button type="button" class="dpp-friendly-toggle" data-profile-friendly role="switch" aria-checked="'+String(enabled)+'"><span>'+(isKorean?'친선경기 포함':'Include friendlies')+'</span><span class="dpp-friendly-track" aria-hidden="true"></span></button>';
  }
  function bindProfileFriendlyToggle(root, update) {
    const button = root.querySelector('[data-profile-friendly]');
    if (button) button.onclick = () => { update(); root.querySelector('[data-profile-friendly]')?.focus({preventScroll:true}); };
  }
  let desktopPlayerArchiveStatus = 'idle';
  let desktopPlayerSeasonRequest = 0;
  let desktopPlayerOrigin = null;
  let capturePlayerPageOrigin = () => ({ hash: location.hash.replace(/^#\/?/, ''), top: window.scrollY });
  const desktopPlayerTabs = ['overview', 'season', 'history', 'news'];
  const desktopPlayerFields = ['appearances', 'starts', 'subApps', 'goals', 'assists', 'captainCount', 'motmCount'];
  // Reviewed transparent source portraits: [natural width, natural height, safe lower crop fraction].
  // The fraction includes the crossed forearms/hands plus a little breathing room.
  // Hermes (9L) intentionally frames his raised arm and torso; the lower hanging arm can be cropped.
  // Do not reuse a crop for a different source/dimension; unknown photos use full height.
  const desktopPortraitFrames = {
    '1L.png': [525, 777, 0.925], '2L.png': [378, 581, 0.990], '3L.png': [341, 555, 0.940],
    '4L.png': [195, 362, 0.650], '5L.png': [363, 602, 0.870], '6L.png': [337, 547, 0.950],
    '7L.png': [360, 623, 0.840], '8L.png': [340, 568, 0.870], '9L.png': [245, 381, 0.760],
    '10L.png': [488, 660, 1.000], '11L.png': [342, 562, 0.880], '13L.png': [367, 595, 0.810],
    '15L.png': [356, 622, 0.830], '20L.png': [325, 582, 0.800], '21L.png': [273, 293, 1.000],
    '22L.png': [362, 551, 0.850], '25L.png': [360, 583, 0.910], '49L.png': [350, 563, 0.800],
    '66L.png': [341, 581, 0.810], '77L.png': [337, 566, 0.810], '80L.png': [357, 592, 0.820],
    '88L.png': [368, 690, 0.810], '90L.png': [352, 683, 0.770], '98L.png': [375, 572, 0.840],
    '99L.png': [382, 588, 0.800],
  };
  function findProfilePlayer(identifier) {
    const former = Array.isArray(formerSquadData) ? formerSquadData : [];
    const id = String(identifier);
    const f = /^F(\d+)$/.exec(id);
    const num = /^\d+$/.test(id) ? Number(id) : null;
    const player = f ? former.find(p => p.number === Number(f[1])) :
      num !== null ? (squadData.find(p => p.number === num) || former.find(p => p.number === num)) :
      [...squadData, ...former].find(p => p.number == null && p.nameEn === id);
    if (!player) return null;
    const isFormer = former.includes(player);
    const canonicalId = player.number == null ? player.nameEn : (isFormer ? 'F' : '') + player.number;
    return { player, isFormer, id: canonicalId, hasNumber: player.number != null };
  }
  function openSquadPlayerProfile(identifier) {
    return openDesktopPlayerProfile(identifier);
  }
  // Only our identified roster players have full profiles. Other clubs' scoring
  // timelines retain the original interface, rather than inventing roster data.
  function openRosterPlayerFromScorer(key) {
    const scorer = topScorersData.find(p => p.key === key);
    if (scorer && isMyTeamName(scorer.teamEn, scorer.teamKo)) {
      const norm = value => String(value || '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
      const names = new Set([scorer.nameKo, scorer.nameEn].map(norm).filter(Boolean));
      const found = [...squadData, ...formerSquadData].filter(p =>
        [p.nameKo,p.nameEn,...(p.aliasesKo || []),...(p.aliasesEn || [])].some(n => names.has(norm(n))));
      if (found.length === 1) {
        const p = found[0];
        return openDesktopPlayerProfile(p.number == null ? p.nameEn : (formerSquadData.includes(p) ? 'F' : '') + p.number);
      }
    }
    openPlayerModal(key);
    return false;
  }
  function openDesktopPlayerProfile(identifier, fromRoute = false) {
    const context = findProfilePlayer(identifier);
    if (!context) return false;
    if (currentView !== 'player' || desktopPlayerIdentifier !== context.id) {
      desktopPlayerTab = 'overview';
      desktopPlayerSeason = '26/27';
      desktopPlayerIncludeFriendlies = false;
      desktopPlayerArchiveStatus = 'idle';
      ++desktopPlayerSeasonRequest;
      desktopPlayerOrigin = fromRoute ? history.state?.playerOrigin || null : capturePlayerPageOrigin();
    }
    desktopPlayerIdentifier = context.id;
    // A lineup link may originate inside the fixture modal. Its URL is kept as
    // the return destination but no overlay is left above the standalone page.
    if (currentView === 'match') {
      dismissLinkedFixtureForNavigation();
    }
    if (currentSquadPlayerModalNumber !== null) closeSquadPlayerModal();
    if (currentPlayerModalKey !== null) closePlayerModal();
    showView('player');
    if (!fromRoute) trackUtdAction('utd_player_open', context.isFormer ? 'former_squad' : 'squad');
    return true;
  }
  function backFromDesktopPlayer() {
    if (history.state?.playerOrigin && desktopPlayerOrigin) { history.back(); return; }
    currentTeamInfoKey = REPORT_TEAM_EN;
    currentTeamInfoTab = 'squad';
    showView('squad');
    applyTeamInfoTab('squad');
  }
  function emptyPlayerProfileStats() {
    return { appearances:0, starts:0, subApps:0, goals:0, assists:0, captainCount:0, motmCount:0, history:[] };
  }
  function getSquadPlayerFriendlyStats(player, isFormerPlayer, hasNumber) {
    const friendlyStats = emptyPlayerProfileStats();
    if (!isFormerPlayer && hasNumber && typeof CLUB_FRIENDLIES !== 'undefined') {
      for (const m of CLUB_FRIENDLIES) {
        if (!Number.isInteger(m.homeScore) || !Number.isInteger(m.awayScore)) continue;
        const mineHome = isMyTeamName(m.home, m.homeKo);
        if (!mineHome && !isMyTeamName(m.away, m.awayKo)) continue;
        const source = m.startingXISource;
        const starter = source?.sameStartersConfirmed && source.starters?.find(p => p.number === player.number && p.nameKo === player.nameKo);
        const goals = (m.goals || []).filter(g => g.number === player.number && g.nameKo === player.nameKo);
        if (!starter && !goals.length) continue;
        const gf = mineHome ? m.homeScore : m.awayScore, ga = mineHome ? m.awayScore : m.homeScore;
        friendlyStats.appearances++; friendlyStats.starts += starter ? 1 : 0;
        friendlyStats.goals += goals.length;
        friendlyStats.history.push({ _friendly: true, fixture: m, date: m.date, roundKey: m.id, opponentKo: mineHome ? m.awayKo : m.homeKo, opponentEn: mineHome ? m.away : m.home, result: `${gf} : ${ga} ${gf > ga ? '승' : gf < ga ? '패' : '무'}`, wasStarter: !!starter, goals: goals.length, assists: 0 });
      }
    }
    return friendlyStats;
  }
  function getDesktopPlayerStats(context, includeFriendlies = false) {
    const { player, hasNumber, isFormer } = context;
    const read = stats => hasNumber ? (stats?.[context.id] || emptyPlayerProfileStats()) : null;
    const league = read(squadPlayerStats), cup = read(squadPlayerStatsCup);
    const fa = read(squadPlayerStatsByCup.faCup2627), mmbelwa = read(squadPlayerStatsByCup.mmbelwaCup);
    const friendly = hasNumber ? getSquadPlayerFriendlyStats(player, isFormer, hasNumber) : null;
    const sum = (...rows) => hasNumber ? Object.fromEntries(desktopPlayerFields.map(key => [key, rows.reduce((n,r) => n + (r?.[key] || 0),0)])) : null;
    const otherCup = hasNumber ? Object.fromEntries(desktopPlayerFields.map(key => [key,Math.max(0,(cup[key] || 0)-(fa[key] || 0)-(mmbelwa[key] || 0))])) : null;
    const groupedCupHistory = [...(fa?.history || []), ...(mmbelwa?.history || [])];
    const assignedKeys = new Set(groupedCupHistory.map(h => h.roundKey));
    const unknownCup = (cup?.history || []).filter(h => !assignedKeys.has(h.roundKey)).map(h => ({...h, cupId:'cup'}));
    const histories = [
      ...(league?.history || []).map(h => ({...h, cupId:'league', date: findOurLineupMatch(h.roundKey,{opponentKo:h.opponentKo})?.kickoffDate || ''})),
      ...groupedCupHistory, ...unknownCup,
      ...(includeFriendlies ? (friendly?.history || []).map(h => ({...h, cupId:'friendly'})) : [])
    ].sort((a,b) => (b.date || '').localeCompare(a.date || '') || (b.weekNum || 0)-(a.weekNum || 0));
    return { league, cup, fa, mmbelwa, friendly, otherCup, official:sum(league,cup), total:sum(league,cup,friendly), histories };
  }
  // The 25/26 archive contains match scores and named goals, not lineup/assist data.
  // Eligibility is independent of goals or appearances. Never equate missing data with zero.
  function canViewPreviousPlayerSeason(player) {
    return !['Desire Enosi', 'James Hermes', 'Kelvin Banda'].includes(player.nameEn);
  }
  function getArchivedPlayerGoals(player, matches) {
    const norm = value => String(value || '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
    const names = new Set([player.nameKo, player.nameEn, ...(player.aliasesKo || []), ...(player.aliasesEn || [])].map(norm).filter(Boolean));
    const histories = [];
    for (const match of matches || []) {
      if (match.forfeit) continue;
      const goals = (match.scorers || []).filter(s => names.has(norm(s.n))).length;
      if (goals) histories.push({ date: match.date, opponentEn: match.opp, result: match.us+' : '+match.them+' '+({W:'승',D:'무',L:'패'}[match.res] || ''), goals });
    }
    histories.sort((a,b) => String(b.date || '').localeCompare(String(a.date || '')));
    return { goals: histories.reduce((n,h) => n+h.goals,0), histories };
  }
  function selectDesktopPlayerSeason(value, focus = false) {
    const context = findProfilePlayer(desktopPlayerIdentifier);
    if (!context || currentView !== 'player') return;
    desktopPlayerSeason = value === '25/26' && canViewPreviousPlayerSeason(context.player) ? '25/26' : '26/27';
    const request = ++desktopPlayerSeasonRequest;
    desktopPlayerArchiveStatus = desktopPlayerSeason === '25/26' && !archiveDataReady() ? 'loading' : 'idle';
    renderDesktopPlayerProfile();
    if (focus) document.querySelector('#playerProfileView [data-dpp-season][aria-pressed="true"]')?.focus();
    if (desktopPlayerArchiveStatus !== 'loading') return;
    loadArchiveData().then(ok => {
      if (request !== desktopPlayerSeasonRequest || currentView !== 'player' || desktopPlayerIdentifier !== context.id || desktopPlayerSeason !== '25/26') return;
      desktopPlayerArchiveStatus = ok ? 'idle' : 'error';
      const focused = document.activeElement?.matches('[data-dpp-season]');
      renderDesktopPlayerProfile();
      if (focused) document.querySelector('#playerProfileView [data-dpp-season][aria-pressed="true"]')?.focus();
    });
  }
  function desktopPlayerCompetition(id, short = false) {
    const name = {
      league:['리그 원','League One'], faCup2627:[short?'FA컵':'대통령배 FA컵','FA Cup'],
      mmbelwaCup:['음벨와컵','M’mbelwa Cup'], friendly:['친선경기','Friendly'],
      cup:['기타 컵 기록','Other cup records'], official:['공식 경기 합계','Official total'], total:['전체 합계','Overall total']
    }[id] || ['컵대회','Cup'];
    return name[isKorean ? 0 : 1];
  }
  function desktopPlayerNewsHtml(context, limit) {
    const feed = readChitekoFeed();
    if (!feed) return '<p class="dpp-empty">'+(isKorean?'관련 기사 데이터를 불러오는 중이거나 아직 제공되지 않아요.':'Related news is loading or unavailable.')+'</p>';
    const p = context.player;
    const names = [p.nameKo,p.nameEn,...(p.aliasesKo || []),...(p.aliasesEn || [])].map(n => String(n || '').normalize('NFKC').toLowerCase()).filter(n => n.length >= (context.minNameLength || 4));
    const seen = new Set();
    const articles = [...feed.articles,...feed.archive].filter(a => {
      if (!a?.id || seen.has(a.id) || !['active','archived'].includes(a.status)) return false;
      seen.add(a.id);
      const text = [a.ko,a.en].map(x => [x?.title,x?.subtitle,...(x?.paragraphs || [])].join(' ')).join(' ').normalize('NFKC').toLowerCase();
      return names.some(n => text.includes(n)) || !!context.relatedArticle?.(a);
    }).sort((a,b) => String(b.firstPublishedAt || b.updatedAt || '').localeCompare(String(a.firstPublishedAt || a.updatedAt || ''))).slice(0,limit);
    if (!articles.length) return '<p class="dpp-empty">'+(isKorean?'관련 기사가 아직 없어요.':'No related news yet.')+'</p>';
    return '<div class="dpp-news-list">'+articles.map(a => {
      const title = (isKorean ? a.ko?.title : a.en?.title) || a.ko?.title || a.en?.title || '';
      const date = String(a.firstPublishedAt || a.updatedAt || '').slice(0,10);
      return '<a class="dpp-news-link" href="#/news/article/'+encodeURIComponent(a.id)+'"><span>'+escapeHtml(title)+'</span><time>'+escapeHtml(date)+'</time></a>';
    }).join('')+'</div>';
  }
  function refreshDesktopPlayerNews() {
    if (currentView !== 'player') return;
    const context = findProfilePlayer(desktopPlayerIdentifier);
    if (!context) return;
    document.querySelectorAll('#playerProfileView [data-dpp-news]').forEach(el => { el.innerHTML=desktopPlayerNewsHtml(context, Number(el.dataset.dppNews)); });
  }
  function setDesktopPlayerTab(tab, focus = false) {
    desktopPlayerTab = desktopPlayerTabs.includes(tab) ? tab : 'overview';
    const root = document.getElementById('playerProfileView');
    root.querySelectorAll('[data-dpp-tab]').forEach(button => {
      const selected = button.dataset.dppTab === desktopPlayerTab;
      button.setAttribute('aria-selected',String(selected)); button.tabIndex=selected ? 0 : -1;
      if (selected && focus) button.focus();
    });
    root.querySelectorAll('[data-dpp-panel]').forEach(panel => {panel.hidden=panel.dataset.dppPanel !== desktopPlayerTab;});
  }
  function renderDesktopPlayerProfile() {
    const root = document.getElementById('playerProfileView');
    const context = findProfilePlayer(desktopPlayerIdentifier);
    if (!root || !context) return;
    root.classList.remove('is-coach-profile');
    const { player:p, hasNumber, isFormer } = context;
    const t = (ko,en) => isKorean ? ko : en;
    const esc = escapeHtml;
    const past = desktopPlayerSeason === '25/26' && canViewPreviousPlayerSeason(p);
    const archiveMatches = past && archiveDataReady() ? ARCHIVE_2526.chizumuluMatches : null;
    const archived = Array.isArray(archiveMatches) ? getArchivedPlayerGoals(p, archiveMatches) : null;
    const includeFriendlies = !past && desktopPlayerIncludeFriendlies;
    const stats = past ? {league:null, cup:null, fa:null, mmbelwa:null, friendly:null, otherCup:null, official:archived ? {goals:archived.goals} : null, total:null, histories:[]} : getDesktopPlayerStats(context, includeFriendlies);
    const empty = '–';
    const val = (obj,k) => obj == null || (past && obj[k] == null) ? empty : String(obj[k] || 0);
    const seasonSelector = canViewPreviousPlayerSeason(p)
      ? '<div class="dpp-season-switch" role="group" aria-label="'+t('기록 시즌','Record season')+'">'+['26/27','25/26'].map(season=>'<button type="button" data-dpp-season="'+season+'" aria-pressed="'+String(season===(past?'25/26':'26/27'))+'">20'+season+'</button>').join('')+'</div>'
      : '<span class="dpp-season-fixed">2026/27</span>';
    const seasonHeader = '<div class="dpp-season-header"><span class="dpp-season-scope">'+(past?t('확인된 리그 득점','Recorded league goals'):(includeFriendlies?t('공식전 및 친선경기 기록','Official and friendly stats'):t('공식 경기 기록','Official match stats')))+'</span>'+seasonSelector+'</div>'+(!past?'<div class="dpp-friendly-row">'+profileFriendlyToggleHtml(includeFriendlies)+'</div>':'');
    const archiveNote = t('지난 시즌 리그 득점자 자료만 집계합니다. 출전·선발·도움 및 컵·친선 기록은 미확인(–)이며, 기록된 득점 수는 실제 전체 득점과 다를 수 있습니다.','Only recorded prior-season league scorers are counted. Appearances, starts, assists, cup and friendly stats are unknown (–); recorded goals may differ from the actual total.');
    const archiveStatus = archived ? '' : '<p class="dpp-empty" role="status">'+(desktopPlayerArchiveStatus==='loading'?t('지난 시즌 기록 불러오는 중…','Loading previous season…'):t('지난 시즌 기록을 불러올 수 없어요.','Previous-season data unavailable.'))+(desktopPlayerArchiveStatus==='error'?' <button type="button" data-dpp-season-retry>'+t('다시 시도','Retry')+'</button>':'')+'</p>';
    const special = isFormer ? (FORMER_STATUS_LABEL[p.status] || FORMER_STATUS_LABEL.released) : null;
    const move = (typeof squadMoveHistory !== 'undefined' ? squadMoveHistory : []).filter(e => e.nameEn === p.nameEn);
    const latestMove = move[move.length-1];
    const club = leagueData.find(team => team.nameEn === REPORT_TEAM_EN);
    const clubName = club ? t(club.nameKo,club.nameEn) : REPORT_TEAM_EN;
    const position = POSITION_LABEL[p.position] || {};
    const positionName = t(position.ko,position.en) || p.position || empty;
    const profileName = t(p.nameKo,p.nameEn) || p.nameEn;
    const field = (label, value) => '<div><dt>'+esc(label)+'</dt><dd>'+esc(value || empty)+'</dd></div>';
    const card = (title,body) => '<article class="dpp-card"><h3>'+esc(title)+'</h3>'+body+'</article>';
    const rows = [['league',stats.league],['faCup2627',stats.fa],['mmbelwaCup',stats.mmbelwa]];
    if (stats.otherCup && desktopPlayerFields.some(k => stats.otherCup[k])) rows.push(['cup',stats.otherCup]);
    if (includeFriendlies) rows.push(['friendly',stats.friendly]);
    rows.push(['official',stats.official]);
    if (includeFriendlies) rows.push(['total',stats.total]);
    const header = labels => '<thead><tr>'+labels.map(l => '<th scope="col">'+esc(l)+'</th>').join('')+'</tr></thead>';
    const records = past ? '<p class="dpp-card-meta">'+t('2025/26 시즌 · 확인된 리그 득점 기록','2025/26 season · recorded league goals')+'</p>'+archiveStatus+'<div class="dpp-table-wrap"><table class="dpp-table">'+header([t('대회','Competition'),t('출전','Apps'),t('선발','Starts'),t('득점','Goals'),t('도움','Assists')])+'<tbody><tr><th scope="row">'+t('리그','League')+'</th><td>–</td><td>–</td><td>'+val(stats.official,'goals')+'</td><td>–</td></tr><tr><th scope="row">'+t('컵','Cup')+'</th><td>–</td><td>–</td><td>–</td><td>–</td></tr></tbody></table></div><p class="dpp-note">'+archiveNote+'</p>' : '<p class="dpp-card-meta">'+t('2026/27 시즌 · 확인된 경기 기록 기준','2026/27 season · recorded match data')+'</p><div class="dpp-table-wrap"><table class="dpp-table">'+header([t('대회','Competition'),t('출전','Apps'),t('선발','Starts'),t('득점','Goals'),t('도움','Assists')])+'<tbody>'+rows.map(([id,r]) =>
      '<tr class="'+(id==='official'||id==='total'?'dpp-total':'')+'"><th scope="row">'+esc(desktopPlayerCompetition(id))+'</th><td>'+val(r,'appearances')+'</td><td>'+val(r,'starts')+'</td><td>'+val(r,'goals')+'</td><td>'+(id==='friendly'?empty:val(r,'assists'))+'</td></tr>').join('')+'</tbody></table></div><p class="dpp-note">'+(includeFriendlies?t('친선 도움·미확인 교체는 집계하지 않음. 전체 도움은 확인된 공식전 기록만 표시.','Friendly assists and unconfirmed substitutions are excluded. Total assists include recorded official matches only.'):t('확인된 공식전 기록만 집계.','Recorded official matches only.'))+'</p>';
    const matches = (limit) => {
      if (past) {
        if (!archived) return archiveStatus;
        const hs = archived.histories.slice(0,limit);
        if (!hs.length) return '<p class="dpp-empty">'+t('확인된 득점 기록이 없어요. 출전 여부는 알 수 없습니다.','No recorded goals. Appearances are unknown.')+'</p>';
        return '<div class="dpp-table-wrap"><table class="dpp-table dpp-history-table">'+header([t('일자','Date'),t('상대','Opponent'),t('결과','Result'),t('득점','Goals')])+'<tbody>'+hs.map(h=>{
          const name=t(archiveKoName(h.opponentEn)||h.opponentEn,h.opponentEn);
          const result=t(h.result,h.result.replace('승','W').replace('무','D').replace('패','L'));
          return '<tr><td>'+esc(h.date||empty)+'</td><td>'+esc(name)+'</td><td>'+esc(result)+'</td><td data-dpp-label="'+t('득점','Goals')+'">'+val(h,'goals')+'</td></tr>';
        }).join('')+'</tbody></table></div><p class="dpp-note">'+t('득점자 확인 경기만 표시 · 전체 출전 목록이 아닙니다.','Named scoring matches only · not a complete appearance history.')+'</p>';
      }
      const hs = stats.histories.slice(0,limit);
      if (!hs.length) return '<p class="dpp-empty">'+t('등록된 출전 기록이 없어요.','No recorded appearances.')+'</p>';
      return '<div class="dpp-table-wrap"><table class="dpp-table dpp-history-table">'+header([t('일자 / 대회','Date / Competition'),t('상대','Opponent'),t('결과','Result'),t('출전','Role'),t('득점','Goals'),t('도움','Assists')])+'<tbody>'+hs.map(h => {
        const team = leagueData.find(x => x.nameKo === h.opponentKo || x.nameEn === h.opponentEn);
        const name = team ? t(team.nameKo,team.nameEn) : t(h.opponentKo,h.opponentEn || h.opponentKo);
        const round = h.cupId === 'league' ? t(wkKo(h.weekNum),wkEn(h.weekNum,'Week',' ')) : t(h.roundLabelKo,h.roundLabelEn);
        const result = t(h.result, String(h.result || '').replace('승','W').replace('무','D').replace('패','L')) || empty;
        const crest = team?.logoSrc || (h.opponentEn ? getTeamLogo(h.opponentEn) : '');
        return '<tr><td><div class="dpp-match-date">'+esc(h.date || round || empty)+'</div><small>'+esc(desktopPlayerCompetition(h.cupId,true))+'</small></td><td><span class="dpp-opponent">'+(crest?'<img src="'+esc(crest)+'" alt="" loading="lazy">':'')+esc(name || empty)+'</span></td><td>'+esc(result)+'</td><td data-dpp-label="'+t('출전','Role')+'">'+t(h.wasStarter?'선발':h._friendly?'출전':'교체',h.wasStarter?'Start':h._friendly?'Played':'Sub')+'</td><td data-dpp-label="'+t('득점','Goals')+'">'+val(h,'goals')+'</td><td data-dpp-label="'+t('도움','Assists')+'">'+(h._friendly?empty:val(h,'assists'))+'</td></tr>';
      }).join('')+'</tbody></table></div>';
    };
    const info = '<dl class="dpp-facts">'+field(t('구단','Club'),clubName)+field(t('포지션','Position'),positionName)+field(t('등번호','Number'),hasNumber?String(p.number):empty)+field(t('국적','Nationality'),p.nationalityKo || p.nationalityEn ? t(p.nationalityKo,p.nationalityEn):empty)+field(t('이전 소속팀','Previous club'),latestMove?t(latestMove.clubKo,latestMove.clubEn):empty)+field(t('입단일','Joined'),latestMove?.date)+
      (p.isLoan?field(t('원소속팀','Parent club'),t(p.loanClubKo,p.loanClubEn)):'')+(latestMove?.contractEndSeason?field(t('계약 종료 시즌','Contract through'),latestMove.contractEndSeason):'')+'</dl>';
    const moveHtml = move.length ? '<ol class="dpp-moves">'+move.slice().reverse().map(m => '<li><strong>'+esc(t(m.clubKo,m.clubEn) || empty)+'</strong><span>'+esc(m.date || t('영입일 미확인','Date unconfirmed'))+' · '+esc(({signed:t('영입','Signed'),loan:t('임대','Loan'),returned:t('복귀','Returned'),released:t('방출','Released'),terminated:t('계약종료','Terminated')})[m.type] || m.type)+'</span></li>').join('')+'</ol>' : '<p class="dpp-empty">'+t('등록된 이적 이력이 없어요.','No recorded transfers.')+'</p>';
    const labels = {overview:t('개요','Overview'),season:t('시즌 기록','Season stats'),history:t('경기 기록','Match history'),news:t('관련 뉴스','Related news')};
    const panel = (key,body) => '<section id="dpp-panel-'+key+'" role="tabpanel" data-dpp-panel="'+key+'" aria-labelledby="dpp-tab-'+key+'"'+(key!==desktopPlayerTab?' hidden':'')+'>'+body+'</section>';
    const league = stats.league;
    const extra = [
      [t('교체 출전','Sub appearances'),val(stats.official,'subApps')],
      [t('MOTM','MOTM'),val(stats.official,'motmCount')],
      [t('주장 출전','Captain appearances'),val(stats.official,'captainCount')],
      [t('이달의 선수','Player of the month'),val(league,'potmCount')],
      [t('이달의 골','Goal of the month'),val(league,'gotmCount')]
    ];
    if (!past && p.position==='GK' && hasNumber && !isFormer) {
      const gk = computeGoalkeeperRecords().find(r=>r.number===p.number);
      extra.push([t('리그 선발 GK 클린시트','League GK clean sheets (starts)'),String(gk?.cleanSheets || 0)],[t('리그 선발 GK 실점','League GK goals conceded'),String(gk?.goalsConceded || 0)]);
    }
    const officialMetrics = '<dl class="dpp-facts">'+extra.map(([k,v])=>field(k,v)).join('')+'</dl>';
    const statKey = isFormer ? context.id : p.number;
    const relation = !past && hasNumber ? computeAssistRelationsForPlayer(statKey) : null;
    const assistHtml = uxPlayerAssists(relation);
    const impactHtml = !past && hasNumber ? uxTeamSplit(computeKeyPlayerImpact(statKey)) : '';
    const formHistory = stats.histories.slice(0,12).reverse();
    const formHtml = formHistory.length ? '<div class="dpp-form">'+formHistory.map(h=>{
      const won=/승|W$/.test(h.result||''),lost=/패|L$/.test(h.result||''),draw=/무|D$/.test(h.result||'');
      return '<span class="dpp-form-item '+(won?'is-win':lost?'is-loss':'is-draw')+'" title="'+esc((h.opponentKo || h.opponentEn || '')+' '+(h.result || ''))+'"><b>'+t(won?'승':lost?'패':draw?'무':'–',won?'W':lost?'L':draw?'D':'–')+'</b><small>'+esc(h.date ? h.date.slice(5) : h.weekNum ? String(h.weekNum) : '')+'</small></span>';
    }).join('')+'</div><p class="dpp-note">'+t('등록된 최근 출전 기준','Latest recorded appearances')+'</p>' : '<p class="dpp-empty">'+t('등록된 출전 기록이 없어요.','No recorded appearances.')+'</p>';
    root.innerHTML = '<div class="dpp-crumb"><button type="button" data-dpp-back>‹ '+t('뒤로가기','Back')+'</button><span>'+esc(clubName)+' / '+t('선수 프로필','Player profile')+'</span><button type="button" class="dpp-share" data-dpp-share>'+t('공유','Share')+'</button></div>'+
      '<header class="dpp-hero"><div class="dpp-hero-number" aria-hidden="true">'+esc(hasNumber?String(p.number):'')+'</div><div class="dpp-hero-copy"><div class="dpp-team"><img src="'+esc(club?.logoSrc || 'dd.svg')+'" alt="">'+esc(clubName)+'</div><div class="dpp-kicker">'+esc(hasNumber?String(p.number):empty)+' <span>|</span> '+esc(p.position || empty)+'</div><h2 id="dpp-player-name">'+esc(p.nameEn || profileName)+'</h2>'+(isKorean&&p.nameKo?'<p class="dpp-korean-name">'+esc(p.nameKo)+'</p>':'')+'<div class="dpp-tags"><span>'+esc(positionName)+'</span>'+(p.isCaptain?'<span>'+t('주장','Captain')+'</span>':'')+(p.isLoan?'<span>'+t('임대','On loan')+'</span>':'')+(p.isInjured?'<span>'+t('부상','Injured')+'</span>':'')+(special?'<span>'+esc(t(special.ko,special.en))+'</span>':'')+(p.nationalBadge?'<span>'+esc(t(p.nationalBadge.labelKo,p.nationalBadge.labelEn))+'</span>':'')+'</div></div><div class="dpp-portrait"><span class="dpp-placeholder" aria-hidden="true"></span><img id="dpp-player-photo" alt="'+esc(profileName)+'" hidden></div></header>'+
      '<section class="dpp-season-card">'+seasonHeader+'<div class="dpp-stat-strip" aria-label="'+(past?t('지난 시즌 확인된 리그 기록','Recorded previous-season league stats'):(includeFriendlies?t('공식전 및 친선경기 핵심 기록','Official and friendly match stats'):t('공식 경기 핵심 기록','Official match stats')))+'">'+[[t('출전','Apps'),'appearances'],[t('선발','Starts'),'starts'],[t('득점','Goals'),'goals'],[t('도움','Assists'),'assists']].map(([label,key])=>'<div><span>'+label+'</span><strong>'+val(includeFriendlies?stats.total:stats.official,key)+'</strong></div>').join('')+'</div></section>'+
      '<div class="dpp-tabs" role="tablist" aria-label="'+t('선수 정보','Player information')+'">'+desktopPlayerTabs.map(key=>'<button id="dpp-tab-'+key+'" type="button" role="tab" data-dpp-tab="'+key+'" aria-controls="dpp-panel-'+key+'">'+labels[key]+'</button>').join('')+'</div>'+
      panel('overview','<div class="dpp-grid"><div class="dpp-column">'+card(t('대회별 기록','Competition stats'),records)+card(past?t('최근 득점 경기','Recent scoring matches'):t('최근 경기','Recent matches'),matches(5))+'</div><div class="dpp-column">'+card(t('선수 정보','Player information'),info)+card(t('관련 뉴스','Related news'),'<div data-dpp-news="3">'+desktopPlayerNewsHtml(context,3)+'</div>')+card(t('이적 이력','Transfer history'),moveHtml)+'</div></div>')+
      panel('season','<div class="dpp-grid"><div class="dpp-column">'+card(t('대회별 시즌 기록','Season stats by competition'),records)+(past?card(t('득점 경기','Scoring matches'),matches(12)):card(t('최근 출전 흐름','Recent form'),formHtml))+(impactHtml?card(t('선발·결장 때 팀 성적','League team results'),impactHtml):'')+'</div><div class="dpp-column">'+card(t('공식 경기 세부 기록','Official match details'),officialMetrics)+(assistHtml?card(t('리그 도움 기록','League assist connections'),assistHtml):'')+'</div></div>')+
      panel('history',card(past?t('경기별 득점 기록','Scoring match history'):t('경기별 출전 기록','Match history'),matches(Infinity)))+
      panel('news',card(t('관련 뉴스','Related news'),'<div data-dpp-news="40">'+desktopPlayerNewsHtml(context,40)+'</div>'));
    root.querySelector('[data-dpp-back]').onclick=backFromDesktopPlayer;
    bindProfileFriendlyToggle(root, () => { desktopPlayerIncludeFriendlies = !desktopPlayerIncludeFriendlies; renderDesktopPlayerProfile(); });
    root.querySelectorAll('[data-dpp-season]').forEach(button => {button.onclick = () => {if (button.getAttribute('aria-pressed') !== 'true') selectDesktopPlayerSeason(button.dataset.dppSeason, true);};});
    root.querySelectorAll('[data-dpp-season-retry]').forEach(button => {button.onclick=()=>selectDesktopPlayerSeason('25/26',true);});
    const shareButton = root.querySelector('[data-dpp-share]');
    shareButton.onclick = async () => {
      const url = new URL(location.href);
      url.hash = '/player/' + encodeURIComponent(context.id);
      try {
        if (navigator.share) await navigator.share({title: profileName, url: url.href});
        else if (navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(url.href);
          shareButton.textContent = t('복사됨','Copied');
        } else window.prompt(t('선수 페이지 주소','Player profile URL'), url.href);
      } catch (error) {
        if (error?.name !== 'AbortError') window.prompt(t('선수 페이지 주소','Player profile URL'), url.href);
      }
    };
    root.querySelectorAll('[data-dpp-tab]').forEach(button => {button.onclick=()=>setDesktopPlayerTab(button.dataset.dppTab);});
    root.querySelector('.dpp-tabs').onkeydown = e => {
      if (!['ArrowLeft','ArrowRight','Home','End'].includes(e.key)) return;
      e.preventDefault(); const i=desktopPlayerTabs.indexOf(desktopPlayerTab);
      setDesktopPlayerTab(desktopPlayerTabs[e.key==='Home'?0:e.key==='End'?3:(i+(e.key==='ArrowRight'?1:3))%4],true);
    };
    setDesktopPlayerTab(desktopPlayerTab);
    const photo = root.querySelector('#dpp-player-photo');
    const candidates = [...(hasNumber && !isFormer ? LINEUP_PHOTO_EXTS.map(ext=>p.number+'L.'+ext) : []), ...(p.photoSrc?[p.photoSrc]:[])];
    let i=0;
    const nextPhoto=()=>{ if (i>=candidates.length) {photo.hidden=true; return;} photo.src=candidates[i++]; };
    photo.onload=()=>{
      const isFace = photo.naturalWidth > photo.naturalHeight * 0.95;
      photo.parentElement.classList.toggle('is-face', isFace);
      const framing = desktopPortraitFrames[candidates[i-1]];
      const reviewedCutout = !!(framing && framing[0] === photo.naturalWidth && framing[1] === photo.naturalHeight);
      photo.parentElement.classList.toggle('has-cutout', reviewedCutout);
      // Keep the same upper-body target as before, capped by the protected forearm region
      // measured for that particular source. Unreviewed/fallback images stay fully visible.
      const target = Math.max(0.98, 0.80 * photo.naturalHeight / photo.naturalWidth);
      const cropHeight = reviewedCutout ? Math.min(target, 0.98 / framing[2]) : 0.98;
      photo.style.setProperty('--dpp-crop-height', (cropHeight * 100) + '%');
      // Mobile uses a bottom-aligned portrait frame sized for the shortest
      // reviewed cutout. Crop longer originals only below their protected arms.
      if (reviewedCutout) {
        const mobileFraction = Math.max(framing[2], photo.naturalWidth / photo.naturalHeight * 293 / 273);
        photo.style.setProperty('--dpp-mobile-height', (100 / Math.min(1, mobileFraction)) + '%');
      } else photo.style.removeProperty('--dpp-mobile-height');
      photo.hidden=false;photo.previousElementSibling.hidden=true;
    };
    photo.onerror=nextPhoto; nextPhoto();
    root.querySelectorAll('.dpp-opponent img').forEach(img=>img.onerror=()=>{img.hidden=true;});
  }



  // ===== Standalone head coach profile; uses the existing player profile visual shell =====
  const coachProfileTabs = ['overview','results','tactics','career','staff','news'];
  const coachProfilePerson = {nameKo:'맥팔른 마푸타',nameEn:'Mcfallen Mafuta',aliasesKo:['맥팔른','맥감독','마푸타 감독'],aliasesEn:['McFarlane Maputa','McFarlane Mafuta','Mcfallen','Mafuta']};
  // Unlike a player, the head coach is responsible for club-level results.
  // Use structured club/competition metadata, not incidental mentions of
  // Chizumulu in other teams' fixture previews or league reports.
  function coachRelatedNewsArticle(article) {
    if (article.club !== true) return false;
    if (['league','faCup2627','mmbelwaCup','friendly'].includes(article.competition)) return true;
    // Club channel match footage and tactical videos are relevant, but
    // general channel updates, interviews and transfer videos are not
    // automatically coach news unless they mention the coach by name.
    if (article.competition !== 'video') return false;
    const headline = [article.ko,article.en].map(x=>[x?.title,x?.subtitle].join(' ')).join(' ').normalize('NFKC').toLowerCase();
    return /하이라이트|골\s*모음|경기\s*(영상|리뷰|분석)|전술\s*분석|match\s+(highlights?|review|analysis)|goal\s+(compilation|highlights?)|tactical\s+analysis/.test(headline);
  }
  function coachProfileNewsHtml(limit) {
    return desktopPlayerNewsHtml({player:coachProfilePerson,minNameLength:3,relatedArticle:coachRelatedNewsArticle},limit);
  }
  let coachProfileTab = 'overview', coachSeasonFilter = 'all', coachCompetitionFilter = 'all';
  let coachIncludeFriendlies = false;
  let coachProfileOrigin = null, syncCoachProfilePath = () => {};
  function openCoachProfile(tab = 'overview', fromRoute = false) {
    if (currentView !== 'coach') {
      coachProfileOrigin = fromRoute ? history.state?.coachOrigin || null : capturePlayerPageOrigin();
      coachSeasonFilter = coachCompetitionFilter = 'all';
      coachIncludeFriendlies = false;
    }
    coachProfileTab = coachProfileTabs.includes(tab) ? tab : 'overview';
    if (activeMatchPath) dismissLinkedFixtureForNavigation();
    showView('coach');
    if (!readChitekoFeed()) ensurePublicChitekoFeed();
  }
  document.addEventListener('click',event=>{
    const link=event.target.closest?.('[data-coach-link]');
    if(!link||event.defaultPrevented||event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
    event.preventDefault();openCoachProfile();
  });
  function backFromCoachProfile() {
    if (history.state?.coachOrigin && coachProfileOrigin) { history.back(); return; }
    currentTeamInfoKey = REPORT_TEAM_EN;
    currentTeamInfoTab = 'squad';
    showView('squad');
    applyTeamInfoTab('squad');
  }
  function coachProfileMatches() {
    const list = [], seen = new Set();
    const add = (id, row) => {
      if (seen.has(id) || !Number.isInteger(row.gf) || !Number.isInteger(row.ga)) return;
      seen.add(id);
      list.push({...row, res:row.gf>row.ga?'W':row.gf<row.ga?'L':'D'});
    };
    // The supplied history has inconsistent totals. Use only match-level archive records,
    // never the unsourced 38-match headline. Older 24/25 records remain unavailable.
    if (typeof ARCHIVE_2526 !== 'undefined') for (const [i,m] of (ARCHIVE_2526.chizumuluMatches || []).entries()) {
      add('archive-'+i,{season:'25/26',comp:'league',date:m.date,oppEn:m.opp,oppKo:archiveKoName(m.opp)||m.opp,
        gf:m.us,ga:m.them,forfeit:!!m.forfeit,venue:m.ha==='H'?'home':m.ha==='A'?'away':m.ha==='N'?'neutral':'unknown'});
    }
    for (const key of completedRoundKeysIncludingScheduled()) {
      for (const m of buildRoundMatches(key)) {
        if (m.isBye || m.isScheduled || m.postponed || m.movedToWeek) continue;
        const home = isMyTeamName(m.homeEn,m.homeKo);
        if (!home && !isMyTeamName(m.awayEn,m.awayKo)) continue;
        const oppEn=home?m.awayEn:m.homeEn,oppKo=home?m.awayKo:m.homeKo;
        const lineup=matchLineups[key];
        // 19 July 2026 Mafu away fixture was held at a neutral ground (owner-supplied history).
        const neutral=m.fixtureId==='utd-2026.mafu-stars-fc.chizumulu-united-fc' && m.kickoffDate==='2026-07-19';
        add('league-'+(m.fixtureId || key+'-'+oppEn),{season:'26/27',comp:'league',date:m.kickoffDate,oppEn,oppKo,
          gf:home?m.homeScore:m.awayScore,ga:home?m.awayScore:m.homeScore,forfeit:!!m.forfeit,
          venue:neutral?'neutral':home?'home':'away',
          lineup:!m.forfeit && lineup?.opponentKo===oppKo ? lineup : null});
      }
    }
    const cups=collectClubCupFixtures(), cupLineups=collectCupAnalysisLineups(cups,REPORT_TEAM_EN);
    for (const {key,cupId,match:m} of cups) {
      const home=isMyTeamName(m.homeEn,m.homeKo);
      if ((!home && !isMyTeamName(m.awayEn,m.awayKo)) || !cupResultFor(m,home)) continue;
      add(key,{season:'26/27',comp:cupId,date:m.kickoffDate,oppEn:home?m.awayEn:m.homeEn,oppKo:home?m.awayKo:m.homeKo,
        gf:home?m.homeScore:m.awayScore,ga:home?m.awayScore:m.homeScore,forfeit:!!m.forfeit,venue:'neutral',
        pso:m.pso, lineup:m.forfeit?null:(m.fixtureId && cupMatchLineups[cupId+':'+m.fixtureId] || cupLineups[key])});
    }
    for (const m of clubFriendlyResults()) {
      if (m.cancelled||m.canceled||m.postponed) continue;
      const home=isMyTeamName(m.home,m.homeKo),source=m.startingXISource;
      add('friendly-'+m.id,{season:'26/27',comp:'friendly',date:m.date,oppEn:home?m.away:m.home,oppKo:home?m.awayKo:m.homeKo,
        gf:home?m.homeScore:m.awayScore,ga:home?m.awayScore:m.homeScore,forfeit:!!m.forfeit,
        venue:m.venueType||'unknown',lineup:source?.sameStartersConfirmed?source:null});
    }
    return list.sort((a,b)=>String(b.date||'').localeCompare(String(a.date||'')));
  }
  function summarizeCoachMatches(rows) {
    const n=rows.length,w=rows.filter(m=>m.res==='W').length,d=rows.filter(m=>m.res==='D').length;
    const gf=rows.reduce((sum,m)=>sum+m.gf,0),ga=rows.reduce((sum,m)=>sum+m.ga,0);
    return {n,w,d,l:n-w-d,gf,ga,gd:gf-ga,win:n?(100*w/n).toFixed(1)+'%':'–',
      ppg:n?((3*w+d)/n).toFixed(2):'–',gpg:n?(gf/n).toFixed(2):'–',gapg:n?(ga/n).toFixed(2):'–',
      cs:rows.filter(m=>m.ga===0).length,forfeits:rows.filter(m=>m.forfeit).length};
  }
  // The archive alias map records historical identities, not interchangeable
  // names for every season. Use it only when combining archived and current rows.
  function coachOpponentGroups(rows, seasonFilter) {
    const groups = new Map();
    for (const m of rows) {
      const current = seasonFilter === 'all'
        ? (m.season === '25/26' ? archiveCurrentTeam(m.oppEn) : leagueData.find(t => t.nameEn === m.oppEn))
        : null;
      const nameEn = current?.nameEn || m.oppEn;
      const nameKo = current?.nameKo || m.oppKo || nameEn;
      if (!groups.has(nameEn)) groups.set(nameEn, {nameEn, nameKo, matches: []});
      groups.get(nameEn).matches.push(m);
    }
    return [...groups.values()].sort((a,b)=>a.nameEn.localeCompare(b.nameEn));
  }
  function setCoachProfileTab(tab, focus=false, sync=true) {
    coachProfileTab=coachProfileTabs.includes(tab)?tab:'overview';
    const root=document.getElementById('playerProfileView');
    root.querySelectorAll('[data-coach-tab]').forEach(button=>{
      const selected=button.dataset.coachTab===coachProfileTab;
      button.setAttribute('aria-selected',String(selected));button.tabIndex=selected?0:-1;
      if(selected && focus) button.focus({preventScroll:true});
      if(selected) {
        const rail=button.parentElement;
        if(button.offsetLeft<rail.scrollLeft) rail.scrollLeft=button.offsetLeft;
        else if(button.offsetLeft+button.offsetWidth>rail.scrollLeft+rail.clientWidth) rail.scrollLeft=button.offsetLeft+button.offsetWidth-rail.clientWidth;
      }
    });
    root.querySelectorAll('[data-coach-panel]').forEach(panel=>{panel.hidden=panel.dataset.coachPanel!==coachProfileTab;});
    if(sync) syncCoachProfilePath();
  }
  function renderCoachProfile() {
    const root=document.getElementById('playerProfileView');
    if(!root)return;
    root.classList.add('is-coach-profile');
    const t=(ko,en)=>isKorean?ko:en, esc=escapeHtml, person=coachProfilePerson;
    const allRows=coachProfileMatches(), rows=allRows.filter(m=>coachIncludeFriendlies||m.comp!=='friendly'), official=rows.filter(m=>m.comp!=='friendly'), played=official.filter(m=>!m.forfeit);
    const season26=official.filter(m=>m.season==='26/27'), scopedSeason26=rows.filter(m=>m.season==='26/27'), current=summarizeCoachMatches(scopedSeason26.filter(m=>!m.forfeit));
    const club=leagueData.find(m=>m.nameEn===REPORT_TEAM_EN), clubName=t(club?.nameKo||'치주물루 유나이티드 FC',REPORT_TEAM_EN);
    const archiveReady=typeof ARCHIVE_2526!=='undefined';
    const note=body=>'<p class="dpp-note">'+esc(body)+'</p>';
    const card=(title,body)=>'<article class="dpp-card"><h3>'+esc(title)+'</h3>'+body+'</article>';
    const facts=items=>'<dl class="dpp-facts">'+items.map(([k,v])=>'<div><dt>'+esc(k)+'</dt><dd>'+esc(v)+'</dd></div>').join('')+'</dl>';
    const table=(columns,data)=>'<div class="dpp-table-wrap"><table class="dpp-table"><thead><tr>'+columns.map(c=>'<th scope="col">'+esc(c)+'</th>').join('')+'</tr></thead><tbody>'+data.map(r=>'<tr><th scope="row">'+esc(r[0])+'</th>'+r.slice(1).map(c=>'<td>'+esc(c)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
    const comp=id=>desktopPlayerCompetition(id,true);
    const venue=id=>({home:t('홈','Home'),away:t('원정','Away'),neutral:t('중립','Neutral'),unknown:t('미확인','Unknown')})[id]||'–';
    const recordCols=[t('구분','Scope'),t('경기','P'),t('승','W'),t('무','D'),t('패','L'),t('승률','Win %')];
    const recordRow=(label,ms)=>{const s=summarizeCoachMatches(ms);return [label,s.n,s.w,s.d,s.l,s.win];};
    const profile=facts([[t('구단','Club'),clubName],[t('직책','Role'),t('제1대 감독','First head coach')],[t('국적','Nationality'),t('말라위','Malawi')],[t('지도자 자격','Coaching licence'),t('C등급 라이센스 지도자','C licence')],[t('재임 기간','Tenure'),t('2024년~현재','2024–present')],[t('계약 상태','Status'),t('재임 중','In post')]]);
    const recent=table([t('일자','Date'),t('상대','Opponent'),t('대회','Competition'),t('결과','Result')],rows.filter(m=>!m.forfeit && m.season==='26/27').slice(0,5).map(m=>[m.date||'–',t(m.oppKo||m.oppEn,m.oppEn),comp(m.comp),m.gf+' : '+m.ga+' '+t(({W:'승',D:'무',L:'패'})[m.res],m.res)+(m.pso?' (PK '+m.pso+')':'')]));
    const overview=card(t('2026/27 시즌 기록','2026/27 season'),table(recordCols,[
      recordRow(t('실제 공식전','Played official'),season26.filter(m=>!m.forfeit)),
      recordRow(t('공식 결과 (몰수 포함)','Official incl. forfeits'),season26),
      ...(coachIncludeFriendlies?[recordRow(t('친선경기','Friendlies'),rows.filter(m=>m.comp==='friendly')),recordRow(t('실제 경기 합계','Total played'),scopedSeason26.filter(m=>!m.forfeit))]:[])
    ])+note(t('승부차기 경기는 경기 스코어에 따라 승·무·패 집계. 승부차기 결과는 별도 표기.','Matches decided by penalties are W/D/L by match score; shootouts shown separately.')))+card(t('최근 실제 경기','Recent played matches'),recent);
    const profileNews=coachProfileNewsHtml;
    const seasonOptions=[['all',t('전체 확인 시즌','All recorded seasons')],['26/27','2026/27'],['25/26','2025/26']];
    const compOptions=[['all',coachIncludeFriendlies?t('공식전 및 친선','Official and friendlies'):t('공식전','Official')],['league',comp('league')],['faCup2627',comp('faCup2627')],['mmbelwaCup',comp('mmbelwaCup')],...(coachIncludeFriendlies?[['friendly',comp('friendly')]]:[])];
    const select=(id,items,value,label)=>'<label>'+esc(label)+' <select id="'+id+'">'+items.map(([v,l])=>'<option value="'+v+'"'+(value===v?' selected':'')+'>'+esc(l)+'</option>').join('')+'</select></label>';
    const filtered=rows.filter(m=>(coachSeasonFilter==='all'||m.season===coachSeasonFilter)&&(coachCompetitionFilter==='all'||m.comp===coachCompetitionFilter));
    const real=filtered.filter(m=>!m.forfeit),summary=summarizeCoachMatches(real);
    const opponents=coachOpponentGroups(real,coachSeasonFilter);
    const recordedSeasons=table(recordCols,[
      recordRow('2026/27',scopedSeason26.filter(m=>!m.forfeit)),
      archiveReady?recordRow('2025/26',played.filter(m=>m.season==='25/26')):['2025/26','–','–','–','–','–'],
      ['2024/25','–','–','–','–','–']
    ])+note(t('2024/25는 경기별 기록 미확보. 2025/26은 등록된 리그 아카이브만 포함. 과거 문서의 불일치 통산 수치는 제외.','2024/25 match records unavailable; 2025/26 covers archived league fixtures only. Inconsistent historical headline totals are excluded.'));
    const details=facts([[t('득점','Goals for'),String(summary.gf)],[t('실점','Goals against'),String(summary.ga)],[t('득실차','Goal difference'),String(summary.gd)],[t('무실점','Clean sheets'),String(summary.cs)],[t('경기당 승점 환산','Points per game (3/1/0)'),summary.ppg],[t('경기당 득점','Goals per game'),summary.gpg],[t('경기당 실점','Conceded per game'),summary.gapg]]);
    const compRows=compOptions.filter(([id])=>id!=='all').map(([id,label])=>recordRow(label,rows.filter(m=>!m.forfeit&&m.comp===id&&(coachSeasonFilter==='all'||m.season===coachSeasonFilter))));
    const results=card(t('시즌 및 대회 선택','Season and competition'),'<div class="coach-profile-filters">'+select('coachSeason',seasonOptions,coachSeasonFilter,t('시즌','Season'))+select('coachCompetition',compOptions,coachCompetitionFilter,t('대회','Competition'))+'</div>'+table(recordCols,[recordRow(t('실제 경기','Played'),real),recordRow(t('확정 결과 전체','All recorded results'),filtered)])+note(t('몰수 '+(filtered.length-real.length)+'경기 제외 · 확인된 기록 범위의 감독 재임기 팀 성적이며 완전한 통산은 아님.','Forfeits excluded: '+(filtered.length-real.length)+' · Team results during tenure from available records, not a complete career total.')))+
      '<div class="dpp-grid"><div class="dpp-column">'+card(coachIncludeFriendlies?t('시즌별 실제 경기','Played by season'):t('시즌별 실제 공식전','Played official by season'),recordedSeasons)+card(t('대회별 실제 경기','Played by competition'),table(recordCols,compRows))+card(t('상대 구단별 실제 경기','Head-to-head played matches'),table(recordCols,opponents.map(({nameEn,nameKo,matches})=>recordRow(t(nameKo,nameEn),matches))))+'</div><div class="dpp-column">'+card(t('세부 기록','Match metrics'),details)+card(t('장소별 실제 경기','Played by venue'),table(recordCols,['home','away','neutral','unknown'].map(v=>recordRow(venue(v),real.filter(m=>m.venue===v)))))+'</div></div>';
    const lineups=rows.filter(m=>!m.forfeit&&m.season==='26/27'&&m.lineup?.formation), formations=new Map(), starters=new Map();
    lineups.forEach(m=>{
      if(!formations.has(m.lineup.formation)) formations.set(m.lineup.formation,[]);
      formations.get(m.lineup.formation).push(m);
      for(const p of m.lineup.starters||[]) {const matches=[...squadData,...formerSquadData].filter(x=>x.number===p.number && (x.nameKo===p.nameKo||x.nameKo.includes(p.nameKo)));const canonical=matches.length===1?matches[0]:null;const key=String(p.number)+'/'+String(canonical?.nameKo||p.nameKo);const old=starters.get(key)||{p:canonical||p,n:0};old.n++;starters.set(key,old);}
    });
    const tactic=facts([[t('기본 철학','Philosophy'),t('킥 앤 러시 기반 역습','Kick-and-rush counterattacks')],[t('빌드업','Build-up'),t('스위퍼 키퍼 활용','Sweeper-keeper involvement')],[t('공격 전개','Attack'),t('스트라이커 포스트 플레이','Striker hold-up play')],[t('수비 전환','Transition'),t('즉각적인 역압박 · 전방 압박','Immediate counterpress and high press')],[t('세트피스','Set pieces'),t('적극 활용','Proactive use')]]);
    const tactics='<div class="dpp-grid"><div class="dpp-column">'+card(t('전술 철학','Tactical approach'),tactic)+card(t('포메이션별 성적','Results by formation'),table(recordCols,[...formations].map(([f,ms])=>recordRow(f,ms)))+note(coachIncludeFriendlies?t('2026/27 확인된 실제 선발 라인업 · 친선 포함','2026/27 confirmed starting formations · includes friendlies'):t('2026/27 확인된 공식전 선발 라인업','2026/27 confirmed official starting formations')))+'</div><div class="dpp-column">'+card(t('포메이션 변화','Formation evolution'),facts([[t('2025/26','2025/26'),'4-3-3'],[t('2026/27 시즌 초','2026/27 early season'),'4-2-3-1'],[t('최근 확인 라인업','Latest recorded XI'),lineups[0]?.lineup.formation||'–']]))+card(coachIncludeFriendlies?t('선발 기용 · 친선 포함','Starting XI selections incl. friendlies'):t('공식전 선발 기용','Official starting XI selections'),table([t('선수','Player'),t('선발','Starts')],[...starters.values()].sort((a,b)=>b.n-a.n).slice(0,12).map(({p,n})=>{return [String(p.number)+' · '+t(p.nameKo||p.nameEn,p.nameEn||p.nameKo),n];}))+note(t('등록된 선발 명단 기준 · 미확인 경기는 제외','Recorded starting XIs only; unknown lineups excluded')))+'</div></div>';
    const timeline=[
      ['2024',t('공동 창단 · 초대 감독 부임','Co-founded the club and became its first head coach'),t('치주물루섬을 연고로 맥슨 툰두 등 스태프와 함께 구단을 창단했다.','Established the island-based club with Mackson Thundu and other staff.')],
      ['2024/25',t('첫 시즌','First season'),t('재정난 속에서도 리그에 참가해 클러스터 C 6위로 마쳤다.','Entered the league despite financial hardship, finishing sixth in Cluster C.')],
      ['2025',t('구단 운영 전환','Ownership transition'),t('창박골의 참가비 지원과 구단 인수 이후 운영 기반을 확충했다.','Entry-fee support and Changbakgol’s takeover strengthened the club’s operating base.')],
      ['2025.11',t('FC 안양과의 교류','FC Anyang partnership'),t('한가람의 현지 지도 활동을 통해 세트피스와 수비, 훈련 방식을 개선했다.','Han Garam’s coaching visit helped develop set pieces, defence and training.')],
      ['2025/26',t('리그 6위','Sixth place'),t('16개 구단 가운데 6위로 시즌을 마쳤다. 원정 첫 승도 기록했다.','Finished sixth of 16 clubs and recorded a first away win.')],
      ['2026.04',t('대한민국 지도자 연수','Coaching education in Korea'),t('한 달 동안 FC 안양 1군과 U-18·U-15·U-12의 훈련 및 지도 과정을 참관했다.','Spent a month observing FC Anyang’s first team and U-18, U-15 and U-12 coaching programmes.')],
      ['2026/27',t('승격 도전과 컵대회','Promotion pursuit and cups'),t('리그 원과 대통령배 FA컵, 음벨와컵에서 팀을 이끌고 있다.','Leads the club in League One, the FA Cup and the M’mbelwa Cup.')]
    ];
    const career=card(t('마푸타 체제 연혁','Mafuta era timeline'),'<ol class="dpp-moves coach-profile-timeline">'+timeline.map(([when,title,body])=>'<li><span>'+esc(when)+'</span><strong>'+esc(title)+'</strong><p>'+esc(body)+'</p></li>').join('')+'</ol>'+note(t('구단 제공 역사 자료를 바탕으로 정리.','Based on club-provided historical notes.')))+card(t('FC 안양 교육 연수','FC Anyang coaching education'),facts([[t('기간','Period'),t('2026년 4월 (1개월)','April 2026 (one month)')],[t('연수 기관','Host'),'FC Anyang'],[t('동행 팀','Teams'),'1st team · U-18 · U-15 · U-12']]));
    const staffRoles=staffData.filter(s=>['Head Coach','Assistant Coach','Goalkeeper Coach','Team Doctor','Kit Master'].includes(s.roleEn));
    const staff=card(t('코칭 및 지원 스태프','Coaching and support staff'),facts(staffRoles.map(s=>[t(s.roleKo,s.roleEn),s.people.map(p=>t(p.nameKo,p.nameEn)).join(', ')])))+card(t('역대 주장','Club captains'),'<div class="dpp-news-list"><a class="dpp-news-link" href="#/player/8">'+t('초대 주장 · 엑스퍼트 카망가','First captain · Expert Kamanga')+'<time>2025–2026</time></a><a class="dpp-news-link" href="#/player/15">'+t('2대 주장 · 만토 카망가','Second captain · Mantoh Kamanga')+'<time>'+t('2026~현재','2026–present')+'</time></a></div>');
    const labels=[t('개요','Overview'),t('성적','Results'),t('전술','Tactics'),t('지도자 경력','Career'),t('코칭스태프','Staff'),t('뉴스','News')];
    const panel=(id,body)=>'<section id="coach-panel-'+id+'" data-coach-panel="'+id+'" role="tabpanel" aria-labelledby="coach-tab-'+id+'"'+(id!==coachProfileTab?' hidden':'')+'>'+body+'</section>';
    const portrait=staffPortraits[person.nameEn]||'./감독.png';
    root.innerHTML='<div class="dpp-crumb"><button type="button" data-coach-back>‹ '+t('뒤로가기','Back')+'</button><span>'+esc(clubName)+' / '+t('감독 프로필','Coach profile')+'</span></div>'+
      '<header class="dpp-hero"><div class="dpp-hero-copy"><div class="dpp-team"><img src="'+esc(club?.logoSrc||'dd.svg')+'" alt="">'+esc(clubName)+'</div><div class="dpp-kicker">'+t('HEAD COACH','HEAD COACH')+'</div><h2 id="dpp-player-name">'+esc(person.nameEn)+'</h2>'+(isKorean?'<p class="dpp-korean-name">'+esc(person.nameKo)+'</p>':'')+'<div class="dpp-tags"><span>🇲🇼 '+t('말라위','Malawi')+'</span><span>'+t('C등급 라이센스 지도자','C licence')+'</span><span>'+t('2024년~현재','2024–present')+'</span></div></div><div class="dpp-portrait"><span class="dpp-placeholder" aria-hidden="true"></span><img alt="'+esc(t(person.nameKo,person.nameEn))+'" src="'+esc(portrait)+'" onload="this.previousElementSibling.hidden=true" onerror="this.hidden=true"></div></header>'+
      '<section class="dpp-season-card"><div class="dpp-friendly-row">'+profileFriendlyToggleHtml(coachIncludeFriendlies)+'</div>'+
      '<div class="dpp-stat-strip ux-coach"><div class="ux-record"><b>'+ (coachIncludeFriendlies?t('친선 포함','Incl. friendlies'):t('실제 공식전','Official played'))+' · <strong>'+current.n+'</strong>'+t('경기',' games')+'</b>'+
      '<div class="ux-stats"><div class="ux-stat"><span>'+t('승리','Wins')+'</span><strong>'+current.w+'</strong></div>'+
      '<div class="ux-stat"><span>'+t('무승부','Draws')+'</span><strong>'+current.d+'</strong></div>'+statTile(t('패배','Losses'),current.l)+'</div></div>'+
      '<div class="ux-donut" style="--win:'+ (current.n ? (current.w/current.n*100) : 0) +'%"><div><strong>'+esc(current.win)+'</strong>'+t('승률','Win rate')+'</div></div></div></section>'+
      '<div class="dpp-tabs" role="tablist" aria-label="'+t('감독 정보','Coach information')+'">'+coachProfileTabs.map((id,i)=>'<button type="button" role="tab" id="coach-tab-'+id+'" data-coach-tab="'+id+'" aria-controls="coach-panel-'+id+'">'+esc(labels[i])+'</button>').join('')+'</div>'+
      panel('overview','<div class="dpp-grid"><div class="dpp-column">'+overview+'</div><div class="dpp-column">'+card(t('감독 정보','Coach information'),profile)+card(t('관련 뉴스','Related news'),'<div data-coach-news="3">'+profileNews(3)+'</div>')+'</div></div>')+
      panel('results',results)+panel('tactics',tactics)+panel('career','<div class="dpp-column">'+career+'</div>')+panel('staff','<div class="dpp-column">'+staff+'</div>')+panel('news',card(t('관련 뉴스','Related news'),'<div data-coach-news="40">'+profileNews(40)+'</div>'));
    root.querySelector('[data-coach-back]').onclick=backFromCoachProfile;
    bindProfileFriendlyToggle(root, () => { coachIncludeFriendlies = !coachIncludeFriendlies; if (!coachIncludeFriendlies && coachCompetitionFilter==='friendly') coachCompetitionFilter='all'; renderCoachProfile(); });
    root.querySelectorAll('[data-coach-tab]').forEach(button=>button.onclick=()=>setCoachProfileTab(button.dataset.coachTab));
    root.querySelector('.dpp-tabs').onkeydown=e=>{
      if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;
      e.preventDefault();const i=coachProfileTabs.indexOf(coachProfileTab),n=coachProfileTabs.length;
      setCoachProfileTab(coachProfileTabs[e.key==='Home'?0:e.key==='End'?n-1:(i+(e.key==='ArrowRight'?1:n-1))%n],true);
    };
    root.querySelector('#coachSeason').onchange=e=>{coachSeasonFilter=e.target.value;renderCoachProfile();root.querySelector('#coachSeason').focus();};
    root.querySelector('#coachCompetition').onchange=e=>{coachCompetitionFilter=e.target.value;renderCoachProfile();root.querySelector('#coachCompetition').focus();};
    setCoachProfileTab(coachProfileTab,false,false);
  }
  function refreshCoachProfileNews() {
    if(currentView!=='coach')return;
    document.querySelectorAll('#playerProfileView [data-coach-news]').forEach(el=>{el.innerHTML=coachProfileNewsHtml(Number(el.dataset.coachNews));});
  }

  // 선수 상세 창의 리그/컵 기록 토글 상태
  let squadPlayerCompMode = 'total';
  let squadPlayerPaneRenderer = null;
  function setSquadPlayerComp(comp) {
    squadPlayerCompMode = (['cup', 'friendly', 'total'].includes(comp)) ? comp : 'league';
    syncSquadPlayerCompToggle();
    if (squadPlayerPaneRenderer) squadPlayerPaneRenderer(squadPlayerCompMode);
  }
  function syncSquadPlayerCompToggle() {
    document.querySelectorAll('#squadPlayerCompToggle .spm-comp-btn').forEach(btn => {
      const on = btn.getAttribute('data-comp') === squadPlayerCompMode;
      btn.classList.toggle('is-active', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }

  function openSquadPlayerModal(identifier) {
    const former = (typeof formerSquadData !== 'undefined' && Array.isArray(formerSquadData)) ? formerSquadData : [];
    const num = parseInt(identifier, 10);
    const isNumericId = !isNaN(num) && String(num) === String(identifier);

    // 등번호로 먼저 찾고, 없으면(임대 선수 등 등번호 미배정) 이름 키로 찾습니다.
    let player = null;
    // 방출/계약종료 선수는 현역 선수와 등번호가 겹칠 수 있어 'F9'처럼 F+등번호 키로 구분합니다.
    const formerKeyMatch = /^F(\d+)$/.exec(String(identifier));
    if (formerKeyMatch) {
      player = former.find(p => p.number === parseInt(formerKeyMatch[1], 10)) || null;
    }
    if (!player && isNumericId) {
      player = squadData.find(p => p.number === num) || former.find(p => p.number === num);
    }
    if (!player) {
      player = squadData.find(p => (p.number === undefined || p.number === null) && p.nameEn === identifier)
        || former.find(p => (p.number === undefined || p.number === null) && p.nameEn === identifier);
    }
    if (!player) return;
    const isFormerPlayer = !squadData.includes(player) && former.includes(player);
    const hasNumber = (player.number !== undefined && player.number !== null);

    if (currentSquadPlayerModalNumber !== identifier) squadPlayerCompMode = 'total'; // 새 선수를 열면 토탈부터 (언어 전환 재렌더는 유지)
    const newSquadOpen = currentSquadPlayerModalNumber !== identifier;
    currentSquadPlayerModalNumber = identifier;
    const statsKey = isFormerPlayer ? 'F' + player.number : player.number;
    const emptyStats = () => ({
      appearances: 0, starts: 0, subApps: 0, goals: 0, assists: 0,
      captainCount: 0, motmCount: 0, history: []
    });
    const leagueStats = (hasNumber ? squadPlayerStats[statsKey] : null) || emptyStats();
    const cupStats = (hasNumber && typeof squadPlayerStatsCup !== 'undefined' ? squadPlayerStatsCup[statsKey] : null) || emptyStats();
    const friendlyStats = getSquadPlayerFriendlyStats(player, isFormerPlayer, hasNumber);
    // Display-only total includes friendlies; official stats remain unchanged.
    const sumKeys = ['appearances', 'starts', 'subApps', 'goals', 'assists', 'captainCount', 'motmCount'];
    const totalStats = Object.assign(emptyStats(), leagueStats);
    sumKeys.forEach(k => { totalStats[k] = (leagueStats[k] || 0) + (cupStats[k] || 0) + (friendlyStats[k] || 0); });
    totalStats.history = (leagueStats.history || []).concat((cupStats.history || []).map(h => Object.assign({}, h, { _cup: true })), friendlyStats.history);
    const historyDate = h => h.date || (h._cup ? (typeof cupMatchLineups !== 'undefined' ? cupMatchLineups[h.roundKey]?.date : '') || '' : findOurLineupMatch(h.roundKey, {opponentKo:h.opponentKo})?.kickoffDate || '');

    const photoImgEl = document.getElementById('squadPlayerModalPhoto');
    const photoFallbackEl = document.getElementById('squadPlayerModalPhotoFallback');
    // 세로형 사진("번호L.확장자", 예: 9L.png)이 있으면 우선 쓰고(세로 카드형 디자인),
    // 없으면 기존 photoSrc(원형 디자인)로 돌아갑니다. 전 선수(F번호)는 번호가 겹칠 수 있어 L 사진을 찾지 않습니다.
    const photoWrapEl = photoImgEl.closest('.spm-photo-wrap');
    const modalLeftEl = document.getElementById('squadPlayerModalLeft');
    const portraitCands = [];
    if (hasNumber && !isFormerPlayer) LINEUP_PHOTO_EXTS.forEach(ext => portraitCands.push(`${player.number}L.${ext}`));
    const fallbackSrc = player.photoSrc || '';
    const photoTok = (photoImgEl._spmTok = (photoImgEl._spmTok || 0) + 1);
    const setPortraitMode = (on) => {
      if (photoWrapEl) photoWrapEl.classList.toggle('is-portrait', on);
      if (modalLeftEl) modalLeftEl.classList.toggle('has-portrait', on);
    };
    const showFallbackPhoto = () => {
      setPortraitMode(false);
      photoImgEl.onload = null; photoImgEl.onerror = null;
      photoImgEl.src = fallbackSrc;
      photoImgEl.style.display = fallbackSrc ? '' : 'none';
      photoFallbackEl.style.display = fallbackSrc ? 'none' : '';
      photoFallbackEl.textContent = fallbackSrc ? '' : (hasNumber ? player.number : (player.nameEn ? player.nameEn.charAt(0) : '?'));
    };
    const tryPortrait = (i) => {
      if (photoTok !== photoImgEl._spmTok) return;
      if (i >= portraitCands.length) { showFallbackPhoto(); return; }
      photoImgEl.onload = () => {
        if (photoTok !== photoImgEl._spmTok) return;
        setPortraitMode(true);
        photoImgEl.style.display = '';
        photoFallbackEl.style.display = 'none';
      };
      photoImgEl.onerror = () => tryPortrait(i + 1);
      photoImgEl.src = portraitCands[i];
    };
    photoImgEl.alt = player.nameEn;
    if (portraitCands.length) {
      setPortraitMode(false);
      photoImgEl.style.display = 'none';      // 세로 사진을 찾는 동안 깜빡임 방지
      photoFallbackEl.style.display = 'none';
      tryPortrait(0);
    } else {
      showFallbackPhoto();
    }

    document.getElementById('squadPlayerModalNumberChip').textContent = hasNumber ? player.number : '-';
    document.getElementById('squadPlayerModalLeft').setAttribute('data-num', hasNumber ? player.number : '-');

    const myTeamObj = leagueData.find(team => team.nameEn === REPORT_TEAM_EN);
    document.getElementById('squadPlayerModalTeamLogo').src = myTeamObj ? myTeamObj.logoSrc : '';
    document.getElementById('squadPlayerModalTeamLogo').alt = REPORT_TEAM_EN;
    document.getElementById('squadPlayerModalTeamName').textContent = isKorean ? REPORT_TEAM_KO : REPORT_TEAM_EN;

    document.getElementById('squadPlayerModalName').textContent = isKorean ? player.nameKo : player.nameEn;
    const posLabel = POSITION_LABEL[player.position] ? (isKorean ? POSITION_LABEL[player.position].ko : POSITION_LABEL[player.position].en) : player.position;
    const numTag = hasNumber ? `#${player.number}` : (isKorean ? '번호 미정' : 'No Number');
    document.getElementById('squadPlayerModalPosTag').textContent = `${posLabel} · ${numTag}${player.isInjured ? (isKorean ? ' · 부상' : ' · Injured') : ''}`;

    const captainTagEl = document.getElementById('squadPlayerModalCaptainTag');
    captainTagEl.style.display = player.isCaptain ? '' : 'none';

    const loanTagEl = document.getElementById('squadPlayerModalLoanTag');
    const loanClubEl = document.getElementById('squadPlayerModalLoanClub');
    if (player.isLoan && loanTagEl) {
      loanTagEl.textContent = isKorean ? '임대' : 'On Loan';
      loanTagEl.style.display = '';

      const loanClub = isKorean ? (player.loanClubKo || '') : (player.loanClubEn || '');
      if (loanClub && loanClubEl) {
        const loanLogoHtml = player.loanClubLogo
          ? `<img class="spm-loan-club-logo" src="${player.loanClubLogo}" alt="${loanClub}">`
          : '';
        const loanClubLabel = isKorean ? `원소속: ${loanClub}` : `From: ${loanClub}`;
        loanClubEl.innerHTML = `${loanLogoHtml}<span>${loanClubLabel}</span>`;
        loanClubEl.style.display = '';
      } else if (loanClubEl) {
        loanClubEl.style.display = 'none';
        loanClubEl.innerHTML = '';
      }
    } else {
      if (loanTagEl) loanTagEl.style.display = 'none';
      if (loanClubEl) {
        loanClubEl.style.display = 'none';
        loanClubEl.innerHTML = '';
      }
    }

    const formerTagEl = document.getElementById('squadPlayerModalFormerTag');
    if (isFormerPlayer && formerTagEl) {
      const statusInfo = FORMER_STATUS_LABEL[player.status] || FORMER_STATUS_LABEL.released;
      formerTagEl.textContent = isKorean ? statusInfo.ko : statusInfo.en;
      formerTagEl.style.display = '';
    } else if (formerTagEl) {
      formerTagEl.style.display = 'none';
    }

    const nationalBadgeEl = document.getElementById('squadPlayerModalNationalBadge');
    if (player.nationalBadge) {
      nationalBadgeEl.style.display = '';
      const nb = player.nationalBadge;
      const flagSvg = getNationalFlagSvg(nb.flag);
      const label = isKorean ? nb.labelKo : nb.labelEn;
      nationalBadgeEl.innerHTML = `${flagSvg}<span class="squad-player-modal-national-badge-text">${label}</span>`;
    } else {
      nationalBadgeEl.style.display = 'none';
      nationalBadgeEl.innerHTML = '';
    }

    const renderStatsPane = (comp) => {
      const isCup = comp === 'cup';
      const leagueOnly = comp === 'league'; // 클린시트·시즌 흐름·도움 관계는 리그 기록 기준이라 리그 탭에서만 보여줍니다
      const stats = comp === 'friendly' ? friendlyStats : isCup ? cupStats : (comp === 'total' ? totalStats : leagueStats);
      animateCountUp(document.getElementById('squadPlayerModalApps'), stats.appearances);
      animateCountUp(document.getElementById('squadPlayerModalGoals'), stats.goals, { delay: 60 });
      animateCountUp(document.getElementById('squadPlayerModalAssists'), stats.assists || 0, { delay: 90 });
      const scoringAppsEl = document.getElementById('squadPlayerModalScoringApps');
      if (scoringAppsEl) {
        const involvement = countScoringAppearances(stats.history || []);
        scoringAppsEl.textContent = involvement.played
          ? `${involvement.contributed} / ${involvement.played}` : '–';
      }
      document.getElementById('squadPlayerModalStarts').textContent = `${stats.starts} / ${stats.subApps}`;
      animateCountUp(document.getElementById('squadPlayerModalMotm'), stats.motmCount, { delay: 120 });

      // 골키퍼는 득점 옆에 클린시트(선발 기준) 기록도 함께 보여줍니다.
      // computeGoalkeeperRecords()는 라인업상 '선발' GK 기준으로만 집계하므로
      // 교체 출전 클린시트는 포함되지 않습니다(선발기준 표기가 그래서 붙습니다).
      const csStatEl = document.getElementById('squadPlayerModalCleanSheetsStat');
      if (player.position === 'GK' && csStatEl && leagueOnly) {
        const gkRecords = (typeof computeGoalkeeperRecords === 'function') ? computeGoalkeeperRecords() : [];
        const gkRecord = gkRecords.find(r => r.number === num);
        animateCountUp(document.getElementById('squadPlayerModalCleanSheets'), gkRecord ? gkRecord.cleanSheets : 0, { delay: 90 });
        csStatEl.style.display = '';
      } else if (csStatEl) {
        csStatEl.style.display = 'none';
      }
      // 카드 수가 홀수(골키퍼가 아닐 때)면 마지막 카드를 한 줄 전체로 늘려 균형을 맞춥니다.
      if (csStatEl && csStatEl.parentElement) {
        csStatEl.parentElement.classList.toggle('spm-stat-grid-odd', player.position === 'GK' && leagueOnly);
      }

      // 주장 선발 출전 횟수 + 이달의 선수/이달의 골/MOTM 수상 경력을 하나의 칩 목록으로 모아 보여줍니다.
      const awardsRowEl = document.getElementById('squadPlayerModalAwardsRow');
      const potmCount = isCup ? 0 : (stats.potmCount || 0);
      const gotmCount = isCup ? 0 : (stats.gotmCount || 0);
      const motmCount = stats.motmCount || 0;
      const awardChips = [];
      if (stats.captainCount > 0) {
        awardChips.push(isKorean
          ? `주장 선발 출전 <b>${stats.captainCount}</b>회`
          : `Started as captain <b>${stats.captainCount}</b> time(s)`);
      }
      if (potmCount > 0) {
        awardChips.push(isKorean
          ? `이달의 선수 <b>${potmCount}</b>회`
          : `Player of the Month <b>${potmCount}</b> time(s)`);
      }
      if (gotmCount > 0) {
        awardChips.push(isKorean
          ? `이달의 골 <b>${gotmCount}</b>회`
          : `Goal of the Month <b>${gotmCount}</b> time(s)`);
      }
      if (motmCount > 0) {
        awardChips.push(isKorean
          ? `MOTM <b>${motmCount}</b>회`
          : `MOTM <b>${motmCount}</b> time(s)`);
      }
      if (awardChips.length > 0) {
        awardsRowEl.style.display = '';
        awardsRowEl.innerHTML = awardChips.map(chip => `<span class="spm-award-chip">${chip}</span>`).join('');
      } else {
        awardsRowEl.style.display = 'none';
        awardsRowEl.innerHTML = '';
      }

      if (!leagueOnly) {
        // 시즌 흐름 막대·도움 관계는 리그 기록 기준이라 리그 탭에서만 보여줍니다.
        ['squadPlayerModalForm', 'squadPlayerModalFormTitle', 'squadPlayerModalAssistTitle', 'squadPlayerModalAssistBody', 'squadPlayerModalImpactTitle', 'squadPlayerModalImpactBody'].forEach(id => {
          const el = document.getElementById(id); if (el) el.style.display = 'none';
        });
      } else {
        renderSquadPlayerSeasonChart(stats, player.number, hasNumber, isFormerPlayer);
        renderSquadPlayerAssistRelations(statsKey, hasNumber);
        renderSquadPlayerTeamResults(statsKey, hasNumber);
      }

      const listEl = document.getElementById('squadPlayerTimeline');
      document.getElementById('squadPlayerFriendlyGoals')?.remove();
      listEl.innerHTML = '';

      stats.history.slice().reverse().sort((a,b) => comp === 'total' || comp === 'friendly' ? historyDate(b).localeCompare(historyDate(a)) : 0).forEach(entry => {
        const entryIsCup = isCup || !!entry._cup;
        const weekLabel = entry._friendly ? (isKorean ? '친선' : 'Friendly') : entryIsCup
          ? (isKorean ? (entry.roundLabelKo || `컵 ${entry.weekNum}라운드`) : (entry.roundLabelEn || `Cup R${entry.weekNum}`))
          : (isKorean ? `${wkKo(entry.weekNum)}` : `${wkEn(entry.weekNum, 'Week', ' ')}`);
        const roleLabel = entry.wasStarter
          ? (isKorean ? '선발' : 'Start')
          : entry._friendly ? (isKorean ? '출전' : 'Played') : (isKorean ? '교체' : 'Sub');
        const goalsTag = entry.goals > 0
          ? `<span class="timeline-goals-badge">${isKorean ? entry.goals + '골' : (entry.goals > 1 ? entry.goals + ' goals' : entry.goals + ' goal')}</span>`
          : '';
        const assistsTag = entry.assists > 0
          ? `<span class="timeline-assists-badge">${isKorean ? '도움 ' + entry.assists : (entry.assists > 1 ? entry.assists + ' assists' : entry.assists + ' assist')}</span>`
          : '';
        const capTag = entry.isCaptain ? `<span class="timeline-pk-tag">${isKorean ? 'C' : 'C'}</span>` : '';
        const motmTag = entry.wasMotm ? `<span class="timeline-pk-tag timeline-motm-tag">MOTM</span>` : '';

        const oppTeam = leagueData.find(t => t.nameKo === entry.opponentKo);
        const opponentName = oppTeam ? (isKorean ? oppTeam.nameKo : oppTeam.nameEn) : (isKorean ? entry.opponentKo : entry.opponentEn || entry.opponentKo);
        const resultDisplay = isKorean
          ? entry.result
          : entry.result.replace('승', 'W').replace('무', 'D').replace('패', 'L');

        const row = document.createElement('div');
        row.className = 'timeline-row';
        row.innerHTML = `
          <div class="timeline-round">
            <span class="timeline-round-label">${weekLabel}</span>
          </div>
          <div class="timeline-match">
            <span class="ha-badge ${entry.wasStarter ? 'ha-home' : 'ha-away'}">${roleLabel}</span>
            <span class="timeline-opp-name">vs ${opponentName}</span>
            <span class="timeline-score">${resultDisplay}</span>
          </div>
          <div class="timeline-goals">
            ${goalsTag}
            ${assistsTag}
            ${capTag}
            ${motmTag}
          </div>
        `;
        if (entry._friendly) {
          row.tabIndex = 0; row.setAttribute('role','button'); row.style.cursor = 'pointer';
          const open = () => { const id = currentSquadPlayerModalNumber; closeSquadPlayerModal(); openFriendlyLinkedFixture(entry.fixture); returnToPlayerAfterMatch = id; };
          row.onclick = open; row.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } };
        }
        listEl.appendChild(row);
      });

      if (stats.history.length === 0) {
        listEl.innerHTML = `<div class="timeline-empty">${isCup ? (isKorean ? '컵대회 출전 기록이 없어요.' : 'No cup appearances yet.') : (isKorean ? '출전 기록이 없어요.' : 'No appearance records.')}</div>`;
      }

    };
    squadPlayerPaneRenderer = renderStatsPane;
    syncSquadPlayerCompToggle();
    renderStatsPane(squadPlayerCompMode);

    attachImageFallback();
    showModalAnimated(document.getElementById('squadPlayerModal'));
    if (newSquadOpen) trackUtdAction('utd_player_open', isFormerPlayer ? 'former_squad' : 'squad');
  }

  function closeSquadPlayerModal() {
    currentSquadPlayerModalNumber = null;
    squadPlayerCompMode = 'total';
    closeModalAnimated(document.getElementById('squadPlayerModal'));
  }

  // ===== 팀 정보 전환 (Team Info Switcher: 좌우 화살표 / 팀 바로가기) =====
  // 치주물루는 기존 전체 허브(팀정보/기록/선수단/상대전적/경기결과)를 그대로 보여주고,
  // 나머지 14개 구단은 leagueData에 있는 간단 정보(순위/승점/전적/폼/다음경기/홈구장)만
  // 같은 전체화면 레이아웃으로 보여줍니다.
  function renderTeamSwitcherBar(team, rank, total) {
    const name = isKorean ? team.nameKo : team.nameEn;
    const rankTxt = isKorean ? `${rank} / ${total}위` : `#${rank} of ${total}`;
    const logoEl = document.getElementById('tiSwitchLogo');
    const nameEl = document.getElementById('tiSwitchName');
    const rankEl = document.getElementById('tiSwitchRank');
    if (logoEl) { logoEl.src = team.logoSrc; logoEl.alt = team.nameEn; }
    if (nameEl) {
      nameEl.textContent = name;
      nameEl.setAttribute('data-en', team.nameEn);
      nameEl.setAttribute('data-ko', team.nameKo);
    }
    if (rankEl) rankEl.textContent = rankTxt;
  }

  function switchTeamInfo(direction) {
    const ranked = getRankedTeams('all');
    const idx = ranked.findIndex(t => t.nameEn === currentTeamInfoKey);
    const safeIdx = idx === -1 ? 0 : idx;
    const newIdx = (safeIdx + direction + ranked.length) % ranked.length;
    showTeamInfoForKey(ranked[newIdx].nameEn);
  }

  function showTeamInfoForKey(nameEn) {
    const ranked = getRankedTeams('all');
    const idx = ranked.findIndex(t => t.nameEn === nameEn);
    if (idx === -1) return;
    const team = ranked[idx];

    currentTeamInfoKey = team.nameEn;
    renderTeamSwitcherBar(team, idx + 1, ranked.length);

    const mineEl = document.getElementById('myTeamInfoView');
    const otherEl = document.getElementById('otherTeamFullView');

    if (isMyTeamName(team.nameEn, team.nameKo)) {
      if (mineEl) mineEl.style.display = '';
      if (otherEl) otherEl.style.display = 'none';
      renderTeamInfoView();
    } else {
      document.getElementById('squadView')?.classList.remove('cu-overview');
      if (mineEl) mineEl.style.display = 'none';
      if (otherEl) otherEl.style.display = '';
      renderOtherTeamFull(team, idx + 1, ranked.length);
    }
  }

  function renderOtherTeamFull(t, rank, total) {
    const name = isKorean ? t.nameKo : t.nameEn;
    const venueName = t.venue ? (isKorean ? t.venue.nameKo : t.venue.nameEn) : '';

    const headerEl = document.getElementById('otherTeamFullHeader');
    if (headerEl) {
      headerEl.innerHTML = `
        <div class="squad-header team-info-header other-team-full-header" data-logo-src="${t.logoSrc}">
          <img class="squad-header-logo" src="${t.logoSrc}" alt="${t.nameEn}">
          <div class="squad-header-text">
            <h2 class="lbl" data-en="${t.nameEn}" data-ko="${t.nameKo}">${name}</h2>
            <span class="squad-header-sub lbl" data-en="26/27 Season · NRFA League One" data-ko="26/27 시즌 · NRFA 리그 원">${isKorean ? '26/27 시즌 · NRFA 리그 원' : '26/27 Season · NRFA League One'}</span>
            ${(t.hometown || venueName) ? `<div class="team-info-people">${t.hometown ? `<span class="team-info-person"><span class="tip-label lbl" data-en="Home Region" data-ko="연고지">${isKorean ? '연고지' : 'Home Region'}</span><span class="tip-value lbl" data-en="${t.hometown.nameEn}" data-ko="${t.hometown.nameKo}">${isKorean ? t.hometown.nameKo : t.hometown.nameEn}</span></span>` : ''}${venueName ? `<span class="team-info-person"><span class="tip-label lbl" data-en="Home Ground" data-ko="홈구장">${isKorean ? '홈구장' : 'Home Ground'}</span><span class="tip-value lbl" data-en="${t.venue.nameEn}" data-ko="${t.venue.nameKo}">${venueName}</span></span>` : ''}</div>` : ''}
          </div>
          <div class="team-info-quickstats">
            <div class="ti-stat ti-stat-highlight">
              <span class="ti-stat-value">${rank}${isKorean ? '위' : ''}</span>
              <span class="ti-stat-label lbl" data-en="RANK" data-ko="순위">${isKorean ? '순위' : 'RANK'}</span>
            </div>
            <div class="ti-stat">
              <span class="ti-stat-value">${t.pts}</span>
              <span class="ti-stat-label lbl" data-en="PTS" data-ko="승점">${isKorean ? '승점' : 'PTS'}</span>
            </div>
            <div class="ti-stat">
              <span class="ti-stat-value">${t.played}</span>
              <span class="ti-stat-label lbl" data-en="PLAYED" data-ko="경기">${isKorean ? '경기' : 'PLAYED'}</span>
            </div>
            <div class="ti-stat">
              <span class="ti-stat-value">${t.won}</span>
              <span class="ti-stat-label lbl" data-en="W" data-ko="승">${isKorean ? '승' : 'W'}</span>
            </div>
            <div class="ti-stat">
              <span class="ti-stat-value">${t.drawn}</span>
              <span class="ti-stat-label lbl" data-en="D" data-ko="무">${isKorean ? '무' : 'D'}</span>
            </div>
            <div class="ti-stat">
              <span class="ti-stat-value">${t.lost}</span>
              <span class="ti-stat-label lbl" data-en="L" data-ko="패">${isKorean ? '패' : 'L'}</span>
            </div>
          </div>
        </div>`;
    }

    // 치주물루(우리 팀)와 동일한 형태로 보여줍니다: 기록 카드 → 폼 가이드 + 홈 vs 원정 카드 → 득점 순위 → 다음 경기.
    const recordCardHtml = buildRecordCardHtml(t, rank, total, true);
    const magicNumberHtml = buildTeamMagicNumberHtml(t, getRankedTeams('all'));
    const pointsTrendHtml = `
      <details class="team-points-trend-details ti-section team-points-trend-section">
        <summary class="team-points-trend-summary lbl" data-en="Cumulative Points by Round" data-ko="라운드별 누적 승점">${isKorean ? '라운드별 누적 승점' : 'Cumulative Points by Round'}</summary>
        <div class="team-points-trend-card"><svg id="otherTeamPointsHistorySvg" viewBox="0 0 700 300" xmlns="http://www.w3.org/2000/svg"></svg></div>
      </details>`;
    const formGuideHtml = buildFormGuideCardHtml(t);
    const homeAwayHtml = renderHomeAwaySplitCard(t);
    const byeFlowHtml = renderByeWeekFlowCard(t);
    const scorersHtml = buildTeamScorerCardsHtml(t.nameEn, t.nameKo);
    const nextMatchHtml = nextMatchOpponentHtml(t, rank);
    const halfReviewHtml = buildTeamHalfReviewSectionHtml(t.nameEn);
    const prevSeasonHtml = buildPrevSeasonCardHtml(t, rank);

    const bodyEl = document.getElementById('otherTeamFullBody');
    if (bodyEl) {
      bodyEl.innerHTML = `
        <div class="ti-section">
          <div class="ti-section-title lbl" data-en="Record" data-ko="기록">${isKorean ? '기록' : 'Record'}</div>
          ${recordCardHtml}
        </div>
        ${prevSeasonHtml}
        <div class="ti-section">
          <div class="ti-overview-grid other-team-full-grid">
            ${formGuideHtml}
            ${homeAwayHtml}
          </div>
          ${magicNumberHtml}
        </div>
        ${pointsTrendHtml}
        <div class="ti-section">
          ${byeFlowHtml}
        </div>
        <div class="ti-section">
          <div class="ti-section-title lbl" data-en="Top Scorers" data-ko="득점 순위">${isKorean ? '득점 순위' : 'Top Scorers'}</div>
          ${scorersHtml}
        </div>
        ${halfReviewHtml}
        <div class="ti-section">
          <div class="ti-next-mini">
            ${nextMatchHtml}
          </div>
        </div>
        <div class="ti-section">
          <div class="ti-section-title lbl" data-en="Results" data-ko="경기 결과">${isKorean ? '경기 결과' : 'Results'}</div>
          <div class="round-match-list rmd-list" id="otherTeamResultsList"></div>
        </div>`;
    }

    animateStatValues(headerEl);
    renderTeamResultsDayCards(document.getElementById('otherTeamResultsList'), t.nameEn, t.nameKo);
    attachImageFallback();
    renderTeamPointsHistoryChart('otherTeamPointsHistorySvg', t);
    applyOtherTeamHeaderAccent(t.nameEn);
    hydrateWeatherWidgets();
  }

  // ===== 구단 헤더 색상 (구단 고유 색 기반) =====
  // data.js의 TEAM_COLORS(로고에서 뽑은 대표색 main / 보조색 sub)로 구단 정보 상단 헤더를
  // 그 구단의 색으로 칠합니다. 흰 글자 대비(WCAG AA 4.5:1)를 지키기 위해:
  //  - 대표색이 충분히 어두우면 → 대표색을 바탕, 보조색을 강조색으로 사용
  //  - 대표색이 너무 밝고 보조색이 아주 어두우면 → 보조색을 바탕, 대표색을 강조색으로 사용
  //    (예: 마푸 스타스 = 검정 바탕 + 노랑 강조)
  //  - 그 외 → 대표색을 흰 글자 대비가 나올 때까지 어둡게 눌러 바탕으로 사용
  function clubHexToRgb(hex) {
    const n = parseInt(String(hex).replace('#', ''), 16);
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
  }
  function clubLuminance({ r, g, b }) {
    const lin = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  }
  function clubContrast(a, b) {
    const la = clubLuminance(a), lb = clubLuminance(b);
    return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
  }
  function clubMix(a, b, t) {
    return {
      r: Math.round(a.r + (b.r - a.r) * t),
      g: Math.round(a.g + (b.g - a.g) * t),
      b: Math.round(a.b + (b.b - a.b) * t)
    };
  }
  const CLUB_BLACK = { r: 0, g: 0, b: 0 };
  const CLUB_WHITE = { r: 255, g: 255, b: 255 };
  const clubCss = c => `rgb(${c.r}, ${c.g}, ${c.b})`;
  const clubRgbList = c => `${c.r}, ${c.g}, ${c.b}`;

  function buildClubHeaderTheme(nameEn) {
    const tc = (typeof TEAM_COLORS !== 'undefined') ? TEAM_COLORS[nameEn] : null;
    if (!tc) return null;
    const main = clubHexToRgb(tc.main);
    const sub = clubHexToRgb(tc.sub);

    let base = main;
    let accent = sub;
    if (clubContrast(main, CLUB_WHITE) < 4.5) {
      if (clubContrast(sub, CLUB_WHITE) >= 7) {
        base = sub;
        accent = main;
      } else {
        let t = 0;
        while (clubContrast(base, CLUB_WHITE) < 4.5 && t < 1) {
          t += 0.04;
          base = clubMix(main, CLUB_BLACK, t);
        }
      }
    }

    // 그라데이션: 왼쪽은 살짝 더 어둡게, 오른쪽(통계 숫자 쪽)은 바탕색 그대로.
    // 바탕이 매우 어두운 팀(검정·짙은 남색)은 오른쪽 끝을 살짝 밝혀 입체감을 줍니다.
    const start = clubMix(base, CLUB_BLACK, 0.25);
    const end = clubContrast(base, CLUB_WHITE) > 8 ? clubMix(base, CLUB_WHITE, 0.16) : base;

    // 글자(구단장·홈구장 라벨, 시즌 문구, 순위 숫자)에 쓰일 강조색.
    // 바탕과 대비가 모자라면 대표색을 밝게 풀어 쓴 파스텔 톤으로 대체합니다.
    let accentText = accent;
    if (clubContrast(accentText, start) < 4.5 || clubContrast(accentText, end) < 4.5) {
      accentText = clubMix(main, CLUB_WHITE, 0.8);
    }

    const glow = clubRgbList(accentText);
    const background =
      `radial-gradient(120% 160% at 12% -20%, rgba(255,255,255,0.14) 0%, rgba(255,255,255,0) 45%), ` +
      `radial-gradient(90% 140% at 100% 120%, rgba(${glow}, 0.22) 0%, rgba(${glow}, 0) 50%), ` +
      `linear-gradient(135deg, ${clubCss(start)} 0%, ${clubCss(end)} 100%)`;

    return {
      background,
      base: clubCss(base),
      accent: clubCss(accentText),
      accentRgb: clubRgbList(accentText)
    };
  }

  // 헤더(또는 퀵스탯 바)에 구단 색을 입힙니다. 내부에서 --color-gold 로 쓰이던 강조색도 함께 바꿔
  // 라벨·시즌 문구·순위 숫자·엠블럼 글로우가 구단 색 톤으로 맞춰집니다.
  function applyClubThemeToEl(el, nameEn) {
    if (!el) return;
    if (!otherTeamAccentCache[nameEn]) {
      otherTeamAccentCache[nameEn] = buildClubHeaderTheme(nameEn);
    }
    const theme = otherTeamAccentCache[nameEn];
    if (!theme) return;
    el.style.background = theme.background;
    el.style.setProperty('--color-gold', theme.accent);
    el.style.setProperty('--color-gold-rgb', theme.accentRgb);
  }

  function applyOtherTeamHeaderAccent(nameEn) {
    applyClubThemeToEl(document.querySelector('.other-team-full-header'), nameEn);
    // 다음 경기 카드의 좌우 물결 띠도 같은 구단 색으로 (밝은 모드 기준)
    const theme = otherTeamAccentCache[nameEn];
    const bodyEl = document.getElementById('otherTeamFullBody');
    if (bodyEl) {
      if (theme) bodyEl.style.setProperty('--next-wave-color', theme.base);
      else bodyEl.style.removeProperty('--next-wave-color');
    }
  }

  // ===== 팀 바로가기 모달 (Jump to Team Modal) =====
  function openOtherTeamModal() {
    renderOtherTeamGrid();
    showModalAnimated(document.getElementById('otherTeamModal'));
  }

  function closeOtherTeamModal() {
    closeModalAnimated(document.getElementById('otherTeamModal'));
  }

  function jumpToTeam(nameEn) {
    closeOtherTeamModal();
    showTeamInfoForKey(nameEn);
  }

  // 팀 순위표에서 팀 이름/로고를 클릭하면 '팀 정보' 뷰로 바로 이동합니다.
  function goToTeamInfo(nameEn) {
    showView('squad');
    showTeamInfoForKey(nameEn);
    const squadBtn = document.getElementById('viewSquadBtn');
    if (squadBtn && squadBtn.scrollIntoView) {
      squadBtn.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    }
  }

  function renderOtherTeamGrid() {
    const grid = document.getElementById('otherTeamGrid');
    if (!grid) return;
    const ranked = getRankedTeams('all');

    grid.innerHTML = ranked.map((t, idx) => {
      const rank = idx + 1;
      const isMine = isMyTeamName(t.nameEn, t.nameKo);
      const isCurrent = t.nameEn === currentTeamInfoKey;
      const name = isKorean ? t.nameKo : t.nameEn;
      const rankTxt = isKorean ? `${rank}위 · ${t.pts}점` : `#${rank} · ${t.pts} pts`;
      return `
        <button class="other-team-grid-item${isCurrent ? ' other-team-grid-item-current' : ''}" onclick="jumpToTeam('${t.nameEn.replace(/'/g, "\\'")}')">
          <img class="other-team-grid-logo" src="${t.logoSrc}" alt="${t.nameEn}">
          <span class="other-team-grid-info">
            <span class="other-team-grid-name lbl" data-en="${t.nameEn}" data-ko="${t.nameKo}">${name}${isMine ? (isKorean ? ' (우리 팀)' : ' (Us)') : ''}</span>
            <span class="other-team-grid-rank">${rankTxt}</span>
          </span>
        </button>`;
    }).join('');

    attachImageFallback();
  }

  document.addEventListener('click', function(event) {
    const card = event.target.closest('.squad-card, .squad-pcard');
    if (card && (card.dataset.playerNumber || card.dataset.playerKey)) {
      openSquadPlayerProfile(card.dataset.playerNumber || card.dataset.playerKey);
    }
  });

  document.addEventListener('click', function(event) {
    const lineupLink = event.target.closest('.lineup-squad-link');
    if (lineupLink && lineupLink.dataset.playerNumber) {
      const standalone = openSquadPlayerProfile(lineupLink.dataset.playerNumber);
      if (!standalone && lineupLink.dataset.playerComp === 'total') setSquadPlayerComp('total');
    }
  });

  document.addEventListener('click', function(event) {
    const gkCard = event.target.closest('.ti-gk-card-item');
    if (gkCard && gkCard.dataset.playerNumber) {
      openSquadPlayerProfile(gkCard.dataset.playerNumber);
    }
  });

  document.addEventListener('click', function(event) {
    const awardCard = event.target.closest('.ti-award-card-item, .pcard-award');
    if (awardCard && awardCard.dataset.playerNumber) {
      openSquadPlayerProfile(awardCard.dataset.playerNumber);
    }
  });

  // ⓘ 설명: 모바일 폭(720px 이하)에서는 말풍선 대신 아래에서 올라오는 시트(안내 시트)로 보여줍니다.
  // 제목은 ⓘ 옆 카드 제목에서, 본문은 말풍선 안의 설명 문구에서 가져와 언어 전환도 그대로 따라갑니다.
  // PC 폭에서는 기존 말풍선을 그대로 씁니다.
  function toggleInfoTooltip(event, id) {
    event.stopPropagation();
    const tip = document.getElementById(id);
    if (!tip) return;
    document.querySelectorAll('.info-tooltip').forEach(el => {
      if (el.id !== id) el.classList.remove('show');
    });
    if (isSheetViewport() && typeof showNoticeSheet === 'function') {
      tip.classList.remove('show');
      const head = tip.parentElement;
      const titleEl = head && (head.querySelector(':scope > .lbl') || head.querySelector('.stat-board-title'));
      const bodyEl = tip.querySelector('.lbl') || tip;
      showNoticeSheet({
        title: titleEl ? titleEl.textContent.trim() : '',
        desc: bodyEl.textContent.trim()
      });
      return;
    }
    tip.classList.toggle('show');
  }

  document.addEventListener('click', function() {
    document.querySelectorAll('.info-tooltip').forEach(el => el.classList.remove('show'));
  });
  
  // ===== 상세 모달 공통 닫기 정책 =====
  // 예전에는 모달마다 "배경(오버레이) 클릭 시 닫기"를 개별적으로 구현했는데(window.onclick),
  // 모든 모달이 화면 전체를 덮는 position:fixed 오버레이라서 하나가 열려 있으면
  // 그 아래 페이지의 다른 버튼/카드는 실제로는 눌리지 않고 지금 열려 있는 모달의
  // 배경만 눌리는 상태가 됩니다. 그 결과 "다른 항목을 보려고 눌렀는데 지금 열려있던
  // 상세창이 그냥 꺼져버리는" 오작동이 모달 종류를 가리지 않고 반복적으로 발생했습니다
  // (반투명 블러 배경 때문에 아래 내용이 비쳐 보여 실제로 눌리는 줄 착각하기 쉬웠습니다).
  // 그래서 배경 클릭으로 닫히는 동작 자체를 모든 상세 모달에서 없애고, 각 모달의
  // 우측 상단 닫기(×) 버튼이나 Esc 키로만 닫히게 통일합니다.
  const DETAIL_MODAL_IDS = [
    // z-index가 더 높아 다른 모달 위에 겹쳐 뜨는 것부터 먼저 닫습니다.
    { id: 'noticeSheetModal', close: () => closeNoticeSheet() },
    { id: 'squadPlayerModal', close: () => closeSquadPlayerModal() },
    { id: 'fullRecordModal', close: () => closeFullRecordModal() },
    { id: 'playerModal', close: () => closePlayerModal() },
    { id: 'statModal', close: () => closeModal() },
    { id: 'venueMapModal', close: () => closeVenueMapModal() },
    { id: 'postponedMatchesModal', close: () => closePostponedMatchesModal() },
    { id: 'matchdayPopupModal', close: () => closeMatchdayPopup() },
    { id: 'otherTeamModal', close: () => closeOtherTeamModal() },
    { id: 'archiveTeamModal', close: () => closeArchiveTeamModal() },
    { id: 'moreSheetModal', close: () => closeMoreSheet() },
    // 접속 안내·소식 팝업: 끌어서 닫거나 Esc로 닫아도 "확인/닫기" 버튼과 같이 저장·다음 팝업 순서 처리를 합니다.
    { id: 'disclaimerModal', close: () => closeDisclaimer() },
    { id: 'newsPopupModal', close: () => closeNewsPopup() }
  ];

  document.addEventListener('keydown', function(event) {
    if (event.key !== 'Escape') return;
    if (document.querySelector('dialog:modal')) return;
    for (const { id, close } of DETAIL_MODAL_IDS) {
      const modal = document.getElementById(id);
      if (modal && modal.style.display !== 'none') {
        close();
        return; // 겹쳐 떠 있을 수 있으므로 한 번에 하나씩만 닫습니다.
      }
    }
  });

  // ===== 라운드 상세(포메이션/득점/최근 전적) 모달 =====
  const POS_ROWS = [
    ['ST'],
    ['LW', 'CAM', 'RW'],
    ['LCM', 'RCM'],
    ['LB', 'LCB', 'RCB', 'RB'],
    ['GK']
  ];

  function findLineupPlayer(lineup, pos) {
    return lineup.starters.find(s => s.pos === pos);
  }

  // ===== 라인업 도움(어시스트) 표시용 헬퍼 =====
  // 득점 선수의 assists[i] = i번째 골을 도운 선수 등번호(없으면 null). data.js 주석 참고.
  function lineupAssisterName(ref) {
    const sq = squadData.find(p => p.number === ref);
    const full = sq ? (isKorean ? sq.nameKo : (sq.nameEn || sq.nameKo)) : String(ref);
    return full.split(' ')[0];
  }
  // 경기 상세에서 선수 이름을 언어에 맞게: 영문 모드에서는 선수단 명단(squadData/formerSquadData)의 영문 이름을 우선 사용합니다.
  function lineupPlayerFullName(p) {
    if (isKorean) return p.nameKo;
    const former = (typeof formerSquadData !== 'undefined' && Array.isArray(formerSquadData)) ? formerSquadData : [];
    const sq = (typeof p.statKey === 'string' && /^F\d+$/.test(p.statKey))
      ? former.find(x => x.number === parseInt(p.statKey.slice(1), 10))
      : squadData.find(x => x.number === p.number);
    return (sq && sq.nameEn) || p.nameEn || p.nameKo;
  }
  // 교체 시간 표기("전반"/"후반")를 영문 모드에서 영어로
  function lineupMinLabel(m) {
    const t = String(m == null ? '' : m);
    if (isKorean) return t;
    return t.replace('전반', '1st half').replace('후반', '2nd half');
  }
  // "최근 3경기 전적 2승 1무 0패로 우세" → "Last 3 matches: 2W 1D 0L · In favor"
  function translateHistSummary(txt) {
    const t = String(txt || '');
    if (isKorean) return t;
    const m = t.trim().match(/^(최근|통산)\s*(\d+)경기\s*전적\s*(?:\d+전\s*)?(?:(\d+)승\s*)?(?:(\d+)무\s*)?(?:(\d+)패)?\s*로\s*(우세|열세|백중세)$/);
    if (!m) return t;
    const verdict = { '우세': 'In favor', '열세': 'Trailing', '백중세': 'Evenly matched' }[m[6]];
    return `${m[1] === '통산' ? 'All-time' : 'Last'} ${m[2]} matches: ${m[3] || 0}W ${m[4] || 0}D ${m[5] || 0}L · ${verdict}`;
  }
  function lineupGoalAssistNote(ev) {
    const names = (ev.assists || []).filter(x => x !== null && x !== undefined).map(lineupAssisterName);
    if (!names.length) return '';
    return `<span class="lineup-assist-tag">(${isKorean ? '도움' : 'ast.'} ${names.join(', ')})</span>`;
  }
  // 한 경기 라인업에서 ref 선수가 기록한 어시스트 수
  function lineupAssistsMade(lineup, ref) {
    let n = 0;
    (lineup.starters || []).concat(lineup.subsIn || []).forEach(p => {
      (p.assists || []).forEach(x => { if (x !== null && x !== undefined && x === ref) n++; });
    });
    return n;
  }

  // 경기 상세(라인업) 화면 맨 위에 붙이는 "도움 한 줄 요약".
  // Every registered goal is kept, including goals with no known minute or assist.
  function buildMatchAssistSummary(lineup) {
    const players = [...(lineup.starters || []), ...(lineup.subsIn || [])];
    const goals = players.flatMap(p => (p.goals || []).map((time,index) => ({
      time:time == null || time === '-' ? '' : lineupMinLabel(time),
      scorer:lineupPlayerFullName(p), ref:p.assists?.[index]
    })));
    if (!goals.length) return '';
    const order = g => parseInt(g.time,10) || (g.time.startsWith('0') ? 0 : Infinity);
    const rows = goals.sort((a,b)=>order(a)-order(b)).map(g => {
      const hasAssist = g.ref != null && g.ref !== '-';
      const player = hasAssist && players.find(p => String(p.statKey || p.number) === String(g.ref));
      const by = hasAssist ? (player ? lineupPlayerFullName(player) : lineupAssisterName(g.ref)) : '';
      return `<div class="ux-goal">
        <span aria-hidden="true">${svgIcon('ball')}</span>
        <b>${escapeHtml(g.time)} ${escapeHtml(g.scorer)}</b>
        ${by ? `<span>${isKorean ? '도움' : 'Assist'} · ${escapeHtml(by)}</span>` : ''}
      </div>`;
    });
    return `<div class="match-assist-summary ux-goals">
      <strong>${isKorean ? '치유 득점' : 'Chizumulu goals'} · ${goals.length}</strong>
      ${rows[0]}${rows.length > 1 ? `<details class="ux-fold"${rows.length < 4 ? ' open' : ''}><summary>${isKorean ? '나머지 득점' : 'More goals'} · ${rows.length-1}</summary>${rows.slice(1).join('')}</details>` : ''}
    </div>`;
  }

  function renderLineupPitch(lineup) {
    const isKo = isKorean;

    const nameFor = (ev) => isKo ? ev.nameKo : (ev.nameEn || ev.nameKo);

    const goalsTag = (ev) => {
      const goalMins = (ev.goals || []).filter(g => g !== '-');
      return (ev.goals && ev.goals.length)
        ? `<span class="lineup-goal-tag">${svgIcon('ball')}${goalMins.length ? ' ' + goalMins.join(', ') : ''}</span>${lineupGoalAssistNote(ev)}`
        : '';
    };

    const renderCell = (pos) => {
      const starter = findLineupPlayer(lineup, pos);
      if (!starter) return '';
      const captainTag = starter.captain ? `<span class="lineup-captain-tag">C</span>` : '';

      if (!starter.outMin) {
        return `
          <div class="lineup-cell">
            <div class="lineup-pos">${pos}</div>
            <div class="lineup-player">
              <span class="lineup-num">${starter.number}</span>
              <span class="lineup-name player-name-link lineup-squad-link" data-player-number="${starter.statKey || starter.number}">${nameFor(starter)}</span>
              ${captainTag}
              ${goalsTag(starter)}
            </div>
          </div>`;
      }

      // 선발이 교체되어 나간 경우: pos가 같은 subsIn 항목들을 순서대로 이어 붙여
      // ▼(아웃) / ▲(인) 체인을 구성합니다. subsIn 항목 자체가 outMin을 가지면
      // 그 자리를 이어받는 다음 pos-일치 항목이 또 투입된 것으로 처리합니다(이중 교체).
      const subsForPos = (lineup.subsIn || []).filter(s => lineup.cupRecord
        ? [].concat(starter.replacedBy ?? []).includes(s.statKey || s.number)
        : s.pos === pos);
      const chain = [starter, ...subsForPos];

      let linesHtml = '';
      for (let i = 0; i < chain.length; i++) {
        const ev = chain[i];
        const evCaptainTag = ev.captain ? `<span class="lineup-captain-tag">C</span>` : '';
        if (i === 0) {
          linesHtml += `
            <div class="lineup-sub-line lineup-sub-line-out">
              <span class="lineup-sub-arrow">▼</span>
              <span class="lineup-sub-num">${ev.number}</span>
              <span class="lineup-sub-name player-name-link lineup-squad-link" data-player-number="${ev.statKey || ev.number}">${nameFor(ev)}</span>
              ${evCaptainTag}
              ${ev.injury ? `<span class="lineup-sub-injury">${svgIcon('injury')}</span>` : ''}
            </div>`;
        } else {
          const rawTime = lineupMinLabel(ev.inMin || '');
          const timeText = rawTime ? ((rawTime.endsWith("'") || (!isKorean && !/^\d/.test(rawTime))) ? rawTime : rawTime + "'") : '';
          linesHtml += `
            <div class="lineup-sub-line lineup-sub-line-in">
              <span class="lineup-sub-arrow">▲</span>
              ${timeText ? `<span class="lineup-sub-time">${timeText}</span>` : ''}
              <span class="lineup-sub-num">${ev.number}</span>
              <span class="lineup-sub-name player-name-link lineup-squad-link" data-player-number="${ev.statKey || ev.number}">${nameFor(ev)}</span>
              ${evCaptainTag}
              ${goalsTag(ev)}
            </div>`;
          if (ev.outMin) {
            linesHtml += `
              <div class="lineup-sub-line lineup-sub-line-out">
                <span class="lineup-sub-arrow">▼</span>
                <span class="lineup-sub-num">${ev.number}</span>
                <span class="lineup-sub-name player-name-link lineup-squad-link" data-player-number="${ev.statKey || ev.number}">${nameFor(ev)}</span>
              </div>`;
          }
        }
      }

      return `
        <div class="lineup-cell">
          <div class="lineup-pos">${pos}</div>
          ${linesHtml}
        </div>`;
    };

    const rows = (lineup.cupRecord || lineup.officialOnly) ? [
      ['LS', 'ST', 'CF', 'RS'],
      ['LW', 'LAM', 'CAM', 'RAM', 'RW'],
      ['LM', 'LCM', 'CM', 'RCM', 'RM'],
      ['LDM', 'CDM', 'RDM'],
      ['LWB', 'LB', 'LCB', 'CB', 'RCB', 'RB', 'RWB'],
      ['GK']
    ] : POS_ROWS;
    const rowsHtml = rows.map(rowPositions => {
      const cellsHtml = rowPositions.map(renderCell).join('');
      if ((lineup.cupRecord || lineup.officialOnly) && !cellsHtml) return '';
      return `<div class="lineup-row">${cellsHtml}</div>`;
    }).join('');
    return `<div class="lineup-pitch">${rowsHtml}</div>`;
  }

  // ===== 경기장(피치) 보기: 포지션 코드별 좌표(%) — 위쪽이 공격 방향 =====
  const PITCH_COORDS = {
    ST:  [50, 11], CF: [50, 11], LS: [37, 11], RS: [63, 11],
    LW:  [17, 30], CAM: [50, 30], RW: [83, 30], LAM: [30, 30], RAM: [70, 30], LM: [15, 44], RM: [85, 44],
    LCM: [35, 52], RCM: [65, 52], CM: [50, 52], LDM: [36, 56], RDM: [64, 56], CDM: [50, 58],
    LWB: [13, 66], RWB: [87, 66],
    LB:  [14, 74], LCB: [37, 76], CB: [50, 76], RCB: [63, 76], RB: [86, 74],
    GK:  [50, 88]
  };

  // 카드형 경기장 보기 전용 좌표(%). 카드가 세로로 커서 행 간격을 넓게 잡았습니다(위쪽이 공격 방향).
  // 키는 PITCH_COORDS와 같아야 합니다(canField 판정이 PITCH_COORDS 기준).
  const PITCH_CARD_COORDS = {
    ST:  [50, 9],  CF: [50, 9],  LS: [36, 9],  RS: [64, 9],
    LW:  [14, 27], CAM: [50, 27], RW: [86, 27], LAM: [32, 27], RAM: [68, 27],
    LM:  [13, 45], RM: [87, 45],
    LCM: [37, 45], RCM: [63, 45], CM: [50, 45],
    LDM: [37, 60], RDM: [63, 60], CDM: [50, 60],
    LWB: [12, 64], RWB: [88, 64],
    LB:  [13, 77], LCB: [37, 77], CB: [50, 77], RCB: [63, 77], RB: [87, 77],
    GK:  [50, 92]
  };

  // 카드 사진 파일 확장자 탐색 순서. 쓰는 확장자만 남기면 불필요한 404 요청이 줄어듭니다.
  const LINEUP_PHOTO_EXTS = ['png', 'webp', 'jpg'];
  // 사진 로드 실패 시 data-rest의 다음 후보로 넘어가고, 후보가 없으면 이미지를 제거합니다.
  window.ppCardPhotoNext = function (img) {
    const rest = (img.dataset.rest || '').split('|').filter(Boolean);
    if (!rest.length) { img.remove(); return; }
    img.src = rest.shift();
    img.dataset.rest = rest.join('|');
  };

  function renderLineupField(lineup) {
    const isKo = isKorean;
    const former = (typeof formerSquadData !== 'undefined' && Array.isArray(formerSquadData)) ? formerSquadData : [];
    const lookup = (ev) => {
      if (typeof ev.statKey === 'string' && /^F\d+$/.test(ev.statKey)) {
        return former.find(p => p.number === parseInt(ev.statKey.slice(1), 10));
      }
      return squadData.find(p => p.number === ev.number);
    };
    const nameOf = (ev) => {
      if (isKo) return ev.nameKo;
      const sq = lookup(ev);
      return (sq && sq.nameEn) || ev.nameEn || ev.nameKo;
    };

    // 실제로 쓰이는 행(y)만 골라 위(9.5%)~아래(90.5%) 사이에 고르게 펼칩니다(행 사이 간격 최대 22%).
    const rowYs = Array.from(new Set(lineup.starters.map(st => (PITCH_CARD_COORDS[st.pos] || PITCH_COORDS[st.pos])[1]))).sort((a, b) => a - b);
    const rowGap = rowYs.length > 1 ? Math.min(22, 81 / (rowYs.length - 1)) : 0;
    const rowTop = 90.5 - rowGap * (rowYs.length - 1);
    const spreadY = (y) => rowTop + rowGap * rowYs.indexOf(y);

    // ----- PC(가로로 넓은 경기장) 전용 좌표 -----
    // 비슷한 높이(y 5% 이내)의 포지션은 한 줄로 묶고, 줄 안에서는 왼쪽→오른쪽 순서로 균등 배치합니다.
    // 줄 사이 간격은 최대 26%, 맨 아래(GK)는 92%에 고정합니다.
    // 카드에는 성을 빼고 이름(첫 단어)만 표시합니다. 한 단어짜리 이름은 그대로 둡니다.
    const givenName = (full) => String(full || '').trim().split(/\s+/)[0];
    const pcRaw = lineup.starters.map(st => {
      const c = PITCH_CARD_COORDS[st.pos] || PITCH_COORDS[st.pos];
      return { st, x: c[0], y: c[1] };
    }).sort((a, b) => a.y - b.y || a.x - b.x);
    const pcRows = [];
    pcRaw.forEach(r => {
      const last = pcRows[pcRows.length - 1];
      if (last && r.y - last.y <= 5) last.items.push(r); else pcRows.push({ y: r.y, items: [r] });
    });
    pcRows.forEach(row => row.items.sort((a, b) => a.x - b.x));   // 같은 줄 안에서는 왼쪽→오른쪽
    // 카드 폭(%)과 높이(%)를 먼저 정하고, 맨 위/아래 카드가 경기장 밖으로 나가지 않도록 줄 위치를 잡습니다.
    // Share the same card dimensions for league, cups, friendlies and announced XIs.
    // A 16% card is 24% pitch-height and touches adjacent rows in a 4-4-2.
    // Preserve the existing compact cup geometry for every competition.
    const pcCardW = pcRows.length >= 6 ? 10.5 : pcRows.length === 5 ? 12.5 : 14.5;
    const pcHalfH = pcCardW * 1.5 / 2;              // 경기장 1.2:1, 카드 4:5 비율 기준(높이% = 폭% × 1.5)
    const pcTop = pcHalfH + 2, pcBottom = 100 - pcHalfH - 2;
    const pcGap = pcRows.length > 1 ? Math.min(28, (pcBottom - pcTop) / (pcRows.length - 1)) : 0;
    const pcSpacing = (n) => n <= 1 ? 0 : n === 2 ? 28 : n === 3 ? 26 : n === 4 ? 23.5 : n === 5 ? 19 : 16;
    const pcPos = new Map();
    pcRows.forEach((row, ri) => {
      const py = pcRows.length === 1 ? 50 : pcBottom - pcGap * (pcRows.length - 1 - ri);
      const sp = pcSpacing(row.items.length);
      row.items.forEach((r, i) => {
        pcPos.set(r.st, [50 + (i - (row.items.length - 1) / 2) * sp, py]);
      });
    });
    const flagOf = (sq) => (sq && sq.nationalBadge && typeof getNationalFlagSvg === 'function')
      ? getNationalFlagSvg(sq.nationalBadge.flag) : '';

    let hasFlip = false;
    const cards = lineup.starters.map(st => {
      const [x, rawY] = PITCH_CARD_COORDS[st.pos] || PITCH_COORDS[st.pos];
      const y = spreadY(rawY);
      const [px, py] = pcPos.get(st) || [x, y];
      const sq = lookup(st);
      const link = st.statKey || st.number;
      const goalN = (st.goals || []).length;
      const assistN = lineupAssistsMade(lineup, link);
      const subs = lineup.cupRecord ? [] : (lineup.subsIn || []).filter(s => s.pos === st.pos);

      // 카드용 세로 사진: "선수넘버L.확장자"(예: 4L.png, 9L.png)를 먼저 찾고,
      // 없으면 확장자를 바꿔가며 시도한 뒤, 마지막으로 기존 photoSrc(no4.png 등)를 씁니다.
      // 전 선수(F번호)는 번호가 현재 선수와 겹칠 수 있어 L 사진을 찾지 않습니다.
      const isFormerKey = typeof st.statKey === 'string' && /^F\d+$/.test(st.statKey);
      const photoCandidates = [];
      if (!isFormerKey && st.number != null) LINEUP_PHOTO_EXTS.forEach(ext => photoCandidates.push(`${st.number}L.${ext}`));
      if (sq && sq.photoSrc) photoCandidates.push(sq.photoSrc);
      const photo = photoCandidates.length
        ? `<img class="pp-card-photo" src="${photoCandidates[0]}" data-rest="${photoCandidates.slice(1).join('|')}" alt="" loading="lazy" onerror="ppCardPhotoNext(this)">` : '';
      const badges = [
        st.captain ? `<span class="pp-badge pp-badge-c" title="${isKo ? '주장' : 'Captain'}">C</span>` : '',
        goalN ? `<span class="pp-badge pp-badge-goal" title="${isKo ? '득점' : 'Goal'}">${svgIcon('ball')}${goalN > 1 ? goalN : ''}</span>` : '',
        assistN ? `<span class="pp-badge pp-badge-assist" title="${isKo ? '도움' : 'Assist'}">A${assistN > 1 ? assistN : ''}</span>` : '',
        st.outMin ? `<span class="pp-badge pp-badge-out" title="${isKo ? '교체 아웃' : 'Subbed off'}">▼</span>` : ''
      ].join('');

      const subsHtml = subs.map(sb => {
        const sg = (sb.goals || []).length;
        const sa = lineupAssistsMade(lineup, sb.statKey || sb.number);
        return `<span class="pp-card-sub">▲ ${nameOf(sb)}${sg ? ' ' + svgIcon('ball') + (sg > 1 ? sg : '') : ''}${sa ? ' A' + (sa > 1 ? sa : '') : ''}</span>`;
      }).join('');

      // ----- 교체 카드(뒷면): 이 선발을 대신해 들어온 선수. starter.replacedBy(번호/배열)가 있으면 우선, 없으면 같은 pos의 첫 subsIn -----
      let inSub = null;
      if (st.outMin) {
        const rb = st.replacedBy != null ? [].concat(st.replacedBy) : null;
        inSub = rb
          ? (lineup.subsIn || []).find(sb => rb.includes(sb.statKey || sb.number))
          : subs[0];
      }
      let backHtml = '';
      if (inSub) {
        const isq = lookup(inSub);
        const iLink = inSub.statKey || inSub.number;
        const iFormer = typeof inSub.statKey === 'string' && /^F\d+$/.test(inSub.statKey);
        const iCands = [];
        if (!iFormer && inSub.number != null) LINEUP_PHOTO_EXTS.forEach(ext => iCands.push(`${inSub.number}L.${ext}`));
        if (isq && isq.photoSrc) iCands.push(isq.photoSrc);
        const iPhoto = iCands.length
          ? `<img class="pp-card-photo" src="${iCands[0]}" data-rest="${iCands.slice(1).join('|')}" alt="" loading="lazy" onerror="ppCardPhotoNext(this)">` : '';
        const ig = (inSub.goals || []).length;
        const ia = lineupAssistsMade(lineup, iLink);
        const iBadges = [
          ig ? `<span class="pp-badge pp-badge-goal">${svgIcon('ball')}${ig > 1 ? ig : ''}</span>` : '',
          ia ? `<span class="pp-badge pp-badge-assist">A${ia > 1 ? ia : ''}</span>` : '',
          `<span class="pp-badge pp-badge-in" title="${isKo ? '교체 투입' : 'Subbed on'}">▲</span>`,
          inSub.outMin ? `<span class="pp-badge pp-badge-out" title="${isKo ? '교체 아웃' : 'Subbed off'}">▼</span>` : ''
        ].join('');
        const inMinTxt = inSub.inMin && inSub.inMin !== '-' ? lineupMinLabel(inSub.inMin) : '';
        backHtml = `
          <div class="pp-card pp-card-in lineup-squad-link" data-player-number="${iLink}">
            <div class="pp-card-id"><b class="pp-card-num">${inSub.number != null ? inSub.number : ''}</b><span class="pp-card-pos">${inSub.pos || st.pos}</span></div>
            ${iPhoto}
            <div class="pp-card-badges">${iBadges}</div>
            <div class="pp-card-nameplate">
              <span class="pp-card-name">${givenName(nameOf(inSub))}</span>
              ${inMinTxt ? `<span class="pp-card-inmin">${inMinTxt}</span>` : ''}
            </div>
          </div>`;
      }
      if (backHtml) hasFlip = true;

      const frontCard = `
          <div class="pp-card lineup-squad-link${st.outMin ? ' pp-card-out' : ''}${st.pos === 'GK' ? ' pp-card-gk' : ''}" data-player-number="${link}">
            <div class="pp-card-id"><b class="pp-card-num">${st.number != null ? st.number : ''}</b><span class="pp-card-pos">${st.pos}</span>${st.captain ? `<span class="pp-card-cap" title="${isKo ? '주장' : 'Captain'}">C</span>` : ''}</div>
            ${photo}
            <div class="pp-card-badges">${badges}</div>
            <div class="pp-card-nameplate">
              <span class="pp-card-name">${givenName(nameOf(st))}${st.injury ? ' ' + svgIcon('injury') : ''}</span>
              ${subsHtml}
            </div>
          </div>`;

      const inner = backHtml
        ? `<div class="pp-flip"><div class="pp-flip-inner"><div class="pp-flip-face pp-flip-front">${frontCard}</div><div class="pp-flip-face pp-flip-back">${backHtml}</div></div></div>`
        : frontCard;
      return `
        <div class="pp-slot" style="--mx:${x}%;--my:${y}%;--px:${px.toFixed(2)}%;--py:${py.toFixed(2)}%;">${inner}</div>`;
    }).join('');

    const lines = `
      <svg class="pp-lines" viewBox="0 0 68 100" preserveAspectRatio="none" aria-hidden="true">
        <g fill="none" stroke="currentColor" stroke-width="0.35">
          <rect x="2" y="2" width="64" height="96"/>
          <line x1="2" y1="50" x2="66" y2="50"/>
          <circle cx="34" cy="50" r="8"/>
          <rect x="13.5" y="2" width="41" height="16"/>
          <rect x="24" y="2" width="20" height="6"/>
          <rect x="13.5" y="82" width="41" height="16"/>
          <rect x="24" y="92" width="20" height="6"/>
        </g>
      </svg>`;

    // PC용 가로형 경기장 선(120×100). 하프라인 쪽 절반(센터서클 아래쪽)과 아래쪽 페널티 지역만 보여줍니다.
    const linesPc = `
      <svg class="pp-lines pp-lines-pc" viewBox="0 0 120 100" preserveAspectRatio="none" aria-hidden="true">
        <g fill="none" stroke="currentColor" stroke-width="0.45" stroke-linecap="round">
          <line x1="0" y1="7.5" x2="120" y2="7.5"/>
          <path d="M43 7.5 A17 17 0 0 0 77 7.5"/>
          <rect x="25" y="70" width="70" height="40"/>
          <rect x="41" y="88" width="38" height="22"/>
          <path d="M47 70 A14 14 0 0 1 73 70"/>
          <path d="M0 94 A6 6 0 0 0 6 100"/>
          <path d="M120 94 A6 6 0 0 1 114 100"/>
        </g>
      </svg>`;

    // 교체명단(왼쪽 패널용): 교체 투입 + 미출전 벤치를 GK→DF→MF→FW, 번호순으로 정렬
    const groupOfPos = (pos) => {
      if (pos === 'GK') return 'GK';
      if (/B$/.test(pos)) return 'DF';
      if (/^(ST|CF|LS|RS|LW|RW)$/.test(pos)) return 'FW';
      return 'MF';
    };
    const groupOrder = { GK: 0, DF: 1, MF: 2, FW: 3 };
    const benchRaw = [];
    (lineup.subsIn || []).forEach(sb => benchRaw.push({
      key: sb.statKey || sb.number, number: sb.number, sq: lookup(sb), pos: sb.pos,
      name: nameOf(sb), used: true,
      goalN: (sb.goals || []).length, assistN: lineupAssistsMade(lineup, sb.statKey || sb.number)
    }));
    (lineup.subsUnused || []).forEach(num => {
      const isFormerKey = typeof num === 'string' && /^F\d+$/.test(num);
      const dispNum = isFormerKey ? parseInt(num.slice(1), 10) : num;
      const sq = isFormerKey ? former.find(p => p.number === dispNum) : squadData.find(p => p.number === num);
      benchRaw.push({
        key: num, number: dispNum, sq, pos: sq && sq.position,
        name: sq ? (isKo ? sq.nameKo : sq.nameEn) : String(dispNum), used: false
      });
    });
    (lineup.announcedBench || []).forEach(p => benchRaw.push({
      key: p.statKey || p.number, number: p.number, sq: lookup(p), pos: p.pos,
      name: nameOf(p), used: !!(p.goals || []).length, goalN: (p.goals || []).length
    }));
    const benchRows = benchRaw.map(b => ({
      ...b, group: (b.sq && b.sq.position) || groupOfPos(b.pos || '')
    })).sort((a, b) => (groupOrder[a.group] - groupOrder[b.group]) || ((a.number || 0) - (b.number || 0)))
      .map(b => `
          <li class="lineup-side-row lineup-squad-link${b.used ? ' is-used' : ''}" data-player-number="${b.key}">
            <span class="lsr-num">${b.number != null ? b.number : ''}</span>
            <span class="lsr-pos">${b.group}</span>
            <span class="lsr-name">${b.name}</span>
            ${b.goalN ? `<span class="lsr-tag" title="${isKo ? '득점' : 'Goal'}">${svgIcon('ball')}${b.goalN > 1 ? b.goalN : ''}</span>` : ''}
            ${b.assistN ? `<span class="lsr-tag lsr-tag-a" title="${isKo ? '도움' : 'Assist'}">A${b.assistN > 1 ? b.assistN : ''}</span>` : ''}
            ${b.used ? `<span class="lsr-in" title="${isKo ? '교체 투입' : 'Subbed on'}">▲</span>` : ''}
          </li>`).join('');

    // 상단 팀 헤더: 구단 로고 / 팀명 / 감독 (staffData의 "감독" 첫 번째 인물)
    const logo = (typeof getTeamLogo === 'function') ? getTeamLogo(REPORT_TEAM_EN) : '';
    const coachGroup = (typeof staffData !== 'undefined' ? staffData : []).find(g => g.roleEn === 'Head Coach');
    const coach = coachGroup && coachGroup.people && coachGroup.people[0];
    const coachName = coach ? escapeHtml(isKo ? coach.nameKo : coach.nameEn) : '';
    const coachLink = coach?.nameEn === 'Mcfallen Mafuta';
    const coachLinkAttrs = 'href="#/coach/mcfallen-mafuta" data-coach-link';
    const coachNameHtml = coachLink ? '<a class="lineup-coach-link" '+coachLinkAttrs+'>'+coachName+'</a>' : coachName;
    const coachLabel = lineup.cupRecord
      ? (isKo ? '구단 감독' : 'Club head coach')
      : (isKo ? '감독' : 'Head Coach');
    const teamName = isKo ? REPORT_TEAM_KO : REPORT_TEAM_EN;
    const head = `
      <div class="lineup-board-head">
        ${logo ? `<img class="lineup-board-logo" src="${logo}" alt="" onerror="this.remove()">` : ''}
        <div class="lineup-board-team">
          <div class="lineup-board-name">${teamName}</div>
          ${coachName ? `<div class="lineup-board-coach">${coachLabel} ${coachNameHtml}</div>` : ''}
        </div>
        <div class="lineup-board-form">${String(lineup.formation || '').split('-').join(' · ')}</div>
      </div>`;

    // PC 전용 왼쪽 팀 패널(모바일에서는 CSS로 숨김): 로고 / 팀명 / 감독 / 교체명단 / 포메이션
    const side = `
      <aside class="lineup-side">
        <div class="lineup-side-top">
          ${logo ? `<img class="lineup-side-logo" src="${logo}" alt="" onerror="this.remove()">` : ''}
          <div class="lineup-side-team">${teamName}</div>
          ${coachName ? `<div class="lineup-side-coach"><span>${coachLabel}</span><b>${coachNameHtml}</b>${coachLink?`<a class="lineup-side-coach-photo lineup-coach-link" ${coachLinkAttrs}><img src="./감독.png" alt="${coachName}" loading="lazy" onerror="this.parentNode.remove()"></a>`:`<span class="lineup-side-coach-photo"><img src="./감독.png" alt="${coachName}" loading="lazy" onerror="this.parentNode.remove()"></span>`}</div>` : ''}
        </div>
        <div class="lineup-side-bench">
          <div class="lineup-side-title">${isKo ? '교체명단' : 'Substitutes'}</div>
          <ul class="lineup-side-list">${benchRows || `<li class="lineup-side-empty">${lineup.officialOnly ? (isKo ? '기록 미확인' : 'Not recorded') : (isKo ? '없음' : 'None')}</li>`}</ul>
        </div>
        <div class="lineup-side-form">${String(lineup.formation || '').split('-').join(' · ')}</div>
      </aside>`;

    return `<div class="lineup-board${currentMatchDetailAway ? ' is-away' : ''}">${head}${side}<div class="lineup-field-wrap"><div class="lineup-field${hasFlip && lineupShowSubs ? ' is-subs' : ''}" style="--pcw:${pcCardW}%;">${hasFlip ? `<button type="button" class="lineup-subs-toggle${lineupShowSubs ? ' is-active' : ''}" aria-pressed="${lineupShowSubs ? 'true' : 'false'}">${isKo ? (lineupShowSubs ? '선발 보기' : '교체 카드 보기') : (lineupShowSubs ? 'Starters' : 'Substitutes')}</button>` : ''}${lines.replace('class="pp-lines"', 'class="pp-lines pp-lines-m"')}${linesPc}${cards}</div></div></div>`;
  }

  function renderLineupLeft(lineup) {
    lineup = withResolvedStartingCaptain(lineup);
    const positions = lineup.starters.map(s => s.pos);
    const canField = positions.every(p => PITCH_COORDS[p]) && new Set(positions).size === positions.length;
    const mode = (canField && lineupViewMode === 'pitch') ? 'pitch' : 'list';
    const toggle = canField ? `
      <div class="lineup-view-toggle" role="group">
        <button type="button" class="lineup-view-btn${mode === 'pitch' ? ' is-active' : ''}" data-lineup-mode="pitch">${isKorean ? '경기장' : 'Pitch'}</button>
        <button type="button" class="lineup-view-btn${mode === 'list' ? ' is-active' : ''}" data-lineup-mode="list">${isKorean ? '목록' : 'List'}</button>
      </div>` : '';
    return toggle + (mode === 'pitch' ? renderLineupField(lineup) : renderLineupPitch(lineup));
  }

  function renderMatchLineupLayout(lineup, rightHtml) {
    return `<div class="match-detail-layout">
      <div class="match-detail-left">${renderLineupLeft(lineup)}</div>
      <div class="match-detail-right">${rightHtml}</div>
    </div>`;
  }

  document.addEventListener('click', function(event) {
    const tg = event.target.closest('.lineup-subs-toggle');
    if (!tg) return;
    const field = tg.closest('.lineup-field');
    if (!field) return;
    lineupShowSubs = !lineupShowSubs;
    field.classList.toggle('is-subs', lineupShowSubs);
    tg.classList.toggle('is-active', lineupShowSubs);
    tg.setAttribute('aria-pressed', lineupShowSubs ? 'true' : 'false');
    tg.textContent = isKorean ? (lineupShowSubs ? '선발 보기' : '교체 카드 보기') : (lineupShowSubs ? 'Starters' : 'Substitutes');
  });

  document.addEventListener('click', function(event) {
    const btn = event.target.closest('.lineup-view-btn');
    if (!btn || !currentMatchDetailLineup) return;
    lineupViewMode = btn.dataset.lineupMode === 'list' ? 'list' : 'pitch';
    const left = document.querySelector('#matchDetailBody .match-detail-left');
    if (left) left.innerHTML = renderLineupLeft(currentMatchDetailLineup);
  });

  function renderLineupSubs(lineup) {
    const isKo = isKorean;
    const inHtml = lineup.subsIn.length
      ? lineup.subsIn.map(s => {
          const goalMins = (s.goals || []).filter(g => g !== '-');
          const goalsHtml = (s.goals && s.goals.length)
            ? `<span class="lineup-goal-tag">${svgIcon('ball')}${goalMins.length ? ' ' + goalMins.join(', ') : ''}</span>${lineupGoalAssistNote(s)}`
            : '';
          return `<span class="lineup-sub-chip lineup-sub-chip-in">▲ ${s.inMin && s.inMin !== '-' ? lineupMinLabel(s.inMin) + ' ' : ''}${s.number} <span class="player-name-link lineup-squad-link" data-player-number="${s.statKey || s.number}">${lineupPlayerFullName(s)}</span>${goalsHtml}</span>`;
        }).join('')
      : `<span class="lineup-sub-empty">${lineup.substitutionsUnconfirmed || lineup.officialOnly || (lineup.cupRecord && !lineup.hasSubsIn) ? (isKo ? '기록 미확인' : 'Not recorded') : (isKo ? '교체 없음' : 'No substitutions')}</span>`;

    const unusedHtml = (lineup.subsUnused || []).map(num => {
      const isFormerKey = typeof num === 'string' && /^F\d+$/.test(num);
      const dispNum = isFormerKey ? num.slice(1) : num;
      const formerList = (typeof formerSquadData !== 'undefined' && Array.isArray(formerSquadData)) ? formerSquadData : [];
      const sq = isFormerKey
        ? formerList.find(p => p.number === parseInt(dispNum, 10))
        : squadData.find(p => p.number === num);
      const name = sq ? (isKo ? sq.nameKo : sq.nameEn) : dispNum;
      return `<span class="lineup-sub-chip lineup-sub-chip-unused">${dispNum} <span class="player-name-link lineup-squad-link" data-player-number="${num}">${name}</span></span>`;
    }).join('');

    return `
      <div class="lineup-subs-section">
        <div class="lineup-subs-title lbl" data-en="Substitutes (Used)" data-ko="교체 투입">${isKo ? '교체 투입' : 'Substitutes (Used)'}</div>
        <div class="lineup-subs-chips">${inHtml}</div>
      </div>
      <div class="lineup-subs-section">
        <div class="lineup-subs-title lbl" data-en="Unused Substitutes" data-ko="벤치 (미출전)">${isKo ? '벤치 (미출전)' : 'Unused Substitutes'}</div>
        <div class="lineup-subs-chips">${unusedHtml || `<span class="lineup-sub-empty">${lineup.substitutionsUnconfirmed || (lineup.cupRecord && !lineup.hasSubsUnused) ? (isKo ? '기록 미확인' : 'Not recorded') : (isKo ? '없음' : 'None')}</span>`}</div>
      </div>`;
  }

  // 경기 상세 오른쪽 열: 득점/도움 목록 (득점 선수의 goals·assists 기록으로 자동 생성)
  function renderMatchGoalsPanel(lineup) {
    const isKo = isKorean;
    const refName = (ref) => {
      if (typeof ref === 'string' && /^F\d+$/.test(ref)) {
        const fl = (typeof formerSquadData !== 'undefined' && Array.isArray(formerSquadData)) ? formerSquadData : [];
        const fp = fl.find(p => p.number === parseInt(ref.slice(1), 10));
        if (fp) return (isKo ? fp.nameKo : (fp.nameEn || fp.nameKo)).split(' ')[0];
      }
      return lineupAssisterName(ref);
    };
    const minuteKey = (m) => {
      const mm = String(m).match(/^(\d+)(?:\s*\+\s*(\d+))?/);
      return mm ? parseInt(mm[1], 10) + (mm[2] ? parseInt(mm[2], 10) / 100 : 0) : Infinity;
    };
    const events = [];
    let order = 0;
    (lineup.starters || []).concat(lineup.subsIn || []).forEach(p => {
      (p.goals || []).forEach((g, i) => {
        const a = Array.isArray(p.assists) ? p.assists[i] : null;
        const hasAssist = a !== null && a !== undefined && a !== '-';
        events.push({
          min: g, key: minuteKey(g), order: order++,
          scorer: lineupPlayerFullName(p).split(' ')[0],
          scorerRef: p.statKey || p.number,
          assist: hasAssist ? refName(a) : '',
          assistRef: hasAssist ? a : null
        });
      });
    });
    if (!events.length) return '';
    events.sort((x, y) => (x.key - y.key) || (x.order - y.order));

    const lblG = isKo ? '득점' : 'Goal';
    const lblA = isKo ? '어시스트' : 'Assist';
    const rows = events.map(e => `
      <li class="mgp-row">
        <div class="mgp-line mgp-scorer"><span class="mgp-lbl">${lblG} :</span><span class="mgp-name lineup-squad-link" data-player-number="${e.scorerRef}">${e.scorer}</span></div>
        ${e.assist ? `<div class="mgp-line mgp-assist"><span class="mgp-lbl">${lblA} :</span><span class="mgp-name lineup-squad-link" data-player-number="${e.assistRef}">${e.assist}</span></div>` : ''}
      </li>`).join('');

    return `
      <div class="match-goals-section">
        <div class="lineup-subs-title">${isKo ? '득점 · 도움' : 'Goals & Assists'}</div>
        <ul class="match-goals-panel">${rows}</ul>
      </div>`;
  }

  function renderLineupHistory(history) {
    const isKo = isKorean;
    const list = (history && history.list) || [];
    if (!list.length) return '';
    const rows = list.map(h => `
      <tr>
        <td class="h2h-comp">${escapeHtml(!isKo && h.compEn ? h.compEn : formatCompLabel(h.comp))}</td>
        <td class="h2h-score">${escapeHtml(!isKo && h.scoreEn ? h.scoreEn : translateHistScore(h.score))}</td>
        <td class="h2h-result">${escapeHtml(translateHistResult(h.result))}</td>
      </tr>`).join('');
    return `
      <div class="lineup-history-section">
        <div class="lineup-subs-title lbl" data-en="Head-to-Head" data-ko="상대 전적">${isKo ? '상대 전적' : 'Head-to-Head'}</div>
        <div class="h2h-card">
          <table class="h2h-table">
            <thead><tr>
              <th class="lbl" data-en="Match" data-ko="경기">${isKo ? '경기' : 'Match'}</th>
              <th class="lbl" data-en="Score" data-ko="스코어">${isKo ? '스코어' : 'Score'}</th>
              <th class="lbl" data-en="Result" data-ko="결과">${isKo ? '결과' : 'Result'}</th>
            </tr></thead>
            <tbody>${rows}</tbody>
          </table>
          <div class="h2h-summary">${translateHistSummary(history.summary || '')}</div>
        </div>
      </div>`;
  }

  // 상대전적 "경기" 표기를 짧게 정리합니다.
  // "2025-26 시즌 음벨와 노던 리전 풋볼 리그 24주차" 같은 "N주차"가 있는 리그 경기는
  // 리그 이름을 빼고 "25/26 시즌 24주차" 형태로 줄여서 표시합니다.
  // "2025-26 시즌 카스텔컵 지역 단계 3라운드"처럼 "주차" 표기가 없는 컵대회 등은
  // 원래 문구 그대로(대회명 포함) 표시합니다.
  // 영문 모드에서 상대전적 표의 한글 대회명·팀명·결과를 영어로 바꾸는 도우미입니다.
  // 새 대회/팀이 data.js에 추가되면 아래 사전에 한 줄만 보태면 됩니다.
  const HIST_TEAM_EN = {
    '치주물루': 'Chizumulu', '치바비': 'Chibavi', '젠다': 'Jenda', '친테체': 'Chintheche', '칠룸바': 'Chilumba',
    '마푸': 'Mafu', '심보웨': 'Simbowe', '음벨와': "M\u2019mbelwa", '치폴로폴로': 'Chipolopolo', '에크웬데니': 'Ekwendeni',
    '루베': 'Lube', '치하메': 'Chihame', '라이플리': 'Raiply', '에우티니': 'Euthini', '루비리': 'Luviri', '비전': 'Vision S'
  };
  const HIST_COMP_EN = [
    ['음벨와 노던 리전 풋볼 리그', "M\u2019mbelwa Northern Region Football League"],
    ['NRFA 리그 원', 'NRFA League One'],
    ['심소 프리미어 리그', 'Simso Premier League'],
    ['카스텔 챌린지컵', 'Castel Challenge Cup'],
    ['카스텔컵', 'Castel Cup'],
    ['FDH 뱅크컵', 'FDH Bank Cup'],
    ['북부 지역 예선', 'Northern Region Qualifiers'],
    ['지역 단계', 'Regional Stage']
  ];
  const HIST_MONTH_EN = ['', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  function histTeamEn(ko) {
    const k = String(ko || '').trim();
    return HIST_TEAM_EN[k] || k;
  }
  // "치바비 2 : 0 치주물루 (PSO 4:2)" → "Chibavi 2 : 0 Chizumulu (PSO 4:2)"
  function translateHistScore(score) {
    const text = String(score || '');
    if (isKorean) return text;
    return text.replace(/[가-힣]+/g, m => HIST_TEAM_EN[m] || m);
  }
  // "치주물루 승" → "Chizumulu win", "무승부" → "Draw", "치주물루 승(몰수승)" → "Chizumulu win (forfeit)"
  function translateHistResult(result) {
    const text = String(result || '');
    if (isKorean) return text;
    const t = text.trim();
    if (t === '무승부') return 'Draw';
    const m = t.match(/^(.+?)\s*승\s*(\(몰수승\))?$/);
    if (m) return `${histTeamEn(m[1])} win${m[2] ? ' (forfeit)' : ''}`;
    return translateHistScore(t);
  }
  function translateCompEn(text) {
    let out = String(text || '');
    HIST_COMP_EN.forEach(([ko, en]) => { out = out.split(ko).join(en); });
    out = out.replace(/(\d{4})-(\d{2})\s*시즌/g, '$1-$2 Season')
             .replace(/(^|\s)(\d{2})\s*시즌/g, (_, a, y) => `${a}20${y} Season`)
             .replace(/(\d+)\s*라운드/g, 'Round $1')
             .replace(/(\d+)\s*주차/g, 'Week $1')
             .replace(/\s*\((\d{1,2})월\s*(\d{1,2})일\)/g, (_, mo, d) => ` (${HIST_MONTH_EN[+mo] || mo} ${d})`);
    return out;
  }

  function formatCompLabel(comp) {
    const text = String(comp || '');
    // "(N주차에서 이동)" 꼬리표는 따로 떼어 두었다가 마지막에 붙입니다.
    const movedMatch = text.match(/\(\s*(\d+)\s*주차에서 이동\s*\)/);
    const base = text.replace(/\s*\(\s*\d+\s*주차에서 이동\s*\)/, '');
    const isMakeup = base.indexOf('연기경기주차') !== -1;
    const weekMatch = base.match(/(\d+)\s*주차/);
    if (!weekMatch && !isMakeup) return isKorean ? text : translateCompEn(text);
    const seasonMatch = base.match(/(\d{4})-(\d{2})/) || base.match(/(\d{2})\/(\d{2})/);
    if (!seasonMatch) return isKorean ? text : translateCompEn(text);
    const seasonShort = seasonMatch[0].length === 7
      ? `${seasonMatch[1].slice(2)}/${seasonMatch[2]}`
      : seasonMatch[0];
    const weekKo = isMakeup ? '연기 경기' : `${weekMatch[1]}주차`;
    const weekEn = isMakeup ? 'Makeup Week' : `Week ${weekMatch[1]}`;
    const movedKo = movedMatch ? ` (${movedMatch[1]}주차에서 이동)` : '';
    const movedEn = movedMatch ? ` (moved from Week ${movedMatch[1]})` : '';
    return isKorean ? `${seasonShort} 시즌 ${weekKo}${movedKo}` : `${seasonShort} Season · ${weekEn}${movedEn}`;
  }

  // 결과 문자열("3 : 1 승" 등) 끝의 승/패/무 표기를 언어에 맞게 변환
  function translateResultSuffix(resultKo) {
    const suffixMap = { '승': 'W', '패': 'L', '무': 'D' };
    const trimmed = resultKo.trim();
    const lastChar = trimmed.slice(-1);
    if (isKorean || !suffixMap[lastChar]) return resultKo;
    const scorePart = trimmed.slice(0, -1).trim();
    return `${scorePart} ${suffixMap[lastChar]}`;
  }

  // 경기 상세의 상대 팀과 일치하는 대진을 찾습니다. 진행 중인 라운드에도 최종 스코어가 먼저 반영될 수 있습니다.
  function findOurLineupMatch(roundKey, lineup) {
    const opp = lineup.opponentKo;
    const pools = [
      (typeof roundsData !== 'undefined' && roundsData[roundKey]) || [],
      (typeof scheduledRounds !== 'undefined' && scheduledRounds[roundKey]) || []
    ];
    for (const list of pools) {
      for (const m of list) {
        if (!m || m.byeKo || m.byeEn || m.postponed || m.movedToWeek) continue;
        if (m.homeKo === REPORT_TEAM_KO && (!opp || m.awayKo === opp)) return m;
        if (m.awayKo === REPORT_TEAM_KO && (!opp || m.homeKo === opp)) return m;
      }
    }
    return null;
  }

  function openMatchDetail(roundKey, weekNum) {
    returnToPlayerAfterMatch = null;   // 다른 경로로 열린 경기 상세는 선수 모달로 되돌아가지 않음
    const lineup = matchLineups[roundKey];
    if (!lineup) return;

    const isKo = isKorean;
    const weekLabel = isKo ? `${wkKo(weekNum)}` : `${wkEn(weekNum, 'Week', ' ')}`;
    const opponentTeam = leagueData.find(t => t.nameKo === lineup.opponentKo);
    const opponentName = opponentTeam ? (isKo ? opponentTeam.nameKo : opponentTeam.nameEn) : lineup.opponentKo;
    const fixture = findOurLineupMatch(roundKey, lineup);
    activeLinkedFixture = null;
    setActiveMatchPath(fixture ? {...fixture,roundKey} : null);
    matchCenterDetailArgs = [roundKey,weekNum];
    const fixtureAway = fixture?.awayKo === REPORT_TEAM_KO;
    let result = lineup.result;
    if (Number.isInteger(fixture?.homeScore) && Number.isInteger(fixture.awayScore)) {
      const ownGoals = fixtureAway ? fixture.awayScore : fixture.homeScore;
      const oppGoals = fixtureAway ? fixture.homeScore : fixture.awayScore;
      const outcome = ownGoals === oppGoals ? '무' : (ownGoals > oppGoals ? '승' : '패');
      result = `${ownGoals} : ${oppGoals} ${outcome}`;
    }
    const resultText = translateResultSuffix(result);
    document.getElementById('matchDetailTitle').textContent =
      `${weekLabel} vs ${opponentName} (${resultText})`;

    const historyData = (typeof getEffectiveRoundHistory === 'function')
      ? getEffectiveRoundHistory(roundKey, weekNum, lineup)
      : { list: lineup.recentHistory || [], summary: lineup.historySummary || '' };

    currentMatchDetailLineup = withResolvedStartingCaptain(lineup);
    currentMatchDetailAway = typeof lineup.isAway === 'boolean' ? lineup.isAway : fixtureAway;
    const bodyEl = document.getElementById('matchDetailBody');
    bodyEl.innerHTML = `
      <div class="lineup-formation-tag">${lineup.formation}</div>
      ${buildMatchAssistSummary(lineup)}
      ${renderMatchCenterSection(roundKey, lineup, opponentName, result, {
        opponentGoalMinutes: fixture?.opponentGoalMinutes,
        opponentScorers: fixtureAway ? fixture?.scorersHome : fixture?.scorersAway
      })}
      ${renderMatchLineupLayout(lineup, `
          ${renderLineupSubs(lineup)}
          ${renderMatchGoalsPanel(lineup)}
          ${renderLineupHistory(historyData)}
      `)}
    `;

    showMatchCenterDetail();
  }

  // ===== 경기 상세: 매치센터 섹션 (이벤트 타임라인 · 전/후반 결과 · MVP) =====
  // 스코어 외에는 matchLineups[roundKey]의 goals/assists/subsIn(inMin/outMin)과 teamAwards.motm을 씁니다.
  //  - 골 시간이 "-"(미상)인 골은 "시간 미상"으로 따로 모읍니다. 결과 스코어(result)가 라인업 득점 합보다
  //    크면(자책골 등) 그 차이도 "득점자 미기록"으로 취급합니다.
  //  - 상대 득점 시간이 모두 확인된 경우에만 전·후반 실점을 확정합니다.
  //  - 교체는 "전반"/"후반" 구간만 기록돼 있어서 분 단위가 아니라 구간별로 묶어 보여줍니다.
  function mcParseMinute(g) {
    const m = String(g == null ? '' : g).match(/^\s*(\d+)(?:\s*\+\s*(\d+))?/);
    if (!m) return null;
    const base = parseInt(m[1], 10);
    const extra = m[2] ? parseInt(m[2], 10) : 0;
    return { base: base, key: base + extra / 100, half: base <= 45 ? 1 : 2, label: base + (extra ? '+' + extra : '') + "'" };
  }

  function mcRefName(ref) {
    if (typeof ref === 'string' && /^F\d+$/.test(ref)) {
      const fl = (typeof formerSquadData !== 'undefined' && Array.isArray(formerSquadData)) ? formerSquadData : [];
      const fp = fl.find(p => p.number === parseInt(ref.slice(1), 10));
      if (fp) return (isKorean ? fp.nameKo : (fp.nameEn || fp.nameKo)).split(' ')[0];
    }
    return lineupAssisterName(ref);
  }

  function mcPlayerLink(p) {
    const name = lineupPlayerFullName(p).split(' ')[0];
    return `<span class="mcenter-name lineup-squad-link" data-player-number="${p.statKey || p.number}">${name}</span>`;
  }

  function renderMatchCenterSection(roundKey, lineup, opponentName, result, options = {}) {
    const isKo = isKorean;
    const starters = lineup.starters || [];
    const subsIn = lineup.subsIn || [];
    const everyone = starters.concat(subsIn);

    // --- 우리 팀 골 수집 ---
    const goals = [];
    let order = 0;
    everyone.forEach(p => {
      (p.goals || []).forEach((g, i) => {
        const a = Array.isArray(p.assists) ? p.assists[i] : null;
        goals.push({
          p: p, min: mcParseMinute(g), order: order++,
          assist: (a === null || a === undefined || a === '-') ? null : a
        });
      });
    });
    const known = goals.filter(g => g.min).sort((x, y) => (x.min.key - y.min.key) || (x.order - y.order));
    const unknown = goals.filter(g => !g.min);

    // --- 스코어 ---
    const rm = String(result || '').match(/(\d+)\s*:\s*(\d+)/);
    const oursTotal = rm ? parseInt(rm[1], 10) : null;
    const oppTotal = rm ? parseInt(rm[2], 10) : null;
    const unrecorded = oursTotal === null ? 0 : Math.max(0, oursTotal - goals.length);
    const unknownTotal = unknown.length + unrecorded;
    const h1 = known.filter(g => g.min.half === 1).length;
    const h2 = known.filter(g => g.min.half === 2).length;
    // Opponent minutes may be recorded without any opponent player identity.
    const oppMinutes = Array.isArray(options.opponentGoalMinutes) &&
      options.opponentGoalMinutes.length <= (oppTotal ?? 0)
      ? options.opponentGoalMinutes.filter(v => /^\d{1,3}(?:\s*\+\s*\d{1,2})?$/.test(String(v))).map(mcParseMinute).filter(Boolean).sort((a,b)=>a.key-b.key) : [];
    const oppUnknown = Math.max(0, (oppTotal ?? 0) - oppMinutes.length);
    const oppHalvesKnown = oppTotal !== null && oppUnknown === 0;
    const oppHalf = half => oppMinutes.filter(m => m.half === half).length;

    // --- 교체 (같은 포지션의 나가는 선수 ↔ 들어오는 선수를 순서대로 짝지음) ---
    const outsByPos = {};
    const insByPos = {};
    starters.forEach(s => { if (s.outMin) (outsByPos[s.pos] = outsByPos[s.pos] || []).push(s); });
    subsIn.forEach(s => {
      (insByPos[s.pos] = insByPos[s.pos] || []).push(s);
      if (s.outMin) (outsByPos[s.pos] = outsByPos[s.pos] || []).push(s);
    });
    const subEvents = [];
    subsIn.forEach(s => {
      const idx = (insByPos[s.pos] || []).indexOf(s);
      const out = options.cup
        ? everyone.find(p => p.outMin && [].concat(p.replacedBy ?? []).includes(s.statKey || s.number)) || null
        : (outsByPos[s.pos] || [])[idx] || null;
      const minute = options.cup ? mcParseMinute(s.inMin) : null;
      const half = minute ? minute.half : s.inMin === '전반' ? 1 : (s.inMin === '후반' ? 2 : 0);
      subEvents.push({ inP: s, outP: out, half, minute });
    });

    // --- MVP ---
    const motmNums = options.cup ? (options.awards || []) : (typeof teamAwards !== 'undefined' && teamAwards.motm && teamAwards.motm[roundKey]) || [];

    if (!rm && !goals.length && !subEvents.length && !motmNums.length) return '';

    // ---------- 전·후반 결과 ----------
    const ourName = isKo ? '치주물루' : 'Chizumulu';
    const star = unknownTotal > 0 ? '*' : '';
    // 시간이 확인된 우리 골이 하나도 없는데 미상 골만 있으면 0으로 보이지 않게 "?"로 표시
    const halfScore = (n, half) => `${(n === 0 && unknownTotal > 0 && !known.length) ? '?' : n + star} : ${oppHalvesKnown ? oppHalf(half) : '?'}`;
    let halvesHtml = '';
    if (rm) {
      const notes = [];
      if (unknownTotal > 0) {
        notes.push(isKo ? `* 득점 시간 미상 ${unknownTotal}골은 전·후반 집계에서 제외`
                        : `* ${unknownTotal} goal${unknownTotal > 1 ? 's' : ''} with no recorded minute are not counted in the halves`);
      }
      if (!oppHalvesKnown) {
        notes.push(isKo ? '? 상대 득점은 시간 기록이 없어 전·후반을 나눌 수 없음'
                        : '? Opponent goals have no recorded minutes, so halves cannot be split');
      }
      halvesHtml = `
        <div class="mcenter-card mcenter-halves-card">
          <div class="mcenter-card-title">${isKo ? '전·후반 결과' : 'Result by Half'}</div>
          <div class="mcenter-legend">${ourName} : ${opponentName}</div>
          <div class="mcenter-halves">
            <div class="mcenter-half"><span class="mcenter-half-lbl">${isKo ? '전반' : '1st half'}</span><span class="mcenter-half-score">${halfScore(h1, 1)}</span></div>
            <div class="mcenter-half"><span class="mcenter-half-lbl">${isKo ? '후반' : '2nd half'}</span><span class="mcenter-half-score">${halfScore(h2, 2)}</span></div>
            <div class="mcenter-half mcenter-half-ft"><span class="mcenter-half-lbl">${isKo ? '최종' : 'Full time'}</span><span class="mcenter-half-score">${oursTotal} : ${oppTotal}</span></div>
          </div>
          ${notes.length ? `<div class="mcenter-note">${notes.join('<br>')}</div>` : ''}
        </div>`;
    }

    // ---------- MVP ----------
    let mvpHtml = '';
    if (motmNums.length) {
      const chips = motmNums.map(n => {
        const p = everyone.find(x => x.number === n);
        const sq = squadData.find(x => x.number === n);
        const full = p ? lineupPlayerFullName(p) : (sq ? (isKo ? sq.nameKo : (sq.nameEn || sq.nameKo)) : String(n));
        const g = p ? (p.goals || []).length : 0;
        const a = lineupAssistsMade(lineup, n);
        const stat = [
          g ? (isKo ? `${g}골` : `${g} goal${g > 1 ? 's' : ''}`) : '',
          a ? (isKo ? `${a}도움` : `${a} assist${a > 1 ? 's' : ''}`) : ''
        ].filter(Boolean).join(' · ');
        return `
          <div class="mcenter-mvp">
            <span class="mcenter-mvp-ic">${svgIcon('trophy')}</span>
            <span class="mcenter-mvp-main">
              <span class="mcenter-mvp-name lineup-squad-link" data-player-number="${n}">${full}</span>
              <span class="mcenter-mvp-sub">#${n}${stat ? ' · ' + stat : ''}</span>
            </span>
          </div>`;
      }).join('');
      mvpHtml = `
        <div class="mcenter-card mcenter-mvp-card">
          <div class="mcenter-card-title">${isKo ? '경기 MVP' : 'Man of the Match'}</div>
          ${chips}
        </div>`;
    }

    // ---------- 타임라인 ----------
    const goalRow = (g) => `
      <li class="mcenter-ev mcenter-ev-goal">
        <span class="mcenter-min">${g.min ? g.min.label : '–'}</span>
        <span class="mcenter-ev-ic">${svgIcon('ball')}</span>
        <span class="mcenter-ev-body">${mcPlayerLink(g.p)}${g.assist !== null
          ? `<span class="mcenter-assist">${isKo ? '도움' : 'ast.'} <span class="mcenter-name lineup-squad-link" data-player-number="${g.assist}">${mcRefName(g.assist)}</span></span>` : ''}</span>
      </li>`;
    const subRow = (e) => `
      <li class="mcenter-ev mcenter-ev-sub">
        <span class="mcenter-min mcenter-min-sub">${e.minute ? e.minute.label : e.half ? lineupMinLabel(e.half === 1 ? '전반' : '후반') : '–'}</span>
        <span class="mcenter-ev-ic">${svgIcon('swap')}</span>
        <span class="mcenter-ev-body"><span class="mcenter-in">▲ ${mcPlayerLink(e.inP)}</span>${e.outP
          ? `<span class="mcenter-out">▼ ${mcPlayerLink(e.outP)}</span>` : ''}</span>
      </li>`;

    const groupHtml = (label, rows) => rows
      ? `<div class="mcenter-group"><div class="mcenter-group-lbl">${label}</div><ol class="mcenter-tl">${rows}</ol></div>` : '';

    // A scorer list alone gives no goal order. Use a name only for a complete, single-scorer record.
    const soleScorer = !options.cup && oppMinutes.length && !oppUnknown
      ? String(options.opponentScorers || '').trim().match(/^([^,()]+?)(?:\s*\((\d+)\s*골\))?$/)
      : null;
    const scorerKey = soleScorer && soleScorer[1].trim().toUpperCase();
    const scorerInfo = soleScorer && Number(soleScorer[2] || 1) === oppTotal
      ? playerDirectory[nameAliases[scorerKey] || scorerKey] : null;
    const opponentGoalLabel = scorerInfo && scorerInfo.nameEn
      ? escapeHtml(isKo ? scorerInfo.nameKo || scorerInfo.nameEn : scorerInfo.nameEn)
      : (isKo ? '득점 (득점자 미상)' : 'Goal (scorer unknown)');
    const opponentGoalRow = m => `
      <li class="mcenter-ev mcenter-ev-opp">
        <span class="mcenter-min">${m.label}</span>
        <span class="mcenter-ev-ic">${svgIcon('ball')}</span>
        <span class="mcenter-ev-body"><span class="mcenter-muted">${opponentName} · ${opponentGoalLabel}</span></span>
      </li>`;
    const halfRows = half => [
      ...known.filter(g => g.min.half === half).map(g => ({key:g.min.key,html:goalRow(g)})),
      ...oppMinutes.filter(m => m.half === half).map(m => ({key:m.key,html:opponentGoalRow(m)})),
      ...subEvents.filter(e => e.half === half).map(e => ({key:e.minute?.key ?? Infinity,html:subRow(e)}))
    ].sort((a,b)=>a.key-b.key).map(e=>e.html).join('');
    const firstRows = halfRows(1);
    const secondRows = halfRows(2);
    let unknownRows = unknown.map(goalRow).join('')
      + subEvents.filter(e => e.half === 0).map(subRow).join('');
    if (unrecorded > 0) {
      unknownRows += `
        <li class="mcenter-ev mcenter-ev-goal">
          <span class="mcenter-min">–</span>
          <span class="mcenter-ev-ic">${svgIcon('ball')}</span>
          <span class="mcenter-ev-body"><span class="mcenter-muted">${isKo ? `득점자 미기록 ${unrecorded}골` : `${unrecorded} goal${unrecorded > 1 ? 's' : ''} without a recorded scorer`}</span></span>
        </li>`;
    }
    const oppRows = (oppUnknown > 0)
      ? `<li class="mcenter-ev mcenter-ev-opp">
          <span class="mcenter-min">–</span>
          <span class="mcenter-ev-ic">${svgIcon('ball')}</span>
          <span class="mcenter-ev-body"><span class="mcenter-muted">${options.cup && options.opponentScorers && options.opponentScorers !== '없음' ? `${opponentName}: ${renderScorerNamesHtml(options.opponentScorers, isKo)}` : (isKo ? `${opponentName} 득점 ${oppUnknown}골 (시간·득점자 기록 없음)` : `${opponentName}: ${oppUnknown} goal${oppUnknown > 1 ? 's' : ''} (no minute or scorer recorded)`)}</span></span>
        </li>` : '';

    // 0~90분 위에 골 위치를 찍는 막대 (장식용, 같은 정보가 아래 목록에 글로 있음)
    let barHtml = '';
    const timedGoals = known.map(g => g.min).concat(oppMinutes);
    if (timedGoals.length) {
      const maxMin = Math.max(90, ...timedGoals.map(m => m.base));
      const pins = timedGoals.map(m => {
        const pct = Math.min(100, (m.base / maxMin) * 100);
        return `<span class="mcenter-pin" style="left:${pct.toFixed(1)}%"></span>`;
      }).join('');
      barHtml = `
        <div class="mcenter-bar" aria-hidden="true">
          <span class="mcenter-bar-ht" style="left:${((45 / maxMin) * 100).toFixed(1)}%"></span>
          ${pins}
          <span class="mcenter-bar-tick mcenter-bar-tick-0">0'</span>
          <span class="mcenter-bar-tick mcenter-bar-tick-ht" style="left:${((45 / maxMin) * 100).toFixed(1)}%">45'</span>
          <span class="mcenter-bar-tick mcenter-bar-tick-end">${maxMin}'</span>
        </div>`;
    }

    const bodyRows = groupHtml(isKo ? '전반' : '1st half', firstRows)
      + groupHtml(isKo ? '후반' : '2nd half', secondRows)
      + groupHtml(isKo ? '시간 미상' : 'Time unknown', unknownRows)
      + groupHtml(isKo ? '상대 팀' : 'Opponent', oppRows);

    const timelineHtml = `
      <div class="mcenter-card mcenter-timeline-card">
        <div class="mcenter-card-title">${isKo ? '경기 타임라인' : 'Match Timeline'}</div>
        ${barHtml}
        ${bodyRows || `<div class="mcenter-empty">${isKo ? '기록된 이벤트가 없어요' : 'No events recorded'}</div>`}
        ${subEvents.length && (!options.cup || subEvents.some(e => !e.minute)) ? `<div class="mcenter-note">${options.cup ? (isKo ? '교체 시간은 확인된 기록만 표시합니다.' : 'Only recorded substitution times are displayed.') : (isKo ? '교체는 전·후반 구분만 기록돼 있어 분 단위로 표시하지 않아요.' : 'Substitutions are recorded by half only, not by minute.')}</div>` : ''}
      </div>`;

    return `
      <section class="mcenter" aria-label="${isKo ? '경기 요약' : 'Match summary'}">
        <div class="mcenter-top">${halvesHtml}${mvpHtml}</div>
        ${timelineHtml}
      </section>`;
  }

  function openLinkedFixture(match, showSummary = false) {
    const homeIsMine = isMyTeamName(match.homeEn, match.homeKo);
    const ownMatch = homeIsMine || isMyTeamName(match.awayEn, match.awayKo);
    const played = Number.isInteger(match.homeScore) && Number.isInteger(match.awayScore);
    if (!showSummary && played && ownMatch && isMatchDetailAvailable(match.roundKey, homeIsMine ? match.awayKo : match.homeKo, match.forfeit)) {
      openMatchDetail(match.roundKey, roundKeyPos(match.roundKey));
      return;
    }

    returnToPlayerAfterMatch = null;
    currentMatchDetailLineup = null;
    lineupViewMode = 'pitch';
    lineupShowSubs = false;
    activeLinkedFixture = match;
    setActiveMatchPath(match);
    renderLinkedFixtureSummary();
    document.getElementById('matchDetailBody').scrollTop = 0;
    showMatchCenterDetail();
  }

  function linkedFixtureHeading(match, ko = isKorean) {
    if (match.comp === 'friendly') return ko ? '친선경기' : 'Friendly';
    if (match.comp === 'cup') {
      const name = ko ? (match.notchNameKo || match.notchNameEn || '컵대회') : (match.notchNameEn || match.notchNameKo || 'Cup');
      let round = ko ? (match.roundLabelKo || match.roundLabelEn) : (match.roundLabelEn || match.roundLabelKo);
      // The FA Cup data explicitly distinguishes regional qualifiers and the national knockout stage.
      if (match.cupId === 'faCup2627' && round) {
        if (ko && /^지역\s*\d+\s*(?:라운드|R)$/.test(round)) round = round.replace(/^지역/, '지역 예선');
        else if (ko && /^(?:\d+강|준결승|결승)$/.test(round)) round = '본선 ' + round;
        else if (!ko && /Regional/i.test(round) && !/qualif/i.test(round)) round = round.replace(/Regional/i, 'Regional Qualifier');
        else if (!ko && /^(?:Round of \d+|Quarter[- ]finals|Semi[- ]finals|Final)$/i.test(round)) round = 'Main Draw · ' + round;
      }
      return [name, round].filter(Boolean).join(' · ');
    }
    const move = changedWeekLabels(match);
    if (move) return ko ? `리그 · ${move.ko}` : `League · ${move.en}`;
    const week = roundKeyPos(match.roundKey);
    return Number.isInteger(week) && week > 0
      ? nextMatchNotchLabels(null, week)[ko ? 'ko' : 'en'] : (ko ? '리그' : 'League');
  }

  function openFriendlyLinkedFixture(m) {
    returnToPlayerAfterMatch = null;
    lineupViewMode = 'pitch';
    lineupShowSubs = false;
    currentMatchDetailLineup = null;
    currentMatchDetailAway = m.venueType === 'away';
    activeLinkedFixture = {
      comp: 'friendly', homeEn: m.home, homeKo: m.homeKo || m.home,
      awayEn: m.away, awayKo: m.awayKo || m.away,
      kickoffDate: m.date, kickoffTime: m.time, venueKo: m.venueKo, venueEn: m.venueEn,
      homeScore: m.homeScore, awayScore: m.awayScore, venueType: m.venueType,
      startingXISource: m.startingXISource, friendlyBench: m.bench || [], friendlyGoals: m.goals, scorersHome: m.scorersHome, scorersAway: m.scorersAway, highlight: m.highlight
    };
    setActiveMatchPath(activeLinkedFixture, m.id ? 'friendly/match/' + encodeURIComponent(m.id) : '');
    renderLinkedFixtureSummary();
    document.getElementById('matchDetailBody').scrollTop = 0;
    showMatchCenterDetail();
  }

  function openCupLinkedFixture(cup, r, m) {
    const home = leagueData.find(t => t.nameEn === m.home);
    const away = leagueData.find(t => t.nameEn === m.away);
    const iAmHome = isMyTeamName(m.home, m.homeKo);
    const autoScorers = Array.isArray(m.chizumuluScorers) ? m.chizumuluScorers.filter(g => g && typeof g.name === 'string' && Number.isSafeInteger(g.count) && g.count > 0).map(g => g.name + (g.count > 1 ? ' (' + g.count + '골)' : '')).join(', ') : '';
    returnToPlayerAfterMatch = null;
    currentMatchDetailLineup = null;
    lineupViewMode = 'pitch';
    lineupShowSubs = false;
    activeLinkedFixture = {
      comp: 'cup', cupId: cup.id, notchNameKo: cup.notchNameKo || cup.chipKo || cup.nameKo,
      notchNameEn: cup.notchNameEn || cup.chipEn || cup.nameEn,
      cupFixture: matchCompareCupFixture(cup.id, cup.rounds?.indexOf(r) ?? -1, r.matches?.indexOf(m) ?? -1),
      roundLabelKo: r.labelKo, roundLabelEn: r.labelEn,
      homeEn: m.home, homeKo: m.homeKo || home?.nameKo || m.home,
      awayEn: m.away, awayKo: m.awayKo || away?.nameKo || m.away,
      kickoffDate: m.date, kickoffTime: m.time, venueKo: m.venueKo, venueEn: m.venueEn,
      homeScore: m.homeScore, awayScore: m.awayScore, forfeit: m.forfeit, pso: m.pso, highlight: m.highlight,
      winnerSide: cupWinnerSide(m), postponed: m.postponed,
      scorersHome: m.scorersHome || (iAmHome ? autoScorers : ''),
      scorersAway: m.scorersAway || (isMyTeamName(m.away, m.awayKo) ? autoScorers : ''),
      cupVenue: cupMyVenueType(cup.id === 'faCup2627', m, iAmHome, cup.id)
    };
    setActiveMatchPath(activeLinkedFixture, cupMatchCenterPath(cup,r,m));
    renderLinkedFixtureSummary();
    document.getElementById('matchDetailBody').scrollTop = 0;
    showMatchCenterDetail();
  }

  // Share the league's match centre and lineup, preserving recorded cup events.
  // An announced bench is not proof of a substitution or non-appearance.
  function cupFinishedDetailHtml(match, mineHome, played) {
    const fixture = match.cupFixture;
    if (!fixture) return '';
    const official = cupAnnouncedLineup(fixture, match.cupId, true);
    const normalize = name => String(name || '').trim().toLowerCase().replace(/\s+/g, ' ');
    const opponentEn = mineHome ? match.awayEn : match.homeEn;
    const opponentKo = mineHome ? match.awayKo : match.homeKo;
    const entries = typeof cupMatchLineups === 'undefined' ? [] : Object.entries(cupMatchLineups);
    const candidates = entries.filter(([, lu]) => {
      if (!lu || !Array.isArray(lu.starters) || lu.starters.length !== 11) return false;
      if (lu.cupId && lu.cupId !== match.cupId) return false;
      if (lu.fixtureId && lu.fixtureId !== fixture.id) return false;
      if (lu.date && lu.date !== fixture.date) return false;
      if (!lu.fixtureId && lu.roundLabelKo && lu.roundLabelKo !== match.roundLabelKo) return false;
      if (!lu.fixtureId && lu.roundLabelEn && lu.roundLabelEn !== match.roundLabelEn) return false;
      if (!(lu.opponentEn && normalize(lu.opponentEn) === normalize(opponentEn)) &&
          !(lu.opponentKo && normalize(lu.opponentKo) === normalize(opponentKo))) return false;
      // Legacy records without a fixture ID must identify just one completed fixture.
      const possible = getCups().flatMap(cup => (cup.rounds || []).flatMap(round =>
        (round.matches || []).filter(m => {
          if (lu.cupId && lu.cupId !== cup.id || lu.fixtureId && lu.fixtureId !== m.id ||
              lu.date && lu.date !== m.date || !lu.fixtureId && lu.roundLabelKo && lu.roundLabelKo !== round.labelKo ||
              !lu.fixtureId && lu.roundLabelEn && lu.roundLabelEn !== round.labelEn || m.forfeit || m.postponed ||
              !Number.isInteger(m.homeScore) || !Number.isInteger(m.awayScore)) return false;
          const home = isMyTeamName(m.home, m.homeKo);
          if (!home && !isMyTeamName(m.away, m.awayKo)) return false;
          return (lu.opponentEn && normalize(lu.opponentEn) === normalize(home ? m.away : m.home)) ||
            (lu.opponentKo && normalize(lu.opponentKo) === normalize(home ? m.awayKo : m.homeKo));
        })));
      return possible.length === 1;
    });
    const manual = candidates.length === 1 ? candidates[0][1] : null;
    if (!manual && !official) return '';
    const source = manual || official;
    const starters = source.starters.map(p => ({ ...p, goals: [...(p.goals || [])] }));
    const subsIn = (manual?.subsIn || []).map(p => ({ ...p, goals: [...(p.goals || [])] }));
    const subsUnused = [...(manual?.subsUnused || [])];
    const knownBench = new Set([...subsIn.map(p => p.statKey || p.number), ...subsUnused]);
    const bench = (official?.bench || []).filter(p => !knownBench.has(p.statKey || p.number));
    const all = starters.concat(subsIn);
    const records = Array.isArray(fixture.chizumuluScorers) ? fixture.chizumuluScorers : [];
    const ownScore = mineHome ? match.homeScore : match.awayScore;
    const oppScore = mineHome ? match.awayScore : match.homeScore;
    // Prefer curated goals/assists. Fill only missing goal records from the validated cup source.
    if (played && !all.some(p => p.goals.length) && records.length &&
        records.every(g => g && Number.isSafeInteger(g.count) && g.count > 0 && g.count <= ownScore) &&
        records.reduce((sum, g) => sum + g.count, 0) === ownScore) {
      const claimed = new Set();
      records.forEach(g => {
        const name = normalize(g.name);
        const matches = all.filter(p => {
          const sq = nmpLookupPlayer(p);
          return name && [p.nameKo, p.nameEn, sq?.nameKo, sq?.nameEn, ...(Array.isArray(sq?.aliasesEn) ? sq.aliasesEn : []), ...(Array.isArray(sq?.aliasesKo) ? sq.aliasesKo : [])]
            .some(n => normalize(n) === name);
        });
        if (matches.length !== 1 || claimed.has(matches[0])) return;
        claimed.add(matches[0]);
        const minutes = Array.isArray(g.minutes) && g.minutes.length === g.count ? g.minutes : [];
        matches[0].goals = Array.from({length:g.count}, (_, i) =>
          /^\d{1,3}(?:\s*\+\s*\d{1,2})?$/.test(String(minutes[i] ?? '')) ? String(minutes[i]) : '-');
      });
    }
    const lineup = { ...source, starters, subsIn, subsUnused, announcedBench: bench, officialOnly: !manual, cupRecord: true, hasSubsIn: Array.isArray(manual?.subsIn), hasSubsUnused: Array.isArray(manual?.subsUnused) };
    currentMatchDetailLineup = withResolvedStartingCaptain(lineup);
    currentMatchDetailAway = match.cupVenue === 'away';
    const oppScorers = mineHome ? match.scorersAway : match.scorersHome;
    const key = manual ? candidates[0][0] : null;
    const awards = played && typeof cupMotmNumbers === 'function'
      ? cupMotmNumbers(match.cupId, official?.fixtureId ?? fixture.id, key) : [];
    const center = renderMatchCenterSection(null, lineup, escapeHtml(isKorean ? opponentKo : opponentEn),
      played ? ownScore + ' : ' + oppScore : '', { cup: true, awards, opponentScorers: oppScorers, opponentGoalMinutes: fixture.opponentGoalMinutes });
    return `<section class="cup-match-lineup">
      <div class="lineup-formation-tag">${escapeHtml(source.formation || '')}${manual ? '' : (isKorean ? ' · 공식 발표' : ' · Official lineup')}</div>
      ${renderMatchLineupLayout(lineup, `
        ${buildMatchAssistSummary(lineup)}
        ${lineup.hasSubsIn || lineup.hasSubsUnused ? renderLineupSubs(lineup) : ''}
        ${bench.length ? `<div class="cup-announced-bench">${announcedBenchHtml({ bench })}</div>` : ''}
        <p class="mcenter-note cup-lineup-record-note">${played ? recordedLeagueResultText() : (isKorean ? '승패 반영 완료' : 'Outcome recorded')}</p>
        ${renderMatchGoalsPanel(lineup)}
      `)}
      ${center}
    </section>`;
  }

  function renderCupLineup(match, mineHome, played, render = cupFinishedDetailHtml) {
    try {
      return render(match, mineHome, played);
    } catch (error) {
      console.warn('Cup match centre rendering failed', error);
      currentMatchDetailLineup = null;
      let fallback = '';
      try {
        fallback = cupAnnouncedLineupHtml(match.cupFixture, match.cupId, true);
      } catch (fallbackError) {
        console.warn('Cup announced lineup rendering failed', fallbackError);
      }
      return fallback + '<p class="mcenter-note">' + (isKorean ? '상세 라인업을 불러오지 못했습니다.' : 'The detailed lineup could not be loaded.') + '</p>';
    }
  }

  // Only an approved announcement for the exact fixture can be shown as official.
  // Do not infer appearances, substitutions or goals from an announcement.
  function leagueAnnouncedLineupForFixture(match, announcements) {
    if (!match || match.comp === 'cup' || match.comp === 'friendly' ||
        match.postponed || match.forfeit || match.movedToWeek || match.cancelled || match.canceled ||
        !match.fixtureId || !match.roundKey || !match.kickoffDate ||
        ![match.homeEn, match.awayEn].includes('Chizumulu United FC')) return null;
    const matches = Object.values(announcements || {}).filter(a =>
      a.competition === 'league' && a.fixtureId === match.fixtureId && a.round === match.roundKey &&
      a.date === match.kickoffDate && a.home === match.homeEn && a.away === match.awayEn &&
      Array.isArray(a.starters) && a.starters.length === 11);
    return matches.length === 1 ? matches[0] : null;
  }

  function renderAnnouncedMatchCenterLineup(match, source, mineHome, render = renderMatchLineupLayout) {
    const lineup = {
      ...source,
      starters: source.starters.map(p => ({...p, nameEn: p.nameEn || nmpLookupPlayer(p)?.nameEn || p.nameKo, goals: []})),
      announcedBench: (source.bench || []).map(p => ({...p, goals: []})),
      subsIn: [], subsUnused: [], officialOnly: true, cupRecord: match.comp === 'cup'
    };
    currentMatchDetailLineup = withResolvedStartingCaptain(lineup);
    currentMatchDetailAway = match.comp === 'cup' ? match.cupVenue === 'away' : !mineHome;
    try {
      return '<section class="official-match-lineup"><div class="lineup-formation-tag">' +
        escapeHtml(source.formation || '') + ' · ' + (isKorean ? '공식 발표' : 'Official lineup') +
        '</div>' + render(lineup, announcedBenchHtml(source) +
        '<p class="mcenter-note">' + (isKorean ? '공식 선발 및 교체 대기 명단 · 실제 교체 기록은 별도 반영' : 'Official starting XI and bench · actual substitutions recorded separately') + '</p>') +
        '</section>';
    } catch (error) {
      console.warn('Official lineup detail rendering failed', error);
      currentMatchDetailLineup = null;
      return announcedStartingXIHtml(source);
    }
  }

  function renderLinkedFixtureSummary(liveRefresh = false) {
    const match = activeLinkedFixture;
    if (!match) return;
    // A completed cup fixture is a recorded snapshot, not a live feed.
    // Background live ticks must not replace its lineup DOM or reset user interaction.
    // Explicit opening and language changes still render normally.
    if (liveRefresh && (match.comp === 'cup' || match.comp === 'friendly') && Number.isInteger(match.homeScore) && Number.isInteger(match.awayScore)) return;
    const home = isKorean ? match.homeKo : match.homeEn;
    const away = isKorean ? match.awayKo : match.awayEn;
    const cup = match.comp === 'cup';
    const friendly = match.comp === 'friendly';
    document.getElementById('matchDetailTitle').textContent = linkedFixtureHeading(match);
    const {played,winner,pending,inLiveWindow,live} = matchCenterScoreState(match);
    const teams = [[match.homeEn, home, match.scorersHome], [match.awayEn, away, match.scorersAway]];
    const teamLinks = teams.filter(([nameEn]) => leagueData.some(team => team.nameEn === nameEn));
    const mineHome = isMyTeamName(match.homeEn, match.homeKo);
    const ownMatch = mineHome || isMyTeamName(match.awayEn, match.awayKo);
    let cupLineup = '';
    if (cup) {
      currentMatchDetailLineup = null;
      currentMatchDetailAway = match.cupVenue === 'away';
      if (ownMatch && (played || winner) && !match.forfeit) {
        cupLineup = renderCupLineup(match, mineHome, played);
      }
    }
    const knownLineup = !cup && !friendly && played && ownMatch
      && isMatchDetailAvailable(match.roundKey, mineHome ? match.awayKo : match.homeKo, match.forfeit);
    const announcedSource = ownMatch && !friendly && !knownLineup && !match.forfeit && !match.postponed && !match.movedToWeek &&
      !(cup && (played || winner))
      ? (cup ? cupAnnouncedLineup(match.cupFixture, match.cupId) :
          leagueAnnouncedLineupForFixture(match, typeof announcedMatchLineups !== 'undefined' ? announcedMatchLineups : {}))
      : null;
    let announcedLineupHtml = '';
    if (announcedSource) {
      announcedLineupHtml = renderAnnouncedMatchCenterLineup(match, announcedSource, mineHome);
    } else if (!cup && !friendly) {
      currentMatchDetailLineup = null;
    }
    const friendlyEvidence = cup && ownMatch && cupPredictionTeamsConfirmed(match.homeEn,match.awayEn);
    const preview = !cup && !friendly && !played && !pending && !live && !inLiveWindow && fixtureHasPreview(match) ? matchPreviewHtml(match) :
      friendlyEvidence && !played && !winner && !live && !match.postponed ? cupMatchPredictionHtml({...match,...match.cupFixture}, match.cupVenue || 'unknown', true) + priorMeetingsSectionHtml(getPastSeasonMeetingsForMatch(match.homeEn, match.homeKo, match.awayEn, match.awayKo, null, match.kickoffDate), true) :
      cup && !played && !winner && !live && !match.postponed && teamLinks.length === 2 ? matchPreviewHtml(match, {cupVenue:match.cupVenue,cupFixture:match.cupFixture}) : '';
    const friendlyGoals = friendly && Array.isArray(match.friendlyGoals) ? match.friendlyGoals : [];
    const goals = friendlyGoals.length ? teams.filter(([nameEn, name, scorers]) => !isMyTeamName(nameEn, name) && scorers && scorers !== '없음') : teams.filter(([, , scorers]) => scorers && scorers !== '없음');
    const cupFeed=cup&&live?nmsLiveFeedRows(live,true):[];
    const crest = (nameEn, name) => {
      const logo = cup || friendly ? cupLogoSrc(nameEn) : getTeamLogo(nameEn);
      return logo ? `<img class="team-logo fixture-info-crest" src="${escapeHtml(logo)}" data-en-name="${escapeHtml(nameEn)}" alt="" decoding="async">`
        : blankCrestSlot(nameEn, 'fixture-info-crest fixture-info-crest-fallback') || `<span class="fixture-info-crest fixture-info-crest-fallback" aria-hidden="true">${escapeHtml(String(name || '?').trim().charAt(0) || '?')}</span>`;
    };
    const friendlySource = friendly && match.startingXISource?.sameStartersConfirmed && Array.isArray(match.startingXISource.starters) && match.startingXISource.starters.length === 11 ? match.startingXISource : null;
    const friendlyLineup = friendlySource ? {
      ...friendlySource,
      starters: friendlySource.starters.map(p => ({ ...p, nameEn: p.nameEn || nmpLookupPlayer(p)?.nameEn || p.nameKo, goals: friendlyGoals.filter(g => g.number === p.number).map(g => String(g.minute)) })),
      announcedBench: (match.friendlyBench || []).map(p => ({...p, goals: friendlyGoals.filter(g => g.number === p.number).map(g => String(g.minute))})),
      subsIn: [], subsUnused: [], officialOnly: true, cupRecord: true, hasSubsIn: false, hasSubsUnused: false
    } : null;
    if (friendly) {
      currentMatchDetailLineup = withResolvedStartingCaptain(friendlyLineup);
      currentMatchDetailAway = match.venueType === 'away';
    }
    const body = document.getElementById('matchDetailBody');
    // Completed friendlies with a confirmed XI use the same full match-detail
    // layout as league matches; the compact summary remains an error fallback.
    if (friendlyLineup && played && ownMatch) {
      try {
        const opponent = mineHome ? away : home;
        const ownScore = mineHome ? match.homeScore : match.awayScore;
        const opponentScore = mineHome ? match.awayScore : match.homeScore;
        const outcome = ownScore === opponentScore ? (isKorean ? '무' : 'D') : ownScore > opponentScore ? (isKorean ? '승' : 'W') : (isKorean ? '패' : 'L');
        const result = ownScore + ' : ' + opponentScore;
        const goalsHtml = friendlyGoals.length ? '<div class="match-goals-section"><div class="lineup-subs-title">' + (isKorean ? '득점자' : 'Scorers') + '</div><ul class="match-goals-panel">' + friendlyGoals.map(g =>
          '<li class="mgp-row"><div class="mgp-line mgp-scorer"><span class="mgp-lbl">' + escapeHtml(String(g.minute)) + '′</span><span class="mgp-name lineup-squad-link" data-player-number="' + escapeHtml(String(g.number)) + '">' + escapeHtml(isKorean ? g.nameKo : g.nameEn) + (g.penalty ? ' (PK)' : '') + '</span></div></li>').join('') + '</ul></div>' : '';
        let historyHtml = '';
        try {
          const prior = getPastSeasonMeetingsForMatch(match.homeEn, match.homeKo, match.awayEn, match.awayKo, null, match.kickoffDate);
          historyHtml = priorMeetingsSectionHtml(prior, true);
        } catch (error) {
          console.warn('Friendly previous meetings unavailable', error);
        }
        const details = renderMatchLineupLayout(friendlyLineup, goalsHtml + announcedBenchHtml({bench:friendlyLineup.announcedBench}) +
          '<p class="mcenter-note">' + (isKorean ? '선발 11명 확인 · 교체 기록 및 도움 미확인 · 공식전 통계 제외' : 'Confirmed starting XI · substitutions and assists unconfirmed · excluded from official stats') + '</p>' +
          historyHtml);
        document.getElementById('matchDetailTitle').textContent = linkedFixtureHeading(match) + ' vs ' + opponent + ' (' + result + ' ' + outcome + ')';
        body.innerHTML = '<div class="lineup-formation-tag">' + escapeHtml(friendlyLineup.formation || '') + '</div>' + details;
        if (currentView === 'match') renderMatchCenterIdentity();
        return;
      } catch (error) {
        console.warn('Friendly full match detail rendering failed', error);
      }
    }
    body.innerHTML = `
      ${cupLineup}
      ${announcedLineupHtml}
      <section class="linked-fixture-info">
        ${friendlyGoals.length ? `<div class="fixture-info-goals"><h3>${isKorean ? '득점자' : 'Scorers'}</h3>${friendlyGoals.map(g => `<div class="fixture-info-goal-row"><span>${escapeHtml(String(g.minute))}′</span><div><b>⚽ ${escapeHtml(isKorean ? g.nameKo : g.nameEn)}${g.penalty ? ' (PK)' : ''}</b></div></div>`).join('')}<p class="club-comp-note">${isKorean ? '상대 득점자 및 도움 미확인 · 공식전 통계 제외' : 'Opposition scorer and assists unconfirmed · excluded from official stats'}</p></div>` : ''}
        ${goals.length ? `<div class="fixture-info-goals"><h3>${isKorean ? '득점자' : 'Scorers'}</h3>${goals.map(([nameEn, name, scorers]) => `<div class="fixture-info-goal-row">${crest(nameEn, name)}<div><b>${escapeHtml(name)}</b><p>${renderScorerNamesHtml(scorers, isKorean)}</p></div></div>`).join('')}</div>` : ''}
        ${cupFeed.length?'<div class="fixture-info-goals"><h3>'+(isKorean?'경기 진행 소식':'Match updates')+'</h3><div class="nmc-feed-list">'+cupFeed.map(r=>'<div class="nmc-feed-row"><span class="nmc-feed-time">'+escapeHtml(r.t)+'</span><span class="nmc-feed-text">'+r.icon+' '+escapeHtml(r.text)+'</span></div>').join('')+'</div></div>':''}
        ${preview}
         ${(knownLineup || friendlyLineup) ? `<div class="fixture-info-actions">
          ${knownLineup ? `<button type="button" class="rmd-act-btn" data-fixture-action="lineup">${isKorean ? '라인업·상세 기록' : 'Lineup and match report'}</button>` : ''}
          ${friendlyLineup ? `<button type="button" class="rmd-act-btn" data-fixture-action="friendly-detail" aria-controls="friendlyMatchDetail" aria-expanded="false">${isKorean ? '상세보기' : 'Match details'}</button>` : ''}
        </div>` : ''}
        ${teamLinks.length ? `<div class="fixture-info-teams" role="group" aria-label="${isKorean ? '구단 정보' : 'Club information'}">${teamLinks.map(([nameEn, name]) =>
          `<button type="button" class="rmd-act-btn" data-fixture-team="${escapeHtml(nameEn)}" aria-label="${escapeHtml(isKorean ? name + ' 구단 정보' : name + ' club information')}"><span>${escapeHtml(name)}</span><span aria-hidden="true">›</span></button>`).join('')}</div>` : ''}
      </section>
      ${friendlyLineup ? '<section id="friendlyMatchDetail" hidden></section>' : ''}
    `;
    if (currentView === 'match') renderMatchCenterIdentity();
    body.querySelector('[data-fixture-action="friendly-detail"]')?.addEventListener('click', event => {
      const panel = body.querySelector('#friendlyMatchDetail');
      if (!panel) return;
      const opening = panel.hidden;
      if (opening && !panel.hasChildNodes()) {
        try {
          panel.innerHTML = '<div class="lineup-formation-tag">' + escapeHtml(friendlyLineup.formation || '') + ' · ' + (isKorean ? '선발 확인' : 'Confirmed starters') + '</div>' + renderMatchLineupLayout(friendlyLineup, '<p class="mcenter-note">' + (isKorean ? '이번 친선경기 한정 · 교체 기록 및 도움 미확인 · 공식전 통계 제외' : 'This friendly only · substitutions and assists unconfirmed · excluded from official stats') + '</p>');
        } catch (error) {
          console.warn('Friendly lineup rendering failed', error);
          panel.innerHTML = announcedStartingXIHtml(friendlySource, true);
        }
      }
      panel.hidden = !opening;
      panel.classList.toggle('cup-match-lineup', opening);
      event.currentTarget.setAttribute('aria-expanded', String(opening));
      event.currentTarget.textContent = panel.hidden ? (isKorean ? '상세보기' : 'Match details') : (isKorean ? '접기' : 'Collapse details');
      if (opening) requestAnimationFrame(() => panel.scrollIntoView({ block: 'start', behavior: 'auto' }));
    });
    body.querySelector('[data-fixture-action="lineup"]')?.addEventListener('click', () => {
      openMatchDetail(match.roundKey, roundKeyPos(match.roundKey));
      body.scrollTop = 0;
      document.getElementById('matchCenterDetailsTab')?.focus({ preventScroll: true });
    });
    body.querySelectorAll('[data-fixture-team]').forEach(button => {
      button.addEventListener('click', () => {
        dismissLinkedFixtureForNavigation();
        goToTeamInfo(button.dataset.fixtureTeam);
      });
    });
  }

  function dismissLinkedFixtureForNavigation() {
    clearMatchCenterHighlight();
    activeLinkedFixture = null;
    activeMatchPath = '';
    matchCenterFixture = null;
    matchCenterDetailArgs = null;
    matchCenterTab = 'details';
    closeMatchCompareModal(false);
    document.getElementById('matchDetailModal').style.display = 'none';
    document.getElementById('matchCenterView').style.display = 'none';
  }

  function closeMatchDetail() {
    if (currentView !== 'match') return;
    const fixture = matchCenterFixture;
    const origin = matchCenterOrigin;
    const id = returnToPlayerAfterMatch;
    returnToPlayerAfterMatch = null;
    dismissLinkedFixtureForNavigation();
    if (origin && history.state?.matchOrigin) history.back();
    else if (fixture?.comp === 'cup') { cupSelectedId = fixture.cupId; showCupView(); }
    else if (fixture?.comp === 'friendly') { currentTeamInfoKey = REPORT_TEAM_EN; currentTeamInfoTab = 'results'; showView('squad'); }
    else { showView('rounds'); }
    if (!origin || !history.state?.matchOrigin) syncMatchPath(true);
    if (id !== null && id !== undefined && !origin) openSquadPlayerModal(id);
  }

  // ===== 경기 전 팀 비교(전적 비교) 모달 =====
  // "다음 경기"(아직 결과가 안 나온 라운드 카드)에서만 버튼이 노출되고,
  // 스코어가 입력되어 결과 카드로 바뀌는 순간 버튼 자체가 더 이상 렌더링되지
  // 않으므로 이 모달도 자연히 더는 뜨지 않습니다.
  function getTeamCompareSnapshot(nameEn, nameKo) {
    const ranked = getRankedTeams('all');
    const idx = ranked.findIndex(t => t.nameEn === nameEn);
    const team = idx !== -1 ? ranked[idx] : leagueData.find(t => t.nameEn === nameEn);
    const rank = idx !== -1 ? idx + 1 : null;
    const form = (typeof computeOfficialFormGuide === 'function') ? computeOfficialFormGuide(nameEn, nameKo) : null;
    return { team, rank, form };
  }

  function mcFormDotsHtml(form, { separateLabels = false } = {}) {
    const results = form ? form.recentForm : [];
    if (!results.length) {
      return `<span class="mc-form-empty lbl" data-en="No matches yet" data-ko="경기 기록 없음">${isKorean ? '경기 기록 없음' : 'No matches yet'}</span>`;
    }
    const label = { W: isKorean ? '승' : 'W', D: isKorean ? '무' : 'D', L: isKorean ? '패' : 'L' };
    return results.map(m => {
      const r = m.result;
      const comp = m.competition === 'league' ? (isKorean ? '리그' : 'L') : m.competition === 'faCup2627' ? 'FA' : (isKorean ? '음벨' : 'MC');
      const forfeit = isKorean ? '몰수' : 'FF';
      const detail = (m.competition ? comp + ' · ' : '') + label[r] + (m.forfeit ? ' · ' + (isKorean ? '몰수 경기 (예측 제외)' : 'Forfeit (excluded from forecast)') : '');
      const labels = separateLabels
        ? `<small class="mc-form-comp tc-form-competition">${m.competition ? comp : ''}</small><small class="mc-form-comp tc-form-status">${m.forfeit ? forfeit : ''}</small>`
        : (m.competition || m.forfeit ? `<small class="mc-form-comp">${m.forfeit ? forfeit : comp}</small>` : '');
      return `<span class="mc-form-item${m.forfeit ? ' is-forfeit' : ''}" title="${escapeHtml(detail)}" aria-label="${escapeHtml(detail)}"><span class="mc-form-dot mc-form-${r.toLowerCase()}">${label[r]}</span>${labels}</span>`;
    }).join('');
  }

  function mcStatRow(labelEn, labelKo, homeVal, awayVal, betterIsHigher) {
    const homeNum = Number(homeVal);
    const awayNum = Number(awayVal);
    let homeBetter = false, awayBetter = false;
    if (!Number.isNaN(homeNum) && !Number.isNaN(awayNum) && homeNum !== awayNum && betterIsHigher !== null) {
      homeBetter = betterIsHigher ? homeNum > awayNum : homeNum < awayNum;
      awayBetter = betterIsHigher ? homeNum < awayNum : homeNum > awayNum;
    }
    return `
      <div class="mc-stat-row">
        <span class="mc-stat-val${homeBetter ? ' mc-stat-better' : ''}">${homeVal}</span>
        <span class="mc-stat-label lbl" data-en="${labelEn}" data-ko="${labelKo}">${isKorean ? labelKo : labelEn}</span>
        <span class="mc-stat-val${awayBetter ? ' mc-stat-better' : ''}">${awayVal}</span>
      </div>`;
  }

  // 아직 결과가 안 나온(예정/연기) 경기의 "전적 비교" 모달에서, 우리 팀(치주물루)이 낀
  // 매치업이라면 matchLineups[roundKey].recentHistory(라운드가 끝난 뒤 채워짐) 또는
  // upcomingMatchHistory[roundKey].recentHistory(미리 적어둔 메모)에서 그 상대와의
  // 이전 맞대결 스코어 목록을 그대로 가져옵니다. 우리 팀이 아닌 매치업은 이런 메모가
  // 없으므로 null을 반환합니다.
  function getPriorMeetingsForMatch(homeEn, homeKo, awayEn, awayKo, roundKey) {
    if (!roundKey) return null;
    if (!isMyTeamName(homeEn, homeKo) && !isMyTeamName(awayEn, awayKo)) return null;

    const pickEntry = (key) => {
      const fromUpcoming = (typeof upcomingMatchHistory !== 'undefined' && upcomingMatchHistory[key])
        ? upcomingMatchHistory[key] : null;
      const fromLineup = (typeof matchLineups !== 'undefined' && matchLineups[key])
        ? matchLineups[key] : null;
      return (fromUpcoming && fromUpcoming.recentHistory && fromUpcoming.recentHistory.length) ? fromUpcoming : fromLineup;
    };

    let entry = pickEntry(roundKey);

    // 연기됐다가 다른 주차로 재편성된 경기(movedFromWeek)는, 과거 상대전적 메모가
    // "원래 잡혀 있던 주차"의 키(예: round11)에 적혀 있는 경우가 많습니다. 현재 주차 키(예: round13)로
    // 못 찾았다면, 이 매치업의 movedFromWeek 원래 주차 키로도 찾아봅니다.
    if (!(entry && entry.recentHistory && entry.recentHistory.length)) {
      const sameMatch = m => !m.byeKo && !m.byeEn
        && ((m.homeEn === homeEn || m.homeKo === homeKo) && (m.awayEn === awayEn || m.awayKo === awayKo));
      const pools = [];
      if (typeof scheduledRounds !== 'undefined' && scheduledRounds[roundKey]) pools.push(scheduledRounds[roundKey]);
      if (typeof roundsData !== 'undefined' && roundsData[roundKey]) pools.push(roundsData[roundKey]);
      for (const pool of pools) {
        const found = pool.find(sameMatch);
        if (found && found.movedFromWeek) {
          const altEntry = pickEntry('round' + found.movedFromWeek);
          if (altEntry && altEntry.recentHistory && altEntry.recentHistory.length) { entry = altEntry; break; }
        }
      }
    }

    const list = entry ? entry.recentHistory : null;
    return (list && list.length) ? { list, historySummary: entry.historySummary || '' } : null;
  }

  // 전적 비교 창의 "상대전적(이전경기)" 목록 — 치주물루가 낀 경기에서만 만듭니다.
  // 주차 키(roundKey)별 메모를 찾는 대신 computeH2HHistory()(상대팀별 통산 기록)에서 이 상대를 찾아,
  // 확정된 컵 결과와 과거 시즌 기록, 이번 시즌에 이미 치른 리그 맞대결을 합산합니다.
  //  - 이번 시즌 경기는 지금 보고 있는 경기(roundKey)보다 앞선 주차만 넣습니다(보고 있는 경기 자신과 이후 경기는 제외).
  //  - 이번 시즌 경기는 확정 스코어가 있는 roundsData/scheduledRounds 기록으로 만들고, 메모(26/27 ...)에 적힌 같은 경기는
  //    중복되므로 제외합니다. 같은 경기가 여러 라운드 메모에 적혀 있어도 한 번만 나오게 합니다.
  // 치주물루가 없는 매치업은 null → 아무것도 표시하지 않습니다.
  function getPastSeasonMeetingsForMatch(homeEn, homeKo, awayEn, awayKo, roundKey, beforeDate = null) {
    const homeIsMine = isMyTeamName(homeEn, homeKo);
    const awayIsMine = isMyTeamName(awayEn, awayKo);
    if (!homeIsMine && !awayIsMine) return null;
    if (typeof computeH2HHistory !== 'function') return null;
    const oppEn = homeIsMine ? awayEn : homeEn;
    const oppKo = homeIsMine ? awayKo : homeKo;
    const rec = computeH2HHistory({ includeFriendlies: true }).find(r => r.nameEn === oppEn || r.nameKo === oppKo);
    if (!rec) return null;

    const posOf = k => parseInt(String(k || '').replace('round', ''), 10);
    const curPos = roundKey ? posOf(roundKey) : NaN;
    const oppShort = Object.keys(HIST_TEAM_EN).find(k => String(rec.nameKo || '').indexOf(k) === 0) || rec.nameKo;

    // 1) 이번 시즌에 이미 치른 맞대결 (최근 경기가 위로)
    const thisSeason = rec.matches
      .filter(m => m.source === 'season' && (isNaN(curPos) || posOf(m.roundKey) < curPos))
      .sort((x, y) => posOf(y.roundKey) - posOf(x.roundKey))
      .map(m => {
        const pos = posOf(m.roundKey);
        const fromNo = (m.movedFromWeek && typeof regularWeekNumber === 'function') ? regularWeekNumber(m.movedFromWeek) : null;
        const wk = ((typeof weekLabelKo === 'function') ? weekLabelKo(pos) : `${pos}주차`)
          + (fromNo ? ` (${fromNo}주차에서 이동)` : '');
        const scoreText = m.homeAway === 'H'
          ? `치주물루 ${m.myGoals} : ${m.oppGoals} ${oppShort}`
          : `${oppShort} ${m.oppGoals} : ${m.myGoals} 치주물루`;
        const forfeit = m.forfeit ? '(몰수승)' : '';
        const result = m.result === 'W' ? `치주물루 승${forfeit}`
                     : (m.result === 'D' ? '무승부' : `${oppShort} 승${forfeit}`);
        return { comp: `26/27 시즌 ${wk}`, score: scoreText, result };
      });

    const list = thisSeason.concat(buildCupAndHistoricalH2HList({ ...rec, matches: rec.matches.filter(m => m.source !== 'friendly' || !beforeDate || m.date < beforeDate) }));
    return list.length ? { list, historySummary: '' } : null;
  }

  // recentHistory 한 건의 "result" 텍스트(예: "치주물루 승", "치주물루 승(몰수승)", "무승부",
  // "심보웨 승")를 우리 팀 기준 W/D/L로 분류합니다.
  function classifyPriorResult(resultText) {
    const t = String(resultText || '');
    if (t.indexOf('무승부') !== -1) return 'D';
    if (t.indexOf('치주물루') !== -1 && t.indexOf('승') !== -1) return 'W';
    return 'L';
  }

  // 위에서 찾은 이전 맞대결 목록을 예쁜 카드 목록 + 승무패 요약으로 렌더링합니다(항상 펼쳐진 상태).
  // Presentation only: preserve the full text and use a known short name when available.
  function mcBroadcastTeamHtml(name, teamEn = '') {
    const full = String(name || '');
    const aliases = Object.entries(HIST_TEAM_EN).map(([ko, en]) => isKorean ? ko : en)
      .sort((a, b) => b.length - a.length);
    const short = aliases.find(a => full === a || full.startsWith(a + ' ')) || full;
    const matches = leagueData.filter(t => {
      const n = isKorean ? t.nameKo : t.nameEn;
      return n === full || n === short || n.startsWith(short + ' ');
    });
    const extraAliases = { '카롱가 파이리츠': 'Karonga Pirates FC', '카롱가 파이리츠 FC': 'Karonga Pirates FC', 'Karonga Pirates': 'Karonga Pirates FC' };
    const extraName = extraAliases[full] || (Object.prototype.hasOwnProperty.call(CUP_EXTRA_LOGO_SRC, full) ? full : '');
    const logo = cupLogoSrc(teamEn || (matches.length === 1 ? matches[0].nameEn : extraName));
    return `<span class="mc-record-team" title="${escapeHtml(full)}">${logo ? `<img class="mc-record-crest" src="${escapeHtml(logo)}" alt="" loading="lazy">` : ""}<span>${escapeHtml(short)}${short !== full ? `<span class="mc-record-long">${escapeHtml(full.slice(short.length))}</span>` : ""}</span></span>`;
  }

  function mcBroadcastHistoricalScoreHtml(score) {
    const text = String(score || '');
    // Only separate a clearly recorded numeric score. Preserve all other
    // result strings, including winner-only and unresolved results, verbatim.
    const m = text.match(/^(.+?) (\d+ *: *\d+) (.+?)( \(.+\))?$/u);
    if (!m) return escapeHtml(text);
    return `<span class="mc-record-line">${mcBroadcastTeamHtml(m[1])} <strong class="mc-record-score">${escapeHtml(m[2])}</strong> ${mcBroadcastTeamHtml(m[3])}</span>${m[4] ? `<span class="mc-record-status">${escapeHtml(m[4])}</span>` : ""}`;
  }

  function priorMeetingsSectionHtml(prior, broadcast = false) {
    if (!prior || !prior.list || !prior.list.length) return '';
    const list = prior.list;
    const wdlLabel = { W: isKorean ? '승' : 'W', D: isKorean ? '무' : 'D', L: isKorean ? '패' : 'L' };

    let w = 0, d = 0, l = 0;
    const rows = list.map(h => {
      const r = classifyPriorResult(h.result);
      if (r === 'W') w++; else if (r === 'D') d++; else l++;
      const isForfeit = String(h.result || '').indexOf('몰수') !== -1;
      const forfeitTag = isForfeit
        ? `<span class="mc-prior-forfeit-tag">${isKorean ? '(몰수승)' : '(Forfeit)'}</span>`
        : '';
      return `
        <div class="mc-prior-row mc-prior-row-${r.toLowerCase()}">
          <span class="mc-prior-badge mc-prior-badge-${r.toLowerCase()}">${wdlLabel[r]}</span>
          <div class="mc-prior-row-main">
            <span class="mc-prior-comp">${escapeHtml(!isKorean && h.compEn ? h.compEn : formatCompLabel(h.comp))}</span>
            <span class="mc-prior-score">${broadcast ? mcBroadcastHistoricalScoreHtml(!isKorean && h.scoreEn ? h.scoreEn : translateHistScore(h.score)) : escapeHtml(!isKorean && h.scoreEn ? h.scoreEn : translateHistScore(h.score))}${forfeitTag}</span>
          </div>
        </div>`;
    }).join('');

    const playedTxt = isKorean ? `총 ${list.length}경기` : `${list.length} PLD`;

    return `
      <div class="mc-prior-block">
        <div class="mc-prior-header">
          <span class="mc-prior-title lbl" data-en="${prior.allTime ? 'All-time Head-to-Head' : 'Previous Meetings'}" data-ko="${prior.allTime ? '역대 상대전적' : '상대전적(이전경기)'}">${prior.allTime ? (isKorean ? '역대 상대전적' : 'All-time Head-to-Head') : (isKorean ? '상대전적(이전경기)' : 'Previous Meetings')}</span>
          <span class="mc-prior-played">${playedTxt}</span>
        </div>
        <div class="mc-prior-wdl">
          <span class="mc-prior-wdl-item mc-prior-wdl-w"><b>${w}</b>${wdlLabel.W}</span>
          <span class="mc-prior-wdl-item mc-prior-wdl-d"><b>${d}</b>${wdlLabel.D}</span>
          <span class="mc-prior-wdl-item mc-prior-wdl-l"><b>${l}</b>${wdlLabel.L}</span>
        </div>
        ${broadcast ? `<div class="mc-record-basis">${isKorean ? '치주물루 기준' : 'Chizumulu perspective'}</div>
        <div class="mc-record-wdl-bar" aria-hidden="true">
          <span class="mc-record-w" style="flex:${w}"></span><span class="mc-record-d" style="flex:${d}"></span><span class="mc-record-l" style="flex:${l}"></span>
        </div>` : ''}
        <div class="mc-prior-list">${rows}</div>
      </div>`;
  }

  // 승/무/패 확률 막대 (홈-무-원정 3분할, 각 구간 폭 = 확률%)
  function mcAiProbBarHtml(pred, homeShort, awayShort, fixedDecimals = false) {
    const h = pred.homeWinPct, d = pred.drawPct, a = pred.awayWinPct;
    const fmtPct = v => (fixedDecimals || v < 10 ? v.toFixed(1) : Math.round(v)) + '%';
    return `
      <div class="mc-ai-probbar">
        <div class="mc-ai-prob-seg mc-ai-prob-home" style="flex:${Math.max(h, 0.001)}" title="${homeShort} ${fmtPct(h)}"></div>
        <div class="mc-ai-prob-seg mc-ai-prob-draw" style="flex:${Math.max(d, 0.001)}" title="${isKorean ? '무승부' : 'Draw'} ${fmtPct(d)}"></div>
        <div class="mc-ai-prob-seg mc-ai-prob-away" style="flex:${Math.max(a, 0.001)}" title="${awayShort} ${fmtPct(a)}"></div>
      </div>
      <div class="mc-ai-prob-labels">
        <span class="mc-ai-prob-label mc-ai-prob-label-home"><b>${fmtPct(h)}</b> ${homeShort}</span>
        <span class="mc-ai-prob-label mc-ai-prob-label-draw"><b>${fmtPct(d)}</b> ${isKorean ? '무' : 'Draw'}</span>
        <span class="mc-ai-prob-label mc-ai-prob-label-away"><b>${fmtPct(a)}</b> ${awayShort}</span>
      </div>`;
  }

  function cupPredictionTeamsConfirmed(home,away) {
    const valid = name => typeof name === 'string' && name.trim() && !/\s\/\s|\bwinner\b|\bTBD\b|\bTBA\b/i.test(name);
    return valid(home) && valid(away) && home !== away && (isMyTeamName(home) || isMyTeamName(away));
  }
  function cupMatchPredictionHtml(fixture, cupVenue, fixtureOrder = false) {
    const {homeEn,homeKo,awayEn,awayKo} = fixture;
    if (!cupPredictionTeamsConfirmed(homeEn,awayEn) || fixture.forfeit || fixture.cancelled || fixture.canceled || fixture.postponed ||
        fixture.winnerSide || fixture.pso || fixture.homeScore != null || fixture.awayScore != null ||
        !['faCup2627','mmbelwaCup'].includes(fixture.cupId)) return '';
    const date = fixture.kickoffDate || fixture.date;
    const time = fixture.kickoffTime || fixture.time;
    // Do not present a pre-match forecast after kickoff, including result-pending games.
    const starts = kickoffUTCMillis(date,time || '00:00');
    if (date && (!starts || Date.now() >= starts)) return '';
    const pred = predictCupMatchWithFriendlyEvidence(homeEn,awayEn,true,date);
    const title = isKorean ? '정규시간 승무패 예측' : 'Regulation forecast';
    const head = `<div class="cup-prediction-head"><strong>${title}</strong></div>`;
    if (!pred) return `<div class="cup-match-prediction" role="group" aria-label="${title}">${head}<div class="cup-prediction-label">${isKorean ? '데이터 부족 · 예측 보류' : 'Insufficient data · forecast withheld'}</div></div>`;
    const mineHome = isMyTeamName(homeEn,homeKo);
    const names = [isKorean ? homeKo || homeEn : homeEn,isKorean ? awayKo || awayEn : awayEn].map(escapeHtml);
    const colors = [homeEn,awayEn].map((name,i)=>TEAM_COLORS[name]?.main || ((i===0)===mineHome?'#164f91':'#687780'));
    // Largest remainder rounding keeps displayed totals exactly 100.0%.
    const round = values => {
      const units = values.map(v=>Math.floor(v*10));
      let rest = 1000-units.reduce((s,v)=>s+v,0);
      const order = values.map((v,i)=>i).sort((a,b)=>(values[b]*10-units[b])-(values[a]*10-units[a]));
      for(let i=0;i<rest;i++) units[order[i%order.length]]++;
      return units.map(v=>v/10);
    };
    const bar = (values,labels,shades) => {
      const pct = round(values);
      return `<div class="mc-ai-probbar" aria-hidden="true">${pct.map((v,i)=>`<div class="mc-ai-prob-seg" style="flex:${v};background:${shades[i]}"></div>`).join('')}</div>
        <div class="mc-ai-prob-labels" style="display:grid;grid-template-columns:repeat(${pct.length},minmax(0,1fr));gap:4px;text-align:center">${pct.map((v,i)=>`<span class="mc-ai-prob-label"><b>${v.toFixed(1)}%</b> ${labels[i]}</span>`).join('')}</div>`;
    };
    const confidence = {high:['높음','High'],medium:['보통','Medium'],low:['낮음','Low'],insufficient:['데이터 부족','Insufficient data']}[pred.confidence];
    const basis = isKorean
      ? `공식 ${pred.officialSample}경기 (스코어 확인 ${pred.scoredSample}, 승패만 ${pred.outcomeOnlySample}) · 친선 ${pred.friendlySample} · 공통 상대 ${pred.commonSample}`
      : `${pred.officialSample} official (${pred.scoredSample} scored, ${pred.outcomeOnlySample} result only) · ${pred.friendlySample} friendlies · ${pred.commonSample} common opponents`;
    const note = isKorean ? '중립구장 · 몰수 제외 · 친선 5%' : 'Neutral · forfeits excluded · friendlies 5%';
    const uncertain = pred.unknownOpponentPrior ? (isKorean?'상대 리그 정보가 없어 평균 전력으로 계산했어요.':'The opponent’s league is unknown, so we used average strength.') : '';
    const penalty = pred.penaltyAssumption ? (isKorean?'비기면 두 팀의 승부차기 승률을 각각 50%로 봐요.':'Each team has a 50% chance in a shootout after a draw.') : (isKorean?'비기면 두 팀의 승부차기 기록을 반영해요.':'Shootout records are used in case of a draw.');
    return `<div class="cup-match-prediction ux-cup-forecast" role="group" aria-label="${title}">${head}
      <div class="cup-prediction-scenario" data-cup-prediction-side="neutral">
        ${bar([pred.homeWinPct,pred.drawPct,pred.awayWinPct],[names[0],isKorean?'무승부':'Draw',names[1]],[colors[0],'#82868c',colors[1]])}
        <div class="ux-advance"><strong>${isKorean?'다음 라운드 진출 확률':'Advancement probability'}</strong>
        ${bar([pred.firstAdvancePct,pred.secondAdvancePct],names,colors)}
          <span class="ux-caption">${penalty}</span>
        </div>
        <div class="ux-confidence">${isKorean?'신뢰도':'Confidence'} · ${confidence[isKorean?0:1]}</div>
        ${uncertain ? `<span class="ux-caption">${uncertain}</span>` : ''}
        <details class="ux-fold"><summary>${isKorean?'예측에 사용한 기록':'Forecast details'}</summary>
          <div class="mc-forecast-caption">${basis}<br>${note}<br>${isKorean?'단판 승자 진출 기준':'Single-match knockout'}</div>
        </details>
      </div></div>`;
  }

  // "AI 예측" 블록 전체(제목 배지 + 확률바 + 예상스코어 + 자동 코멘트).
  // 아직 결과가 안 나온 경기라면 팀/폼/순위 데이터를 모아 predictSingleMatch +
  // buildAiPredictionNarrative(둘 다 data.js)로 확률과 코멘트를 계산합니다.
  function aiPredictionBlockHtml(homeEn, homeKo, awayEn, awayKo, home, away, collapsible = false) {
    if (typeof predictSingleMatch !== 'function') return '';
    const pred = predictSingleMatch(homeEn, homeKo, awayEn, awayKo);
    if (!pred) return '';

    const homeName = isKorean ? homeKo : homeEn;
    const awayName = isKorean ? awayKo : awayEn;
    const homeShort = homeName.split(' ')[0];
    const awayShort = awayName.split(' ')[0];

    const narrative = (typeof buildAiPredictionNarrative === 'function')
      ? buildAiPredictionNarrative({
          homeName: homeShort, awayName: awayShort, pred,
          homeRank: home.rank, awayRank: away.rank,
          homeForm: computeOfficialFormGuide(homeEn, homeKo, { includeForfeits: false }),
          awayForm: computeOfficialFormGuide(awayEn, awayKo, { includeForfeits: false }),
          isKorean
        })
      : [];

    const scoreTxt = `${pred.predictedHomeGoals} : ${pred.predictedAwayGoals}`;
    const xgTxt = isKorean
      ? `예상 득점 ${pred.expectedHomeGoals.toFixed(2)} : ${pred.expectedAwayGoals.toFixed(2)}`
      : `Expected goals ${pred.expectedHomeGoals.toFixed(2)} : ${pred.expectedAwayGoals.toFixed(2)}`;

    // AI 예측 성적표에 쌓인 오차 패턴으로 자동 보정이 적용됐다면 계수와 함께 알려줍니다.
    // correctionMode에 따라 "×배율" 또는 "+골" 표기를 다르게 씁니다.
    const isAdditiveCorr = pred.correctionMode === 'additive';
    const homeCorrTxt = isAdditiveCorr
      ? `${pred.homeCorrectionOffset > 0 ? '+' : ''}${pred.homeCorrectionOffset.toFixed(2)}${isKorean ? '골' : ' goals'}`
      : `×${pred.homeCorrectionFactor.toFixed(2)}`;
    const awayCorrTxt = isAdditiveCorr
      ? `${pred.awayCorrectionOffset > 0 ? '+' : ''}${pred.awayCorrectionOffset.toFixed(2)}${isKorean ? '골' : ' goals'}`
      : `×${pred.awayCorrectionFactor.toFixed(2)}`;
    const correctionLineHtml = pred.correctionApplied
      ? `<div class="mc-ai-correction lbl" data-en="Auto-corrected from past prediction errors (home ${homeCorrTxt} / away ${awayCorrTxt}, n=${pred.correctionSampleSize})" data-ko="지난 예측 오차를 반영해 자동 보정됨(홈 ${homeCorrTxt} · 원정 ${awayCorrTxt}, 표본 ${pred.correctionSampleSize}경기)">${isKorean ? `지난 예측 오차를 반영해 자동 보정됨(홈 ${homeCorrTxt} · 원정 ${awayCorrTxt}, 표본 ${pred.correctionSampleSize}경기)` : `Auto-corrected from past prediction errors (home ${homeCorrTxt} / away ${awayCorrTxt}, n=${pred.correctionSampleSize})`}</div>`
      : '';

    return `
      <div class="mc-ai-block">
        <div class="mc-ai-header">
          <span class="mc-ai-badge lbl" data-en="AI Prediction" data-ko="AI 예측">${isKorean ? 'AI 예측' : 'AI Prediction'}</span>
          ${collapsible ? '' : `<span class="mc-ai-score">${scoreTxt}</span>`}
        </div>
        ${collapsible ? `<div class="mc-forecast-caption">${isKorean ? '예상 스코어' : 'Predicted score'}</div>
        <div class="mc-forecast-score">${mcBroadcastTeamHtml(homeName, homeEn)} <span class="mc-ai-score">${scoreTxt}</span> ${mcBroadcastTeamHtml(awayName, awayEn)}</div>` : ''}
        ${mcAiProbBarHtml(pred, homeShort, awayShort)}
        <div class="mc-ai-xg">${xgTxt}</div>
        ${collapsible ? `<details class="mc-forecast-details"><summary>${isKorean ? "상세 예측 분석" : "Prediction analysis"}</summary>` : ""}
        <ul class="mc-ai-text">
          ${narrative.map(l => `<li>${l}</li>`).join('')}
        </ul>
        ${correctionLineHtml}
        <div class="mc-ai-disclaimer lbl" data-en="Estimate based on this season’s results (Poisson model)." data-ko="이번 시즌 기록을 바탕으로 한 포아송 모형의 예상치예요.">
          ${isKorean ? '이번 시즌 기록을 바탕으로 한 포아송 모형의 예상치예요.' : "Estimate based on this season’s results (Poisson model)."}
        </div>
        ${collapsible ? "</details>" : ""}
      </div>`;
  }

  // ===== "이 경기와 관련된 것" (전적 비교 모달 하단 연결 블록) =====
  // 다음 경기 / 핵심 득점자 / 바로가기 칩을 모아서, 이 경기에서 다른 화면으로 이어지게 합니다.
  // 새로 입력할 데이터는 없고 roundsData·scheduledRounds·topScorersData에서 계산합니다.
  function relIsPlayed(m) {
    return typeof m.homeScore === 'number' && typeof m.awayScore === 'number';
  }

  // 주차와 실제 경기 순서는 재편성으로 달라질 수 있습니다.
  function relNextMatchOf(teamEn, teamKo, roundKey, opponentEn, now = Date.now()) {
    if (!roundKey) return null;
    const matchesTeam = m => (teamEn && (m.homeEn === teamEn || m.awayEn === teamEn)) ||
      (teamKo && (m.homeKo === teamKo || m.awayKo === teamKo));
    const fixtures = key => (roundsData[key] || []).concat(scheduledRounds[key] || [])
      .filter(m => m && !m.byeKo && !m.byeEn && !m.movedToWeek && !m.postponed &&
        !m.cancelled && !m.canceled && matchesTeam(m));
    const time = m => m.kickoffDate ? kickoffUTCMillis(m.kickoffDate, m.kickoffTime || '23:59') : null;
    const reference = fixtures(roundKey).find(m => (m.homeEn === opponentEn || m.awayEn === opponentEn) && Number.isFinite(time(m)));
    const after = Math.max(now, reference ? time(reference) : 0);
    let next = null;
    for (const key of allRoundKeysIncludingScheduled()) {
      for (const match of fixtures(key)) {
        if (relIsPlayed(match) || match.forfeit || match === reference) continue;
        const at = time(match);
        if (!Number.isFinite(at) || at <= after || (next && at >= next.at)) continue;
        next = { key, pos: roundKeyPos(key), match, at };
      }
    }
    return next;
  }

  function relDateShort(dateStr) {
    const [y, mo, d] = String(dateStr).split('-').map(Number);
    const monthEn = new Date(y, mo - 1, d).toLocaleDateString('en-US', { month: 'short' });
    return { ko: `${mo}/${d}`, en: `${monthEn} ${d}` };
  }

  function relChip(attrs, koTxt, enTxt, extraCls) {
    return `<button type="button" class="mc-rel-chip lbl${extraCls ? ' ' + extraCls : ''}" ${attrs} data-en="${escapeHtml(enTxt)}" data-ko="${escapeHtml(koTxt)}">${escapeHtml(isKorean ? koTxt : enTxt)}</button>`;
  }

  function relNextMatchRowHtml(teamEn, teamKo, roundKey, opponentEn) {
    const shortKo = teamKo.split(' ')[0];
    const shortEn = teamEn.split(' ')[0];
    const nxt = relNextMatchOf(teamEn, teamKo, roundKey, opponentEn);
    let chip;
    if (!nxt) {
      const koTxt = '확정 일정 없음', enTxt = 'No confirmed fixture';
      chip = `<span class="mc-rel-empty lbl" data-en="${enTxt}" data-ko="${koTxt}">${isKorean ? koTxt : enTxt}</span>`;
    } else {
      const m = nxt.match;
      const isHome = m.homeEn === teamEn || m.homeKo === teamKo;
      const oppKo = (isHome ? m.awayKo : m.homeKo).split(' ')[0];
      const oppEn = (isHome ? m.awayEn : m.homeEn).split(' ')[0];
      const dt = relDateShort(m.kickoffDate);
      const tailKo = ' · ' + dt.ko, tailEn = ' · ' + dt.en;
      const koTxt = `${wkKo(nxt.pos)} · ${oppKo} (${isHome ? '홈' : '원정'})${tailKo}`;
      const enTxt = `${wkEn(nxt.pos, 'Week', ' ')} · ${oppEn} (${isHome ? 'H' : 'A'})${tailEn}`;
      chip = relChip(`data-rel="week" data-week="${nxt.pos}"`, koTxt, enTxt);
    }
    return `<div class="mc-rel-row"><span class="mc-rel-team lbl" data-en="${escapeHtml(shortEn)}" data-ko="${escapeHtml(shortKo)}">${escapeHtml(isKorean ? shortKo : shortEn)}</span><div class="mc-rel-chips">${chip}</div></div>`;
  }

  function relScorersRowHtml(teamEn, teamKo) {
    const shortKo = teamKo.split(' ')[0];
    const shortEn = teamEn.split(' ')[0];
    const list = (typeof topScorersData !== 'undefined' ? topScorersData : [])
      .filter(p => p.teamEn === teamEn).slice(0, 2);
    const chips = list.length
      ? list.map(p => relChip(
          `data-rel="player" data-player-key="${escapeHtml(p.key)}"`,
          `${p.nameKo} · ${p.goals}골`,
          `${p.nameEn} · ${p.goals} ${p.goals === 1 ? 'goal' : 'goals'}`,
          'player-name-link')).join('')
      : `<span class="mc-rel-empty lbl" data-en="No goals yet" data-ko="아직 득점 없음">${isKorean ? '아직 득점 없음' : 'No goals yet'}</span>`;
    return `<div class="mc-rel-row"><span class="mc-rel-team lbl" data-en="${escapeHtml(shortEn)}" data-ko="${escapeHtml(shortKo)}">${escapeHtml(isKorean ? shortKo : shortEn)}</span><div class="mc-rel-chips">${chips}</div></div>`;
  }

  function matchRelatedHtml(homeEn, homeKo, awayEn, awayKo, roundKey) {
    const groupLabel = (en, ko) => `<div class="mc-rel-label lbl" data-en="${en}" data-ko="${ko}">${isKorean ? ko : en}</div>`;
    let html = '';

    if (roundKey) {
      html += `<div class="mc-rel-group">${groupLabel('Next league fixture', '다음 리그 경기')}
        ${relNextMatchRowHtml(homeEn, homeKo, roundKey, awayEn)}
        ${relNextMatchRowHtml(awayEn, awayKo, roundKey, homeEn)}</div>`;
    }

    html += `<div class="mc-rel-group">${groupLabel('Top scorers', '핵심 득점자')}
      ${relScorersRowHtml(homeEn, homeKo)}
      ${relScorersRowHtml(awayEn, awayKo)}</div>`;

    // 바로가기 칩: 이전/다음 주차, (다른 화면에서 열었을 때) 이 주차, 두 팀 페이지, 팀 비교 탭
    const chips = [];
    if (roundKey) {
      const keys = allRoundKeysIncludingScheduled();
      const i = keys.indexOf(roundKey);
      if (currentView !== 'match' && i > 0) {
        const p = roundKeyPos(keys[i - 1]);
        chips.push(relChip(`data-rel="week" data-week="${p}"`, `◀ ${wkKo(p)}`, `◀ ${wkEn(p, 'Week', ' ')}`));
      }
      if (typeof currentView !== 'undefined' && (currentView !== 'rounds' || currentRoundKey !== roundKey)) {
        const p = roundKeyPos(roundKey);
        chips.push(relChip(`data-rel="week" data-week="${p}"`, `${wkKo(p)} 전체 경기`, `All ${wkEn(p, 'Week', ' ')} matches`));
      }
      if (currentView !== 'match' && i !== -1 && i < keys.length - 1) {
        const p = roundKeyPos(keys[i + 1]);
        chips.push(relChip(`data-rel="week" data-week="${p}"`, `${wkKo(p)} ▶`, `${wkEn(p, 'Week', ' ')} ▶`));
      }
    }
    [[homeEn, homeKo], [awayEn, awayKo]].forEach(([en, ko]) => {
      if (!leagueData.some(t => t.nameEn === en)) return;
      chips.push(relChip(`data-rel="team" data-team="${escapeHtml(en)}"`, `${ko.split(' ')[0]} 팀 페이지`, `${en.split(' ')[0]} team page`));
    });
    if (typeof currentView === 'undefined' || !['teamCompare','match'].includes(currentView)) {
      chips.push(relChip(`data-rel="compare" data-a="${escapeHtml(homeEn)}" data-b="${escapeHtml(awayEn)}"`, '팀 비교 탭에서 자세히', 'Full comparison'));
    }
    html += `<div class="mc-rel-group">${groupLabel('Shortcuts', '바로가기')}<div class="mc-rel-chips mc-rel-chips-wrap">${chips.join('')}</div></div>`;

    return `<div class="mc-related">
      <div class="mc-form-title lbl" data-en="Related fixtures and teams" data-ko="관련 경기·구단">${isKorean ? '관련 경기·구단' : 'Related fixtures and teams'}</div>
      ${html}
    </div>`;
  }

  // 관련 블록 칩 클릭: 모달을 닫고 해당 화면으로 이동합니다.
  // 선수 칩은 기존 .player-name-link 핸들러가 선수 모달을 열어주므로, 여기서는 가려지지 않게 비교 모달만 닫습니다.
  document.addEventListener('click', function(event) {
    const el = event.target.closest('#matchCompareModal [data-rel]');
    if (!el) return;
    const act = el.dataset.rel;
    // 닫기 전에 어떤 경기의 모달이었는지 기억해둡니다(closeMatchCompareModal 이 지웁니다).
    const ctxRoundKey = lastMatchCompareArgs ? (lastMatchCompareArgs[4] || '') : '';
    const chipGroup = el.classList.contains('mc-h2h-row') ? 'h2h'
      : (act === 'player' ? 'scorer'
      : ((act === 'week' && el.closest('.mc-rel-row')) ? 'next_fixture' : 'shortcut'));
    trackEvent('related_chip_click', {
      chip_type: act,
      chip_group: chipGroup,
      round_key: ctxRoundKey,
      target: act === 'week' ? el.dataset.week
        : (act === 'team' ? el.dataset.team
        : (act === 'player' ? el.dataset.playerKey
        : (el.dataset.a + ' vs ' + el.dataset.b)))
    }, 'related_chip_' + chipGroup + (chipGroup === 'shortcut' ? '_' + act : ''));
    if (act !== 'player') closeMatchCompareModal(false);
    if (act === 'week') {
      goToRoundWeek(Number(el.dataset.week));
    } else if (act === 'team') {
      if (leagueData.some(t => t.nameEn === el.dataset.team)) goToTeamInfo(el.dataset.team);
    } else if (act === 'compare') {
      teamCompareA = el.dataset.a;
      teamCompareB = el.dataset.b;
      showView('teamCompare');
    }
  });

  // played = { homeScore, awayScore } 가 넘어오면 "이미 끝난 경기"용 화면입니다:
  // VS 자리에 실제 스코어를 보여주고, 의미가 없는 AI 예측 블록은 숨깁니다.
  let lastMatchCompareArgs = null; // 모달이 열려 있는 동안 언어 전환 시 다시 그리기 위해 기억해둡니다.
  let mcRerendering = false;       // 언어 전환으로 다시 그리는 중에는 '열기' 이벤트를 세지 않기 위한 플래그

  function matchCompareCupFixture(cupId, roundIndex, matchIndex) {
    // Use the recorded kickoff, before getDisplayCups supplies its display-only default.
    if (roundIndex < 0 || matchIndex < 0) return null;
    const cup = getCups().find(entry => entry.id === cupId);
    const round = cup?.rounds?.[roundIndex];
    const fixture = round?.matches?.[matchIndex];
    if (!fixture) return null;
    return {
      ...fixture, cupId, compKo: cup.nameKo, compEn: cup.nameEn,
      roundLabelKo: round.labelKo, roundLabelEn: round.labelEn,
      kickoffDate: fixture.date, kickoffTime: fixture.time
    };
  }

  function openLeagueMatchCenter(homeEn, awayEn, roundKey) {
    const match = matchCompareLeagueFixture(homeEn,awayEn,roundKey);
    if (match && !match.movedToWeek) openLinkedFixture({...match,roundKey});
  }
  function matchCompareLeagueFixture(homeEn, awayEn, roundKey) {
    return roundKey && buildRoundMatches(roundKey).find(match => match.homeEn === homeEn && match.awayEn === awayEn);
  }

  function matchCompareStatus(fixture, isCup) {
    if (fixture.forfeit) return 'forfeit';
    if (fixture.postponed || fixture.movedToWeek) return 'postponed';
    if (validLeagueResultScore(fixture.homeScore, fixture.awayScore)) return 'finished';
    if (isCup && cupWinnerSide(fixture)) return 'finished';
    if (!isCup && pendingLeagueResultForFixture(fixture)) return 'finished';
    if (!isCup && fixture.pendingResult) return 'result-pending';
    const now = Date.now();
    const kickoff = kickoffUTCMillis(fixture.kickoffDate, fixture.kickoffTime);
    if (!isCup && kickoff && now >= kickoff && now < kickoff + LEAGUE_LIVE_WINDOW_AFTER_MS) {
      const live = leagueLiveRenderedCache.find(item =>
        resolveLeagueTeamNameEn(item.homeTeam) === fixture.homeEn &&
        resolveLeagueTeamNameEn(item.awayTeam) === fixture.awayEn && isLeagueMatchInLiveWindow(item));
      if (live?.ended || live?.status === 'full_time') return 'finished';
      if (live) return leagueLiveRefreshFailed ? 'last-known' : 'live';
    }
    if (!fixture.kickoffDate) return 'date-pending';
    if (!isCup) return seasonFixtureStatus(fixture, now);
    const resultDue = kickoff ? kickoff + LEAGUE_LIVE_WINDOW_AFTER_MS : kickoffUTCMillis(fixture.kickoffDate, '23:59') + 60000;
    return now >= resultDue ? 'result-pending' : 'upcoming';
  }

  function updateMatchCompareInfoStatus() {
    if (currentView === 'match' && matchCenterFixture) { renderMatchCenterIdentity(); return; }
    const status = document.querySelector('#matchCompareBody .mc-info-status');
    if (!status || !lastMatchCompareArgs) return;
    const [homeEn, , awayEn, , roundKey, , options] = lastMatchCompareArgs;
    if (options.cupFixture) return;
    const fixture = matchCompareLeagueFixture(homeEn, awayEn, roundKey);
    if (!fixture) return;
    const state = matchCompareStatus(fixture, false);
    if (status.firstElementChild.dataset.matchStatus !== (state === 'pending' ? 'result-pending' : state)) {
      status.innerHTML = matchStatusBadge(state, '');
    }
  }

  function matchCompareVenue(fixture, roundKey) {
    if (!fixture.cupId) return getTeamVenue(fixture.homeEn, roundKeyPos(roundKey));
    const cleanName = name => /^(?:TBD|TBC|미정|[-–—])$/i.test(String(name || '').trim()) ? '' : name;
    const nameEn = cleanName(fixture.venueEn);
    const nameKo = cleanName(fixture.venueKo);
    if (!nameEn && !nameKo) return null;
    const names = new Set([venueKey(nameEn), venueKey(nameKo)].filter(Boolean));
    const matches = registeredVenues().filter(v => names.has(venueKey(v.nameEn)) || names.has(venueKey(v.nameKo)));
    const translations = new Set(matches.map(v => v.nameKo).filter(Boolean));
    const coordinates = new Map(matches.filter(v => Number.isFinite(v.lat) && Number.isFinite(v.lng))
      .map(v => [`${v.lat},${v.lng}`, v]));
    const location = coordinates.size === 1 ? coordinates.values().next().value : null;
    const cupNamesKo = { 'mkondezi ground': '므콘데지 그라운드' };
    return {
      nameEn: nameEn || nameKo,
      nameKo: nameKo || (translations.size === 1 && translations.values().next().value) || cupNamesKo[venueKey(nameEn)] || nameEn,
      lat: location?.lat, lng: location?.lng
    };
  }

  function matchCompareVenueSide(fixture) {
    if (!fixture.cupId) return 'home';
    if (fixture.venueType === 'neutral') return 'neutral';
    const isClubHome = isMyTeamName(fixture.home, fixture.homeKo);
    const isClubMatch = isClubHome || isMyTeamName(fixture.away, fixture.awayKo);
    if (isClubMatch) return 'neutral';
    if (!isClubMatch && ['home', 'away'].includes(fixture.venueType)) return fixture.venueType;
    return fixture.haConfirmed === true && cupHomeAwayKnown(fixture) ? 'home' : 'unknown';
  }

  function matchCompareDateHtml(date, time) {
    const label = (value, day) => isKorean ? `${shortDateLabel(value)} (${WEEKDAY_KO[day]})` :
      `${value.slice(8)} <span>${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][Number(value.slice(5, 7)) - 1]}</span> (<span>${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][day]}</span>)`;
    const dateOnly = typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) ? new Date(`${date}T00:00:00Z`) : null;
    if (!dateOnly || !Number.isFinite(dateOnly.getTime()) || dateOnly.toISOString().slice(0, 10) !== date) {
      return `<dd>${isKorean ? '날짜 미정' : 'Date TBD'}</dd>`;
    }
    const dateHtml = `<time class="mc-info-value" datetime="${date}">${label(date, dateOnly.getUTCDay())}</time>`;
    if (!/^([01]?\d|2[0-3]):[0-5]\d$/.test(time || '')) {
      return `<dd>${dateHtml}<span class="mc-info-sub">${isKorean ? '시간 미정' : 'Time TBD'}</span></dd>`;
    }
    const cat = time.padStart(5, '0');
    const kstDate = new Date(kickoffUTCMillis(date, cat) + KST_OFFSET_MS);
    const kstIso = kstDate.toISOString();
    const kstDay = kstIso.slice(0, 10);
    const kst = kstIso.slice(11, 16);
    const nextDate = kstDay === date ? '' : `${label(kstDay, kstDate.getUTCDay())} `;
    return `<dd>${dateHtml}<span class="mc-info-sub mc-info-times"><time datetime="${date}T${cat}+02:00">${cat} CAT</time><time datetime="${kstDay}T${kst}+09:00">${nextDate}${kst} KST</time></span></dd>`;
  }

  function matchCompareWeatherHidden(state) {
    return ['finished', 'forfeit', 'result', 'result-pending', 'pending'].includes(state);
  }

  function matchCompareInfoHtml(fixture, roundKey, venue, side) {
    const text = (ko, en) => isKorean ? ko : en;
    return `<section class="mc-info match-center-weather" aria-label="${text('경기 날씨', 'Match weather')}"><dl class="mc-info-grid">
        <div class="mc-info-weather"><dt>${svgIcon('cloud')}<span>${text('경기 날씨', 'Match weather')}</span></dt><dd><span class="mc-info-value" data-match-forecast aria-live="polite">${text('미확인', 'Unconfirmed')}</span><span class="mc-info-sub">${text('킥오프 기준', 'At kickoff')}</span></dd></div>
      </dl>
    </section>`;
  }

  function matchCompareForecast(body, fixture, venue) {
    const value = body.querySelector('[data-match-forecast]');
    const state = matchCompareStatus(fixture, !!fixture.cupId);
    const kickoff = kickoffUTCMillis(fixture.kickoffDate, fixture.kickoffTime);
    if (!value || state !== 'upcoming' || !kickoff || kickoff <= Date.now() || !Number.isFinite(venue?.lat) || !Number.isFinite(venue?.lng)) return;
    fetchKickoffWeather(venue.lat, venue.lng, fixture.kickoffDate, fixture.kickoffTime).then(weather => {
      if (!value.isConnected || !Number.isFinite(weather?.temp)) return;
      const condition = weatherCodeInfo(weather.code);
      value.textContent = `${Math.round(weather.temp)}°C`;
      if (!Number.isFinite(weather.code)) return;
      const label = document.createElement('span');
      label.textContent = isKorean ? condition.ko : condition.en;
      value.append(' · ', label);
    });
  }

  function openMatchCompareModal(homeEn, homeKo, awayEn, awayKo, roundKey, played, { cupVenue, cupFixture } = {}) {
    if (cupFixture) {
      const cup = getDisplayCups().find(c=>c.id===cupFixture.cupId);
      const hits = (cup?.rounds || []).flatMap(round=>(round.matches || []).filter(m=>m && m.home===homeEn && m.away===awayEn && (cupFixture.id ? m.id===cupFixture.id : round.labelEn===cupFixture.roundLabelEn && m.date===cupFixture.date)).map(match=>({round,match})));
      if (hits.length !== 1) return;
      const {round,match} = hits[0];
      if (activeMatchPath !== cupMatchCenterPath(cup,round,match) || currentView !== 'match') openCupLinkedFixture(cup,round,match);
    } else {
      const fixture = matchCompareLeagueFixture(homeEn,awayEn,roundKey);
      if (!fixture) return;
      const path = leagueFixturePath(fixture.homeEn,fixture.awayEn,fixture.fixtureId);
      if (path !== activeMatchPath || currentView !== 'match') openLinkedFixture({...fixture,roundKey});
    }
    setMatchCenterTab('h2h',true);
  }

  function renderMatchCenterCompare(homeEn, homeKo, awayEn, awayKo, roundKey, played, { cupVenue, cupFixture } = {}) {
    const home = getTeamCompareSnapshot(homeEn, homeKo);
    const away = getTeamCompareSnapshot(awayEn, awayKo);
    if ((!home.team || !away.team) && !cupFixture) return;
    const bothKnown = !!(home.team && away.team);
    lastMatchCompareArgs = [homeEn, homeKo, awayEn, awayKo, roundKey, played, { cupVenue, cupFixture }];
    if (!mcRerendering) {
      trackEvent('compare_open', {
        match_status: played ? 'played' : 'upcoming',
        round_key: roundKey || '',
        home_team: homeEn,
        away_team: awayEn,
        from_view: currentView
      }, played ? 'compare_open_played' : 'compare_open_upcoming');
    }

    const homeLogo = cupLogoSrc(homeEn);
    const awayLogo = cupLogoSrc(awayEn);
    const homeName = isKorean ? homeKo : homeEn;
    const awayName = isKorean ? awayKo : awayEn;
    const rankTxt = (r) => r ? (isKorean ? `${r}위` : `#${r}`) : '-';
    const leagueReference = !!cupVenue;
    const showPrediction = !played && !leagueReference;
    const sixPointer = showPrediction ? sixPointerInfo(homeEn, awayEn) : null;

    // 이번 시즌 맞대결 전체(1·2차전, 예정 경기 포함). 이 경기는 "이 경기" 표시를 붙이고,
    // 다른 경기는 눌러서 해당 주차로 이동할 수 있습니다.
    const seasonMeetings = (typeof computeTeamSeasonMeetings === 'function')
      ? computeTeamSeasonMeetings(homeEn, homeKo, awayEn, awayKo)
      : [];
    const meetings = leagueReference ? seasonMeetings.filter(meeting => meeting.played) : seasonMeetings;
    const otherMeetings = meetings.filter(mt => mt.roundKey !== roundKey);
    let h2hHtml;
    if (otherMeetings.length) {
      h2hHtml = '<div class="mc-h2h-list">' + meetings.map(mt => {
        const isThis = !leagueReference && mt.roundKey === roundKey;
        const wkLbl = isKorean ? wkKo(mt.weekNum) : wkEn(mt.weekNum, 'Week', ' ');
        const mid = mt.played
          ? `${mt.homeScore} : ${mt.awayScore}`
          : (mt.postponed ? (isKorean ? '일정 미정' : 'TBC') : (isKorean ? '예정' : 'Upcoming'));
        const hereTag = isThis
          ? `<span class="mc-h2h-here lbl" data-en="This match" data-ko="이 경기">${isKorean ? '이 경기' : 'This match'}</span>`
          : '';
        const inner = `
          <span class="mc-h2h-week">${wkLbl}${hereTag}</span>
          <span class="mc-h2h-score mc-record-line">${mcBroadcastTeamHtml(isKorean ? mt.homeKo : mt.homeEn, mt.homeEn)} <strong class="mc-record-score">${mid}</strong> ${mcBroadcastTeamHtml(isKorean ? mt.awayKo : mt.awayEn, mt.awayEn)}</span>`;
        return isThis
          ? `<div class="mc-h2h-note mc-h2h-row is-current">${inner}</div>`
          : `<button type="button" class="mc-h2h-note mc-h2h-row" data-rel="week" data-week="${mt.weekNum}">${inner}</button>`;
      }).join('') + '</div>';
    } else {
      const koTxt = leagueReference ? '이번 시즌 리그 맞대결 기록이 없어요.' : played ? '이 경기가 이번 시즌 첫 맞대결이에요' : '이번 시즌 첫 맞대결';
      const enTxt = leagueReference ? 'No league meetings this season.' : played ? 'This was the first meeting this season' : 'First meeting this season';
      h2hHtml = `
        <div class="mc-h2h-note mc-h2h-empty lbl" data-en="${enTxt}" data-ko="${koTxt}">
          ${isKorean ? koTxt : enTxt}
        </div>`;
    }

    const compareNote = played
      ? (isKorean ? '현재 기준 · 순위 및 통계는 리그' : 'Current data · League standings and stats')
      : (isKorean ? '순위 및 통계는 리그 기준' : 'League standings and stats');
    const formLabel = ['최근 5경기 · 전체 공식 대회', 'Last 5 · All official competitions'];
    const meetingsLabel = leagueReference ? ['이번 시즌 리그 맞대결', 'League Head-to-Head This Season'] : ['이번 시즌 맞대결', 'Season Head-to-Head'];
    const bodyEl = document.getElementById('matchCompareBody');
    const clubColor = name => (typeof TEAM_COLORS !== 'undefined' && TEAM_COLORS[name]?.main) || 'var(--primary, #164f91)';
    const fixture = cupFixture || (!cupVenue && matchCompareLeagueFixture(homeEn, awayEn, roundKey));
    const venue = fixture ? matchCompareVenue(fixture, roundKey) : null;
    const side = fixture ? matchCompareVenueSide(fixture) : 'unknown';
    const teamVenueTag = isHome => `<span class="mc-info-side">${isHome ? (isKorean ? '홈' : 'HOME') : (isKorean ? '원정' : 'AWAY')}</span>`;
    const hasSides = side === 'home' || side === 'away';
    const headerStatus = document.querySelector('#matchCenterIdentity [data-match-status]')?.dataset.matchStatus;
    const showWeather = fixture && !played && !matchCompareWeatherHidden(headerStatus) &&
      !matchCompareWeatherHidden(matchCompareStatus(fixture, !!fixture.cupId));
    bodyEl.innerHTML = `
      ${showWeather ? matchCompareInfoHtml(fixture, roundKey, venue, side) : ''}
      ${sixPointer ? `<div class="mc-six-banner"><span class="six-tag">${isKorean ? '6점짜리 경기' : '6-pointer'}</span><span class="mc-six-text">${sixNoteText(sixPointer)}</span></div>` : ''}
      <div class="mc-vs${played ? ' mc-vs-score' : ''}">${played ? `${played.homeScore} : ${played.awayScore}` : 'VS'}</div>
      <div class="mc-broadcast-board">
        <div class="mc-team-col" style="--club-color:${clubColor(homeEn)}">
          ${hasSides ? teamVenueTag(side === 'home') : ''}
          ${homeLogo ? `<img class="team-logo mc-team-logo" src="${homeLogo}" alt="${homeEn}">` : ''}
          <span class="mc-team-name lbl" data-en="${homeEn}" data-ko="${homeKo}">${homeName}</span>
          <span class="mc-team-rank">${rankTxt(home.rank)}</span>
        </div>
        <div class="mc-broadcast-stats">
          ${compareNote ? `<div class="mc-played-note">${compareNote}</div>` : ''}
          ${bothKnown ? `<div class="mc-stats-block">
            ${mcStatRow('Points', '승점', home.team.pts, away.team.pts, true)}
            ${mcStatRow('Record (W-D-L)', '전적(승-무-패)', `${home.team.won}-${home.team.drawn}-${home.team.lost}`, `${away.team.won}-${away.team.drawn}-${away.team.lost}`, null)}
            ${mcStatRow('Goals For', '득점', home.team.goalsFor, away.team.goalsFor, true)}
            ${mcStatRow('Goals Against', '실점', home.team.goalsAgainst, away.team.goalsAgainst, false)}
            ${mcStatRow('Goal Difference', '득실차', home.team.gd, away.team.gd, true)}
            ${mcStatRow('Clean Sheets', '클린시트', home.team.cleanSheets, away.team.cleanSheets, true)}
            ${mcStatRow('Failed to Score', '무득점 경기', home.team.failedToScore, away.team.failedToScore, false)}
          </div>
          ` : `<div class="mc-played-note">${isKorean ? "비교 가능한 리그 통계 부족" : "Comparable league statistics unavailable"}</div>`}
          <div class="mc-form-block">
            <div class="mc-form-title">${formLabel[isKorean ? 0 : 1]}</div>
            <div class="mc-form-row">
              <div class="mc-form-side">${mcFormDotsHtml(home.form)}</div>
              <div class="mc-form-side">${mcFormDotsHtml(away.form)}</div>
            </div>
          </div>

        </div>
        <div class="mc-team-col" style="--club-color:${clubColor(awayEn)}">
          ${hasSides ? teamVenueTag(side === 'away') : ''}
          ${awayLogo ? `<img class="team-logo mc-team-logo" src="${awayLogo}" alt="${awayEn}">` : ''}
          <span class="mc-team-name lbl" data-en="${awayEn}" data-ko="${awayKo}">${awayName}</span>
          <span class="mc-team-rank">${rankTxt(away.rank)}</span>
        </div>
      </div>
      ${cupVenue && !played && fixture ? cupMatchPredictionHtml({...fixture,homeEn,homeKo,awayEn,awayKo},cupVenue,true) : ''}
      <div class="mc-broadcast-records">
        ${showPrediction ? `<div class="mc-col-ai">
          ${aiPredictionBlockHtml(homeEn, homeKo, awayEn, awayKo, home, away, true)}
          ${mcTitleImpactContainerHtml(homeEn, awayEn, played)}
        </div>` : ''}
        
        <div class="mc-compare-meet mc-col-meet">
          <div class="mc-h2h-block">
            <div class="mc-form-title">${meetingsLabel[isKorean ? 0 : 1]}</div>
            ${h2hHtml}
          </div>
          ${priorMeetingsSectionHtml(getPastSeasonMeetingsForMatch(homeEn, homeKo, awayEn, awayKo, roundKey, fixture?.kickoffDate), true)}

        </div>
      </div>
      ${bothKnown ? matchRelatedHtml(homeEn, homeKo, awayEn, awayKo, roundKey) : ""}
    `;

    const mcModalBox = document.querySelector('#matchCompareModal .match-compare-modal-content');
    if (mcModalBox) mcModalBox.classList.toggle('mc-modal-played', !showPrediction);
    if (showWeather) matchCompareForecast(bodyEl, fixture, venue);
    if (showPrediction) mcLoadTitleImpact(homeEn, awayEn);
  }

  // ===== 전적 비교: 경기 결과(승/무/패)별 치주물루 우승 확률 변화 =====
  // "아직 안 치른" 모든 경기에서, 그 경기 결과를 각각 고정하고
  // (만약에 시뮬레이터와 같은 overrides) 몬테카를로를 다시 돌려 우승 확률이 어떻게 달라지는지 보여줍니다.
  // - 치주물루 경기: 치주물루 승/무/패 기준으로 보여줍니다.
  // - 다른 팀끼리의 경기: 홈 승/무/원정 승 기준으로 보여주고, 치주물루에게 가장 유리한 결과를 한 줄로 알려줍니다.
  // 캐시에는 항상 저장값(H/D/A) 기준으로 담고, 화면에서 치주물루 경기만 승/무/패로 바꿔 보여줍니다.
  // - 계산은 같은 워커(requestPredictWorker)를 쓰고, 경기마다 한 번만 계산해서 캐시합니다
  //   (언어 전환으로 모달이 다시 그려져도 재계산하지 않습니다).
  // - 비교 기준(현재 확률)은 리그 예측표의 predictionCache가 있으면 그것을, 없으면 이 기능이 직접
  //   돌린 기준 시뮬레이션을 씁니다(mcGetOwnBaseline). 예측표 기준으로 계산한 경우 예측표가 새로
  //   계산되면 함께 다시 계산합니다.
  // - 시뮬레이션 오차 때문에 ±WHATIF_FLAT_PCT 안쪽 변화는 "≈"로 표시합니다(만약에 시뮬레이터와 동일).
  const MC_IMPACT_ITERATIONS = LEAGUE_SIMULATION_ITERATIONS;
  const matchTitleImpactCache = {}; // fixtureId -> { base, basedOnPC, data: { H, D, A }, running, failed }

  function mcTitleImpactApplicable(homeEn, awayEn, played) {
    if (played) return false;
    const id = whatIfFixtureId(homeEn, awayEn);
    return wiFixtures().some(fx => fx.id === id);
  }

  function mcTitleImpactContainerHtml(homeEn, awayEn, played) {
    return mcTitleImpactApplicable(homeEn, awayEn, played) ? '<div class="mc-title-impact" id="mcTitleImpact"></div>' : '';
  }

  function mcTitleImpactStillShown(homeEn, awayEn) {
    return !!(lastMatchCompareArgs && lastMatchCompareArgs[0] === homeEn && lastMatchCompareArgs[2] === awayEn);
  }

  function mcRenderTitleImpact(homeEn, awayEn) {
    const el = document.getElementById('mcTitleImpact');
    if (!el || !mcTitleImpactStillShown(homeEn, awayEn)) return;
    const id = whatIfFixtureId(homeEn, awayEn);
    const entry = matchTitleImpactCache[id];
    const titleKo = '경기 결과별 우승 확률', titleEn = 'Title Chance by Result';
    const head = `<div class="mc-form-title lbl" data-en="${titleEn}" data-ko="${titleKo}">${isKorean ? titleKo : titleEn}</div>`;
    const isMineMatch = homeEn === WHATIF_MY_TEAM_EN || awayEn === WHATIF_MY_TEAM_EN;
    const msg = (ko, en, spin) => `${head}<div class="mc-ti-msg">${spin ? '<span class="predict-spinner"></span>' : ''}<span>${isKorean ? ko : en}</span></div>`;

    const runBtn = (ko, en) => `<button type="button" class="wi-run mc-ti-run" id="mcTitleImpactRun">${isKorean ? ko : en}</button>`;
    // 아직 계산 전(모달을 열기만 한 상태): 시뮬레이션은 버튼을 눌렀을 때만 시작합니다.
    if (!entry) {
      el.innerHTML = `${head}<p class="mc-ti-idle">${isKorean ? (isMineMatch ? '승·무·패와 점수차(1골 차·2골 차 이상)별 치주물루 우승 확률 변화' : '승·무·패별 치주물루 우승 확률 변화') : (isMineMatch ? "See how the result and goal margin of this match change Chizumulu's title chance." : "See how each result of this match changes Chizumulu's title chance.")}</p>${runBtn('결과 예측하기', 'Predict outcomes')}`;
      return;
    }
    if (entry.failed) {
      el.innerHTML = `${head}<div class="mc-ti-msg"><span>${isKorean ? '계산에 실패했어요.' : 'Calculation failed.'}</span></div>${runBtn('다시 시도', 'Retry')}`;
      return;
    }
    if (!entry.data || !entry.base) {
      // 계산 중: 누른 버튼이 그 자리에서 비활성 + 회전 링으로 바뀝니다.
      el.innerHTML = `${head}<button type="button" class="wi-run mc-ti-run is-loading" disabled aria-busy="true"><span class="mc-ti-ring" aria-hidden="true"></span><span>${isKorean ? '시뮬레이션 계산 중...' : 'Simulating...'}</span></button><p class="mc-ti-idle">${isKorean ? (isMineMatch ? '점수차까지 계산하느라 10~20초쯤 걸려요. 창을 닫지 않고 기다려 주세요.' : '몇 초 걸려요. 창을 닫지 않고 기다려 주세요.') : (isMineMatch ? 'Margins take 10-20 seconds to simulate.' : 'This takes a few seconds.')}</p>`;
      return;
    }

    const baseBy = {};
    entry.base.results.forEach(r => { baseBy[r.nameEn] = r; });
    const MY = WHATIF_MY_TEAM_EN;
    const isMine = homeEn === MY || awayEn === MY;
    const shortName = (en) => wiTeamName(en).split(' ')[0];
    const pctOf = (pick, en) => { const r = entry.data[pick].results.find(x => x.nameEn === en); return r ? r.championPct : 0; };
    const baseOf = (en) => baseBy[en] ? baseBy[en].championPct : 0;

    // 열: 치주물루 경기는 치주물루 승/무/패, 그 외 경기는 홈 승/무/원정 승(저장값 H/D/A 그대로)
    const fxLite = { homeEn };
    // 치주물루 경기는 점수차까지 5칸(2골 차 이상 승 / 1골 차 승 / 무 / 1골 차 패 / 2골 차 이상 패),
    // 그 외 경기는 홈 승/무/원정 승(저장값 H/D/A 그대로)
    const myCode = (view, margin) => {
      const base = wiPickFromView(fxLite, MY, view);
      return base === 'D' ? 'D' : base + margin;
    };
    const cols = isMine
      ? [
          { pick: myCode('W', 2), label: isKorean ? '2골 차+ 승' : 'WIN by 2+' },
          { pick: myCode('W', 1), label: isKorean ? '1골 차 승' : 'WIN by 1' },
          { pick: 'D', label: isKorean ? '무' : 'DRAW' },
          { pick: myCode('L', 1), label: isKorean ? '1골 차 패' : 'LOSS by 1' },
          { pick: myCode('L', 2), label: isKorean ? '2골 차+ 패' : 'LOSS by 2+' }
        ]
      : [
          { pick: 'H', label: isKorean ? `${shortName(homeEn)} 승` : `${shortName(homeEn)} WIN` },
          { pick: 'D', label: isKorean ? '무' : 'DRAW' },
          { pick: 'A', label: isKorean ? `${shortName(awayEn)} 승` : `${shortName(awayEn)} WIN` }
        ];

    // 치주물루 행에서 가장 유리한 결과 칸을 강조합니다(변화가 오차 범위 안이면 강조하지 않음).
    const myVals = cols.map(c => pctOf(c.pick, MY));
    const swing = Math.max(...myVals) - Math.min(...myVals);
    const bestIdx = swing < WHATIF_FLAT_PCT ? -1 : myVals.indexOf(Math.max(...myVals));

    const teamRowHtml = (en) => {
      const b = baseOf(en);
      const us = en === MY;
      const cells = cols.map((c, i) => {
        const val = pctOf(c.pick, en);
        const best = us && i === bestIdx ? ' class="mc-ti-best"' : '';
        return `<td${best}><span class="wi-val">${leagueProbabilityText(val, isKorean)}</span>${wiDeltaChip(val - b, false, false)}</td>`;
      }).join('');
      return `<tr class="${us ? 'my-team' : ''}"><td class="mc-ti-team">${shortName(en)}</td><td><span class="wi-val">${leagueProbabilityText(b, isKorean)}</span></td>${cells}</tr>`;
    };

    // 경기에 나오는 다른 팀(들)도 우승 가능성이 1% 이상 있을 때만 함께 보여줍니다.
    const others = [homeEn, awayEn].filter(en => en !== MY).filter(en =>
      Math.max(baseOf(en), ...cols.map(c => pctOf(c.pick, en))) >= 1);

    let headline;
    if (swing < WHATIF_FLAT_PCT) {
      headline = isKorean ? '이 경기 결과는 치주물루 우승 확률에 거의 영향이 없어요' : "This result barely moves Chizumulu's title chance";
    } else if (isMine) {
      headline = isKorean
        ? `이 경기 결과에 따라 치주물루 우승 확률이 최대 <strong>${swing.toFixed(1)}%p</strong> 달라져요`
        : `The result swings Chizumulu's title chance by up to <strong>${swing.toFixed(1)}%p</strong>`;
    } else {
      const best = cols[bestIdx];
      const gain = myVals[bestIdx] - baseOf(MY);
      const gainTxt = (gain >= 0 ? '+' : '−') + Math.abs(gain).toFixed(1) + '%p';
      const who = best.pick === 'H' ? shortName(homeEn) : (best.pick === 'A' ? shortName(awayEn) : null);
      headline = isKorean
        ? (who
            ? `치주물루에게 가장 유리한 결과: <strong>${who} 승</strong> (현재 대비 <strong>${gainTxt}</strong>, 최대 ${swing.toFixed(1)}%p 차이)`
            : `치주물루에게 가장 유리한 결과: <strong>무승부</strong> (현재 대비 <strong>${gainTxt}</strong>, 최대 ${swing.toFixed(1)}%p 차이)`)
        : (who
            ? `A <strong>${who}</strong> win is best for Chizumulu (<strong>${gainTxt}</strong> vs. now; up to ${swing.toFixed(1)}%p apart)`
            : `A <strong>draw</strong> is best for Chizumulu (<strong>${gainTxt}</strong> vs. now; up to ${swing.toFixed(1)}%p apart)`);
    }

    // 점수차(득실차) 효과 한 줄 요약 — 치주물루 경기에서만. 득실차는 승점이 같을 때만 순위를 가르므로 대개 작습니다.
    let marginNote = '';
    if (isMine) {
      const v = (view, m) => pctOf(myCode(view, m), MY);
      const dWin = v('W', 2) - v('W', 1);   // 이길 때: 2골 차 이상 vs 1골 차
      const dLoss = v('L', 1) - v('L', 2);  // 질 때: 1골 차 vs 2골 차 이상(덜 지는 쪽이 얼마나 나은지)
      const sg = (x) => (x >= 0 ? '+' : '−') + Math.abs(x).toFixed(1) + '%p';
      if (Math.abs(dWin) < WHATIF_FLAT_PCT && Math.abs(dLoss) < WHATIF_FLAT_PCT) {
        marginNote = isKorean
          ? '점수차를 따져도 우승 확률 차이는 오차 범위 안이에요. 득실차는 승점이 같을 때만 순위를 가르기 때문이에요.'
          : 'Goal margin barely matters here: it only breaks ties on equal points, and the gap is within simulation noise.';
      } else {
        marginNote = isKorean
          ? `점수차 효과: 이기면 2골 차 이상일 때 1골 차보다 <strong>${sg(dWin)}</strong>, 지더라도 1골 차로 지면 2골 차 이상보다 <strong>${sg(dLoss)}</strong>`
          : `Margin effect: winning by 2+ vs. by 1 is <strong>${sg(dWin)}</strong>; losing by 1 vs. by 2+ is <strong>${sg(dLoss)}</strong>`;
      }
    }
    const itersShown = MC_IMPACT_ITERATIONS;

    el.innerHTML = `
      ${head}
      <p class="mc-ti-headline">${headline}</p>
      ${marginNote ? `<p class="mc-ti-margin">${marginNote}</p>` : ''}
      <div class="table-wrap">
        <table class="stats-table mc-ti-table">
          <thead><tr>
            <th>${isKorean ? '팀' : 'TEAM'}</th>
            <th>${isKorean ? '현재' : 'NOW'}</th>
            ${cols.map(c => `<th>${c.label}</th>`).join('')}
          </tr></thead>
          <tbody>${teamRowHtml(MY)}${others.map(teamRowHtml).join('')}</tbody>
        </table>
      </div>
      <p class="mc-ti-foot">${isKorean
        ? `이 경기 결과만 고정하고 ${itersShown.toLocaleString()}회씩 시뮬레이션했어요. 작은 숫자는 현재 대비 변화이고, ±${WHATIF_FLAT_PCT.toFixed(0)}%p 안쪽(≈)은 오차 범위예요.`
        : `Only this result is fixed; ${itersShown.toLocaleString()} simulations each. Small figures show the change vs. now; within ±${WHATIF_FLAT_PCT.toFixed(0)}%p (≈) is simulation noise.`}</p>`;
  }

  // 리그 예측표(predictionCache)는 예측 화면을 열어야 계산되므로, 전적 비교 창만 연 경우에는
  // 비어 있을 수 있습니다. 그때는 여기서 직접 "현재" 기준 시뮬레이션을 한 번 돌려 두고
  // 모든 경기가 공유합니다(예측표가 있으면 그 값을 그대로 써서 예측표 숫자와 일치시킵니다).
  let mcOwnBaselinePromise = null;
  function mcGetOwnBaseline() {
    if (!mcOwnBaselinePromise) {
      mcOwnBaselinePromise = requestPredictWorker({ iterations: MC_IMPACT_ITERATIONS }, () => runMonteCarloSimulation(MC_IMPACT_ITERATIONS))
        .catch(err => { mcOwnBaselinePromise = null; throw err; });
    }
    return mcOwnBaselinePromise;
  }

  // 창을 열 때는 계산하지 않고 안내 + '결과 예측하기' 버튼만 보여줍니다(캐시된 결과가 있으면 바로 표시).
  function mcLoadTitleImpact(homeEn, awayEn) {
    if (!document.getElementById('mcTitleImpact')) return;
    const id = whatIfFixtureId(homeEn, awayEn);
    const entry = matchTitleImpactCache[id];
    // 예측표 값을 기준으로 계산했는데 예측표가 새로 계산돼 기준이 바뀌었다면, 낡은 결과는 버리고 버튼 상태로 돌아갑니다.
    if (entry && !entry.running && entry.data && entry.basedOnPC && entry.base !== predictionCache) {
      delete matchTitleImpactCache[id];
    }
    mcRenderTitleImpact(homeEn, awayEn);
  }

  function mcStartTitleImpact(homeEn, awayEn) {
    if (!document.getElementById('mcTitleImpact')) return;
    const id = whatIfFixtureId(homeEn, awayEn);
    let entry = matchTitleImpactCache[id];
    if (entry && entry.running) return;
    if (entry && entry.data && !entry.failed) { mcRenderTitleImpact(homeEn, awayEn); return; }

    const usingPC = !!predictionCache;
    entry = matchTitleImpactCache[id] = { base: null, basedOnPC: usingPC, data: null, running: true, failed: false };
    mcRenderTitleImpact(homeEn, awayEn);

    const mineMatch = homeEn === WHATIF_MY_TEAM_EN || awayEn === WHATIF_MY_TEAM_EN;
    const iters = MC_IMPACT_ITERATIONS;
    const run = (pick) => {
      const picks = {}; picks[id] = pick;
      return requestPredictWorker({ iterations: iters, overrides: picks }, () => runMonteCarloSimulation(iters, picks));
    };
    // 치주물루 경기: 점수차까지 5가지, 그 외: 승/무/패 3가지
    const scenarioPicks = mineMatch
      ? (homeEn === WHATIF_MY_TEAM_EN ? ['H2', 'H1', 'D', 'A1', 'A2'] : ['A2', 'A1', 'D', 'H1', 'H2'])
      : ['H', 'D', 'A'];
    // 스피너가 화면에 먼저 그려진 뒤에 계산을 시작합니다. 워커를 못 쓰는 환경에서는 계산이
    // 메인 스레드를 막기 때문에, 바로 시작하면 스피너가 한 번도 그려지지 않고 화면이 멈춰 버립니다.
    const afterPaint = new Promise(resolve => requestAnimationFrame(() => setTimeout(resolve, 30)));
    afterPaint.then(() => {
      const basePromise = usingPC ? Promise.resolve(predictionCache) : mcGetOwnBaseline();
      return Promise.all([basePromise, ...scenarioPicks.map(run)]);
    }).then(([base, ...results]) => {
      entry.base = base;
      entry.data = {};
      scenarioPicks.forEach((p, i) => { entry.data[p] = results[i]; });
      entry.running = false;
      mcRenderTitleImpact(homeEn, awayEn);
    }).catch(err => {
      console.error('경기 결과별 우승 확률 계산 중 오류:', err);
      entry.running = false;
      entry.failed = true;
      mcRenderTitleImpact(homeEn, awayEn);
    });
  }

  document.addEventListener('click', function(event) {
    const btn = event.target.closest('#mcTitleImpactRun');
    if (!btn || !lastMatchCompareArgs) return;
    trackEvent('title_impact_run', { home_team: lastMatchCompareArgs[0], away_team: lastMatchCompareArgs[2], round_key: lastMatchCompareArgs[4] || '' }, 'title_impact_run');
    mcStartTitleImpact(lastMatchCompareArgs[0], lastMatchCompareArgs[2]);
  });

  // ===================================================================
  // ===== 리그 일정 > "치주물루에 유리한 예측 보기" (주차별 보기 전용) =====
  // 버튼을 누르면 일정 아래에, 그 주차의 아직 안 치른 경기마다 "어느 팀이 이기고/비기면"
  // 치주물루 우승 확률이 현재보다 몇 %p 달라지는지 보여주고, 다시 누르면 접습니다.
  // - 경기 결과 하나만 고정(만약에 시뮬레이터와 같은 overrides)하고 몬테카를로를 다시 돌리는
  //   전적 비교 창의 '이 경기 결과별 우승 확률'과 같은 방식이며, 같은 워커(requestPredictWorker)를 씁니다.
  // - 경기마다 5가지(2골 차+ 승 / 1골 차 승 / 무 / 1골 차 패 / 2골 차+ 패) 계산해서 fixtureId로 캐시합니다(주차를 오가거나 껐다 켜도 재계산 없음).
  // - 계산은 버튼을 눌렀을 때만 시작하고, 한 경기씩 끝날 때마다 화면을 갱신합니다.
  // - 우승 경쟁과 무관한 경기(두 팀 모두 현재 우승 확률 0.5% 미만, 치주물루 경기 아님)는
  //   결과가 치주물루에 줄 영향이 오차보다 작아서 계산을 건너뛰고 '영향 거의 없음'으로 표시합니다.
  // ===================================================================
  const RFV_ITERATIONS = LEAGUE_SIMULATION_ITERATIONS;
  const RFV_SKIP_PCT = 0.5;
  const RFV_PICKS = ['H2', 'H1', 'D', 'A1', 'A2'];
  let roundFavorOpen = false;
  let roundFavorToken = 0;                 // 주차를 바꾸거나 껐을 때 진행 중이던 계산 루프를 끊기 위한 표식
  const roundFavorCache = {};              // fixtureId -> { H, D, A } (치주물루 우승 %)
  const roundFavorSkipped = {};            // fixtureId -> true (계산 생략된 경기)
  const roundFavorState = { running: false, failed: false, runningKey: null, done: 0, total: 0 };
  let roundFavorOwnBase = null;            // 예측표가 없을 때 직접 돌린 기준 시뮬레이션 결과

  function rfvBase() { return predictionCache || roundFavorOwnBase; }

  function rfvSyncButton() {
    const btn = document.getElementById('roundFavorBtn');
    if (!btn) return;
    const ko = '치주물루에 유리한 예측 보기', en = 'Results that help Chizumulu';
    btn.innerHTML = `<span class="lbl" data-en="${en}" data-ko="${ko}">${isKorean ? ko : en}</span>`;
    btn.classList.toggle('active', roundFavorOpen);
    btn.setAttribute('aria-pressed', String(roundFavorOpen));
    btn.setAttribute('aria-expanded', String(roundFavorOpen));
  }

  function rfvSetVisible(on) {
    const btn = document.getElementById('roundFavorBtn');
    if (btn) btn.style.display = on ? '' : 'none';
    const panel = document.getElementById('roundFavorPanel');
    if (panel && !on) panel.style.display = 'none';
  }

  function rfvPanelEl() {
    let panel = document.getElementById('roundFavorPanel');
    if (!panel) {
      panel = document.createElement('section');
      panel.id = 'roundFavorPanel';
      panel.className = 'rfv-panel';
      panel.setAttribute('aria-live', 'polite');
      const list = document.getElementById('roundMatchList');
      list.parentNode.insertBefore(panel, list.nextSibling);
    }
    return panel;
  }

  function toggleRoundFavor() {
    roundFavorOpen = !roundFavorOpen;
    if (!roundFavorOpen) { roundFavorToken++; roundFavorState.running = false; }   // 접으면 진행 중이던 계산도 멈춥니다(끝난 경기 결과는 캐시에 남음)
    rfvSyncButton();
    if (roundFavorOpen) {
      trackEvent('round_favor_open', { round_key: currentRoundKey || '' }, 'round_favor_open');
    }
    rfvRender();
    if (roundFavorOpen) rfvStart();
    if (roundFavorOpen) {
      const panel = document.getElementById('roundFavorPanel');
      if (panel) panel.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }

  // 이 주차에서 아직 안 치른, 시뮬레이션에 들어 있는 경기들
  function rfvMatches() {
    return buildRoundMatches(currentRoundKey)
      .filter(m => !m.isBye && m.isScheduled && !m.movedToWeek && mcTitleImpactApplicable(m.homeEn, m.awayEn, false));
  }

  function rfvEntry(m) {
    const id = whatIfFixtureId(m.homeEn, m.awayEn);
    const mine = m.homeEn === WHATIF_MY_TEAM_EN || m.awayEn === WHATIF_MY_TEAM_EN;
    return { id, mine, data: roundFavorCache[id] || null, skipped: !!roundFavorSkipped[id] };
  }

  function rfvPct(results, en) {
    const r = results && results.find(x => x.nameEn === en);
    return r ? r.championPct : 0;
  }

  // 한 경기의 H/D/A 결과를 치주물루 기준으로 정리
  function rfvAnalyze(m, entry) {
    const MY = WHATIF_MY_TEAM_EN;
    const base = rfvBase();
    if (!base || !entry.data) return null;
    const basePct = rfvPct(base.results, MY);
    const shortName = (en) => wiTeamName(en).split(' ')[0];
    // 점수차까지: H2/H1 = 홈팀 2골 차 이상/1골 차 승, A1/A2 = 원정팀 1골 차/2골 차 이상 승 (시뮬레이션 overrides 값 그대로)
    const opts = RFV_PICKS.map(pick => {
      const pct = entry.data[pick];
      const isHome = pick[0] === 'H';
      const margin = pick === 'D' ? 0 : Number(pick[1]);
      let label;
      if (pick === 'D') {
        label = isKorean ? '무승부' : 'Draw';
      } else if (entry.mine) {
        const myWin = isHome === (m.homeEn === MY);
        label = isKorean
          ? (myWin ? (margin === 2 ? '2골 차+ 승' : '1골 차 승') : (margin === 2 ? '2골 차+ 패' : '1골 차 패'))
          : (myWin ? (margin === 2 ? 'Win by 2+' : 'Win by 1') : (margin === 2 ? 'Loss by 2+' : 'Loss by 1'));
      } else {
        const who = shortName(isHome ? m.homeEn : m.awayEn);
        label = isKorean ? `${who} ${margin === 2 ? '2골+' : '1골'} 승` : `${who} win by ${margin === 2 ? '2+' : '1'}`;
      }
      return { pick, label, pct, delta: pct - basePct };
    });
    // 내 경기는 '대승 → 대패' 순서로 보여줍니다(원정이면 좌우를 뒤집음).
    if (entry.mine && m.awayEn === MY) opts.reverse();
    const vals = opts.map(o => o.pct);
    const swing = Math.max(...vals) - Math.min(...vals);
    // 가장 좋은 결과도 현재 대비 오차 범위(±1%p) 안이면 '유리한 결과'로 강조하지 않습니다(다섯 갈래 중 우연히 높게 나온 값 방지).
    const maxIdx = vals.indexOf(Math.max(...vals));
    const bestIdx = (swing < WHATIF_FLAT_PCT || opts[maxIdx].delta < WHATIF_FLAT_PCT) ? -1 : maxIdx;
    return { opts, swing, bestIdx, basePct };
  }

  function rfvRowHtml(m, entry, an) {
    const homeLogo = getTeamLogo(m.homeEn), awayLogo = getTeamLogo(m.awayEn);
    const hName = wiTeamName(m.homeEn), aName = wiTeamName(m.awayEn);
    const when = wiDateText(m);
    const head = `
      <div class="rfv-match">
        ${homeLogo ? `<img class="rfv-logo" src="${homeLogo}" alt="">` : ''}
        <span class="rfv-team">${hName}</span>
        <span class="rfv-vs">vs</span>
        <span class="rfv-team">${aName}</span>
        ${awayLogo ? `<img class="rfv-logo" src="${awayLogo}" alt="">` : ''}
        ${entry.mine ? `<span class="rfv-tag">${isKorean ? '내 경기' : 'Our match'}</span>` : ''}
        ${when ? `<span class="rfv-when">${when}</span>` : ''}
      </div>`;
    let body;
    if (entry.skipped) {
      body = `<div class="rfv-note">${isKorean ? '우승 경쟁과 거리가 먼 경기라 결과가 치주물루 우승 확률에 거의 영향을 주지 않아요' : 'Far from the title race, so the result barely affects Chizumulu'}</div>`;
    } else if (!an) {
      const waiting = roundFavorState.failed
        ? (isKorean ? '계산에 실패했어요' : 'Calculation failed')
        : (isKorean ? '계산 대기 중…' : 'Waiting to calculate…');
      body = `<div class="rfv-note">${roundFavorState.running && !roundFavorState.failed ? '<span class="predict-spinner"></span>' : ''}<span>${waiting}</span></div>`;
    } else {
      body = `<div class="rfv-opts">${an.opts.map((o, i) => `
        <div class="rfv-opt${i === an.bestIdx ? ' is-best' : ''}">
          <span class="rfv-opt-label">${o.label}</span>
          <span class="rfv-opt-pct">${leagueProbabilityText(o.pct, isKorean)}</span>
          ${wiDeltaChip(o.delta, false, false)}
        </div>`).join('')}</div>`;
    }
    return `<div class="rfv-item${an && an.bestIdx >= 0 ? '' : ' is-flat'}">${head}${body}</div>`;
  }

  function rfvRender() {
    const panel = rfvPanelEl();
    if (!roundFavorOpen || roundViewMode !== 'week') { panel.style.display = 'none'; return; }
    panel.style.display = '';

    const wk = roundKeyPos(currentRoundKey);
    const titleKo = `${wkKo(wk)}, 치주물루에 유리한 결과`;
    const titleEn = `${wkEn(wk, 'Week', ' ')}: results that help Chizumulu`;
    const title = `<h3 class="rfv-title lbl" data-en="${titleEn}" data-ko="${titleKo}">${isKorean ? titleKo : titleEn}</h3>`;
    const matches = rfvMatches();

    if (!matches.length) {
      panel.innerHTML = `${title}<div class="rfv-empty">${isKorean ? '이 주차에는 남은 경기가 없어요. 이미 모두 끝났거나, 우승 확률 계산에 들어가는 예정 경기가 없는 주차예요.' : 'No upcoming matches left in this week.'}</div>`;
      return;
    }

    const rows = matches.map(m => {
      const entry = rfvEntry(m);
      return { m, entry, an: rfvAnalyze(m, entry) };
    });
    const allDone = rows.every(r => r.entry.skipped || r.an);

    // 모두 끝나면 영향이 큰 경기부터 정렬, 계산 중에는 일정 순서 그대로(자리가 계속 바뀌지 않게)
    const ordered = allDone
      ? rows.slice().sort((a, b) => (b.an ? b.an.swing : -1) - (a.an ? a.an.swing : -1))
      : rows;

    let summary = '';
    const base = rfvBase();
    const basePct = base ? rfvPct(base.results, WHATIF_MY_TEAM_EN) : null;
    if (roundFavorState.running && roundFavorState.runningKey === currentRoundKey) {
      summary = `<div class="rfv-progress"><span class="predict-spinner"></span><span>${isKorean
        ? `시뮬레이션 계산 중… (${roundFavorState.done}/${roundFavorState.total}경기) — 경기당 몇 초씩 걸려요`
        : `Simulating… (${roundFavorState.done}/${roundFavorState.total} matches)`}</span></div>`;
    } else if (allDone) {
      const top = rows.filter(r => r.an && r.an.bestIdx >= 0).sort((a, b) => b.an.swing - a.an.swing)[0];
      if (!top) {
        summary = `<p class="rfv-headline">${isKorean ? '이 주차 결과는 치주물루 우승 확률에 거의 영향이 없어요.' : "This week's results barely move Chizumulu's title chance."}</p>`;
      } else {
        const best = top.an.opts[top.an.bestIdx];
        const gain = best.delta;
        const gainTxt = (gain >= 0 ? '+' : '−') + Math.abs(gain).toFixed(1) + '%p';
        const nm = `${wiTeamName(top.m.homeEn).split(' ')[0]} vs ${wiTeamName(top.m.awayEn).split(' ')[0]}`;
        summary = `<p class="rfv-headline">${isKorean
          ? `가장 영향이 큰 경기는 <strong>${nm}</strong> — <strong>${best.label}</strong>이면 치주물루 우승 확률 <strong>${gainTxt}</strong> (결과에 따라 최대 ${top.an.swing.toFixed(1)}%p 차이)`
          : `Biggest swing: <strong>${nm}</strong>, where <strong>${best.label}</strong> gives <strong>${gainTxt}</strong> (up to ${top.an.swing.toFixed(1)}%p apart)`}</p>`;
      }
    }
    const basis = basePct == null ? '' : `<span class="rfv-base">${isKorean ? `현재 우승 확률 <b>${leagueProbabilityText(basePct, isKorean)}</b>` : `Title chance now <b>${leagueProbabilityText(basePct, isKorean)}</b>`}</span>`;

    panel.innerHTML = `
      <div class="rfv-head">${title}${basis}</div>
      ${summary}
      <div class="rfv-list">${ordered.map(r => rfvRowHtml(r.m, r.entry, r.an)).join('')}</div>
      <p class="rfv-foot">${isKorean
        ? `각 경기 결과(승·무·패와 1골 차/2골 차 이상)만 고정하고 ${RFV_ITERATIONS.toLocaleString()}회씩 시뮬레이션했어요. 점수차는 승점이 같을 때 득실차로만 순위를 가르기 때문에 대개 영향이 작아요. 큰 글씨는 그 결과일 때 치주물루 우승 확률, 작은 숫자는 현재 대비 변화이고, ±${WHATIF_FLAT_PCT.toFixed(0)}%p 안쪽(≈)은 오차 범위예요. 초록 테두리가 치주물루에 가장 유리한 결과예요.`
        : `Each result (win/draw/loss, by 1 or 2+ goals) is fixed alone and simulated ${RFV_ITERATIONS.toLocaleString()} times. Big figure = Chizumulu title chance in that case; small = change vs. now; within ±${WHATIF_FLAT_PCT.toFixed(0)}%p (≈) is noise. The green outline marks the best result for Chizumulu.`}</p>
      ${roundFavorState.failed ? `<button type="button" class="wi-run rfv-retry" onclick="rfvStart(true)">${isKorean ? '다시 시도' : 'Retry'}</button>` : ''}`;
  }

  function rfvStart(force) {
    if (!roundFavorOpen || roundViewMode !== 'week') return;
    const key = currentRoundKey;
    if (roundFavorState.running && roundFavorState.runningKey === key && !force) return;
    const myToken = ++roundFavorToken;
    const matches = rfvMatches();
    const todo = matches.filter(m => !roundFavorCache[whatIfFixtureId(m.homeEn, m.awayEn)] && !roundFavorSkipped[whatIfFixtureId(m.homeEn, m.awayEn)]);
    roundFavorState.failed = false;
    if (!todo.length && rfvBase()) { roundFavorState.running = false; rfvRender(); return; }

    roundFavorState.running = true;
    roundFavorState.runningKey = key;
    roundFavorState.done = matches.length - todo.length;
    roundFavorState.total = matches.length;
    rfvRender();

    const stale = () => myToken !== roundFavorToken;
    const afterPaint = new Promise(resolve => requestAnimationFrame(() => setTimeout(resolve, 30)));
    const basePromise = afterPaint.then(() => predictionCache
      ? predictionCache
      : (roundFavorOwnBase ? roundFavorOwnBase : mcGetOwnBaseline().then(r => (roundFavorOwnBase = r))));

    basePromise.then(async (base) => {
      const MY = WHATIF_MY_TEAM_EN;
      for (const m of todo) {
        if (stale()) return;
        const id = whatIfFixtureId(m.homeEn, m.awayEn);
        const mine = m.homeEn === MY || m.awayEn === MY;
        const contender = rfvPct(base.results, m.homeEn) >= RFV_SKIP_PCT || rfvPct(base.results, m.awayEn) >= RFV_SKIP_PCT;
        if (!mine && !contender) {
          roundFavorSkipped[id] = true;
        } else {
          const runOne = (pick) => {
            const picks = {}; picks[id] = pick;
            return requestPredictWorker({ iterations: RFV_ITERATIONS, overrides: picks }, () => runMonteCarloSimulation(RFV_ITERATIONS, picks))
              .then(res => rfvPct(res.results, MY));
          };
          const vals = await Promise.all(RFV_PICKS.map(runOne));
          const rec = {}; RFV_PICKS.forEach((k, i) => { rec[k] = vals[i]; });
          roundFavorCache[id] = rec;
        }
        if (stale()) return;
        roundFavorState.done++;
        rfvRender();
      }
      if (stale()) return;
      roundFavorState.running = false;
      rfvRender();
    }).catch(err => {
      console.error('치주물루에 유리한 예측 계산 중 오류:', err);
      if (stale()) return;
      roundFavorState.running = false;
      roundFavorState.failed = true;
      rfvRender();
    });
  }

  // 주차를 바꾸거나 언어를 바꿔 일정이 다시 그려질 때: 패널을 갱신하고, 아직 계산 안 된 경기가 있으면 이어서 계산합니다.
  function rfvOnScheduleRender() {
    rfvRender();
    if (roundFavorOpen && roundViewMode === 'week') rfvStart();
  }

  function closeMatchCompareModal(returnToFixture = true) {
    lastMatchCompareArgs = null;
    const body = document.getElementById('matchCompareBody');
    body.replaceChildren();
    delete body.dataset.matchCompareLoad;
    document.getElementById('matchCompareModal').style.display = 'none';
    if (returnToFixture && currentView === 'match') setMatchCenterTab('details',true);
  }

  // ===================================================================
  // ===== 팀 비교 화면 (Team Compare View) =====
  // 사이드바의 "팀 비교" 탭. 리그의 아무 두 팀(A/B)을 골라 시즌 득실, 홈/원정 성적,
  // 최근 폼, 상대전적을 나란히 비교합니다. 새로 입력할 데이터는 없고
  // getRankedTeams / computeHomeAwaySplit / computeFormGuide / computeTeamSeasonH2H /
  // computeH2HHistory(모두 기존 함수)에서 자동으로 계산됩니다.
  // 경기 전 "전적 비교" 모달(openMatchCompareModal)과 같은 mc-* 스타일/행 헬퍼
  // (mcStatRow, mcFormDotsHtml, priorMeetingsSectionHtml)를 그대로 재사용합니다.
  // ===================================================================
  let teamCompareA = null;        // 팀 A nameEn
  let teamCompareB = null;        // 팀 B nameEn
  let teamCompareFixture = null;  // 두 팀의 예정된 맞대결(AI 예측 모달 열기용)

  function tcDefaultTeams() {
    const ranked = getRankedTeams('all');
    const mine = ranked.find(t => isMyTeamName(t.nameEn, t.nameKo));
    const a = mine ? mine.nameEn : (ranked[0] ? ranked[0].nameEn : null);
    let b = null;
    try {
      const nm = (mine && typeof computeNextMatchPreview === 'function')
        ? computeNextMatchPreview(mine.nameEn, mine.nameKo) : null;
      if (nm && !nm.isBye && ranked.some(t => t.nameEn === nm.oppEn)) b = nm.oppEn;
    } catch (e) { /* 다음 상대를 못 찾으면 아래 기본값 사용 */ }
    if (!b) {
      const other = ranked.find(t => t.nameEn !== a);
      b = other ? other.nameEn : null;
    }
    return [a, b];
  }

  // 같은 팀을 양쪽에 고르면 반대편 팀과 자리를 바꿔줍니다(항상 서로 다른 두 팀 유지).
  function onTeamCompareSelect(side, value) {
    if (side === 'A') {
      if (value === teamCompareB) teamCompareB = teamCompareA;
      teamCompareA = value;
    } else {
      if (value === teamCompareA) teamCompareA = teamCompareB;
      teamCompareB = value;
    }
    renderTeamCompareView();
  }

  function swapTeamCompare() {
    const tmp = teamCompareA;
    teamCompareA = teamCompareB;
    teamCompareB = tmp;
    renderTeamCompareView();
  }

  function openTeamCompareFixture() {
    const f = teamCompareFixture;
    if (!f) return;
    openMatchCompareModal(f.homeEn, f.homeKo, f.awayEn, f.awayKo, f.roundKey);
  }

  // Official display only: keep the league-only forecasts and standings untouched.
  function tcAllCompetitionForm(nameEn, nameKo, rows) {
    const sequence = rows.flatMap(m => {
      const home = m.homeEn === nameEn || (nameKo && m.homeKo === nameKo);
      const away = m.awayEn === nameEn || (nameKo && m.awayKo === nameKo);
      if (home === away) return [];
      const myGoals = home ? m.homeScore : m.awayScore;
      const oppGoals = home ? m.awayScore : m.homeScore;
      const penalties = /^\d+\s*:\s*\d+$/.test(m.pso || '') ? m.pso.split(':').map(Number) : [0, 0];
      const margin = myGoals - oppGoals || (m.competition !== 'league' ? (home ? 1 : -1) * (penalties[0] - penalties[1]) : 0);
      return [{ ...m, myGoals, oppGoals, result: margin > 0 ? 'W' : margin < 0 ? 'L' : 'D' }];
    });
    let best = 0, wins = 0, unbeaten = 0;
    for (const m of sequence) {
      wins = m.result === 'W' ? wins + 1 : 0;
      unbeaten = m.result !== 'L' ? unbeaten + 1 : 0;
      best = Math.max(best, wins);
    }
    return { sequence, recentForm: sequence.slice(-5), longestWinStreak: { count: best },
      currentWinStreak: wins, currentUnbeatenStreak: unbeaten };
  }

  function tcSnapshot(ranked, nameEn, formRows) {
    const idx = ranked.findIndex(t => t.nameEn === nameEn);
    const team = ranked[idx];
    return {
      team,
      rank: idx + 1,
      form: tcAllCompetitionForm(team.nameEn, team.nameKo, formRows),
      split: computeHomeAwaySplit(team.nameEn, team.nameKo)
    };
  }

  function tcShortName(t) {
    return (isKorean ? t.nameKo : t.nameEn).split(' ')[0];
  }

  function tcSigned(n) {
    return n > 0 ? `+${n}` : String(n);
  }

  function tcFormStats(form) {
    const seq = form ? form.recentForm : [];
    let pts = 0, gf = 0, ga = 0;
    seq.forEach(m => {
      pts += m.result === 'W' ? 3 : (m.result === 'D' ? 1 : 0);
      gf += m.myGoals;
      ga += m.oppGoals;
    });
    return { n: seq.length, pts, gd: gf - ga };
  }

  // 지금 이어지고 있는 연승 / 무패 / 연패 행진을 한 줄로 표시합니다(2경기 이상일 때만).
  function tcStreakHtml(form) {
    if (!form) return '<div class="tc-streak"></div>';
    const seq = form.sequence || [];
    let lossRun = 0;
    for (let i = seq.length - 1; i >= 0 && seq[i].result === 'L'; i--) lossRun++;
    let cls = '', txt = '';
    if (form.currentWinStreak >= 2) {
      cls = 'tc-streak-win';
      txt = isKorean ? `${form.currentWinStreak}연승 중` : `${form.currentWinStreak}-game win streak`;
    } else if (form.currentUnbeatenStreak >= 2) {
      cls = 'tc-streak-win';
      txt = isKorean ? `${form.currentUnbeatenStreak}경기 무패 중` : `Unbeaten in ${form.currentUnbeatenStreak}`;
    } else if (lossRun >= 2) {
      cls = 'tc-streak-loss';
      txt = isKorean ? `${lossRun}연패 중` : `${lossRun}-game losing run`;
    }
    return `<div class="tc-streak ${cls}">${txt}</div>`;
  }

  // The scales are local to each pair. A smaller value is better for goals conceded.
  function tcMeter(en, ko, left, right, higher) {
    const a = Number(left), b = Number(right);
    if (![a,b].every(Number.isFinite) || Math.min(a,b) < 0) return mcStatRow(en,ko,left,right,higher);
    const scale = Math.max(a,b) || 1;
    const side = (value, best) => `<span class="ux-side${best ? ' ux-best' : ''}"><b>${value}</b><i aria-hidden="true"><i style="width:${Number(value)/scale*100}%"></i></i></span>`;
    return `<div class="ux-duel">${side(left, higher ? a>b : a<b)}<span>${isKorean ? ko : en}</span>${side(right,higher ? b>a : b<a)}</div>`;
  }

  // 홈(또는 원정) 한 쪽만 놓고 두 팀을 비교하는 행들. 경기수가 0이면 '-'로 표시합니다.
  function tcSideRowsHtml(a, b) {
    const per = (s, v) => s.played > 0 ? v.toFixed(2) : '-';
    const gd = (s) => s.played > 0 ? tcSigned(s.gd) : '-';
    return [
      mcStatRow('Played', '경기', a.played, b.played, null),
      mcStatRow('Record (W-D-L)', '전적(승-무-패)', `${a.won}-${a.drawn}-${a.lost}`, `${b.won}-${b.drawn}-${b.lost}`, null),
      tcMeter('Points / Game', '경기당 승점', per(a, a.ppg), per(b, b.ppg), true),
      tcMeter('Goals / Game', '경기당 득점', per(a, a.gpg), per(b, b.gpg), true),
      tcMeter('Conceded / Game', '경기당 실점', per(a, a.gapg), per(b, b.gapg), false),
      mcStatRow('Goal Difference', '득실차', gd(a), gd(b), true)
    ].join('');
  }

  // 주차 이동 전의 안내 행은 맞대결이 아닙니다. 실제 예정 경기를 연기된 경기보다 우선합니다.
  function tcFindScheduledMeeting(aEn, bEn) {
    const meetings = collectUniqueH2HLeagueFixtures().filter(m =>
      !m.played && !m.cancelled && !m.canceled &&
      ((m.homeEn === aEn && m.awayEn === bEn) || (m.homeEn === bEn && m.awayEn === aEn)));
    const next = meetings.filter(m => !m.postponed && m.kickoffDate).sort(compareMatchKickoff)[0]
      || meetings.find(m => !m.postponed) || meetings[0];
    return next ? { roundKey: next.roundKey, weekNum: roundKeyPos(next.roundKey), match: next } : null;
  }

  function tcSeasonH2HHtml(A, B) {
    const a = A.team, b = B.team;
    const h2h = computeTeamSeasonH2H(a.nameEn, a.nameKo, b.nameEn, b.nameKo);
    const nm = (t) => escapeHtml(isKorean ? t.nameKo : t.nameEn);
    let html = '';

    if (h2h) {
      const homeT = h2h.aIsHome ? a : b;
      const awayT = h2h.aIsHome ? b : a;
      const homeScore = h2h.aIsHome ? h2h.aScore : h2h.bScore;
      const awayScore = h2h.aIsHome ? h2h.bScore : h2h.aScore;
      const weekLbl = isKorean ? wkKo(h2h.weekNum) : wkEn(h2h.weekNum, 'Week', ' ');
      let outcomeCls = 'tc-h2h-outcome-draw';
      let outcomeTxt = isKorean ? '무승부' : 'Draw';
      if (h2h.aScore !== h2h.bScore) {
        const winner = h2h.aScore > h2h.bScore ? a : b;
        outcomeCls = 'tc-h2h-outcome-win';
        outcomeTxt = isKorean ? `${tcShortName(winner)} 승` : `${tcShortName(winner)} win`;
      }
      html += `
        <div class="tc-h2h-match">
          <span class="tc-h2h-tag">${isKorean ? '이번 시즌 최근 맞대결' : 'Latest meeting this season'} · ${weekLbl}</span>
          <span class="tc-h2h-score">${nm(homeT)} ${homeScore} : ${awayScore} ${nm(awayT)}</span>
          <span class="tc-h2h-outcome ${outcomeCls}">${outcomeTxt}</span>
        </div>`;
    }

    const sched = tcFindScheduledMeeting(a.nameEn, b.nameEn);
    teamCompareFixture = null;
    if (sched) {
      const m = sched.match;
      const weekLbl = isKorean ? wkKo(sched.weekNum) : wkEn(sched.weekNum, 'Week', ' ');
      const homeT = m.homeEn === a.nameEn ? a : b;
      const awayT = m.homeEn === a.nameEn ? b : a;
      const kickoff = (!m.postponed && m.kickoffDate && m.kickoffTime) ? formatKickoff(m) : '';
      const status = m.postponed
        ? (isKorean ? '연기 · 일정 미정' : 'Postponed · date TBC')
        : (isKorean ? '예정 경기' : 'Upcoming fixture');
      teamCompareFixture = { homeEn: homeT.nameEn, homeKo: homeT.nameKo, awayEn: awayT.nameEn, awayKo: awayT.nameKo, roundKey: sched.roundKey };
      html += `
        <div class="tc-h2h-match is-upcoming">
          <span class="tc-h2h-tag">${status} · ${weekLbl}</span>
          <span class="tc-h2h-score">${nm(homeT)} vs ${nm(awayT)}</span>
          ${kickoff ? `<span class="tc-h2h-kickoff">${kickoff}</span>` : ''}
          <button type="button" class="rmc-compare-btn" onclick="openTeamCompareFixture()">${isKorean ? '이 경기 AI 예측 보기' : 'See AI prediction'}</button>
        </div>`;
    }

    if (!html) {
      html = `<div class="tc-h2h-match tc-h2h-empty">${isKorean ? '이번 시즌 두 팀의 맞대결 기록이 아직 없어요' : 'No meeting between these two this season yet'}</div>`;
    }
    return html;
  }

  // 지난 시즌 기록까지 포함한 상대전적은 치주물루 경기 기록(computeH2HHistory)만 있으므로,
  // 두 팀 중 한쪽이 치주물루일 때만 보여주고 나머지 매치업은 안내 문구를 띄웁니다.
  function tcAllTimeHtml(A, B) {
    const meA = isMyTeamName(A.team.nameEn, A.team.nameKo);
    const meB = isMyTeamName(B.team.nameEn, B.team.nameKo);
    if (!meA && !meB) {
      return `<p class="tc-note">${isKorean
        ? '지난 시즌까지 이어지는 역대 상대전적은 치주물루가 포함된 매치업에서만 볼 수 있어요.'
        : 'All-time head-to-head is only tracked for matchups that include Chizumulu United.'}</p>`;
    }
    const opp = meA ? B.team : A.team;
    const rec = (typeof computeH2HHistory === 'function')
      ? computeH2HHistory().find(r => r.key === opp.nameEn) : null;
    if (!rec || !rec.played) {
      return `<p class="tc-note">${isKorean ? '치주물루와의 역대 상대전적 기록이 아직 없어요.' : 'No all-time record against Chizumulu yet.'}</p>`;
    }

    const myShort = isKorean ? '치주물루' : 'Chizumulu';
    const oppShort = tcShortName(opp);
    const list = rec.matches.slice().sort((a,b) => (a.source === 'season' && b.source === 'season') ? b.weekNum-a.weekNum : 0).map(m => {
      const result = m.myGoals > m.oppGoals ? '치주물루 승'
        : (m.myGoals < m.oppGoals ? `${opp.nameKo.split(' ')[0]} 승` : '무승부');
      if (m.source === 'season') {
        const wk = isKorean ? wkKo(m.weekNum) : wkEn(m.weekNum, 'Week', ' ');
        const score = m.homeAway === 'H'
          ? `${myShort} ${m.myGoals} : ${m.oppGoals} ${oppShort}`
          : `${oppShort} ${m.oppGoals} : ${m.myGoals} ${myShort}`;
        return { comp: `26/27 · ${wk}`, score, result };
      }
      return { comp: m.comp, compEn: m.compEn, score: m.scoreText, scoreEn: m.scoreEn, result };
    });

    const gdTxt = tcSigned(rec.goalDiff);
    const noteTxt = isKorean
      ? `※ 치주물루 기준 승·무·패 · 통산 득실 ${rec.goalsFor}득점 ${rec.goalsAgainst}실점 (${gdTxt})`
      : `※ W/D/L from Chizumulu's side · all-time goals ${rec.goalsFor} for, ${rec.goalsAgainst} against (${gdTxt})`;
    return priorMeetingsSectionHtml({ list, allTime: true }, true) + `<p class="tc-note">${noteTxt}</p>`;
  }

  function tcResultHtml(ranked, aEn, bEn) {
    const officialRows = collectOfficialFormMatches({ includeForfeits: true })
      .filter(m => ['league', 'faCup2627', 'mmbelwaCup'].includes(m.competition) && !m.cancelled);
    const A = tcSnapshot(ranked, aEn, officialRows);
    const B = tcSnapshot(ranked, bEn, officialRows);
    const a = A.team, b = B.team;
    const rankTxt = (S) => `${isKorean ? `${S.rank}위` : `#${S.rank}`} · ${S.team.pts}${isKorean ? '점' : ' pts'}`;
    const perGame = (t, v) => t.played > 0 ? (v / t.played).toFixed(2) : '-';

    const teamCol = (S) => `
      <div class="mc-team-col">
        <img class="team-logo mc-team-logo" src="${getTeamLogo(S.team.nameEn)}" alt="${escapeHtml(S.team.nameEn)}">
        <span class="mc-team-name">${escapeHtml(isKorean ? S.team.nameKo : S.team.nameEn)}</span>
        <span class="mc-team-rank">${rankTxt(S)}</span>
      </div>`;

    const seasonRows = [
      mcStatRow('Played', '경기', a.played, b.played, null),
      tcMeter('Points', '승점', a.pts, b.pts, true),
      mcStatRow('Record (W-D-L)', '전적(승-무-패)', `${a.won}-${a.drawn}-${a.lost}`, `${b.won}-${b.drawn}-${b.lost}`, null),
      tcMeter('Goals For', '득점', a.goalsFor, b.goalsFor, true),
      tcMeter('Goals Against', '실점', a.goalsAgainst, b.goalsAgainst, false),
      mcStatRow('Goal Difference', '득실차', tcSigned(a.gd), tcSigned(b.gd), true),
      tcMeter('Goals / Game', '경기당 득점', perGame(a, a.goalsFor), perGame(b, b.goalsFor), true),
      tcMeter('Conceded / Game', '경기당 실점', perGame(a, a.goalsAgainst), perGame(b, b.goalsAgainst), false),
      tcMeter('Clean Sheets', '클린시트', a.cleanSheets, b.cleanSheets, true),
      tcMeter('Failed to Score', '무득점 경기', a.failedToScore, b.failedToScore, false)
    ].join('');

    const fa = tcFormStats(A.form), fb = tcFormStats(B.form);
    const dashIfNone = (fs, v) => fs.n > 0 ? v : '-';
    const lw = (form) => form ? form.longestWinStreak.count : 0;
    const formRows = [
      tcMeter('Last 5 Form Points', '최근 5경기 환산점수', dashIfNone(fa, fa.pts), dashIfNone(fb, fb.pts), true),
      mcStatRow('Last 5 Goal Diff', '최근 5경기 득실', dashIfNone(fa, tcSigned(fa.gd)), dashIfNone(fb, tcSigned(fb.gd)), true),
      tcMeter('Longest Win Streak', '시즌 최다 연승', lw(A.form), lw(B.form), true)
    ].join('');

    const title = (en, ko) => `<div class="tc-card-title">${isKorean ? ko : en}</div>`;
    const sub = (en, ko) => `<div class="mc-form-title">${isKorean ? ko : en}</div>`;
    const fixture = tcFindScheduledMeeting(aEn,bEn)?.match;
    const split = (S) => {
      const home = fixture.homeEn === S.team.nameEn;
      const record = home ? S.split.home : S.split.away;
      return `<div><span>${escapeHtml(tcShortName(S.team))} · ${home ? (isKorean?'홈':'Home') : (isKorean?'원정':'Away')}</span>
        <b>${isKorean ? `${record.won}승 ${record.drawn}무 ${record.lost}패` : `${record.won}W ${record.drawn}D ${record.lost}L`}</b></div>`;
    };
    return `
      <div class="tc-grid">
        <section class="tc-card tc-card-wide tc-head-card">
          <div class="mc-teams-row">
            ${teamCol(A)}
            <div class="mc-vs">VS</div>
            ${teamCol(B)}
          </div>
          ${fixture && !fixture.postponed ? `<div class="ux-match-split"><strong>${isKorean?'다음 맞대결 · 홈과 원정 성적':'Next meeting · home and away records'}</strong>${split(A)}${split(B)}</div>` : ''}
        </section>

        <section class="tc-card">
          ${title('Season & Goals', '시즌 기록 · 득실')}
          <div class="mc-stats-block tc-block">${seasonRows}</div>
        </section>

        <section class="tc-card">
          ${title('Recent Form · League & Cups', '최근 폼 · 리그 + 컵')}
          <div class="mc-form-row tc-form-row">
            <div class="tc-form-col"><div class="mc-form-side">${mcFormDotsHtml(A.form, { separateLabels: true })}</div>${tcStreakHtml(A.form)}</div>
            <div class="tc-form-col"><div class="mc-form-side">${mcFormDotsHtml(B.form, { separateLabels: true })}</div>${tcStreakHtml(B.form)}</div>
          </div>
          <div class="mc-stats-block tc-block">${formRows}</div>
          <p class="tc-note">${isKorean ? '승 3 · 무 1 · 패 0점 환산 (승부차기 득점은 득실 제외)' : 'Form points: W 3 · D 1 · L 0 (shootout goals excluded from GD)'}</p>
        </section>

        <section class="tc-card tc-card-wide">
          ${title('Home / Away', '홈 / 원정')}
          <div class="tc-ha-grid">
            <div>
              ${sub('Home games', '홈 경기 성적')}
              <div class="mc-stats-block tc-block">${tcSideRowsHtml(A.split.home, B.split.home)}</div>
            </div>
            <div>
              ${sub('Away games', '원정 경기 성적')}
              <div class="mc-stats-block tc-block">${tcSideRowsHtml(A.split.away, B.split.away)}</div>
            </div>
          </div>
        </section>

        <section class="tc-card tc-card-wide tc-h2h-card">
          ${title('Head-to-Head', '상대전적')}
          ${tcSeasonH2HHtml(A, B)}
          ${tcAllTimeHtml(A, B)}
        </section>
      </div>`;
  }

  function renderTeamCompareView() {
    const body = document.getElementById('teamCompareBody');
    const selA = document.getElementById('tcSelectA');
    const selB = document.getElementById('tcSelectB');
    if (!body || !selA || !selB) return;

    const ranked = getRankedTeams('all');
    const exists = (en) => ranked.some(t => t.nameEn === en);
    if (!exists(teamCompareA) || !exists(teamCompareB) || teamCompareA === teamCompareB) {
      const d = tcDefaultTeams();
      teamCompareA = d[0];
      teamCompareB = d[1];
    }
    if (!exists(teamCompareA) || !exists(teamCompareB)) { body.innerHTML = ''; return; }

    const optionsHtml = (selected) => ranked.map((t, i) => {
      const label = isKorean ? `${i + 1}위 · ${t.nameKo}` : `#${i + 1} · ${t.nameEn}`;
      return `<option value="${escapeHtml(t.nameEn)}"${t.nameEn === selected ? ' selected' : ''}>${escapeHtml(label)}</option>`;
    }).join('');
    selA.innerHTML = optionsHtml(teamCompareA);
    selB.innerHTML = optionsHtml(teamCompareB);

    const swapBtn = document.getElementById('tcSwapBtn');
    if (swapBtn) {
      const t = isKorean ? '두 팀 자리 바꾸기' : 'Swap teams';
      swapBtn.title = t;
      swapBtn.setAttribute('aria-label', t);
    }

    body.innerHTML = tcResultHtml(ranked, teamCompareA, teamCompareB);
    attachImageFallback();
    animateEntranceIn(body, '.tc-card', { stagger: 40 });
  }


  // ===== 날짜 / 시즌 정보 유틸 (Date & Season Utils) =====
  function getLocalToday() {
    // 방문자의 브라우저(접속 국가) 로컬 시간대 기준 오늘 날짜
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate());
  }

  // 정상 리그 경기의 날짜만 기준으로, 방문자의 로컬 자정에 시작한 최신 주차를 표시합니다.
  // 이전 주차의 미처리 결과나 연기/부전승/이전 자리표시자는 주차를 막거나 앞당기지 않습니다.
  function computeCurrentSeasonWeek(completed, scheduled, today) {
    const dateKey = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    const keys = new Set([...Object.keys(completed || {}), ...Object.keys(scheduled || {})]);
    let latest = 0;
    for (const key of keys) {
      const position = /^round([1-9]\d*)$/.exec(key);
      if (!position) continue;
      const fixtures = [...((completed || {})[key] || []), ...((scheduled || {})[key] || [])];
      if (fixtures.some(m => m && !m.byeKo && !m.byeEn && !m.postponed &&
          !m.cancelled && !m.canceled && !m.movedToWeek &&
          !['postponed', 'cancelled', 'canceled'].includes(m.status) &&
          /^\d{4}-\d{2}-\d{2}$/.test(m.kickoffDate || '') && m.kickoffDate <= dateKey)) {
        latest = Math.max(latest, Number(position[1]));
      }
    }
    return latest;
  }

  function updateSeasonInfo() {
    const today = getLocalToday();
    const week = computeCurrentSeasonWeek(roundsData, scheduledRounds, today);
    syncScheduleWeek(week);

    const weekEl = document.getElementById('weekLabel');
    const weekBadgeNumEl = document.getElementById('weekBadgeNum');
    const dateEl = document.getElementById('dateLabel');
    const dateShortEl = document.getElementById('dateLabelShort');
    if (weekEl) weekEl.textContent = isKorean ? `${wkKo(week)}` : `${wkEn(week, 'Week', ' ')}`;
    if (weekBadgeNumEl) weekBadgeNumEl.textContent = isMakeupPos(week) ? (isKorean ? '연기' : 'MU') : (typeof regularWeekNumber === 'function' ? regularWeekNumber(week) : week); // 내부 순번(round17)이 아니라 정규 주차(16)로 표시
    if (dateEl) {
      dateEl.textContent = isKorean
        ? `${today.getFullYear()}년 ${today.getMonth() + 1}월 ${today.getDate()}일`
        : today.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
    }
    if (dateShortEl) {
      dateShortEl.textContent = isKorean
        ? `${today.getMonth() + 1}.${today.getDate()}`
        : today.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    }
  }

  // 새 경기일의 로컬 자정에 열린 화면도 갱신합니다. 백그라운드 복귀 시 재계산합니다.
  let seasonInfoMidnightTimer;
  function scheduleSeasonInfoMidnightRefresh() {
    clearTimeout(seasonInfoMidnightTimer);
    const now = new Date();
    const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    seasonInfoMidnightTimer = setTimeout(() => {
      updateSeasonInfo();
      scheduleSeasonInfoMidnightRefresh();
    }, midnight.getTime() - now.getTime());
  }

  function equalizeTitleLines() {
    const h1 = document.querySelector('.league-title h1');
    if (!h1) return;
    const line1 = h1.querySelector('.sponsor-line');
    const line2 = h1.querySelector('.main-line');
    if (!line1 || !line2) return;
    line1.style.letterSpacing = '';
    line2.style.letterSpacing = '';
    const w1 = line1.getBoundingClientRect().width;
    const w2 = line2.getBoundingClientRect().width;
    const shorter = w1 < w2 ? line1 : line2;
    const longer = w1 < w2 ? line2 : line1;
    const diff = longer.getBoundingClientRect().width - shorter.getBoundingClientRect().width;
    const charCount = shorter.textContent.trim().length;
    if (charCount > 1 && diff > 0) {
      // 두 줄의 너비를 맞추려고 글자 사이를 너무 많이 벌리면(특히 짧은 영문 대문자 줄에서)
      // 글자가 뚝뚝 떨어져 보여 오히려 지저분해 보입니다. 자연스러운 정도로만 벌어지도록
      // 글자당 letter-spacing에 상한을 둡니다.
      const MAX_LETTER_SPACING = 2.2;
      const spacing = Math.min(diff / (charCount - 1), MAX_LETTER_SPACING);
      shorter.style.letterSpacing = spacing + 'px';
    }
  }


  // ===== 언어 전환 (Language Toggle) =====
  // title(마우스 툴팁)·aria-label·alt 처럼 .lbl 로 바뀌지 않는 속성도 언어에 맞춥니다.
  // index.html 에서 data-title-ko/en, data-aria-ko/en, data-alt-ko/en 을 달아 두면 자동으로 적용됩니다.
  function applyAttrLang() {
    const pick = (el, key) => el.getAttribute('data-' + key + (isKorean ? '-ko' : '-en'));
    document.querySelectorAll('[data-title-ko][data-title-en]').forEach(el => { const v = pick(el, 'title'); if (v != null) el.title = v; });
    document.querySelectorAll('[data-aria-ko][data-aria-en]').forEach(el => { const v = pick(el, 'aria'); if (v != null) el.setAttribute('aria-label', v); });
    document.querySelectorAll('[data-alt-ko][data-alt-en]').forEach(el => { const v = pick(el, 'alt'); if (v != null) el.setAttribute('alt', v); });
    // 다크 모드 버튼의 툴팁/라벨은 applyTheme()가 언어별로 정하므로 한 번 더 호출해 맞춥니다.
    try { if (typeof applyTheme === 'function' && typeof isDarkTheme === 'function') applyTheme(isDarkTheme() ? 'dark' : 'light'); } catch (e) {}
  }
  // 한/영 전환 시 주소창도 같이 바꿉니다. (영문 = ?lang=en, 한국어 = 파라미터 제거)
  // replaceState라서 새로고침·뒤로가기 기록 없이 주소만 바뀌고, 그 주소를 복사/공유하면
  // 받는 사람도 처음부터 같은 언어로 열립니다. #/league 같은 해시 경로는 그대로 유지됩니다.
  function syncLangUrl() {
    try {
      if (!window.history || !history.replaceState) return;
      const u = new URL(window.location.href);
      if (isKorean) u.searchParams.delete('lang'); else u.searchParams.set('lang', 'en');
      history.replaceState(history.state, '', u.pathname + u.search + u.hash);
    } catch (e) {}
  }
  // 언어 버튼의 국기: 한국어 화면이면 영국 국기(영어로 이동), 영어 화면이면 태극기(한국어로 이동).
  // CSS(data-lang)에만 맡기지 않고 인라인 display로 직접 켜고 끕니다.
  function syncLangFlags() {
    const uk = document.querySelector('#langBtn .lang-flag-uk');
    const kr = document.querySelector('#langBtn .lang-flag-kr');
    if (uk) uk.style.display = isKorean ? '' : 'none';
    if (kr) kr.style.display = isKorean ? 'none' : '';
  }
  // 치체와어 버튼 문구("Onani mu Chichewa")는 한/영 화면 모두 치체와어 그대로 고정입니다.
  // 치체와어 버전(?lang=ny)으로 이동합니다. 치체와어는 lang-ny.js가 페이지를 불러올 때 적용하므로
  // 주소에 lang=ny를 붙여 다시 불러옵니다. (현재 보던 #/경로 해시는 그대로 유지)
  function goChichewa() {
    try {
      const u = new URL(window.location.href);
      u.searchParams.set('lang', 'ny');
      window.location.href = u.pathname + u.search + u.hash;
    } catch (e) {
      window.location.href = '?lang=ny';
    }
  }
  function toggleLang() {
    isKorean = !isKorean;
    syncLangAttr();
    syncLangUrl();
    document.querySelectorAll('.lbl').forEach(el => {
      el.innerHTML = isKorean ? el.getAttribute('data-ko') : el.getAttribute('data-en');
    });
    document.querySelectorAll('.opp-logo').forEach(el => {
      el.title = isKorean ? el.getAttribute('data-ko-name') : el.getAttribute('data-en-name');
    });
    document.getElementById('langBtnText').textContent = isKorean ? 'View in English' : '한국어로 보기';
    syncLangFlags();
    applyAttrLang();
    updateSeasonInfo();
    equalizeTitleLines();
    { const frm = document.getElementById('fullRecordModal'); if (frm && frm.style.display !== 'none') renderFullRecordModal(); }
    
    renderLeagueTable();
    if (archiveMode) { renderArchive(); if (archiveTab === 'main') renderArchiveMain(); else if (archiveTab === 'clubs') renderArchiveClubs(); }
    renderMainMiniTable();
    renderNextMatchStrip();
    renderHomeMatchCards();
    renderPromoRaceStrip();
    renderNextMatchPreviewCard();
    renderLeagueLiveTicker(leagueLiveRenderedCache);
    
    if (currentView === 'stats') {
      buildStatsTables();
      if (currentModalType) {
        openModal(currentModalType);
      }
    } else if (currentView === 'scorers') {
      renderScorersTable();
    } else if (currentView === 'predict') {
      drawPredictionTable();
      renderRankHistoryChart();
      renderPointsHistoryChart();
      renderTitleProbabilityHistoryChart();
      renderMagicNumberStats();
      renderAiTrackRecord();
    } else if (currentView === 'leagueInfo') {
      renderLeagueInfoView();
    } else if (currentView === 'coach') {
      renderCoachProfile();
    } else if (currentView === 'player') {
      renderDesktopPlayerProfile();
    } else if (currentView === 'squad') {
      showTeamInfoForKey(currentTeamInfoKey);
    } else if (currentView === 'rounds') {
      renderRoundsView();
    } else if (currentView === 'news') {
      chitekoHub?.setLanguage(isKorean ? 'ko' : 'en',chitekoReportLanguage());
    } else if (currentView === 'report') {
      if(chitekoReportActive)chitekoHub.setLanguage(isKorean?'ko':'en',chitekoReportLanguage());
      renderRoundResultReport();
    } else if (currentView === 'teamCompare') {
      renderTeamCompareView();
    } else if (currentView === 'cup') {
      renderCupView();
    } else if (currentView === 'venues') {
      renderVenuesView();
      const venueModal = document.getElementById('venueMapModal');
      if (venueModal && venueModal.style.display === 'flex') {
        renderVenueLeafletMapLarge();
      }
    }

    if (currentPlayerModalKey) {
      openPlayerModal(currentPlayerModalKey);
    }
    if (currentSquadPlayerModalNumber) {
      openSquadPlayerModal(currentSquadPlayerModalNumber);
    }

    if (currentView === 'match') {
      if (matchCenterDetailArgs) openMatchDetail(...matchCenterDetailArgs);
      else renderLinkedFixtureSummary();
      renderMatchCenterIdentity();
      mcRerendering = true;
      try { setMatchCenterTab(matchCenterTab,false,true); } finally { mcRerendering = false; }
    }

    const otherTeamModal = document.getElementById('otherTeamModal');
    if (otherTeamModal && otherTeamModal.style.display === 'flex') {
      renderOtherTeamGrid();
    }

    const postponedModal = document.getElementById('postponedMatchesModal');
    if (postponedModal && postponedModal.style.display === 'flex') {
      renderPostponedMatchesModal();
    }
  }


  // ===== 스켈레톤 → 실데이터 등장 애니메이션 (anime.js) =====
  // 스켈레톤 placeholder가 사라지고 실제 데이터(행/카드)가 채워지는 순간, 위에서
  // 살짝 떠오르며 순서대로 나타나게 해 "표/리스트가 채워지고 있다"는 느낌을 줍니다.
  // anime.js가 아직 로드되지 않았거나(네트워크 문제 등) prefers-reduced-motion이
  // 설정된 환경에서는 애니메이션 없이 즉시 보이도록 조용히 건너뜁니다.
  function animateEntranceIn(container, itemSelector, opts) {
    if (!container || !window.anime) return;
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const items = itemSelector ? container.querySelectorAll(itemSelector) : container.children;
    if (!items || items.length === 0) return;

    const staggerMs = (opts && opts.stagger) || 26;
    const duration = (opts && opts.duration) || 380;
    const distance = (opts && opts.distance) || 8;

    window.anime.animate(items, {
      opacity: [0, 1],
      translateY: [distance, 0],
      duration: duration,
      delay: window.anime.stagger(staggerMs),
      ease: 'outQuad'
    });
  }

  // ===== 순위 변동 FLIP 애니메이션 (First-Last-Invert-Play) =====
  // 라운드가 끝나거나 필터가 바뀌어 팀 순위가 오르내릴 때, 표를 다시 그리기 직전
  // 위치(First)를 기록해뒀다가 다시 그린 뒤(Last) 그 차이만큼 되돌려놓고(Invert)
  // 원래 위치로 애니메이션(Play)시켜 "행이 위/아래로 실제 이동했다"는 느낌을 줍니다.
  // 새로 다시 그려도 각 행이 어떤 팀인지 이어서 추적할 수 있도록 key로 매칭합니다.
  function captureRowRects(container, itemSelector, keyFn) {
    const map = new Map();
    if (!container) return map;
    container.querySelectorAll(itemSelector).forEach(el => {
      const key = keyFn(el);
      if (key) map.set(key, el.getBoundingClientRect());
    });
    return map;
  }

  function flipRowsIn(container, itemSelector, keyFn, prevRects, opts) {
    if (!container || !window.anime || !prevRects || prevRects.size === 0) return;
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const duration = (opts && opts.duration) || 450;
    container.querySelectorAll(itemSelector).forEach(el => {
      const key = keyFn(el);
      const prevRect = key ? prevRects.get(key) : null;
      if (!prevRect) return; // 이전 렌더링에 없던 행(필터로 새로 나타난 팀 등)은 FLIP 대상에서 제외
      const newRect = el.getBoundingClientRect();
      const deltaY = prevRect.top - newRect.top;
      if (Math.abs(deltaY) < 1) return; // 위치 변화가 없으면 건드리지 않음
      el.style.animation = 'none'; // 등장(fade-in) CSS 애니메이션과 겹치지 않도록 끔
      window.anime.animate(el, {
        translateY: [deltaY, 0],
        duration: duration,
        ease: 'outQuad'
      });
    });
  }

  // ===== 숫자 카운트업 애니메이션 (Count-up) =====
  // 출전/득점 같은 통계 숫자가 갱신될 때 0(또는 이전 값)에서 목표값까지 애니메이션으로
  // 올려줘서 "숫자가 바뀌었다"는 게 잘 체감되게 합니다. anime.js가 없거나 reduced-motion
  // 환경이면 애니메이션 없이 바로 값만 표시합니다.
  function animateCountUp(el, value, opts) {
    if (!el) return;
    const target = Number(value);
    if (!window.anime || !isFinite(target) || (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches)) {
      el.textContent = value;
      return;
    }
    window.anime.animate(el, {
      innerHTML: [0, target],
      duration: (opts && opts.duration) || 700,
      delay: (opts && opts.delay) || 0,
      ease: 'outQuad',
      modifier: v => Math.round(v)
    });
  }

  // ===== 텍스트 카운트업 (소수점/%/접미사 유지) =====
  // "42.5%", "1.8위", "-3" 처럼 숫자 + 접미사 형태의 텍스트를 0에서 목표값까지 세어 올립니다.
  // 소수 자릿수는 원래 텍스트 그대로 유지하고, 숫자가 아닌 값(예: "-")이나
  // reduced-motion 환경에서는 건드리지 않습니다. 화면에 처음 보일 때 한 번만 실행됩니다.
  function countUpTextWhenVisible(el, opts) {
    if (!el || el.dataset.countedUp === '1') return;
    const raw = (el.textContent || '').trim();
    const m = raw.match(/^([+-]?)(\d+(?:\.(\d+))?)(.*)$/);
    if (!m) return;
    el.dataset.countedUp = '1';
    if (!window.anime || (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches)) return;
    const sign = m[1] === '-' ? -1 : 1;
    const target = parseFloat(m[2]) * sign;
    const decimals = m[3] ? m[3].length : 0;
    const prefix = m[1] === '+' ? '+' : '';
    const suffix = m[4] || '';
    const duration = (opts && opts.duration) || 700;
    const delay = (opts && opts.delay) || 0;
    el.textContent = prefix + (0).toFixed(decimals) + suffix;
    playWhenScrolledIntoView(el, () => {
      const state = { v: 0 };
      window.anime.animate(state, {
        v: target,
        duration: duration,
        delay: delay,
        ease: 'outCubic',
        onUpdate: () => { el.textContent = prefix + state.v.toFixed(decimals) + suffix; },
        onComplete: () => { el.textContent = raw; }
      });
    });
  }

  // =====================================================================
  // 숫자 롤링 (Odometer Roll) + 확정 축하 연출 (Clinch Celebration)
  // ---------------------------------------------------------------------
  // 1) 숫자 롤링: 이 기기에서 마지막으로 본 순위/승점과 지금 값이 다르면, 순위표·메인 미니
  //    순위표·내 팀 상단 요약의 해당 숫자가 자릿수별로 굴러가며 바뀝니다. 마지막으로 본 값은
  //    localStorage(STANDINGS_SEEN_KEY)에 저장하고, 처음 방문이거나 시즌이 바뀐 경우(경기
  //    수가 줄어듦)에는 비교 대상이 없으므로 굴리지 않습니다.
  // 2) 축하 연출: 내 팀이 우승 또는 잔류를 확정(매직넘버 0)한 것을 이 기기에서 처음 보는
  //    순간 한 번만 전체 화면 축하 시트를 띄웁니다.
  // 미리보기: 주소 뒤에 ?rolldemo=1 (롤링), ?celebrate=title 또는 ?celebrate=safety (축하)
  // =====================================================================
  var STANDINGS_SEEN_KEY = 'nrfa-seen-standings-v1';
  var CELEBRATED_KEY = 'nrfa-celebrated-v1';
  var CELEBRATE_SEASON = '26/27'; // 시즌이 바뀌면 이 값만 올리면 새 시즌 확정 때 다시 축하가 뜹니다
  var standingsSeenAtLoad = null;
  var standingsRolledOnce = {};

  function rollReduceMotion() {
    return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }
  function rollEsc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  }
  function rollQueryParam(name) {
    try { return new URLSearchParams(location.search).get(name); } catch (e) { return null; }
  }

  function rollReadSeen() {
    if (standingsSeenAtLoad !== null) return standingsSeenAtLoad;
    var data = {};
    try {
      var raw = localStorage.getItem(STANDINGS_SEEN_KEY);
      if (raw) data = (JSON.parse(raw) || {}).teams || {};
    } catch (e) { data = {}; }
    standingsSeenAtLoad = data;
    return data;
  }

  // 이 팀의 "지난번에 본 값"을 돌려줍니다. 비교할 값이 없으면 null.
  function rollBaseline(team, rank) {
    var seen = rollReadSeen();
    if (rollQueryParam('rolldemo') === '1') {
      return { pts: Math.max(0, team.pts - 3), rank: rank + 2, played: 0 };
    }
    var b = seen[team.nameEn];
    if (!b || typeof b.pts !== 'number' || typeof b.rank !== 'number') return null;
    if (typeof b.played === 'number' && team.played < b.played) return null; // 새 시즌
    return b;
  }

  function rollCommitSeen(rankedTeams) {
    rollReadSeen(); // 저장 전에 비교용 스냅샷을 먼저 고정해 둡니다
    if (rollQueryParam('rolldemo') === '1') return; // 미리보기 중에는 저장하지 않음
    var teams = {};
    rankedTeams.forEach(function (t, i) { teams[t.nameEn] = { pts: t.pts, rank: i + 1, played: t.played }; });
    try { localStorage.setItem(STANDINGS_SEEN_KEY, JSON.stringify({ ts: Date.now(), teams: teams })); } catch (e) {}
  }

  // 값이 바뀐 칸이면 굴러갈 <span>을, 아니면 그냥 숫자 문자열을 돌려줍니다.
  function rollSpan(key, from, to, suffix) {
    suffix = suffix || '';
    if (typeof from !== 'number' || from === to || standingsRolledOnce[key] || rollReduceMotion()) return String(to) + suffix;
    return '<span class="num-roll" data-roll-key="' + rollEsc(key) + '" data-roll-from="' + from + '" data-roll-to="' + to + '">' + to + '</span>' + suffix;
  }

  function playNumberRolls(root) {
    if (!root) return;
    var els = root.querySelectorAll('.num-roll[data-roll-from]');
    Array.prototype.forEach.call(els, function (el, i) {
      playWhenScrolledIntoView(el, function () {
        if (!el.isConnected) return;
        var key = el.getAttribute('data-roll-key');
        if (standingsRolledOnce[key]) return;
        standingsRolledOnce[key] = 1;
        playNumberRoll(el, Math.min(i * 40, 400));
      });
    });
  }

  // 자릿수별 세로 스트립(0-9를 두 번 이어 붙임)을 굴려서 from → to 로 보냅니다.
  // 실제 숫자 텍스트는 그대로 두고(레이아웃·접근성 유지) 그 위에 굴러가는 레이어만 겹칩니다.
  function playNumberRoll(el, delay) {
    var from = el.getAttribute('data-roll-from');
    var to = el.getAttribute('data-roll-to');
    if (rollReduceMotion() || !/^\d+$/.test(from) || !/^\d+$/.test(to)) return;
    var h = el.getBoundingClientRect().height;
    if (!h) return;
    var len = Math.max(from.length, to.length);
    var f = from.padStart(len, '0'), t = to.padStart(len, '0');
    var up = parseInt(to, 10) > parseInt(from, 10);
    var layer = document.createElement('span');
    layer.className = 'num-roll-layer';
    layer.setAttribute('aria-hidden', 'true');
    layer.style.color = getComputedStyle(el).color;
    layer.style.setProperty('--roll-h', h + 'px');
    var strips = [];
    for (var i = 0; i < len; i++) {
      var fd = parseInt(f[i], 10), td = parseInt(t[i], 10);
      var startIdx = fd, endIdx = td;
      if (up && td < fd) endIdx = td + 10;        // 19 → 20: 9가 뒤로 감기지 않고 앞으로 넘어가게
      if (!up && fd < td) startIdx = fd + 10;     // 20 → 19: 0이 앞으로 넘어가지 않고 아래로 내려가게
      var col = document.createElement('span');
      col.className = 'num-roll-col' + (i < len - from.length ? ' is-new' : '');
      var strip = document.createElement('span');
      strip.className = 'num-roll-strip';
      for (var d = 0; d < 20; d++) {
        var dg = document.createElement('span');
        dg.className = 'num-roll-digit';
        dg.textContent = String(d % 10);
        strip.appendChild(dg);
      }
      strip.style.transform = 'translateY(' + (-startIdx * h) + 'px)';
      strip.style.transitionDelay = (delay + (len - 1 - i) * 70) + 'ms';
      col.appendChild(strip);
      layer.appendChild(col);
      strips.push({ strip: strip, endIdx: endIdx });
    }
    el.appendChild(layer);
    el.classList.add('is-rolling');
    void layer.offsetWidth; // 시작 위치를 먼저 확정한 뒤 목표 위치로 보냅니다
    requestAnimationFrame(function () {
      strips.forEach(function (s) { s.strip.style.transform = 'translateY(' + (-s.endIdx * h) + 'px)'; });
      layer.classList.add('is-go');
    });
    setTimeout(function () {
      el.classList.remove('is-rolling');
      if (layer.parentNode) layer.parentNode.removeChild(layer);
    }, 1100 + delay + len * 70);
  }

  // ===== 모바일 하단 탭바 자동 숨김 =====
  // 아래로 스크롤하면 탭바가 내려가 숨고, 위로 스크롤하면 다시 올라옵니다.
  // 맨 위 근처·맨 아래 끝·탭바에 포커스가 있을 때는 항상 보입니다.
  function initTabbarAutoHide() {
    var bar = document.getElementById('mTabbar');
    if (!bar) return;
    var TOP_ZONE = 60;     // 이 높이 안쪽(맨 위 근처)에서는 항상 보임
    var MIN_DELTA = 6;     // 이보다 작은 움직임(손떨림, 관성 끝자락)은 무시
    var lastY = window.scrollY || 0;
    var ticking = false;
    function setHidden(hidden) {
      if (bar.classList.contains('is-hidden') === hidden) return;
      bar.classList.toggle('is-hidden', hidden);
      document.body.classList.toggle('tabbar-hidden', hidden);
    }
    function update() {
      ticking = false;
      var y = window.scrollY || 0;
      var doc = document.documentElement;
      var atBottom = window.innerHeight + y >= doc.scrollHeight - 4;
      if (y <= TOP_ZONE || atBottom) { setHidden(false); lastY = y; return; }
      var delta = y - lastY;
      if (Math.abs(delta) < MIN_DELTA) return;
      setHidden(delta > 0);
      lastY = y;
    }
    window.addEventListener('scroll', function () {
      if (!ticking) { ticking = true; requestAnimationFrame(update); }
    }, { passive: true });
    bar.addEventListener('focusin', function () { setHidden(false); });
    // 탭을 눌러 화면이 바뀌면 새 화면의 맨 위부터 시작하므로 다시 보이게 합니다.
    bar.addEventListener('click', function () { setHidden(false); lastY = window.scrollY || 0; });
  }

  // ===== 확정 축하 (Clinch Celebration) =====
  function celebrateReadSeen() {
    try { return JSON.parse(localStorage.getItem(CELEBRATED_KEY) || '{}') || {}; } catch (e) { return {}; }
  }
  function celebrateMarkSeen(id) {
    var m = celebrateReadSeen();
    m[id] = Date.now();
    try { localStorage.setItem(CELEBRATED_KEY, JSON.stringify(m)); } catch (e) {}
  }

  // 내 팀의 현재 확정 상태: 'title' > 'safety' > null
  function getMyClinchState() {
    var info = getMyRankedTeam();
    if (!info) return null;
    var ranked = getRankedTeams('all');
    var ctx = getMagicNumberContext(ranked);
    if (!ctx) return null;
    var mn = getTeamMagicNumbers(info.team, ranked, ctx);
    var kind = mn.title.status === 'clinched' ? 'title' : (mn.safety.status === 'clinched' ? 'safety' : null);
    return kind ? { kind: kind, team: info.team, rank: info.rank } : null;
  }

  function scheduleClinchCelebration() {
    var preview = rollQueryParam('celebrate');
    var state = getMyClinchState();
    if (preview === 'title' || preview === 'safety') {
      var info = getMyRankedTeam();
      if (!info) return;
      state = { kind: preview, team: info.team, rank: info.rank, preview: true };
    }
    if (!state) return;
    var id = CELEBRATE_SEASON + ':' + state.team.nameEn + ':' + state.kind;
    // 우승을 확정했다면, 그보다 작은 '잔류 확정' 축하는 따로 띄우지 않고 함께 처리된 것으로 칩니다.
    if (!state.preview) {
      var seen = celebrateReadSeen();
      if (seen[id]) return;
      if (state.kind === 'title') celebrateMarkSeen(CELEBRATE_SEASON + ':' + state.team.nameEn + ':safety');
    }
    var tries = 0;
    (function waitAndShow() {
      var busy = automaticModalBusy() || pwaBannerActive || automaticNotices.size > 0 || document.body.classList.contains('season-archive');
      if (busy && ++tries < 40) { setTimeout(waitAndShow, 400); return; }
      if (busy) return; // 끝내 다른 창이 열려 있으면 이번엔 건너뛰고(저장 안 함) 다음 방문에 보여줍니다
      if (!state.preview) celebrateMarkSeen(id);
      showClinchCelebration(state);
    })();
  }

  function showClinchCelebration(state) {
    if (document.getElementById('celebrateOverlay')) return;
    var kr = isKorean;
    var t = state.team;
    var teamName = kr ? t.nameKo : t.nameEn;
    var isTitle = state.kind === 'title';
    var title = isTitle ? (kr ? '우승 확정!' : 'Champions!') : (kr ? '잔류 확정!' : 'Safe!');
    var body = isTitle
      ? (kr ? '승점 ' + t.pts + '점으로 남은 경기와 상관없이 1위가 확정됐어요' : 'With ' + t.pts + ' points, 1st place is secured whatever happens next')
      : (kr ? '승점 ' + t.pts + '점으로 남은 경기와 상관없이 리그 원 잔류가 확정됐어요' : 'With ' + t.pts + ' points, League One survival is secured whatever happens next');
    var sub = isTitle ? (kr ? '내셔널 디비전 리그로 승격해요' : 'Promotion to the National Division League') : '';
    var reduce = rollReduceMotion();
    var prevFocus = document.activeElement;

    var overlay = document.createElement('div');
    overlay.id = 'celebrateOverlay';
    overlay.className = 'celebrate-overlay is-' + state.kind + (reduce ? ' is-reduced' : '');
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-labelledby', 'celebrateTitle');
    overlay.innerHTML =
      '<div class="celebrate-card">' +
        '<div class="celebrate-main">' +
          '<svg class="celebrate-check" viewBox="0 0 96 96" aria-hidden="true">' +
            '<circle class="celebrate-check-bg" cx="48" cy="48" r="44"/>' +
            '<path class="celebrate-check-mark" pathLength="1" d="M29 49.5l13 13L68 35"/>' +
          '</svg>' +
          '<div class="celebrate-team"><img class="celebrate-crest" alt="" src="' + rollEsc(t.logoSrc || '') + '"><span class="celebrate-team-name"></span></div>' +
          '<h2 class="celebrate-title" id="celebrateTitle"></h2>' +
          '<p class="celebrate-body"></p>' +
          (sub ? '<p class="celebrate-sub"></p>' : '') +
        '</div>' +
        '<button type="button" class="celebrate-btn"></button>' +
      '</div>';
    overlay.querySelector('.celebrate-team-name').textContent = teamName;
    overlay.querySelector('.celebrate-title').textContent = title;
    overlay.querySelector('.celebrate-body').textContent = body;
    if (sub) overlay.querySelector('.celebrate-sub').textContent = sub;
    var btn = overlay.querySelector('.celebrate-btn');
    btn.textContent = kr ? '확인' : 'OK';
    var crest = overlay.querySelector('.celebrate-crest');
    if (!t.logoSrc) crest.style.display = 'none';
    else crest.onerror = function () { crest.style.display = 'none'; };

    var stopConfetti = null;
    var closed = false;
    function close() {
      if (closed) return;
      closed = true;
      document.removeEventListener('keydown', onKey, true);
      if (stopConfetti) stopConfetti();
      overlay.classList.add('is-closing');
      setTimeout(function () {
        if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
        document.documentElement.classList.remove('celebrate-lock');
        if (prevFocus && prevFocus.focus) { try { prevFocus.focus(); } catch (e) {} }
      }, reduce ? 0 : 200);
    }
    function onKey(e) {
      if (e.key === 'Escape') { e.preventDefault(); close(); }
      else if (e.key === 'Tab') { e.preventDefault(); btn.focus(); } // 버튼이 하나뿐이라 포커스를 가둡니다
    }
    btn.addEventListener('click', close);
    overlay.addEventListener('click', function (e) { if (e.target === overlay) close(); });
    document.addEventListener('keydown', onKey, true);

    document.documentElement.classList.add('celebrate-lock');
    document.body.appendChild(overlay);
    btn.focus({ preventScroll: true });

    if (!reduce) {
      // 체크 표시가 그려지는 순간에 맞춰 콘페티와 진동을 터뜨립니다.
      setTimeout(function () {
        if (closed) return;
        var r = overlay.querySelector('.celebrate-check').getBoundingClientRect();
        stopConfetti = celebrateConfetti(overlay, r.left + r.width / 2, r.top + r.height / 2, isTitle);
        try { if (navigator.vibrate) navigator.vibrate([14, 50, 24]); } catch (e) {}
      }, 520);
    }
  }

  function celebrateConfetti(host, ox, oy, big) {
    var canvas = document.createElement('canvas');
    canvas.className = 'celebrate-confetti';
    canvas.setAttribute('aria-hidden', 'true');
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var W = window.innerWidth, H = window.innerHeight;
    canvas.width = W * dpr; canvas.height = H * dpr;
    var ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.scale(dpr, dpr);
    host.appendChild(canvas);
    var colors = ['#DCBE8C', '#cc9c4d', '#0A9696', '#3fc8c8', '#6fa8e0', '#ffffff'];
    var N = (W < 720 ? 70 : 110) * (big ? 1.25 : 1);
    var parts = [];
    for (var i = 0; i < N; i++) {
      var a = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 0.95;
      var sp = 7 + Math.random() * 9;
      parts.push({
        x: ox, y: oy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
        s: 6 + Math.random() * 6, r: Math.random() * Math.PI * 2, vr: (Math.random() - 0.5) * 0.3,
        c: colors[(Math.random() * colors.length) | 0], round: Math.random() < 0.3
      });
    }
    var start = performance.now(), last = start, raf = 0, stopped = false;
    function frame(now) {
      if (stopped) return;
      var dt = Math.min((now - last) / 16.67, 2); last = now;
      var el = now - start;
      ctx.clearRect(0, 0, W, H);
      var alive = 0;
      parts.forEach(function (p) {
        p.vy += 0.28 * dt; p.vx *= Math.pow(0.992, dt); p.vy *= Math.pow(0.992, dt);
        p.x += p.vx * dt; p.y += p.vy * dt; p.r += p.vr * dt;
        if (p.y < H + 20) alive++;
        ctx.globalAlpha = el > 2200 ? Math.max(0, 1 - (el - 2200) / 900) : 1;
        ctx.fillStyle = p.c;
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r);
        if (p.round) { ctx.beginPath(); ctx.arc(0, 0, p.s / 2.4, 0, Math.PI * 2); ctx.fill(); }
        else ctx.fillRect(-p.s / 2, -p.s / 3, p.s, p.s / 1.6);
        ctx.restore();
      });
      if (alive === 0 || el > 3200) { stop(); return; }
      raf = requestAnimationFrame(frame);
    }
    function stop() {
      if (stopped) return;
      stopped = true;
      cancelAnimationFrame(raf);
      if (canvas.parentNode) canvas.parentNode.removeChild(canvas);
    }
    raf = requestAnimationFrame(frame);
    return stop;
  }

  // ===== 모달 열림/닫힘 애니메이션 (Modal Open/Close) =====
  // 모달이 열릴 때는 이미 CSS(@keyframes modalOverlayIn/modalContentIn)가
  // display:none → flex 전환 시 자동으로 재생돼 부드럽게 나타납니다. 반면 닫힐 때는
  // display:none으로 즉시 사라져 뚝 끊기는 느낌이 있었는데, 여기서는 사라지기 전에
  // 살짝 축소 + 페이드 아웃시킨 뒤 애니메이션이 끝나면 display:none을 적용합니다.
  //
  // ⚠️ 재사용 버그 주의: 닫힘 애니메이션은 180ms 동안 비동기로 진행되다가 끝나야
  // display:none이 실제로 적용됩니다. 그런데 "닫기 → (같은 모달을) 다시 열기"를
  // 그 180ms 안에 빠르게 연달아 하면(예: A선수 상세 닫고 바로 B선수 상세 열기),
  // 새로 연 모달이 화면에 나타난 직후 "이전 닫힘 애니메이션의 예약된 onComplete"가
  // 뒤늦게 실행되며 방금 새로 연 모달을 도로 display:none으로 꺼버리는 문제가 있었습니다.
  // 이를 막기 위해 모달마다 "애니메이션 토큰"을 두고, 열기/닫기를 시도할 때마다
  // 토큰을 새로 발급합니다. onComplete가 실행되는 시점에 토큰이 그새 바뀌어 있다면
  // (그사이 모달이 다시 열렸거나 또 닫혔다는 뜻이므로) 그 오래된 콜백은 아무 것도 하지
  // 않고 조용히 무시됩니다.
  let modalAnimSeq = 0;
  const modalAnimTokens = new WeakMap();

  // ===== 바텀시트 모드 (모바일 폭에서 상세 모달을 아래에서 올라오는 시트로) =====
  // SHEET_MODAL_IDS에 있는 모달은 폭 720px 이하에서 화면 아래에 붙는 시트가 되고,
  // 헤더(또는 맨 위 손잡이 영역)를 아래로 끌어 닫을 수 있습니다. 데스크톱 폭은 기존 가운데 모달 그대로입니다.
  const SHEET_MODAL_IDS = ['postponedMatchesModal', 'fullRecordModal', 'statModal', 'playerModal', 'squadPlayerModal',
    'otherTeamModal', 'archiveTeamModal', 'matchdayPopupModal', 'iosGuideModal', 'moreSheetModal',
    'disclaimerModal', 'newsPopupModal', 'noticeSheetModal'];
  function isSheetViewport() { return !!(window.matchMedia && window.matchMedia('(max-width: 720px)').matches); }
  function isSheetMode(modal) { return !!modal && modal.classList.contains('sheet-modal') && isSheetViewport(); }

  function showModalAnimated(modal) {
    if (!modal) return;
    suspendInstallBanner();
    modalAnimTokens.set(modal, ++modalAnimSeq);
    // 직전 닫힘 애니메이션이 남겨둔 인라인 opacity/transform이 있으면 지워서,
    // 다시 열릴 때 반투명하거나 살짝 작게 보이는 채로 시작하지 않게 합니다.
    modal.style.opacity = '';
    const content = modal.querySelector('.modal-content');
    if (content) { content.style.opacity = ''; content.style.transform = ''; content.style.animation = ''; content.style.transition = ''; }
    modal.style.display = 'flex';
  }

  function closeModalAnimated(modal, afterClose) {
    if (!modal || modal.style.display === 'none') return;
    const token = ++modalAnimSeq;
    modalAnimTokens.set(modal, token);
    const hide = () => {
      modal.style.display = 'none';
      // Restore focus after the accessibility observer removes inert from the background.
      if (afterClose) queueMicrotask(afterClose);
    };
    if (!window.anime || (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches)) {
      hide();
      return;
    }
    const content = modal.querySelector('.modal-content');
    const cleanup = () => {
      // 애니메이션이 도는 사이 이 모달이 다시 열렸다면(토큰이 바뀌었다면) 방금 새로
      // 연 내용을 숨기지 않도록 아무 것도 하지 않고 멈춥니다.
      if (modalAnimTokens.get(modal) !== token) return;
      hide();
      modal.style.opacity = '';
      if (content) { content.style.opacity = ''; content.style.transform = ''; }
    };
    const asSheet = !!content && isSheetMode(modal);
    window.anime.animate(modal, { opacity: [1, 0], duration: asSheet ? 220 : 180, ease: 'inQuad', onComplete: cleanup });
    if (content) {
      if (asSheet) {
        // 바텀시트: 드래그로 내려가 있던 위치(있다면)에서 이어서 아래로 내려갑니다.
        const m = /translateY\(([-\d.]+)px\)/.exec(content.style.transform || '');
        const from = m ? parseFloat(m[1]) : 0;
        window.anime.animate(content, { translateY: [from, Math.max(content.offsetHeight, 200)], duration: 220, ease: 'inQuad' });
      } else {
        window.anime.animate(content, { opacity: [1, 0], scale: [1, 0.94], duration: 180, ease: 'inQuad' });
      }
    }
  }


  // ===== 라인 차트 드로잉 애니메이션 (처음 화면에 스크롤되어 들어올 때만 재생) =====
  // 포인트 히스토리 / 우승 확률 추이처럼 stroke-dashoffset으로 선을 그려 보이는
  // 차트에서 공용으로 씁니다. svg.innerHTML은 데이터가 바뀔 때마다 비워지지만
  // <svg> 엘리먼트 자체는 재사용되므로, 거기 심어둔 dataset.animated 플래그로
  // "이 SVG로는 애니메이션 재생을 이미 예약했는지"를 판단해 재렌더링 시 애니메이션이
  // 중복 예약되지 않게 막습니다. 실제 재생 시점은 예약 즉시가 아니라 이 SVG가
  // 스크롤로 뷰포트에 들어오는 순간입니다(playWhenScrolledIntoView).
  // lines는 { path, dots, coords } 형태의 배열입니다.
  function animateHistoryLines(svg, lines) {
    if (!svg) return;
    const alreadyAnimated = svg.dataset.animated === '1';
    const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const shouldAnimate = !!window.anime && !alreadyAnimated && !reduceMotion;

    if (!shouldAnimate) {
      // reduced-motion이거나 anime.js가 없을 때도 "이미 처리했다"고 표시해 다음 호출에서
      // 불필요한 재계산 없이 즉시 최종 상태로만 그려지게 합니다.
      svg.dataset.animated = '1';
      return;
    }

    // 재생 전에는 선/점을 "다 그려지기 전" 상태로 고정해둡니다.
    lines.forEach(line => {
      const len = line.path.getTotalLength();
      line.path.style.strokeDasharray = len;
      line.path.style.strokeDashoffset = len;
      (line.dots || []).forEach(dot => { dot.style.opacity = '0'; });
    });
    svg.dataset.animated = '1';

    playWhenScrolledIntoView(svg, () => {
      lines.forEach((line, lineIndex) => {
        const len = line.path.getTotalLength();
        const lineDuration = 900;
        const lineDelay = lineIndex * 90; // 팀(라인)마다 살짝 시차를 둬서 순서대로 그려지게
        line.path.style.strokeDasharray = len;
        line.path.style.strokeDashoffset = len;
        window.anime.animate(line.path, {
          strokeDashoffset: [len, 0],
          duration: lineDuration,
          delay: lineDelay,
          ease: 'outQuad'
        });
        // 점(dot)은 선이 그 지점까지 그려진 시점에 맞춰 톡 나타나도록 딜레이를 계산
        (line.dots || []).forEach((dot, i) => {
          const progress = line.coords.length > 1 ? i / (line.coords.length - 1) : 1;
          dot.style.opacity = '0';
          window.anime.animate(dot, {
            opacity: [0, 1],
            duration: 220,
            delay: lineDelay + progress * lineDuration,
            ease: 'outQuad',
            // 애니메이션이 끝나면 인라인 opacity를 지워, 범례 클릭 시 .dimmed 클래스(CSS)가
            // 다시 opacity를 제어할 수 있게 합니다(인라인 스타일이 클래스보다 우선하므로).
            onComplete: () => { dot.style.opacity = ''; }
          });
        });
      });
    });
  }

  // ===== 이미지 로드 실패 대체 처리 (Image Fallback) =====
  function attachImageFallback() {
    document.querySelectorAll('img').forEach(img => {
      if (img.dataset.fallbackListenerAdded) return;
      img.dataset.fallbackListenerAdded = true;
      
      img.addEventListener('error', function() {
        if (this.dataset.fallbackApplied) return;
        this.dataset.fallbackApplied = true;

        let name = this.getAttribute('data-en-name') || this.alt || this.title || 'Team';
        let cleanName = name.replace(/\s+FC$/i, '').replace(/\s+Academy$/i, '').trim();
        let initials = cleanName.split(' ').map(w => w[0]).join('').substring(0, 3).toUpperCase();
        
        let size = '150x150';
        if (this.classList.contains('team-logo-sm')) {
            size = '40x40';
        } else if (this.classList.contains('team-logo')) {
            size = '50x50';
        }

        this.src = `https://placehold.co/${size}/033990/FFFFFF?text=${initials}`;
      });
    });
  }


  // ===== 접속 안내 팝업 (공식 사이트 아님 안내) =====
  const DISCLAIMER_KEY = 'nrfa-disclaimer-hide-until';
  const DISCLAIMER_HIDE_DAYS = 14;
  const HIDE_FOREVER = Number.MAX_SAFE_INTEGER; // '다시 보지 않기'

  // 두 체크박스(N일간 / 다시 보지 않기)는 둘 중 하나만 선택되게 합니다.
  function exclusiveDontShow(el) {
    if (!el.checked) return;
    const group = el.closest('.disclaimer-dontshow-group');
    if (!group) return;
    group.querySelectorAll('input[type=checkbox]').forEach(function(o) { if (o !== el) o.checked = false; });
  }
  function computeHideUntil(prefix, days) {
    const forever = document.getElementById(prefix + 'DontShowForever');
    if (forever && forever.checked) return HIDE_FOREVER;
    const d = document.getElementById(prefix + 'DontShow');
    if (d && d.checked) return Date.now() + days * 24 * 60 * 60 * 1000;
    return null;
  }

  function showDisclaimerIfNeeded() {
    const modal = document.getElementById('disclaimerModal');
    if (!modal) return false;
    try {
      const hideUntil = localStorage.getItem(DISCLAIMER_KEY);
      if (hideUntil && Date.now() < Number(hideUntil)) {
        return false; // 아직 숨김 기간이 지나지 않음
      }
    } catch (e) {}
    // 상단 배지에 치주물루 엠블럼 표시 (없으면 info 아이콘 유지)
    try {
      const crest = document.getElementById('dcCrest');
      const src = (typeof getTeamLogo === 'function') ? getTeamLogo('Chizumulu United FC') : '';
      if (crest && src) {
        crest.src = src;
        crest.style.display = '';
        const fb = crest.nextElementSibling;
        if (fb) fb.style.display = 'none';
      }
    } catch (e) {}
    showModalAnimated(modal);
    return true;
  }

  function closeDisclaimer() {
    const modal = document.getElementById('disclaimerModal');
    const hideUntil = computeHideUntil('disclaimer', DISCLAIMER_HIDE_DAYS);
    if (hideUntil !== null) {
      try { localStorage.setItem(DISCLAIMER_KEY, String(hideUntil)); } catch (e) {}
    }
    if (modal) closeModalAnimated(modal);
    scheduleAutomaticNotices();
  }

  // ===== 뉴스 안내 팝업 (치주물루 vs 마푸 경기 11/27(금) 일정 변경 안내 · 2026-11-17부터 7일간 노출) =====
  // 접속 안내 팝업이 뜬 경우엔 그게 닫힌 다음(closeDisclaimer 안에서 호출) 두 번째로 뜨고,
  // 접속 안내 팝업이 이미 숨김 기간이라 안 뜬 경우엔 진입 시 바로 뜹니다.
  const NEWS_POPUP_KEY = 'nrfa-news-popup-chizumulu-mafu-1127-hide-until';
  const NEWS_POPUP_HIDE_DAYS = 14;
  // 체크박스와 별개로, 11/17부터 7일간(11/23까지) 노출하고, 11/24 0시(KST)부터는 팝업 자체가 뜨지 않도록 하드 마감시각을 둡니다.
  const NEWS_POPUP_EXPIRES_AT = new Date('2026-11-24T00:00:00+09:00').getTime();

  function showNewsPopupIfNeeded() {
    const modal = document.getElementById('newsPopupModal');
    if (!modal) return false;
    if (Date.now() >= NEWS_POPUP_EXPIRES_AT) return false; // 경기일 지남 - 자동 종료
    try {
      const hideUntil = localStorage.getItem(NEWS_POPUP_KEY);
      if (hideUntil && Date.now() < Number(hideUntil)) {
        return false; // 아직 숨김 기간이 지나지 않음
      }
    } catch (e) {}
    // 일정 변경 팝업의 팀 로고 (경기일 팝업과 같은 getTeamLogo 사용)
    try {
      [['rsHomeLogo', 'Chizumulu United FC'], ['rsAwayLogo', 'Mafu Stars FC']].forEach(function(p) {
        const img = document.getElementById(p[0]);
        const src = (typeof getTeamLogo === 'function') ? getTeamLogo(p[1]) : '';
        if (img && src) { img.src = src; img.style.display = ''; }
        else if (img) { img.style.display = 'none'; }
      });
    } catch (e) {}
    showModalAnimated(modal);
    return true;
  }

  function closeNewsPopup(skipNext) {
    const modal = document.getElementById('newsPopupModal');
    const hideUntil = computeHideUntil('newsPopup', NEWS_POPUP_HIDE_DAYS);
    // An ordinary close acknowledges this specific news item; a new item uses a new key.
    try { localStorage.setItem(NEWS_POPUP_KEY, String(hideUntil === null ? HIDE_FOREVER : hideUntil)); } catch (e) {}
    if (modal) closeModalAnimated(modal);
    scheduleAutomaticNotices();
  }

  // ===== 경기일 팝업 (오늘 열리는 경기 안내 · 리그 + 컵대회) =====
  // 순서: 접속 안내 → 뉴스 → 경기일 팝업. 앞 팝업이 안 뜨면 진입 시 바로 뜹니다.
  // "오늘"은 리그 일정 카드의 "오늘" 배지와 같은 기준(킥오프의 KST 달력 날짜)입니다.
  // 오늘 경기가 없으면 뜨지 않고, 날짜가 바뀌면 그날의 경기로 자동 교체됩니다.
  // roundsData(종료)와 scheduledRounds(예정) 모두에서 찾으며, 연기(postponed)된 경기는 제외합니다.
  // 컵대회(cupTournaments)는 치주물루 경기만 담고, 목록에서는 컵 경기가 리그 경기보다 위에 옵니다.
  const MATCHDAY_POPUP_KEY = 'nrfa-matchday-popup-hide-date';
  // 컵대회는 이 팀이 홈/원정으로 포함된 경기만 오늘의 경기 팝업에 띄웁니다. (영문/한글 이름 모두 허용)
  const MATCHDAY_CUP_TEAM_EN = 'Chizumulu United FC';
  const MATCHDAY_CUP_TEAM_KO = '치주물루';
  function isMatchdayCupTeam(en, ko) {
    return en === MATCHDAY_CUP_TEAM_EN || String(ko || '').indexOf(MATCHDAY_CUP_TEAM_KO) !== -1;
  }

  // Popup relevance is derived only from confirmed league names and explicit winner links.
  function chitekoCupTeamKey(en, ko, teams) {
    const enKey = value => String(value || '').normalize('NFKC').toLowerCase().trim()
      .replace(/\s+fc\.?$/i, '').replace(/[^a-z0-9]/g, '');
    const koKey = value => String(value || '').normalize('NFKC').toLowerCase().trim()
      .replace(/\s+fc\.?$/i, '').replace(/\s+/g, '');
    const aliases = { visionacademy: 'visionsacademy', mafu: 'mafustars' };
    const raw = enKey(en), english = aliases[raw] || raw, korean = koKey(ko);
    if (!chitekoConfirmedCupSide(en)) return '';
    const found = teams.find(t => (english && enKey(t.nameEn) === english) ||
      (korean && koKey(t.nameKo) === korean));
    return found?.nameEn || '';
  }

  function chitekoConfirmedCupSide(name) {
    return typeof name === 'string' && !!name.trim() &&
      !/\/|\bwinner\b|\bqualifier\b|\btbd\b|\btbc\b|승자|미정/i.test(name);
  }

  function classifyChitekoCupMatches(cup, teams) {
    const matches = (cup.rounds || []).flatMap(r => r?.matches || []).filter(Boolean);
    const club = 'Chizumulu United FC';
    const key = (m, side) => chitekoCupTeamKey(m[side], m[side + 'Ko'], teams);
    const own = m => ['home','away'].find(side => key(m, side) === club);
    const ranks = new Map(matches.map(m => [m, own(m) ? 0 :
      (key(m,'home') || key(m,'away')) ? 2 : 3]));
    const byId = new Map(), ambiguous = new Set(), next = new Map();
    for (const m of matches) {
      if (!m.id) continue;
      if (byId.has(m.id)) ambiguous.add(m.id);
      byId.set(m.id, m);
    }
    for (const id of ambiguous) byId.delete(id);
    for (const m of matches) for (const side of ['home','away']) {
      const id = m[side + 'WinnerOf'];
      if (!byId.has(id)) continue;
      if (!next.has(id)) next.set(id, []);
      next.get(id).push({m,side});
    }
    const elevate = m => ranks.set(m, Math.min(ranks.get(m), 1));
    const marked = new Set();
    function feeder(id) {
      const m = byId.get(id);
      if (!m || marked.has(m)) return;
      marked.add(m); elevate(m);
      feeder(m.homeWinnerOf); feeder(m.awayWinnerOf);
    }
    function walk(m, side, visited) {
      if (visited.has(m) || m.cancelled || m.canceled) return;
      visited.add(m);
      const winner = cupWinnerSide(m);
      if (winner && winner !== side) return;
      // A fixed different team in a later slot is not a possible Chizumulu path.
      if (chitekoConfirmedCupSide(m[side]) && key(m,side) !== club) return;
      if (!m.id || byId.get(m.id) !== m) return;
      const links = next.get(m.id) || [];
      if (links.length !== 1) return; // no inferred or ambiguous bracket edges
      const target = links[0], other = target.side === 'home' ? 'away' : 'home';
      if (target.m.cancelled || target.m.canceled ||
          (chitekoConfirmedCupSide(target.m[target.side]) && key(target.m,target.side) !== club)) return;
      elevate(target.m);
      feeder(target.m[other + 'WinnerOf']);
      walk(target.m, target.side, visited);
    }
    for (const m of matches) {
      const side = own(m);
      if (!side) continue;
      // The other side of an already announced club fixture can also have a feeder.
      feeder(m[(side === 'home' ? 'away' : 'home') + 'WinnerOf']);
      walk(m, side, new Set());
    }
    return ranks;
  }

  function selectChitekoPopupRows(rows) {
    const club = rows.filter(m => m.club);
    const related = rows.filter(m => !m.club && m.cupPriority === 1);
    const leagueCup = rows.filter(m => !m.club && m.cupPriority === 2).slice(0, 3);
    const league = rows.filter(m => !m.club && m.cupPriority == null);
    return [...club, ...related, ...leagueCup, ...league];
  }

  function kstDateKey(ms) {
    return new Date(ms + KST_OFFSET_MS).toISOString().slice(0, 10);
  }

  function collectTodayMatches() {
    return collectMatchesOnKstDate(kstDateKey(Date.now()));
  }

  function collectMatchesOnKstDate(dateKey, scoreboard = false) {
    const seen = new Set();
    const out = [];
    [typeof roundsData !== 'undefined' ? roundsData : null,
     typeof scheduledRounds !== 'undefined' ? scheduledRounds : null].forEach(function(src) {
      if (!src) return;
      Object.keys(src).forEach(function(key) {
        (src[key] || []).forEach(function(m) {
          if (!m || m.byeKo || m.byeEn) return;
          const hasScore = typeof m.homeScore === 'number' && typeof m.awayScore === 'number';
          if ((m.postponed && !hasScore) || (scoreboard && (m.cancelled || m.canceled))) return;
          const ms = kickoffUTCMillis(m.kickoffDate, m.kickoffTime);
          if (ms ? kstDateKey(ms) !== dateKey : !scoreboard || m.kickoffDate !== dateKey) return;
          const id = m.homeEn + '|' + m.awayEn + '|' + m.kickoffDate;
          if (seen.has(id)) return;
          seen.add(id);
          out.push({ m: m, ms: ms, pos: roundKeyPos(key), matchPath:m.fixtureId?leagueFixturePath(m.homeEn,m.awayEn,m.fixtureId):'' });
        });
      });
    });
    // 컵대회 오늘 경기: 홈/원정 팀이 모두 정해진 경기만, 날짜(date)가 오늘(KST)인 것을 담습니다.
    // 음벨와컵의 날짜가 있는 예정 경기의 미제공 시간은 표시용 15:00 CAT (22:00 KST).
    try {
      const cups = typeof getCups === 'function' ? (scoreboard ? getCups() : getDisplayCups()) : [];
      cups.forEach(function(cup) {
        const priorities = scoreboard ? classifyChitekoCupMatches(cup, typeof leagueData !== 'undefined' ? leagueData : []) : null;
        (Array.isArray(cup.rounds) ? cup.rounds : []).forEach(function(r) {
          ((r && r.matches) || []).forEach(function(cm) {
            if (!cm || !cm.home || !cm.away || !cm.date) return;
            if (scoreboard && [cm.home,cm.away].some(name=>!chitekoConfirmedCupSide(name))) return;
            if (!scoreboard && !isMatchdayCupTeam(cm.home, cm.homeKo) && !isMatchdayCupTeam(cm.away, cm.awayKo)) return;
            const hasScore = typeof cm.homeScore === 'number' && typeof cm.awayScore === 'number';
            if ((cm.postponed && !hasScore) || (scoreboard && (cm.cancelled || cm.canceled))) return;
            const displayTime = mmbelwaDisplayKickoff(cup.id, cm);
            const ms = kickoffUTCMillis(cm.date, displayTime);
            if ((ms ? kstDateKey(ms) : cm.date) !== dateKey) return;
            const id = 'cup|' + cup.id + '|' + cm.home + '|' + cm.away + '|' + cm.date;
            if (seen.has(id)) return;
            seen.add(id);
            const koOf = function(en, ko) {
              if (ko) return ko;
              const t = (typeof leagueData !== 'undefined' ? leagueData : []).find(function(x) { return x.nameEn === en; });
              return (t && t.nameKo) || en;
            };
            out.push({
              m: {
                homeEn: cm.home, homeKo: koOf(cm.home, cm.homeKo),
                awayEn: cm.away, awayKo: koOf(cm.away, cm.awayKo),
                kickoffDate: cm.date, kickoffTime: displayTime,
                homeScore: cm.homeScore, awayScore: cm.awayScore,
                winnerSide: cm.winnerSide, forfeit: cm.forfeit, pso: cm.pso
              },
              ms: ms || 0,
              pos: 0,
              cupPriority: priorities?.get(cm),
              matchPath: chitekoConfirmedCupSide(cm.home)&&chitekoConfirmedCupSide(cm.away) ? cupMatchCenterPath(cup,r,cm) : '',
              cup: {
                compKo: cup.chipKo || cup.nameKo || '컵대회',
                compEn: String(cup.chipEn || cup.nameEn || 'Cup').replace(/^Presidential\s+/i, ''),
                roundKo: String(r.labelKo || r.labelEn || '').replace(/\s*\(.*\)/, ''),
                roundEn: String(r.labelEn || r.labelKo || '').replace(/\s*\(.*\)/, '')
              }
            });
          });
        });
      });
    } catch (e) {}
    // 치테코 스코어보드에는 확정된 구단 친선전도 포함합니다. 공식전 집계/알림에는 영향 없음.
    if (scoreboard) for (const fm of clubFriendlyResults()) {
      if (!fm.home || !fm.away || !fm.date || fm.cancelled || fm.canceled ||
          fm.homeScore < 0 || fm.awayScore < 0) continue;
      const ms = kickoffUTCMillis(fm.date, fm.time);
      if ((ms ? kstDateKey(ms) : fm.date) !== dateKey) continue;
      const id = 'friendly|' + (fm.id || [fm.home, fm.away, fm.date, fm.time].join('|'));
      if (seen.has(id)) continue;
      seen.add(id);
      out.push({
        m: {
          homeEn: fm.home, homeKo: fm.homeKo || fm.home,
          awayEn: fm.away, awayKo: fm.awayKo || fm.away,
          kickoffDate: fm.date, kickoffTime: fm.time,
          homeScore: fm.homeScore, awayScore: fm.awayScore
        },
        ms: ms || 0, pos: 0, friendly: true, matchPath:fm.id?'friendly/match/'+encodeURIComponent(fm.id):''
      });
    }
    // 컵 경기가 리그 경기보다 위, 같은 종류끼리는 우리 경기 먼저, 그다음 킥오프 순
    out.sort(function(a, b) {
      const ac = a.cup ? 0 : 1, bc = b.cup ? 0 : 1;
      if (ac !== bc) return ac - bc;
      const am = isMyTeamName(a.m.homeEn, a.m.homeKo) || isMyTeamName(a.m.awayEn, a.m.awayKo) ? 0 : 1;
      const bm = isMyTeamName(b.m.homeEn, b.m.homeKo) || isMyTeamName(b.m.awayEn, b.m.awayKo) ? 0 : 1;
      return (am - bm) || (a.ms - b.ms);
    });
    return out;
  }

  function matchdayTeamHtml(nameEn, nameKo, side) {
    const logo = getTeamLogo(nameEn);
    const img = logo ? `<img src="${escapeHtml(logo)}" alt="" loading="lazy" onerror="this.style.display='none'">` : '';
    const label = `<span class="lbl" data-en="${escapeHtml(nameEn)}" data-ko="${escapeHtml(nameKo)}">${escapeHtml(isKorean ? nameKo : nameEn)}</span>`;
    return `<div class="matchday-popup-team is-${side}">${side === 'home' ? label + img : img + label}</div>`;
  }

  // Explicit opt-in only; no production flag is shipped in this PR.
  let chitekoPublicFeed=null, chitekoPublicLoader=null, chitekoPublicRequest=null;
  function publicChitekoEnabled() { return window.UTD_CHITEKO_PUBLIC_FEED_ENABLED===true; }
  let chitekoPublicModule=null;
  function loadChitekoPublicModule() {
    if (!chitekoPublicModule) {
      const version=ASSET_VERSIONS.chitekoNews||ASSET_VERSIONS.app||'preview';
      chitekoPublicModule=import('./chiteko-public-feed.js?v='+encodeURIComponent(version)).catch(error=>{
        chitekoPublicModule=null;
        throw error;
      });
    }
    return chitekoPublicModule;
  }
  // Project round keys to the same public weeks as the match centre. Keep the
  // verified feed, publication IDs, manual columns and cup rounds untouched.
  function chitekoDisplayFeed(feed) {
    if (!feed) return feed;
    function articleForDisplay(article) {
      if (article.competition !== 'league' || article.type === 'column' || !article.id.startsWith('league:')) return article;
      const weekly = article.id.match(/^league:weekly-report-round(\d+)$/);
      function localize(copy, ko) {
        // The headline engine also emits "치주물루, N라운드 몰수 …".
        const pattern = ko ? /((?:NRFA )?리그 원\s+|지난\s+(?=\d+라운드 대결)|^치주물루,\s+|^)(\d+)라운드/g : /((?:NRFA )?League One\s+|^)round\s+(\d+)\b/gi;
        function label(text) {
          const explicit = text.replace(pattern, (raw, prefix, n) => {
            if ((!prefix || prefix.startsWith('치주물루,')) && weekly?.[1] !== n) return raw;
            return prefix + (ko ? weekLabelKo(+n) : weekLabelEn(+n));
          });
          // Native league prose can list several weeks without repeating
          // the competition name. Leave cup and mixed sentences alone.
          if (!ko) return explicit;
          return explicit.replace(/[^.!?。！？\n]+/g, sentence => {
            if (/컵|플레이오프|토너먼트|지역 예선|cup\b/i.test(sentence)) return sentence;
            return sentence.replace(/(?<!\d)([1-9]\d?)라운드/g, (raw, n) =>
              +n <= 30 ? weekLabelKo(+n) : raw);
          });
        }
        return {...copy, title:label(copy.title), subtitle:label(copy.subtitle), paragraphs:copy.paragraphs.map(label)};
      }
      return {...article, ko:localize(article.ko,true), en:localize(article.en,false)};
    }
    return {...feed, articles:feed.articles.map(articleForDisplay), archive:feed.archive.map(articleForDisplay)};
  }
  async function ensurePublicChitekoFeed() {
    if (!publicChitekoEnabled() || window.UTD_CHITEKO_NEWS_FEED) return;
    if (!chitekoPublicRequest) {
      chitekoPublicRequest=(async()=>{
        try {
          if (!chitekoPublicLoader) {
            const {createPublicFeedLoader}=await loadChitekoPublicModule();
            chitekoPublicLoader=createPublicFeedLoader();
          }
          chitekoPublicFeed=chitekoDisplayFeed(await chitekoPublicLoader.get());
        } catch {chitekoPublicFeed=null;}
        syncChitekoNavigation();
        refreshDesktopPlayerNews();
        refreshCoachProfileNews();
        if (currentView === 'report' && isKorean && typeof latestReportReadyRoundKey === 'function' &&
            publishedChitekoWeeklyReport(latestReportReadyRoundKey())) {
          renderRoundResultReport();
        }
      })().finally(()=>{chitekoPublicRequest=null;});
    }
    return chitekoPublicRequest;
  }
  function readChitekoFeed() {
    const feed = window.UTD_CHITEKO_NEWS_FEED || (publicChitekoEnabled()?chitekoPublicFeed:null);
    return typeof feed?.revision === 'string' && /^[a-zA-Z0-9._:-]{1,128}$/.test(feed.revision) &&
      Array.isArray(feed.articles) && Array.isArray(feed.archive) ? feed : null;
  }

  function publishedChitekoWeeklyReport(roundKey) {
    if (!roundKey || !publicChitekoEnabled() || !chitekoPublicFeed) return null;
    const id = 'league:weekly-report-' + roundKey;
    return chitekoPublicFeed.archive.find(a => a.id === id && a.hybridCopy === true) || null;
  }

  let chitekoNewTimer=null,chitekoNewSync=0;
  async function syncChitekoNewBadge(feed) {
    const sync=++chitekoNewSync;
    clearTimeout(chitekoNewTimer);chitekoNewTimer=null;
    let latest=0;
    if(feed&&!feed.preview){
      const news=await loadChitekoPublicModule().catch(()=>null);
      if(sync!==chitekoNewSync)return;
      if(news){
        const now=Date.now();
        for(const article of [...feed.articles,...feed.archive]){
          latest=Math.max(latest,news.newBadgeUntil(article,false,now));
        }
      }
    }
    for(const button of document.querySelectorAll('#viewReportBtn,#moreSheetModal [data-view="report"]')){
      let badge=button.querySelector('.ctn-nav-new');
      if(latest&&!badge){badge=document.createElement('span');badge.className='ctn-nav-new';badge.textContent='NEW';button.append(badge);}
      else if(!latest&&badge)badge.remove();
    }
    if(latest)chitekoNewTimer=setTimeout(()=>void syncChitekoNewBadge(readChitekoFeed()),Math.max(0,latest-Date.now()));
  }
  function syncChitekoNavigation() {
    const button = document.getElementById('viewReportBtn');
    const feed=readChitekoFeed();
    void syncChitekoNewBadge(feed);
    const news = !!feed || publicChitekoEnabled();
    const labels = news ? ['치테코 뉴스', 'Chiteko News'] : ['주차별 리포트', 'Weekly Report'];
    if (!button || button.dataset.ko === labels[0]) return;
    [button.dataset.ko,button.dataset.en] = labels;
    for (const label of document.querySelectorAll('#viewReportBtn .lbl,#moreSheetModal [data-view="report"] .lbl')) {
      const short = label.classList.contains('view-toggle-label-short');
      [label.dataset.ko,label.dataset.en] = !news && short ? ['리포트','Report'] : labels;
      label.textContent = isKorean ? label.dataset.ko : label.dataset.en;
    }
  }

  function loadChitekoHub() {
    if (!chitekoModule) {
      const version = ASSET_VERSIONS.chitekoNews || ASSET_VERSIONS.app || 'preview';
      const query = '?v='+encodeURIComponent(version);
      const retry = chitekoLoadAttempt ? '&retry='+chitekoLoadAttempt : '';
      const pending = Promise.all([
        import('./chiteko-news-hub.js'+query+retry),
        loadOptionalAsset('./chiteko-news-popup.css'+query,null,true,4000)
      ]).then(([module])=>module);
      chitekoModule=pending;
      pending.catch(()=>resetChitekoHubLoad(pending));
    }
    return chitekoModule;
  }

  function resetChitekoHubLoad(pending) {
    if (pending && chitekoModule===pending) {
      chitekoModule=null;
      chitekoLoadAttempt++;
    }
  }

  function chitekoReportLanguage() {
    const selected=new URLSearchParams(location.search).get('lang')?.toLowerCase();
    return selected==='ny'||selected==='chichewa'?'ny':isKorean?'ko':'en';
  }

  function restoreStandaloneReport() {
    if(!chitekoReportActive)return;
    const report=document.getElementById('reportView');
    document.getElementById('chitekoNewsView').after(report);
    chitekoReportActive=false;
  }

  async function prepareChitekoHub({articleId,tab='news',preserve=false}={}) {
    const articleRoute=typeof articleId==='string';
    const request = ++chitekoNavigation;
    const origin = location.hash;
    const fromArchive = archiveMode;
    if (publicChitekoEnabled()) await ensurePublicChitekoFeed();
    if (request!==chitekoNavigation || origin!==location.hash || archiveMode!==fromArchive) return null;
    const getFeed=()=>readChitekoFeed(articleRoute)||(articleRoute?emptyChitekoFeed:null);
    const feed=getFeed();
    if (!feed) return null;
    const isCurrent = () => request===chitekoNavigation && origin===location.hash &&
      archiveMode===fromArchive && feed===getFeed();
    let timer,hubLoad;
    try {
      const timeout = new Promise((_,reject)=>{
        timer=setTimeout(()=>reject(Error('Chiteko hub load timed out')),4500);
      });
      hubLoad=loadChitekoHub();
      const {createChitekoNewsHub} = await Promise.race([hubLoad,timeout]);
      if (!isCurrent()) return null;
      const root = document.getElementById('chitekoNewsView');
      if (!chitekoHub) chitekoHub=createChitekoNewsHub(root,{onTab:key=>{
        if(key!=='report'&&!readChitekoFeed()){openChitekoNews();return;}
        showView(key==='report'?'newsReport':'news');
        chitekoHub.focusTab();
      },onArticleChange:()=>syncChitekoArticlePath()});
      return () => {
        if (!isCurrent()) return false;
        const now=Date.now();
        let matchday={date:kstDateKey(now),matches:[]};
        try { matchday=collectChitekoPopupMatchday(now,false); } catch {}
        chitekoHub.enter({feed,language:isKorean?'ko':'en',articleId,preserve,articleOnly:articleRoute&&feed===emptyChitekoFeed,matchday});
        failedChitekoPath=null;
        showView(tab==='report'?'newsReport':'news');
        chitekoHub.focus();
        return true;
      };
    } catch {
      // A timed-out dynamic import must not poison the next explicit attempt.
      resetChitekoHubLoad(hubLoad);
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  function showChitekoLoadFailure({articleId}={}) {
    restoreStandaloneReport();
    failedChitekoPath=typeof articleId==='string'
      ? 'news/article'+(articleId?'/'+encodeURIComponent(articleId):'') : 'news';
    // Never expose the previous feed when the publication is unavailable or invalid.
    chitekoHub=null;
    const root=document.getElementById('chitekoNewsView');
    const card=document.createElement('div');
    card.id='chitekoNewsLoadError';
    card.className='ti-card';
    const message=document.createElement('p');
    message.className='report-empty lbl';
    message.setAttribute('role','status');
    message.dataset.ko='치테코 뉴스를 불러오지 못했어요.';
    message.dataset.en='Could not load Chiteko News.';
    message.textContent=isKorean?message.dataset.ko:message.dataset.en;
    const retry=document.createElement('button');
    retry.type='button';
    retry.className='rmd-act-btn lbl';
    retry.dataset.ko='다시 시도';
    retry.dataset.en='Retry';
    retry.textContent=isKorean?retry.dataset.ko:retry.dataset.en;
    retry.onclick=()=>{
      retry.disabled=true;
      void openChitekoNews({articleId});
    };
    card.append(message,retry);
    root.replaceChildren(card);
    showView('news');
    retry.focus({preventScroll:true});
  }

  function openChitekoNews({articleId}={}) {
    syncChitekoNavigation();
    const pending=prepareChitekoHub({articleId});
    const request=chitekoNavigation,origin=location.hash;
    return pending.then(handoff=>{
      if (handoff?.()) return;
      if (request===chitekoNavigation && origin===location.hash) showChitekoLoadFailure({articleId});
    });
  }

  function openReportOrChitekoNews() {
    syncChitekoNavigation();
    // A disabled legacy report control is not a news entry; explicit news controls never fall back.
    if (!readChitekoFeed() && !publicChitekoEnabled()) return showView('report');
    return openChitekoNews();
  }

  // Use canonical fixture identities, not free-text guesses, for every news link.
  function resolveChitekoArticleMatch(story) {
    if (!story || !['league','faCup2627','mmbelwaCup','friendly'].includes(story.competition)) return null;
    const norm = s => String(s || '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
    const teams = (Array.isArray(story.teams) ? story.teams : []).map(norm);
    const pair = (a,b) => teams.length===2 && norm(a)!==norm(b) && teams.includes(norm(a)) && teams.includes(norm(b));
    const date = typeof story.eventDate==='string' ? story.eventDate.slice(0,10) : '';
    const explicit = [story.fixtureId,story.matchId,story.id].filter(id=>typeof id==='string');
    let rows = [];
    if (story.competition==='league') {
      rows = allRoundKeysIncludingScheduled().flatMap(roundKey=>buildRoundMatches(roundKey)
        .filter(m=>!m.isBye&&!m.movedToWeek&&m.fixtureId)
        .map(m=>({id:m.fixtureId,home:m.homeEn,away:m.awayEn,homeKo:m.homeKo,awayKo:m.awayKo,date:m.kickoffDate,path:leagueFixturePath(m.homeEn,m.awayEn,m.fixtureId),score:[m.homeScore,m.awayScore],cancelled:m.cancelled||m.canceled})));
    } else if (story.competition==='friendly') {
      rows = clubFriendlyResults().filter(m=>m.id).map(m=>({id:m.id,home:m.home,away:m.away,homeKo:m.homeKo,awayKo:m.awayKo,date:m.date,path:'friendly/match/'+encodeURIComponent(m.id),score:[m.homeScore,m.awayScore],cancelled:m.cancelled||m.canceled}));
    } else {
      const cup=getDisplayCups().find(c=>c.id===story.competition);
      if (cup) rows=(cup.rounds||[]).flatMap(r=>(r.matches||[]).map(m=>({id:m.id||m.fixtureId,home:m.home,away:m.away,homeKo:m.homeKo,awayKo:m.awayKo,date:m.date,path:cupMatchCenterPath(cup,r,m),score:[m.homeScore,m.awayScore],cancelled:m.cancelled||m.canceled})));
    }
    rows=rows.filter(m=>!m.cancelled&&chitekoConfirmedCupSide(m.home)&&chitekoConfirmedCupSide(m.away));
    const byId=rows.filter(m=>m.id&&explicit.some(id=>id===m.id||id===story.competition+':'+m.id));
    const found=byId.length?byId:/^\d{4}-\d{2}-\d{2}$/.test(date)?rows.filter(m=>m.date===date&&pair(m.home,m.away)):[];
    return found.length===1 ? {...found[0],href:'#/'+found[0].path} : null;
  }
  window.UTDResolveNewsMatch=resolveChitekoArticleMatch;
  // Normal clicks use existing in-app navigation so Back restores the prior view.
  // Modified clicks retain the native anchor behavior (copy URL / open new tab).
  window.UTDOpenContentLink = function(href) {
    const path=String(href||'').replace(/^#\/?/,'');
    if (path==='coach/mcfallen-mafuta') {openCoachProfile();return true;}
    const parts=path.split('/').map(p=>{try{return decodeURIComponent(p);}catch{return p;}});
    if (parts[0]==='match') {
      const m=findLinkedFixture(parts.slice(1));
      if(m){openLinkedFixture(m);return true;}
    } else if(parts[0]==='friendly'&&parts[1]==='match') {
      const m=clubFriendlyResults().find(m=>m.id===parts[2]);
      if(m){openFriendlyLinkedFixture(m);return true;}
    } else if(parts[0]==='cup'&&parts[2]==='match') {
      const cup=getDisplayCups().find(c=>c.id===parts[1]);
      if(cup){
        const hits=(cup.rounds||[]).flatMap(r=>(r.matches||[]).filter(m=>cupMatchCenterPath(cup,r,m)===path).map(m=>({m,r})));
        if(hits.length===1){openCupLinkedFixture(cup,hits[0].r,hits[0].m);return true;}
      }
    }
    return false;
  };
  window.UTDOpenNewsArticleContentLink = async function(href,articleId) {
    // Popup article fallback: put the article in history before leaving it.
    if (currentView!=='news' && articleId) {
      const pending=prepareChitekoHub({articleId});
      const request=chitekoNavigation, origin=location.hash;
      const enter=await pending.catch(()=>null);
      // A newer view or URL supersedes this popup, even if the hub failed.
      if(request!==chitekoNavigation || origin!==location.hash) return;
      try {
        if(enter?.()) {
          const articleRequest=chitekoNavigation;
          await Promise.resolve();
          if(articleRequest!==chitekoNavigation) return;
        }
      } catch {}
    }
    if(!window.UTDOpenContentLink(href))location.hash=href;
  };
  function chitekoMatchdayRows(list, liveMatches = []) {
    const leagueLabel = it => [wkKo(it.pos), wkEn(it.pos, 'Week', ' ')];
    return list.map(it => {
      const m = it.m, label = it.friendly ? ['친선경기','Friendly'] : it.cup ? [[it.cup.compKo,it.cup.roundKo].filter(Boolean).join(' · '),[it.cup.compEn,it.cup.roundEn].filter(Boolean).join(' · ')] : leagueLabel(it);
      const hasScore = [m.homeScore,m.awayScore].every(x=>Number.isInteger(x)&&x>=0);
      const live = !it.cup && !it.friendly && !hasScore && !m.winnerSide && !m.forfeit &&
        liveMatches.find(row=>(row.homeEn===m.homeEn&&row.awayEn===m.awayEn) || (row.homeEn===m.awayEn&&row.awayEn===m.homeEn));
      const liveScore = live && (live.homeEn===m.homeEn ? [live.hs,live.as] : [live.as,live.hs]);
      const kst = it.ms ? new Date(it.ms + KST_OFFSET_MS) : null;
      const kt = kst ? String(kst.getUTCHours()).padStart(2,'0')+':'+String(kst.getUTCMinutes()).padStart(2,'0') : '';
      const cat = m.kickoffTime || '';
      return {homeEn:m.homeEn,homeKo:m.homeKo,awayEn:m.awayEn,awayKo:m.awayKo,
        homeCrest:it.cup||it.friendly?cupLogoSrc(m.homeEn):getTeamLogo(m.homeEn),awayCrest:it.cup||it.friendly?cupLogoSrc(m.awayEn):getTeamLogo(m.awayEn),
        club:it.cupPriority===0||isMyTeamName(m.homeEn,m.homeKo)||isMyTeamName(m.awayEn,m.awayKo),
        cupPriority:it.cupPriority,
        matchHref:it.matchPath&&(it.friendly||!it.cup||isMyTeamName(m.homeEn,m.homeKo)||isMyTeamName(m.awayEn,m.awayKo))?'#/'+it.matchPath:'',
        labelKo:label[0],labelEn:label[1],timeKo:cat&&kt?kt+' KST ('+cat+' CAT)':'시간 미정',
        timeEn:cat?cat+' CAT':'Time TBD',score:hasScore?[m.homeScore,m.awayScore]:liveScore||null,live:!!live&&!live.ended,
        winnerSide:m.winnerSide||null,forfeit:!!m.forfeit,pso:m.pso||null};
    });
  }

  function collectChitekoPopupMatchday(now, popupOnly = true) {
    const date = kstDateKey(now);
    const yesterday = kstDateKey(now - 86400000);
    const finished = m => !!(m.score || m.winnerSide);
    const results = chitekoMatchdayRows(collectMatchesOnKstDate(yesterday, true))
      .filter(finished).sort((a,b) => Number(b.club) - Number(a.club));
    const matches = chitekoMatchdayRows(collectMatchesOnKstDate(date, true),getMiniLiveMatches());
    return {date,yesterday,results:popupOnly?selectChitekoPopupRows(results):results,
      matches:popupOnly?selectChitekoPopupRows(matches):matches};
  }

  function chitekoNoticeSuppressed() {
    return /^#\/news\/article(?:\/|$)/.test(location.hash) ||
      (publicChitekoEnabled() && (/^#\/news(?:\/|$)/.test(location.hash) || currentView==='news' || chitekoReportActive));
  }
  function showMatchdayOrChitekoNotice() {
    if (chitekoNoticeSuppressed()) return false;
    if (publicChitekoEnabled()&&!window.UTD_CHITEKO_NEWS_FEED) {
      return ensurePublicChitekoFeed().then(()=> chitekoNoticeSuppressed()?false:showReadyChitekoNotice());
    }
    return showReadyChitekoNotice();
  }
  function chitekoNewsHidden(module) {
    try { return module.isNewsHidden(window.localStorage); } catch { return false; }
  }
  function showReadyChitekoNotice() {
    if (chitekoNoticeSuppressed()) return false;
    const feed = readChitekoFeed();
    if (!feed) return showMatchdayPopupIfNeeded();
    syncChitekoNavigation();
    const now=Date.now();
    const matchday=collectChitekoPopupMatchday(now);
    const today=matchday.date;
    const getHidden = key => { try { return localStorage.getItem(key); } catch { return null; } };
    const until=Number(getHidden('nrfa-chiteko-news-hidden-until-v1'));
    if(Number.isSafeInteger(until)&&until>now&&until<=now+168*3600000)return false;
    const hasMatches=!!(matchday.matches.length||matchday.results.length);
    if (!hasMatches&&(feed.preview===true||!feed.articles.length&&!feed.archive.length)) return false;
    const retry = () => {
      if (chitekoNoticeSuppressed()) return false;
      completedAutomaticNotices.delete('matchday');
      enqueueAutomaticNotice('matchday',30,250,showMatchdayOrChitekoNotice);
      return false;
    };
    const fallback = () => chitekoNoticeSuppressed() ? false : (automaticModalBusy() || document.hidden ? retry() : showMatchdayPopupIfNeeded());
    return (async () => {
      let popup=null, timer;
      try {
        const version=ASSET_VERSIONS.chitekoNews || ASSET_VERSIONS.app;
        const url='./chiteko-news-popup.js'+(version?'?v='+encodeURIComponent(version):'');
        const timeout=new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Chiteko notice load timed out')),4000);});
        const mod=await Promise.race([import(url),timeout]);
        if (chitekoNoticeSuppressed()) return false;
        if (automaticModalBusy() || document.hidden) return retry();
        if (kstDateKey(Date.now())!==today) return retry();
        if (chitekoNewsHidden(mod)||!hasMatches&&!mod.freshPopupStories(feed.articles,feed.archive,feed.preview).length) return false;
        popup=mod.createChitekoNewsPopup({
          automatic:true,articles:feed.articles,archive:feed.archive,language:isKorean?'ko':'en',
          crestByTeam:feed.crestByTeam||{},preview:feed.preview===true,
          teamNames: Object.entries(buildShortNameToTeamMap()).map(([shortKo, team]) => ({
            ko:team.nameKo,en:team.nameEn,shortKo,shortEn:team.nameEn.split(' ')[0]
          })),
          matchday,
          onNavigate:({id})=>prepareChitekoHub({articleId:id}),
          canOpen:()=>!chitekoNoticeSuppressed()&&!automaticModalBusy()&&!document.hidden&&kstDateKey(Date.now())===today&&!chitekoNewsHidden(mod),
          onSnooze:until=>{
            if(feed.preview!==true)try{localStorage.setItem(mod.NEWS_HIDDEN_KEY,String(until));}catch{}
          },
          onClose:()=>{
            popup.destroy();
            scheduleAutomaticNotices(0);
          }
        });
        const opened=await Promise.race([popup.open(),timeout]);
        if (!opened) {
          popup.destroy();
          return kstDateKey(Date.now())!==today||automaticModalBusy()||document.hidden ? retry() : false;
        }
        return true;
      } catch(error) {
        if(popup)popup.destroy();
        console.warn('Chiteko notice fallback:',error);
        return fallback();
      } finally {clearTimeout(timer);}
    })();
  }

  function showMatchdayPopupIfNeeded() {
    const modal = document.getElementById('matchdayPopupModal');
    if (!modal) return false;
    try {
      if (localStorage.getItem(MATCHDAY_POPUP_KEY) === kstDateKey(Date.now())) return false;
    } catch (e) {}
    let list;
    try { list = collectTodayMatches(); } catch (e) { return false; }
    if (!list.length) return false;

    const kd = new Date(Date.now() + KST_OFFSET_MS);
    const dateKo = `${kd.getUTCMonth() + 1}월 ${kd.getUTCDate()}일 (${WEEKDAY_KO[kd.getUTCDay()]})`;
    const dateEn = new Date(Date.UTC(kd.getUTCFullYear(), kd.getUTCMonth(), kd.getUTCDate()))
      .toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });
    const subKo = `${dateKo} · 오늘 ${list.length}경기가 열려요`;
    const subEn = `${dateEn} · ${list.length} ${list.length === 1 ? 'match' : 'matches'} today`;
    const sub = document.getElementById('matchdayPopupSub');
    sub.className = 'matchday-popup-sub lbl';
    sub.setAttribute('data-ko', subKo);
    sub.setAttribute('data-en', subEn);
    sub.textContent = isKorean ? subKo : subEn;

    document.getElementById('matchdayPopupList').innerHTML = list.map(function(it) {
      const m = it.m;
      const mine = isMyTeamName(m.homeEn, m.homeKo) || isMyTeamName(m.awayEn, m.awayKo);
      let timeKo, timeEn;
      if (it.cup && !m.kickoffTime) {
        timeKo = '시간 미정'; timeEn = 'Time TBD';
      } else {
        const kst = new Date(it.ms + KST_OFFSET_MS);
        const kstTime = String(kst.getUTCHours()).padStart(2, '0') + ':' + String(kst.getUTCMinutes()).padStart(2, '0');
        timeKo = `${kstTime} KST (${m.kickoffTime} CAT)`;
        timeEn = `${m.kickoffTime} CAT`;
      }
      // 리그: "N주차 · 시간" / 컵: "대회 · 라운드 · 시간"
      const wkKoTxt = it.cup ? [it.cup.compKo, it.cup.roundKo].filter(Boolean).join(' · ') : wkKo(it.pos);
      const wkEnTxt = it.cup ? [it.cup.compEn, it.cup.roundEn].filter(Boolean).join(' · ') : wkEn(it.pos, 'Week', ' ');
      const metaKo = `${wkKoTxt} · ${timeKo}`, metaEn = `${wkEnTxt} · ${timeEn}`;
      const hasScore = typeof m.homeScore === 'number' && typeof m.awayScore === 'number';
      const mid = hasScore
        ? `<div class="matchday-popup-vs is-score">${m.homeScore} : ${m.awayScore}</div>`
        : `<div class="matchday-popup-vs">vs</div>`;
      const tag = mine ? `<span class="matchday-popup-mine-tag lbl" data-en="Our match" data-ko="우리 경기">${isKorean ? '우리 경기' : 'Our match'}</span>` : '';
      return `<li class="matchday-popup-item${mine ? ' is-mine' : ''}">
        <div class="matchday-popup-meta">${tag}<span class="lbl" data-en="${escapeHtml(metaEn)}" data-ko="${escapeHtml(metaKo)}">${escapeHtml(isKorean ? metaKo : metaEn)}</span></div>
        <div class="matchday-popup-teams">${matchdayTeamHtml(m.homeEn, m.homeKo, 'home')}${mid}${matchdayTeamHtml(m.awayEn, m.awayKo, 'away')}</div>
      </li>`;
    }).join('');

    showModalAnimated(modal);
    return true;
  }

  function closeMatchdayPopup() {
    try { localStorage.setItem(MATCHDAY_POPUP_KEY, kstDateKey(Date.now())); } catch (e) {}
    closeModalAnimated(document.getElementById('matchdayPopupModal'));
    scheduleAutomaticNotices();
  }

  function dismissMatchdayPopupToday() {
    try { localStorage.setItem(MATCHDAY_POPUP_KEY, kstDateKey(Date.now())); } catch (e) {}
    closeMatchdayPopup();
  }

  // 뉴스 팝업 안의 선수 이름을 누르면 팝업을 닫고(체크박스 상태는 그대로 반영) 바로
  // 해당 선수의 상세 모달을 이어서 띄웁니다.
  function openPlayerFromNewsPopup(number) {
    closeNewsPopup(true);
    if (typeof openSquadPlayerProfile === 'function') {
      openSquadPlayerProfile(number);
    }
  }

  // ===== 초기 실행 (App Init) =====
  document.addEventListener('DOMContentLoaded', function() {
    renderLeagueTable();
    renderMainMiniTable();
    renderNextMatchStrip();
    renderHomeMatchCards();
    renderPromoRaceStrip();
    renderNextMatchPreviewCard();
    initSpotlightCards();
    startLeagueLiveTicker();

    syncChitekoNavigation();
    // Load and refresh the validated feed independently of popup snooze.
    if(publicChitekoEnabled()&&!window.UTD_CHITEKO_NEWS_FEED){
      void ensurePublicChitekoFeed();
      setInterval(()=>{if(!document.hidden)void ensurePublicChitekoFeed();},300000);
      document.addEventListener('visibilitychange',()=>{if(!document.hidden){syncChitekoNavigation();void ensurePublicChitekoFeed();}});
    }

    const squadFormerDetailsEl = document.getElementById('squadFormerDetails');
    if (squadFormerDetailsEl) {
      squadFormerDetailsEl.addEventListener('toggle', () => {
        formerSquadOpen = squadFormerDetailsEl.open;
      });
    }

    document.querySelectorAll('.lbl').forEach(el => {
      el.innerHTML = isKorean ? el.getAttribute('data-ko') : el.getAttribute('data-en');
    });
    document.querySelectorAll('.opp-logo').forEach(el => {
      el.title = isKorean ? el.getAttribute('data-ko-name') : el.getAttribute('data-en-name');
    });
    document.getElementById('langBtnText').textContent = isKorean ? 'View in English' : '한국어로 보기';
    syncLangFlags();
    applyAttrLang();

    applyTheme(isDarkTheme() ? 'dark' : 'light');
    
    attachImageFallback();

    updateSeasonInfo();
    equalizeTitleLines();
    scheduleSeasonInfoMidnightRefresh();
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) {
        updateSeasonInfo();
        scheduleSeasonInfoMidnightRefresh();
      }
    });
    setInterval(updateAllNextMatchCountdowns, 1000);
    window.addEventListener('resize', equalizeTitleLines);

    if (!location.hash.startsWith('#/match/')) {
      // Keep the first acknowledgement immediate, then wait until its closing animation ends.
      showDisclaimerIfNeeded();
      enqueueAutomaticNotice('news', 20, 0, showNewsPopupIfNeeded);
      enqueueAutomaticNotice('matchday', 30, 0, showMatchdayOrChitekoNotice);
    }
    startAutomaticNotices();
    initScrollFadeHints();
    updateInstallBtnVisibility();

    pwaVisitCount = trackPwaVisit();
    maybeShowInstallBanner();
    scheduleClinchCelebration();
    initTabbarAutoHide();
  });

  // ===== 스크롤 힌트 (표/탭 바를 좌우로 넘길 수 있음을 표시) =====
  // 여러 개의 가로 스크롤 영역(순위표, 득점 순위표, 리그 예측표, 상단 탭 바)에
  // 공통으로 적용합니다. 각 영역은 { scrollerId, fadeWrapId } 쌍으로 등록되고,
  // 스크롤/리사이즈 시점마다 실제로 더 스크롤할 내용이 남아있는 쪽에만
  // show-left/show-right 클래스를 붙여 그라데이션 힌트를 보여줍니다.
  const scrollFadeUpdaters = [];

  function registerScrollFadeHint(scrollerId, fadeWrapId) {
    const scroller = document.getElementById(scrollerId);
    const fadeWrap = document.getElementById(fadeWrapId);
    if (!scroller || !fadeWrap) return;

    function update() {
      const maxScroll = scroller.scrollWidth - scroller.clientWidth;
      const scrolled = scroller.scrollLeft;
      fadeWrap.classList.toggle('show-left', scrolled > 4);
      fadeWrap.classList.toggle('show-right', scrolled < maxScroll - 4);
    }

    scroller.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    update();
    setTimeout(update, 300);
    scrollFadeUpdaters.push(update);
    enableMouseDragScroll(scroller);
    enableWheelToHorizontalScroll(scroller);
  }

  // 데스크톱에서는 터치 스와이프가 없으므로, 마우스 클릭+드래그로 가로 스크롤 영역을
  // 좌우로 움직일 수 있게 해줍니다 (탭 바, 표 등 overflow-x:auto 영역 공통 적용).
  function enableMouseDragScroll(el) {
    let isDown = false;
    let startX = 0;
    let startScroll = 0;
    let moved = false;

    el.addEventListener('mousedown', (e) => {
      // 버튼/링크 클릭 자체는 막지 않되, 드래그 시작점을 기록합니다.
      isDown = true;
      moved = false;
      startX = e.pageX;
      startScroll = el.scrollLeft;
      el.classList.add('is-dragging');
    });
    window.addEventListener('mouseup', () => {
      isDown = false;
      el.classList.remove('is-dragging');
    });
    window.addEventListener('mouseleave', () => {
      isDown = false;
      el.classList.remove('is-dragging');
    });
    el.addEventListener('mousemove', (e) => {
      if (!isDown) return;
      const dx = e.pageX - startX;
      if (Math.abs(dx) > 3) moved = true;
      if (moved) {
        e.preventDefault();
        el.scrollLeft = startScroll - dx;
      }
    });
    // 드래그로 실제로 움직였다면, mouseup 직후 발생하는 click 이벤트(탭 전환 등)를
    // 취소해서 드래그가 클릭으로 오인되지 않도록 합니다.
    el.addEventListener('click', (e) => {
      if (moved) {
        e.preventDefault();
        e.stopPropagation();
        moved = false;
      }
    }, true);
  }

  // 세로 휠 스크롤(일반 마우스)만 있는 경우에도 가로 스크롤 영역을 움직일 수 있도록
  // deltaY를 가로 스크롤로 변환합니다. 가로로 넘길 내용이 있을 때만 동작합니다.
  function enableWheelToHorizontalScroll(el) {
    el.addEventListener('wheel', (e) => {
      const maxScroll = el.scrollWidth - el.clientWidth;
      if (maxScroll <= 0) return;
      if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
      el.scrollLeft += e.deltaY;
      e.preventDefault();
    }, { passive: false });
  }

  function initScrollFadeHints() {
    registerScrollFadeHint('viewToggleWrap', 'viewToggleFade');
    registerScrollFadeHint('rankTableScroller', 'rankTableFade');
    registerScrollFadeHint('archiveTableScroller', 'archiveTableFade');
    registerScrollFadeHint('magicNumberStatsScroller', 'magicNumberStatsFade');
    registerScrollFadeHint('scorersTableScroller', 'scorersTableFade');
    registerScrollFadeHint('predictTableScroller', 'predictTableFade');
    registerScrollFadeHint('rankProbMatrixScroller', 'rankProbMatrixFade');
    registerScrollFadeHint('scenarioTableScroller', 'scenarioTableFade');
    registerScrollFadeHint('teamInfoTabBar', 'teamInfoTabFade');
  }

  // 데이터가 다시 렌더링되거나(언어 전환, 필터 변경, 화면 전환 등) 콘텐츠 폭이
  // 바뀔 수 있는 시점마다 이 함수를 호출해 힌트 상태를 다시 계산합니다.
  function refreshScrollFadeHints() {
    scrollFadeUpdaters.forEach(update => update());
  }

  // ===== Spotlight 카드 — 커서를 따라가는 은은한 글로우 =====
  // 카드들(.ti-card, .ti-record-card, .home-match-card)은 언어 전환·탭 전환마다
  // innerHTML로 새로 그려지므로, 카드마다 리스너를 다시 붙이는 대신 document 하나에
  // pointermove를 위임(delegation)해서 항상 최신 카드에도 자동으로 적용되게 합니다.
  function initSpotlightCards() {
    const SPOTLIGHT_SELECTOR = '.ti-card, .ti-record-card, .home-match-card';
    let activeCard = null;

    function clearActive() {
      if (activeCard) {
        activeCard.classList.remove('spotlight-active');
        activeCard = null;
      }
    }

    document.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch') return;
      const card = e.target.closest ? e.target.closest(SPOTLIGHT_SELECTOR) : null;
      if (!card) { clearActive(); return; }
      if (card !== activeCard) {
        clearActive();
        activeCard = card;
        card.classList.add('spotlight-active');
      }
      const rect = card.getBoundingClientRect();
      card.style.setProperty('--spot-x', `${e.clientX - rect.left}px`);
      card.style.setProperty('--spot-y', `${e.clientY - rect.top}px`);
    }, { passive: true });

    document.addEventListener('pointerout', (e) => {
      if (!activeCard) return;
      // 카드 밖으로 완전히 나갔을 때만(관련 타깃이 같은 카드 안이 아닐 때) 글로우를 끕니다.
      if (e.relatedTarget && activeCard.contains(e.relatedTarget)) return;
      if (!e.relatedTarget || !activeCard.contains(e.relatedTarget)) clearActive();
    }, { passive: true });
  }

  // ===== 화면별 URL (해시 라우팅 / Deep Link) =====
  // 화면·팀·라운드·탭 상태를 주소창의 #/... 로 반영하고, 반대로 #/... 로 들어오면 그 화면을 복원합니다.
  //   #/                       메인            #/league                 리그 순위
  //   #/rounds  #/rounds/5     리그 일정(5주차) #/stats  #/scorers      리그 기록 / 득점 순위
  //   #/predict                리그 예측        #/compare/<팀A>/<팀B>    팀 비교
  //   #/league-info            리그 정보
  //   #/venues  #/report       구단 위치 / 리포트        #/cup  컵대회(음벨와컵)
  //   #/club/<팀>  #/club/<팀>/squad|honors|results|predict   구단 정보(우리 팀은 탭까지)
  //   #/archive  #/archive/weekly|clubs                       25/26 시즌 아카이브
  // <팀>은 영문 팀명을 소문자-하이픈으로 바꾼 값입니다. 예) chizumulu-united-fc
  // 기존 함수(showView 등)는 고치지 않고 래핑만 하므로, 앞으로 화면이 추가돼도
  // VIEW_PATH에 한 줄만 넣으면 됩니다. 공유 버튼(shareContent)은 location.href를 쓰므로
  // 별도 수정 없이 "지금 보는 화면"의 링크가 공유됩니다. ?lang=en 같은 쿼리는 그대로 유지됩니다.
  (function initHashRouter() {
    if (!window.history || !history.pushState) return;

    const VIEW_PATH = {
      rank: '', leagueRank: 'league', leagueInfo: 'league-info', rounds: 'rounds', stats: 'stats', scorers: 'scorers',
      predict: 'predict', teamCompare: 'compare', squad: 'club', venues: 'venues', report: 'report', news: 'news', cup: 'cup'
    };
    const PATH_VIEW = {};
    Object.keys(VIEW_PATH).forEach(v => { if (VIEW_PATH[v]) PATH_VIEW[VIEW_PATH[v]] = v; });

    const slugify = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    const normHash = h => String(h || '').replace(/^#\/?/, '').replace(/\/+$/, '');
    const findTeamBySlug = slug => getRankedTeams('all').find(t => slugify(t.nameEn) === slug) || null;

    let applying = false;   // 라우트를 적용하는 중에는 주소를 다시 쓰지 않습니다
    let scheduled = false;
    let lastHash = normHash(location.hash);
    let analyticsReady = false;
    function recordAnalyticsScreen() {
      if (!analyticsReady) return;
      try {
        const language = new URLSearchParams(location.search).get('lang') === 'ny' ? 'ny' : (isKorean ? 'ko' : 'en');
        const route=buildHash();
        window.UTDAnalytics?.screen({ route: route==='news/report'?'report':(route.startsWith('player/')||route.startsWith('coach/'))?'club/chizumulu-united-fc/squad':route, cupId: currentView === 'cup' ? getSelectedCup()?.id : undefined, cupTab, language });
      } catch (_) { /* analytics is never required for navigation */ }
    }

    // 현재 화면 상태 → 해시 문자열(# 제외)
    function buildHash() {
      if (currentView === 'match' && activeMatchPath) return matchCenterRoute();
      if (archiveMode) {
        return 'archive' + (archiveTab === 'weekly' || archiveTab === 'clubs' ? '/' + archiveTab : '');
      }
      if (currentView === 'coach') return 'coach/mcfallen-mafuta' + (coachProfileTab==='overview'?'':'/'+coachProfileTab);
      if (currentView === 'player' && desktopPlayerIdentifier !== null) return 'player/' + encodeURIComponent(desktopPlayerIdentifier);
      if (currentView==='report'&&chitekoReportActive) return 'news/report';
      if (currentView==='news'&&failedChitekoPath) return failedChitekoPath;
      if (currentView==='news'&&chitekoHub?.articleId()!=null) {
        const id=chitekoHub.articleId();
        return 'news/article'+(id?'/'+encodeURIComponent(id):'');
      }
      const head = VIEW_PATH[currentView];
      if (head === undefined || head === '') return '';
      if (head === 'rounds') return scheduleViewHash();
      if (head === 'stats') {
        const path = 'stats/' + statsTab;
        return path === 'stats/analysis' && normHash(location.hash) === path + '/attack-defense'
          ? path + '/attack-defense' : path;
      }
      if (head === 'predict') return 'predict/' + predictTab;
      if (head === 'compare') {
        return (teamCompareA && teamCompareB) ? `compare/${slugify(teamCompareA)}/${slugify(teamCompareB)}` : 'compare';
      }
      if (head === 'club') {
        let h = 'club/' + slugify(currentTeamInfoKey);
        const mineEl = document.getElementById('myTeamInfoView');
        const isMine = mineEl && mineEl.style.display !== 'none';
        if (isMine && currentTeamInfoTab && currentTeamInfoTab !== 'overview') h += '/' + currentTeamInfoTab;
        if (isMine && currentTeamInfoTab === 'analysis' && normHash(location.hash) === h + '/player-comparison') {
          h += '/player-comparison';
        }
        return h;
      }
      return head;
    }

    capturePlayerPageOrigin = () => ({ hash: normHash(location.hash), top: window.scrollY });

    // 구단 정보 안에서 탭만 바뀐 경우는 뒤로가기 기록을 쌓지 않고 덮어씁니다.
    function sameBase(a, b) {
      // In-app fixture changes share the entry that leads back to the list.
      // Direct hash navigation and browser history are handled by applyRoute.
      if (isMatchCenterPath(a) && isMatchCenterPath(b) && history.state?.matchOrigin) return true;
      if (a.split('?')[0] === b.split('?')[0] && (/^rounds(?:\/|\?|$)/.test(a) || isMatchCenterPath(a))) return true;
      const pa = a.split('/'), pb = b.split('/');
      if (pa[0] === pb[0] && (pa[0] === 'stats' || pa[0] === 'predict')) return true;
      return (pa[0] === 'club' || pa[0] === 'coach') && pa[0] === pb[0] && pa[1] === pb[1];
    }

    function writeUrl(hash, replace) {
      const url = location.pathname + location.search + (hash ? '#/' + hash : '');
      try { history[replace ? 'replaceState' : 'pushState']({ ...(isMatchCenterPath(hash) && matchCenterOrigin ? {matchOrigin:matchCenterOrigin} : {}), ...(hash.startsWith('player/') && desktopPlayerOrigin ? {playerOrigin:desktopPlayerOrigin} : {}), ...(hash.startsWith('coach/') && coachProfileOrigin ? {coachOrigin:coachProfileOrigin} : {}) }, '', url); } catch (e) { return; }
      lastHash = hash;
    }

    function sync() {
      scheduled = false;
      if (applying) return;
      const h = buildHash();
      if (h === normHash(location.hash)) { lastHash = h; recordAnalyticsScreen(); return; }
      writeUrl(h, sameBase(h, normHash(location.hash)));
      recordAnalyticsScreen();
    }
    // 한 번의 화면 전환 동안 여러 함수가 연달아 호출돼도(showView → renderRoundsView 등)
    // 최종 상태 기준으로 한 번만 기록하도록 마이크로태스크로 모읍니다.
    function schedule() {
      if (scheduled || applying) return;
      scheduled = true;
      Promise.resolve().then(sync);
    }

    syncChitekoArticlePath=()=>sync();
    syncCoachProfilePath=()=>sync();
    syncMatchPath = closing => { if (!applying) { if (closing) { writeUrl(buildHash(),true); recordAnalyticsScreen(); } else sync(); } };

    // 해시 → 화면 상태
    function applyRoute() {
      const [path, query] = normHash(location.hash).split('?');
      const parts = path.split('/').filter(Boolean).map(p => { try { return decodeURIComponent(p); } catch (e) { return p; } });
      const head = parts[0] || '';
      applying = true;
      try {
        if (currentView === 'match') dismissLinkedFixtureForNavigation();
        if (isMatchCenterPath(path)) matchCenterOrigin = history.state?.matchOrigin || null;
        if (head === 'archive') {
          const tab = (parts[1] === 'weekly' || parts[1] === 'clubs') ? parts[1] : 'main';
          if (archiveMode) setArchiveTab(tab);
          else openSeasonArchive({ tab });
          if (!archiveMode) {
            // 데이터를 지연 로드하는 중이면 주소를 그대로 두고 기다립니다(로드 후 openSeasonArchive가 화면을 엽니다).
            if (!archiveDataReady()) { lastHash = normHash(location.hash); return; }
            showView('rank'); // 아카이브 데이터가 없으면 메인으로
          }
        } else if (head === 'rounds') {
          const params = new URLSearchParams(query);
          const status = params.get('status');
          clearRoundSearch(false);
          const input = document.getElementById('roundSearchInput');
          input.value = (params.get('q') || '').slice(0, input.maxLength);
          roundStatusFilter = ['upcoming', 'result', 'postponed', 'pending'].includes(status) ? status : 'all';
          roundMonthMineOnly = params.get('mine') === '1';
          if (input.value || roundStatusFilter !== 'all' || roundMonthMineOnly) {
            document.getElementById('roundAdv').open = true;
          }
          const key = 'round' + parseInt(parts[1], 10);
          if (parts[1] === 'month') {
            roundViewMode = 'month';
            roundMonthKey = /^(?:\d{4}-(?:0[1-9]|1[0-2])|before|tbd)$/.test(parts[2] || '') ? parts[2] : null;
          } else {
            const half = params.get('half');
            selectScheduleWeek(roundsData[key] || scheduledRounds[key] ? key : null,
              half === '1' || half === '2' ? Number(half) : null);
            roundViewMode = 'week';
          }
          showView('rounds');
        } else if (head === 'match') {
          const match = findLinkedFixture(parts.slice(1));
          if (match) {
            selectScheduleWeek(match.roundKey);
            openLinkedFixture(match);
            setMatchCenterTab(new URLSearchParams(query).get('tab') || 'details');
          } else {
            showView('rounds');
            showToast(isKorean ? '경기를 찾을 수 없어 리그 일정을 열었어요.' : 'Match unavailable. Showing the league schedule.');
          }
        } else if (head === 'friendly' && parts[1] === 'match') {
          const match = clubFriendlyResults().find(m=>m.id===parts[2]);
          if (match) { openFriendlyLinkedFixture(match); setMatchCenterTab(new URLSearchParams(query).get('tab') || 'details'); }
          else { currentTeamInfoKey = REPORT_TEAM_EN; currentTeamInfoTab = 'results'; showView('squad'); }
        } else if (head === 'compare') {
          const a = findTeamBySlug(parts[1]), b = findTeamBySlug(parts[2]);
          if (a && b && a.nameEn !== b.nameEn) { teamCompareA = a.nameEn; teamCompareB = b.nameEn; }
          showView('teamCompare');
        } else if (head === 'stats') {
          showView('stats');
          setStatsTab(parts[1] || 'rank');
          if (statsTab === 'analysis' && parts[2] === 'attack-defense') {
            requestAnimationFrame(() => {
              if (currentView === 'stats' && statsTab === 'analysis') {
                document.getElementById('leagueAttackDefense')?.scrollIntoView({ block: 'start' });
              }
            });
          }
        } else if (head === 'predict') {
          showView('predict');
          setPredictTab(parts[1] || 'outlook');
        } else if (head === 'coach' && parts[1] === 'mcfallen-mafuta') {
          openCoachProfile(parts[2] || 'overview', true);
        } else if (head === 'player') {
          if (parts.length !== 2 || !openDesktopPlayerProfile(parts[1], true)) {
            currentTeamInfoKey = REPORT_TEAM_EN;
            currentTeamInfoTab = 'squad';
            showView('squad');
            applyTeamInfoTab('squad');
          }
        } else if (head === 'club') {
          const team = findTeamBySlug(parts[1]);
          if (team) currentTeamInfoKey = team.nameEn;
          const tab = parts[2];
          currentTeamInfoTab = TEAM_INFO_TABS.indexOf(tab) !== -1 ? tab : 'overview';
          showView('squad');
          applyTeamInfoTab(currentTeamInfoTab);
          if (team && isMyTeamName(team.nameEn, team.nameKo) && currentTeamInfoTab === 'analysis' && parts[3] === 'player-comparison') {
            scrollToPlayerComparison(team.nameEn);
          }
        } else if (head === 'news') {
          const articleRoute=parts[1]==='article';
          const rawArticle=articleRoute&&path.split('/').length===3?path.split('/')[2]:'';
          let articleId=articleRoute?'':parts.length===1?null:undefined;
          if(rawArticle){try{const id=decodeURIComponent(rawArticle);if(/^[\w:.-][\w: .’'-]{0,299}$/.test(id))articleId=id;}catch{}}
          const tab=articleRoute||parts.length===1?'news':parts.length===2&&parts[1]==='report'?'report':null;
          if (tab && (tab==='news'||readChitekoFeed()||publicChitekoEnabled())) {
            const target=normHash(location.hash);
            const pending=prepareChitekoHub({tab,articleId,preserve:currentView==='news'||chitekoReportActive});
            const request=chitekoNavigation;
            lastHash=target;
            pending.then(handoff=>{
              if (request!==chitekoNavigation || normHash(location.hash)!==target) return;
              if (!handoff?.()) {
                if (tab==='report') {
                  // Only an explicitly requested weekly report may use the legacy report route.
                  writeUrl('report',true);
                  showView('report');
                } else {
                  showChitekoLoadFailure({articleId});
                }
              } else if (buildHash()!==target) writeUrl(buildHash(),true);
            });
            return;
          }
          showView('report');
        } else if (head === 'cup') {
          const cup = parts[1] && getDisplayCups().find(entry => entry.id === parts[1]);
          if (cup) cupSelectedId = cup.id;
          if (cup && parts.length === 4 && parts[2] === 'match') {
            const slug = value => String(value ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
            const hits = (cup.rounds || []).flatMap((round, index) => (round.matches || [])
              .filter(match => match && match.home && match.away)
              .filter(match => {
                const key = typeof match.id === 'string' && /^[a-zA-Z0-9._-]{1,128}$/.test(match.id)
                  ? match.id : 'r' + index + '-' + slug(match.home) + '-' + slug(match.away);
                return key === parts[3];
              })
              .map(match => ({ round, match })));
            if (hits.length === 1) {
              openCupLinkedFixture(cup, hits[0].round, hits[0].match);
              setMatchCenterTab(new URLSearchParams(query).get('tab') || 'details');
            } else {
              showCupView();
              showToast(isKorean ? '해당 컵 경기를 찾을 수 없어요.' : 'Cup fixture unavailable.');
            }
          } else showCupView();
        } else {
          showView(PATH_VIEW[head] || 'rank');
        }
      } finally {
        applying = false;
      }
      // 주소가 잘못됐거나 번호가 생략된 경우(예: #/rounds, #/club/없는팀)를 실제 화면 기준으로 정리
      const canon = buildHash();
      if (canon !== normHash(location.hash)) writeUrl(canon, true); else lastHash = canon;
      recordAnalyticsScreen();
    }

    // 기존 함수 래핑: 원본을 먼저 실행한 뒤 주소 동기화를 예약합니다.
    ['showView', 'showCupView', 'showTeamInfoForKey', 'applyTeamInfoTab', 'setStatsTab', 'setPredictTab', 'renderRoundsView',
     'renderTeamCompareView', 'setArchiveTab', 'openSeasonArchive', 'renderCupView', 'setCupTab'].forEach(name => {
      const orig = window[name];
      if (typeof orig !== 'function') return;
      window[name] = function () {
        const r = orig.apply(this, arguments);
        schedule();
        return r;
      };
    });

    function onNav() {
      const target = normHash(location.hash);
      if (target === lastHash) return; // popstate + hashchange 중복 방지
      const playerReturn = isMatchCenterPath(lastHash) && target === matchCenterOrigin?.hash
        ? matchCenterOrigin : lastHash.startsWith('player/') && target === desktopPlayerOrigin?.hash
        ? desktopPlayerOrigin : lastHash.startsWith('coach/') && target === coachProfileOrigin?.hash ? coachProfileOrigin : null;
      applyRoute();
      if (playerReturn) {
        requestAnimationFrame(() => { if (normHash(location.hash) === target) window.scrollTo(0, playerReturn.top); });
      } else if (currentView !== 'rounds') window.scrollTo(0, 0);
    }
    window.addEventListener('popstate', onNav);
    window.addEventListener('hashchange', onNav);

    // 첫 진입: 기존 초기화(DOMContentLoaded)가 끝난 뒤, 해시가 있으면 그 화면을 복원합니다.
    document.addEventListener('DOMContentLoaded', function () {
      analyticsReady = true;
      lastHash = '\u0000'; // 첫 적용은 항상 실행
      if (normHash(location.hash)) applyRoute(); else { lastHash = ''; recordAnalyticsScreen(); }
    });
  })();

  // ===== 좌우 스와이프로 주차 넘기기 =====
  // - 경기 일정/결과 화면(#roundsView): 같은 반기 안에서 이전/다음 주차로 이동
  // - 지난 시즌 '주별순위' 탭(#archiveWeeklyPane): 이전/다음 주차로 이동
  // 왼쪽으로 밀면 다음, 오른쪽으로 밀면 이전. 양 끝에서는 더 넘어가지 않습니다.
  // 가로 스크롤 영역(주차 탭 바, 표, 지도 등)이나 모달 위에서 시작한 제스처는 무시합니다.
  (function initWeekSwipe() {
    const MIN_DX = 60;        // 최소 가로 이동(px)
    const MAX_MS = 700;       // 이 시간 안에 끝난 제스처만 스와이프로 인정
    const RATIO = 1.6;        // 가로 이동이 세로 이동의 이 배수 이상일 때만
    let sx = 0, sy = 0, st = 0, tracking = false, target = null;

    function isScrollableX(el) {
      for (let n = el; n && n !== document.body; n = n.parentElement) {
        if (n.id === 'roundsView' || n.id === 'archiveWeeklyPane') break;
        const cs = getComputedStyle(n);
        if ((cs.overflowX === 'auto' || cs.overflowX === 'scroll') && n.scrollWidth > n.clientWidth + 4) return true;
        if (n.classList && (n.classList.contains('leaflet-container') || n.classList.contains('modal-overlay'))) return true;
      }
      return false;
    }
    function modalOpen() {
      return Array.prototype.some.call(document.querySelectorAll('.modal-overlay'), function (m) {
        return m.style.display && m.style.display !== 'none';
      });
    }
    function activeArea(el) {
      const rounds = document.getElementById('roundsView');
      if (rounds && rounds.style.display !== 'none' && rounds.contains(el)) return 'rounds';
      const weekly = document.getElementById('archiveWeeklyPane');
      const archive = document.getElementById('archiveView');
      if (weekly && archive && archive.contains(el) && weekly.contains(el) &&
          typeof archiveTab !== 'undefined' && archiveTab === 'weekly') return 'archive';
      return null;
    }
    function stepRound(delta) {
      if (roundStatusFilter !== 'all' || roundSearchTerms().length) return;
      if (roundViewMode === 'month') {
        const mk = roundMonthKeysCache, mi = mk.indexOf(roundMonthKey), nx = mk[mi + delta];
        if (mi < 0 || !nx) return;
        selectScheduleMonth(nx);
        return;
      }
      const keys = allRoundKeysIncludingScheduled().filter(k => roundHalfOfKey(k) === currentRoundHalf);
      const i = keys.indexOf(currentRoundKey);
      const next = keys[i + delta];
      if (i < 0 || !next) return;
      selectScheduleWeek(next);
      renderRoundsView();
      const bar = document.getElementById('roundTabBar');
      if (bar) bar.scrollIntoView({ block: 'nearest' });
    }

    document.addEventListener('touchstart', function (e) {
      tracking = false;
      if (e.touches.length !== 1 || modalOpen()) return;
      target = e.target;
      if (!activeArea(target) || isScrollableX(target)) return;
      sx = e.touches[0].clientX; sy = e.touches[0].clientY; st = Date.now();
      tracking = true;
    }, { passive: true });

    document.addEventListener('touchend', function (e) {
      if (!tracking) return;
      tracking = false;
      const t = e.changedTouches[0];
      const dx = t.clientX - sx, dy = t.clientY - sy;
      if (Date.now() - st > MAX_MS) return;
      if (Math.abs(dx) < MIN_DX || Math.abs(dx) < Math.abs(dy) * RATIO) return;
      const delta = dx < 0 ? 1 : -1;
      const area = activeArea(target);
      if (area === 'rounds') stepRound(delta);
      else if (area === 'archive') stepArchiveWeek(delta);
    }, { passive: true });
  })();


// ===== 바텀시트: 클래스 부여 + 아래로 끌어서 닫기 =====
(function () {
  // 하단 고정 '닫기' 버튼을 붙일 시트들 (모바일 폭에서만 보임). 목록형/히어로형/자체 버튼이 있는 시트는 제외.
  var SHEET_FOOT_IDS = ['postponedMatchesModal', 'fullRecordModal', 'statModal', 'playerModal',
    'otherTeamModal', 'archiveTeamModal', 'iosGuideModal'];

  function addSheetFoot(modal) {
    var content = modal.querySelector('.modal-content');
    if (!content || content.querySelector('.sheet-foot')) return;
    content.classList.add('has-sheet-foot');
    var foot = document.createElement('div');
    foot.className = 'sheet-foot';
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'sheet-foot-btn lbl';
    btn.setAttribute('data-ko', '닫기');
    btn.setAttribute('data-en', 'Close');
    btn.textContent = (typeof isKorean === 'undefined' || isKorean) ? '닫기' : 'Close';
    btn.addEventListener('click', function () { closeSheet(modal); });
    foot.appendChild(btn);
    content.appendChild(foot);
  }

  SHEET_MODAL_IDS.forEach(function (id) {
    var el = document.getElementById(id);
    if (el) {
      el.classList.add('sheet-modal');
      if (SHEET_FOOT_IDS.indexOf(id) !== -1) addSheetFoot(el);
    }
  });

  var DRAG_ZONE_PX = 30;        // 헤더가 없는 시트도 맨 위 이 높이만큼은 손잡이로 취급
  var CLOSE_DIST_RATIO = 0.25;  // 시트 높이의 25% 이상 내리면 닫힘
  var CLOSE_VELOCITY = 0.6;     // px/ms — 빠르게 튕기면 닫힘
  var drag = null;

  function closeSheet(modal) {
    var entry = (typeof DETAIL_MODAL_IDS !== 'undefined') ? DETAIL_MODAL_IDS.find(function (e) { return e.id === modal.id; }) : null;
    if (entry) entry.close(); else closeModalAnimated(modal);
  }

  document.addEventListener('pointerdown', function (e) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    var content = e.target.closest && e.target.closest('.sheet-modal > .modal-content');
    if (!content) return;
    var modal = content.parentElement;
    if (!isSheetMode(modal)) return;
    if (e.target.closest('button, a, input, select, textarea, label')) return;
    var rect = content.getBoundingClientRect();
    var inHeader = !!e.target.closest('.modal-header');
    if (!inHeader && e.clientY - rect.top > DRAG_ZONE_PX) return;
    drag = { modal: modal, content: content, startY: e.clientY, lastY: e.clientY, lastT: e.timeStamp, v: 0, dy: 0, id: e.pointerId };
    content.style.transition = 'none';
    try { content.setPointerCapture(e.pointerId); } catch (err) {}
  });

  document.addEventListener('pointermove', function (e) {
    if (!drag || e.pointerId !== drag.id) return;
    var dy = Math.max(0, e.clientY - drag.startY);
    var dt = e.timeStamp - drag.lastT;
    if (dt > 0) drag.v = (e.clientY - drag.lastY) / dt;
    drag.lastY = e.clientY; drag.lastT = e.timeStamp; drag.dy = dy;
    drag.content.style.animation = 'none';
    drag.content.style.transform = 'translateY(' + dy + 'px)';
    drag.modal.style.opacity = String(Math.max(0.35, 1 - dy / (drag.content.offsetHeight * 1.2)));
  });

  function endDrag(e) {
    if (!drag || (e && e.pointerId !== drag.id)) return;
    var d = drag; drag = null;
    var shouldClose = d.dy > d.content.offsetHeight * CLOSE_DIST_RATIO || (d.v > CLOSE_VELOCITY && d.dy > 24);
    if (shouldClose) {
      closeSheet(d.modal);   // closeModalAnimated가 현재 위치에서 이어서 내려보냅니다
    } else {
      d.content.style.transition = 'transform .25s cubic-bezier(0.22, 1, 0.36, 1)';
      d.content.style.transform = 'translateY(0)';
      d.modal.style.opacity = '';
      setTimeout(function () { d.content.style.transition = ''; d.content.style.transform = ''; }, 260); // animation:none은 다음 열릴 때 showModalAnimated가 되돌립니다(여기서 지우면 올라오는 애니메이션이 다시 재생됨)
    }
  }
  document.addEventListener('pointerup', endDrag);
  document.addEventListener('pointercancel', endDrag);
})();

// ===== 모바일 하단 탭바: 현재 화면 표시 동기화 =====
(function () {
  var wrap = document.getElementById('viewToggleWrap');
  var bar = document.getElementById('mTabbar');
  var sheet = document.getElementById('moreSheetModal');
  if (!wrap || !bar) return;
  var TAB_BY_BTN = { viewRankBtn: 'rank', viewLeagueRankBtn: 'leagueRank', viewRoundsBtn: 'rounds', viewStatsBtn: 'stats' };

  function sync() {
    var archive = document.body.classList.contains('season-archive');
    var act = wrap.querySelector('.view-toggle-btn.active:not(.archive-nav-btn)');
    var archiveAct = wrap.querySelector('.archive-nav-btn.active');
    var archiveKey = ({archiveNavMain:'main',archiveNavWeekly:'weekly',archiveNavClubs:'clubs'})[archiveAct && archiveAct.id] || 'main';
    var key = act ? (TAB_BY_BTN[act.id] || 'more') : null;
    bar.querySelectorAll('.m-tab').forEach(function (b) {
      var on = archive ? b.dataset.archiveTab === archiveKey : b.dataset.view === key;
      b.classList.toggle('is-active', on);
      if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    });
    if (sheet) sheet.querySelectorAll('.more-sheet-item[data-btn]').forEach(function (it) {
      it.classList.toggle('is-active', !archive && !!act && act.id === it.getAttribute('data-btn'));
    });
  }
  new MutationObserver(sync).observe(wrap, { subtree: true, attributes: true, attributeFilter: ['class'] });
  new MutationObserver(sync).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  sync();

  // 더보기 시트는 메뉴라서 바깥(어두운 배경)을 눌러도 닫히게 합니다.
  if (sheet) sheet.addEventListener('click', function (e) { if (e.target === sheet) closeMoreSheet(); });
})();

// ===== 모바일: 언어·다크모드·경기 알림·앱 저장 버튼을 더보기 시트로 이동 =====
// 버튼을 복제하지 않고 .side-controls 노드를 통째로 옮기므로 id·이벤트·상태(알림 켜짐 등)가 그대로 유지됩니다.
// 모바일과 태블릿(880px 이하)에서는 더보기 시트에 둡니다.
// 25/26 아카이브에도 동일한 모바일 설정 시트를 사용합니다.
(function () {
  var host = document.getElementById('moreSheetSettings');
  var controls = document.querySelector('.app-sidebar .side-controls') || (host && host.querySelector('.side-controls'));
  if (!controls || !host) return;
  var marker = controls._sideControlsHome;
  if (!marker) {
    marker = document.createComment('side-controls-home');
    controls.parentNode.insertBefore(marker, controls);
  }
  var mq = window.matchMedia('(max-width: 880px)');

  function place() {
    var toSheet = mq.matches;
    if (toSheet) {
      if (controls.parentNode !== host) host.appendChild(controls);
    } else if (controls.parentNode === host) {
      marker.parentNode.insertBefore(controls, marker.nextSibling);
    }
  }
  if (mq.addEventListener) mq.addEventListener('change', place); else mq.addListener(place);
  new MutationObserver(place).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  place();
})();


// ===== 모바일 "더보기" 안내 말풍선 =====
// 하단 탭바의 "더보기" 바로 위에 작은 말풍선을 띄워 "더보기에 더 많은 정보가 있어요"를 알려줍니다.
// - ✕ 또는 더보기 탭/말풍선을 누르면 "확인함"으로 기록(nrfa-more-hint-seen)해 다시는 띄우지 않습니다.
// - 아무것도 안 누르고 약 10초 뒤 저절로 사라진 경우는 "확인함"으로 치지 않고 횟수만 셉니다(nrfa-more-hint-auto).
//   이렇게 저절로 사라진 횟수가 MAX_AUTO(3)번에 이르면 그때부터는 더 이상 띄우지 않습니다.
// - 접속 안내/뉴스/경기일 팝업 등 모달이 하나라도 열려 있으면 기다렸다가, 모두 닫히고 나서 띄웁니다.
// - 모바일 폭(≤720px)에서만, 25/26 아카이브 화면이 아닐 때만 보입니다.
// - 탭바가 스크롤로 숨겨져 있거나 PWA 설치 배너·모달이 떠 있는 동안은 잠깐 숨깁니다(기록은 남기지 않음).
// - 문구는 .lbl + data-ko/data-en 이라서 언어를 바꾸면 같이 바뀝니다.
(function () {
  var KEY = 'nrfa-more-hint-seen';
  var AUTO_KEY = 'nrfa-more-hint-auto';
  var MAX_AUTO = 3;              // 저절로 사라진 횟수가 이만큼이면 더 안 띄움
  var SHOW_DELAY_MS = 2000;      // 진입 후 첫 확인까지 대기
  var AUTO_HIDE_MS = 10000;
  var POPUP_POLL_MS = 700;       // 모달이 열려 있으면 이 간격으로 다시 확인
  var POPUP_CLEAR_STREAK = 2;    // 모달 없음이 연속 이 횟수 확인돼야 띄움(팝업 → 다음 팝업 사이 틈 방지)
  var MODAL_IDS = ['disclaimerModal', 'newsPopupModal', 'matchdayPopupModal', 'iosGuideModal',
                   'moreSheetModal', 'noticeSheetModal',
                   'otherTeamModal', 'archiveTeamModal', 'playerModal', 'squadPlayerModal',
                   'statModal', 'fullRecordModal', 'postponedMatchesModal', 'venueMapModal'];
  var bar = document.getElementById('mTabbar');
  var moreTab = bar && bar.querySelector('.m-tab[data-view="more"]');
  if (!bar || !moreTab) return;
  var mq = window.matchMedia ? window.matchMedia('(max-width: 720px)') : null;

  function seen() { try { return localStorage.getItem(KEY) === '1'; } catch (e) { return false; } }
  function markSeen() { try { localStorage.setItem(KEY, '1'); } catch (e) {} }
  function autoCount() { try { return parseInt(localStorage.getItem(AUTO_KEY), 10) || 0; } catch (e) { return 0; } }
  function bumpAuto() { try { localStorage.setItem(AUTO_KEY, String(autoCount() + 1)); } catch (e) {} }
  function exhausted() { return seen() || autoCount() >= MAX_AUTO; }
  if (exhausted()) return;

  var hint = null, done = false, autoTimer = null, showTimer = null, awayTimer = null, clearStreak = 0;

  function pwaBannerVisible() {
    var b = document.getElementById('pwaInstallBanner');
    return !!(b && b.classList.contains('show'));
  }
  function popupOpen() {
    for (var i = 0; i < MODAL_IDS.length; i++) {
      var el = document.getElementById(MODAL_IDS[i]);
      if (el && window.getComputedStyle(el).display !== 'none') return true;
    }
    return false;
  }
  function updateAway() {
    if (!hint) return;
    hint.classList.toggle('is-away', bar.classList.contains('is-hidden') || pwaBannerVisible() || popupOpen());
  }
  function remove() {
    clearTimeout(autoTimer);
    clearTimeout(showTimer);
    clearInterval(awayTimer);
    if (!hint) return;
    var el = hint;
    hint = null;
    el.classList.remove('show');
    setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 300);
  }
  // 사용자가 직접 ✕ / 더보기 탭 / 말풍선을 누름 → 다시는 안 띄움
  function dismiss() {
    if (done) return;
    done = true;
    markSeen();
    remove();
  }
  // 아무것도 안 누르고 시간이 지나 사라짐 → 횟수만 올리고 "확인함"으로는 기록하지 않음
  function autoDismiss() {
    if (done) return;
    done = true;
    bumpAuto();
    remove();
  }
  function build() {
    var en = document.documentElement.getAttribute('data-lang') === 'en';
    hint = document.createElement('div');
    hint.className = 'more-hint';
    hint.setAttribute('role', 'status');
    hint.innerHTML =
      '<span class="more-hint-text lbl" data-ko="더보기에 더 많은 정보가 있어요" data-en="Tap More for extra info">' +
      (en ? 'Tap More for extra info' : '더보기에 더 많은 정보가 있어요') + '</span>' +
      '<button type="button" class="more-hint-close" aria-label="Close">&times;</button>';
    hint.querySelector('.more-hint-close').addEventListener('click', function (e) { e.stopPropagation(); dismiss(); });
    hint.querySelector('.more-hint-text').addEventListener('click', function () { moreTab.click(); });
    document.body.appendChild(hint);
  }
  function show() {
    if (done || exhausted()) return;
    if (!mq || !mq.matches) return;
    if (document.body.classList.contains('season-archive')) return;
    // 모달/설치 배너가 떠 있으면 기다림. 모두 닫힌 뒤 연속으로 확인돼야 띄움.
    if (popupOpen() || pwaBannerVisible()) {
      clearStreak = 0;
      showTimer = setTimeout(show, POPUP_POLL_MS);
      return;
    }
    if (++clearStreak < POPUP_CLEAR_STREAK) { showTimer = setTimeout(show, POPUP_POLL_MS); return; }
    build();
    updateAway();
    awayTimer = setInterval(updateAway, 500); // 말풍선이 떠 있는 동안 모달이 열리면 잠깐 숨김
    requestAnimationFrame(function () { requestAnimationFrame(function () { if (hint) hint.classList.add('show'); }); });
    autoTimer = setTimeout(autoDismiss, AUTO_HIDE_MS);
  }

  // 더보기 탭을 직접 누르면 위치를 알았다는 뜻이니 닫고 다시 안 띄웁니다.
  moreTab.addEventListener('click', dismiss, true);
  new MutationObserver(updateAway).observe(bar, { attributes: true, attributeFilter: ['class'] });
  var banner = document.getElementById('pwaInstallBanner');
  if (banner) new MutationObserver(updateAway).observe(banner, { attributes: true, attributeFilter: ['class', 'style'] });

  showTimer = setTimeout(show, SHOW_DELAY_MS);
})();


// ===== 짧은 진동 피드백 (탭 전환 · 복사 성공) =====
// 안드로이드 Chrome 등 navigator.vibrate를 지원하는 기기에서만 동작하고, iOS 등에서는 아무 일도 일어나지 않습니다.
// '움직임 줄이기'를 켠 사용자에게는 보내지 않습니다. 이미 선택된 탭을 다시 눌렀을 때도 울리지 않습니다.
(function () {
  var reduce = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  window.hapticTap = function () {
    try {
      if (!navigator.vibrate || (reduce && reduce.matches)) return;
      navigator.vibrate(10);
    } catch (e) {}
  };
  var TAB_SEL = '.predict-tab, .m-tab, .stat-cat-pill, .stat-group-tab, .team-info-tab-btn, .round-tab-btn, ' +
    '.scorers-mode-btn, .rank-filter-btn, .side-season-seg, .squad-view-toggle-btn, .view-toggle-btn';
  function isSelected(el) {
    return el.classList.contains('active') || el.classList.contains('is-active') || el.classList.contains('selected') ||
      el.getAttribute('aria-selected') === 'true' || el.getAttribute('aria-pressed') === 'true' || el.getAttribute('aria-current') === 'page';
  }
  // 캡처 단계에서 확인해야 onclick이 active 상태를 바꾸기 전의 값을 볼 수 있습니다.
  document.addEventListener('click', function (e) {
    var t = e.target && e.target.closest ? e.target.closest(TAB_SEL) : null;
    if (t && !isSelected(t)) window.hapticTap();
  }, true);
})();


// ===== 후원(커피) 플로팅 버튼 =====
// 우하단에 둥둥 떠 있는 커피 버튼(#coffeeFabWrap). 마크업은 index.html, 스타일은 style.css 의 같은 이름 블록에 있습니다.
// - ✕ 를 누르면 3일간 숨깁니다(nrfa-coffee-fab-dismiss-until). 설치 배너의 '닫기' 패턴과 같습니다.
// - 사이트에 들어오면 SHOW_DELAY_MS(현재 0 = 즉시) 뒤에 부드럽게 나타납니다.
// - 클릭/닫기는 GA 이벤트(coffee_fab_click / coffee_fab_dismiss)로 보냅니다.
// - 문구(aria-label, 호버 라벨)는 data-ko/en · data-aria-ko/en 이라 언어 전환을 따라갑니다.
(function () {
  var wrap = document.getElementById('coffeeFabWrap');
  var link = document.getElementById('coffeeFab');
  var closeBtn = document.getElementById('coffeeFabClose');
  if (!wrap || !link || !closeBtn) return;

  var KEY = 'nrfa-coffee-fab-dismiss-until';
  var DISMISS_DAYS = 3;
  var SHOW_DELAY_MS = 0;

  function isDismissed() {
    try {
      var until = localStorage.getItem(KEY);
      return !!(until && Date.now() < Number(until));
    } catch (e) { return false; }
  }
  function track(name) {
    try {
      if (typeof gtag === 'function') gtag('event', name, { placement: 'floating_fab', link_url: link.href });
    } catch (e) {}
  }

  if (isDismissed()) return;

  setTimeout(function () {
    wrap.hidden = false;
    // hidden 해제 직후 한 프레임 뒤에 .show 를 붙여야 페이드인 전환이 먹습니다.
    requestAnimationFrame(function () { requestAnimationFrame(function () { wrap.classList.add('show'); }); });
  }, SHOW_DELAY_MS);

  // 1) 스크롤하는 동안 숨기고, 멈춘 뒤 IDLE_MS 지나면 다시 나타납니다.
  var IDLE_MS = 900;
  var idleTimer = null;
  window.addEventListener('scroll', function () {
    wrap.classList.add('is-scrolling');
    clearTimeout(idleTimer);
    idleTimer = setTimeout(function () { wrap.classList.remove('is-scrolling'); }, IDLE_MS);
  }, { passive: true });

  // 2) 아래 화면(body[data-view] 값)에서는 버튼을 아예 숨깁니다. (사이드바/더보기 시트 후원 링크는 그대로 있습니다)
  //    화면 이름: rank, leagueRank, rounds, stats, predict, scorers, teamCompare, squad, venues, report, cup
  var HIDE_VIEWS = ['rounds'];
  function syncViewHidden() {
    var v = document.body.getAttribute('data-view') || '';
    wrap.classList.toggle('is-view-hidden', HIDE_VIEWS.indexOf(v) !== -1);
  }
  syncViewHidden();
  new MutationObserver(syncViewHidden).observe(document.body, { attributes: true, attributeFilter: ['data-view'] });

  link.addEventListener('click', function () { track('coffee_fab_click'); });
  // PC에서는 라벨("커피 한 잔 후원하기")이 항상 보이므로, 라벨을 눌러도 버튼을 누른 것과 똑같이 동작하게 합니다.
  var label = wrap.querySelector('.coffee-fab-label');
  if (label) label.addEventListener('click', function () { link.click(); });

  closeBtn.addEventListener('click', function () {
    try { localStorage.setItem(KEY, String(Date.now() + DISMISS_DAYS * 24 * 60 * 60 * 1000)); } catch (e) {}
    track('coffee_fab_dismiss');
    wrap.classList.remove('show');
    setTimeout(function () { wrap.hidden = true; }, 350);
  });
})();


// ===== 후원 링크(사이드바 하단 / 더보기 시트) 클릭 → GA 이벤트 =====
// 플로팅 버튼과 같은 coffee_fab_click 이벤트를 쓰되 placement 로 구분합니다(floating_fab / sidebar / more-sheet).
(function () {
  document.addEventListener('click', function (e) {
    var a = e.target && e.target.closest ? e.target.closest('[data-coffee-link]') : null;
    if (!a) return;
    try {
      if (typeof gtag === 'function') gtag('event', 'coffee_fab_click', { placement: a.getAttribute('data-coffee-link'), link_url: a.href });
    } catch (err) {}
  });
})();
