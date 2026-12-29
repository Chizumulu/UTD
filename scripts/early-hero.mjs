// The normal renderer remains authoritative. Keep exactly matching team nodes
// connected so a second image decode/paint is not needed when app.js arrives.
function completeMatchStrip(strip,html) {
 const replace=()=>{strip.innerHTML=html};
 const row=strip.querySelector(':scope > .nmh-top');
 if (!row?.querySelector('.nmh-team-mine') || !strip.querySelector('.skeleton-bar-actions')) return replace();
 const template=document.createElement('template');
 template.innerHTML=html;
 const next=template.content.querySelector('.nmh-top');
 const valid=r=>r?.children.length===3 && r.children[1].matches('.nmh-center') &&
  r.previousElementSibling?.matches('.nmh-eyebrow') && r.nextElementSibling?.matches('.nmh-bottom');
 if (!valid(row) || !valid(next) || ![0,2].every(i=>row.children[i].isEqualNode(next.children[i]))) return replace();
 row.previousElementSibling.replaceWith(next.previousElementSibling);
 row.children[1].replaceWith(next.children[1]);
 row.nextElementSibling.replaceWith(next.nextElementSibling);
}

// Deployment-only: render the actual next-match card as soon as app.js has
// executed, without waiting for unrelated scripts or DOMContentLoaded.
// Keep the existing initialization and route restoration in their original order.
export function renderEarlyHero(app){
 const replace=(before,after)=>{
  if(app.split(before).length!==2)throw Error('Expected unique early hero source: '+before.slice(0,100));
  app=app.replace(before,()=>after);
 };
 replace("  function renderNextMatchStrip() {\n    nmpDetachCard();\n    try { renderNextMatchStripInner(); } finally { nmpPlaceCard(); }",
 "  function renderNextMatchStrip(reuseEarlyHero = false) {\n    nmpDetachCard();\n    try { if (!reuseEarlyHero) renderNextMatchStripInner(); } finally { nmpPlaceCard(); }");
 replace("  // ===== 초기 실행 (App Init) =====\n  document.addEventListener('DOMContentLoaded', function() {",
 "  let earlyHero = null;\n  // ===== 초기 실행 (App Init) =====\n  document.addEventListener('DOMContentLoaded', function() {");
 replace("    renderNextMatchStrip();\n    renderMainMiniTable();\n    renderHomeMatchCards();",
 "    const hero = document.getElementById('nextMatchStrip');\n    const reuseEarlyHero = !!(earlyHero && !location.hash && earlyHero.lang === isKorean && hero === earlyHero.node && hero.firstElementChild === earlyHero.first && !hero.hasAttribute('aria-busy'));\n    earlyHero = null;\n    renderNextMatchStrip(reuseEarlyHero);\n    renderMainMiniTable();\n    renderHomeMatchCards();");
 const start='    el.innerHTML = `\n      <div class="nmh-eyebrow"><span class="lbl"';
 replace(start,start.replace('el.innerHTML = ','('+completeMatchStrip.toString()+')(el, '));
 const end='</div>`;\n\n    if (!luviri) nmsCheckCrests(el, kit, nmx.oppEn, nmx.homeAway);';
 replace(end,end.replace(';',');'));
 // At EOF all app-level const/let dependencies have been initialized.
 return app+"\n// Early home hero: deep links retain the original startup path.\nif (document.readyState === 'loading' && !location.hash) {\n  const hero = document.getElementById('nextMatchStrip');\n  if (hero) {\n    try {\n      nmpDetachCard();\n      try { renderNextMatchStripInner(); } finally { nmpPlaceCard(); }\n      if (NMC_NARROW_MQ && NMC_NARROW_MQ.matches) {\n        renderCupHeroPanel();\n        nmcPlaceLiveBar();\n        renderPromoRaceStrip();\n      }\n      if (hero.firstElementChild && !hero.hasAttribute('aria-busy')) {\n        earlyHero = {node:hero, first:hero.firstElementChild, lang:isKorean};\n        if (typeof performance.mark === 'function') performance.mark('utd-hero-ready');\n      }\n    } catch (error) { console.warn('Early hero fallback:', error); }\n  }\n}\n";
}
