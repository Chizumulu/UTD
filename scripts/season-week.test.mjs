import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const source = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
const start = source.indexOf('  function computeCurrentSeasonWeek(');
const end = source.indexOf('  function updateSeasonInfo()', start);
assert.ok(start >= 0 && end > start, 'season week calculator must be available');
const week = runInNewContext(source.slice(start, end) + '\n;computeCurrentSeasonWeek');
const date = (day, hour = 0, minute = 0) => new Date(2026, 11, day, hour, minute);
const match = (kickoffDate, extra = {}) => ({homeEn: 'A', awayEn: 'B', kickoffDate, ...extra});

test('unfinished older rounds do not prevent the new week switching at local midnight', () => {
  const completed = {round19: [match('2026-11-22')]};
  const scheduled = {
    round20: [match('2026-11-29')],
    round21: [match('2026-12-05', {postponed: true}), match('2026-12-19', {homeScore: 3, awayScore: 0, forfeit: true}), match('2026-12-20')],
  };
  assert.equal(week(completed, scheduled, date(18, 23, 59)), 20);
  assert.equal(week(completed, scheduled, date(19)), 21);
  assert.equal(week(completed, scheduled, date(20)), 21);
});

test('ignore fully postponed, moved, canceled, bye and undated fixtures; advance to next actual round', () => {
  const completed = {round21: [match('2026-12-19')]};
  const scheduled = {
    round22: [match('2026-12-19', {postponed: true}), match('2026-12-19', {movedToWeek: 21}), match('2026-12-19', {cancelled: true})],
    round23: [match('2026-12-20', {canceled: true}), {byeEn: 'A', kickoffDate: '2026-12-20'}, match('2026-12-20', {status: 'postponed'}), match(undefined)],
    round24: [match('2026-12-26')],
  };
  assert.equal(week(completed, scheduled, date(20)), 21);
  assert.equal(week(completed, scheduled, date(25, 23, 59)), 21);
  assert.equal(week(completed, scheduled, date(26)), 24);
});

test('earlier rescheduled fixtures do not roll the header back; retain internal makeup index', () => {
  const completed = {round15: [match('2026-12-04')]};
  const scheduled = {round16: [match('2026-12-10')], round17: [match('2026-12-19')], round14: [match('2026-12-20')]};
  assert.equal(week(completed, scheduled, date(10)), 16);
  assert.equal(week(completed, scheduled, date(20)), 17);
  assert.equal(week({}, {round1: [match('2026-12-26')]}, date(20)), 0);
});
