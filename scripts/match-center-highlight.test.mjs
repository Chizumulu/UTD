import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const source=readFileSync(new URL('../app.js',import.meta.url),'utf8');
const start=source.indexOf('  function matchCenterHighlightLink(');
const end=source.indexOf('  function clearMatchCenterHighlight()',start);
assert.ok(start>=0&&end>start);
const own='Chizumulu United FC';
const video='https://www.youtube.com/watch?v=p5z6sYwoxJc&t=359s';
const fixture={homeEn:own,awayEn:'Other FC',homeKo:'치주물루 유나이티드 FC',awayKo:'상대',homeScore:2,awayScore:1,fixtureId:'actual',kickoffDate:'2026-07-19',roundKey:'round2'};
const another={...fixture,awayEn:'Different FC',awayKo:'다른 팀',fixtureId:'other'};
const opponent={...fixture,homeEn:'Different FC',homeKo:'다른 팀',fixtureId:'unrelated'};
const context={
 URL,
 isMyTeamName:(en,ko)=>en===own||ko==='치주물루 유나이티드 FC',
 validLeagueResultScore:(h,a)=>Number.isInteger(h)&&Number.isInteger(a)&&h>=0&&a>=0,
 cupWinnerSide:m=>m.winnerSide||null,
 matchHighlights:{round2:video},
 matchLineups:{round2:{opponentKo:'상대'}},
 buildRoundMatches:()=>[fixture,opponent]
};
runInNewContext(source.slice(start,end),context);

test('round video resolves only to the correct completed Chizumulu fixture',()=>{
 assert.equal(context.matchCenterHighlightLink(fixture),video);
 for(const m of [opponent,{...fixture,forfeit:true},{...fixture,postponed:true},{...fixture,movedToWeek:7},{...fixture,homeScore:null},{...fixture,fixtureId:'wrong'},{...fixture,roundKey:'round3'}])
  assert.equal(context.matchCenterHighlightLink(m),'');
 context.buildRoundMatches=()=>[fixture,another,opponent];
 assert.equal(context.matchCenterHighlightLink(fixture),video);
 assert.equal(context.matchCenterHighlightLink(another),'');
 context.buildRoundMatches=()=>[fixture,{...fixture,fixtureId:'duplicate'},opponent];
 assert.equal(context.matchCenterHighlightLink(fixture),'');
});

test('cup and friendly use only fixture-specific highlight links',()=>{
 assert.equal(context.matchCenterHighlightLink({...fixture,comp:'cup'}),'');
 assert.equal(context.matchCenterHighlightLink({...fixture,comp:'cup',cupFixture:{highlight:video}}),video);
 assert.equal(context.matchCenterHighlightLink({...fixture,comp:'friendly',highlight:video}),video);
 assert.equal(context.matchCenterHighlightLink({...opponent,comp:'friendly',highlight:video}),'');
});

test('YouTube source validates hosts and retains original start timestamp',()=>{
 const parse=context.matchCenterHighlightSource;
 assert.equal(parse(video).id,'p5z6sYwoxJc');
 assert.equal(parse(video).start,359);
 assert.equal(parse('https://youtu.be/goM_m99MrDQ?si=abc&t=2m3s').start,123);
 assert.equal(parse('https://www.youtube-nocookie.com/embed/goM_m99MrDQ?start=12').start,12);
 assert.equal(parse('https://example.com/watch?v=goM_m99MrDQ').id,null);
 assert.equal(parse('https://youtube.com.example.com/watch?v=goM_m99MrDQ').id,null);
 assert.equal(parse('javascript:alert(1)'),null);
 assert.equal(parse('https://user:password@youtube.com/watch?v=goM_m99MrDQ'),null);
});
