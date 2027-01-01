import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const app = readFileSync(new URL('../../app.js', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
const helpers = [
  'getTeamVenue', 'venueKey', 'registeredVenues', 'roundKeyPos', 'matchCompareVenue',
  'getVenueRouteInfo', 'matchWeatherPlaceholderHtml', 'escapeHtml', 'venueCaptionHtml',
  'buildRoundMatches', 'matchCompareLeagueFixture', 'isMyTeamName', 'leagueFixturePath',
  'nextMatchOpponentHtml', 'toICSDate', 'icsEscape', 'buildMatchVEvent'
].map(name => {
  const code = app.match(new RegExp('^  function ' + name + '\\(.*?\\) \\{(?:[^\\n]*\\}|[\\s\\S]*?^  \\})$', 'gm'));
  assert.equal(code?.length, 1, name);
  return code[0];
}).join('\n');

const fixture = {
  fixtureId: 'test-fixture', homeEn: 'Host', homeKo: '홈팀', awayEn: 'Chizumulu United FC',
  awayKo: '치주물루 유나이티드 FC', kickoffDate: '2027-01-06', kickoffTime: '15:00'
};
function renderers() {
  const state = {
    leagueData: [
      {nameEn: 'Host', venue: {nameEn:'Home Ground', nameKo:'홈구장', lat:1, lng:2}},
      {nameEn: 'Other', venue: {nameEn:'Other Ground', nameKo:'다른 구장', lat:3, lng:4},
        venueHistory:[{fromWeek:1, toWeek:4, venue:{nameEn:'Old Ground', nameKo:'옛 구장', lat:5, lng:6}}]}
    ],
    roundsData: {}, matchDetails: {}, scheduledRounds: {}, venueRoutes: {routes: {}},
    isKorean: false, IS_SEOUL_TZ: false, WEEKDAY_KO: [], svgIcon: () => '',
    getRankedTeams: () => [], formatKickoff: () => '', kickoffUTCMillis: () => Date.UTC(2027, 0, 6, 13),
    countdownScoreboardHtml: () => '', nextMatchH2HSummaryHtml: () => '', nextMatchPredictHtml: () => '',
    nextMatchTeamFormHtml: () => '', matchCenterEntryLabels: () => ({}), wkEn: String, wkKo: String,
    fixtureUrl: String, buildFdrNextMatchHtml: () => ''
  };
  runInNewContext(helpers, state);
  return state;
}

test('league fixture overrides survive active and completed round rendering, match lookup and calendar export', () => {
  const ui = renderers();
  const row = {...fixture, venueEn: 'Old Ground', venueKo: '옛 구장'};
  for (const rounds of [ui.scheduledRounds, ui.roundsData]) {
    for (const score of [{}, {homeScore:1, awayScore:0}]) {
      rounds.round20 = [{...row, ...score}];
      const match = ui.matchCompareLeagueFixture(row.homeEn, row.awayEn, 'round20');
      assert.equal(match.venueEn, row.venueEn);
      assert.equal(match.venueKo, row.venueKo);
      const venue = ui.matchCompareVenue(match, 'round20');
      assert.equal(venue.lat, 5);
      assert.match(ui.venueCaptionHtml(venue), /Old Ground/);
      assert.match(ui.matchWeatherPlaceholderHtml(row.homeEn, row.kickoffDate, row.kickoffTime, '', true, venue), /data-lat="5" data-lng="6"/);
      assert.ok(ui.buildMatchVEvent(match, 20).includes('LOCATION:Old Ground'));
    }
  }
  assert.equal(ui.matchCompareVenue(fixture, 'round20').nameEn, 'Home Ground');
  assert.equal(ui.matchCompareVenue({homeEn:'Other'}, 'round2').nameEn, 'Old Ground');
  assert.equal(ui.matchCompareVenue({...fixture, venueEn: 'OTHER  Ground'}, 'round20').nameKo, '다른 구장');
  assert.equal(ui.matchCompareVenue({...fixture, cupId:'cup'}, 'round20'), null);
});

test('unknown, ambiguous or invalid venues never inherit home weather or travel coordinates', () => {
  const ui = renderers();
  ui.leagueData.push({venue:{nameEn:'Other Ground', nameKo:'다른 구장', lat:7, lng:8}});
  for (const venueEn of ['Remote Ground', 'Other Ground', 'TBD', '<img src=x>', 'Ground\rLOCATION:x']) {
    const venue = ui.matchCompareVenue({...fixture, venueEn}, 'round20');
    assert.equal(venue?.lat, undefined);
    assert.equal(ui.getVenueRouteInfo(venue), null);
    assert.equal(ui.matchWeatherPlaceholderHtml(fixture.homeEn, fixture.kickoffDate, fixture.kickoffTime, '', false, venue), '');
  }
  const venueEn = 'Club "A" & B';
  const escaped = 'Club &quot;A&quot; &amp; B';
  assert.ok(ui.venueCaptionHtml(ui.matchCompareVenue({...fixture, venueEn})).includes(escaped));
  const nextMatch = {...fixture, roundKey:'round20', homeAway:'A', oppEn:'Host', venueEn};
  const html = ui.nextMatchOpponentHtml({nameEn:fixture.awayEn, nameKo:fixture.awayKo, nextMatch}, 1);
  assert.ok(html.includes('data-en="' + escaped + '" data-ko="' + escaped + '">' + escaped));
  assert.doesNotMatch(html, /Home Ground|data-lat=|ti-travel-single/);
});
