import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const read = name => readFileSync(new URL('../' + name, import.meta.url), 'utf8');
const app = read('app.js');
const ctx = vm.createContext({ isKorean: true, escapeHtml: String });
vm.runInContext(read('data.js'), ctx);
vm.runInContext(read('pathfinder-engine.js'), ctx);
for (const name of [
  'getRankedTeams', 'seasonRaceLimits', 'seasonRaceLabels', 'getMagicNumberContext',
  'getTeamMagicNumbers', 'magicNumberCellHtml', 'magicNumberText', 'magicNumberWinsText',
  'buildTeamMagicNumberHtml', 'getMyClinchState', 'renderRaceAnswer'
]) {
  const start = app.indexOf('  function ' + name + '(');
  const end = app.indexOf('\n  }', start);
  assert.ok(start >= 0 && end > start, 'missing ' + name);
  vm.runInContext(app.slice(start, end + 4), ctx);
}

const active = ctx.getRankedTeams('all');
const season = ctx.getMagicNumberContext(active);
for (const team of active) {
  const m = ctx.getTeamMagicNumbers(team, active, season);
  const count = Array.from(season.meetings.get(team.nameEn)?.values() || []).reduce((a, b) => a + b, 0);
  assert.equal(count, m.remainingGames, team.nameEn);
  if (m.title.number != null) assert.ok(m.title.number <= m.remainingGames * 3);
}
const team = (nameEn, pts, left = 0, gf = 20, ga = 10) => ({
  nameEn, nameKo: nameEn, pts, played: 28 - left, goalsFor: gf, goalsAgainst: ga
});
const fixture = (home, away) => ({ home, away });
const field = (a, b) => [a, b, ...Array.from({ length: 13 }, (_, i) => team('T' + i, 24 - i))];
const A = team('Alpha', 60, 1), B = team('Bravo', 59, 1);
const last = field(A, B);
const lastMatch = [fixture(A, B)];
const originalFixtures = ctx.generateRemainingFixtures;
ctx.generateRemainingFixtures = () => lastMatch;
const race = (teams, t, fixtures) => ctx.getTeamMagicNumbers(t, teams, ctx.getMagicNumberContext(teams, fixtures));
assert.equal(race(last, A).title.number, 1, 'the leader only needs a draw');
assert.match(ctx.magicNumberWinsText(race(last, A).title), /1무/);
assert.equal(race(last, B).title.number, 3, 'the challenger controls promotion by winning');
assert.equal(race(last, B).title.wins, 1);
assert.doesNotMatch(ctx.buildTeamMagicNumberHtml(B, last), /경쟁팀 결과도 필요해요/);
const scheduled = { round30: [{ homeEn: A.nameEn, awayEn: B.nameEn }] };
for (const t of [A, B]) {
  const plan = ctx.PathFinderEngine.computePathFinder(t.nameEn, 'title', last, scheduled, 28, 1, {});
  assert.equal(race(last, t).title.number, plan.safest.pointsNeeded);
}
const third = team('Charlie', 60);
const withThird = [...last];
withThird[2] = { ...third, pts: 62 };
withThird.unshift(withThird.splice(2, 1)[0]);
assert.equal(race(withThird, B).title.number, null, 'beating one rival still leaves another on 62');
const leader = team('Alpha', 42, 10), chiz = team('Bravo', 34, 9);
const current = field(leader, chiz);
const hugeGap = race(current, chiz).title;
assert.equal(hugeGap.status, 'alive');
assert.equal(hugeGap.number, null);
assert.doesNotMatch(ctx.magicNumberCellHtml(hugeGap), /39|null/);
assert.match(ctx.magicNumberText(hugeGap), /경쟁팀/);
assert.doesNotMatch(app, /승격 확정까지 최소/);
ctx.generateRemainingFixtures = originalFixtures;

