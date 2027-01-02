// Node-only 26/27 comparison. Neither the site nor predict-worker.js imports this module.
import assert from 'node:assert/strict';
import { readFileSync, appendFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { createContext, runInContext, runInNewContext } from 'node:vm';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const source = read('data.js');
const club = 'Chizumulu United FC';
const cohort = JSON.parse(read('scripts/cup-forecast-shadow-20270102.json'));

// 2025 final tables, not current divisions (https://rsssf.org/tablesm/malaw2025.html).
// [tier, played, goals for, goals against, home/away imbalance in goals].
// Only membership was available for the two other regional premier league clubs.
const external = {
  'FCB Nyasa Big Bullets': [1, 30, 60, 20], 'Mighty Tigers': [1, 30, 21, 35],
  'Baka City': [2, 22, 27, 15], 'Bangwe All Stars': [2, 22, 26, 23],
  'Chintheche United FC': [2, 22, 23, 33], 'Chilumba Barracks FC': [2, 22, 21, 32],
  'Jenda United FC': [2, 22, 14, 47],
  'Zingwangwa United': [3], 'FC Shire / Shire Wimbe': [3]
};

export function evidence(archive, aliases, prior, names) {
  const rename = t => aliases[t] || t;
  const league = new Map(Object.entries(external));
  const advantage = (prior.homeGoals - prior.awayGoals) / prior.matches;
  // Mirror the same 229 played matches as league-prior.test.mjs, including former clubs.
  for (const [old, { matches }] of archive.scorerIndex.teams) {
    const name = rename(old);
    let n = 0, gf = 0, ga = 0, homeMinusAway = 0;
    for (const m of matches) {
      const home = m.ha === 'H';
      if (m.status || m.forfeit ||
          (m.date === '2025-09-20' && (home ? name : rename(m.opp)) === 'Chipolopolo Boys FC')) continue;
      n++;
      gf += m.us;
      ga += m.them;
      homeMinusAway += home ? 1 : -1;
    }
    league.set(name, [3, n, gf, ga, homeMinusAway * advantage]);
  }
  const byTeam = new Map(names.map(name => [name, []]));
  const seen = new Set();
  const coverage = { full: 0, tierOnly: 0, uncertain: 0 };
  for (const m of archive.cupHistory.matches) {
    if (m.held || m.forfeit || !m.score || !/^[FC]\d+$/.test(m.stage) ||
        !m.date || m.date >= '2026-07-01') continue;
    const a = rename(m.a), b = rename(m.b);
    if (!byTeam.has(a) && !byTeam.has(b)) continue;
    const id = JSON.stringify([m.stage, ...[a, b].sort()]);
    assert(!seen.has(id), 'Repeated cup match ' + id);
    seen.add(id);
    assert(m.score.length === 2 && m.score.every(g => Number.isInteger(g) && g >= 0));
    // Unknown league membership must never imply a particular division.
    const known = league.has(a) && league.has(b);
    const full = known && league.get(a)[1] && league.get(b)[1];
    const weight = full ? 0.10 : known ? 0.05 : 0.025;
    coverage[full ? 'full' : known ? 'tierOnly' : 'uncertain']++;
    for (const [team, opponent, sign] of [[a, b, 1], [b, a, -1]]) {
      if (!byTeam.has(team)) continue;
      const [tier, n, gf, ga, gap = 0] = league.get(opponent) || [];
      const rating = n ? (gf - ga - gap) / (n + 8) : 0;
      // Neutral, average tier-3 reference. Keep penalties out of regulation margins.
      const expected = known ? 2.4 * Math.tanh((0.55 * (tier - 3) - rating) / 2) : 0;
      const margin = sign * (m.score[0] - m.score[1]);
      const residual = Math.max(-3, Math.min(3, margin - expected));
      byTeam.get(team).push({ opponent, weight, residual });
    }
  }
  return { byTeam, coverage };
}

export function adjust(strengths, home, away, byTeam, prior, limits) {
  const index = { ...strengths.teamHomeAway };
  const mean = (prior.homeGoals + prior.awayGoals) / (2 * prior.matches);
  for (const [name, other] of [[home, away], [away, home]]) {
    const team = index[name];
    if (!team) continue;
    let signal = 0;
    for (const row of byTeam.get(name) || []) {
      // The four Chizumulu cup meetings already feed the historical H2H adjustment.
      if ((name === club || other === club) && row.opponent === other) continue;
      signal += row.weight * row.residual;
    }
    if (!signal) continue;
    const update = index[name] = { ...team };
    const clamp = v => Math.max(limits.min, Math.min(limits.max, v));
    for (const venue of ['home', 'away']) {
      const shift = signal / (4 * mean * (team[venue + 'Sample'] + limits.prior));
      update[venue + 'Attack'] = clamp(team[venue + 'Attack'] + shift);
      update[venue + 'Defense'] = clamp(team[venue + 'Defense'] - shift);
    }
  }
  return { ...strengths, teamHomeAway: index };
}

// The archive is read only in Node to verify and regenerate the compact production table.
export function archiveEvidence(ctx) {
  const { archive, aliases } = runInNewContext(read('archive-2526.js') +
    '\n;({ archive: ARCHIVE_2526, aliases: ARCHIVE_ALIAS_MAP })');
  const { names, prior } = runInContext('({ names: leagueData.map(t => t.nameEn), prior: LEAGUE_PRIOR_2526 })', ctx);
  return evidence(archive, aliases, prior, names);
}

export function priorTable(byTeam) {
  return Object.fromEntries(Array.from(byTeam, ([name, games]) => {
    const sum = except => games.reduce((v, r) => v + (r.opponent === except ? 0 : r.weight * r.residual), 0);
    const signals = { all: sum() };
    for (const { opponent } of games) {
      if ((name === club || opponent === club) && byTeam.has(opponent)) signals[opponent] = sum(opponent);
    }
    return [name, signals];
  }));
}

// Keep the original frozen schema. "live" was the pre-rollout model on Jan 2.
// Only the baseline VM bypasses the deployed cup prior. Production runs unchanged.
export function engine(withCup = false) {
  const ctx = createContext({});
  runInContext(source, ctx, { filename: 'data.js' });
  if (!withCup) ctx.leagueForecastStrengthsForFixtures = ctx.leagueStrengthsForFixtures;
  else if (runInContext("SEASON_START.startsWith('2026-')", ctx)) {
    const { byTeam, coverage } = archiveEvidence(ctx);
    ctx.coverage = coverage;
    assert.deepEqual(JSON.parse(runInContext('JSON.stringify(LEAGUE_CUP_PRIOR_2526)', ctx)),
      priorTable(byTeam), 'Rebuild LEAGUE_CUP_PRIOR_2526 with --prior after any archive correction');
  }
  return ctx;
}

const odds = p => [p.homeWinPct, p.drawPct, p.awayWinPct];
export function upcoming(live, trial) {
  return live.generateRemainingFixtures().filter(m => m.kickoffDate).map(({ home, away, kickoffDate }) => {
    const predict = ctx => odds(ctx.predictSingleMatch(home.nameEn, home.nameKo, away.nameEn, away.nameKo));
    return { date: kickoffDate, home: home.nameEn, away: away.nameEn, live: predict(live), trial: predict(trial) };
  });
}

export function summary(rows) {
  if (!rows.length) return { n: 0 };
  const sum = fn => rows.reduce((s, r) => s + fn(r), 0);
  return { n: rows.length, hits: sum(r => +r.wdlCorrect),
    brier: sum(r => r.brierScore) / rows.length, log: sum(r => r.logLoss) / rows.length };
}

// Frozen on Jan 2, only dated future fixtures. Do not regenerate odds after results arrive.
export function frozenScores(rows, snapshot = cohort) {
  const key = (h, a) => JSON.stringify([h, a]);
  const eligible = new Map();
  for (const row of rows) {
    if (row.forfeit || !row.kickoffDate || row.kickoffDate <= snapshot.cutoff) continue;
    const id = key(row.homeEn, row.awayEn);
    assert(!eligible.has(id), 'Duplicate league pairing ' + id);
    eligible.set(id, row.actualResult);
  }
  const scored = { live: [], trial: [] };
  const seen = new Set();
  for (const game of snapshot.games) {
    const id = key(game.home, game.away);
    assert(game.date > snapshot.cutoff && !seen.has(id));
    seen.add(id);
    const y = ['H', 'D', 'A'].indexOf(eligible.get(id));
    if (y < 0) continue;
    for (const side of ['live', 'trial']) {
      const p = game[side].map(v => v / 100);
      assert(p.length === 3 && p.every(v => v >= 0 && v <= 1) && Math.abs(p[0]+p[1]+p[2]-1) < 1e-6);
      const pick = p[0] >= p[1] && p[0] >= p[2] ? 0 : p[2] >= p[1] ? 2 : 1;
      scored[side].push({ wdlCorrect: pick === y,
        brierScore: p.reduce((s,v,i) => s + (v - Number(i === y)) ** 2, 0),
        logLoss: -Math.log(Math.max(1e-15, p[y])) });
    }
  }
  return { live: summary(scored.live), trial: summary(scored.trial), total: snapshot.games.length };
}

export function compare({ iterations = 30000, simulate = false } = {}) {
  const live = engine();
  const trial = engine(true);
  if (!trial.coverage) return { skipped: true };
  const liveRows = live.computeAiPredictionTrackRecord().rows;
  const trialRows = trial.computeAiPredictionTrackRecord().rows;
  assert.equal(liveRows.length, trialRows.length);
  let changes = 0;
  liveRows.forEach((r, i) => {
    const t = trialRows[i];
    for (const key of ['kickoffDate', 'homeEn', 'awayEn', 'actualResult']) assert.equal(r[key], t[key]);
    if (r.predictedResult !== t.predictedResult) changes++;
  });
  const result = {
    models: { live: 'pre-cup baseline', trial: 'deployed 25/26 cup prior' },
    coverage: trial.coverage, changes,
    replay: { live: summary(liveRows), trial: summary(trialRows) },
    frozen: frozenScores(liveRows),
    upcoming: upcoming(live, trial)
  };
  // Recompute both scenarios with the same seeds for a direct comparison.
  if (simulate) {
    const baseline = live.runMonteCarloSimulation(iterations);
    const alternate = trial.runMonteCarloSimulation(iterations);
    result.simulation = baseline.results.map(row => {
      const alt = alternate.results.find(r => r.nameEn === row.nameEn);
      const values = t => ({ promotion: t.promotePct, rank: t.avgFinalRank, points: t.avgFinalPts,
        title: t.championPct, relegation: t.relegatePct });
      return { team: row.nameEn, baseline: values(row), deployed: values(alt) };
    });
  }
  return result;
}

function markdown(result) {
  if (result.skipped) return '26/27 전용 컵 보정 검증 종료';
  const line = (label, s) => s.n
    ? '| ' + label + ' | ' + s.hits + '/' + s.n + ' | ' + s.brier.toFixed(6) + ' | ' + s.log.toFixed(6) + ' |'
    : '| ' + label + ' | 결과 대기 | — | — |';
  const show = p => p.map(v => v.toFixed(2)).join(' / ');
  const pair = r => (r.home + ' – ' + r.away).replace(/[|\r\n<>]/g, ' ');
  return [
    '## 26/27 리그 · 컵 상대 전력 보정 비교',
    '승무패와 승격 예측에 25/26 컵 상대 보정을 적용했습니다. 오차는 낮을수록 좋습니다.',
    '',
    '| 표본 | 적중 | 브라이어 | 로그 손실 |', '|---|---:|---:|---:|',
    line('누적 재검증 · 종전', result.replay.live), line('누적 재검증 · 운영(보정)', result.replay.trial),
    line('고정 예측 · 종전', result.frozen.live), line('고정 예측 · 운영(보정)', result.frozen.trial),
    '',
    '고정 예측은 2027년 1월 2일에 저장한 ' + result.frozen.total +
      '경기입니다. 몰수 경기를 제외하고 홈·원정이 같은 경기만 채점합니다.',
    '',
    '### 일정이 있는 잔여 경기 · 현재 기록 기준 (%)',
    '| 현지 날짜 | 홈 – 원정 | 종전 승 / 무 / 패 | 운영 승 / 무 / 패 |', '|---|---|---:|---:|',
    ...result.upcoming.map(r => '| ' + r.date + ' | ' + pair(r) + ' | ' + show(r.live) + ' | ' + show(r.trial) + ' |')
  ].join('\n') + '\n';
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv.includes('--prior')) {
    const table = priorTable(archiveEvidence(engine()).byTeam);
    console.log('const LEAGUE_CUP_PRIOR_2526 = {');
    for (const [name, values] of Object.entries(table)) {
      console.log('  ' + JSON.stringify(name) + ': ' + JSON.stringify(values) + ',');
    }
    console.log('};');
  } else {
    const result = compare({ simulate: process.argv.includes('--simulate') });
    if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, markdown(result));
    console.log(JSON.stringify(result, null, 2));
  }
}
