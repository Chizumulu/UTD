import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const source = read('data.js');
const quiet = { log() {}, warn() {}, info() {}, error: console.error };
const ctx = vm.createContext({ console: quiet });
const run = code => vm.runInContext(code, ctx);
const copy = obj => JSON.parse(JSON.stringify(obj));
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, a + ' != ' + b);
run(source);

test('229 previous results reproduce the scoring totals and the renamed clubs', () => {
  const { data, aliases } = vm.runInNewContext(read('archive-2526.js') + '\n;({data: ARCHIVE_2526, aliases: ARCHIVE_ALIAS_MAP})');
  const prior = copy(run('LEAGUE_PRIOR_2526'));
  const names = new Set(run('leagueData.map(t => t.nameEn)'));
  const summary = { matches: 0, homeGoals: 0, awayGoals: 0, clubs: {} };
  for (const [old, { matches }] of data.scorerIndex.teams) {
    const team = aliases[old] || old;
    const totals = [0, 0, 0, 0, 0, 0];
    for (const m of matches) {
      if (m.status || m.forfeit) continue;
      // The 20 September game has a published score but a disputed kickoff.
      const home = m.ha === 'H' ? team : aliases[m.opp] || m.opp;
      if (home === 'Chipolopolo Boys FC' && m.date === '2025-09-20') continue;
      const i = m.ha === 'H' ? 0 : 3;
      totals[i]++;
      totals[i + 1] += m.us;
      totals[i + 2] += m.them;
      if (i === 0) {
        summary.matches++;
        summary.homeGoals += m.us;
        summary.awayGoals += m.them;
      }
    }
    if (names.has(team)) summary.clubs[team] = totals;
  }
  assert.equal(summary.matches, 229);
  assert.equal(Object.keys(summary.clubs).length, 10);
  assert.deepEqual(prior, summary);
});

test('league-only fallback is symmetric and team weight tapers without changing current samples', () => {
  const { start, late, unchanged, mixed, reverse, newcomer, outside } = run(`(() => {
    const base = computeTeamHomeAwayStrengths([]);
    const club = 'Chizumulu United FC', old = 'Mafu Stars FC', fresh = 'Jenda United FC';
    const pick = leagueStrengthsForFixtures(base, 0);
    const team = pick(club, old).teamHomeAway[club];
    const later = computeTeamHomeAwayStrengths([]);
    later.teamHomeAway[club].homeSample = 6;
    const late = leagueStrengthsForFixtures(later, 30)(club, old);
    return {
      start: team, late, unchanged: base.teamHomeAway[club],
      mixed: pick(club, fresh), reverse: pick(fresh, club),
      newcomer: pick(fresh, 'Luviri FC'), outside: pick(club, 'Unknown') === base
    };
  })()`);
  const name = 'Chizumulu United FC';
  assert.equal(outside, true);
  assert.equal(unchanged.homeAttack, 1);
  assert.equal(start.homeSample, 0);
  assert.notEqual(start.homeAttack, 1);
  close(late.teamHomeAway[name].homeAttack - 1, (start.homeAttack - 1) / 2);
  close(mixed.homeBaseline, 467 / 229);
  close(mixed.awayBaseline, 226 / 229);
  for (const s of [mixed, reverse, newcomer]) assert.equal(s.teamHomeAway[name].homeAttack, 1);
});

test('walk-forward excludes same-day scores, future scores, later cups and league forfeits', () => {
  const forecasts = run(`(() => {
    const full = collectPredictionMatches().filter(m => m.kickoffDate);
    const sample = full.slice(0, 12);
    const date = sample.at(-1).kickoffDate;
    const changed = full.map(m => m.kickoffDate < date ? m : { ...m, homeScore: 7, awayScore: 3 });
    const cup = { id:'test', year:2026, rounds:[{ matches:[{ ...sample[0], id:'test', date,
      home:sample[0].homeEn, away:sample[0].awayEn, homeScore:9, awayScore:0 }] }] };
    const predict = rows => _computeAiPredictionTrackRecordUncached(rows).rows.slice(0, sample.length)
      .map(m => [m.homeWinPct, m.drawPct, m.awayWinPct]);
    const before = predict(sample);
    cupTournaments.push(cup);
    try {
      const after = predict(collectPredictionMatches([...changed, { ...sample[0], forfeit:true }]));
      return { before, after };
    } finally { cupTournaments.pop(); }
  })()`);
  assert.deepEqual(forecasts.after, forecasts.before);
});

test('worker and main thread produce identical league projections without loading the archive', () => {
  const worker = vm.createContext({ console: quiet, URLSearchParams,
    self: { location: { search: '?dataV=042' }, postMessage(msg) { worker.reply = msg; } },
    importScripts(url) { assert.equal(url, 'data.js?v=042'); vm.runInContext(source, worker); }
  });
  vm.runInContext(read('predict-worker.js'), worker);
  worker.self.onmessage({ data: { requestId: 7, iterations: 120 } });
  assert.equal(worker.reply.error, undefined);
  assert.equal(worker.reply.requestId, 7);
  assert.deepEqual(copy(worker.reply.result), copy(run('runMonteCarloSimulation(120)')));
});
