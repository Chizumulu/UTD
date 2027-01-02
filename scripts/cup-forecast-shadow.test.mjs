import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInContext } from 'node:vm';
import { engine, adjust, archiveEvidence, frozenScores, upcoming, summary } from './cup-forecast-shadow.mjs';

const live = engine();
const trial = engine(true);
const chi = 'Chizumulu United FC';
const opp = 'Euthini Veterans FC';
const plain = o => JSON.parse(JSON.stringify(o));
const close = (v, target) => assert.ok(Math.abs(v - target) < 1e-7, v + ' vs ' + target);
const seed = JSON.parse(readFileSync(new URL('cup-forecast-shadow-20270102.json', import.meta.url)));
const rows = live.computeAiPredictionTrackRecord().rows;
const shadow = trial.computeAiPredictionTrackRecord().rows;

test('production includes the reviewed prior, with no duplicate Chizumulu H2H', () => {
  assert.equal(live.coverage, undefined);
  assert.deepEqual(trial.coverage, { full: 24, tierOnly: 3, uncertain: 19 });
  const team = { homeAttack: 1, homeDefense: 1, awayAttack: 1, awayDefense: 1, homeSample: 0, awaySample: 3 };
  const initial = { teamHomeAway: { [chi]: team, [opp]: team } };
  const change = (other) => adjust(initial, chi, other,
    new Map([[chi, [{ opponent: opp, residual: 2, weight: .10 }]]]),
    { homeGoals: 2, awayGoals: 1, matches: 1 }, { prior: 6, min: 0.4, max: 2 });
  assert.deepEqual(change(opp), initial);
  const updated = change('Other').teamHomeAway[chi];
  close(updated.homeAttack, 1 + .2 / 36);
  close(updated.awayDefense, 1 - .2 / 54);
  assert.equal(team.homeAttack, 1);
});

test('replay uses earlier dates only, preserving results and calibration selection', () => {
  assert.equal(rows.length, shadow.length);
  for (const [i, r] of rows.entries()) {
    const t = shadow[i];
    for (const key of ['homeEn', 'awayEn', 'actualResult', 'kickoffDate', 'selectedVariant']) assert.equal(r[key], t[key]);
    close(t.homeWinPct + t.drawPct + t.awayWinPct, 100);
  }
  const input = trial.collectPredictionMatches().filter(m => m.kickoffDate);
  const day = input[10].kickoffDate;
  const changed = input.map(m => m.kickoffDate < day ? m : { ...m, homeScore: 7, awayScore: 3 });
  const before = list => list.filter(r => r.kickoffDate <= day).map(r => [r.homeWinPct, r.drawPct, r.awayWinPct]);
  assert.deepEqual(before(trial._computeAiPredictionTrackRecordUncached(changed).rows), before(shadow));
  assert.ok(summary(shadow).brier > 0);
  assert.ok(shadow.some((row, i) => Math.abs(row.homeWinPct - rows[i].homeWinPct) > 0.01));
});

test('the saved set only scores finished matches of the same orientation after cutoff', () => {
  assert.equal(seed.games.length, 39);
  const first = seed.games[0];
  const fixture = { homeEn: first.home, awayEn: first.away, actualResult: 'H', kickoffDate: first.date };
  const result = frozenScores([fixture, { ...fixture, forfeit: true }, { ...fixture, kickoffDate: seed.cutoff }]);
  assert.equal(result.live.n, 1);
  assert.equal(result.trial.n, 1);
  close(result.live.log, -Math.log(first.live[0]/100));
  assert.equal(frozenScores([{ ...fixture, homeEn: first.away, awayEn: first.home }], { ...seed, games: [first] }).live.n, 0);
  assert.throws(() => frozenScores([fixture, fixture]), /Duplicate/);
  for (const game of seed.games) for (const side of ['live', 'trial']) {
    assert.equal(game[side].length, 3);
    close(game[side].reduce((s, v) => s + v, 0), 100);
  }
  const match = seed.games.find(g => g.home === chi && g.away === opp);
  close(match.live[0], 93.346205815);
  close(match.trial[0], 93.270249732);
});

