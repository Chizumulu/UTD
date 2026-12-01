import editorial from '../../report.js';
import {analyzeLeague} from './analysis.mjs';
import {CLUB, fixtureKickoff} from './engine.mjs';

const {block, short, particle, standings} = editorial;
const english = (f, side) => short(f[side]);
const korean = (f, side) => short(f[side + 'Ko'] || f[side]);
const played = f => f.resolved && !f.postponed && f.result?.kind === 'score';
const hasTeam = (f, team) => f.home === team || f.away === team;
const pair = (f, a, b) => hasTeam(f, a) && hasTeam(f, b);

export function leagueEditorial(snapshot, teams) {
  if (!teams.length) return null;
  const analysis = analyzeLeague(snapshot, teams);
  return analysis.complete ? analysis : null;
}

export function matchBackground(event, context) {
  const {fact:f, type, previous} = event;
  if (!context?.observedAt || f.kind !== 'match' || !f.resolved) return [];
  const before = Date.parse(context.observedAt);
  const all = context.facts || [];
  const league = context.leagueEditorial;
  const isPreview = !f.result && ['fixture','schedule'].includes(type);
  if (!isPreview && (!f.result || type === 'lineup')) return [];

  const blocks = [];
  if (type === 'schedule' && previous?.date && previous.date !== f.date) {
    blocks.push(block('old-date',
      '종전 일정에는 ' + previous.date + '로 표시돼 있었다.',
      'The fixture had previously been listed for ' + previous.date + '.'));
  }
  const subject = f.club ? CLUB : f.result?.winner === 'away' ? f.away : f.home;
  const side = subject === f.home ? 'home' : 'away', opposite = side === 'home' ? 'away' : 'home';
  const name = korean(f, side), en = english(f, side);
  const priorMeetings = all.filter(x => x.id !== f.id && x.competition === f.competition &&
    played(x) && pair(x, f.home, f.away) && x.date && f.date && x.date < f.date)
    .sort((a,b) => a.date.localeCompare(b.date) || (a.time || '').localeCompare(b.time || ''));
  const last = priorMeetings.at(-1);
  if (last && last.date !== priorMeetings.at(-2)?.date) {
    const score = (last.home === subject ? last.result.score : [...last.result.score].reverse()).join('-');
    blocks.push(block('previous-meeting',
      '같은 대회에서 두 팀이 앞서 맞붙은 날은 ' + last.date + '이다. 당시 스코어는 ' + name + ' 기준 ' + score + '였다.',
      'The clubs last met in this competition on ' + last.date + ', with a ' + score + ' scoreline from ' + en + '’s perspective.'));
  }
  if (league && f.competition === 'league' && (f.club || context.editorial?.[f.id])) {
    const row = league.table.find(x => x.id === subject);
    const rival = league.table.find(x => x.id === (isPreview ? f[opposite] : league.table[row?.rank - 2]?.id));
    if (row) {
      const prior = f.result ? context.priorLeague?.table.find(x => x.id === subject) : null;
      blocks.push(...standings(row, rival, prior));
      const remaining = all.filter(x => x.competition === 'league' && x.resolved && !x.result && hasTeam(x, subject));
      const delayed = remaining.filter(x => x.postponed).length;
      if (remaining.length) blocks.push(block('remaining',
        name + '의 남은 리그 대진은 ' + remaining.length + '경기다.' +
          (delayed ? ' 이 가운데 ' + delayed + '경기는 연기 상태다.' : ''),
        en + ' have ' + remaining.length + ' league fixtures left.' +
          (delayed ? ' Of those, ' + delayed + (delayed === 1 ? ' is' : ' are') + ' listed as postponed.' : '')));
      if (f.result?.kind !== 'forfeit' && row.form.available && row.form.recent.length >= 3) {
        const sample = row.form.recent, wins = sample.filter(x => x.result === 'W').length;
        const draws = sample.filter(x => x.result === 'D').length, losses = sample.length - wins - draws;
        const streak = row.form.wins >= 3 ? [row.form.wins + '연승', row.form.wins + ' straight wins']
          : row.form.losses >= 3 ? [row.form.losses + '연패', row.form.losses + ' straight defeats']
          : row.form.unbeaten >= 4 ? [row.form.unbeaten + '경기 무패', 'unbeaten in ' + row.form.unbeaten] : null;
        blocks.push(block('recent-form',
          '몰수 결과를 제외한 ' + name + '의 최근 ' + sample.length + '경기 성적은 ' + wins + '승 ' + draws + '무 ' + losses + '패다.' +
            (streak ? ' 현재 ' + streak[0] + ' 중이다.' : ''),
          en + ' have ' + wins + ' wins, ' + draws + ' draws and ' + losses + ' defeats in their last ' + sample.length +
            ' games on the pitch.' + (streak ? ' They are ' + (row.form.unbeaten >= 4 && row.form.wins < 3 ? '' : 'on ') + streak[1] + '.' : '')));
        if (f.club) {
          const rivals = league.matches.filter(m=>m.id!==f.id&&hasTeam(m,subject)&&m.result.kind==='score');
          if (rivals.length >= 6) {
            const history = [rivals.filter(m=>m.home===subject),rivals.filter(m=>m.away===subject)];
            function rates(matches, home) {
              let wins=0,draws=0,scored=0,allowed=0;
              for(const m of matches){
                const [gf,ga]=home?m.result.score:[...m.result.score].reverse();
                wins+=Number(gf>ga);draws+=Number(gf===ga);scored+=gf;allowed+=ga;
              }
              return {played:matches.length,wins,draws,losses:matches.length-wins-draws,scored,allowed};
            }
            const [home,away]=history.map((items,i)=>rates(items,i===0));
            if (home.played>=2&&away.played>=2) blocks.push(block('venue-record',
              '이번 대진을 제외한 실제 리그 경기에서 '+name+'의 홈 성적은 '+home.wins+'승 '+home.draws+'무 '+home.losses+'패('+home.scored+'득점 '+home.allowed+'실점)다. 원정에서는 '+away.wins+'승 '+away.draws+'무 '+away.losses+'패('+away.scored+'득점 '+away.allowed+'실점)를 기록했다.',
              'Excluding this fixture and forfeits, '+en+' have a home record of '+[home.wins,home.draws,home.losses].join('–')+
              ' ('+home.scored+' goals for, '+home.allowed+' against). Away from home, the record is '+[away.wins,away.draws,away.losses].join('–')+
              ' ('+away.scored+' for, '+away.allowed+' against).'));
          }
        }
      }
      if(f.club&&rival?.played&&rival.pts>row.pts&&rival.pts-row.pts<=3&&remaining.length){
        const target=short(rival.nameKo||rival.id), targetEn=short(rival.id);
        const total=row.pts+3;
        blocks.push(block('points-scenario',
          '치주물루가 다음 리그 경기에서 이기면 '+total+'점이 된다. 그 사이 '+particle(target,'이','가')+' 승점을 보태지 않는다면 승점이 같아지거나 앞선다. 동률일 때는 득실차와 다득점, 필요하면 승자승을 차례로 적용한다.',
          'A win in their next league game would take Chizumulu to '+total+' points. That would put them at least level with '+targetEn+
           ' if the other side do not add to their tally. The league separates teams on goal difference, goals scored and, if needed, head-to-head results.'));
      }
    }
  }
  if (f.club && f.result && Number.isFinite(before)) {
    const future = all.filter(x => x.kind === 'match' && x.club && x.resolved && !x.postponed && !x.result && fixtureKickoff(x) > before)
      .sort((a,b) => fixtureKickoff(a) - fixtureKickoff(b));
    const next = future[0];
    if (next && fixtureKickoff(next) !== fixtureKickoff(future[1] || {})) {
      const key = next.home === CLUB ? 'away' : 'home';
      const ko = korean(next, key), nameEn = english(next, key);
      blocks.push(block('next-match',
        '치주물루는 다음에 ' + next.date + ' ' + particle(ko, '과', '와') + ' 만난다. 킥오프는 말라위 현지 시각 ' + next.time + '로 예정돼 있다.',
        'Chizumulu are next scheduled to face ' + nameEn + ' on ' + next.date + ', with a ' + next.time + ' local kick-off.'));
    }
  }
  return blocks;
}

export function matchFigures(event, context) {
  const {fact:f, type} = event;
  if (!f.club || f.competition !== 'league' || !f.result || !['result','correction'].includes(type)) return [];
  const prior = context?.priorLeague?.table.find(row=>row.id===CLUB);
  const current = context?.leagueEditorial?.table.find(row=>row.id===CLUB);
  return editorial.tableFigures(current,prior);
}
