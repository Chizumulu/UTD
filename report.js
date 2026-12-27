// Shared by the deferred browser report and the offline publication runner.
(function () {
  'use strict';
  const version = 2;
  const mode = 'RULE_BASED';
  const block = (id, ko, en) => ({id, ko, en});
  const short = name => String(name || '').replace(/\s+FC$/i, '');
  function particle(word, closed, open) {
    const char = word.charCodeAt(word.length - 1);
    return word + (char >= 0xac00 && char <= 0xd7a3 && (char - 0xac00) % 28 ? closed : open);
  }
  const team = (row, ko) => short(ko ? row.nameKo || row.id : row.id);
  const ordinal = n => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ({1:'st', 2:'nd', 3:'rd'})[n % 10] || 'th');
  const normalized = s => s.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
  const validText = s => typeof s === 'string' && !!s.trim() && s.length <= 8192 && !/[\x00-\x1f\u202a-\u202e\u2066-\u2069]/.test(s);

  const clean=v=>typeof v==='string'?v.normalize('NFC').trim().replace(/\s+/g,' '):'';
  function verifiedGoals(text,total){
   if(!Number.isSafeInteger(total)||total<1||!clean(text))return [];
   const out=[],seen=new Set();
   for(const segment of text.split(/,(?![^()]*\))/)){
    const m=clean(segment).match(/^([^()]+?)(?:\s*\(([^()]+)\))?$/);
    if(!m)return [];
    const name=clean(m[1]),note=clean(m[2]),id=name.toLowerCase();
    if(!name||/^(없음|미상|미확인|미정|unknown|none|n\/a|[-–—])$/i.test(name)||seen.has(id))return [];
    if(note&&!/^(?:\d+\s*(?:골|goals?)|PK)(?:\s*[,/]\s*PK)?$/i.test(note))return [];
    const count=Number(note.match(/^(\d+)\s*(?:골|goals?)/i)?.[1]??1);
    if(!Number.isSafeInteger(count)||count<1)return [];
    seen.add(id);out.push({name,count});
   }
   // Ambiguous repeats and incomplete/over-counted records are never promoted.
   return out.reduce((n,g)=>n+g.count,0)===total?out:[];
  }

  function tableFigures(row, before) {
    if (!row?.played || !before?.played) return [];
    return [
      ...(row.rank === before.rank ? [] : [{kind:'rank',before:before.rank,after:row.rank}]),
      ...(row.pts === before.pts ? [] : [{kind:'points',before:before.pts,after:row.pts}])
    ];
  }
  function standings(row, other, before) {
    if (!row?.played) return [];
    const name = team(row, true), english = team(row, false);
    const out = [block('table-position',
      particle(name,'은','는') + ' ' + row.played + '경기에서 승점 ' + row.pts + '점을 얻어 ' + row.rank + '위다. 득실차는 ' + (row.gd > 0 ? '+' : '') + row.gd + '이다.',
      english + ' sit ' + ordinal(row.rank) + ' with ' + row.pts + ' points from ' + row.played + ' matches and a goal difference of ' + row.gd + '.')];
    if (before?.played && (before.rank !== row.rank || before.pts !== row.pts)) {
      out.push(block('table-movement',
        '직전 집계에서 ' + name + '의 순위는 ' + before.rank + '위, 승점은 ' + before.pts + '점이었다.',
        'At the previous update, ' + english + ' were ' + ordinal(before.rank) + ' with ' + before.pts + ' points.'));
    }
    if (other?.played && other.id !== row.id) {
      const rival = team(other, true), rivalEn = team(other, false);
      const gap = Math.abs(row.pts - other.pts), games = row.played - other.played;
      const korean = gap ? particle(name, '과', '와') + ' ' + rival + '의 승점 차는 ' + gap + '점이다.' : particle(name, '과', '와') + ' ' + particle(rival, '은', '는') + ' 승점이 같다.';
      const englishGap = gap ? gap + (gap === 1 ? ' point separates ' : ' points separate ') + english + ' and ' + rivalEn + '.' : english + ' and ' + rivalEn + ' are level on points.';
      out.push(block('table-gap',
        korean + (games ? ' ' + particle(name, '은', '는') + ' ' + rival + '보다 ' + Math.abs(games) + '경기 ' + (games < 0 ? '덜' : '더') + ' 치렀다.' : ''),
        englishGap + (games ? ' ' + english + ' have played ' + Math.abs(games) + (games < 0 ? ' fewer' : ' more') + (Math.abs(games) === 1 ? ' match.' : ' matches.') : '')));
    }
    return out;
  }

  function weeklyPlan({round, roundKo, roundEn, total, results, clubBye = false, subject, rival, prior, next, context = []}) {
    const complete = results.length === total;
    const clubResults = results.filter(r => r.club);
    const club = clubResults[0];
    const actual = results.filter(r => !r.forfeit);
    const administrative = results.length - actual.length;
    const label = complete ? '종합 리포트' : '중간 리포트';
    let angle = null;
    if (clubResults.length > 1) {
      angle = clubResults.every(r=>r.forfeit) ?
        ['치주물루 '+clubResults.length+'경기 몰수 처리',clubResults.length+' Chizumulu matches decided by forfeit'] :
        ['치주물루 '+clubResults.length+'경기 결과 반영',clubResults.length+' Chizumulu results confirmed'];
    } else if (club && !club.forfeit) {
      const [h,a] = club.score, ours = club.clubSide === 'away' ? a : h, theirs = club.clubSide === 'away' ? h : a;
      angle = ours > theirs ? ['치주물루, 승점 3점 추가','Chizumulu take three points'] :
        ours === theirs ? ['치주물루, 승점 1점 획득','Chizumulu pick up a point'] :
        ['치주물루, 승점 추가 실패','Chizumulu leave empty-handed'];
    } else if (club?.forfeit) {
      angle = ['치주물루전 몰수 처리','Chizumulu fixture decided by forfeit'];
    }
    const title = {
      ko:'NRFA 리그 원 ' + (roundKo || round + '라운드') + ' ' + label + (angle ? ' | ' + angle[0] : ''),
      en:'NRFA League One ' + (roundEn || 'round ' + round) + ' ' + (complete ? 'review' : 'progress report') + (angle ? ' | ' + angle[1] : '')
    };
    const subtitle = {
      ko:results.length + '/' + total + '경기 결과 확인',
      en:results.length + '/' + total + ' results confirmed'
    };
    const resultLine = (r, ko) => {
      const [h, a] = ko ? [r.homeKo, r.awayKo] : [r.home, r.away];
      const [hg, ag] = r.score;
      const w = hg >= ag ? h : a, l = hg >= ag ? a : h;
      const score = r.score.join('-'), win = hg >= ag ? score : [ag,hg].join('-');
      if (r.forfeit) return ko ? particle(w,'이','가') + ' ' + l + '전에서 ' + win + ' 승리를 거뒀다(몰수).' :
        w + ' were awarded a ' + win + ' forfeit win over ' + l + '.';
      if (hg === ag) return ko ? particle(h,'과','와') + ' ' + particle(a,'은','는') + ' ' + score + ' 무승부를 기록했다.' :
        h + ' and ' + a + ' drew ' + score + '.';
      return ko ? particle(w,'이','가') + ' ' + l + '전에서 ' + win + ' 승리를 거뒀다.' :
        w + ' beat ' + l + ' ' + win + '.';
    };
    const blocks = [];
    if (club) {
      if (clubResults.length > 1 && clubResults.every(r=>r.forfeit)) {
        const totalPoints=clubResults.reduce((n,r)=>{
          const [h,a]=r.score;
          return n+((r.clubSide==='away'?a>h:h>a)?3:0);
        },0);
        blocks.push(block('weekly-lead',
          '치주물루의 '+clubResults.length+'경기는 모두 몰수로 기록됐다. 두 팀의 대진에서 나온 공식 승점 중 치주물루 몫은 '+totalPoints+'점이다.',
          'All '+clubResults.length+' of Chizumulu’s results this round came by administrative ruling. They gained '+totalPoints+' points from those fixtures.'));
      } else {
        blocks.push(block('weekly-lead',resultLine(club,true),resultLine(club,false)));
      }
    }
    else if (clubBye) blocks.push(block('weekly-lead','치주물루는 이번 라운드에 휴식 차례를 맞았다.',
      'Chizumulu had a bye this round.'));
    const draws = actual.filter(r => r.score[0] === r.score[1]).length;
    const goals = actual.reduce((total,r) => total + r.score[0] + r.score[1],0);
    if (actual.length >= 2) blocks.push(block('weekly-summary',
      '그라운드에서 치른 ' + actual.length + '경기에서는 모두 ' + goals + '골이 나왔다. ' +
        (draws ? '무승부는 ' + draws + '경기였다.' : '모든 경기에서 승부가 갈렸다.'),
      'The ' + actual.length + ' matches played on the pitch produced ' + goals + ' goals. ' +
        (draws ? draws + (draws === 1 ? ' game ended level.' : ' games ended level.') : 'Every match had a winner.')));
    const position = standings(subject, rival, prior);
    blocks.push(...position);
    if (subject?.played && rival?.played && subject.pts < rival.pts && rival.pts - subject.pts <= 3) {
      blocks.push(block('weekly-pursuit',
        '승점 차는 한 경기로 닿을 수 있는 범위다. ' + team(subject,true) + '에 승점 3점이 더해지고 ' +
          team(rival,true) + '의 승점이 그대로라면 두 팀은 최소한 승점에서 어깨를 나란히 한다. 동률일 때는 득실차 등 리그 기준을 적용한다.',
        'The gap is within reach of one win. Three points for ' + team(subject,false) + ' with ' + team(rival,false) +
          ' standing still would bring the sides at least level on points. Goal difference and the league’s other tiebreaks would determine the order.'));
    }
    const scorers=results.flatMap(r=>r.stars||[]);
    if(scorers.length){
      blocks.push(block('weekly-scorers',
        '득점자 · '+scorers.map(g=>g.teamKo+' '+g.name+'('+g.count+'골)').join(', ')+'.',
        'The scoring records include '+scorers.map(g=>g.name+' ('+g.team+', '+g.count+(g.count===1?' goal)':' goals)')).join(', ')+'.'));
    }
    const others = results.filter(r => r !== club || (clubResults.length > 1 && clubResults.every(x=>x.forfeit)));
    for (let i = 0; i < others.length; i += 2) {
      const matches = others.slice(i, i + 2);
      blocks.push(block('weekly-results-' + i, matches.map(r => resultLine(r,true)).join(' '), matches.map(r => resultLine(r,false)).join(' ')));
    }
    if (administrative) blocks.push(block('weekly-administrative',
      '몰수 '+administrative+'경기는 순위에 반영했고, 실제 득점 집계에서는 제외했다.',
      'The official results include ' + administrative + (administrative === 1 ? ' forfeit.' : ' forfeits.') +
        ' The goals tally counts only matches played on the pitch.'));
    if (!complete) blocks.push(block('weekly-pending',
      '아직 확인되지 않은 결과는 ' + (total-results.length) + '경기다.',
      'Results are still outstanding for ' + (total-results.length) + (total-results.length === 1 ? ' fixture.' : ' fixtures.')));
    if (next) blocks.push(next);
    blocks.push(...context);
    return {title,subtitle,blocks,weekly:true};
  }

  // Both languages are emitted from the same identified blocks. An optional future
  // provider can propose only an ordering of already approved blocks, never prose.
  function write(plan, order = plan.blocks.map(x => x.id)) {
    const byId = new Map(plan.blocks.map(x => [x.id, x]));
    if (byId.size !== plan.blocks.length || !Array.isArray(order) || order.length !== byId.size ||
        new Set(order).size !== byId.size || order[0] !== plan.blocks[0]?.id || order.some(id => !byId.has(id))) return null;
    const selected = order.map(id => byId.get(id));
    if (!selected.length || selected.some(b => !validText(b.ko) || !validText(b.en))) return null;
    const paragraphs = [];
    const used = {ko:new Set(), en:new Set()};
    for (const b of selected) {
      const ko = normalized(b.ko), en = normalized(b.en);
      if (!ko || !en || used.ko.has(ko) || used.en.has(en)) continue;
      used.ko.add(ko);
      used.en.add(en);
      paragraphs.push(b);
    }
    const characters = paragraphs.reduce((sum,b)=>sum+b.ko.length,0);
    const length = plan.weekly ? 'weekly' : characters >= 1200 && paragraphs.length >= 8 ? 'long'
      : characters >= 600 && paragraphs.length >= 5 ? 'medium' : 'short';
    const cap = {short:4,medium:8,long:15,weekly:20}[length];
    const groups = paragraphs.map(b=>({...b}));
    // Combine adjacent evidence in shorter stories, retaining the lead and the
    // same facts and paragraph boundaries in both languages.
    while(groups.length>cap){
      const i=groups.slice(1,-1).reduce((best,b,j)=>
        b.ko.length+groups[j+2].ko.length<groups[best].ko.length+groups[best+1].ko.length?j+1:best,1);
      groups[i]={id:groups[i].id,ko:groups[i].ko+' '+groups[i+1].ko,en:groups[i].en+' '+groups[i+1].en};
      groups.splice(i+1,1);
    }
    const copy = {};
    for (const lang of ['ko', 'en']) {
      const title = plan.title[lang], subtitle = plan.subtitle[lang] || '';
      if (!validText(title) || (subtitle && !validText(subtitle))) return null;
      copy[lang] = {title, subtitle, paragraphs:groups.map(b => b[lang])};
    }
    // Short dispatches are scored against the facts available to them.
    const repeated = selected.length - paragraphs.length;
    const hasListLead = /^(?:등록된|Registered)\s/.test(copy.ko.paragraphs[0]) ||
      /^(?:등록된|Registered)\s/.test(copy.en.paragraphs[0]);
    const nearDuplicate = ['ko','en'].some(lang => {
      const lines = paragraphs.map(p => normalized(p[lang]));
      return lines.some((a,i) => a.length >= 35 && lines.slice(i+1).some(b => b.length >= 35 && (a.includes(b) || b.includes(a))));
    });
    const breakdown = {
      accuracy:30,
      naturalness:Math.max(0, 20 - 2 * repeated - (hasListLead ? 3 : 0)),
      structure:paragraphs.length > 1 ? 15 : 13,
      depth:15,
      variety:Math.max(0, 10 - 2 * repeated - (nearDuplicate ? 3 : 0)),
      headline:normalized(copy.ko.title) !== normalized(copy.ko.paragraphs[0] || '') &&
        normalized(copy.en.title) !== normalized(copy.en.paragraphs[0] || '') ? 5 : 1,
      readability:paragraphs.every(b => b.ko.length <= 400 && b.en.length <= 750) ? 5 : 3
    };
    return {...copy, paragraphs:groups, length, characters, breakdown,
      score:Object.values(breakdown).reduce((a, b) => a + b, 0)};
  }

  function compose(plan) {
    const first = write(plan);
    if (!first || first.score >= 90) return first;
    // Keep the lead and remove optional background. The same validator runs again.
    const compact = write({...plan, blocks:plan.blocks.filter((b, i) => i === 0 || b.required)});
    return compact?.score >= 90 ? compact : null;
  }

  const api = Object.freeze({version, mode, block, short, particle, verifiedGoals, standings, tableFigures, weeklyPlan, write, compose});
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else globalThis.ChitekoEditorial = api;
})();

