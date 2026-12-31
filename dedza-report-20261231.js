// Verified results through 31 December 2026 (Malawi dates), Dedza first.
// Kept separate from club statistics and forecasts. Penalties never change goals or W/D/L.
// SportMeridian league links contain the team's fixture history, including half-time scores.
const names = {
  "Creck Sporting": "크렉 스포팅",
  "Mzuzu City Hammers": "음주주 시티 해머스",
  "Mighty Tigers": "마이티 타이거스",
  "Chitipa United": "치티파 유나이티드",
  "FCB Nyasa Big Bullets": "FCB 냐샤 빅 불리츠",
  "Karonga United": "카롱가 유나이티드",
  "Civil Service United": "시빌 서비스 유나이티드",
  "Kamuzu Barracks": "카무주 배럭스",
  "Songwe Border United": "송웨 보더 유나이티드",
  "Mighty Wanderers": "마이티 원더러스",
  "Ekhaya FC": "에카야 FC",
  "MAFCO": "마프코",
  "Blue Eagles": "블루 이글스",
  "Silver Strikers": "실버 스트라이커스",
  "Moyale Barracks": "모얄레 배럭스",
  "Red Lions": "레드 라이언스",
  "Masters FC": "마스터스 FC",
  "Luanar Mitundu": "루아나르 미툰두",
  "Mitundu Baptist": "미툰두 뱁티스트",
  "Chimbiya Stars": "침비야 스타스",
  "CD Chingale Tete": "CD 칭갈레 테테"
};
const stages = {
  "FDH 뱅크 프리미어십": "FDH Bank Premiership",
  "시즌 중 친선": "Friendly",
  "프리시즌": "Pre-season",
  "부활절컵 결승": "Easter Cup final",
  "부활절컵 4강": "Easter Cup SF",
  "부활절컵 8강": "Easter Cup QF",
  "사피트와 4": "Sapitwa 4",
  "카스텔컵 결승": "Castel Cup final",
  "카스텔컵 4강": "Castel Cup SF",
  "카스텔컵 8강": "Castel Cup QF",
  "카스텔컵 16강": "Castel Cup R16",
  "카스텔컵 32강": "Castel Cup R32",
  "TNM 슈퍼리그": "TNM Super League",
  "FDH 뱅크컵 32강": "FDH Bank Cup R32"
};
const sources = {
  "ls25": "https://sulommw.com/2025-table/",
  "ls26": "https://sulommw.com/table/fdh-2026-27/",
  "ht25": "https://sportmeridian.com/en/football/match/1365450/",
  "ht26": "https://sportmeridian.com/en/football/match/1538762/",
  "ev": "https://everyleague.co/sl/clubs/SL_GSD.html",
  "f25a": "https://www.owinna.com/matches?week=2025wk11",
  "f25b": "https://www.owinna.com/?week=2025wk13",
  "f25c": "https://www.owinna.com/t/cd.chingale.tete",
  "fdh": "https://www.247malawi.com/fdh-bank-cup-babatunde-adepoju-scores-four-as-bullets-beat-chilumba-barracks-5-0silver-kb-creck-also-progress-to-the-next-round/",
  "ca1": "https://fam.mw/bullets-and-dedza-dynamos-book-castel-cup-last-16-spots/",
  "ca2": "https://fam.mw/castel-cup-quarterfinal-line-up-complete-after-dramatic-last-16/",
  "ca3": "https://m.owinna.com/hastings.wadza.kasonga.jr./updates/20260124155045504506",
  "ca4": "https://fam.mw/dedza-dynamos-edge-blue-eagles-on-penalties-to-reach-castel-challenge-cup-final/",
  "ca5": "https://fam.mw/kajoke-brace-fires-bullets-to-castel-challenge-cup-glory/",
  "sap1": "https://owinna.com/hastings.wadza.kasonga.jr./updates/20260328175605536069",
  "sap2": "https://mwnation.com/ekhaya-win-sapitwa-cup/",
  "ea1": "https://www.owinna.com/?week=2026wk14",
  "ea2": "https://wampiramw.com/makawa-ngwira-applaud-organizers-of-easter-bonanza/",
  "ea3": "https://owinna.com/mwicr/eliteeaster/2026/",
  "fr1": "https://nyasabigbullets.com/match-reports/bullets-beat-goshen-city-2-0-in-pre-season-friendly",
  "fr2": "https://wampiramw.com/chimbiya-stars-stun-dynamos-in-friendly-match-give-them-more-to-do/",
  "fr3": "https://wampiramw.com/chimbiya-stars-beat-goshen-city-dedza-dynamos-fc-2-0-in-friendly/",
  "karo": "https://wampiramw.com/kananji-gets-first-win-on-birthday-as-dedza-hammer-karonga/",
  "june": "https://wampiramw.com/alex-ngwira-slams-senior-players-for-missing-friendly-over-excuses/"
};
const games = [
  {"date": "2026-12-20", "opponent": "Karonga United", "kind": "league", "score": [3, 0], "site": "H", "ht": [1, 0], "source": "ht26", "stage": "FDH 뱅크 프리미어십"},
  {"date": "2026-12-12", "opponent": "Blue Eagles", "kind": "league", "score": [0, 0], "site": "A", "ht": [0, 0], "source": "ht26", "stage": "FDH 뱅크 프리미어십"},
  {"date": "2026-12-06", "opponent": "MAFCO", "kind": "league", "score": [2, 3], "site": "H", "ht": [0, 3], "source": "ht26", "stage": "FDH 뱅크 프리미어십"},
  {"date": "2026-11-29", "opponent": "Kamuzu Barracks", "kind": "league", "score": [0, 2], "site": "A", "ht": [0, 1], "source": "ht26", "stage": "FDH 뱅크 프리미어십"},
  {"date": "2026-11-21", "opponent": "Red Lions", "kind": "league", "score": [1, 2], "site": "H", "ht": [1, 1], "source": "ht26", "stage": "FDH 뱅크 프리미어십"},
  {"date": "2026-11-01", "opponent": "Mighty Wanderers", "kind": "league", "score": [0, 2], "site": "A", "ht": [0, 0], "source": "ht26", "stage": "FDH 뱅크 프리미어십"},
  {"date": "2026-10-25", "opponent": "Moyale Barracks", "kind": "league", "score": [1, 1], "site": "H", "ht": [1, 1], "source": "ht26", "stage": "FDH 뱅크 프리미어십"},
  {"date": "2026-10-17", "opponent": "Civil Service United", "kind": "league", "score": [1, 1], "site": "A", "ht": [1, 1], "source": "ht26", "stage": "FDH 뱅크 프리미어십"},
  {"date": "2026-10-11", "opponent": "Masters FC", "kind": "league", "score": [1, 0], "site": "H", "ht": [0, 0], "source": "ht26", "stage": "FDH 뱅크 프리미어십"},
  {"date": "2026-10-07", "opponent": "Chimbiya Stars", "kind": "friendly", "score": [0, 2], "site": null, "ht": null, "source": "fr3", "stage": "시즌 중 친선"},
  {"date": "2026-09-09", "opponent": "Luanar Mitundu", "kind": "league", "score": [0, 0], "site": "H", "ht": [0, 0], "source": "ht26", "stage": "FDH 뱅크 프리미어십"},
  {"date": "2026-08-23", "opponent": "Silver Strikers", "kind": "league", "score": [0, 0], "site": "A", "ht": [0, 0], "source": "ht26", "stage": "FDH 뱅크 프리미어십"},
  {"date": "2026-08-16", "opponent": "Creck Sporting", "kind": "league", "score": [1, 1], "site": "H", "ht": [1, 0], "source": "ht26", "stage": "FDH 뱅크 프리미어십"},
  {"date": "2026-08-08", "opponent": "Ekhaya FC", "kind": "league", "score": [1, 1], "site": "A", "ht": [0, 1], "source": "ht26", "stage": "FDH 뱅크 프리미어십"},
  {"date": "2026-07-25", "opponent": "FCB Nyasa Big Bullets", "kind": "league", "score": [1, 0], "site": "H", "ht": [1, 0], "source": "ht26", "stage": "FDH 뱅크 프리미어십"},
  {"date": "2026-07-19", "opponent": "Chitipa United", "kind": "league", "score": [1, 2], "site": "H", "ht": [0, 1], "source": "ht26", "stage": "FDH 뱅크 프리미어십"},
  {"date": "2026-07-04", "opponent": "Karonga United", "kind": "league", "score": [3, 1], "site": "A", "ht": [2, 1], "source": "ht26", "stage": "FDH 뱅크 프리미어십"},
  {"date": "2026-06-28", "opponent": "Mighty Wanderers", "kind": "league", "score": [1, 1], "site": "H", "ht": [1, 0], "source": "ht26", "stage": "FDH 뱅크 프리미어십"},
  {"date": "2026-06-20", "opponent": "MAFCO", "kind": "league", "score": [0, 3], "site": "A", "ht": [0, 1], "source": "ht26", "stage": "FDH 뱅크 프리미어십"},
  {"date": "2026-06-07", "opponent": "Chimbiya Stars", "kind": "friendly", "score": [1, 2], "site": null, "ht": null, "source": "fr2", "stage": "시즌 중 친선"},
  {"date": "2026-05-31", "opponent": "Kamuzu Barracks", "kind": "league", "score": [1, 0], "site": "H", "ht": [0, 0], "source": "ht26", "stage": "FDH 뱅크 프리미어십"},
  {"date": "2026-05-24", "opponent": "Masters FC", "kind": "league", "score": [0, 4], "site": "A", "ht": [0, 2], "source": "ht26", "stage": "FDH 뱅크 프리미어십"},
  {"date": "2026-05-17", "opponent": "Blue Eagles", "kind": "league", "score": [0, 2], "site": "H", "ht": [0, 1], "source": "ht26", "stage": "FDH 뱅크 프리미어십"},
  {"date": "2026-05-10", "opponent": "Red Lions", "kind": "league", "score": [0, 3], "site": "A", "ht": [0, 2], "source": "ht26", "stage": "FDH 뱅크 프리미어십"},
  {"date": "2026-05-03", "opponent": "Civil Service United", "kind": "league", "score": [0, 1], "site": "H", "ht": [0, 1], "source": "ht26", "stage": "FDH 뱅크 프리미어십"},
  {"date": "2026-04-25", "opponent": "Moyale Barracks", "kind": "league", "score": [0, 0], "site": "A", "ht": [0, 0], "source": "ht26", "stage": "FDH 뱅크 프리미어십"},
  {"date": "2026-04-09", "opponent": "FCB Nyasa Big Bullets", "kind": "friendly", "score": [0, 2], "site": null, "ht": null, "source": "fr1", "stage": "프리시즌"},
  {"date": "2026-04-06", "opponent": "Civil Service United", "kind": "invitational", "score": [0, 3], "site": null, "ht": null, "source": "ea3", "stage": "부활절컵 결승"},
  {"date": "2026-04-05", "opponent": "Mitundu Baptist", "kind": "invitational", "score": [0, 0], "site": null, "ht": null, "source": "ea2", "stage": "부활절컵 4강", "pso": "5–4"},
  {"date": "2026-04-03", "opponent": "MAFCO", "kind": "invitational", "score": [1, 1], "site": null, "ht": null, "source": "ea1", "stage": "부활절컵 8강", "pso": "3–1"},
  {"date": "2026-03-29", "opponent": "Ekhaya FC", "kind": "invitational", "score": [0, 1], "site": null, "ht": null, "source": "sap2", "stage": "사피트와 4"},
  {"date": "2026-03-28", "opponent": "Mighty Wanderers", "kind": "invitational", "score": [0, 0], "site": null, "ht": null, "source": "sap1", "stage": "사피트와 4", "pso": true},
  {"date": "2026-02-21", "opponent": "FCB Nyasa Big Bullets", "kind": "cup", "score": [1, 2], "site": null, "ht": null, "source": "ca5", "stage": "카스텔컵 결승"},
  {"date": "2026-02-07", "opponent": "Blue Eagles", "kind": "cup", "score": [1, 1], "site": null, "ht": null, "source": "ca4", "stage": "카스텔컵 4강", "pso": "4–3"},
  {"date": "2026-01-24", "opponent": "Ekhaya FC", "kind": "cup", "score": [2, 0], "site": null, "ht": null, "source": "ca3", "stage": "카스텔컵 8강"},
  {"date": "2026-01-18", "opponent": "Karonga United", "kind": "cup", "score": [1, 0], "site": null, "ht": null, "source": "ca2", "stage": "카스텔컵 16강"},
  {"date": "2026-01-11", "opponent": "Creck Sporting", "kind": "cup", "score": [3, 1], "site": null, "ht": null, "source": "ca1", "stage": "카스텔컵 32강"},
  {"date": "2025-12-27", "opponent": "Moyale Barracks", "kind": "league", "score": [0, 0], "site": "H", "ht": [0, 0], "source": "ht25", "stage": "TNM 슈퍼리그"},
  {"date": "2025-12-24", "opponent": "Creck Sporting", "kind": "league", "score": [0, 1], "site": "H", "ht": [0, 1], "source": "ht25", "stage": "TNM 슈퍼리그"},
  {"date": "2025-12-03", "opponent": "Civil Service United", "kind": "league", "score": [0, 0], "site": "A", "ht": [0, 0], "source": "ht25", "stage": "TNM 슈퍼리그"},
  {"date": "2025-11-30", "opponent": "MAFCO", "kind": "league", "score": [2, 1], "site": "H", "ht": [1, 0], "source": "ht25", "stage": "TNM 슈퍼리그"},
  {"date": "2025-11-26", "opponent": "Karonga United", "kind": "league", "score": [1, 3], "site": "A", "ht": [0, 1], "source": "ht25", "stage": "TNM 슈퍼리그"},
  {"date": "2025-11-23", "opponent": "Songwe Border United", "kind": "league", "score": [3, 0], "site": "A", "ht": [3, 0], "source": "ht25", "stage": "TNM 슈퍼리그"},
  {"date": "2025-11-09", "opponent": "Mighty Tigers", "kind": "league", "score": [1, 1], "site": "H", "ht": [0, 0], "source": "ht25", "stage": "TNM 슈퍼리그"},
  {"date": "2025-11-05", "opponent": "Silver Strikers", "kind": "league", "score": [0, 0], "site": "H", "ht": [0, 0], "source": "ht25", "stage": "TNM 슈퍼리그"},
  {"date": "2025-11-01", "opponent": "Ekhaya FC", "kind": "league", "score": [1, 1], "site": "A", "ht": [1, 0], "source": "ht25", "stage": "TNM 슈퍼리그"},
  {"date": "2025-10-19", "opponent": "Chitipa United", "kind": "league", "score": [0, 1], "site": "A", "ht": [0, 1], "source": "ht25", "stage": "TNM 슈퍼리그"},
  {"date": "2025-10-15", "opponent": "Mzuzu City Hammers", "kind": "league", "score": [0, 1], "site": "A", "ht": [0, 0], "source": "ht25", "stage": "TNM 슈퍼리그"},
  {"date": "2025-10-05", "opponent": "Mighty Wanderers", "kind": "league", "score": [0, 1], "site": "H", "ht": [0, 0], "source": "ht25", "stage": "TNM 슈퍼리그"},
  {"date": "2025-09-27", "opponent": "FCB Nyasa Big Bullets", "kind": "league", "score": [0, 3], "site": "A", "ht": [0, 1], "source": "ht25", "stage": "TNM 슈퍼리그"},
  {"date": "2025-08-31", "opponent": "Kamuzu Barracks", "kind": "league", "score": [1, 0], "site": "H", "ht": [0, 0], "source": "ht25", "stage": "TNM 슈퍼리그"},
  {"date": "2025-08-24", "opponent": "Blue Eagles", "kind": "league", "score": [1, 0], "site": "A", "ht": [0, 0], "source": "ht25", "stage": "TNM 슈퍼리그"},
  {"date": "2025-08-17", "opponent": "Creck Sporting", "kind": "cup", "score": [0, 1], "site": null, "ht": null, "source": "fdh", "stage": "FDH 뱅크컵 32강"},
  {"date": "2025-08-09", "opponent": "Moyale Barracks", "kind": "league", "score": [1, 3], "site": "A", "ht": [1, 2], "source": "ht25", "stage": "TNM 슈퍼리그"},
  {"date": "2025-07-30", "opponent": "Silver Strikers", "kind": "league", "score": [1, 2], "site": "A", "ht": [1, 1], "source": "ht25", "stage": "TNM 슈퍼리그"},
  {"date": "2025-07-13", "opponent": "Blue Eagles", "kind": "league", "score": [0, 0], "site": "H", "ht": [0, 0], "source": "ht25", "stage": "TNM 슈퍼리그"},
  {"date": "2025-07-07", "opponent": "MAFCO", "kind": "league", "score": [0, 2], "site": "A", "ht": [0, 0], "source": "ht25", "stage": "TNM 슈퍼리그"},
  {"date": "2025-06-28", "opponent": "Ekhaya FC", "kind": "league", "score": [0, 0], "site": "H", "ht": [0, 0], "source": "ht25", "stage": "TNM 슈퍼리그"},
  {"date": "2025-06-22", "opponent": "Mighty Wanderers", "kind": "league", "score": [0, 2], "site": "A", "ht": [0, 1], "source": "ht25", "stage": "TNM 슈퍼리그"},
  {"date": "2025-06-15", "opponent": "Songwe Border United", "kind": "league", "score": [3, 0], "site": "H", "ht": [1, 0], "source": "ht25", "stage": "TNM 슈퍼리그"},
  {"date": "2025-05-31", "opponent": "Kamuzu Barracks", "kind": "league", "score": [2, 2], "site": "A", "ht": [2, 2], "source": "ht25", "stage": "TNM 슈퍼리그"},
  {"date": "2025-05-25", "opponent": "Civil Service United", "kind": "league", "score": [1, 0], "site": "H", "ht": [1, 0], "source": "ht25", "stage": "TNM 슈퍼리그"},
  {"date": "2025-05-18", "opponent": "Karonga United", "kind": "league", "score": [0, 4], "site": "H", "ht": [0, 2], "source": "ht25", "stage": "TNM 슈퍼리그"},
  {"date": "2025-05-14", "opponent": "FCB Nyasa Big Bullets", "kind": "league", "score": [0, 1], "site": "H", "ht": [0, 0], "source": "ht25", "stage": "TNM 슈퍼리그"},
  {"date": "2025-04-27", "opponent": "Chitipa United", "kind": "league", "score": [2, 0], "site": "H", "ht": [0, 0], "source": "ht25", "stage": "TNM 슈퍼리그"},
  {"date": "2025-04-21", "opponent": "Mighty Tigers", "kind": "league", "score": [0, 2], "site": "A", "ht": [0, 1], "source": "ht25", "stage": "TNM 슈퍼리그"},
  {"date": "2025-04-13", "opponent": "Mzuzu City Hammers", "kind": "league", "score": [0, 1], "site": "H", "ht": [0, 1], "source": "ht25", "stage": "TNM 슈퍼리그"},
  {"date": "2025-04-06", "opponent": "Creck Sporting", "kind": "league", "score": [4, 1], "site": "A", "ht": [1, 0], "source": "ht25", "stage": "TNM 슈퍼리그"},
  {"date": "2025-03-30", "opponent": "CD Chingale Tete", "kind": "friendly", "score": [0, 0], "site": null, "ht": null, "source": "f25c", "stage": "프리시즌"},
  {"date": "2025-03-29", "opponent": "Kamuzu Barracks", "kind": "friendly", "score": [1, 1], "site": null, "ht": null, "source": "f25b", "stage": "프리시즌"},
  {"date": "2025-03-16", "opponent": "Creck Sporting", "kind": "friendly", "score": [0, 0], "site": null, "ht": null, "source": "f25a", "stage": "프리시즌"},
  {"date": "2025-03-15", "opponent": "Silver Strikers", "kind": "friendly", "score": [0, 0], "site": null, "ht": null, "source": "f25a", "stage": "프리시즌"}
];

