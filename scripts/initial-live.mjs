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

// Start the same public GET while CSS and JS are in flight. Pass the parsed
// body to the normal poller once, including HTTP failures for its backoff.
function startTicker(times) {
  if(location.hash||!window.fetch||!window.AbortController)return;
  const now=Date.now();
  // Match the four-hour league window, including delayed kickoffs.
  const count=times.filter(t=>t<=now&&now<=t+4*3600000).length;
  if(!count)return;
  const check={count,started:now,url:'https://api.chizumulu.net/v1/live'};
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),10000);
  check.result=(async()=>{
    try{
      const res=await fetch(check.url,{signal:controller.signal});
      const data=res.ok?await res.json():null;
      if(!Array.isArray(data?.matches))check.failed=true;
      else if(!data.matches.length)check.empty=true;
      return {res,data};
    }catch(error){
      check.failed=true;
      return {error};
    }finally{
      clearTimeout(timer);
      const space=document.getElementById('initialLeagueSpace');
      if(check.empty)space?.remove();
      else if(check.failed)space?.querySelector('.llt-scroller')?.remove();
    }
  })();
  window.__utdInitialLeague=check;
}

// Runs in the parser before the ranking table. Reuse responsive card sizing
// including wraps, font metrics and compact rows. Skip out-of-window result polling.
function reserveTicker() {
  const check=window.__utdInitialLeague;
  if(!check||check.empty||location.hash)return;
  const count=check.failed?0:check.count;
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
    (count?'<div class="llt-scroller" style="opacity:.15">'+row.repeat(count)+'</div>':'')+
    '<p class="nmh-live-src">&nbsp;</p>';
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
  const encoding='<meta charset="UTF-8">';
  if(html.split(encoding).length!==2)throw Error('Expected a unique charset declaration');
  const init='<script>('+startTicker.toString()+')('+JSON.stringify(times)+');</script>';
  const space='<script>('+reserveTicker.toString()+')();</script>';
  return html.replace(encoding,()=>encoding+init).replace(marker,()=>space+marker);
}