// Deferred match reports and the existing next-match prediction panel.
const REPORT_MIN_MATCHES = 6;
function seedFromString(str) {
  let h = 1779033703 ^ str.length;
  for (let i = 0; i < str.length; i++) {
    h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  return h >>> 0;
}

function mulberry32(seed) {
  let a = seed;
  return function() {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ===== 한국어 기사체용 보조 함수 (조사 자동 선택, 팀명 약칭) =====
// 받침 유무에 따라 을/를, 은/는, 이/가, 와/과를 붙여 "치바비가", "칠룸바 배럭스를"처럼 자연스럽게 씁니다.
function koTrimFC(n) { return String(n || '').replace(/\s*FC$/i, '').trim(); }
function koShort(n) { return koTrimFC(n).split(' ')[0]; }
function koHasBatchim(str) {
  const s = String(str || '').trim();
  const c = s.charCodeAt(s.length - 1);
  return c >= 0xAC00 && c <= 0xD7A3 && (c - 0xAC00) % 28 !== 0;
}

function koWithJosa(n, withB, noB) { const t = koTrimFC(n); return t + (koHasBatchim(t) ? withB : noB); }
function koEulReul(n) { return koWithJosa(n, '을', '를'); }
function koEunNeun(n) { return koWithJosa(n, '은', '는'); }
function koIGa(n) { return koWithJosa(n, '이', '가'); }
function koWaGwa(n) { return koWithJosa(n, '과', '와'); }
// 시즌 기록(승/무/패, 득실) 집계: list = computeFormGuide().sequence 일부
function tallyRecord(list) {
  const r = { n: list.length, w: 0, d: 0, l: 0, gf: 0, ga: 0 };
  list.forEach(m => {
    if (m.result === 'W') r.w++; else if (m.result === 'D') r.d++; else r.l++;
    r.gf += m.myGoals; r.ga += m.oppGoals;
  });
  return r;
}

// pairs: [[ko, en], [ko, en], ...] 중 시드 기반으로 하나를 고릅니다.
function pickSentence(rng, pairs) {
  if (!pairs || !pairs.length) return { ko: '', en: '' };
  const idx = Math.floor(rng() * pairs.length);
  return { ko: pairs[idx][0], en: pairs[idx][1] };
}

function countPlayedMatchesInRound(roundKey) {
  return buildRoundMatches(roundKey).filter(m =>
    !m.isBye && typeof m.homeScore === 'number' && typeof m.awayScore === 'number'
  ).length;
}

function isReportReadyRound(roundKey) {
  const matches = buildRoundMatches(roundKey);
  // 부전승 주간은 우리 팀 경기가 없으므로, 다른 경기가 충분히(6경기 이상) 끝난 뒤에 만듭니다.
  const myBye = matches.find(m => m.isBye && isMyTeamName(m.teamEn, m.teamKo));
  if (myBye) return countPlayedMatchesInRound(roundKey) >= REPORT_MIN_MATCHES;
  // 그 외에는 우리 팀(치주물루) 경기에 스코어가 있으면 리포트를 만듭니다.
  // 연기됐던 경기가 다른 주차에서 먼저 치러지는 경우처럼, 라운드 전체가 6경기 미만으로만
  // 끝나 있어도 우리 경기 결과는 바로 보여줘야 하기 때문입니다.
  // (순위 스냅샷은 computeStandingsHistory가 부분 라운드도 이미 반영합니다.)
  const myMatch = findMyRoundMatch(matches);
  return !!(myMatch && typeof myMatch.homeScore === 'number' && typeof myMatch.awayScore === 'number');
}

// 리포트를 만들 수 있는(=6경기 이상 채워진) 라운드 중 가장 최신 라운드
function latestReportReadyRoundKey() {
  const keys = allRoundKeysIncludingScheduled();
  for (let i = keys.length - 1; i >= 0; i--) {
    if (isReportReadyRound(keys[i])) return keys[i];
  }
  return null;
}

// list(=computeFormGuide().sequence를 홈/원정 등으로 필터링한 배열)에서
// beforeWeekNum "이전"까지 이어지는 연속 기록(predicate 만족) 길이를 구합니다.
function findMyRoundMatch(matches) {
  const mine = matches.filter(m => !m.isBye &&
    (isMyTeamName(m.homeEn, m.homeKo) || isMyTeamName(m.awayEn, m.awayKo)));
  return mine.find(m => typeof m.homeScore === 'number' && typeof m.awayScore === 'number') || mine[0];
}

function reportTeamByNameEn(nameEn) {
  return leagueData.find(t => t.nameEn === nameEn) || null;
}

// 다른 팀(내 팀 바로 위/아래 순위) 결과가 이번 주 순위 싸움에 어떤 영향을 줬는지
function buildRivalWatch(afterSnap, beforeSnap) {
  const myRank = afterSnap?.ranks[REPORT_TEAM_EN];
  if (!myRank) return [];
  const points = afterSnap.points[REPORT_TEAM_EN];
  return Object.entries(afterSnap.ranks).filter(([,rank]) => Math.abs(rank-myRank) === 1)
    .map(([nameEn,rank]) => {
      const team = reportTeamByNameEn(nameEn);
      if (!team || !afterSnap.played[nameEn]) return null;
      const name = koTrimFC(team.nameKo), english = koTrimFC(team.nameEn);
      const gap = Math.abs(points-afterSnap.points[nameEn]);
      const oldGap = Math.abs((beforeSnap?.points[REPORT_TEAM_EN] ?? points)-(beforeSnap?.points[nameEn] ?? afterSnap.points[nameEn]));
      if (gap === oldGap) return null;
      const sign = gap < oldGap;
      return {isAbove:rank<myRank,gapAfter:gap,nameEn,nameKo:team.nameKo,sentence:{
        ko:koWaGwa(name) + '의 승점 차는 ' + oldGap + '점에서 ' + gap + '점으로 ' + (sign ? '좁아졌다.' : '벌어졌다.'),
        en:'The gap to ' + english + (sign ? ' narrowed' : ' widened') + ' from ' + oldGap + ' to ' + gap + ' points.'
      }};
    }).filter(Boolean);
}
function buildOtherFixturesParagraph(roundKey, rankSnapshot, excludeEns, hasScores, rng) {
  if (!rankSnapshot) return null;
  const matches = buildRoundMatches(roundKey).filter(m => !m.isBye &&
    !excludeEns.includes(m.homeEn) && !excludeEns.includes(m.awayEn));
  const notable = matches.filter(m => {
    const hr = rankSnapshot[m.homeEn], ar = rankSnapshot[m.awayEn];
    return (hr && hr <= 6) || (ar && ar <= 6);
  }).sort((a, b) => {
    const ra = Math.min(rankSnapshot[a.homeEn] || 99, rankSnapshot[a.awayEn] || 99);
    const rb = Math.min(rankSnapshot[b.homeEn] || 99, rankSnapshot[b.awayEn] || 99);
    return ra - rb;
  }).slice(0, 2);
  if (!notable.length) return null;

  const describe = (m) => {
    const homeName = isKorean ? m.homeKo : m.homeEn;
    const awayName = isKorean ? m.awayKo : m.awayEn;
    if (hasScores && typeof m.homeScore === 'number' && typeof m.awayScore === 'number') {
      return isKorean
        ? `${homeName} ${m.homeScore}-${m.awayScore} ${awayName}`
        : `${homeName} ${m.homeScore}-${m.awayScore} ${awayName}`;
    }
    return isKorean ? `${homeName} vs ${awayName}` : `${homeName} vs ${awayName}`;
  };

  const detailTxt = notable.map(describe).join(isKorean ? ', ' : ', ');

  if (hasScores) {
    return pickSentence(rng, [
      [`같은 주차에서는 ${detailTxt} 등의 결과가 나오며 상위권 팀들의 희비가 엇갈렸다.`,
       `Elsewhere in the round, ${detailTxt} added another twist to the picture at the top of the table.`]
    ]);
  }
  return pickSentence(rng, [
    [`같은 주차에서는 ${detailTxt} 경기가 열리는 가운데, 어느 쪽이 승점을 잃더라도 상위권 순위 경쟁에 변수가 될 수 있다.`,
     `Elsewhere that round, ${detailTxt} is also being played, so results across the board could reshape the top of the table.`]
  ]);
}

// 승격/강등 판도에서 이번 경기가 갖는 의미 (1위=승격권, 하위 2팀=강등권 가정)
function buildStakesParagraph(rankSnapshot, myRank, oppRank, totalTeams, rng, isPrediction) {
  if (!rankSnapshot || myRank == null) return null;
  const relegationCut = totalTeams - 2;
  if (myRank === 1 || oppRank === 1) {
    return pickSentence(rng, isPrediction ? [
      [`두 팀 중 한쪽은 리그 선두(승격권) 자리를 놓고 다투는 만큼, 이번 경기는 사실상 승격 경쟁의 분수령이 될 수 있다.`,
       `With top spot — the sole promotion place — on the line for one of these sides, this fixture could prove pivotal in the promotion race.`],
      [`선두 자리가 걸린 경기인 만큼, 승리하는 쪽이 승격 경쟁에서 한 발 더 앞서 나갈 수 있다.`,
       `With the league's top spot at stake, whoever wins here takes a real step forward in the promotion race.`]
    ] : [
      [`이번 결과는 리그 선두(승격권) 다툼에도 곧바로 영향을 미쳤다.`,
       `The result had an immediate knock-on effect at the top of the table, where the single promotion spot is being contested.`]
    ]);
  }
  if (myRank <= 3 && oppRank <= 3) {
    return pickSentence(rng, isPrediction ? [
      [`두 팀 모두 상위권에 자리한 만큼, 이번 경기는 승격 경쟁의 향방을 가를 수 있는 중요한 맞대결이다.`,
       `With both sides sitting near the top of the table, this is a heavyweight clash that could shape the promotion race.`],
      [`상위권끼리의 맞대결인 만큼, 승점 차를 좁히느냐 벌리느냐가 이번 경기 하나로 갈릴 수 있다.`,
       `As a top-of-the-table meeting, this single result could either close the gap or stretch it further apart.`]
    ] : [
      [`상위권 팀 간의 맞대결이었던 만큼, 이번 결과는 승격 경쟁 구도에 곧바로 영향을 미쳤다.`,
       `As a clash between two sides near the top, the result carried real weight for the promotion picture.`]
    ]);
  }
  if (myRank >= relegationCut || oppRank >= relegationCut) {
    return pickSentence(rng, isPrediction ? [
      [`한쪽 팀이 강등권에 걸쳐 있는 만큼, 이번 경기는 잔류를 위한 승점 확보 차원에서도 중요하다.`,
       `With one side sitting in the relegation zone, this match matters just as much for survival as for the table above.`],
      [`강등권과 맞닿은 순위인 만큼, 이번 경기 결과 하나로도 잔류 판도가 크게 흔들릴 수 있다.`,
       `With the relegation zone within touching distance, this single result could swing the survival picture significantly.`]
    ] : [
      [`강등권 경쟁이 걸린 팀이 포함된 경기였던 만큼, 이번 결과는 잔류 싸움에도 영향을 줬다.`,
       `With relegation-threatened opposition involved, the result also had implications at the bottom of the table.`]
    ]);
  }
  return null;
}

// 리그 1위(승격권)와의 승점 차이 문장 (내가 1위면 선두 자리를 강조)
function buildLeaderGapParagraph(myRank, myPts, rng, isPrediction) {
  if (myRank == null) return null;
  const leader = getRankedTeams('all')[0];
  if (!leader) return null;
  if (myRank === 1) {
    return pickSentence(rng, [
      [`현재 승점 ${myPts}점으로 리그 선두(승격권) 자리를 지키고 있다.`,
       `Chizumulu currently top the table on ${myPts} points, holding the sole promotion spot.`]
    ]);
  }
  const gap = leader.pts - myPts;
  return pickSentence(rng, [
    [`선두 ${koWaGwa(koShort(leader.nameKo))}의 승점 차는 ${gap}점이다.`,
     `The gap to league leaders ${leader.nameEn} stands at ${gap} point${gap === 1 ? '' : 's'}.`],
    [isPrediction ? `선두 ${koWaGwa(koShort(leader.nameKo))}는 승점 ${gap}점 차이로, 이번 경기 결과에 따라 격차가 좁혀지거나 더 벌어질 수 있다.` : `이번 결과로 선두 ${koWaGwa(koShort(leader.nameKo))}의 승점 차는 ${gap}점이 되었다.`,
     `Chizumulu trail leaders ${leader.nameEn} by ${gap} point${gap === 1 ? '' : 's'} — a gap that could shrink or grow depending on how this one goes.`]
  ]);
}

// 선두와의 승점 차를 "남은 경기 최대 승점" 산술로 풀어주는 문장 (선두가 아닐 때만)
function buildTopScorerParagraph(teamAEn, teamAKo, teamBEn, teamBKo, rng) {
  if (typeof topScorersData === 'undefined') return null;
  const topOf = (teamEn) => topScorersData.filter(p => p.teamEn === teamEn).sort((a, b) => b.goals - a.goals)[0] || null;
  const a = topOf(teamAEn);
  const b = topOf(teamBEn);
  if (!a && !b) return null;
  const aName = isKorean ? teamAKo : teamAEn;
  const bName = isKorean ? teamBKo : teamBEn;
  if (a && b) {
    return pickSentence(rng, [
    [`두 팀의 최다 득점자는 ${aName}의 ${isKorean ? a.nameKo : a.nameEn}(${a.goals}골), ${bName}의 ${isKorean ? b.nameKo : b.nameEn}(${b.goals}골)이다.`,
       `${aName}\u2019s top scorer is ${isKorean ? a.nameKo : a.nameEn} with ${a.goals} goals, while ${isKorean ? b.nameKo : b.nameEn} leads the line for ${bName} with ${b.goals}.`]
    ]);
  }
  const only = a || b;
  const onlyTeamName = a ? aName : bName;
  return pickSentence(rng, [
    [`${onlyTeamName}에서는 ${only.goals}골을 넣은 ${isKorean ? only.nameKo : only.nameEn}가 공격을 이끌고 있다.`,
     `${isKorean ? only.nameKo : only.nameEn} leads the way for ${onlyTeamName} with ${only.goals} goals this season.`]
  ]);
}

// 경기당 득점/실점 평균 비교 문장
function buildGoalAverageParagraph(myTeam, oppTeam, rng) {
  if (!myTeam || !oppTeam || !myTeam.played || !oppTeam.played) return null;
  const myGF = (myTeam.goalsFor / myTeam.played).toFixed(1);
  const myGA = (myTeam.goalsAgainst / myTeam.played).toFixed(1);
  const oppGF = (oppTeam.goalsFor / oppTeam.played).toFixed(1);
  const oppGA = (oppTeam.goalsAgainst / oppTeam.played).toFixed(1);
  const oppName = isKorean ? oppTeam.nameKo : oppTeam.nameEn;
  return pickSentence(rng, [
    [`치주물루는 경기당 평균 ${myGF}득점 ${myGA}실점을 기록 중이며, ${oppName}는 경기당 평균 ${oppGF}득점 ${oppGA}실점을 기록하고 있다.`,
     `Chizumulu are averaging ${myGF} goals scored and ${myGA} conceded per game, compared with ${oppGF} scored and ${oppGA} conceded for ${oppName}.`],
    [`${Number(myGA) < Number(oppGA) ? '치주물루' : oppName}의 수비와 ${Number(myGF) > Number(oppGF) ? '치주물루' : oppName}의 공격이 맞서는 경기로, 경기당 득점은 ${myGF} 대 ${oppGF}, 실점은 ${myGA} 대 ${oppGA}이다.`,
     `It also shapes up as a clash between attack and defense — ${myGF} vs ${oppGF} goals scored per game, and ${myGA} vs ${oppGA} conceded, for Chizumulu and ${oppName} respectively.`]
  ]);
}

// 경기 연기 등으로 다른 팀보다 소화한 경기 수가 적을 때("미소화 경기"),
// 실제 경기 없이도 순위가 오르내릴 수 있다는 맥락을 짚어주는 문장입니다.
function buildGamesInHandParagraph(myTeam, rng, isPrediction) {
  if (!myTeam || typeof myTeam.played !== 'number') return null;
  const ranked = getRankedTeams('all');
  if (!ranked.length) return null;
  const maxPlayed = Math.max(...ranked.map(t => t.played || 0));
  const gamesInHand = maxPlayed - myTeam.played;
  if (gamesInHand <= 0) return null;
  return pickSentence(rng, isPrediction ? [
    [`경기 연기가 이어지며 치주물루는 다른 팀들보다 ${gamesInHand}경기를 덜 치른 상태다. 이번 경기 결과와 별개로, 다른 팀들이 밀린 경기를 소화하는 과정에서 순위가 오르내릴 가능성이 있다.`,
     `With ${gamesInHand} game${gamesInHand === 1 ? '' : 's'} in hand still to play, Chizumulu's position could shift up or down purely on the back of other results, regardless of how this one goes.`],
    [`잇단 일정 연기로 미소화 경기(${gamesInHand}경기)를 남겨두고 있어, 실제 경기 없이도 순위표상 위치가 흔들릴 수 있는 상황이다.`,
     `A backlog of ${gamesInHand} postponed fixture${gamesInHand === 1 ? '' : 's'} means the table position can move even without Chizumulu kicking a ball.`]
  ] : [
    [`이번 결과가 나온 시점에도 치주물루는 여전히 다른 팀들보다 ${gamesInHand}경기를 덜 치른 상태라, 향후 이월 경기 결과에 따라 순위가 다시 조정될 수 있다.`,
     `Even after this result, Chizumulu still have ${gamesInHand} game${gamesInHand === 1 ? '' : 's'} in hand, so the table could still shift once those fixtures are played out.`]
  ]);
}

function reportStandings(fixtures) {
  const rows = new Map(leagueData.map(t => [t.nameEn, {
    nameEn:t.nameEn,nameKo:t.nameKo,pts:0,gf:0,ga:0,played:0
  }]));
  for (const match of fixtures) {
    const home = rows.get(match.homeEn), away = rows.get(match.awayEn);
    if (!home || !away) continue;
    home.played++;
    away.played++;
    home.gf += match.homeScore;
    home.ga += match.awayScore;
    away.gf += match.awayScore;
    away.ga += match.homeScore;
    if (match.homeScore > match.awayScore) home.pts += 3;
    else if (match.homeScore < match.awayScore) away.pts += 3;
    else { home.pts++; away.pts++; }
  }
  return rankByTiebreakers([...rows.values()], fixtures, {
    id:r => r.nameEn,pts:r => r.pts,gf:r => r.gf,ga:r => r.ga
  }).map((r,i) => ({...r,id:r.nameEn,rank:i+1,gd:r.gf-r.ga}));
}

function buildRoundResultReport(roundKey) {
  if (!roundKey || !globalThis.ChitekoEditorial) return null;
  const editorial = globalThis.ChitekoEditorial;
  const weekNum = Number(roundKey.slice(5));
  const matches = buildRoundMatches(roundKey);
  const official = collectPlayedMatches();
  const counted = official.filter(m => m.roundKey === roundKey);
  const dates = counted.map(m => m.kickoffDate || '').filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort();
  const roundEnd = dates.at(-1), roundStart = dates[0];
  const tableAt = date => date ? official.filter(m => /^\d{4}-\d{2}-\d{2}$/.test(m.kickoffDate || '') && m.kickoffDate <= date) : [];
  // Date cut-offs exclude later matches even when a postponed fixture was
  // originally listed in an earlier round. Undated historical results remain
  // visible in their own round, with the historical table omitted if incomplete.
  const eligible = tableAt(roundEnd);
  const tableComplete = counted.length === dates.length && !official.some(m =>
    Number(m.roundKey.slice(5)) <= weekNum && !/^\d{4}-\d{2}-\d{2}$/.test(m.kickoffDate || ''));
  const after = tableComplete ? reportStandings(eligible) : [];
  const before = tableComplete ? reportStandings(eligible.filter(m => m.kickoffDate < roundStart)) : [];
  const subject = after.find(r => r.id === REPORT_TEAM_EN), prior = before.find(r => r.id === REPORT_TEAM_EN);
  const rival = subject ? after[subject.rank === 1 ? 1 : subject.rank - 2] : null;
  const myBye = matches.some(m => m.isBye && isMyTeamName(m.teamEn,m.teamKo));
  const myMatch = counted.find(m => m.homeEn === REPORT_TEAM_EN || m.awayEn === REPORT_TEAM_EN);
  if (!myBye && !myMatch) return null;
  const results = counted.map(m => {
    const club = m.homeEn===REPORT_TEAM_EN || m.awayEn===REPORT_TEAM_EN;
    const clubSide = m.homeEn===REPORT_TEAM_EN ? 'home' : 'away';
    const side = clubSide==='home'?'Home':'Away';
    const raw = matches.find(x=>x.fixtureId===m.fixtureId);
    const stars = club&&!m.forfeit?editorial.verifiedGoals(raw?.['scorers'+side] || m['scorers'+side],
      m[clubSide+'Score']).map(g=>({...g,team:editorial.short(REPORT_TEAM_EN),teamKo:editorial.short(REPORT_TEAM_KO)})):[];
    return {home:editorial.short(m.homeEn),away:editorial.short(m.awayEn),
      homeKo:editorial.short(m.homeKo),awayKo:editorial.short(m.awayKo),
      score:[m.homeScore,m.awayScore],club,clubSide,forfeit:!!m.forfeit,stars};
  });
  const report = editorial.compose(editorial.weeklyPlan({
    roundKo:typeof weekLabelKo === 'function' ? weekLabelKo(weekNum) : null,
    roundEn:typeof weekLabelEn === 'function' ? weekLabelEn(weekNum) : null,
    round:weekNum, total:matches.filter(m => !m.isBye && !m.movedToWeek).length,
    results,clubBye:myBye,subject,rival,prior
  }));
  if (!report) return null;
  const formSnapshot = rows => ({
    ranks:Object.fromEntries(rows.map(r=>[r.id,r.rank])),
    points:Object.fromEntries(rows.map(r=>[r.id,r.pts])),
    played:Object.fromEntries(rows.map(r=>[r.id,r.played]))
  });
  const afterSnap = tableComplete ? formSnapshot(after) : null;
  const beforeSnap = tableComplete ? formSnapshot(before) : null;
  const isHome = myMatch?.homeEn === REPORT_TEAM_EN;
  const myGoals = isHome ? myMatch?.homeScore : myMatch?.awayScore;
  const oppGoals = isHome ? myMatch?.awayScore : myMatch?.homeScore;
  return {
    roundKey,weekNum,isBye:myBye,isHome,myGoals,oppGoals,
    // Snapshot as of this round, including double fixtures and partial reports.
    clubResults:results.filter(r => r.club), resultsCount:results.length,
    pendingCount:Math.max(0,matches.filter(m => !m.isBye && !m.movedToWeek).length-results.length),
    rivalGap:subject?.played && rival?.played ? {nameKo:rival.nameKo,nameEn:rival.id,
      points:Math.abs(subject.pts-rival.pts),played:subject.played-rival.played} : null,
    oppKo:isHome ? myMatch?.awayKo : myMatch?.homeKo,
    oppEn:isHome ? myMatch?.awayEn : myMatch?.homeEn,
    result:myGoals > oppGoals ? 'W' : myGoals < oppGoals ? 'L' : 'D',
    rankAfter:subject?.rank ?? null,rankBefore:prior?.rank ?? null,ptsAfter:subject?.pts ?? null,ptsBefore:prior?.pts ?? null,
    headline:{ko:report.ko.title,en:report.en.title},
    paragraphs:report.paragraphs.map(p=>({ko:escapeHtml(p.ko),en:escapeHtml(p.en)})),
    rivalWatch:buildRivalWatch(afterSnap,beforeSnap)
  };
}

// ===================================================================
// ===== 다음 주차 예측 리포트 (AI 자동 생성 리포트) =====
// 결과 리포트 오른쪽(PC 기준)에 나란히 표시되는 카드입니다.
// 아직 열리지 않은 우리 팀(치주물루)의 다음 예정 경기를 computeNextMatchPreview로
// 찾아서, 이미 다른 화면(경기 비교 모달)에서 쓰던 predictSingleMatch +
// aiPredictionBlockHtml(포아송 모델 기반) 그대로 재사용해 예측 내용을 채웁니다.
// ===================================================================
function buildRoundPredictionReport() {
  if (typeof computeNextMatchPreview !== 'function') return null;
  const preview = computeNextMatchPreview(REPORT_TEAM_EN, REPORT_TEAM_KO);
  if (!preview) return null;
  const weekNum = parseInt(preview.roundKey.replace('round', ''), 10);

  if (preview.isBye) {
    return { isBye: true, weekNum, roundKey: preview.roundKey };
  }

  const isHome = preview.homeAway === 'H';
  return {
    isBye: false,
    weekNum,
    roundKey: preview.roundKey,
    homeEn: isHome ? REPORT_TEAM_EN : preview.oppEn,
    homeKo: isHome ? REPORT_TEAM_KO : preview.oppKo,
    awayEn: isHome ? preview.oppEn : REPORT_TEAM_EN,
    awayKo: isHome ? preview.oppKo : REPORT_TEAM_KO,
    oppEn: preview.oppEn,
    oppKo: preview.oppKo,
    homeAway: preview.homeAway,
    kickoffDate: preview.kickoffDate,
    kickoffTime: preview.kickoffTime
  };
}

// ===== 이번 라운드의 "함께 주목할 경기" =====
// 치주물루 순위/승점 바로 위·아래 팀이 같은 라운드에 치르는 경기를 찾아,
// 그 경기 결과가 우리 순위·승점 경쟁에 어떤 영향을 줄 수 있는지와 함께
// AI 예측(aiPredictionBlockHtml)을 그대로 붙여줍니다.
function findWatchFixture(pred) {
  const ranked = getRankedTeams('all');
  const orderedEns = ranked.map(t => t.nameEn);
  const myIdx = orderedEns.indexOf(REPORT_TEAM_EN);
  if (myIdx === -1) return null;

  const rivalInfos = [
    orderedEns[myIdx - 1] ? { nameEn: orderedEns[myIdx - 1], isAbove: true } : null,
    orderedEns[myIdx + 1] ? { nameEn: orderedEns[myIdx + 1], isAbove: false } : null
  ].filter(Boolean);

  const matches = buildRoundMatches(pred.roundKey).filter(m => !m.isBye &&
    m.homeEn !== REPORT_TEAM_EN && m.awayEn !== REPORT_TEAM_EN);

  // 승점(pts)은 getRankedTeams가 계산해서 돌려주는 값에만 들어 있으므로 거기서 찾습니다.
  const rankedAll = getRankedTeams('all');
  for (const rival of rivalInfos) {
    const match = matches.find(m => m.homeEn === rival.nameEn || m.awayEn === rival.nameEn);
    if (match) {
      const rivalTeam = rankedAll.find(t => t.nameEn === rival.nameEn) || null;
      const myTeam = rankedAll.find(t => t.nameEn === REPORT_TEAM_EN) || null;
      const gap = rivalTeam && myTeam ? Math.abs((rivalTeam.pts || 0) - (myTeam.pts || 0)) : null;
      return { match, isAbove: rival.isAbove, rivalNameKo: rivalTeam ? rivalTeam.nameKo : rival.nameEn, rivalNameEn: rival.nameEn, gap, points: myTeam?.pts, gamesApart: myTeam && rivalTeam ? myTeam.played - rivalTeam.played : 0 };
    }
  }
  return null;
}

// 예측 리포트의 "AI 예측" 블록 아래에 붙는 서술형 문단.
// 결과 리포트(buildRoundResultReport)와 같은 문장 뱅크 조합 방식이며,
// 라운드+용도를 시드로 써서 새로고침해도 같은 문장 조합이 나오도록 합니다.
function buildPredictionReportNarrative(pred, home, away) {
  const rng = mulberry32(seedFromString(pred.roundKey + ':predict-narrative'));
  const paragraphs = [];

  const myIsHome = pred.homeAway === 'H';
  const mySnap = myIsHome ? home : away;
  const oppSnap = myIsHome ? away : home;
  const oppName = isKorean ? pred.oppKo : pred.oppEn;
  const oppNameShort = oppName.split(' ')[0];

  // ---- 순위/승점 비교 ----
  if (mySnap.rank != null && oppSnap.rank != null) {
    const rankDiff = oppSnap.rank - mySnap.rank; // 양수면 내가 더 위 순위
    const ptsDiff = Math.abs((mySnap.team.pts || 0) - (oppSnap.team.pts || 0));
    if (rankDiff > 0) {
      paragraphs.push(pickSentence(rng, [
        [`현재 치주물루는 ${mySnap.rank}위로 ${oppNameShort}(${oppSnap.rank}위)보다 앞서 있으며, 승점 차는 ${ptsDiff}점이다.`,
         `Chizumulu currently sit ${ordinalEn(mySnap.rank)}, above ${oppNameShort} (${ordinalEn(oppSnap.rank)}) by ${ptsDiff} point${ptsDiff === 1 ? '' : 's'}.`]
      ]));
    } else if (rankDiff < 0) {
      paragraphs.push(pickSentence(rng, [
        [`상대 ${koIGa(oppNameShort)} ${oppSnap.rank}위로 치주물루(${mySnap.rank}위)보다 앞서 있는 만큼 순위표상으로는 쉽지 않은 상대이며, 승점 차는 ${ptsDiff}점이다.`,
         `${oppNameShort} sit above Chizumulu in the table (${ordinalEn(oppSnap.rank)} vs ${ordinalEn(mySnap.rank)}), making this a tough test on paper — the gap is ${ptsDiff} point${ptsDiff === 1 ? '' : 's'}.`]
      ]));
    } else {
      paragraphs.push(pickSentence(rng, [
        [`두 팀이 나란히 ${mySnap.rank}위에 자리해 있어, 이번 경기 결과에 따라 순위 변동이 생길 수 있다.`,
         `Both sides are level in the table at ${ordinalEn(mySnap.rank)}, so this result could shuffle the standings either way.`]
      ]));
    }
  }

  // ---- 상대팀 시즌 성적 + 홈/원정 기록 ----
  const oppT = oppSnap.team;
  if (oppT && oppT.played) {
    const oW = oppT.won || 0, oD = oppT.drawn || 0, oL = oppT.played - oW - oD;
    const oRecent = oppSnap.form && oppSnap.form.recentForm ? oppSnap.form.recentForm : [];
    const oR = tallyRecord(oRecent);
    paragraphs.push({
      ko: `상대 ${koEunNeun(oppNameShort)} 이번 시즌 ${oppT.played}경기에서 ${oW}승 ${oD}무 ${oL}패, ${oppT.goalsFor}득점 ${oppT.goalsAgainst}실점, 승점 ${oppT.pts}점으로 ${oppSnap.rank}위에 올라 있다.${oR.n >= 3 ? ` 최근 ${oR.n}경기 성적은 ${oR.w}승 ${oR.d}무 ${oR.l}패다.` : ''}`,
      en: `${oppNameShort} sit ${ordinalEn(oppSnap.rank)} on ${oppT.pts} points (W${oW} D${oD} L${oL}, ${oppT.goalsFor} scored, ${oppT.goalsAgainst} conceded in ${oppT.played} games).${oR.n >= 3 ? ` Their last ${oR.n}: W${oR.w} D${oR.d} L${oR.l}.` : ''}`
    });
  }
  const mySeqAll = (mySnap.form && mySnap.form.sequence) || [];
  const oppSeqAll = (oppSnap.form && oppSnap.form.sequence) || [];
  const myVenue = tallyRecord(mySeqAll.filter(m => m.homeAway === (myIsHome ? 'H' : 'A')));
  const oppVenue = tallyRecord(oppSeqAll.filter(m => m.homeAway === (myIsHome ? 'A' : 'H')));
  if (myVenue.n >= 2) {
    const vKo = myIsHome ? '홈' : '원정';
    const ovKo = myIsHome ? '원정' : '홈';
    const vEn = myIsHome ? 'home' : 'away';
    const ovEn = myIsHome ? 'away' : 'home';
    paragraphs.push({
      ko: `치주물루는 이번 시즌 ${vKo}에서 ${myVenue.w}승 ${myVenue.d}무 ${myVenue.l}패(${myVenue.gf}득점 ${myVenue.ga}실점)를 기록 중이며,${oppVenue.n >= 2 ? ` ${oppNameShort} 역시 ${ovKo}에서 ${oppVenue.w}승 ${oppVenue.d}무 ${oppVenue.l}패에 머물러 있다.` : ' 이번 경기에서 그 흐름을 이어갈 수 있을지가 관건이다.'}`,
      en: `Chizumulu's ${vEn} record this season is W${myVenue.w} D${myVenue.d} L${myVenue.l} (${myVenue.gf} scored, ${myVenue.ga} conceded)${oppVenue.n >= 2 ? `, while ${oppNameShort} are W${oppVenue.w} D${oppVenue.d} L${oppVenue.l} on their ${ovEn} travels.`.replace('on their away travels', 'away from home').replace('on their home travels', 'at home') : '.'}`
    });
  }

  // ---- 최근 폼 비교 ----
  const myStreakTxt = mySnap.form && mySnap.form.recentForm && mySnap.form.recentForm.length
    ? mySnap.form.recentForm.map(m => m.result).join('')
    : null;
  if (myStreakTxt) {
    if (mySnap.form.currentWinStreak >= 2) {
      paragraphs.push(pickSentence(rng, [
        [`최근 ${mySnap.form.currentWinStreak}연승으로 상승세를 타고 있어 이번 경기도 기세를 이어갈지 주목된다.`,
         `Chizumulu head into this one on a ${mySnap.form.currentWinStreak}-game winning streak, looking to keep the momentum going.`],
        [`${mySnap.form.currentWinStreak}연승 행진 중인 만큼, 이 기세를 원정길에서도 이어갈 수 있을지가 관전 포인트다.`,
         `On the back of ${mySnap.form.currentWinStreak} straight wins, the question is whether that momentum can carry over into this fixture.`]
      ]));
    } else if (mySnap.form.currentUnbeatenStreak >= 3) {
      paragraphs.push(pickSentence(rng, [
        [`최근 ${mySnap.form.currentUnbeatenStreak}경기 무패 행진 중이라 자신감 있게 이번 경기를 준비할 수 있다.`,
         `An unbeaten run of ${mySnap.form.currentUnbeatenStreak} games has Chizumulu heading in with confidence.`]
      ]));
    } else {
      const recentResults = mySnap.form.recentForm.map(m => m.result);
      const recentLosses = recentResults.filter(r => r === 'L').length;
      // 승-패를 번갈아 반복하는 이른바 '퐁당퐁당' 흐름 감지 (최근 4경기 이상, 연속된 두 결과가 한 번도 같지 않은 경우)
      const isAlternating = recentResults.length >= 4 &&
        recentResults.slice(-4).every((r, i, arr) => i === 0 || r !== arr[i - 1]);
      if (isAlternating) {
        paragraphs.push(pickSentence(rng, [
          [`승-패를 번갈아 반복하는 이른바 '퐁당퐁당' 흐름이 이어지고 있어, 다음 결과를 쉽게 예측하기 어려운 상황이다.`,
           `Chizumulu have been stuck in a win-lose-win-lose pattern lately, making the next result tough to call.`],
          [`최근 결과가 승패를 오가며 들쭉날쭉한 흐름을 보이고 있어, 이번 경기에서 연속성을 만드는 것이 과제다.`,
           `Results have swung back and forth recently, so building any real consistency is the priority heading into this one.`]
        ]));
      } else if (recentLosses >= 3) {
        paragraphs.push(pickSentence(rng, [
          [`최근 경기 결과가 좋지 않았던 만큼, 이번 경기에서 흐름을 바꿔야 한다.`,
           `Recent results haven\u2019t gone Chizumulu\u2019s way, so this is a chance to turn things around.`],
          [`최근 흐름이 좋지 않은 가운데 맞이하는 경기라, 반등의 계기가 절실하다.`,
           `Chizumulu arrive in poor recent form and badly need a result to arrest the slide.`]
        ]));
      }
    }

  }

  // ---- 상대 전적(이번 시즌) ----
  const h2h = (typeof computeTeamSeasonH2H === 'function')
    ? computeTeamSeasonH2H(REPORT_TEAM_EN, REPORT_TEAM_KO, pred.oppEn, pred.oppKo)
    : null;
  if (h2h) {
    const myScore = h2h.aIsHome ? h2h.aScore : h2h.bScore;
    const oppScore = h2h.aIsHome ? h2h.bScore : h2h.aScore;
    const h2hResult = myScore > oppScore ? 'W' : (myScore < oppScore ? 'L' : 'D');
    const weekLbl = isKorean ? `${wkKo(h2h.weekNum)}` : `${wkEn(h2h.weekNum, 'Round', ' ')}`;
    if (h2hResult === 'W') {
      paragraphs.push(pickSentence(rng, [
        [`이번 시즌 ${weekLbl} 맞대결에서 ${myScore}-${oppScore}로 승리했던 만큼, 상대전적에서는 앞서 있다.`,
         `Chizumulu won the earlier meeting this season ${myScore}-${oppScore} (${weekLbl}), giving them the edge in this rivalry.`]
      ]));
    } else if (h2hResult === 'L') {
      paragraphs.push(pickSentence(rng, [
        [`이번 시즌 ${weekLbl} 맞대결에서는 ${oppScore}-${myScore}로 패했던 만큼, 이번엔 설욕이 필요하다.`,
         `${oppNameShort} won the earlier meeting this season ${oppScore}-${myScore} (${weekLbl}) — Chizumulu will be looking for revenge.`]
      ]));
    } else {
      paragraphs.push(pickSentence(rng, [
        [`이번 시즌 ${weekLbl} 맞대결은 ${myScore}-${oppScore} 무승부로 끝났다.`,
         `The earlier meeting this season (${weekLbl}) finished level, ${myScore}-${oppScore}.`]
      ]));
    }
  } else {
    paragraphs.push(pickSentence(rng, [
      [`이번 시즌 두 팀의 첫 맞대결이다.`,
       `This will be the first meeting between the two sides this season.`]
    ]));
  }

  // ---- 리그 판도(선두 격차), 득점 스탯, 시즌 최다 득점자 비교 ----
  const leaderGapPara = buildLeaderGapParagraph(mySnap.rank, mySnap.team ? mySnap.team.pts : null, rng, true);
  if (leaderGapPara) paragraphs.push(leaderGapPara);
  const goalAvgPara = buildGoalAverageParagraph(mySnap.team, oppSnap.team, rng);
  if (goalAvgPara) paragraphs.push(goalAvgPara);
  const topScorerPara = buildTopScorerParagraph(REPORT_TEAM_EN, REPORT_TEAM_KO, pred.oppEn, pred.oppKo, rng);
  if (topScorerPara) paragraphs.push(topScorerPara);
  const gamesInHandPara = buildGamesInHandParagraph(mySnap.team, rng, true);
  if (gamesInHandPara) paragraphs.push(gamesInHandPara);

  // ---- 홈/원정 이점 ----
  paragraphs.push(pickSentence(rng, myIsHome ? [
    ['홈에서 열리는 경기인 만큼 홈 팬들의 응원이 힘을 보탤 수 있다.',
     'Playing at home, Chizumulu should draw extra energy from the crowd.']
  ] : [
    ['원정 경기인 만큼 낯선 환경을 얼마나 잘 극복하느냐가 관건이다.',
     'On the road, how well Chizumulu handle the away-day challenge will be key.'],
    ['원정에서 얼마나 침착하게 경기를 풀어가는지가 이번 승부의 관건이 될 전망이다.',
     'How composed Chizumulu look away from home is likely to be the deciding factor in this one.']
  ]));

  // ---- 승격/강등 판도, 같은 라운드 다른 경기 ----
  const totalTeamsPred = leagueData.length;
  const stakesPara = buildStakesParagraph(null, mySnap.rank, oppSnap.rank, totalTeamsPred, rng, true);
  if (stakesPara) paragraphs.push(stakesPara);
  const currentRanks = {};
  getRankedTeams('all').forEach((t, idx) => { currentRanks[t.nameEn] = idx + 1; });
  const otherFixturesPara = buildOtherFixturesParagraph(
    pred.roundKey, currentRanks, [REPORT_TEAM_EN, pred.oppEn], false, rng
  );
  if (otherFixturesPara) paragraphs.push(otherFixturesPara);

  // ---- 맨 앞: 직전 경기 연결 문단 ("13주차 칠룸바전에서 4-0 대승을 거둔 이후 ...") ----
  const lastM = mySeqAll.filter(m => !m.forfeit).slice(-1)[0];
  if (lastM) {
    const lDiff = lastM.myGoals - lastM.oppGoals;
    const lScore = `${lastM.myGoals}-${lastM.oppGoals}`;
    const lNounKo = lastM.result === 'W' ? (lDiff >= 3 ? '대승을' : '승리를') : (lastM.result === 'D' ? '무승부를' : (lDiff <= -3 ? '대패를' : '패배를'));
    const lNounEn = lastM.result === 'W' ? (lDiff >= 3 ? 'a big win' : 'a win') : (lastM.result === 'D' ? 'a draw' : (lDiff <= -3 ? 'a heavy defeat' : 'a defeat'));
    const oppShortKo = koShort(pred.oppKo);
    const tailKo = myIsHome ? `${koEulReul(oppShortKo)} 홈으로 불러들인다` : `${oppShortKo} 원정에 나선다`;
    const tailEn = myIsHome ? `host ${pred.oppEn}` : `travel to face ${pred.oppEn}`;
    paragraphs.unshift({
      ko: `${wkKo(lastM.weekNum)} ${koShort(lastM.oppKo)}전에서 ${lScore} ${lNounKo} ${lastM.result === 'W' ? '거둔' : '기록한'} 이후 ${wkKo(pred.weekNum)} 상대로 ${tailKo}.`,
      en: `Following ${lNounEn} (${lScore}) against ${lastM.oppEn} in ${wkEn(lastM.weekNum, 'Round', ' ')}, Chizumulu ${tailEn} in ${wkEn(pred.weekNum, 'Round', ' ')}.`
    });
  }

  return paragraphs;
}
