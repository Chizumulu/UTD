import {runInNewContext} from 'node:vm';
import {confirmedKickoff, initialMatch, insertInitialMatch} from './initial-match.mjs';
import {applyResponsiveCrests} from './crest-templates.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {prioritizeInitialRender} from './initial-render.mjs';
import {renderEarlyHero} from './early-hero.mjs';
test('early hero is appended only after app dependencies and retains normal startup fallback',()=>{
 const original=prioritizeInitialRender(readFileSync('app.js','utf8'));
 const updated=renderEarlyHero(original);
 const marker='// Early home hero: deep links retain the original startup path.';
 assert.ok(updated.indexOf(marker)>original.lastIndexOf('// ===== 후원 링크'));
 assert.match(updated,/if \(document.readyState === 'loading' && !location.hash\)/);
 assert.match(updated,/if \(!reuseEarlyHero\) renderNextMatchStripInner\(\)/);
 assert.match(updated,/earlyHero\.lang === isKorean/);
 assert.match(updated,/hero\.firstElementChild === earlyHero\.first/);
 assert.match(updated,/renderNextMatchStrip\(reuseEarlyHero\);\s*renderMainMiniTable\(\);/);
 assert.match(updated,/catch \(error\) \{ console.warn\('Early hero fallback:', error\); \}/);
 assert.throws(()=>renderEarlyHero('invalid input'));
});

test('narrow panels use the single deployment early hero path and existing conditions',()=>{
 const source=readFileSync('app.js','utf8');
 assert.doesNotMatch(source,/prepareInitialNarrowHero|initialNarrowHeroReady/);
 const updated=renderEarlyHero(prioritizeInitialRender(source));
 const marker='// Early home hero: deep links retain the original startup path.';
 assert.equal(updated.split(marker).length,2);
 const tail=updated.slice(updated.indexOf(marker));
 assert.match(tail,/if \(NMC_NARROW_MQ && NMC_NARROW_MQ\.matches\) \{\s*renderCupHeroPanel\(\);\s*nmcPlaceLiveBar\(\);\s*renderPromoRaceStrip\(\);/);
 assert.match(tail,/document.readyState === 'loading' && !location.hash/);
 assert.match(updated,/renderNextMatchStrip\(reuseEarlyHero\);/);
});

const nextMatch={fixtureId:'a.b',oppEn:'Visitor FC',oppKo:'방문 팀',oppLogo:'방문.webp',homeAway:'H',kickoffDate:'2027-01-02',kickoffTime:'19:30'};
const club={nameEn:'Chizumulu United FC',nameKo:'치주물루 유나이티드 FC',nextMatch};
const game={fixtureId:nextMatch.fixtureId,homeEn:club.nameEn,awayEn:nextMatch.oppEn,kickoffDate:nextMatch.kickoffDate,kickoffTime:nextMatch.kickoffTime};
test('unknown dates, results, invalid opponents and a possible earlier cup keep the skeleton',()=>{
 const valid=Date.parse('2027-01-02T17:30:00Z');
 assert.equal(confirmedKickoff(club,game,[{date:'2027-01-03'}]),valid);
 for(const date of ['2027-01-01','2027-01-02'])assert.equal(confirmedKickoff(club,game,[{date}]),null);
 for(const change of [{isBye:true},{kickoffDate:'2027-02-29'},{kickoffTime:''},{kickoffTime:'25:15'},{oppLogo:'https://example.org/a.png'},{oppKo:'</script>'},{homeAway:'A'}]){
  assert.equal(confirmedKickoff({...club,nextMatch:{...nextMatch,...change}},{...game,...change},[]),null);
 }
 for(const change of [{postponed:true},{homeScore:0},{awayScore:0},{canceled:true},{forfeit:true},{homeEn:'Other'},{fixtureId:'a.c'}]){
  assert.equal(confirmedKickoff(club,{...game,...change},[]),null);
 }
 assert.equal(confirmedKickoff(null,game,[]),null);
 assert.equal(insertInitialMatch('original',null),'original');
});
test('build uses the real template and skips deep links and kickoff, including stale HTML',()=>{
 const data='const leagueData=['+JSON.stringify(club)+',{nameEn:"Visitor FC",nameKo:"방문 팀"}];'+
  'function rankByTiebreakers(rows){return rows} function getLeagueMatchesForTiebreak(){return []} function getCups(){return []}';
 const app=applyResponsiveCrests(readFileSync('app.js','utf8'),{});
 const preview=initialMatch(data,app,{scheduledRounds:{round1:[game]},roundsData:{}});
 assert.match(preview.ko.leftTeamHtml,/nmh-team-mine/);
 assert.match(preview.en.rightTeamHtml,/Visitor FC/);
 assert.match(preview.ko.local,/1\.3.*02:30 KST/);
 assert.match(preview.en.both,/19:30 CAT<br>.*02:30 KST/);
 const html=insertInitialMatch(readFileSync('index.html','utf8'),preview);
 const script=html.match(/<script>(\(function showInitialMatch[\s\S]*?)<\/script>/)[1];
 for(const [hash,time] of [['#/club',preview.kickoff-1000],['',preview.kickoff],['',preview.kickoff+1]]){
  // No document is provided: any DOM access would break the test.
  runInNewContext(script,{location:{hash},Date:{now:()=>time}});
 }
});
