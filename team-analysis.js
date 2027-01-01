// =====================================================================
// Team Analysis — 구단정보 "전력분석" 탭
// =====================================================================
//
// 구성 (위에서 아래 순서 = 화면 순서)
//   1) 상대 유형별 성적      : 현재 순위 기준 상위/중위/하위권 상대 + 홈/원정 성적
//   2) 득점 패턴            : 도움 → 득점 연결 그래프 + (app.js 카드) 최강 콤비·합작률·전체 콤비 표·포지션별 득점/도움
//   3) 상대별 한 장 리포트   : 상대 하나를 골라 폼·득실·득점원·맞대결을 한 카드로
//   3-2) 선수 비교          : 선수 둘을 골라 출전·골·도움·출전 시 팀 성적을 나란히 + 레이더 차트 + 함께 뛴 경기
//   4) 교체 활용 현황        : 교체 투입 선수의 득점·도움, 교체 인원별 성적 + (app.js 카드) 선발 대비 교체 비율
//   5) 선발 조합·포메이션    : 포메이션별 성적, 포지션별 주전 고정도, 라인업 변동, 유닛 조합
//                            + (app.js 카드) 핵심 선수 영향도, 선발 조합 효과
//
// 설계 메모
// ---------------------------------------------------------------------
// - pathfinder-engine.js 와 같은 방식의 "순수 로직" 파일입니다. app.js 의 전역(leagueData,
//   roundsData, matchLineups ...)을 직접 읽지 않고, 아래 ctx 로 전부 넘겨받습니다.
//     ctx = {
//       myEn,            // 우리 팀 영문명 ('Chizumulu United FC')
//       isKorean,        // 화면 언어
//       rankedTeams,     // getRankedTeams('all') 결과 (nameEn/nameKo/pts/played/won/drawn/goalsFor/goalsAgainst)
//       roundsData, scheduledRounds, matchLineups, squadData,
//       topScorers,      // topScorersData (득점 순위, teamEn 포함)
//       assistCombos,    // (선택) data.js computeAssistCombos() 결과. 있으면 득점 네트워크가 이 값을 그대로 씁니다
//                        //   → 구단정보 다른 화면과 합작 수치가 항상 같고, 방출 선수 statKey('F9')도 구분됩니다
//       extraSections,   // (선택) { scoring, subs, lineup } app.js 가 만든 카드 HTML. 각 섹션 바로 아래에 붙습니다
//       roundLabel       // (roundKey) => "16주차" 같은 화면용 이름 (없으면 N주차)
//     }
// - 기록이 없는 항목은 0으로 채우지 않고 "기록 없음"으로 구분합니다. 라인업 이미지에 교체
//   정보가 없어서 subsIn 이 비어 있는 경기는 "교체가 없었다"가 아니라 "미입력"일 수 있습니다.
// - 몰수 경기(forfeit)는 내용 없는 3:0이므로 성적·득실 통계에서 제외하고 각주로만 알립니다.
// - 라운드 키(roundN)가 연기경기주차 때문에 화면 주차 번호와 다를 수 있어서, 화면에 찍는
//   주차 이름은 항상 ctx.roundLabel 로 만듭니다.
// =====================================================================