export function renderDedzaReport(card, tr, ko, esc) {
  const analysis = card.querySelector('[data-dd-analysis]');
  const results = card.querySelector('[data-dd-results]');
  const labels = {
    all: tr('전체','All','Onse'), league: tr('리그','League','Ligi'), cup: tr('공식 컵','Cup','Kapu'),
    official: tr('공식전','Competitive','Ovomerezeka'), friendly: tr('친선·초청','Friendlies & invitations','Aubwenzi')
  };
  const matches = (row, group) => group === 'all' || (group === 'official' ? ['league','cup'].includes(row.kind) :
    group === 'friendly' ? ['friendly','invitational'].includes(row.kind) : row.kind === group);
  const totals = rows => {
    const stats = [rows.length,0,0,0,0,0];
    for (const {score:[f,a]} of rows) {
      stats[f>a ? 1 : f===a ? 2 : 3]++;
      stats[4] += f;
      stats[5] += a;
    }
    return stats;
  };
  const table = (label,groups) => {
    const heads = tr('경기 승 무 패 득 실','P W D L GF GA','P W D L GF GA').split(' ');
    return `<table><thead><tr><th scope="col">${label}</th>${heads.map(h => `<th scope="col">${h}</th>`).join('')}</tr></thead>
      <tbody>${groups.map(([name,rows])=>`<tr><th scope="row">${name}</th>${totals(rows).map(x=>`<td>${x}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  };
  const byGroup = rows => ['league','cup','official','friendly','all'].map(key=>[labels[key],rows.filter(row=>matches(row,key))]);
  const league = games.filter(g=>g.kind==='league');
  const ht = [1,0,-1].map((sign,i) => [[tr('리드','Ahead','Patsogolo'), tr('동점','Level','Fanana'), tr('열세','Behind','Kumbuyo')][i],league.filter(g=>Math.sign(g.ht[0]-g.ht[1])===sign)]);
  const note = tr('말라위 현지 경기일 기준이에요. 카스텔컵은 2026년, 초청전은 친선에 포함했어요. 승부차기는 무승부로 집계하고 승부차기 골은 뺐어요. 2026/27 리그는 24경기까지, 친선은 결과가 확인된 경기만 담았어요.',
    'Malawi dates. The Castel Cup falls in 2026. Invitation games count as friendlies. Shootouts count as draws and add no goals. Includes 24 games of the 2026/27 league and verified friendlies only.',
    'Masiku a ku Malawi. Castel Cup ili mu 2026. Oitanidwa ali m’gulu laubwenzi. Mapenate sawerengedwa pa zigoli ndipo masewera ake amawerengedwa ngati ofanana. Ligi ya 2026/27 ili ndi masewera 24. Tasankha aubwenzi otsimikizika okha.');
  function source(key,text) {
    return `<a href="${esc(sources[key])}" target="_blank" rel="noopener noreferrer">${esc(text)} ↗</a>`;
  }
  analysis.innerHTML = `
    <h4>${tr('윌러드가 돌아서기 전에 붙어야 하는 이유','Close down Willard before he turns','Kukanikiza Willard asanatembenuke')}</h4>
    <p>${tr('12월 20일 카롱가 유나이티드전에서 피리와 윌러드가 중원에서 공을 전진시켰어요. 음소워야가 얻은 페널티킥을 피리가 넣었고, 음보마의 플레이에 이어 치와야가 득점했어요. 세 번째 골은 카니카의 코너킥을 음소워야가 머리로 넣었어요.',
      'Against Karonga United on 20 December, Phiri and Willard moved the ball forward through midfield. Phiri converted a penalty won by Msowoya. Chiwaya scored after Mboma’s play, then Msowoya headed in Kanyika’s corner.',
      'Pa 20 Dec motsutsana ndi Karonga United, Phiri ndi Willard ankakweza mpira pakati. Phiri anagoletsa penate imene Msowoya anapeza. Chiwaya anagoletsa pambuyo pa kusewera kwa Mboma. Msowoya anagoletsa ndi mutu pa kona ya Kanyika.')}</p>
    <p>${tr('치유가 투톱을 쓴다면 한 명은 피리에게 가는 패스를 막고, 다른 한 명은 윌러드가 공을 받는 순간 압박하는 방법이 있어요. 공을 뺏으면 한쪽 측면을 열어 두고 반대쪽은 역습에 대비하는 게 좋아 보여요.',
      'With two forwards, Chizumulu could have one screen passes to Phiri and the other press Willard on his first touch. Keep one wide outlet and cover the other side against counters.',
      'Chizumulu ikagwiritsa ntchito osewera awiri akutsogolo, mmodzi atseke njira yopita kwa Phiri ndipo winayo akanikize Willard akalandira mpira. Mbali imodzi itseguke ndipo inayo iteteze.')}</p>
    <h4>${tr('카난지 부임 후 첫 승은 홈에서','Kananji’s first win came at home','Kananji anapambana koyamba kunyumba')}</h4>
    <p>${tr('카난지 감독의 첫 리그 8경기는 1승 3무 4패, 8득점 11실점이었어요. 카롱가전 3–0 승리는 홈에서 나왔고 원정 4경기는 2무 2패였어요. 다만 데자는 카스텔컵 준결승에서 블루 이글스를 승부차기로 꺾고 준우승까지 갔어요.',
      'Kananji opened with one win, three draws and four losses in eight league games, scoring eight and conceding 11. The 3–0 win was at home. His four away games yielded two draws and two defeats. Earlier in 2026, Dedza beat Blue Eagles on penalties to reach the Castel Cup final and finished runners-up.',
      'Mu ligi Kananji anapambana 1, kufanana 3 ndi kugonja 4, zigoli 8 ndi kulowetsedwa 11. Anapambana 3–0 kunyumba. Kunja anafanana 2 ndi kugonja 2. Mu Castel Cup Dedza inagonjetsa Blue Eagles pa mapenate n’kumaliza yachiwiri.')}</p>
    <p>${tr('침비야 스타스와의 친선 두 경기는 1–2, 0–2로 졌어요. 6월에는 주전 일부가 빠졌고 10월 경기는 감독 교체 전이어서, 두 결과만으로 하부리그 팀에 약하다고 보긴 어려워요.',
      'Dedza lost 1–2 and 0–2 in friendlies against Chimbiya Stars. Some regulars missed the June game and the October game preceded the coaching change. The two results tell us little about a competitive tie.',
      'Dedza inagonja 1–2 ndi 0–2 pa aubwenzi ndi Chimbiya Stars. Ena sanasewere mu June ndipo mu October mphunzitsi anali asanasinthe.')}</p>
    ${table(tr('리그 전반','League HT','Pa theka'),ht)}
    <p class="dd-note">${tr('리그 54경기의 전반 종료 점수로 나눴어요. 이 기록을 치유의 승리 확률로 해석할 수는 없어요.','Grouped by the half-time score in 54 league games. These figures do not predict the cup result.','Tasankha potengera zotsatira za theka loyamba mu ligi pa masewera 54. Izi sizilosera zotsatira za kapu.')}</p>
    ${table(tr('2년 합계','Two years','Zaka ziwiri'),byGroup(games))}
    ${['2026','2025'].map(y=>table(y,byGroup(games.filter(g=>g.date.startsWith(y))))).join('')}
    <p class="dd-note">${note}</p>
    <div class="dd-links">${[['ls25','SULOM 2025'],['ls26','SULOM 2026/27'],['ht25','HT 2025'],['ht26','HT 2026'],['karo',tr('카롱가전','Karonga','Karonga')],['ev',tr('득점자','Scorers','Ogoletsa')],['ca4',tr('카스텔컵','Castel Cup','Castel Cup')],['june',tr('침비야전','Chimbiya','Chimbiya')]].map(([key,text])=>source(key,text)).join('')}</div>`;
  const chooser = (key,label,options) => `<select data-dd-${key} aria-label="${label}">${Object.entries(options).map(([value,text])=>`<option value="${value}">${text}</option>`).join('')}</select>`;
  results.innerHTML = `<div class="dd-choices">${chooser('year',tr('연도','Year','Chaka'),{all:tr('2년 전체','Both years','Zaka zonse'),y26:'2026',y25:'2025'})}
    ${chooser('group',tr('대회','Competition','Mpikisano'),labels)}</div>
    <div class="dd-line" aria-live="polite"></div><p class="dd-note">${tr('데자 득점이 앞에 표시돼요. 날짜를 누르면 출처가 열려요.','Dedza’s score comes first. Select a date for the source.','Zigoli za Dedza zili patsogolo. Dinani tsiku kuti muone gwero.')}</p>
    <div class="dd-list" tabindex="0" role="region" aria-label="${tr('경기별 기록','Individual matches','Masewera')}"></div>
    <p class="dd-note">${note}</p>`;
  const year = results.querySelector('[data-dd-year]');
  const group = results.querySelector('[data-dd-group]');
  const list = results.querySelector('.dd-list');
  function refresh() {
    const selected = games.filter(g => (year.value === 'all' || g.date.startsWith('20'+year.value.slice(1))) && matches(g,group.value));
    const [p,w,d,l,f,a] = totals(selected);
    results.querySelector('.dd-line').textContent = tr(`${p}경기 · ${w}승 ${d}무 ${l}패 · ${f}득점 ${a}실점`,`${p} played · ${w}W ${d}D ${l}L · ${f} GF ${a} GA`,`${p} · ${w}W ${d}D ${l}L · ${f} GF ${a} GA`);
    list.innerHTML = selected.map(g => {
      const [gf,ga] = g.score;
      const result = gf>ga ? tr('승','W','W') : gf<ga ? tr('패','L','L') : tr('무','D','D');
      const site = g.site === 'A' ? tr('원정','Away','Kunja') : g.site === 'H' ? tr('홈','Home','Kunyumba') : '';
      const htScore = g.ht ? tr('전반 ','HT ','HT ')+g.ht.join('–') : '';
      const shootout = g.pso ? tr('승부차기 승','Won on pens','Mapenate W')+(g.pso===true?'':' '+g.pso) : '';
      const meta = [ko ? g.stage : stages[g.stage],site,htScore,shootout].filter(Boolean).join(' · ');
      return `<div>${source(g.source,g.date.replace(/-/g,'.'))}<span>${esc(ko ? names[g.opponent] : g.opponent)}<small>${esc(meta)}</small></span><b>${result} ${gf}–${ga}</b></div>`;
    }).join('');
    list.scrollTop = 0;
  }
  year.onchange = group.onchange = refresh;
  refresh();
}
