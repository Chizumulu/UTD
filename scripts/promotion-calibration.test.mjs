import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const ctx = vm.createContext({ console });
vm.runInContext(fs.readFileSync(new URL('../data.js', import.meta.url), 'utf8'), ctx);
const { buildIslandForfeitModel: fit, estimateIslandForfeitRate: estimate } = ctx;
const island = 'Chizumulu United FC';
const visitors = ['Raiply FC', 'Ekwendeni FC', 'Mafu Stars FC', 'Luviri FC', 'Jenda United FC'];
const hosts = ['Vision S Academy', 'Chilumba Barracks FC', 'Chipolopolo Boys FC', 'Euthini Veterans FC'];
const game = (homeEn, awayEn, kickoffDate, forfeit = false) =>
  ({ homeEn, awayEn, kickoffDate, homeScore: 3, awayScore: 0, forfeit });
const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-12, actual + ' != ' + expected);

// Identical 3–0 scorelines. Only two visitors have a prior away forfeit.
const trips = visitors.flatMap((away, i) => hosts.map((home, j) =>
  game(home, away, '2026-07-01', i < 2 && j === 0)));
const history = [...trips, game(island, 'Chihame All Stars FC', '2026-07-02')];
const heldOut = visitors.map((away, i) => game(island, away, '2026-07-03', i < 2));
const good = [...history, ...heldOut];
const model = fit(good);
close(model.baseRate, (2 + 5 * 2 / 20) / 11);
// Four trips are removed from the background pool before shrinking the visitor.
close(model.candidateFor(visitors[0]), (2 + 5 * (1 + 14 / 16) / 18) / 11);
close(model.weight, 5 / 19);
assert.ok(model.rateFor(visitors[0]) > model.baseRate && model.rateFor(visitors[0]) < model.candidateFor(visitors[0]));
assert.ok(model.rateFor(visitors[3]) < model.baseRate && model.rateFor(visitors[3]) > model.candidateFor(visitors[3]));
assert.equal(estimate(good), model.baseRate);
assert.equal(estimate(good, 'Unknown'), model.baseRate);
assert.equal(estimate([...good].reverse(), visitors[0]), model.rateFor(visitors[0]));
assert.equal(fit(good.slice(0, -1)).weight, 0);
assert.equal(fit([...history, ...heldOut.map(m => ({ ...m, forfeit: !m.forfeit }))]).weight, 0);
assert.equal(fit([...history, ...heldOut.map(m => ({ ...m, forfeit: true }))]).weight, 0);
for (const date of ['2026-07-03', '2026-07-04', undefined]) {
  const late = good.map(m => m.homeEn === island ? m : { ...m, kickoffDate: date });
  assert.equal(fit(late).compared, 0, 'No same-day, future or undated training evidence');
}

const away = visitors[0], sample = trips[0];
const ignored = [
  { competition: 'faCup2627' }, { cupId: 'cup' }, { postponed: true }, { movedToWeek: 4 },
  { competition: 'historical' }, { cancelled: true }, { canceled: true }, { haConfirmed: false },
  { venueEn: 'Other ground' }, { venueType: 'neutral' }, { predictionVenue: 'neutral' },
  { homeScore: -1 }, { awayScore: null }, { byeEn: 'Club' }
].map((fields, i) => ({ ...sample, fixtureId: 'ignored-' + i, ...fields }));
ignored.push(game('Chibavi Real Stars FC', 'Lube Masters FC', '2026-07-01', true),
  { ...heldOut[0], venueEn: 'Other ground', fixtureId: 'wrong-island-ground' });
assert.equal(estimate([...ignored, ...good, ...good], away), model.rateFor(away));
const reversedAward = { ...sample, homeScore: 0, awayScore: 3 };
const sparse = fit([...good.slice(2), reversedAward]);
assert.equal(sparse.candidateFor(away), sparse.baseRate, 'A home forfeit is not a third trip');

// Report all three series. The candidate's retrospective score is not the
// score of the model that could actually have been selected before kickoff.
const season = ctx.collectPlayedMatches();
const games = season.filter(m => m.kickoffDate && ctx.isIslandHomeMatch(m));
const trials = games.map(m => {
  const past = fit(season.filter(x => x.kickoffDate && x.kickoffDate < m.kickoffDate));
  return { y: Number(m.forfeit === true && m.homeScore > m.awayScore),
    base: past.baseRate, candidate: past.candidateFor(m.awayEn), selected: past.rateFor(m.awayEn) };
});
const metrics = key => {
  let brier = 0, logLoss = 0;
  for (const r of trials) {
    assert.ok(r[key] >= 0 && r[key] <= 1);
    brier += (r[key] - r.y) ** 2;
    logLoss -= Math.log(Math.max(1e-12, r.y ? r[key] : 1 - r[key]));
  }
  return trials.length ? { brier: brier / trials.length, logLoss: logLoss / trials.length } : null;
};
const current = fit(season);
const fixtures = ctx.generateRemainingFixtures(season);
const original = ctx.buildLeagueScoreSampler;
const observed = [];
try {
  ctx.buildLeagueScoreSampler = (...args) => {
    observed.push(args[4]);
    return original(...args);
  };
  ctx.runMonteCarloSimulation(2, null, 42);
  assert.deepEqual(observed, Array.from(fixtures, f => f.islandHome ? current.rateFor(f.away.nameEn) : 0));
  observed.length = 0;
  ctx.runMonteCarloSimulation(2, null, 42, undefined, { model: 'legacy' });
  assert.deepEqual(observed, Array(fixtures.length).fill(0));
} finally {
  ctx.buildLeagueScoreSampler = original;
}
console.log('ISLAND_AWARD_CALIBRATION', JSON.stringify({
  n: trials.length, awards: trials.filter(r => r.y).length,
  base: metrics('base'), candidate: metrics('candidate'), selected: metrics('selected'),
  compared: current.compared, weight: current.weight, baseRate: current.baseRate,
  remaining: fixtures.filter(f => f.islandHome).map(f => [f.away.nameEn, current.rateFor(f.away.nameEn)])
}));