(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.TeamAnalysis = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ---------------------------------------------------------------------
  // 공통 유틸
  // ---------------------------------------------------------------------
  function rn(key) { return parseInt(String(key).replace('round', ''), 10); }
  function isNum(v) { return typeof v === 'number' && isFinite(v); }
  function sortedKeys(obj) {
    return Object.keys(obj || {})
      .filter(function (k) { return isFinite(rn(k)); })
      .sort(function (a, b) { return rn(a) - rn(b); });
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function fmt1(n) { return (Math.round(n * 10) / 10).toFixed(1); }
  function fmt2(n) { return (Math.round(n * 100) / 100).toFixed(2); }
  function pct(n) { return Math.round(n * 100) + '%'; }
  function shortTeam(name) { return String(name || '').replace(/\s*FC$/i, '').trim(); }
  // 선수 식별 키: 방출 선수는 'F9' 같은 statKey, 현역은 등번호. 번호만 쓰면 방출 F9 와 현역 9번이 합쳐집니다.
  function refOf(p) { return p.statKey || p.number; }
  function isRef(v) { return isNum(v) || (typeof v === 'string' && v !== ''); }
  function cmpRef(a, b) {
    var na = isNum(a), nb = isNum(b);
    if (na && nb) return a - b;
    if (na !== nb) return na ? -1 : 1;   // 현역(번호) 먼저, 방출(F키) 뒤
    return String(a).localeCompare(String(b), undefined, { numeric: true });
  }
  function sortedNums(arr) { return arr.slice().sort(cmpRef); }

  function lang(ctx) { return function (ko, en) { return ctx.isKorean ? ko : en; }; }
  function roundName(ctx, key) {
    return typeof ctx.roundLabel === 'function'
      ? ctx.roundLabel(key)
      : (lang(ctx)(rn(key) + '주차', 'Week ' + rn(key)));
  }

  // 경기 수가 이 값 미만이면 "표본 적음" 표시를 붙이고 문장을 단정적으로 쓰지 않습니다.
  var SMALL_SAMPLE = 5;
  function smallBadge(ctx, n) {
    return n < SMALL_SAMPLE
      ? ' <span class="ta-badge" title="' + esc(lang(ctx)('경기 수가 ' + SMALL_SAMPLE + '경기 미만이라 우연의 영향이 커요', 'Fewer than ' + SMALL_SAMPLE + ' games — results are noisy')) + '">' + lang(ctx)('표본 적음', 'Small sample') + '</span>'
      : '';
  }
  // 상대 유형 중 가장 강한/고전한 유형 (경기 2 이상인 유형만 비교)
  function tierExtremes(ctx, data) {
    var played = data.tiers.tiers.filter(function (x) { return x.agg.g >= 2; });
    if (played.length < 2) return null;
    var best = played.slice().sort(function (a, b) { return metric(ctx,b.agg) - metric(ctx,a.agg); })[0];
    var worst = played.slice().sort(function (a, b) { return metric(ctx,a.agg) - metric(ctx,b.agg); })[0];
    if (best === worst || metric(ctx,best.agg) === metric(ctx,worst.agg)) return null;
    return { best: best, worst: worst, small: Math.min(best.agg.g, worst.agg.g) < SMALL_SAMPLE };
  }


  function winMode(ctx) {
    return !!ctx.competitionScope && ctx.competitionScope !== 'league';
  }
  function metric(ctx,a) {
    return winMode(ctx) ? a.w / (a.g || a.apps || 1) * 100 : a.ppg;
  }
  function metricText(ctx,a) {
    return winMode(ctx) ? fmt1(metric(ctx,a)) + '%' : fmt2(a.ppg);
  }
  function metricLabel(ctx) {
    return winMode(ctx)
      ? lang(ctx)('승률','Win rate')
      : lang(ctx)('점/경기','Pts/g');
  }
  function physicalHome(ctx,m,team,side) {
    if (m.venueType != null) {
      if (!['home','away'].includes(m.venueType) ||
          ![m.homeEn,m.awayEn].includes(ctx.myEn)) return null;
      return (m.venueType === 'home') === (team === ctx.myEn);
    }
    return m.haKnown ? side : null;
  }
  function resOf(gf, ga) { return gf > ga ? 'W' : (gf < ga ? 'L' : 'D'); }

  function aggregate(list) {
    var a = { g: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0 };
    list.forEach(function (x) {
      a.g++; a.gf += x.gf; a.ga += x.ga;
      if (x.res === 'W') a.w++; else if (x.res === 'D') a.d++; else a.l++;
    });
    a.pts = a.w * 3 + a.d;
    a.ppg = a.g ? a.pts / a.g : 0;
    a.eff = a.g ? a.pts / (a.g * 3) : 0;
    a.gfpg = a.g ? a.gf / a.g : 0;
    a.gapg = a.g ? a.ga / a.g : 0;
    return a;
  }

  // ---------------------------------------------------------------------
  // 경기 목록 만들기
  // ---------------------------------------------------------------------
  // roundsData(완료 라운드) + scheduledRounds(진행 중 라운드에서 이미 스코어가 들어온 경기)
  // 에서 "결과가 있는 경기"를 전부 모읍니다. 같은 roundKey 가 두 곳에 있으면 roundsData 우선.
  function collectPlayedMatches(ctx) {
    var out = [];
    var seen = {};
    [ctx.roundsData, ctx.scheduledRounds].forEach(function (src) {
      sortedKeys(src).forEach(function (key) {
        if (seen[key]) return;
        var played = false;
        (src[key] || []).forEach(function (m) {
          if (m.byeKo || m.byeEn) return;
          if (!isNum(m.homeScore) || !isNum(m.awayScore)) return;
          played = true;
          out.push({ roundKey: key, round: rn(key), m: m });
        });
        if (played || src === ctx.roundsData) seen[key] = true;
      });
    });
    (ctx.cupFixtures || []).forEach(function (fixture) {
      var m = fixture.match;
      if (m.postponed || !isNum(m.homeScore) || !isNum(m.awayScore)) return;
      out.push({ roundKey: fixture.key, m: m, cup: true });
    });
    if (ctx.competitionScope && ctx.competitionScope !== 'league') {
      out.sort(function (a, b) {
        return String(a.m.kickoffDate || '').localeCompare(String(b.m.kickoffDate || ''));
      });
      out.forEach(function (entry, index) { entry.round = index + 1; });
    }
    return out;
  }

  function gameFromMatch(entry, teamEn, ctx) {
    var m = entry.m;
    var home = m.homeEn === teamEn, away = m.awayEn === teamEn;
    if (!home && !away) return null;
    var gf = home ? m.homeScore : m.awayScore;
    var ga = home ? m.awayScore : m.homeScore;
    var penalty = entry.cup && gf === ga && /^\d+\s*:\s*\d+$/.test(m.pso || '') ? m.pso.split(':').map(Number) : null;
    return {
      roundKey: entry.roundKey, round: entry.round, home: entry.cup ? physicalHome(ctx,m,teamEn,home) : home,
      oppEn: home ? m.awayEn : m.homeEn,
      oppKo: home ? m.awayKo : m.homeKo,
      gf: gf, ga: ga, res: penalty ? resOf(penalty[home ? 0 : 1], penalty[home ? 1 : 0]) : resOf(gf, ga),
      forfeit: !!m.forfeit, date: m.kickoffDate || null
    };
  }

  function buildGames(ctx, teamEn, withLineups) {
    var games = [];
    collectPlayedMatches(ctx).forEach(function (e) {
      var g = gameFromMatch(e, teamEn, ctx);
      if (g) games.push(g);
    });
    if (withLineups) {
      var perKey = {};
      games.forEach(function (g) { perKey[g.roundKey] = (perKey[g.roundKey] || 0) + 1; });
      games.forEach(function (g) {
        var lu = (ctx.matchLineups || {})[g.roundKey];
        if (!lu) return;
        // 같은 주차에 우리 경기가 둘(예: 연기경기주차)이면 상대 이름으로 짝을 맞춥니다.
        if (lu.opponentKo === g.oppKo || (perKey[g.roundKey] === 1 && !g.forfeit)) g.lineup = lu;
      });
    }
    return games;
  }

  function rankInfo(ctx) {
    var map = {};
    var list = ctx.rankedTeams || [];
    list.forEach(function (t, i) { map[t.nameEn] = i + 1; });
    // 상대 유형은 우리 팀을 뺀 팀들로 3등분합니다(우리가 상위권이어도 상위권 상대가 줄어들지 않게).
    var others = list.filter(function (t) { return t.nameEn !== ctx.myEn; });
    var n = others.length;
    var third = Math.ceil(n / 3);
    var pos = {};   // 우리 팀을 뺀 순번
    others.forEach(function (t, i) { pos[t.nameEn] = i + 1; });
    function tierOf(en) {
      var r = pos[en];
      if (!r) return null;
      if (r <= third) return 'top';
      if (r > n - third) return 'bottom';
      return 'mid';
    }
    // 화면에 찍는 순위 범위는 실제 리그 순위(우리 팀 자리 포함)로 보여줍니다.
    function rangeOf(key) {
      var ranks = others.filter(function (t) { return tierOf(t.nameEn) === key; })
        .map(function (t) { return map[t.nameEn]; });
      return ranks.length ? { from: Math.min.apply(null, ranks), to: Math.max.apply(null, ranks), n: ranks.length } : null;
    }
    return { map: map, total: list.length, othersTotal: n, third: third, tierOf: tierOf, rangeOf: rangeOf };
  }

  // ---------------------------------------------------------------------
  // 선수 이름 표시 (등번호 → 이름)
  // ---------------------------------------------------------------------
  function makeNamer(ctx) {
    var byNum = {};
    (ctx.squadData || []).forEach(function (p) { byNum[p.number] = p; });
    // 방출 선수는 'F'+번호 키로 별도 등록해 같은 번호의 현역 선수와 이름이 섞이지 않게 합니다.
    (ctx.formerSquadData || []).forEach(function (p) { byNum['F' + p.number] = p; });
    // 라인업에만 나오는 선수(방출 등)도 이름을 찾도록 라인업 이름을 보조로 씁니다.
    Object.keys(ctx.matchLineups || {}).forEach(function (k) {
      var lu = ctx.matchLineups[k];
      (lu.starters || []).concat(lu.subsIn || []).forEach(function (p) {
        var k = p.statKey || p.number;   // 방출 선수는 'F9' 같은 statKey 로 현역 선수와 구분
        if (!byNum[k] && p.nameKo) byNum[k] = { number: p.number, nameKo: p.nameKo, nameEn: p.nameEn };
      });
    });
    var firstKo = {};
    Object.keys(byNum).forEach(function (n) {
      var f = String(byNum[n].nameKo || '').split(/\s+/)[0];
      firstKo[f] = (firstKo[f] || 0) + 1;
    });
    return function (num, full) {
      var p = byNum[num];
      if (!p) return '#' + num;
      if (ctx.isKorean) {
        var ko = String(p.nameKo || '#' + num);
        var f = ko.split(/\s+/)[0];
        return (full || firstKo[f] > 1) ? ko : f;
      }
      var en = String(p.nameEn || p.nameKo || '#' + num);
      return full ? en : en.split(/\s+/)[0];
    };
  }

  // =====================================================================
  // 1) 상대 유형별 성적
  // =====================================================================
  function computeOpponentTiers(ctx, games) {
    var ri = rankInfo(ctx);
    var real = games.filter(function (g) { return !g.forfeit; });
    var forfeits = games.length - real.length;
    var tiers = ['top', 'mid', 'bottom'].map(function (key) {
      var list = real.filter(function (g) { return ri.tierOf(g.oppEn) === key; });
      var rg = ri.rangeOf(key) || { from: 0, to: 0, n: 0 };
      return { key: key, from: rg.from, to: rg.to, teams: rg.n, list: list, agg: aggregate(list) };
    });
    return {
      tiers: tiers,
      home: aggregate(real.filter(function (g) { return g.home; })),
      away: aggregate(real.filter(function (g) { return g.home === false; })),
      all: aggregate(real),
      forfeits: forfeits,
      rank: ri
    };
  }

  // =====================================================================
  // 2) 득점 패턴 네트워크
  // =====================================================================
  function playersOf(lu) { return (lu.starters || []).concat(lu.subsIn || []); }

  // 원형 배치는 노드가 많으면 라벨이 겹칩니다. 이 값을 넘으면 상위 NETWORK_TOP_N 명만 그리고 나머지는 "기타"로 묶습니다.
  var NETWORK_MAX_NODES = 15;
  var NETWORK_TOP_N = 12;
  var OTHER_KEY = '__other';

  function groupNetworkNodes(nw) {
    if (nw.nodes.length <= NETWORK_MAX_NODES) return { nodes: nw.nodes, edges: nw.edges, grouped: 0, total: nw.nodes.length };
    var kept = nw.nodes.slice(0, NETWORK_TOP_N);      // nodes 는 (득점+도움) 순으로 이미 정렬돼 있음
    var rest = nw.nodes.slice(NETWORK_TOP_N);
    var keepSet = {};
    kept.forEach(function (nd) { keepSet[nd.number] = true; });
    var other = { number: OTHER_KEY, label: '+' + rest.length, other: true, members: rest.length, goals: 0, assists: 0, unassisted: 0 };
    rest.forEach(function (nd) { other.goals += nd.goals; other.assists += nd.assists; other.unassisted += nd.unassisted; });
    var merged = {};
    nw.edges.forEach(function (e) {
      var f = keepSet[e.from] ? e.from : OTHER_KEY, t = keepSet[e.to] ? e.to : OTHER_KEY;
      if (f === OTHER_KEY && t === OTHER_KEY) return;   // 기타 안에서 오간 연결은 그리지 않음
      var k = f + '>' + t;
      if (!merged[k]) merged[k] = { from: f, to: t, count: 0 };
      merged[k].count += e.count;
    });
    var edges = Object.keys(merged).map(function (k) { return merged[k]; }).sort(function (a, b) { return b.count - a.count; });
    return { nodes: kept.concat([other]), edges: edges, grouped: rest.length, total: nw.nodes.length };
  }

  function computeScoringNetwork(ctx) {
    var edges = {};       // 'a>b' → { from, to, count }
    var unassisted = {};  // scorer → count
    var goalsBy = {}, assistsBy = {}, receivedBy = {};
    var totalGoals = 0, assisted = 0;
    var shared = ctx.assistCombos || null;   // data.js computeAssistCombos() 결과(있으면 합작 수치의 단일 출처)
    Object.keys(ctx.matchLineups || {}).forEach(function (key) {
      var lu = ctx.matchLineups[key];
      playersOf(lu).forEach(function (p) {
        var who = p.statKey || p.number;   // 방출 선수('F9')가 같은 번호의 현역 선수와 합쳐지지 않도록
        (p.goals || []).forEach(function (g, i) {
          totalGoals++;
          goalsBy[who] = (goalsBy[who] || 0) + 1;
          if (shared) return;
          var a = (p.assists || [])[i];
          if (isRef(a)) {
            assisted++;
            assistsBy[a] = (assistsBy[a] || 0) + 1;
            receivedBy[who] = (receivedBy[who] || 0) + 1;
            var k = a + '>' + who;
            if (!edges[k]) edges[k] = { from: a, to: who, count: 0 };
            edges[k].count++;
          } else {
            unassisted[who] = (unassisted[who] || 0) + 1;
          }
        });
      });
    });
    if (shared) {
      assisted = shared.assistedGoals || 0;
      (shared.combos || []).forEach(function (c) {
        edges[c.from + '>' + c.to] = { from: c.from, to: c.to, count: c.count };
        assistsBy[c.from] = (assistsBy[c.from] || 0) + c.count;
        receivedBy[c.to] = (receivedBy[c.to] || 0) + c.count;
      });
      Object.keys(goalsBy).forEach(function (n) {
        unassisted[n] = Math.max(0, goalsBy[n] - (receivedBy[n] || 0));
      });
    }
    var nodeSet = {};
    Object.keys(goalsBy).forEach(function (n) { nodeSet[n] = true; });
    Object.keys(assistsBy).forEach(function (n) { nodeSet[n] = true; });
    var nodes = Object.keys(nodeSet).map(function (n) {
      return {
        number: /^\d+$/.test(n) ? Number(n) : n,       // 'F9' 같은 키는 문자열 그대로
        label: String(n).replace(/^F/, ''),            // 화면에는 등번호만
        goals: goalsBy[n] || 0, assists: assistsBy[n] || 0,
        unassisted: unassisted[n] || 0
      };
    }).sort(function (a, b) {
      return (b.goals + b.assists) - (a.goals + a.assists) || b.goals - a.goals ||
        (Number(a.label) - Number(b.label)) || String(a.number).localeCompare(String(b.number));
    });
    var edgeList = Object.keys(edges).map(function (k) { return edges[k]; })
      .sort(function (a, b) { return b.count - a.count; });
    return {
      nodes: nodes, edges: edgeList,
      totalGoals: totalGoals, assisted: assisted,
      unassistedTotal: totalGoals - assisted
    };
  }

  // 득점 시간(분) 입력률. 라인업의 goals 항목은 "8'", "45+3'" 처럼 쓰고, 모르면 "-" 입니다.
  var GOAL_TIME_MIN_SHARE = 0.6;   // 이 비율 이상 입력돼야 시간대 분포를 보여줍니다.
  var GOAL_BANDS = [[1, 15], [16, 30], [31, 45], [46, 60], [61, 75], [76, 999]];
  function parseGoalMinute(v) {
    var m = /^\s*(\d{1,3})(?:\s*\+\s*\d+)?\s*'?\s*$/.exec(String(v == null ? '' : v));
    return m ? parseInt(m[1], 10) : null;
  }
  function computeGoalTimes(ctx) {
    var total = 0, timed = 0, bands = GOAL_BANDS.map(function () { return 0; });
    var missing = {};   // roundKey → 시간이 빠진 골 수
    Object.keys(ctx.matchLineups || {}).forEach(function (key) {
      playersOf(ctx.matchLineups[key]).forEach(function (p) {
        (p.goals || []).forEach(function (g) {
          total++;
          var m = parseGoalMinute(g);
          if (m === null || m < 1) { missing[key] = (missing[key] || 0) + 1; return; }
          timed++;
          for (var i = 0; i < GOAL_BANDS.length; i++) {
            if (m >= GOAL_BANDS[i][0] && m <= GOAL_BANDS[i][1]) { bands[i]++; break; }
          }
        });
      });
    });
    var missingKeys = Object.keys(missing).sort(function (a, b) { return rn(a) - rn(b); });
    return { total: total, timed: timed, share: total ? timed / total : 0, bands: bands, missingKeys: missingKeys, ready: total > 0 && timed / total >= GOAL_TIME_MIN_SHARE };
  }

  // =====================================================================
  // 3) 상대별 한 장 리포트
  // =====================================================================
  function leagueGoalAverages(ctx) {
    var goals = 0, teamGames = 0, blanks = 0;
    collectPlayedMatches(ctx).forEach(function (e) {
      if (e.m.forfeit) return;
      goals += e.m.homeScore + e.m.awayScore;
      teamGames += 2;
      if (e.m.homeScore === 0) blanks++;
      if (e.m.awayScore === 0) blanks++;
    });
    // 한 경기에서 한 팀이 무득점이면 상대는 무실점이므로, 리그 전체로는 무득점 비율 = 무실점 비율입니다.
    return {
      gpg: teamGames ? goals / teamGames : 0,
      csRate: teamGames ? blanks / teamGames : 0,
      ftsRate: teamGames ? blanks / teamGames : 0
    };
  }

  function nextFixtureAgainst(ctx, oppEn) {
    var candidates = [];
    var keys = sortedKeys(ctx.scheduledRounds);
    for (var i = 0; i < keys.length; i++) {
      var list = ctx.scheduledRounds[keys[i]] || [];
      for (var j = 0; j < list.length; j++) {
        var m = list[j];
        if (m.byeKo || m.byeEn || m.postponed) continue;
        if (isNum(m.homeScore) && isNum(m.awayScore)) continue;
        var meHome = m.homeEn === ctx.myEn, meAway = m.awayEn === ctx.myEn;
        if (!meHome && !meAway) continue;
        var opp = meHome ? m.awayEn : m.homeEn;
        if (oppEn && opp !== oppEn) continue;
        candidates.push({
          roundKey: keys[i], oppEn: opp, oppKo: meHome ? m.awayKo : m.homeKo,
          meHome: meHome, date: m.kickoffDate || null, time: m.kickoffTime || null
        });
      }
    }
    (ctx.cupFixtures || []).forEach(function (fixture) {
      var m = fixture.match;
      if (m.postponed || (isNum(m.homeScore) && isNum(m.awayScore))) return;
      var home = m.homeEn === ctx.myEn;
      if (!home && m.awayEn !== ctx.myEn) return;
      var opp = home ? m.awayEn : m.homeEn;
      if (oppEn && opp !== oppEn) return;
      candidates.push({ roundKey: fixture.key, oppEn: opp, oppKo: home ? m.awayKo : m.homeKo,
        meHome: physicalHome(ctx,m,ctx.myEn,home), date: m.kickoffDate || null, time: m.kickoffTime || null });
    });
    if (ctx.competitionScope && ctx.competitionScope !== 'league') {
      candidates.sort(function (a, b) { return String(a.date || '9999').localeCompare(String(b.date || '9999')); });
    }
    return candidates[0] || null;
  }

  function computeOpponentReport(ctx, oppEn, myGames) {
    var team = (ctx.opponents || ctx.rankedTeams || []).find(function (t) { return t.nameEn === oppEn; });
    if (!team) return null;
    var ri = rankInfo(ctx);
    var all = buildGames(ctx, oppEn, false);
    var real = all.filter(function (g) { return !g.forfeit; });
    var recent = real.slice(-5);
    var agg = aggregate(real);
    var home = aggregate(real.filter(function (g) { return g.home; }));
    var away = aggregate(real.filter(function (g) { return g.home === false; }));
    var cs = real.filter(function (g) { return g.ga === 0; }).length;
    var fts = real.filter(function (g) { return g.gf === 0; }).length;
    var scorers = (ctx.topScorers || [])
      .filter(function (s) { return s.teamEn === oppEn; })
      .slice(0, 3);
    var h2h = myGames.filter(function (g) { return g.oppEn === oppEn; });
    var next = nextFixtureAgainst(ctx, oppEn);
    var tierKey = ri.tierOf(oppEn);
    var tierAgg = aggregate(myGames.filter(function (g) {
      return Boolean(tierKey) && !g.forfeit && ri.tierOf(g.oppEn) === tierKey;
    }));
    return {
      team: team, rank: ri.map[oppEn], total: ri.total, tierKey: tierKey,
      agg: agg, home: home, away: away, recent: recent,
      cleanSheets: cs, failedToScore: fts,
      scorers: scorers, h2h: h2h, next: next,
      forfeits: all.length - real.length,
      myTierAgg: tierAgg,
      league: leagueGoalAverages(ctx)
    };
  }

  // =====================================================================
  // 4) 교체 활용 현황 (인과가 아니라 서술: 뒤지는 경기에서 교체를 더 쓰는 경향이 섞여 있음)
  // =====================================================================
  function computeSubstitutions(ctx, games) {
    var withLu = games.filter(function (g) { return g.lineup && !g.forfeit; });
    var perPlayer = {};
    var inMin = { first: 0, second: 0, unknown: 0 };
    var totalGoals = 0, subGoals = 0, subAssists = 0, subApps = 0;
    var recordedGames = 0;
    var buckets = { none: [], unknown: [], few: [], many: [] };

    withLu.forEach(function (g) {
      var lu = g.lineup;
      var subs = lu.subsIn || [];
      var subSet = {};
      subs.forEach(function (s) { subSet[refOf(s)] = s; });
      // 교체 0명은 벤치 명단(subsUnused)이 입력돼 있을 때만 "0명 확정"으로 봅니다. 둘 다 비어 있으면 미입력.
      var confirmedNone = subs.length === 0 && (lu.subsUnused || []).length > 0;
      if (subs.length || confirmedNone) recordedGames++;
      buckets[subs.length === 0 ? (confirmedNone ? 'none' : 'unknown') : (subs.length <= 3 ? 'few' : 'many')].push(g);
      subs.forEach(function (s) {
        subApps++;
        var sk = refOf(s);
        var pp = perPlayer[sk] || (perPlayer[sk] = { key: sk, number: s.number, apps: 0, goals: 0, assists: 0 });
        pp.apps++;
        pp.goals += (s.goals || []).length;
        if (/전반/.test(s.inMin || '')) inMin.first++;
        else if (/후반/.test(s.inMin || '')) inMin.second++;
        else inMin.unknown++;
      });
      playersOf(lu).forEach(function (p) {
        (p.goals || []).forEach(function (_, i) {
          totalGoals++;
          if (subSet[refOf(p)]) subGoals++;
          var a = (p.assists || [])[i];
          if (isRef(a) && subSet[a]) {
            subAssists++;
            perPlayer[a].assists++;
          }
        });
      });
    });

    var players = Object.keys(perPlayer).map(function (k) { return perPlayer[k]; })
      .sort(function (a, b) {
        return (b.goals + b.assists) - (a.goals + a.assists) || b.apps - a.apps || cmpRef(a.key, b.key);
      });
    return {
      matches: withLu.length, recordedGames: recordedGames, subApps: subApps,
      avgSubs: recordedGames ? subApps / recordedGames : 0,
      totalGoals: totalGoals, subGoals: subGoals, subAssists: subAssists,
      inMin: inMin, players: players,
      buckets: {
        none: aggregate(buckets.none), unknown: aggregate(buckets.unknown), few: aggregate(buckets.few), many: aggregate(buckets.many)
      }
    };
  }

  // =====================================================================
  // 5) 선발 조합·포메이션
  // =====================================================================
  var POS_ORDER = ['GK', 'LB', 'LWB', 'LCB', 'CB', 'RCB', 'RB', 'RWB', 'CDM', 'LDM', 'RDM',
    'LCM', 'CM', 'RCM', 'LM', 'RM', 'CAM', 'LW', 'RW', 'LF', 'RF', 'SS', 'CF', 'ST'];
  var UNIT_POS = {
    def: ['GK', 'LB', 'LWB', 'LCB', 'CB', 'RCB', 'RB', 'RWB'],
    mid: ['CDM', 'LDM', 'RDM', 'LCM', 'CM', 'RCM', 'LM', 'RM', 'CAM'],
    att: ['LW', 'RW', 'LF', 'RF', 'SS', 'CF', 'ST']
  };

  function computeLineupAnalysis(ctx, games) {
    var withLu = games.filter(function (g) { return g.lineup && !g.forfeit; });
    var seq = withLu.slice().sort(function (a, b) { return a.round - b.round; });

    // 포메이션별 성적
    var byForm = {};
    withLu.forEach(function (g) {
      var f = g.lineup.formation || '-';
      (byForm[f] = byForm[f] || []).push(g);
    });
    var formations = Object.keys(byForm).map(function (f) {
      return { formation: f, agg: aggregate(byForm[f]) };
    }).sort(function (a, b) { return b.agg.g - a.agg.g; });

    // 포지션별 주전 고정도
    var slotMap = {};
    withLu.forEach(function (g) {
      (g.lineup.starters || []).forEach(function (p) {
        var s = slotMap[p.pos] || (slotMap[p.pos] = { pos: p.pos, total: 0, by: {} });
        s.total++;
        var pk = refOf(p);
        s.by[pk] = (s.by[pk] || 0) + 1;
      });
    });
    var slots = Object.keys(slotMap).map(function (pos) {
      var s = slotMap[pos];
      var players = Object.keys(s.by).map(function (n) { var k = /^\d+$/.test(n) ? Number(n) : n; return { key: k, count: s.by[n] }; })
        .sort(function (a, b) { return b.count - a.count || cmpRef(a.key, b.key); });
      return { pos: pos, total: s.total, players: players, share: players[0].count / s.total };
    }).sort(function (a, b) {
      var ia = POS_ORDER.indexOf(a.pos), ib = POS_ORDER.indexOf(b.pos);
      return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
    });

    // 직전 경기 대비 선발 변경 인원
    var changes = [];
    for (var i = 0; i < seq.length; i++) {
      var cur = (seq[i].lineup.starters || []).map(refOf);
      var item = { game: seq[i], changes: null, ins: [], outs: [] };
      if (i > 0) {
        var prev = (seq[i - 1].lineup.starters || []).map(refOf);
        item.ins = cur.filter(function (n) { return prev.indexOf(n) < 0; });
        item.outs = prev.filter(function (n) { return cur.indexOf(n) < 0; });
        item.changes = item.ins.length;
      }
      changes.push(item);
    }
    var compared = changes.filter(function (c) { return c.changes !== null; });
    var stable = compared.filter(function (c) { return c.changes <= 2; }).map(function (c) { return c.game; });
    var shuffled = compared.filter(function (c) { return c.changes >= 3; }).map(function (c) { return c.game; });

    // 베스트 11 반복
    var xiMap = {};
    seq.forEach(function (g) {
      var key = sortedNums((g.lineup.starters || []).map(refOf)).join(',');
      (xiMap[key] = xiMap[key] || []).push(g);
    });
    var repeatXI = Object.keys(xiMap).map(function (k) { return xiMap[k]; })
      .sort(function (a, b) { return b.length - a.length; })[0] || [];

    // 유닛(수비/중원/공격) 조합
    function unitCombos(posList) {
      var map = {};
      withLu.forEach(function (g) {
        var nums = (g.lineup.starters || [])
          .filter(function (p) { return posList.indexOf(p.pos) >= 0; })
          .map(refOf);
        if (!nums.length) return;
        var key = sortedNums(nums).join(',');
        (map[key] = map[key] || { nums: sortedNums(nums), list: [] }).list.push(g);
      });
      return Object.keys(map).map(function (k) {
        return { nums: map[k].nums, agg: aggregate(map[k].list) };
      }).sort(function (a, b) { return b.agg.g - a.agg.g || metric(ctx,b.agg) - metric(ctx,a.agg); });
    }

    return {
      matches: withLu.length, formations: formations, slots: slots,
      changes: changes,
      avgChanges: compared.length
        ? compared.reduce(function (s, c) { return s + c.changes; }, 0) / compared.length : 0,
      stableAgg: aggregate(stable), shuffledAgg: aggregate(shuffled),
      repeatXI: repeatXI,
      units: { def: unitCombos(UNIT_POS.def), mid: unitCombos(UNIT_POS.mid), att: unitCombos(UNIT_POS.att) }
    };
  }

  // =====================================================================
  // 전체 계산
  // =====================================================================
  function compute(ctx) {
    var games = buildGames(ctx, ctx.myEn, true);
    return {
      games: games,
      tiers: computeOpponentTiers(ctx, games),
      network: computeScoringNetwork(ctx),
      goalTimes: computeGoalTimes(ctx),
      subs: computeSubstitutions(ctx, games),
      lineup: computeLineupAnalysis(ctx, games),
      players: computePlayerStats(ctx)
    };
  }

  // =====================================================================
  // 렌더링 (HTML 문자열)
  // =====================================================================
  var CHIP_CLASS = { W: 'ta-chip-w', D: 'ta-chip-d', L: 'ta-chip-l' };

  function resText(ctx, r) {
    var T = lang(ctx);
    return r === 'W' ? T('승', 'W') : (r === 'D' ? T('무', 'D') : T('패', 'L'));
  }
  function record(ctx, a) {
    var T = lang(ctx);
    return T(a.w + '승 ' + a.d + '무 ' + a.l + '패', a.w + 'W ' + a.d + 'D ' + a.l + 'L');
  }
  function resultChip(ctx, g, withOpp) {
    var T = lang(ctx);
    var opp = ctx.isKorean ? g.oppKo : g.oppEn;
    var title = (g.home == null ? '' : (g.home ? T('홈', 'H') : T('원정', 'A')) + ' ') + shortTeam(opp) + ' ' + g.gf + '-' + g.ga;
    return '<span class="ta-chip ' + CHIP_CLASS[g.res] + '" title="' + esc(title) + '">' +
      (withOpp ? '<span class="ta-chip-opp">' + esc(shortTeam(opp)) + '</span>' : '') +
      '<span class="ta-chip-main">' + resText(ctx, g.res) +
      (withOpp ? ' ' + g.gf + '-' + g.ga : '') + '</span></span>';
  }
  // 제목은 바로 위 sectionTitle 이 이미 보여주므로 카드 안에서는 다시 찍지 않습니다(title 인자는 호환용).
  // 표는 좁은 화면에서 카드 폭을 밀어내지 않도록 가로 스크롤 래퍼로 감쌉니다.
  function wrapTables(html) {
    return String(html).replace(/<table class="ta-table">/g, '<div class="ta-table-wrap"><table class="ta-table">').replace(/<\/table>/g, '</table></div>');
  }
  function card(title, body, note) {
    return '<div class="ti-card ta-card">' + wrapTables(body) +
      (note ? '<div class="ta-note">' + note + '</div>' : '') + '</div>';
  }
  function analysisPanel(id, title, icon, content) {
    var T = lang(CUR_CTX);
    var share = id === 'taSecPlayers' ? '<button type="button" class="analysis-share" onclick="shareAnalysisView(\'player-comparison\')">' +
      T('선수 비교 공유', 'Share player comparison') + '</button>' : '';
    return '<details class="ux-panel" id="' + id + '"><summary><span aria-hidden="true">' + icon + '</span>' + title +
      '</summary><div class="ux-panel-body">' + share + content +
      '<button type="button" class="ta-top-link" data-target="taSummary">' + T('↑ 요약으로 돌아가기', '↑ Back to summary') + '</button></div></details>';
  }
  var CUR_CTX = { isKorean: true };   // sectionTitle 이 언어를 알 수 있게 render() 가 채워 둡니다
  function empty(msg) { return '<div class="ta-empty">' + msg + '</div>'; }
  function bar(ratio, cls) {
    return '<span class="ta-bar"><span class="ta-bar-fill ' + (cls || '') + '" style="width:' +
      Math.max(0, Math.min(100, Math.round(ratio * 100))) + '%"></span></span>';
  }

  // ---- 1) ----
  function renderTiers(ctx, data) {
    var T = lang(ctx);
    var t = data.tiers;
    if (!t.all.g) return card(T('상대 유형별 성적', 'Results by Opponent Level'), empty(T('아직 집계할 경기가 없어요.', 'No matches to analyse yet.')));
    var tierName = { top: T('상위권', 'Top'), mid: T('중위권', 'Middle'), bottom: T('하위권', 'Bottom') };
    var rows = t.tiers.map(function (x) {
      var a = x.agg;
      var range = !x.from ? '' : (x.from === x.to ? T(x.from + '위', '#' + x.from) : T(x.from + '~' + x.to + '위', '#' + x.from + '-' + x.to));
      if (!a.g) {
        return '<div class="ta-tier-row"><div class="ta-tier-head"><b>' + tierName[x.key] + '</b> <span class="ta-dim">' + range + '</span></div>' +
          '<div class="ta-dim">' + T('아직 맞붙은 경기가 없어요.', 'No matches yet.') + '</div></div>';
      }
      return '<div class="ta-tier-row">' +
        '<div class="ta-tier-head"><b>' + tierName[x.key] + '</b> <span class="ta-dim">' + range + '</span>' +
        '<span class="ta-tier-rec">' + T(a.g + '경기 · ', a.g + ' played · ') + record(ctx, a) + smallBadge(ctx, a.g) + '</span></div>' +
        '<div class="ta-tier-bar">' + bar(winMode(ctx) ? metric(ctx,a)/100 : a.eff, x.key === 'top' ? 'ta-fill-top' : '') +
        '<span class="ta-tier-ppg">' + metricText(ctx,a) + '<small> ' + (winMode(ctx) ? '' : T('점/경기','pts/g')) + '</small></span></div>' +
        '<div class="ta-tier-goals">' + T('득점 ', 'GF ') + a.gf + ' (' + fmt1(a.gfpg) + ') · ' + T('실점 ', 'GA ') + a.ga + ' (' + fmt1(a.gapg) + ')</div>' +
        '<div class="ta-chips">' + x.list.map(function (g) { return resultChip(ctx, g, true); }).join('') + '</div>' +
        '</div>';
    }).join('');

    var insight = '';
    var ex = tierExtremes(ctx, data);
    if (ex) {
      var bn = tierName[ex.best.key], wn = tierName[ex.worst.key];
      var bp = metricText(ctx,ex.best.agg), wp = metricText(ctx,ex.worst.agg);
      insight = '<div class="ta-insight">' + (ex.small
        ? T('유형별 경기 수가 적어 참고용이에요. 지금까지는 ' + bn + ' 상대에게 가장 좋은 성적(' + bp + (winMode(ctx) ? '' : '점/경기') + '), ' + wn + ' 상대에게 가장 부진한 성적(' + wp + (winMode(ctx) ? '' : '점/경기') + ')을 냈어요.',
            'Small samples, so indicative only: so far the best return is against ' + bn + ' teams (' + bp + (winMode(ctx) ? '' : ' pts/g') + ') and the weakest against ' + wn + ' teams (' + wp + (winMode(ctx) ? '' : ' pts/g') + ').')
        : T('가장 강한 상대 유형은 ' + bn + '(' + bp + (winMode(ctx) ? '' : '점/경기') + '), 가장 고전한 유형은 ' + wn + '(' + wp + (winMode(ctx) ? '' : '점/경기') + ')예요.',
            'Best against ' + bn + ' (' + bp + (winMode(ctx) ? '' : ' pts/g') + '); toughest against ' + wn + ' (' + wp + (winMode(ctx) ? '' : ' pts/g') + ').')) + '</div>';
    }

    var note = T('상대 구분은 현재 리그 순위 기준이며, 우리 팀을 뺀 ' + t.rank.othersTotal + '팀을 3등분했어요.', 'Opponents are grouped by current league rank, splitting the ' + t.rank.othersTotal + ' other teams into thirds (our own team excluded).') +
      (t.forfeits ? ' ' + T('몰수 경기 ' + t.forfeits + '경기는 제외했어요.', t.forfeits + ' forfeit match(es) excluded.') : '');
    return card(T('상대 유형별 성적', 'Results by Opponent Level'), rows + insight, note);
  }

  // ---- 2) ----
  function renderNetwork(ctx, data) {
    var T = lang(ctx);
    var title = T('득점 패턴 네트워크', 'Scoring Network');
    var nw = data.network;
    if (!nw.totalGoals) return card(title, empty(T('라인업에 기록된 골이 아직 없어요.', 'No goals recorded in lineups yet.')));
    var baseName = makeNamer(ctx);
    var view = groupNetworkNodes(nw);
    var name = function (k, full) { return k === OTHER_KEY ? T('기타 ' + view.grouped + '명', 'Others (' + view.grouped + ')') : baseName(k, full); };
    var W = 460, H = 400, cx = W / 2, cy = H / 2 - 4, R = 124;
    var n = view.nodes.length;
    var pos = {};
    view.nodes.forEach(function (nd, i) {
      var ang = -Math.PI / 2 + (2 * Math.PI * i) / n;
      nd.r = 11 + 3 * Math.sqrt(nd.goals + nd.assists);
      nd.x = cx + R * Math.cos(ang); nd.y = cy + R * Math.sin(ang); nd.ang = ang;
      pos[nd.number] = nd;
    });
    var maxGoals = Math.max.apply(null, view.nodes.filter(function (x) { return !x.other; }).map(function (x) { return x.goals; }));

    var edgesSvg = view.edges.map(function (e) {
      var a = pos[e.from], b = pos[e.to];
      if (!a || !b) return '';
      var dx = b.x - a.x, dy = b.y - a.y;
      var mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      var len = Math.sqrt(dx * dx + dy * dy) || 1;
      var px = -dy / len, py = dx / len;
      var qx = mx + (cx - mx) * 0.4 + px * 14, qy = my + (cy - my) * 0.4 + py * 14;
      function unit(x, y) { var l = Math.sqrt(x * x + y * y) || 1; return [x / l, y / l]; }
      var us = unit(qx - a.x, qy - a.y), ue = unit(b.x - qx, b.y - qy);
      var sx = a.x + us[0] * (a.r + 1), sy = a.y + us[1] * (a.r + 1);
      var ex = b.x - ue[0] * (b.r + 4), ey = b.y - ue[1] * (b.r + 4);
      var sw = Math.min(6, 1.6 + (e.count - 1) * 1.6);
      return '<path class="ta-edge" data-from="' + e.from + '" data-to="' + e.to + '" d="M' + sx.toFixed(1) + ' ' + sy.toFixed(1) +
        ' Q' + qx.toFixed(1) + ' ' + qy.toFixed(1) + ' ' + ex.toFixed(1) + ' ' + ey.toFixed(1) +
        '" stroke-width="' + sw.toFixed(1) + '" marker-end="url(#taArrow)"><title>' +
        esc(name(e.from) + ' → ' + name(e.to) + ' ×' + e.count) + '</title></path>';
    }).join('');

    var nodesSvg = view.nodes.map(function (nd) {
      var cos = Math.cos(nd.ang), sin = Math.sin(nd.ang);
      var anchor = cos > 0.3 ? 'start' : (cos < -0.3 ? 'end' : 'middle');
      var lx = nd.x, ly, subDy = 13;
      if (anchor === 'middle') {
        // 위/아래에 놓인 노드는 라벨이 원과 겹치지 않도록 원 바깥으로 충분히 밀어냅니다.
        ly = sin > 0 ? nd.y + nd.r + 15 : nd.y - nd.r - 17;
      } else {
        // 좌/우 노드는 원 옆에 수평으로 붙이고, 이름+도움 두 줄이 원의 세로 중앙에 오게 맞춥니다.
        lx = nd.x + (cos > 0 ? 1 : -1) * (nd.r + 7);
        ly = nd.y - 1;
      }
      var top = !nd.other && nd.goals === maxGoals && maxGoals > 0;
      var sub = nd.goals + T('골 ', 'G ') + nd.assists + T('도움', 'A');
      return '<g class="ta-node' + (top ? ' ta-node-top' : '') + '" data-n="' + nd.number + '" tabindex="0" role="button" aria-label="' + esc(name(nd.number, true) + ' ' + sub) + '">' +
        '<circle cx="' + nd.x.toFixed(1) + '" cy="' + nd.y.toFixed(1) + '" r="' + nd.r.toFixed(1) + '"></circle>' +
        '<text class="ta-node-num" x="' + nd.x.toFixed(1) + '" y="' + (nd.y + 3.5).toFixed(1) + '" text-anchor="middle">' + nd.label + '</text>' +
        '<text class="ta-node-label" x="' + lx.toFixed(1) + '" y="' + ly.toFixed(1) + '" text-anchor="' + anchor + '">' + esc(name(nd.number)) + '</text>' +
        '<text class="ta-node-sub" x="' + lx.toFixed(1) + '" y="' + (ly + subDy).toFixed(1) + '" text-anchor="' + anchor + '">' + esc(sub) + '</text>' +
        '</g>';
    }).join('');

    var svg = '<svg class="ta-network" viewBox="0 0 ' + W + ' ' + H + '" role="group" aria-label="' + esc(T('도움에서 득점으로 이어지는 연결 그래프', 'Assist-to-goal connection graph')) + '">' +
      '<defs><marker id="taArrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" class="ta-arrow"></path></marker></defs>' +
      edgesSvg + nodesSvg + '</svg>';

    var chips = '<div class="ta-tiles ta-tiles-3">' +
      '<div class="ta-tile"><div class="ta-tile-label">' + T('기록된 골', 'Goals') + '</div><div class="ta-tile-value">' + nw.totalGoals + '</div></div>' +
      '<div class="ta-tile"><div class="ta-tile-label">' + T('도움 연결', 'Assisted') + '</div><div class="ta-tile-value">' + nw.assisted + '</div></div>' +
      '<div class="ta-tile"><div class="ta-tile-label">' + T('도움 없음/미기록', 'No assist') + '</div><div class="ta-tile-value">' + nw.unassistedTotal + '</div></div></div>';

    var groupNote = view.grouped
      ? '<div class="ta-note">' + T('득점·도움에 관여한 선수 ' + view.total + '명 중 상위 ' + NETWORK_TOP_N + '명만 표시하고 나머지 ' + view.grouped + '명은 "기타"로 묶었어요.',
          'Showing the top ' + NETWORK_TOP_N + ' of ' + view.total + ' involved players; the other ' + view.grouped + ' are grouped as "Others".') + '</div>'
      : '';
    var hint = '<div class="ta-note ta-hint">' + T('선수를 누르면 그 선수와 이어진 연결만 강조돼요. 화살표는 도움을 준 선수에서 골을 넣은 선수 방향이고, 굵을수록 합작이 많아요.',
      'Tap a player to highlight their links. Arrows point from the assister to the scorer; thicker means more combinations.') + '</div>';

    return card(title, chips + '<div class="ta-network-wrap">' + svg + '</div>' + groupNote + hint,
      T('라인업에 골·도움이 입력된 경기 기준이에요. 최강 콤비·합작률은 아래 카드에서 볼 수 있어요.',
        'Based on matches with goals and assists entered in the lineups. Top duos and duo rates are in the card below.'));
  }

  // ---- 2-b) 득점 시간대 ----
  function renderGoalTimes(ctx, data) {
    var T = lang(ctx);
    var gt = data.goalTimes;
    if (!gt.total) return '';
    var head = '<div class="ta-subtitle ta-subtitle-first">' + T('득점 시간대', 'Goal Timing') + ' <span class="ta-dim">' + T('시간 입력 ' + gt.timed + '/' + gt.total + '골', 'time entered for ' + gt.timed + '/' + gt.total + ' goals') + '</span></div>';
    if (!gt.ready) {
      var names = gt.missingKeys.slice(0, 6).map(function (k) { return roundName(ctx, k); }).join(', ') + (gt.missingKeys.length > 6 ? T(' 외 ' + (gt.missingKeys.length - 6) + '경기', ' +' + (gt.missingKeys.length - 6) + ' more') : '');
      var prog = '<div class="ta-progress" role="img" aria-label="' + esc(T('시간 입력률 ' + pct(gt.share) + ', 목표 ' + pct(GOAL_TIME_MIN_SHARE), 'Time entry ' + pct(gt.share) + ', target ' + pct(GOAL_TIME_MIN_SHARE))) + '">' +
        '<span class="ta-progress-fill" style="width:' + Math.round(gt.share * 100) + '%"></span>' +
        '<span class="ta-progress-mark" style="left:' + Math.round(GOAL_TIME_MIN_SHARE * 100) + '%"></span></div>' +
        '<div class="ta-progress-legend"><span>' + pct(gt.share) + '</span><span>' + T('목표 ' + pct(GOAL_TIME_MIN_SHARE) + ' 이상이면 분포 표시', 'Shown once ' + pct(GOAL_TIME_MIN_SHARE) + '+') + '</span></div>';
      return '<div class="ti-card ta-card ta-card-compact">' + head + prog +
        '<div class="ta-note">' + T('아직 시간 입력이 부족해 분포는 숨겨 두었어요. ', 'Not enough goal times yet, so the distribution is hidden. ') +
        (names ? T('시간 미입력 골이 있는 경기: ', 'Matches with untimed goals: ') + esc(names) + '.' : '') + '</div></div>';
    }
    var max = Math.max.apply(null, gt.bands) || 1;
    var rows = GOAL_BANDS.map(function (b, i) {
      var label = b[1] === 999 ? T('76분~', '76+') : T(b[0] + '~' + b[1] + '분', b[0] + '-' + b[1] + "'");
      return '<div class="ta-slot"><span class="ta-slot-pos">' + label + '</span>' + bar(gt.bands[i] / max) + '<span class="ta-slot-others">' + gt.bands[i] + T('골', '') + '</span></div>';
    }).join('');
    return card('', head + rows, T('시간이 입력된 ' + gt.timed + '골 기준이며, 전·후반 추가시간 골은 각각 45분·90분대에 넣었어요. 시간 미입력 골 ' + (gt.total - gt.timed) + '개는 제외했어요.',
      'Based on the ' + gt.timed + ' goals with a time; stoppage-time goals count in the 45th/90th-minute band. ' + (gt.total - gt.timed) + ' untimed goals excluded.'));
  }

  // ---- 3) ----
  var selectedOpp = null;

  function defaultOpponent(ctx) {
    var nx = nextFixtureAgainst(ctx, null);
    if (nx) return nx.oppEn;
    var others = (ctx.opponents || ctx.rankedTeams || []).filter(function (t) { return t.nameEn !== ctx.myEn; });
    return others.length ? others[0].nameEn : null;
  }

  function reportInsights(ctx, r) {
    var T = lang(ctx);
    var out = [];
    var a = r.agg;
    if (!a.g) return out;
    var lg = r.league;
    var scoped = ctx.competitionScope && ctx.competitionScope !== 'league';
    var average = scoped ? '선택 범위 평균' : '리그 평균';
    var avgEn = scoped ? 'selected-scope average' : 'league average';
    if (r.recent.length >= 3) {
      var ra = aggregate(r.recent);
      out.push(T('최근 ' + ra.g + '경기 ' + record(ctx, ra) + ' (경기당 ' + fmt1(ra.gfpg) + '득점 ' + fmt1(ra.gapg) + '실점).',
        'Last ' + ra.g + ': ' + record(ctx, ra) + ' (' + fmt1(ra.gfpg) + ' scored, ' + fmt1(ra.gapg) + ' conceded per game).'));
    }
    if (a.gapg <= lg.gpg - 0.3) out.push(T('실점이 경기당 ' + fmt1(a.gapg) + '골로 ' + average + '(' + fmt1(lg.gpg) + ')보다 적은 단단한 수비예요.',
      'Solid defence: ' + fmt1(a.gapg) + ' conceded per game vs ' + avgEn + ' ' + fmt1(lg.gpg) + '.'));
    else if (a.gapg >= lg.gpg + 0.3) out.push(T('실점이 경기당 ' + fmt1(a.gapg) + '골로 ' + average + '(' + fmt1(lg.gpg) + ')보다 많아 수비가 흔들려요.',
      'Leaky: ' + fmt1(a.gapg) + ' conceded per game vs ' + avgEn + ' ' + fmt1(lg.gpg) + '.'));
    if (a.gfpg >= lg.gpg + 0.3) out.push(T('경기당 ' + fmt1(a.gfpg) + '골로 ' + average + '(' + fmt1(lg.gpg) + ')을 웃도는 공격력이에요.',
      'Strong attack: ' + fmt1(a.gfpg) + ' scored per game vs ' + avgEn + ' ' + fmt1(lg.gpg) + '.'));
    else if (a.gfpg <= lg.gpg - 0.3) out.push(T('경기당 ' + fmt1(a.gfpg) + '골로 ' + average + '(' + fmt1(lg.gpg) + ')보다 득점이 적어요.',
      'Low-scoring: ' + fmt1(a.gfpg) + ' per game vs ' + avgEn + ' ' + fmt1(lg.gpg) + '.'));
    if (r.scorers.length && a.gf >= 4) {
      var s0 = r.scorers[0];
      var share = s0.goals / a.gf;
      if (share >= 0.4) out.push(T((ctx.isKorean ? s0.nameKo : s0.nameEn) + ' 한 명이 팀 득점의 ' + pct(share) + '(' + s0.goals + '골)를 책임져요.',
        (ctx.isKorean ? s0.nameKo : s0.nameEn) + ' accounts for ' + pct(share) + ' of the team\'s goals (' + s0.goals + ').'));
    }
    if (r.next && r.next.meHome != null) {
      var oppVenue = r.next.meHome ? r.away : r.home;
      var oppAt = r.next.meHome ? T('원정', 'away') : T('홈', 'home');
      if (oppVenue.g >= 2) out.push(T('다음 경기에서 상대는 ' + oppAt + ' 경기 ' + record(ctx, oppVenue) + '(' + (winMode(ctx) ? '승률 ' + metricText(ctx,oppVenue) : '경기당 ' + fmt2(oppVenue.ppg) + '점') + ')이에요.',
        'In the next meeting they play ' + oppAt + ': ' + record(ctx, oppVenue) + ' (' + metricText(ctx,oppVenue) + (winMode(ctx) ? '' : ' pts/g') + ').'));
    }
    if (r.myTierAgg.g >= 2) {
      var tn = { top: T('상위권', 'top-third'), mid: T('중위권', 'mid-table'), bottom: T('하위권', 'bottom-third') }[r.tierKey];
      out.push(T('우리는 이번 시즌 ' + tn + ' 상대에게 ' + record(ctx, r.myTierAgg) + '(' + (winMode(ctx) ? '승률 ' + metricText(ctx,r.myTierAgg) : '경기당 ' + fmt2(r.myTierAgg.ppg) + '점') + ')이에요.',
        'We are ' + record(ctx, r.myTierAgg) + ' (' + metricText(ctx,r.myTierAgg) + (winMode(ctx) ? '' : ' pts/g') + ') against ' + tn + ' opponents this season.'));
    }
    return out;
  }

  function renderOpponentReportBody(ctx, myGames, oppEn) {
    var T = lang(ctx);
    var r = computeOpponentReport(ctx, oppEn, myGames);
    if (!r) return empty(T('팀 정보를 찾을 수 없어요.', 'Team not found.'));
    var t = r.team, a = r.agg, lg = r.league;
    var oppName = ctx.isKorean ? t.nameKo : t.nameEn;
    var gd = (t.goalsFor || 0) - (t.goalsAgainst || 0);
    var scoped = ctx.competitionScope && ctx.competitionScope !== 'league';
    var rank = r.rank ? '<div class="ta-rep-rank">' + r.rank + '<small>' + T('위', '') + '</small></div>' : '';
    var standing = scoped ? record(ctx, a) :
      T((t.pts || 0) + '점 · ' + record(ctx, { w: t.won || 0, d: t.drawn || 0, l: Math.max(0, (t.played || 0) - (t.won || 0) - (t.drawn || 0)) }) + ' · 득실 ' + (gd > 0 ? '+' : '') + gd,
        (t.pts || 0) + ' pts · ' + record(ctx, { w: t.won || 0, d: t.drawn || 0, l: Math.max(0, (t.played || 0) - (t.won || 0) - (t.drawn || 0)) }) + ' · GD ' + (gd > 0 ? '+' : '') + gd);
    var head = '<div class="ta-rep-head">' + rank +
      '<div class="ta-rep-title"><b>' + esc(oppName) + '</b><div class="ta-dim">' +
      standing +
      '</div></div></div>';

    var next = r.next ? '<div class="ta-next">' + T('다음 맞대결', 'Next meeting') + ': <b>' + esc(roundName(ctx, r.next.roundKey)) + '</b>' +
      (r.next.meHome == null ? '' : ' · ' + (r.next.meHome ? T('홈', 'Home') : T('원정', 'Away'))) +
      (r.next.date ? ' · ' + esc(r.next.date) + (r.next.time ? ' ' + esc(r.next.time) : '') : ' · ' + T('일정 미정', 'TBD')) + '</div>' : '';

    var form = r.recent.length
      ? '<div class="ta-subtitle">' + T('최근 ' + r.recent.length + '경기', 'Last ' + r.recent.length) + '</div><div class="ta-chips">' +
        r.recent.map(function (g) { return resultChip(ctx, g, true); }).join('') + '</div>'
      : '';

    function stat(label, value, sub) {
      return '<div class="ta-tile"><div class="ta-tile-label">' + label + '</div><div class="ta-tile-value">' + value + '</div>' +
        (sub ? '<div class="ta-tile-sub">' + sub + '</div>' : '') + '</div>';
    }
    var lgTxt = scoped ? T('선택 범위 평균 ', 'Scope avg ') : T('리그 평균 ', 'League avg ');
    var stats = a.g ? '<div class="ta-tiles ta-tiles-4">' +
      stat(T('경기당 득점', 'Goals/g'), fmt1(a.gfpg), lgTxt + fmt1(lg.gpg)) +
      stat(T('경기당 실점', 'Conceded/g'), fmt1(a.gapg), lgTxt + fmt1(lg.gpg)) +
      stat(T('무실점 경기', 'Clean sheets'), r.cleanSheets + '<small>/' + a.g + '</small>', lgTxt + pct(lg.csRate)) +
      stat(T('무득점 경기', 'Blanked'), r.failedToScore + '<small>/' + a.g + '</small>', lgTxt + pct(lg.ftsRate)) + '</div>' : '';

    function venueRow(label, v, hi) {
      return '<div class="ta-venue-row' + (hi ? ' ta-venue-hi' : '') + '"><span>' + label + (hi ? ' <em>' + T('다음 경기', 'next') + '</em>' : '') + '</span><span>' +
        (v.g ? record(ctx, v) + ' · ' + metricText(ctx,v) + (winMode(ctx) ? '' : T('점/경기', ' pts/g')) : '-') + '</span></div>';
    }
    var venue = '<div class="ta-subtitle">' + T('홈/원정 성적', 'Home / Away') + '</div>' +
      venueRow(T('홈', 'Home'), r.home, r.next && r.next.meHome === false) +
      venueRow(T('원정', 'Away'), r.away, r.next && r.next.meHome === true);

    var scorers = r.scorers.length
      ? '<div class="ta-subtitle">' + T('주요 득점원', 'Top Scorers') + '</div><ul class="ta-list ta-list-plain">' +
        r.scorers.map(function (s) {
          return '<li>' + esc(ctx.isKorean ? s.nameKo : s.nameEn) + '<span class="ta-count">' + s.goals + T('골', ' goals') + '</span></li>';
        }).join('') + '</ul>' : '';

    var h2h = r.h2h.length
      ? '<div class="ta-subtitle">' + T('이번 시즌 맞대결', 'Head to Head This Season') + '</div><div class="ta-chips">' +
        r.h2h.map(function (g) {
          return '<span class="ta-chip ' + CHIP_CLASS[g.res] + '"><span class="ta-chip-opp">' + esc(roundName(ctx, g.roundKey)) + (g.home == null ? '' : ' · ' + (g.home ? T('홈', 'H') : T('원정', 'A'))) + '</span><span class="ta-chip-main">' +
            resText(ctx, g.res) + ' ' + g.gf + '-' + g.ga + (g.forfeit ? ' ' + T('(몰수)', '(forf.)') : '') + '</span></span>';
        }).join('') + '</div>' : '';

    var ins = reportInsights(ctx, r);
    var insHtml = ins.length ? '<div class="ta-subtitle">' + T('분석 포인트', 'Key Points') + '</div><ul class="ta-bullets">' +
      ins.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>' : '';

    return head + next + form + stats + venue + scorers + h2h + insHtml +
      (r.forfeits ? '<div class="ta-note">' + T('상대의 몰수 경기 ' + r.forfeits + '경기는 통계에서 제외했어요.', r.forfeits + ' forfeit match(es) of this team excluded.') + '</div>' : '');
  }

  function renderOpponentReport(ctx, data) {
    var T = lang(ctx);
    var title = T('상대별 한 장 리포트', 'Opponent Scouting Report');
    var others = (ctx.opponents || ctx.rankedTeams || []).filter(function (t) { return t.nameEn !== ctx.myEn; });
    if (!others.length) return card(title, empty(T('비교할 팀이 없어요.', 'No teams to compare.')));
    var valid = others.some(function (t) { return t.nameEn === selectedOpp; });
    if (!valid) selectedOpp = defaultOpponent(ctx);
    var nx = nextFixtureAgainst(ctx, null);
    var ri = rankInfo(ctx);
    var opts = others.map(function (t) {
      var prefix = ri.map[t.nameEn] ? ri.map[t.nameEn] + T('위 ', '. ') : '';
      var label = prefix + (ctx.isKorean ? t.nameKo : t.nameEn) + (nx && nx.oppEn === t.nameEn ? T(' (다음 경기)', ' (next)') : '');
      return '<option value="' + esc(t.nameEn) + '"' + (t.nameEn === selectedOpp ? ' selected' : '') + '>' + esc(label) + '</option>';
    }).join('');
    var select = '<label class="ta-select-wrap"><span class="ta-dim">' + T('상대 팀', 'Opponent') + '</span>' +
      '<select class="ta-select" id="taOpponentSelect">' + opts + '</select></label>';
    return card(title, select + '<div id="taOpponentReport">' + renderOpponentReportBody(ctx, data.games, selectedOpp) + '</div>',
      T('확정된 경기 결과 기준이에요.', 'Based on confirmed match results.'));
  }


  // =====================================================================
  // 선수 비교
  // =====================================================================
  // 라인업(matchLineups)이 입력된 경기만 대상으로, 선수별 출전·골·도움과 "그 선수가 뛴 경기의
  // 팀 성적"을 모읍니다. 출전 시간(분)은 기록이 없어(전반/후반만 입력) 경기 수 기준으로만 비교합니다.
  // 도움은 다른 화면과 수치가 갈리지 않도록 ctx.assistCombos(data.js 단일 출처)가 있으면 그것을 씁니다.
  function computePlayerStats(ctx) {
    // Friendly goals can identify a player even when no starting XI was published.
    // Use the profile's confirmed appearances, without guessing who came off the bench.
    var friendly = Object.create(null);
    if (ctx.friendlyStatsFor && /^(friendly|total)$/.test(ctx.competitionScope)) {
      (ctx.squadData || []).forEach(function (player) {
        (ctx.friendlyStatsFor(player).history || []).forEach(function (h) {
          var key = 'friendly:' + h.roundKey;
          (friendly[key] || (friendly[key] = [])).push({ player: player, history: h });
        });
      });
    }
    var cupRows = ctx.cupPlayerHistory || {};
    var games = buildGames(ctx, ctx.myEn, true).filter(function (g) { return (g.lineup || cupRows[g.roundKey] || friendly[g.roundKey]) && !g.forfeit; });
    var byRef = {};
    var perGame = [];   // 경기마다 { res, gf, ga, refs:{ref:true} } — 함께 뛴 경기 계산용
    function get(ref) {
      var k = String(ref);
      if (!byRef[k]) byRef[k] = { key: ref, apps: 0, starts: 0, subs: 0, goals: 0, assists: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, cs: 0, pos: {} };
      return byRef[k];
    }
    var localAssists = {};
    games.forEach(function (g) {
      var lu = g.lineup, refs = {};
      function mark(p, started, confirmedGoals) {
        var ref = refOf(p);
        if (!isRef(ref) || refs[String(ref)]) return;
        refs[String(ref)] = true;
        var st = get(ref);
        st.apps++; if (started) st.starts++; else if (started === false) st.subs++;
        st[g.res.toLowerCase()]++;
        st.gf += g.gf; st.ga += g.ga; if (g.ga === 0) st.cs++;
        if (p.pos) st.pos[p.pos] = (st.pos[p.pos] || 0) + 1;
        if (confirmedGoals != null) { st.goals += confirmedGoals; return; }
        st.goals += (p.goals || []).length;
        (p.assists || []).forEach(function (a) {
          if (isRef(a) && a !== '-') localAssists[String(a)] = (localAssists[String(a)] || 0) + 1;
        });
      }
      if (cupRows[g.roundKey]) {
        cupRows[g.roundKey].forEach(function (row) {
          var ref = String(refOf(row.player));
          mark(row.player, !!row.history.wasStarter, row.history.goals || 0);
          localAssists[ref] = (localAssists[ref] || 0) + (row.history.assists || 0);
        });
      } else if (friendly[g.roundKey]) {
        friendly[g.roundKey].forEach(function (row) {
          mark(row.player, row.history.wasStarter ? true : null, row.history.goals);
        });
      } else {
        (lu.starters || []).forEach(function (p) { mark(p, true); });
        (lu.subsIn || []).forEach(function (p) { mark(p, false); });
      }
      perGame.push({ res: g.res, gf: g.gf, ga: g.ga, refs: refs, partial: !lu || !!friendly[g.roundKey] || !!lu.friendly });
    });
    // 도움: 단일 출처가 있으면 그 값, 없으면 라인업에서 센 값
    var assistTotals = localAssists;
    if (ctx.assistCombos && ctx.assistCombos.combos) {
      assistTotals = {};
      ctx.assistCombos.combos.forEach(function (c) { assistTotals[String(c.from)] = (assistTotals[String(c.from)] || 0) + c.count; });
    }
    var teamN = games.length;
    var list = Object.keys(byRef).map(function (k) {
      var st = byRef[k];
      st.assists = assistTotals[k] || 0;
      st.ga_ = st.goals + st.assists;
      st.gpa = st.apps ? st.goals / st.apps : 0;
      st.apa = st.apps ? st.assists / st.apps : 0;
      st.gapa = st.apps ? st.ga_ / st.apps : 0;
      st.ppg = st.apps ? (st.w * 3 + st.d) / st.apps : 0;
      st.csRate = st.apps ? st.cs / st.apps : 0;
      st.availability = teamN ? st.apps / teamN : 0;
      st.startRate = teamN ? st.starts / teamN : 0;
      return st;
    }).sort(function (a, b) { return (b.ga_ - a.ga_) || (b.apps - a.apps) || cmpRef(a.key, b.key); });
    var max = { gpa: 0, apa: 0 };
    list.forEach(function (st) { max.gpa = Math.max(max.gpa, st.gpa); max.apa = Math.max(max.apa, st.apa); });
    return { teamN: teamN, list: list, byRef: byRef, perGame: perGame, max: max };
  }

  // 함께/따로 뛴 경기의 팀 성적
  function computeTogether(pdata, refA, refB) {
    var a = String(refA), b = String(refB);
    var buckets = { both: [], onlyA: [], onlyB: [], neither: [] };
    pdata.perGame.forEach(function (g) {
      var pa = !!g.refs[a], pb = !!g.refs[b];
      if (g.partial && !(pa && pb)) return;
      buckets[pa && pb ? 'both' : (pa ? 'onlyA' : (pb ? 'onlyB' : 'neither'))].push(g);
    });
    return {
      both: aggregate(buckets.both), onlyA: aggregate(buckets.onlyA),
      onlyB: aggregate(buckets.onlyB), neither: aggregate(buckets.neither),
      all: aggregate(pdata.perGame)
    };
  }

  var selectedPlayerA = null, selectedPlayerB = null, explicitPair = false;
  // Automatic defaults can follow the available lineup. Explicit choices persist across filters.
  function selectPlayers(a, b) {
    if (!isRef(a) || !isRef(b) || String(a) === String(b)) return;
    selectedPlayerA = String(a);
    selectedPlayerB = String(b);
    explicitPair = true;
  }
  function scopeLabel(ctx) {
    var T = lang(ctx);
    return ctx.competitionScope === 'cup' ? T('컵대회', 'Cups')
      : ctx.competitionScope === 'friendly' ? T('친선경기', 'Friendlies')
      : ctx.competitionScope === 'official' ? T('공식전 전체', 'All official')
      : ctx.competitionScope === 'total' ? T('전체 경기', 'All matches') : T('리그', 'League');
  }

  function playerPosLabel(ctx, st) {
    var former = /^F\d+$/.test(String(st.key));
    var num = String(st.key).replace(/^F/, '');
    var src = former ? (ctx.formerSquadData || []) : (ctx.squadData || []);
    for (var i = 0; i < src.length; i++) {
      if (String(src[i].number) === num && src[i].position) return src[i].position;
    }
    var best = null;
    Object.keys(st.pos).forEach(function (k) { if (!best || st.pos[k] > st.pos[best]) best = k; });
    return best || '';
  }
  function playerOptionLabel(ctx, name, st) {
    var T = lang(ctx);
    var former = /^F\d+$/.test(String(st.key));
    return '#' + String(st.key).replace(/^F/, '') + ' ' + name(st.key, true) + (former ? T(' (전 선수단)', ' (former)') : '') +
      ' · ' + st.apps + T('경기', ' apps');
  }
  function ensurePlayerSelection(pdata) {
    if (explicitPair) return;
    var keys = pdata.list.map(function (st) { return String(st.key); });
    if (keys.indexOf(String(selectedPlayerA)) < 0) selectedPlayerA = keys[0];
    if (keys.indexOf(String(selectedPlayerB)) < 0 || String(selectedPlayerB) === String(selectedPlayerA)) {
      selectedPlayerB = keys.filter(function (k) { return k !== String(selectedPlayerA); })[0];
    }
  }

  // 6축 레이더. 골·도움은 선수단 최고치 대비, 나머지는 0~1(또는 승점은 0~3) 절대 비율입니다.
  function radarAxes(ctx, pdata, st) {
    var T = lang(ctx);
    var m = pdata.max;
    return [
      { label: T('골', 'Goals'), v: m.gpa ? st.gpa / m.gpa : 0 },
      ctx.competitionScope === 'friendly' ? null : { label: T('도움', 'Assists'), v: m.apa ? st.apa / m.apa : 0 },
      { label: T('출전', 'Apps'), v: st.availability },
      { label: T('선발', 'Starts'), v: st.startRate },
      { label: (winMode(ctx) ? T('팀 승률','Team win rate') : T('팀 승점','Team pts')), v: winMode(ctx) ? metric(ctx,st)/100 : st.ppg/3 },
      { label: T('무실점', 'Clean sh.'), v: st.csRate }
    ].filter(Boolean);
  }
  function renderRadar(ctx, pdata, A, B, nameA, nameB) {
    var T = lang(ctx);
    var W = 340, H = 270, cx = 170, cy = 136, R = 86;
    var axA = radarAxes(ctx, pdata, A), axB = radarAxes(ctx, pdata, B), n = axA.length;
    function pt(i, v) {
      var ang = -Math.PI / 2 + i * 2 * Math.PI / n;
      v = Math.max(0, Math.min(1, v));
      return [cx + Math.cos(ang) * R * v, cy + Math.sin(ang) * R * v];
    }
    function poly(vals) { return vals.map(function (x, i) { var q = pt(i, x.v); return q[0].toFixed(1) + ',' + q[1].toFixed(1); }).join(' '); }
    var rings = [1 / 3, 2 / 3, 1].map(function (f) {
      var pts = axA.map(function (_, i) { var q = pt(i, f); return q[0].toFixed(1) + ',' + q[1].toFixed(1); }).join(' ');
      return '<polygon class="ta-radar-ring" points="' + pts + '"></polygon>';
    }).join('');
    var spokes = axA.map(function (_, i) { var q = pt(i, 1); return '<line class="ta-radar-spoke" x1="' + cx + '" y1="' + cy + '" x2="' + q[0].toFixed(1) + '" y2="' + q[1].toFixed(1) + '"></line>'; }).join('');
    var labels = axA.map(function (ax, i) {
      var q = pt(i, 1.2);
      var anchor = Math.abs(q[0] - cx) < 4 ? 'middle' : (q[0] < cx ? 'end' : 'start');
      return '<text class="ta-radar-label" x="' + q[0].toFixed(1) + '" y="' + (q[1] + 4).toFixed(1) + '" text-anchor="' + anchor + '">' + esc(ax.label) + '</text>';
    }).join('');
    var dotsA = axA.map(function (x, i) { var q = pt(i, x.v); return '<circle class="ta-radar-dot-a" cx="' + q[0].toFixed(1) + '" cy="' + q[1].toFixed(1) + '" r="3.4"></circle>'; }).join('');
    var dotsB = axB.map(function (x, i) { var q = pt(i, x.v); return '<rect class="ta-radar-dot-b" x="' + (q[0] - 3.2).toFixed(1) + '" y="' + (q[1] - 3.2).toFixed(1) + '" width="6.4" height="6.4"></rect>'; }).join('');
    var aria = T('레이더 차트: ' + nameA + ' 선수와 ' + nameB + ' 선수의 ' + n + '가지 지표 비교. 정확한 수치는 아래 비교표에 있어요.',
      'Radar chart comparing ' + nameA + ' and ' + nameB + ' on ' + n + ' metrics. Exact figures are in the table below.');
    var svg = '<svg class="ta-radar" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(aria) + '">' +
      rings + spokes +
      '<polygon class="ta-radar-a" points="' + poly(axA) + '"></polygon>' +
      '<polygon class="ta-radar-b" points="' + poly(axB) + '"></polygon>' +
      dotsA + dotsB + labels + '</svg>';
    var legend = '<div class="ta-radar-legend" aria-hidden="true">' +
      '<span class="ta-leg"><i class="ta-leg-a"></i>' + esc(nameA) + '</span>' +
      '<span class="ta-leg"><i class="ta-leg-b"></i>' + esc(nameB) + '</span></div>';
    return '<div class="ta-radar-wrap">' + svg + legend + '</div>';
  }

  function renderPlayerCompareBody(ctx, pdata, refA, refB) {
    var T = lang(ctx);
    var name = makeNamer(ctx);
    var A = pdata.byRef[String(refA)], B = pdata.byRef[String(refB)];
    if (!A || !B) {
      var missing = [refA, refB].filter(function (k) { return !pdata.byRef[String(k)]; })
        .map(function (k) { return name(k, true); }).join(' · ');
      return empty(esc(missing) + '<br>' + T('이 범위에서 확인된 출전 기록이 없어요. 경기 범위나 선수를 바꿔 보세요.',
        'No confirmed appearances in this view. Try a different competition or player.'));
    }
    var nA = name(A.key, true), nB = name(B.key, true);
    var friendlyOnly = ctx.competitionScope === 'friendly';

    // 이기는 쪽에 굵게 + 스크린리더용 "(우위)" 표시 (색에만 의존하지 않도록)
    function cell(txt, mine, other, higherBetter) {
      var win = higherBetter && mine !== other && (higherBetter === 1 ? mine > other : mine < other);
      return '<td' + (win ? ' class="ta-win"' : '') + '>' + txt + (win ? '<span class="sr-only"> ' + T('(우위)', '(higher)') + '</span>' : '') + '</td>';
    }
    function row(label, ta, tb, va, vb, hb) {
      return '<tr><th scope="row">' + label + '</th>' + cell(ta, va, vb, hb) + cell(tb, vb, va, hb) + '</tr>';
    }
    function rec(st) { return st.apps ? T(st.w + '승 ' + st.d + '무 ' + st.l + '패', st.w + 'W ' + st.d + 'D ' + st.l + 'L') : '-'; }
    var rows =
      row(T('포지션', 'Position'), esc(playerPosLabel(ctx, A) || '-'), esc(playerPosLabel(ctx, B) || '-'), 0, 0, 0) +
      row(T('출전 경기', 'Appearances'), A.apps + '<small class="ta-dim">/' + pdata.teamN + '</small>', B.apps + '<small class="ta-dim">/' + pdata.teamN + '</small>', A.apps, B.apps, 1) +
      row(T('선발 / 교체', 'Starts / Subs'), A.starts + ' / ' + (friendlyOnly ? '–' : A.subs), B.starts + ' / ' + (friendlyOnly ? '–' : B.subs), A.starts, B.starts, 1) +
      row(T('골', 'Goals'), A.goals, B.goals, A.goals, B.goals, 1) +
      row(T('도움', 'Assists'), friendlyOnly ? '–' : A.assists, friendlyOnly ? '–' : B.assists, A.assists, B.assists, !friendlyOnly ? 1 : 0) +
      row(T('공격포인트', 'G+A'), friendlyOnly ? '–' : A.ga_, friendlyOnly ? '–' : B.ga_, A.ga_, B.ga_, !friendlyOnly ? 1 : 0) +
      row(T('경기당 공격포인트', 'G+A per app'), friendlyOnly ? '–' : fmt2(A.gapa), friendlyOnly ? '–' : fmt2(B.gapa), Math.round(A.gapa * 100), Math.round(B.gapa * 100), !friendlyOnly ? 1 : 0) +
      row(T('뛴 경기 팀 전적', 'Team record'), rec(A), rec(B), 0, 0, 0) +
      row((winMode(ctx) ? T('뛴 경기 팀 승률','Team win rate') : T('뛴 경기 팀 승점/경기','Team pts/game')), A.apps ? metricText(ctx,A) : '-', B.apps ? metricText(ctx,B) : '-', (winMode(ctx) ? Math.round(metric(ctx,A)*10) : Math.round(A.ppg*100)), (winMode(ctx) ? Math.round(metric(ctx,B)*10) : Math.round(B.ppg*100)), 1) +
      row(T('뛴 경기 팀 득실', 'Team GF-GA'), A.gf + '-' + A.ga, B.gf + '-' + B.ga, 0, 0, 0) +
      row(T('무실점 경기', 'Clean sheets'), A.cs + '<small class="ta-dim">/' + A.apps + '</small>', B.cs + '<small class="ta-dim">/' + B.apps + '</small>', Math.round(A.csRate * 100), Math.round(B.csRate * 100), 1);
    var table = '<div class="ta-compare"><table class="ta-table"><caption class="sr-only">' + esc(T(nA + ' 선수와 ' + nB + ' 선수 비교표', 'Comparison of ' + nA + ' and ' + nB)) + '</caption>' +
      '<thead><tr><th scope="col">' + T('지표', 'Metric') + '</th>' +
      '<th scope="col" class="ta-col-a"><span class="ta-leg"><i class="ta-leg-a"></i>' + esc(nA) + '</span>' + smallBadge(ctx, A.apps) + '</th>' +
      '<th scope="col" class="ta-col-b"><span class="ta-leg"><i class="ta-leg-b"></i>' + esc(nB) + '</span>' + smallBadge(ctx, B.apps) + '</th></tr></thead>' +
      '<tbody>' + rows + '</tbody></table></div>';

    // 함께 뛴 경기
    var tg = computeTogether(pdata, A.key, B.key);
    function tgRow(label, a) {
      if (!a.g) return '';
      return '<tr><th scope="row">' + label + smallBadge(ctx, a.g) + '</th><td>' + a.g + '</td><td>' + record(ctx, a) + '</td><td>' + metricText(ctx,a) + '</td><td>' + a.gf + '-' + a.ga + '</td></tr>';
    }
    var tgRows = tgRow(T('둘 다 출전', 'Both played'), tg.both) +
      tgRow(T(nA + '만 출전', 'Only ' + nA), tg.onlyA) + tgRow(T(nB + '만 출전', 'Only ' + nB), tg.onlyB) +
      tgRow(T('둘 다 결장', 'Neither played'), tg.neither);
    var together = '<div class="ta-subtitle">' + T('함께 뛴 경기 vs 따로 뛴 경기', 'Together vs. Apart') + '</div>' +
      '<table class="ta-table"><thead><tr><th scope="col">' + T('구분', 'Case') + '</th><th scope="col">' + T('경기', 'P') + '</th><th scope="col">' + T('전적', 'Record') + '</th><th scope="col">' + metricLabel(ctx) + '</th><th scope="col">' + T('득실', 'GF-GA') + '</th></tr></thead><tbody>' + tgRows + '</tbody></table>';
    var insight = '';
    if (tg.both.g >= 2 && tg.all.g && tg.both.g < tg.all.g) {
      var diff = metric(ctx,tg.both) - metric(ctx,tg.all);
   if (winMode(ctx)) {
     insight = '<div class="ta-insight">' + T(
       '두 선수가 함께 뛴 ' + tg.both.g + '경기의 승률은 ' +
       metricText(ctx,tg.both) + '로, 전체 평균(' +
       metricText(ctx,tg.all) + ') 대비 ' +
       (diff > 0 ? '+' : '') + fmt1(diff) + '%p예요.',
       'Win rate in the ' + tg.both.g + ' games played together: ' +
       metricText(ctx,tg.both) + ' vs. ' +
       metricText(ctx,tg.all) + ' overall (' +
       (diff > 0 ? '+' : '') + fmt1(diff) + '%p).'
     ) + '</div>';
   } else
      insight = '<div class="ta-insight">' + T(
        '두 선수가 함께 뛴 <b>' + tg.both.g + '경기</b>의 승점은 경기당 <b>' + fmt2(tg.both.ppg) + '점</b>으로, 시즌 평균(' + fmt2(tg.all.ppg) + '점)' + (Math.abs(diff) < 0.05 ? '과 비슷해요.' : '보다 ' + (diff > 0 ? fmt2(diff) + '점 높아요.' : fmt2(-diff) + '점 낮아요.')),
        'In the <b>' + tg.both.g + ' games</b> both played, the team averaged <b>' + fmt2(tg.both.ppg) + ' pts/game</b> vs. ' + fmt2(tg.all.ppg) + ' for the season' + (Math.abs(diff) < 0.05 ? ' — about the same.' : (diff > 0 ? ' (+' + fmt2(diff) + ').' : ' (−' + fmt2(-diff) + ').'))) + '</div>';
    }
    var caution = '<details class="ux-fold"><summary>' + T('집계 기준 · 선수가 뛴 경기', 'How appearances are counted') +
      '</summary><div class="ta-note ta-caution">' + T(
        '출전 시간 기록이 없어 경기 수로 비교했어요. 상대와 동료가 달라지면 팀 성적도 달라질 수 있어요.',
        'Minutes are unavailable, so we compare appearances. Team results also depend on opponents and teammates.') + '</div></details>';
    return renderRadar(ctx, pdata, A, B, nA, nB) + table + (tgRows ? together : '') + insight + caution;
  }

  function renderPlayerCompare(ctx, data) {
    var T = lang(ctx);
    var title = T('선수 비교', 'Player Comparison');
    var pdata = data.players;
    if (!pdata || (!explicitPair && pdata.list.length < 2)) return card(title, empty(T('비교할 선수가 아직 부족해요. 라인업이 입력된 경기에서 2명 이상 출전하면 표시돼요.', 'Not enough players yet — needs lineup data with at least two players.')));
    ensurePlayerSelection(pdata);
    var name = makeNamer(ctx);
    var unavailable = [selectedPlayerA, selectedPlayerB].filter(function (k) { return !pdata.byRef[k]; });
    function opts(sel) {
      return unavailable.map(function (k) {
        return '<option value="' + esc(k) + '"' + (k === sel ? ' selected' : '') + '>' +
          esc(name(k, true)) + T(' · 출전 기록 없음', ' · No appearances recorded') + '</option>';
      }).join('') + pdata.list.map(function (st) {
        return '<option value="' + esc(String(st.key)) + '"' + (String(st.key) === String(sel) ? ' selected' : '') + '>' + esc(playerOptionLabel(ctx, name, st)) + '</option>';
      }).join('');
    }
    var selects = '<div class="ta-subtitle">' + scopeLabel(ctx) + '</div><div class="ta-pl-selects">' +
      '<label class="ta-select-wrap"><span class="ta-dim"><i class="ta-leg-a" aria-hidden="true"></i> ' + T('선수 A', 'Player A') + '</span><select class="ta-select" id="taPlayerA">' + opts(selectedPlayerA) + '</select></label>' +
      '<label class="ta-select-wrap"><span class="ta-dim"><i class="ta-leg-b" aria-hidden="true"></i> ' + T('선수 B', 'Player B') + '</span><select class="ta-select" id="taPlayerB">' + opts(selectedPlayerB) + '</select></label></div>';
    var note = T('선발 명단을 확인한 ' + pdata.teamN + '경기 · 골과 도움은 팀 내 최다 기록과 비교해요. 다른 항목은 실제 비율이에요.',
        pdata.teamN + ' games with lineups. Goals and assists are relative to the squad best. Other values are absolute rates.');
    if (ctx.competitionScope === 'friendly' || ctx.competitionScope === 'total') {
      note = T('출전을 확인한 ' + pdata.teamN + '경기 · 친선은 선발과 득점자로 확인된 출전만 포함해요. 미확인 도움·교체·결장은 집계하지 않아요.',
        pdata.teamN + ' matches with confirmed appearances. Friendlies include known starters and scorers only. Unconfirmed assists, substitutions and absences are excluded.');
    }
    return card(title, selects + '<div id="taPlayerStatus" class="sr-only" role="status" aria-live="polite"></div><div id="taPlayerCompare">' + renderPlayerCompareBody(ctx, pdata, selectedPlayerA, selectedPlayerB) + '</div>', note);
  }

  // ---- 4) ----
  function renderSubstitutions(ctx, data) {
    var T = lang(ctx);
    var title = T('교체 활용 현황', 'Substitution Usage');
    var s = data.subs;
    if (!s.matches) return card(title, empty(T('라인업이 입력된 경기가 없어요.', 'No lineup data yet.')));
    if (!s.recordedGames) return card(title, empty(T('교체 투입이 기록된 경기가 아직 없어요.', 'No substitutions recorded yet.')));
    var name = makeNamer(ctx);
    var share = s.totalGoals ? s.subGoals / s.totalGoals : 0;

    var tiles = '<div class="ta-tiles ta-tiles-4">' +
      '<div class="ta-tile"><div class="ta-tile-label">' + T('교체 기록 경기', 'Games w/ subs') + '</div><div class="ta-tile-value">' + s.recordedGames + '<small>/' + s.matches + '</small></div></div>' +
      '<div class="ta-tile"><div class="ta-tile-label">' + T('경기당 교체 인원', 'Subs / game') + '</div><div class="ta-tile-value">' + fmt1(s.avgSubs) + '</div></div>' +
      '<div class="ta-tile"><div class="ta-tile-label">' + T('교체 선수 득점', 'Sub goals') + '</div><div class="ta-tile-value">' + s.subGoals + '<small>/' + s.totalGoals + '</small></div><div class="ta-tile-sub">' + (s.totalGoals ? pct(share) : '-') + '</div></div>' +
      '<div class="ta-tile"><div class="ta-tile-label">' + T('교체 선수 도움', 'Sub assists') + '</div><div class="ta-tile-value">' + s.subAssists + '</div></div></div>';

    function subRow(p) {
      return '<tr><td>' + esc(name(p.key, true)) + '</td><td>' + p.apps + '</td><td>' + p.goals + '</td><td>' + p.assists + '</td></tr>';
    }
    var SHOW = 5, listed = s.players.slice(0, 12);
    var rows = listed.slice(0, SHOW).map(subRow).join('');
    var extra = listed.slice(SHOW);
    var table = '<div class="ta-subtitle">' + T('교체 출전 선수', 'Players Used as Subs') + '</div>' +
      '<table class="ta-table"><thead><tr><th>' + T('선수', 'Player') + '</th><th>' + T('교체 출전', 'Apps') + '</th><th>' + T('득점', 'G') + '</th><th>' + T('도움', 'A') + '</th></tr></thead><tbody>' + rows + '</tbody>' +
      (extra.length ? '<tbody id="taSubsMore" hidden>' + extra.map(subRow).join('') + '</tbody>' : '') + '</table>' +
      (extra.length ? '<button type="button" class="ta-more-btn" data-more="taSubsMore" aria-expanded="false" data-more-label="' + esc(T('나머지 ' + extra.length + '명 보기', 'Show ' + extra.length + ' more')) + '" data-less="' + esc(T('접기', 'Show less')) + '">' + T('나머지 ' + extra.length + '명 보기', 'Show ' + extra.length + ' more') + '</button>' : '');

    var b = s.buckets;
    function bRow(label, a) {
      return '<tr><td>' + label + (a.g ? smallBadge(ctx, a.g) : '') + '</td><td>' + a.g + '</td><td>' + (a.g ? record(ctx, a) : '-') + '</td><td>' + (a.g ? metricText(ctx,a) : '-') + '</td><td>' + (a.g ? a.gf + '-' + a.ga : '-') + '</td></tr>';
    }
    var bucketTable = '<div class="ta-subtitle">' + T('교체 인원별 성적', 'Results by Number of Subs') + '</div>' +
      '<table class="ta-table"><thead><tr><th>' + T('교체 인원', 'Subs') + '</th><th>' + T('경기', 'P') + '</th><th>' + T('전적', 'Record') + '</th><th>' + metricLabel(ctx) + '</th><th>' + T('득실', 'GF-GA') + '</th></tr></thead><tbody>' +
      bRow(T('0명 (확정)', '0 (confirmed)'), b.none) + (b.unknown.g ? bRow(T('미입력', 'Not entered'), b.unknown) : '') + bRow(T('1~3명', '1-3'), b.few) + bRow(T('4명 이상', '4+'), b.many) + '</tbody></table>';

    var mins = s.inMin;
    var minsTxt = '<div class="ta-note">' + T('투입 시점: 전반 ' + mins.first + ' · 후반 ' + mins.second + ' · 시각 미기록 ' + mins.unknown,
      'Entry time: 1st half ' + mins.first + ' · 2nd half ' + mins.second + ' · unknown ' + mins.unknown) + '</div>';

    var caution = '<div class="ux-caption">' + T('뒤진 경기에서 교체가 늘 수 있어요. 성적만으로 교체 효과를 판단하기는 어려워요.',
      'Teams may make more changes when trailing. Results alone cannot measure their impact.') + '</div>';
    var criteria = '<details class="ux-fold"><summary>' + T('집계 기준과 교체 시점', 'Counting rules and timing') +
      '</summary><div class="ta-note">' + T('교체 투입 없이 대기 명단만 있으면 0명, 두 명단이 모두 비어 있으면 미입력으로 표시해요. 경기 수가 적은 구간은 참고만 해주세요.',
      'Zero means an unused bench was recorded with no changes. Both lists empty means unreported. Small samples can be misleading.') + '</div>' + minsTxt + '</details>';
    return card(title, tiles + table + bucketTable + caution + criteria);
  }

  // ---- 5) ----
  function renderLineups(ctx, data) {
    var T = lang(ctx);
    var title = T('선발 조합·포메이션', 'Starting XI & Formation');
    var L = data.lineup;
    if (!L.matches) return card(title, empty(T('라인업이 입력된 경기가 없어요.', 'No lineup data yet.')));
    var name = makeNamer(ctx);

    var formTable;
    if (L.formations.length === 1) {
      // 한 가지뿐이면 표 대신 한 줄로 접고, 2종류 이상이 입력되면 아래 표가 펼쳐집니다.
      var f0 = L.formations[0], a0 = f0.agg;
      formTable = '<div class="ta-subtitle">' + T('포메이션', 'Formation') + '</div>' +
        '<div class="ta-insight">' + T('기록된 ' + a0.g + '경기 모두 <b>' + esc(f0.formation) + '</b> — ' + record(ctx, a0) + ' · ' + metricText(ctx,a0) + (winMode(ctx) ? '' : '점/경기') + ' · 득실 ' + a0.gf + '-' + a0.ga + '. 다른 포메이션이 입력되면 비교표가 펼쳐져요.',
          'All ' + a0.g + ' recorded matches used <b>' + esc(f0.formation) + '</b> — ' + record(ctx, a0) + ' · ' + metricText(ctx,a0) + (winMode(ctx) ? '' : ' pts/g') + ' · GF-GA ' + a0.gf + '-' + a0.ga + '. A comparison table appears once other formations are entered.') + '</div>';
    } else {
      var formRows = L.formations.map(function (f) {
        var a = f.agg;
        return '<tr><td><b>' + esc(f.formation) + '</b></td><td>' + a.g + smallBadge(ctx, a.g) + '</td><td>' + record(ctx, a) + '</td><td>' + metricText(ctx,a) + '</td><td>' + a.gf + '-' + a.ga + '</td></tr>';
      }).join('');
      formTable = '<div class="ta-subtitle">' + T('포메이션별 성적', 'Results by Formation') + '</div>' +
        '<table class="ta-table"><thead><tr><th>' + T('포메이션', 'Formation') + '</th><th>' + T('경기', 'P') + '</th><th>' + T('전적', 'Record') + '</th><th>' + metricLabel(ctx) + '</th><th>' + T('득실', 'GF-GA') + '</th></tr></thead><tbody>' + formRows + '</tbody></table>';
    }

    var slotRows = L.slots.map(function (s) {
      var main = s.players[0];
      var others = s.players.slice(1, 3).map(function (p) { return esc(name(p.key)) + ' ' + p.count; }).join(', ');
      return '<div class="ta-slot"><span class="ta-slot-pos">' + esc(s.pos) + '</span><span class="ta-slot-main">' + esc(name(main.key, true)) +
        ' <small>' + main.count + '/' + s.total + '</small></span>' + bar(s.share) + '<span class="ta-slot-others">' + others + '</span></div>';
    }).join('');
    var slots = '<div class="ta-subtitle">' + T('포지션별 주전 고정도', 'Position Regulars') + '</div>' + slotRows;

    var chips = L.changes.map(function (c) {
      var g = c.game;
      return '<span class="ta-chip ' + CHIP_CLASS[g.res] + '" title="' + esc(roundName(ctx, g.roundKey) + ' ' + shortTeam(ctx.isKorean ? g.oppKo : g.oppEn)) + '">' +
        '<span class="ta-chip-opp">' + esc(roundName(ctx, g.roundKey)) + '</span><span class="ta-chip-main">' +
        (c.changes === null ? T('첫 기록', 'first') : T('변경 ' + c.changes, 'Δ' + c.changes)) + '</span></span>';
    }).join('');
    var last = L.changes[L.changes.length - 1];
    var lastTxt = last && last.changes !== null
      ? '<div class="ta-insight">' + T('가장 최근 경기(' + roundName(ctx, last.game.roundKey) + ')는 직전 경기보다 선발 ' + last.changes + '명이 바뀌었어요',
          'Latest match (' + roundName(ctx, last.game.roundKey) + '): ' + last.changes + ' change(s) to the starting XI') +
        (last.ins.length ? T(' — 투입: ', ' — in: ') + esc(last.ins.map(function (n) { return name(n, true); }).join(', ')) : '') +
        (last.outs.length ? T(' / 제외: ', ' / out: ') + esc(last.outs.map(function (n) { return name(n, true); }).join(', ')) : '') + '.</div>'
      : '';
    var stab = (L.stableAgg.g || L.shuffledAgg.g)
      ? '<table class="ta-table"><thead><tr><th>' + T('직전 대비', 'vs previous') + '</th><th>' + T('경기', 'P') + '</th><th>' + T('전적', 'Record') + '</th><th>' + metricLabel(ctx) + '</th></tr></thead><tbody>' +
        '<tr><td>' + T('변경 0~2명 (안정)', '0-2 changes (stable)') + '</td><td>' + L.stableAgg.g + '</td><td>' + (L.stableAgg.g ? record(ctx, L.stableAgg) : '-') + '</td><td>' + (L.stableAgg.g ? metricText(ctx,L.stableAgg) : '-') + '</td></tr>' +
        '<tr><td>' + T('변경 3명 이상', '3+ changes') + '</td><td>' + L.shuffledAgg.g + '</td><td>' + (L.shuffledAgg.g ? record(ctx, L.shuffledAgg) : '-') + '</td><td>' + (L.shuffledAgg.g ? metricText(ctx,L.shuffledAgg) : '-') + '</td></tr></tbody></table>'
      : '';
    var change = '<div class="ta-subtitle">' + T('라인업 변동', 'Lineup Rotation') + ' <span class="ta-dim">' + T('평균 ' + fmt1(L.avgChanges) + '명 변경', 'avg ' + fmt1(L.avgChanges) + ' changes') + '</span></div>' +
      '<div class="ta-chips ta-chips-sm">' + chips + '</div>' +
      '<div class="ta-note ta-hint">' + T('칩 색은 경기 결과(초록 승 · 회색 무 · 빨강 패), 숫자는 직전 경기 대비 바뀐 선발 인원이에요.', 'Chip colour is the result (green win · grey draw · red loss); the number is starters changed vs the previous match.') + '</div>' + lastTxt + stab;

    var unitName = { def: T('수비라인 (GK+포백)', 'Defence (GK + back four)'), mid: T('중원', 'Midfield'), att: T('공격진', 'Attack') };
    var units = ['def', 'mid', 'att'].map(function (k) {
      var list = L.units[k].filter(function (u, i) { return i < 3 && (u.agg.g >= 2 || i === 0); });
      if (!list.length) return '';
      return '<div class="ta-unit"><div class="ta-unit-title">' + unitName[k] + '</div>' + list.map(function (u) {
        return '<div class="ta-unit-row"><span class="ta-unit-names">' + esc(u.nums.map(function (n) { return name(n); }).join(' · ') ) + '</span>' +
          '<span class="ta-unit-stat">' + u.agg.g + T('경기', 'P') + ' · ' + record(ctx, u.agg) + ' · ' + T('득 ', 'GF ') + u.agg.gf + T(' 실 ', ' GA ') + u.agg.ga + '</span></div>';
      }).join('') + '</div>';
    }).join('');
    var unitsHtml = '<div class="ta-subtitle">' + T('가장 자주 함께 선 조합', 'Most-Used Units') + '</div>' + units;

    var rx = L.repeatXI;
    var xi = '<div class="ta-note">' + (rx.length >= 2
      ? T('선발 11명이 완전히 같았던 경기는 최대 ' + rx.length + '번(' + rx.map(function (g) { return roundName(ctx, g.roundKey); }).join(', ') + ')이에요.',
          'The identical XI was used at most ' + rx.length + ' times (' + rx.map(function (g) { return roundName(ctx, g.roundKey); }).join(', ') + ').')
      : T('선발 11명이 완전히 같았던 경기는 없어요.', 'No two matches used the identical XI.')) + '</div>';

    return card(title, formTable + slots + change + unitsHtml + xi,
      T('라인업이 입력된 ' + L.matches + '경기 기준이며, 포지션 표기(LCB/RCB 등)는 입력된 라인업 그대로예요.',
        'Based on the ' + L.matches + ' matches with lineups; position labels are as entered.'));
  }

  var selectedSummaryMetric = 'ppg';

  function renderSummaryMetrics(ctx, data) {
    var T = lang(ctx);
    var totals = data.tiers.all;
    if (!totals.g) {
      return '<p class="metric-summary-note">' + T('이 범위에서 분석할 수 있는 경기 결과가 아직 없어요.', 'There are no match results to analyse in this view yet.') + '</p>';
    }
    var scope = scopeLabel(ctx);
    var metrics = [

      winMode(ctx) ? {
        id: 'ppg',
        label: T('승률','Win rate'),
        value: fmt1(metric(ctx,totals)),
        unit: '%',
        note: T('전체 경기 중 승리한 경기의 비율이에요. 승부차기 승리도 포함해요.',
                'Share of matches won, including penalty shootouts.')
      } : { id: 'ppg', label: T('경기당 승점', 'Points per game'), value: fmt2(totals.ppg), unit: T('점', ''),
        note: T('승리 3점, 무승부 1점, 패배 0점으로 계산한 경기당 평균이에요.', 'Average points per game using 3 for a win, 1 for a draw, and 0 for a loss.') },
      { id: 'gfpg', label: T('경기당 득점', 'Goals per game'), value: fmt2(totals.gfpg), unit: T('골', ''),
        note: T('치주물루가 넣은 골을 경기 수로 나눈 평균이에요.', 'The goals Chizumulu scored divided by the number of games.') },
      { id: 'gapg', label: T('경기당 실점', 'Goals conceded per game'), value: fmt2(totals.gapg), unit: T('골', ''),
        note: T('치주물루가 내준 골을 경기 수로 나눈 평균이에요.', 'The goals Chizumulu conceded divided by the number of games.') }
    ];
    var panels = metrics.map(function (metric) {
      return '<div data-summary-value="' + metric.id + '"' + (metric.id === selectedSummaryMetric ? '' : ' hidden') + '>' +
        '<h2 class="metric-summary-title">' + metric.label + '</h2>' +
        '<strong class="metric-summary-value">' + metric.value + '<span>' + metric.unit + '</span></strong>' +
        '<p class="metric-summary-note">' + metric.note + '</p></div>';
    }).join('');
    var buttons = metrics.map(function (metric) {
      var selected = metric.id === selectedSummaryMetric;
      return '<button type="button" class="stat-cat-pill' + (selected ? ' active' : '') + '" data-summary-metric="' + metric.id +
        '" aria-pressed="' + selected + '" aria-controls="taSummaryMetricValue">' + metric.label + '</button>';
    }).join('');
    var sample = scope + ' · ' + totals.g + T('경기', ' matches');
    if (data.tiers.forfeits) sample += ' · ' + T('몰수 경기 제외', 'Forfeits excluded');
    return '<div id="taSummaryMetricValue" aria-live="polite" aria-atomic="true">' + panels + '</div>' +
      '<p class="metric-summary-meta">' + sample + '</p>' +
      '<div class="stat-cat-pills ta-metric-options" role="group" aria-label="' + T('전력분석 지표 선택', 'Select a team metric') + '">' + buttons + '</div>';
  }

  // ---- 맨 위 요약 + 섹션 이동 칩 ----
  function renderSummary(ctx, data) {
    var T = lang(ctx);
    var name = makeNamer(ctx);
    var rows = [];
    function add(label, valueHtml) {
      rows.push('<div class="ta-sum-row"><span class="ta-sum-label">' + label + '</span><span class="ta-sum-value">' + valueHtml + '</span></div>');
    }
    var tierName = { top: T('상위권', 'Top'), mid: T('중위권', 'Middle'), bottom: T('하위권', 'Bottom') };
    var ex = tierExtremes(ctx, data);
    add(T('가장 강한 상대 유형', 'Best opponent level'), ex
      ? '<b>' + tierName[ex.best.key] + '</b> <span class="ta-dim">' + metricText(ctx,ex.best.agg) + (winMode(ctx) ? ' · ' : T('점/경기 · ', ' pts/g · ')) + ex.best.agg.g + T('경기', ' games') + '</span>' + smallBadge(ctx, ex.best.agg.g)
      : '<span class="ta-dim">' + T('비교할 경기가 아직 부족해요', 'Not enough games to compare yet') + '</span>');

    var e = data.network.edges[0];
    add(T('최강 콤비', 'Top combo'), e && e.count >= 2
      ? '<b>' + esc(name(e.from) + ' → ' + name(e.to)) + '</b> <span class="ta-dim">' + e.count + T('골', ' goals') + '</span>'
      : '<span class="ta-dim">' + T('반복된 콤비가 아직 없어요', 'No repeated combo yet') + '</span>');

    var f = data.lineup.formations[0];
    add(T('주 포메이션', 'Main formation'), f
      ? '<b>' + esc(f.formation) + '</b> <span class="ta-dim">' + f.agg.g + '/' + data.lineup.matches + T('경기', ' games') + '</span>'
      : '<span class="ta-dim">-</span>');

    add(T('평균 선발 변경', 'Avg. XI changes'), data.lineup.matches > 1
      ? '<b>' + fmt1(data.lineup.avgChanges) + T('명', '') + '</b> <span class="ta-dim">' + T('직전 경기 대비', 'vs previous match') + '</span>'
      : '<span class="ta-dim">-</span>');

    var chips = [
      ['taSecTiers', T('상대 유형', 'Opponents')], ['taSecScoring', T('득점', 'Scoring')],
      ['taSecReport', T('리포트', 'Scouting')], ['taSecPlayers', T('선수 비교', 'Players')], ['taSecSubs', T('교체', 'Subs')], ['taSecLineup', T('선발', 'Lineup')]
    ].map(function (c) {
      return '<button type="button" class="ta-nav-chip" data-target="' + c[0] + '">' + c[1] + '</button>';
    }).join('');
    return '<div class="ti-card ta-card ta-summary" id="taSummary">' + renderSummaryMetrics(ctx, data) +
      '<div class="ta-sum-title">' + T('핵심 요약', 'Key Takeaways') + '</div><div class="ux-overview">' + rows.join('') + '</div>' +
      '<div class="ta-nav">' + chips + '</div></div>';
  }

  // ---- 전체 ----
  function render(ctx) {
    CUR_CTX = ctx;
    var T = lang(ctx);
    var data = compute(ctx);
    var x = ctx.extraSections || {};
    return renderSummary(ctx, data) + (ctx.scopeNote || '') +
      analysisPanel('taSecTiers', T('상대 유형별 성적', 'Results by opponent level'), '01', renderTiers(ctx, data) + (ctx.scoreMarginHtml || '')) +
      analysisPanel('taSecScoring', T('득점 패턴', 'Scoring patterns'), '02', renderNetwork(ctx, data) + renderGoalTimes(ctx, data) + (x.scoring || '')) +
      analysisPanel('taSecReport', T('상대별 리포트', 'Opponent scouting report'), '03', renderOpponentReport(ctx, data)) +
      analysisPanel('taSecPlayers', T('선수 비교', 'Player comparison'), '04', renderPlayerCompare(ctx, data)) +
      analysisPanel('taSecSubs', T('교체 활용 현황', 'Substitutions'), '05', renderSubstitutions(ctx, data) + (x.subs || '')) +
      analysisPanel('taSecLineup', T('선발 조합·포메이션', 'Starting XI & formation'), '06', renderLineups(ctx, data) + (x.lineup || ''));
  }

  // ---------------------------------------------------------------------
  // 이벤트 연결 (render 결과를 DOM에 넣은 뒤 호출)
  // ---------------------------------------------------------------------
  function bind(rootEl, ctx) {
    if (!rootEl) return;
    var reduce = typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var metricButtons = rootEl.querySelectorAll('[data-summary-metric]');
    var metricPanels = rootEl.querySelectorAll('[data-summary-value]');
    metricButtons.forEach(function (button) {
      button.addEventListener('click', function () {
        selectedSummaryMetric = button.dataset.summaryMetric;
        metricButtons.forEach(function (item) {
          var selected = item === button;
          item.classList.toggle('active', selected);
          item.setAttribute('aria-pressed', String(selected));
        });
        metricPanels.forEach(function (panel) {
          panel.hidden = panel.dataset.summaryValue !== selectedSummaryMetric;
        });
      });
    });
    Array.prototype.forEach.call(rootEl.querySelectorAll('.ta-nav-chip, .ta-top-link'), function (b) {
      b.addEventListener('click', function () {
        var t = rootEl.querySelector('#' + b.getAttribute('data-target'));
        if (t && t.matches('details')) {
          t.open = true;
          t.querySelector('summary').focus({preventScroll:true});
        }
        if (t && t.scrollIntoView) t.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
      });
    });
    Array.prototype.forEach.call(rootEl.querySelectorAll('.ta-more-btn'), function (b) {
      b.addEventListener('click', function () {
        var tb = rootEl.querySelector('#' + b.getAttribute('data-more'));
        if (!tb) return;
        var open = tb.hasAttribute('hidden');
        if (open) tb.removeAttribute('hidden'); else tb.setAttribute('hidden', '');
        b.setAttribute('aria-expanded', open ? 'true' : 'false');
        b.textContent = open ? b.getAttribute('data-less') : b.getAttribute('data-more-label');
      });
    });
    var sel = rootEl.querySelector('#taOpponentSelect');
    if (sel) {
      sel.addEventListener('change', function () {
        selectedOpp = sel.value;
        var box = rootEl.querySelector('#taOpponentReport');
        if (box) box.innerHTML = renderOpponentReportBody(ctx, buildGames(ctx, ctx.myEn, true), selectedOpp);
      });
    }
    var selA = rootEl.querySelector('#taPlayerA'), selB = rootEl.querySelector('#taPlayerB');
    if (selA && selB) {
      var redrawPlayers = function (changed) {
        var pdata = computePlayerStats(ctx);
        // Selecting the other player swaps sides without introducing a third player.
        if (selA.value === selB.value) {
          if (changed === selA) selB.value = selectedPlayerA;
          else selA.value = selectedPlayerB;
        }
        selectPlayers(selA.value, selB.value);
        var box = rootEl.querySelector('#taPlayerCompare');
        if (box) box.innerHTML = wrapTables(renderPlayerCompareBody(ctx, pdata, selectedPlayerA, selectedPlayerB));
        var st = rootEl.querySelector('#taPlayerStatus');
        if (st) {
          var nm = makeNamer(ctx);
          st.textContent = (ctx.isKorean ? '비교 대상이 ' : 'Now comparing ') + nm(selectedPlayerA, true) + (ctx.isKorean ? ' 선수와 ' : ' and ') + nm(selectedPlayerB, true) + (ctx.isKorean ? ' 선수로 바뀌었어요.' : '.');
        }
      };
      selA.addEventListener('change', function () { redrawPlayers(selA); });
      selB.addEventListener('change', function () { redrawPlayers(selB); });
    }
    var svg = rootEl.querySelector('.ta-network');
    if (svg) {
      var pinned = null;
      var nodes = svg.querySelectorAll('.ta-node');
      var edges = svg.querySelectorAll('.ta-edge');
      var apply = function (n) {
        if (n == null) {
          svg.classList.remove('ta-focus');
          Array.prototype.forEach.call(nodes, function (g) { g.classList.remove('ta-on'); });
          Array.prototype.forEach.call(edges, function (e) { e.classList.remove('ta-on'); });
          return;
        }
        svg.classList.add('ta-focus');
        var linked = {}; linked[n] = true;
        Array.prototype.forEach.call(edges, function (e) {
          var on = e.getAttribute('data-from') === String(n) || e.getAttribute('data-to') === String(n);
          e.classList.toggle('ta-on', on);
          if (on) { linked[e.getAttribute('data-from')] = true; linked[e.getAttribute('data-to')] = true; }
        });
        Array.prototype.forEach.call(nodes, function (g) { g.classList.toggle('ta-on', !!linked[g.getAttribute('data-n')]); });
      };
      Array.prototype.forEach.call(nodes, function (g) {
        var n = g.getAttribute('data-n');
        g.addEventListener('mouseenter', function () { if (pinned == null) apply(n); });
        g.addEventListener('mouseleave', function () { if (pinned == null) apply(null); });
        var toggle = function () { pinned = (pinned === n) ? null : n; apply(pinned); };
        g.addEventListener('click', toggle);
        g.addEventListener('keydown', function (ev) { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); toggle(); } });
      });
    }
  }

  return {
    render: render,
    bind: bind,
    selectPlayers: selectPlayers,
    compute: compute,
    // 단위 테스트/디버깅용
    _buildGames: buildGames,
    _computeOpponentReport: computeOpponentReport,
    _computePlayerStats: computePlayerStats,
    _computeTogether: computeTogether
  };
}));
