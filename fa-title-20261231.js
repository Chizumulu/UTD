// 2026/27 Presidential FA Cup. Load only on the Round of 32 special.
(() => {
  'use strict';

  // 31 Dec 2026 snapshot from the full-draw model. Each row stores tier,
  // log attack, log goals conceded, team venue effect and league home effect.
  // SULOM 192, NDL 108, NRFA 128 (played only), SRFA 199. Ridge penalties
  // 12/150. Regional coefficients are relative to the six NRFA qualifiers.
  // Partial regional records use pooled home effects. Salima uses W/D/L only,
  // Soccer Saints two qualifying scores. No changes to league simulations.
  const profiles = {
    "Mitundu Baptist FC": [1, -0.0990734696, -0.0672742663, 0.0364950437, 0.2116323688],
    "Ntaja United FC": [2, -0.0986093548, -0.0806033294, 0.0286392643, 0.2405873852],
    "CIVO United FC": [1, -0.2371626371, -0.1439183393, -0.005889392, 0.2116323688],
    "Silver Strikers FC": [1, 0.2845284819, -0.2193268017, 0.019429677, 0.2116323688],
    "Ekhaya FC": [1, 0.0085180087, -0.1546899452, 0.0115748611, 0.2116323688],
    "FOMO FC": [2, -0.0004916205, -0.2845518903, -0.0477674741, 0.2405873852],
    "FC Thondwe": [3, -0.0219775392, 0.188054303, 0.0692026841, 0.2551456289],
    "Mighty Wanderers FC": [1, 0.3527190967, -0.1664425462, -0.0296759888, 0.2116323688],
    "Blue Eagles FC": [1, 0.2882294784, 0.0944941003, -0.023433622, 0.2116323688],
    "Rutrand FC": [3, 0.1673590951, 0.0974794764, 0.0, 0.2910306937],
    "Ntaja Rangers": [3, 0.0003050105, 0.0368548546, 0.0, 0.2910306937],
    "Namikango Mission": [3, -0.0226845078, 0.4212665535, 0.0, 0.2910306937],
    "Chitipa United FC": [1, -0.286660214, -0.0193515925, 0.0477462407, 0.2116323688],
    "Nyasa Big Bullets FC": [1, 0.2785780615, -0.3978395524, 0.0035292459, 0.2116323688],
    "Mzuzu City Hammers FC": [2, 0.0880748773, -0.2218160389, 0.0032463855, 0.2405873852],
    "Embangweni United FC": [2, -0.0139054205, 0.0810785195, 0.041137184, 0.2405873852],
    "Masters FC": [1, 0.0983184812, 0.1264497895, -0.005754748, 0.2116323688],
    "Kamuzu Barracks FC": [1, -0.0788870067, 0.2196075123, -0.0525528057, 0.2116323688],
    "Liberty FC": [3, 0.1978850647, 0.0209201515, -0.0449772502, 0.2551456289],
    "Chizumulu United FC": [3, -0.1090210015, -0.2527547467, 0.0592070313, 0.3893302746],
    "Dedza Dynamos FC": [1, -0.2042512171, 0.1503610918, 0.0112392914, 0.2116323688],
    "Extreme FC": [2, 0.1335670156, -0.0853781903, 0.0213862946, 0.2405873852],
    "MAFCO FC": [1, -0.0631418895, 0.1598170451, 0.0323850011, 0.2116323688],
    "Toleza Farm FC": [3, -0.228536562, 0.1546378902, 0.0, 0.2910306937],
    "Karonga United FC": [1, -0.1197458364, 0.3269434203, 0.0108150499, 0.2116323688],
    "Songwe Border United FC": [2, 0.2015190689, -0.1422107792, 0.0495894914, 0.2405873852],
    "Dedza Soccer Saints FC": [5, -0.4523941307, 0.4210898566, 0.0, 0.2910306937],
    "Chilobwe United FC": [2, 0.0935677881, -0.0225725316, 0.0322457111, 0.2405873852],
    "Salima Sparrows FC": [4, -0.0856787768, 0.2506720133, 0.0, 0.2910306937],
    "Creck SC": [1, -0.1151696004, 0.0302751254, -0.0816082888, 0.2116323688],
    "Moyale Barracks FC": [1, 0.0382479611, 0.1524358823, -0.0067096388, 0.2116323688],
    "Red Lions FC": [1, -0.1450477159, -0.0915409127, 0.0324100736, 0.2116323688],
    "Chimbiya Stars": [3, 0.0460734289, -0.2920701764, 0.0, 0.2910306937],
  };
  // Neutral scoring rates by attacking/defending tier (1, 2, regional).
  // 1 v regional: 41–8 in 13 historical cup ties, adjusted for opposition.
  // Tier 1/2 log gap 0.371 from the median of six promoted/relegated clubs.
  const rates = [
    [0.966034295642, 1.505353375114, 2.854329173167],
    [0.717059618468, 1.117380740713, 1.571916964364],
    [0.683908045977, 0.790690375827, 1.112333128749]
  ];
  const keys = Object.keys(profiles);
  const n = keys.length;
  const empty = () => new Float64Array(n);
  const single = i => { const a = empty(); a[i] = 1; return a; };
  const sum = list => list.reduce((out, row) => {
    for (let i = 0; i < n; i++) out[i] += row[i];
    return out;
  }, empty());

  // Use the site's Poisson engine once per pairing. The same probabilities
  // apply across every venue change and every possible later draw.
  let cached;
  function matrices() {
    if (cached) return cached;
    const table = () => keys.map(empty);
    const home = table(), neutral = table(), away = table(), random = table();
    const teams = Object.values(profiles);
    const goals = (a,b) => rates[Math.min(3,a[0])-1][Math.min(3,b[0])-1] * Math.exp(a[1]+b[2]);
    const advance = (x,y,lift) => {
      const {homeWinPct,drawPct} = computePoissonGrid(x*lift,y/lift,30,0);
      return (homeWinPct + drawPct/2) / 100;
    };
    for (let i = 0; i < n; i++) for (let j = 0; j < i; j++) {
      const a = teams[i], b = teams[j], x = goals(a,b), y = goals(b,a);
      neutral[i][j] = advance(x,y,1);
      neutral[j][i] = 1-neutral[i][j];
      home[i][j] = advance(x,y,Math.exp(a[4]+a[3]+b[3]));
      home[j][i] = advance(y,x,Math.exp(b[4]+a[3]+b[3]));
      away[i][j] = 1-home[j][i];
      away[j][i] = 1-home[i][j];
      random[i][j] = (home[i][j]+away[i][j])/2;
      random[j][i] = 1-random[i][j];
    }
    return cached = {home,neutral,away,random};
  }

  function play(a,b,odds) {
    const result = empty();
    for (let i=0; i<n; i++) if (a[i]) {
      for (let j=0; j<n; j++) if (b[j]) {
        const mass = a[i]*b[j], p = odds[i][j];
        result[i] += mass*p;
        result[j] += mass*(1-p);
      }
    }
    return result;
  }

  // A bit denotes one R16 winner distribution. For every possible group
  // of 2/4/8 winners, average its unordered equal-sized partitions.
  // This integrates all 315 balanced draws, without simulation noise.
  function redraw(winners, rounds) {
    const tree = new Map(winners.map((row,i) => [1<<i,row]));
    return rounds.map((odds,stage) => {
      const size = 2 << stage;
      const layer = [];
      for (let mask=1; mask<256; mask++) {
        if (mask.toString(2).split('1').length-1 !== size) continue;
        const cases = [];
        for (let l=(mask-1)&mask; l; l=(l-1)&mask) {
          const r = mask^l;
          if (l<r && tree.has(l) && tree.has(r)) cases.push(play(tree.get(l),tree.get(r),odds));
        }
        const row = sum(cases).map(v => v/cases.length);
        tree.set(mask,row);
        layer.push(row);
      }
      // Each slot belongs to C(7, size-1) possible groups.
      return sum(layer).map(v => v/[7,35,1][stage]);
    });
  }

  function preset(key) {
    const early = Array(24).fill(key==='neutral' ? 'neutral' : 'home');
    const late = key==='home' ? 'random' : 'neutral';
    return early.concat(late,late,'neutral');
  }

  function create(draw, candidates) {
    if (draw.first.length !== 16 || draw.last16.length !== 8) throw Error('Expected a 32-team draw');
    const index = name => {
      const i = keys.indexOf(name);
      if (i < 0) throw Error('No FA Cup estimate for '+name);
      return i;
    };
    const pending = candidates.length===2;
    const east = candidates.map(t => index(t.en));
    const ties = draw.first.map(m => [
      pending && m.matchNo===6 ? east : [index(m.home)], index(m.away)
    ]);
    if (new Set(ties.flat(2)).size !== 32+Number(pending)) throw Error('Duplicate FA Cup entrant');
    const odds = matrices();
    function calculate(settings, qualifier='mix') {
      const first = ties.map(([hosts,visitor],i) => {
        const a = single(hosts[0]);
        if (hosts.length===2) {
          a[hosts[0]] = qualifier==='mix' ? odds.neutral[hosts[0]][hosts[1]] : Number(qualifier===keys[hosts[0]]);
          a[hosts[1]] = 1-a[hosts[0]];
        }
        return play(a,single(visitor),odds[settings[i]]);
      });
      const last16 = draw.last16.map(({feeders},i) =>
        play(first[feeders.home-1], first[feeders.away-1], odds[settings[16+i]]));
      return [sum(first),sum(last16),...redraw(last16,settings.slice(24).map(key=>odds[key]))];
    }
    return {calculate, ties};
  }

  function mount(panel, field, ko) {
    const {draw,candidates} = field;
    const {calculate,ties} = create(draw,candidates);
    const ny = !ko && /^(ny|chichewa)$/i.test(new URLSearchParams(location.search).get('lang'));
    const tr = (k,e,n) => ko ? k : ny ? n : e;
    const pct = v => v < .00001 ? '&lt;0.001%' : (100*v).toFixed(v < .01 ? 3 : 2)+'%';
    const clubs = new Map([...field.clubs,...candidates].map(t=>[t.en,t]));
    const name = i => cupEsc(field.label(keys[i],clubs.get(keys[i])?.ko,ko).replace(/ FC$/, ''));
    const mine = keys.indexOf(field.mine?.en);
    const presets = {
      home:tr('홈 배정 반영','Drawn hosts','Malinga ndi maere'),
      early:tr('8강부터 중립','Neutral from QF','Pakati kuyambira 8'),
      neutral:tr('전 경기 중립','All neutral','Onse pakati')
    };
    const descriptions = {
      home:tr('32강·16강은 배정된 홈에서, 8강·4강은 홈 추첨, 결승은 중립으로 계산해요.',
        'Drawn hosts through the last 16, random hosts in the quarters and semis, neutral final.',
        'Kunyumba mpaka mu 16, maere mu 8 ndi 4, komaliza pa bwalo lapakati.'),
      early:tr('32강과 16강만 홈 이점을 적용해요.','Home advantage applies only in the first two rounds.','Kunyumba mu 32 ndi 16 mokha.'),
      neutral:tr('모든 팀에 홈 이점 없이 계산해요.','No home advantage in any round.','Palibe ubwino wa kunyumba.'),
      custom:tr('직접 선택한 구장을 반영했어요.','Using your venue choices.','Tikugwiritsa ntchito mabwalo amene mwasankha.')
    };
    const stages = ko ? ['16강','8강','4강','결승','우승'] : ny ? ['16','8','4','Fainali','Kupambana'] : ['Last 16','QF','SF','Final','Title'];
    const option = (v,t) => `<option value="${cupEsc(v)}">${t}</option>`;
    const pending = candidates.length === 2;
    const eastLabel = tr('동부 대표','Eastern qualifier','Woimira Kum’mawa');
    const neutral = tr('중립구장','Neutral ground','Bwalo lapakati');
    const host = t => tr(t+' 홈',t+' at home',t+' kunyumba');
    const locationSelect = (i,label,options) => `<label>${label}<select data-ground="${i}">${options.map(([v,t])=>option(v,t)).join('')}</select></label>`;
    const pair = (i,a,b) => locationSelect(i,`#${i%16+1} · ${a} vs ${b}`,
      [['home',host(a)],['neutral',neutral],['away',host(b)]]);
    const first = ties.map(([a,b],i) => pair(i,a.length>1 ? eastLabel : name(a[0]),name(b)));
    const winner = i => tr(i+'번 승자','Winner #'+i,'Wopambana #'+i);
    const next = draw.last16.map(({feeders},i)=>pair(16+i,winner(feeders.home),winner(feeders.away)));
    const late = stages.slice(1,4).map((stage,i) => locationSelect(i+24,stage,[
      ['random',tr('홈 추첨 · 각 50%','Random host · 50% each','Maere · 50% aliyense')],['neutral',neutral]
    ]));
    const venues = (title,rows) => `<details class="ft-round"><summary>${title}</summary><div class="ft-fields">${rows.join('')}</div></details>`;
    panel.innerHTML = `
      <div class="ft-heading"><h4>${tr('우승 확률 계산기','Title calculator','Mwayi wopambana chikho')}</h4>
        <small>${tr('32강 시작 전 · 2026.12.31 기준','Before R32 · 31 Dec 2026','Asanayambe 32 · 31 Dec 2026')}</small></div>
      <div class="ft-presets">${Object.entries(presets).map(([key,text])=>`<button type="button" data-preset="${key}">${text}</button>`).join('')}</div>
      <p data-assumption></p>
      <div class="ft-focus">
        <div class="ft-heading"><label>${tr('진출 확률','Team outlook','Mwayi wa timu')}<select data-club></select></label>
        <strong data-title-value aria-live="polite"></strong></div>
        <div data-stages></div>
      </div>
      <details class="ft-settings"><summary>${tr('경기별 구장 설정','Choose venues by match','Sankhani bwalo pa masewera')}</summary>
        <div class="ft-settings-body">
          ${pending ? `<label>${eastLabel}<select data-east>${option('mix',tr('두 후보 확률 반영','Weight both candidates','Mwayi wa onse'))}${candidates.map(t=>option(t.en,name(keys.indexOf(t.en)))).join('')}</select></label>` : ''}
          ${venues(tr('32강 16경기','Round of 32','Magulu 32'),first)}
          ${venues(tr('16강 8경기','Round of 16','Magulu 16'),next)}
          <div class="ft-fields">${late.join('')}</div>
          <button type="button" data-reset>${tr('기본값으로 초기화','Reset all choices','Bwererani poyamba')}</button>
        </div>
      </details>
      <div class="ft-heading"><h5>${tr('전 팀 우승 확률','Title chances by club','Mwayi wa timu iliyonse')}</h5>
        <small>${tr('선택 조건 순','Ranked by selection','Malinga ndi zomwe mwasankha')}</small></div>
      <div class="ft-table"></div>
      <button type="button" class="ft-more" aria-expanded="false"></button>
      ${pending ? `<p data-east-note></p>` : ''}
      <details class="ft-method"><summary>${tr('계산 기준과 한계','Method and limits','Momwe tawerengera')}</summary>
        <p>${tr('시작 전 전력으로 계산한 누적 확률이에요. 추첨상 홈과 실제 구장은 다를 수 있어요. 무승부는 승부차기 50%씩, 8강부터는 가능한 315개 대진을 같은 비중으로 반영했어요.',
          'These are cumulative pre-tournament estimates. A drawn host may play elsewhere. Shootouts are split 50/50. All 315 possible draws from the last eight have equal weight.',
          'Ndi chiyerekezo cha mpikisano usanayambe. Bwalo lingasinthe. Pa mapenati aliyense ali ndi 50%. Kuyambira mu 8, maere onse 315 ali ndi mwayi wofanana.')}</p>
        <p>${tr('1부 192경기, 2부 108경기, 북부 리그원 128경기, 남부 리그원 199경기와 과거 컵 13경기 등을 썼어요. 치주물루의 홈 실경기는 6경기예요. 지역팀 일부는 표본이 적고, 데자 사커 세인츠는 예선 2경기만 반영했어요.',
          'Inputs include 192 top-flight games, 108 in the NDL, 128 in the north, 199 in the south and 13 historic cup ties. Estimates are less certain for partial regional records, including six Chizumulu home games and two Soccer Saints qualifiers.',
          'Tagwiritsa ntchito masewera 192 a ligi yayikulu, 108 a NDL, 128 a kumpoto, 199 a kumwera ndi 13 a makapu. Zolemba zina ndi zochepa, kuphatikiza 6 akunyumba a Chizumulu ndi 2 a Soccer Saints.')}</p>
      </details>`;

    const find = s => panel.querySelector(s);
    const controls = [...panel.querySelectorAll('[data-ground]')];
    const east = find('[data-east]'), club = find('[data-club]'), more = find('.ft-more');
    let selected = mine, results, ranking, reference, qualifier, expanded = false;
    const candidate = i => qualifier==='mix' && candidates.some(t=>t.en===keys[i]);
    const teamLabel = i => name(i)+(candidate(i) ? ' *' : '');
    function showTeam() {
      find('[data-title-value]').innerHTML = stages[4]+' '+pct(results[4][selected]);
      find('[data-stages]').innerHTML = stages.slice(0,4).map((stage,k)=>
        `<span>${stage}<b>${pct(results[k][selected])}</b></span>`).join('');
    }
    function showTable() {
      const other = results===reference.home ? 'neutral' : 'home';
      const visible = expanded ? ranking : ranking.slice(0,5);
      find('.ft-table').innerHTML = `<table><thead><tr>
        <th scope="col">${tr('구단','Club','Timu')}</th><th scope="col">${tr('선택 조건','Selected','Zosankhidwa')}</th>
        <th scope="col">${presets[other]}</th></tr></thead><tbody>${visible.map((i,rank)=>
          `<tr${i===selected?' class="ft-current"':''}><th scope="row"><span>${rank+1}</span>${teamLabel(i)}</th>
            <td>${pct(results[4][i])}</td><td>${pct(reference[other][4][i])}</td></tr>`).join('')}</tbody></table>`;
      more.setAttribute('aria-expanded',String(expanded));
      more.textContent = expanded ? tr('상위 5팀만 보기','Show top five','Onani asanu okha') :
        tr('전 팀 우승 확률 보기','Show all clubs','Onani magulu onse');
    }
    function update() {
      const settings = controls.map(el=>el.value);
      const active = Object.keys(presets).find(k=>preset(k).every((v,i)=>v===settings[i])) || 'custom';
      if (!reference || qualifier!==east?.value) {
        qualifier = east?.value;
        reference = {home:calculate(preset('home'),qualifier),neutral:calculate(preset('neutral'),qualifier)};
        const available = keys.map((_,i)=>i).filter(i=>reference.home[0][i]>0);
        if (!available.includes(selected)) selected=mine;
        club.innerHTML = available.map(i=>option(i,teamLabel(i))).join('');
        club.value = String(selected);
        if (east) find('[data-east-note]').textContent = qualifier==='mix'
          ? tr('* 동부 한 자리의 두 후보는 본선 진출 가능성을 포함해요.','* The two Eastern candidates share one place. Odds include qualification.','* Magulu awiri a Kum’mawa akugawana malo amodzi.')
          : tr('선택한 동부 대표가 진출한 경우예요.','Assumes the selected Eastern team qualifies.','Timu ya Kum’mawa imene mwasankha yalowa mu 32.');
      }
      results = reference[active] || calculate(settings,qualifier);
      ranking = keys.map((_,i)=>i).filter(i=>results[0][i]>0).sort((a,b)=>results[4][b]-results[4][a]);
      panel.querySelectorAll('[data-preset]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.preset===active)));
      find('[data-assumption]').textContent = descriptions[active];
      showTeam();
      showTable();
    }
    function apply(key) {
      const values = preset(key);
      controls.forEach((el,i)=>{el.value=values[i];});
      update();
    }
    panel.querySelectorAll('[data-preset]').forEach(b=>{b.onclick=()=>apply(b.dataset.preset);});
    controls.forEach(el=>{el.onchange=update;});
    if (east) east.onchange=update;
    find('[data-reset]').onclick=()=>{if(east) east.value='mix'; selected=mine; club.value=String(mine); apply('home');};
    club.onchange=()=>{selected=Number(club.value); showTeam(); showTable();};
    more.onclick=()=>{expanded=!expanded; showTable();};
    apply('home');
  }

  window.utdFaTitle32 = {create,preset,mount,keys};
})();
