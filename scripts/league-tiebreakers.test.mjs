import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const app = read('app.js');
const data = read('data.js');

// Play a full home-and-away season. Every fixture not specified is a 0–0 draw.
// The expected winner comes last alphabetically, so name sorting cannot hide a tie.
function season(scores) {
  const matrix = {};
  const ctx = vm.createContext({
    isKorean: true, document: { getElementById: id => id === 'rankProbMatrix' ? matrix : null }
  });
  vm.runInContext(data, ctx);
  for (const name of ['getRankedTeams', 'seasonRaceLimits', 'getMagicNumberContext', 'renderRankProbMatrix']) {
    const start = app.indexOf('  function ' + name + '(');
    const end = app.indexOf('\n  }', start);
    assert.ok(start >= 0 && end > start, name);
    vm.runInContext(app.slice(start, end + 4), ctx);
  }
  const clubs = Array.from(vm.runInContext('leagueData.map(t => t.nameEn)', ctx)).sort().reverse();
  const official = clubs.flatMap((homeEn, h) => clubs.flatMap((awayEn, a) => {
    if (h === a) return [];
    const [homeScore, awayScore] = scores[h + '-' + a] || [0, 0];
    return [{ homeEn, awayEn, homeScore, awayScore, fixtureId: h + '-' + a }];
  }));
  ctx.collectPlayedMatches = () => official.slice();
  ctx.applyComputedLeagueStats();
  const ranked = ctx.getRankedTeams('all');
  const context = ctx.getMagicNumberContext(ranked);
  assert.ok(context.finished);
  ctx.predictionCache = ctx.runMonteCarloSimulation(2, null, 42, {
    official, fixtures: [], cups: [], training: [], correctionTrack: {}
  });
  ctx.renderRankProbMatrix();
  const cell = (club, top) => {
    const row = matrix.innerHTML.split('data-en-name="' + club + '"')[1].split('</tr>')[0];
    return [...row.matchAll(/<td [^>]*>([^<]+)<\/td>/g)][clubs.length - 1 - top][1];
  };
  return { clubs, ranked, limits: context.limits, cell, results: ctx.predictionCache.results };
}

for (const [reason, scores] of [
  ['points before goal difference', {'1-0':[1,0], '0-2':[1,0], '0-3':[1,0], '1-2':[6,0], '3-1':[1,0], '0-4':[1,0]}],
  ['goal difference before goals or head-to-head', {'1-0':[1,0], '0-2':[2,0], '0-3':[2,0], '1-2':[5,4], '3-1':[1,0]}],
  ['goals scored before head-to-head', {'1-0':[1,0], '0-2':[3,2], '0-3':[2,1], '1-2':[1,0], '3-1':[1,0]}],
  ['head-to-head after equal totals', {'0-1':[1,0], '0-2':[1,0], '3-0':[1,0], '1-2':[1,0], '1-3':[1,0]}]
]) {
  test('final table, promotion and cumulative rank cells agree on ' + reason, () => {
    const { clubs: [winner, other], ranked, limits, cell, results } = season(scores);
    assert.equal(ranked[0].nameEn, winner);
    for (const club of [winner, other]) {
      assert.equal(results.find(r => r.nameEn === club).promotePct, club === winner ? 100 : 0);
      assert.equal(limits.get(club).promotionImpossible, club !== winner);
      assert.equal(cell(club, 1), club === winner ? '확보' : '불가');
    }
  });
}

test('a three-way tie can settle first place while leaving second and third shared', () => {
  const { clubs: [winner, b, c], limits, cell } = season({
    '0-1':[1,0], '0-2':[1,0], '3-0':[1,0],
    '1-3':[1,0], '1-4':[1,0], '2-3':[1,0], '2-4':[1,0]
  });
  assert.equal(cell(winner, 1), '확보');
  for (const club of [b, c]) {
    assert.ok(limits.get(club).promotionImpossible);
    assert.equal(cell(club, 1), '불가');
    assert.equal(cell(club, 2), '50');
    assert.equal(cell(club, 3), '확보');
  }
});

test('head-to-head also decides the last safe position', () => {
  const { clubs: [safe, relegated], ranked, limits, cell, results } = season({
    '0-1':[1,0], '2-0':[1,0], '3-0':[1,0], '4-0':[1,0],
    '2-1':[1,0], '3-1':[1,0], '1-4':[1,0],
    '2-5':[1,0], '3-5':[1,0], '4-5':[1,0], '2-6':[1,0], '3-6':[1,0], '4-6':[1,0]
  });
  assert.equal(ranked[11].nameEn, safe);
  assert.equal(ranked[12].nameEn, relegated);
  for (const club of [safe, relegated]) {
    assert.equal(limits.get(club).relegationImpossible, club === safe);
    assert.equal(results.find(r => r.nameEn === club).relegatePct, club === safe ? 0 : 100);
    assert.equal(cell(club, 12), club === safe ? '확보' : '불가');
  }
});

test('a complete tie does not award promotion or decide relegation by name', () => {
  const { clubs, limits, cell } = season({});
  for (const club of clubs) {
    assert.ok(limits.get(club).promotionPending && limits.get(club).relegationPending);
    assert.match(cell(club, 1), /^\d+$/);
  }
});