// Exhaust every result of up to three games including both legs against the same rival.
// Compare the guarantee against the smallest attainable total that always finishes ahead.
for (let games = 1; games <= 3; games++) {
  for (let meetings = 0; meetings <= Math.min(2, games); meetings++) {
    for (let gap = -10; gap <= 10; gap++) {
      const x = team('Alpha', 40, games), y = team('Bravo', 40 + gap, games);
      const fixtures = [fixture(x, y), fixture(y, x)].slice(0, meetings);
      const outcomes = [];
      for (let code = 0; code < 3 ** games; code++) {
        let ours = 0, theirs = (games - meetings) * 3;
        for (let i = 0; i < games; i++) {
          const result = Math.floor(code / (3 ** i)) % 3;
          ours += [0, 1, 3][result];
          if (i < meetings) theirs += [3, 1, 0][result];
        }
        outcomes.push({ ours, safe: x.pts + ours > y.pts + theirs });
      }
      const attainable = Array.from(new Set(outcomes.map(r => r.ours))).sort((a, b) => a - b);
      const target = attainable.find(p => outcomes.every(r => r.ours < p || r.safe)) ?? null;
      const entry = race(field(x, y), x, fixtures).title;
      assert.equal(entry.number, target, JSON.stringify({ games, meetings, gap }));
      if (target != null) {
        assert.equal(entry.wins * 3 + entry.draws, target);
        assert.ok(entry.wins + entry.draws <= games);
      }
    }
  }
}

const nodes = { raceAnswer: { querySelectorAll: () => [] }, raceAnswerBody: {}, raceAnswerPath: {} };
ctx.document = { getElementById: id => nodes[id] };
ctx.raceQuestion = 'title';
function finish(teams, matches = []) {
  ctx.getLeagueMatchesForTiebreak = () => matches;
  ctx.getRankedTeams = () => teams;
  ctx.getMyRankedTeam = () => ({ rank: 1, team: teams[0] });
  const context = ctx.getMagicNumberContext(teams);
  const state = teams.map(t => ctx.getTeamMagicNumbers(t, teams, context));
  ctx.renderRaceAnswer();
  assert.equal(nodes.raceAnswerPath.innerHTML, '');
  return { state, limits: context.limits, answer: nodes.raceAnswerBody.innerHTML, celebration: ctx.getMyClinchState() };
}
const byGd = finish(field(team('Alpha', 60, 0, 40), team('Bravo', 60, 0, 30)));
assert.equal(byGd.state[0].title.status, 'clinched');
assert.equal(byGd.state[1].title.status, 'eliminated');
assert.equal(byGd.limits.get('Bravo').promotionImpossible, true);
assert.equal(byGd.celebration.kind, 'title');
assert.match(byGd.answer, /최종 1위/);
assert.doesNotMatch(byGd.answer, /1점 남음/);
const byGoals = finish(field(team('Alpha', 60, 0, 40, 30), team('Bravo', 60, 0, 30, 20)));
assert.equal(byGoals.state[0].title.status, 'clinched');
const tied = field(team('Bravo', 60), team('Alpha', 60));
const byH2H = finish(tied, [{ homeEn: 'Bravo', awayEn: 'Alpha', homeScore: 2, awayScore: 1 }]);
assert.equal(byH2H.state[0].title.status, 'clinched');
assert.equal(byH2H.state[1].title.status, 'eliminated');
const unresolved = finish(tied);
for (const i of [0, 1]) {
  assert.equal(unresolved.state[i].title.status, 'pending');
  assert.equal(unresolved.limits.get(tied[i].nameEn).promotionImpossible, false);
  assert.equal(ctx.seasonRaceLabels(unresolved.limits, tied[i].nameEn).promotion, '판정 대기');
}
assert.equal(unresolved.celebration, null);
assert.match(unresolved.answer, /판정 대기/);
const safety = field(team('Alpha', 61), team('Bravo', 60));
safety[12].pts = safety[11].pts;
const bottom = finish(safety);
for (const i of [11, 12]) assert.equal(bottom.state[i].safety.status, 'pending');
assert.equal(bottom.state[10].safety.status, 'clinched');
assert.equal(bottom.state[13].safety.status, 'eliminated');
ctx.isKorean = false;
assert.equal(ctx.magicNumberText(unresolved.state[0].title), 'Pending');
assert.equal(ctx.magicNumberText(byGd.state[0].title), 'CLINCHED');
assert.equal(ctx.magicNumberText(byGd.state[1].title), 'ELIMINATED');
console.log('Promotion clinch, direct meetings, terminal ties and safety checks passed.');