test('the old comparison stays isolated from the new production engine', () => {
  const clean = engine();
  const forced = { [live.whatIfFixtureId(chi, opp)]: 'H' };
  const original = clean.runMonteCarloSimulation(250);
  const alt = trial.runMonteCarloSimulation(250);
  const games = upcoming(live, trial);
  for (const g of games) for (const key of ['live', 'trial']) close(g[key].reduce((s, v) => s + v, 0), 100);
  assert.deepEqual(plain(live.runMonteCarloSimulation(250)), plain(original));
  assert.deepEqual(plain(live.runMonteCarloSimulation(120, forced)), plain(clean.runMonteCarloSimulation(120, forced)));
  assert.equal(alt.remainingFixtureCount, original.remainingFixtureCount);
  assert.equal(alt.islandForfeitRate, original.islandForfeitRate);
  assert.equal(runInContext('typeof ARCHIVE_2526', live), 'undefined');
});

test('all league pairings match independent cup adjustments without mutating form', () => {
  const { byTeam } = archiveEvidence(trial);
  const { limits, prior } = runInContext(`({
    prior: LEAGUE_PRIOR_2526,
    limits: { min: HOME_AWAY_STRENGTH_MIN, max: HOME_AWAY_STRENGTH_MAX, prior: HOME_AWAY_STRENGTH_PRIOR_WEIGHT }
  })`, trial);
  const training = trial.collectPredictionMatches();
  const current = trial.computeSingleMatchStrengths(training);
  const untouched = plain(current);
  const pick = trial.leagueStrengthsForFixtures(current, training.length);
  const active = trial.leagueForecastStrengthsForFixtures(current, training.length);
  assert.equal(active(chi, 'Non-league'), current);
  for (const home of byTeam.keys()) for (const away of byTeam.keys()) {
    if (home === away) continue;
    const expected = adjust(pick(home, away), home, away, byTeam, prior, limits);
    assert.deepEqual(plain(active(home, away)), plain(expected), home + ' vs ' + away);
  }
  assert.deepEqual(plain(current), untouched);
  assert.equal(runInContext('typeof ARCHIVE_2526', trial), 'undefined');
});

test('standalone production matches the approved comparison for real, forced and historical scenarios', () => {
  const reference = engine();
  const { byTeam } = archiveEvidence(reference);
  const { limits, prior } = runInContext(`({
    prior: LEAGUE_PRIOR_2526,
    limits: { min: HOME_AWAY_STRENGTH_MIN, max: HOME_AWAY_STRENGTH_MAX, prior: HOME_AWAY_STRENGTH_PRIOR_WEIGHT }
  })`, reference);
  const old = reference.leagueStrengthsForFixtures;
  reference.leagueForecastStrengthsForFixtures = (current, n) => {
    const pick = old(current, n);
    return (h, a) => adjust(pick(h, a), h, a, byTeam, prior, limits);
  };
  const deployed = engine(true);
  const fixture = deployed.generateRemainingFixtures()[0];
  const forced = fixture ? { [deployed.whatIfFixtureId(fixture.home.nameEn, fixture.away.nameEn)]: 'H' } : {};
  for (const settings of [undefined, forced]) {
    assert.deepEqual(plain(deployed.runMonteCarloSimulation(200, settings)),
      plain(reference.runMonteCarloSimulation(200, settings)));
  }
  assert.deepEqual(plain(deployed.computeAiPredictionTrackRecord().rows),
    plain(reference.computeAiPredictionTrackRecord().rows));
  for (const game of upcoming(reference, deployed)) assert.deepEqual(plain(game.live), plain(game.trial));
  // Separate cup venue and friendly models must not inherit this league-only adjustment.
  assert.deepEqual(plain(deployed.predictNeutralMatch(chi, opp)), plain(live.predictNeutralMatch(chi, opp)));
});
