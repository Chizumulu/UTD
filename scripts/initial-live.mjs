import {activeFixtures} from './seo-pages.mjs';

// Only the schedule is known at build time. Never put a score, team, or
// inferred match state in the initial HTML. The club uses the hero above.
export function tickerSchedule(data,club) {
  return activeFixtures(data).flatMap(m=>{
    if(m.postponed||m.cancelled||m.canceled||m.forfeit||
       m.homeScore!=null||m.awayScore!=null||m.homeEn===club||m.awayEn===club||
       !m.kickoffDate||!m.kickoffTime)return [];
    const kickoff=Date.parse(m.kickoffDate+'T'+m.kickoffTime+':00+02:00');
    return Number.isFinite(kickoff)?[{kickoff,home:m.homeEn,away:m.awayEn}]:[];
  });
}

// Runs in the parser before the ranking table. Reuse responsive card sizing
// including wraps, font metrics and compact rows. Skip late result polling.
function reserveTicker(times) {
  if(location.hash)return;
  const now=Date.now();
  const count=times.filter(t=>t<=now&&now<t+120*60000).length;
  if(!count)return;
  const space=document.createElement('div');
  space.className='league-live-ticker';
  space.id='initialLeagueSpace';
  space.setAttribute('aria-hidden','true');
  space.inert=true;
  space.style.pointerEvents='none';
  const team='<div class="llt-team"><span class="llt-team-logo"></span><span class="llt-team-info"><span class="llt-team-name">——</span><span class="llt-team-rank">—</span></span></div>';
  const row='<div class="llt-card"><div class="llt-card-top"><span class="llt-minute">&nbsp;</span></div>'+
    '<div class="llt-teams">'+team+'<div class="llt-score">—</div>'+team+'</div>'+
    '<div class="llt-goals llt-goals-none">&nbsp;</div></div>';
  space.innerHTML='<div class="llt-head" style="opacity:.15"><span class="llt-title">——————</span></div>'+
    '<div class="llt-scroller" style="opacity:.15">'+row.repeat(count)+'</div><p class="nmh-live-src">&nbsp;</p>';
  document.currentScript.before(space);
  // Never leave an empty block if the application bundle fails to load.
  const clear=()=>space.remove();
  window.addEventListener('hashchange',clear,{once:true});
  setTimeout(()=>{window.removeEventListener('hashchange',clear);clear();},8000);
}

export function reserveInitialTicker(html,data,club) {
  const marker='<div class="league-live-ticker" id="leagueLiveTicker"';
  if(html.split(marker).length!==2)throw Error('Expected a unique home ticker');
  const times=tickerSchedule(data,club).map(m=>m.kickoff);
  if(!times.length)return html;
  const init='<script>('+reserveTicker.toString()+')('+JSON.stringify(times)+');</script>';
  return html.replace(marker,()=>init+marker);
}
