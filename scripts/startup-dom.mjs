// Deployment-only changes; preserve raw app.js and the existing A-stage pipeline.
function replaceOnce(source, before, after) {
  if (source.split(before).length !== 2) throw Error('Expected unique startup DOM source: '+before.slice(0,120));
  return source.replace(before,()=>after);
}
function inFunction(source,name,fn) {
  const start=source.indexOf('function '+name+'(');
  const end=source.indexOf('\n  function ',start+10);
  if(start<0||end<0)throw Error('Missing function boundary: '+name);
  return source.slice(0,start)+fn(source.slice(start,end))+source.slice(end);
}

// Reuse only the early narrow cup panel, and only when both the freshly
// computed markup and the existing DOM match. Normal/live calls invalidate
// the snapshot; no fixture, language, or clock value is cached.
export function reuseEarlyCupMarkup(app) {
  app=inFunction(app,'renderCupHeroPanel',s=>{
    s=replaceOnce(s,'function renderCupHeroPanel() {','function renderCupHeroPanel(earlyMode) {');
    s=replaceOnce(s,'    if (!el) return;\n    el.classList.remove', '    if (!el) return;\n    const earlyCup = el._utdEarlyCup;\n    el._utdEarlyCup = null;\n    el.classList.remove');
    s=replaceOnce(s,'    el.innerHTML = `\n      <div class="nmc-sec nmc-sec-1','    const cupMarkup = `\n      <div class="nmc-sec nmc-sec-1');
    return replaceOnce(s,'    if (cup2 && !nmcRotateTimer)', '    const reuse = earlyMode === "reuse" && earlyCup && earlyCup.markup === cupMarkup && earlyCup.first === el.firstElementChild && earlyCup.serialized === el.innerHTML;\n    if (!reuse) el.innerHTML = cupMarkup;\n    if (earlyMode === "record") el._utdEarlyCup = {markup:cupMarkup,first:el.firstElementChild,serialized:el.innerHTML};\n    if (cup2 && !nmcRotateTimer)');
  });
  app=replaceOnce(app,'try { renderCupHeroPanel(); } catch (e) { console.warn(\'cup hero panel\', e); }','try { renderCupHeroPanel(reuseEarlyHero ? "reuse" : undefined); } catch (e) { console.warn(\'cup hero panel\', e); }');
  return replaceOnce(app,'if (NMC_NARROW_MQ && NMC_NARROW_MQ.matches) {\n        renderCupHeroPanel();\n        nmcPlaceLiveBar();','if (NMC_NARROW_MQ && NMC_NARROW_MQ.matches) {\n        renderCupHeroPanel("record");\n        nmcPlaceLiveBar();');
}

// The preview is already a child of the reused hero. Detach it only
// before an actual innerHTML replacement, not before a no-op render.
export function avoidEarlyPreviewMove(app) {
  return replaceOnce(app,
    'function renderNextMatchStrip(reuseEarlyHero = false) {\n    nmpDetachCard();',
    'function renderNextMatchStrip(reuseEarlyHero = false) {\n    if (!reuseEarlyHero) nmpDetachCard();');
}

// Reuse a fresh ranking within one synchronous function, not across events.
// Each caller outside these functions still computes a fresh ranking.
export function reuseLocalRanking(app) {
  app=inFunction(app,'getMyRankedTeam',s=>replaceOnce(s,
    "function getMyRankedTeam() {\n    const ranked = getRankedTeams('all');",
    "function getMyRankedTeam(ranked = getRankedTeams('all')) {"));
  app=inFunction(app,'renderPromoRaceStrip',s=>replaceOnce(s,
    "      const info = getMyRankedTeam();\n      const ranked = getRankedTeams('all');",
    "      const ranked = getRankedTeams('all');\n      const info = getMyRankedTeam(ranked);"));
  app=inFunction(app,'renderNextMatchStripInner',s=>{
    s=replaceOnce(s,"    const info = getMyRankedTeam();","    const ranked = getRankedTeams('all');\n    const info = getMyRankedTeam(ranked);");
    return replaceOnce(s,"    const ranked = getRankedTeams('all');\n    const oppIdx","    const oppIdx");
  });
  return inFunction(app,'getMyClinchState',s=>{
    return replaceOnce(s,"    var info = getMyRankedTeam();\n    if (!info) return null;\n    var ranked = getRankedTeams('all');",
      "    var ranked = getRankedTeams('all');\n    var info = getMyRankedTeam(ranked);\n    if (!info) return null;");
  });
}

// Select only unregistered images in native selector code. Keep the original
// per-image error handler, registration timing and full document coverage.
export function reduceImageFallbackScan(app) {
  return inFunction(app,'attachImageFallback',s=>replaceOnce(s,
    "document.querySelectorAll('img').forEach(img => {",
    "document.querySelectorAll('img:not([data-fallback-listener-added]),img[data-fallback-listener-added=\"\"]').forEach(img => {"));
}

// Skip unchanged language attributes only. Keep the original countdown path:
// serializing the live HTML on each tick offered no demonstrated benefit.
export function avoidUnchangedDomWrites(app) {
  return inFunction(app,'applyAttrLang',s=>{
    s=replaceOnce(s,"if (v != null) el.title = v;","if (v != null && el.title !== v) el.title = v;");
    s=replaceOnce(s,"if (v != null) el.setAttribute('aria-label', v);","if (v != null && el.getAttribute('aria-label') !== v) el.setAttribute('aria-label', v);");
    return replaceOnce(s,"if (v != null) el.setAttribute('alt', v);","if (v != null && el.getAttribute('alt') !== v) el.setAttribute('alt', v);");
  });
}

// The official collector walks the season twice and sorts completed fixtures.
// rankByTiebreakers reads that list only for teams tied on all three base keys.
// Never cache results or skip the collector for non-numeric/uncertain rows.
export function skipUnneededTiebreakFixtures(app) {
  return inFunction(app,'getRankedTeams',s=>replaceOnce(s,
    'return rankByTiebreakers(processedData, getLeagueMatchesForTiebreak(), {',
    `const rankKeys = new Set();
    const needsHeadToHead = processedData.some(team => {
      if (![team.pts, team.gd, team.goalsFor].every(Number.isFinite)) return true;
      const key = JSON.stringify([team.pts, team.gd, team.goalsFor]);
      if (rankKeys.has(key)) return true;
      rankKeys.add(key);
      return false;
    });
    return rankByTiebreakers(processedData, needsHeadToHead ? getLeagueMatchesForTiebreak() : [], {`));
}

export function optimizeStartupDom(app) {
  return skipUnneededTiebreakFixtures(avoidUnchangedDomWrites(reduceImageFallbackScan(reuseLocalRanking(avoidEarlyPreviewMove(reuseEarlyCupMarkup(app))))));
}
