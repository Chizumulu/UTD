import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

const app = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
const data = readFileSync(new URL('../data.js', import.meta.url), 'utf8');
const club = 'Chizumulu United FC';

// Exercise the actual renderers without starting the site or a prediction worker.
function sourceOf(name, source = app) {
  const indent = source === app ? '  ' : '';
  const start = source.indexOf(indent + 'function ' + name + '(');
  const end = source.indexOf('\n' + indent + '}', start);
  assert.ok(start >= 0 && end > start, name);
  return source.slice(start, end + indent.length + 2);
}

function display(isKorean, globals, names) {
  const elements = {};
  const box = vm.createContext({
    document: { getElementById: id => elements[id] ??= { querySelector: () => null } },
    isKorean, getRankedTeams: () => [], wiTeamName: en => en, wiEsc: x => x, ...globals
  });
  vm.runInContext(names.map(name => sourceOf(name)).join('\n'), box);
  return { box, elements };
}

test('scenario labels stay on the exact medians even when filters or collapsed rows hide them', () => {
  const ranked = [['Leader', 42, 18], ['Second', 35, 20], [club, 34, 19], ['Other', 34, 17],
    ['Lower', 22, 19]].map(([nameEn, pts, played]) => ({ nameEn, nameKo: nameEn, pts, played }));
  const rankLines = [{ p50: 59 }];
  rankLines[11] = { p50: 28 };
  const { box, elements } = display(true, {
    predictionCache: { rankLines }, LEAGUE_RULES: { relegate: 3 },
    getRankedTeams: () => ranked, getMagicNumberContext: () => ({ seasonGames: 28, safeSlots: 12 }),
    bindScenarioPicker() {}, attachImageFallback() {}, refreshScrollFadeHints() {}
  }, ['renderScenarioTable']);
  vm.runInContext(app.slice(app.indexOf('  const SCENARIO_MAX_TEAMS'), app.indexOf('  function bindScenarioPicker')), box);
  function tags(selection, expanded) {
    box.selection = selection;
    box.expanded = expanded;
    vm.runInContext('scenarioSelected = selection; scenarioShowDanger = expanded; renderScenarioTable();', box);
    const html = elements.scenarioTable.innerHTML;
    return Array.from(html.matchAll(/<td class="sc-pts">(\d+)<em>([^<]+)<\/em>/g), m => m.slice(1));
  }
  assert.deepEqual(tags(null, false), [['59', '우승선']]);
  assert.deepEqual(tags([club], true), [['59', '우승선']]);
  assert.deepEqual(tags([club, 'Lower'], false), [['59', '우승선']]);
  assert.deepEqual(tags([club, 'Lower'], true), [['59', '우승선'], ['28', '잔류선']]);
  box.isKorean = false;
  assert.deepEqual(tags(['Lower'], true), [['28', 'SAFE']]);
  rankLines[0].p50 = 60; // 34 + 26 cannot be reached in nine games.
  assert.deepEqual(tags([club], true), []);
  box.predictionCache = null;
  assert.deepEqual(tags(null, true), []);
});

function forecast(isKorean) {
  const { box, elements } = display(isKorean, {
    formatKickoff: () => 'Jan 5', wiNextScheduledFixture: () => ({ homeEn: club, awayEn: 'Visitors' }),
    prsSignature: () => 'fixture', wiTitleScenarioState: () => box.scenarios,
    mcTitleImpactStillShown: () => true, whatIfFixtureId: () => 'fixture',
    matchTitleImpactCache: {}, MC_IMPACT_ITERATIONS: 30000
  }, ['seasonProbabilityLabel', 'probabilityDeltaText', 'wiDeltaChip', 'wiResultHtml',
      'prsChampPct', 'prsDeltaHtml', 'renderWhatIfQuick', 'wiPickFromView', 'mcRenderTitleImpact']);
  vm.runInContext(sourceOf('leagueProbabilityText', data), box);
  vm.runInContext(app.slice(app.indexOf('  const WHATIF_MY_TEAM_EN'), app.indexOf('  const wiTitleScenarioViews')) +
    app.match(/^  const wiTitleScenarioViews = .+$/m)[0], box);
  function result(pct) {
    return { iterations: 30000, results: [{ nameEn: club, logoSrc: 'club.svg', championPct: pct, promotePct: pct,
      top3Pct: 40, relegatePct: 0, avgFinalPts: 52 }] };
  }
  function render(before, after) {
    box.predictionCache = result(before);
    box.scenarios = { outcomes: { W: after, D: after, L: before } };
    box.selected = { focusEn: club, fixedCount: 1, data: result(after) };
    vm.runInContext('whatIfState.result = selected; renderWhatIfQuick()', box);
    return { quick: elements.whatIfQuick.innerHTML, detail: box.wiResultHtml(false),
      ticker: box.prsDeltaHtml(after - before) };
  }
  return { render, box, elements, result };
}

for (const ko of [true, false]) {
  const unit = ko ? '%p' : ' pp';
  test('raw percentage-point differences agree in quick, detail and ticker ' + unit, () => {
    const { render, box } = forecast(ko);
    for (const [before, after, sign, amount] of [
      [2.17, 2.24, '+', '0.07'], [0.07, 0.02, '−', '0.05'], [0, 1 / 300, '+', '0.003'],
      [0.09, 0.1, '+', '0.01'], [2.17, 0.48, '−', '1.7'], [2.17, 2.17, '', '0.0']
    ]) {
      const { quick, detail, ticker } = render(before, after);
      const expected = sign + amount + unit;
      assert.ok(quick.includes(expected), expected);
      assert.ok(detail.includes('(' + expected + ')'));
      assert.ok(detail.includes('>' + expected + '</small>'));
      assert.ok(ticker.includes((sign === '+' ? '▲' : sign ? '▼' : '') + amount + unit));
      assert.doesNotMatch(quick + detail + ticker, /NaN|undefined|변화 없음|no real change/);
    }
    assert.match(box.wiDeltaChip(-1, false, true), /wi-delta-good/);
    assert.match(box.wiDeltaChip(0.07, false, false), /wi-delta-flat/);
    assert.equal(box.prsDeltaHtml(null), '');
    assert.equal(box.wiDeltaChip(NaN, false, true), '');
  });

  test('match comparison uses unrounded percentages even for tiny margin effects ' + unit, () => {
    const { box, elements, result } = forecast(ko);
    box.matchTitleImpactCache.fixture = { base: result(2.17), data: {
      H2: result(3.74), H1: result(2.24), D: result(1.2), A1: result(0.07), A2: result(0.06)
    } };
    box.mcRenderTitleImpact(club, 'Visitors');
    const html = elements.mcTitleImpact.innerHTML;
    for (const value of ['+0.07', '+0.01', '+1.5', '3.7']) assert.ok(html.includes(value + unit));
    assert.doesNotMatch(html, /NaN|undefined/);
  });
}
