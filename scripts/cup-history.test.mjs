import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const { data, aliases } = runInNewContext(read('archive-2526.js') + '\n;({data:ARCHIVE_2526,aliases:ARCHIVE_ALIAS_MAP})');
const { matches, sources, namesKo } = data.cupHistory;
const games = name => data.cupRecordFor(name).cups.flatMap(c => c.games);
const stats = name => {
  const { played, w, d, l, gf, ga, pw, pl } = data.cupRecordFor(name);
  return [played, w, d, l, gf, ga, pw, pl];
};

test('both season rosters have a unique historical cup identity', () => {
  const current = runInNewContext('[' + read('data.js').split('const leagueData = [')[1].split('];')[0] + ']');
  const teams = [...current.map(t => t.nameEn), ...data.weeks.at(-1).rows.map(t => t.team)];
  assert.equal(teams.length, 31);
  assert.equal(new Set(teams.map(t => data.cupRecordFor(t).name)).size, 21);
  assert.equal(teams.filter(t => !games(t).length).join(), 'Vision S Academy');
  for (const [old, now] of Object.entries(aliases)) assert.deepEqual(games(old), games(now));
  assert.equal(data.cupRecordFor('Unknown'), null);
  assert.notDeepEqual(games('Ekwendeni FC'), games('Ekwendeni Hardnockers FC'));
});

test('cup records are reciprocal, deduplicated, sourced and separate from league data', () => {
  assert.equal(matches.length, 59);
  assert.equal(matches.filter(m => m.score).length, 57);
  assert.equal(matches.filter(m => m.pens || m.pensWinner).length, 14);
  assert.equal(matches.filter(m => m.estimatedDate).length, 1);
  const seen = new Set();
  for (const m of matches) {
    const id = [m.date, ...[m.a, m.b].sort()].join('|');
    assert.ok(!seen.has(id)); seen.add(id);
    assert.match(m.stage, /^(F[1-3]|C[1-6])$/);
    assert.ok(namesKo[m.a] && namesKo[m.b]);
    assert.ok(m.refs.length);
    for (const k of m.refs) assert.equal(new URL(sources[k][1]).protocol, 'https:');
    const left = games(m.a).find(r => r.date === m.date && r.opponent === m.b);
    const right = games(m.b).find(r => r.date === m.date && r.opponent === m.a);
    for (const k of ['score', 'pens']) {
      assert.equal(left[k]?.[0], right[k]?.[1]);
      assert.equal(left[k]?.[1], right[k]?.[0]);
    }
    if (left.shootout !== null) {
      assert.equal(left.score[0], left.score[1]);
      assert.notEqual(left.shootout, right.shootout);
    }
    if (!m.score) assert.ok(m.held && m.advanced);
  }
  assert.equal(data.scorerIndex.teams.get('Chizumulu United FC').matches.length, 30);
  assert.ok(!games('Chizumulu United FC').some(g => /Likoma/.test(g.opponent)));
});

test('disputed results never count as 0–0 and shootouts are league-style draws', () => {
  assert.deepEqual(stats('Chizumulu United FC'), [6, 2, 2, 2, 8, 8, 2, 0]);
  assert.deepEqual(stats('Raiply FC'), [6, 3, 2, 1, 14, 8, 1, 1]);
  assert.deepEqual(stats("M'mbelwa Warriors FC"), [7, 5, 1, 1, 16, 8, 0, 1]);
  const chicago = games('Raiply FC').find(m => m.opponent === 'Chicago FC');
  assert.equal(chicago.score.join('-'), '1-1');
  assert.equal(chicago.pens.join('-'), '4-2');
  assert.equal(games("M'mbelwa Warriors FC").find(m => m.pensWinner).shootout, false);
  assert.equal(games('Chihame All Stars FC').find(m => m.held).score, null);
  assert.equal(games('Raiply FC').find(m => m.held).score, null);
});

test('reported scorers stay with their club and never become inferred league goals', () => {
  const cu = games('Chizumulu United FC');
  assert.equal(cu.filter(m => m.goals).length, 5);
  assert.equal(cu.find(m => m.opponent === 'Lube Masters FC').goals[1], 'Charles Deya 39′');
  assert.equal(games('Lube Masters FC').find(m => m.opponent === 'Chizumulu United FC').goals[1], 'P. Phiri');
  assert.equal(cu.find(m => m.date === '2025-11-09').goals, undefined);
  assert.equal(games('Raiply FC').find(m => m.held).goals, undefined);
  assert.equal(games('Chihame All Stars FC').find(m => m.stage === 'C1').goals[1], 'Desire Ngozo 56′');
});
