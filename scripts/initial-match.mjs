import {runInNewContext} from 'node:vm';
import {activeFixtures} from './seo-pages.mjs';

// Preview only a uniquely identified, timed league fixture. A club cup game
// on or before that date (including a display-only kickoff) defers to the app.
export function confirmedKickoff(team,fixture,cups) {
  const m=team?.nextMatch;
  if (!m || m.isBye || m.postponed || m.cancelled || m.canceled || m.forfeit || !fixture || !m.fixtureId || m.fixtureId!==fixture.fixtureId ||
      fixture.postponed || fixture.cancelled || fixture.canceled || fixture.forfeit ||
      fixture.movedToWeek || fixture.homeScore!=null || fixture.awayScore!=null || !['H','A'].includes(m.homeAway) ||
      fixture.kickoffDate!==m.kickoffDate || fixture.kickoffTime!==m.kickoffTime ||
      !/^\d{4}-\d\d-\d\d$/.test(m.kickoffDate) || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(m.kickoffTime)) return null;
  const home=m.homeAway==='H';
  if (fixture.homeEn!==(home?team.nameEn:m.oppEn) || fixture.awayEn!==(home?m.oppEn:team.nameEn) ||
      [m.oppEn,m.oppKo,team.nameEn,team.nameKo].some(s=>typeof s!=='string'||!s.trim()||/[<>&"]/.test(s)) ||
      typeof m.oppLogo!=='string' || !/^(?:\.\/)?[\p{L}\d _.-]+\.(?:webp|svg|png|jpe?g)$/iu.test(m.oppLogo)) return null;
  const date=Date.parse(m.kickoffDate+'T00:00:00Z');
  if (!Number.isFinite(date) || new Date(date).toISOString().slice(0,10)!==m.kickoffDate) return null;
  if (cups.some(c=>c.date<=m.kickoffDate)) return null;
  return Date.parse(m.kickoffDate+'T'+m.kickoffTime+':00+02:00');
}

// Use the deployment renderer itself for the two team blocks. Do not ship
// another standings algorithm, palette, crest manifest or date formatter.
export function initialMatch(data,app,parsed) {
  const extract=re=>{
    const match=app.match(re);
    if (!match) throw Error('Initial match renderer changed: '+re);
    return match[0];
  };
  const helpers=['getRankedTeams','isMyTeamName','getMyRankedTeam','nmsKitContrast','nmsRankTypographyHtml']
    .map(name=>extract(new RegExp('^  function '+name+'\\([\\s\\S]*?^  }$','m'))).join('\n');
  const crests=extract(/^const utdResponsiveCrestManifest = [\s\S]*?^}$/m);
  const ranks=extract(/^    const ranked = getRankedTeams\('all'\);\n    const oppIdx = ranked\.findIndex\(rt => rt.nameEn === nmx\.oppEn\);[\s\S]*?^    const myRankTxt = .*;$/m);
  const names=extract(/^    const oppNameFull = isKorean \? nmx\.oppKo[\s\S]*?^    const nmEscAttr = .*;$/m);
  const teams=extract(/^    const kit = \(typeof getMatchKitColors === 'function'\)\n      \? \(getMatchKitColors\(nmx\.oppEn,[\s\S]*?^    const rightTeamHtml = .*;$/m);
  const days=extract(/^  const WEEKDAY_KO = .*;$/m);
  const code=[
    data,helpers,crests,days,
    'const info=getMyRankedTeam(), t=info?.team, nmx=t?.nextMatch, isCupNext=false;',
    'const cups=getCups().flatMap(c=>(c.rounds||[]).flatMap(r=>(r?.matches||[]).filter(m=>m && m.date && !m.postponed &&',
    '  (m.homeScore==null || m.awayScore==null) && !cupWinnerSide(m) && (isMyTeamName(m.home,m.homeKo)||isMyTeamName(m.away,m.awayKo)))));',
    'function render(isKorean){',extract(/^  function formatKickoff\([\s\S]*?^  }$/m),ranks,names,'const weatherHtml="";',teams,
    '  return {leftTeamHtml,rightTeamHtml,local:formatKickoff(nmx),both:formatKickoff(nmx,true)};',
    '}',
    'const IS_SEOUL_TZ=true;',
    'const kickoff=check(t,fixtures.find(f=>f.fixtureId===nmx?.fixtureId),cups);',
    'kickoff ? {kickoff,ko:render(true),en:render(false)} : null;'
  ].join('\n');
  return runInNewContext(code,{check:confirmedKickoff,fixtures:activeFixtures(parsed)},{timeout:3000,contextCodeGeneration:{strings:false,wasm:false}});
}

// Inline, before data.js. The existing busy state and inactive controls stay
// in place until the normal renderer attaches live, weather and share actions.
function showInitialMatch(match) {
  if (location.hash || !(Date.now()<match.kickoff)) return;
  const strip=document.getElementById('nextMatchStrip');
  const top=strip?.querySelector('.nmh-top');
  if (!top || !strip.hasAttribute('aria-busy')) return;
  const view=document.documentElement.dataset.lang==='en'?match.en:match.ko;
  const sides=top.querySelectorAll('.nmh-team');
  const meta=top.querySelector('.nmh-meta');
  if (sides.length!==2 || !meta) return;
  let seoul=false;
  try {seoul=Intl.DateTimeFormat().resolvedOptions().timeZone==='Asia/Seoul';} catch {}
  meta.innerHTML=(seoul?view.local:view.both).replace(/(\d\d:\d\d) (KST|CAT)\b/g,'$1\u00a0$2');
  sides[0].outerHTML=view.leftTeamHtml.trim();
  sides[1].outerHTML=view.rightTeamHtml.trim();
  const crest=top.querySelector('img[srcset]');
  if (crest) crest.addEventListener('error',()=>{
    crest.removeAttribute('srcset');
    crest.removeAttribute('sizes');
  },{once:true});
  performance.mark?.('utd-match-preview');
}

export function insertInitialMatch(html,match) {
  if (!match) return html;
  const anchor='<a class="next-match-live-bar" id="nextMatchLiveBar"';
  if(html.split(anchor).length!==2)throw Error('Expected one live bar');
  const payload=JSON.stringify(match).replaceAll('<','\\u003c');
  return html.replace(anchor,()=>'<script>('+showInitialMatch.toString()+')('+payload+');</script>\n'+anchor);
}
