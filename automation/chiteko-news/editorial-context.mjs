import editorial from '../../report.js';
import {analyzeLeague} from './analysis.mjs';
import {CLUB, fixtureKickoff} from './engine.mjs';
import {verifiedGoals} from './editorial-evidence.mjs';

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
  const nextCupIds=context.editorial?.[f.id]?.confirmedNext||[];
  if(f.competition!=='league'&&f.result?.winner&&nextCupIds.length===1){
    const match=all.find(x=>x.id===nextCupIds[0]),winner=f[f.result.winner];
    if(match&&match.resolved&&match.result==null&&!match.postponed&&hasTeam(match,winner)){
      const side=match.home===winner?'away':'home';
      const opponent=korean(match,side),oppEn=english(match,side);
      const when=fixtureKickoff(match)>before?match.date:null;
      blocks.push(block('cup-advance',
        particle(korean(f,f.result.winner),'이','가')+' 넘어간 다음 대진 상대는 '+opponent+'다.'+
          (when?' 경기는 '+when+' 말라위 현지 시각 '+match.time+'에 열릴 예정이다.':''),
        english(f,f.result.winner)+' advance to face '+oppEn+'.'+
          (when?' Their next tie is scheduled for '+when+' at '+match.time+' local time.':'')));
    }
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
  if (['faCup2627','mmbelwaCup'].includes(f.competition) && played(f) && f.result.winner && f.date && !blocks.length) {
    // A verified earlier tie adds context without assuming who advances.
    const winner=f[f.result.winner];
    const matches=all.filter(x=>x.id!==f.id && x.competition===f.competition && played(x) &&
      !x.cancelled && x.date && x.date<f.date && hasTeam(x,winner)).sort((a,b)=>a.date.localeCompare(b.date));
    const prior=matches.at(-1);
    if(prior && prior.date!==matches.at(-2)?.date){
      const other=prior.home===winner?'away':'home';
      const scores=other==='away'?prior.result.score:[...prior.result.score].reverse();
      const pen=prior.result.pso;
      const pso=pen&&(other==='away'?pen:[...pen].reverse()).join('-');
      blocks.push(block('earlier-cup-tie',
        particle(korean(f,f.result.winner),'은','는')+' 같은 대회에서 '+prior.date+' '+korean(prior,other)+'전 '+scores.join('-')+
          (pso?'(승부차기 '+pso+')':'')+'의 성적을 기록했다.',
        english(f,f.result.winner)+' also faced '+english(prior,other)+' on '+prior.date+' in this competition. The score was '+
          scores.join('-')+(pso?' ('+pso+' on penalties)':'')+'.'));
    }
  }
  if (league && f.competition === 'league' && (f.club || context.editorial?.[f.id])) {
    const row = league.table.find(x => x.id === subject);
    const rival = league.table.find(x => x.id === (isPreview ? f[opposite] : league.table[row?.rank - 2]?.id));
    if (row) {
      const prior = f.result ? context.priorLeague?.table.find(x => x.id === subject) : null;
      blocks.push(...standings(row, rival, prior));
      if(f.club&&row.played>=5){
        const lead=league.table[0], below=league.table[row.rank];
        if(below?.played&&below.id!==rival?.id){
          const margin=row.pts-below.pts, ko=short(below.nameKo||below.id), en=short(below.id);
          blocks.push(block('table-below',
            '치주물루 바로 아래에는 '+ko+'가 있다. '+(margin?'두 팀의 간격은 '+margin+'점이다.':'두 팀이 같은 승점을 기록 중이다.')+
            (below.played!==row.played?' 치른 경기 수는 치주물루 '+row.played+'경기, '+ko+' '+below.played+'경기다.':''),
            en+' are immediately below Chizumulu. '+(margin?'The teams are separated by '+margin+' points.':'They are level on points.')+
            (below.played!==row.played?' Chizumulu have played '+row.played+' matches to '+en+'’s '+below.played+'.':'')));
        }
        if(lead?.played&&lead.id!==row.id&&lead.id!==rival?.id){
          const ko=short(lead.nameKo||lead.id), en=short(lead.id);
          blocks.push(block('table-leader',
            '선두 '+particle(ko,'은','는')+' '+lead.played+'경기에서 승점 '+lead.pts+'점을 확보했다. 치주물루와의 차이는 '+(lead.pts-row.pts)+'점이다.',
            'Leaders '+en+' have '+lead.pts+' points from '+lead.played+' matches, '+(lead.pts-row.pts)+' clear of Chizumulu.'));
        }
      }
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
          const latest = sample.slice(-4).flatMap(({id}) => {
            const match = all.find(x=>x.id===id);
            if (!match || match.id===f.id || !played(match)) return [];
            const other = match.home===CLUB?'away':'home';
            const [gf,ga] = match.home===CLUB?match.result.score:[...match.result.score].reverse();
            return [{ko:korean(match,other),en:english(match,other),date:match.date,gf,ga}];
          });
          if(latest.length>=3) blocks.push(block('recent-scorelines',
            '최근 맞대결 가운데 이번 경기 이외의 스코어를 날짜순으로 보면 '+latest.map(m=>
              m.ko+'전 '+m.gf+'-'+m.ga+'('+m.date+')').join(', ')+'이다. 스코어는 모두 치주물루 기준이다.',
            'In chronological order, the other recent results were '+latest.map(m=>
              m.gf+'-'+m.ga+' against '+m.en+' ('+m.date+')').join(', ')+', all from Chizumulu’s perspective.'));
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
      if(f.club&&f.result?.kind==='score'){
        const against=league.table.find(x=>x.id===f[opposite]);
        if(against?.played>=3&&against.id!==rival?.id) {
          const opponent=korean(f,opposite),oppEn=english(f,opposite);
          blocks.push(block('opponent-table',
            '경기 결과를 반영한 순위표에서 '+particle(opponent,'은','는')+' '+against.rank+'위에 있다. '+
              against.played+'경기에서 승점 '+against.pts+'점을 얻었고 공식 득실차는 '+against.gd+'이다.',
            oppEn+' feature at number '+against.rank+' in the updated table, with '+against.pts+' points from '+
              against.played+' matches and a goal difference of '+against.gd+'.'));
        }
        const [gf,ga]=f.home===subject?f.result.score:[...f.result.score].reverse();
        const previousGoals=new Map();
        for(const m of league.matches.filter(x=>x.id!==f.id&&f.date&&x.date&&x.date<f.date&&played(x)&&hasTeam(x,subject))){
          const n=m.result.score[m.home===subject?0:1];
          for(const goal of verifiedGoals(m.scorers?.text,n)){
            const key=goal.name.normalize('NFC').toLowerCase();
            previousGoals.set(key,(previousGoals.get(key)||0)+goal.count);
          }
        }
        const registered=verifiedGoals(f.scorers?.text,gf).map(g=>({...g,before:previousGoals.get(g.name.normalize('NFC').toLowerCase())||0}));
        const leader=registered.sort((a,b)=>b.before-a.before||b.count-a.count)[0];
        if(leader?.before){
          const n=leader.before+leader.count;
          blocks.push(block('club-scorer-record',
            leader.name+'의 이름은 앞선 리그 경기의 확인된 득점표에도 올라 있다. 기존에 확인된 '+leader.before+'골에 이번 경기 '+leader.count+
              '골을 보태면서, 스코어와 득점자 명단이 일치하는 경기에서 확인된 기록은 '+n+'골이 됐다.',
            leader.name+' had '+leader.before+' goals in previous league matches with verified scoring records. Their '+leader.count+
              (leader.count===1?' goal in this match takes':' goals in this match take')+' that tally to '+n+'.'));
        }
        const matchDate=Date.parse(f.date+'T00:00:00Z'),day=86400000;
        if(Number.isFinite(matchDate)){
          const periods=[[-60,-30],[-30,0]].map(([start,end])=>league.matches.filter(m=>{
            if(!played(m)||!hasTeam(m,subject)||!m.date)return false;
            const age=(Date.parse(m.date+'T00:00:00Z')-matchDate)/day;
            return age>=start&&age<end;
          }));
          const recent=periods[1];
          if(recent.length>=3){
            const conceded=recent.map(m=>m.result.score[m.home===subject?1:0]);
            const blanks=conceded.filter(n=>n===0).length;
            if(blanks>=2){
              const first=recent.map(m=>m.date).sort()[0], last=recent.map(m=>m.date).sort().at(-1);
              blocks.push(block('defensive-record',
                '이 경기 전 30일 동안 치주물루는 실제 리그 '+recent.length+'경기 가운데 '+blanks+
                '경기에서 실점하지 않았다. 이 집계의 첫 경기 날짜는 '+first+', 마지막 경기 날짜는 '+last+'다.',
                'Chizumulu kept '+blanks+' clean sheets in '+recent.length+' league games in the preceding 30 days. The sample runs from '+first+' to '+last+'.'));
            }
          }
          if(periods.every(group=>group.length>=3)){
            const summarize=matches=>matches.reduce((totals,m)=>{
              const [gf,ga]=m.home===subject?m.result.score:[...m.result.score].reverse();
              totals.gf+=gf;totals.ga+=ga;return totals;
            },{gf:0,ga:0});
            const old=summarize(periods[0]),recent=summarize(periods[1]);
            blocks.push(block('month-trend',
              '이 경기 전 두 달을 30일씩 나눠 실제 리그 경기만 집계하면, 앞선 구간에서 치주물루는 '+periods[0].length+
              '경기 '+old.gf+'득점·'+old.ga+'실점을 기록했다. 경기 직전 30일에는 '+periods[1].length+'경기 '+recent.gf+'득점·'+recent.ga+
              '실점이었다. 기록에는 몰수 스코어가 들어가지 않는다.',
              'In the earlier of the two 30-day periods before this fixture, Chizumulu scored '+old.gf+' and conceded '+old.ga+
              ' in '+periods[0].length+' league matches. In the final 30 days they scored '+recent.gf+' and conceded '+recent.ga+
              ' in '+periods[1].length+'. Both figures exclude forfeits.'));
          }
        }
        if(last&&last.date!==priorMeetings.at(-2)?.date){
          const otherScore=last.home===subject?last.result.score:[...last.result.score].reverse();
          if(gf-ga!==otherScore[0]-otherScore[1]){
            const current=gf>ga?'승리':gf<ga?'패배':'무승부',prior=otherScore[0]>otherScore[1]?'승리':otherScore[0]<otherScore[1]?'패배':'무승부';
            if(current!==prior)blocks.push(block('head-to-head-change',
              '직전 맞대결의 '+prior+'와 달리 이번에는 '+current+'가 기록됐다. 순위표에서 두 경기는 각각의 공식 승점으로 반영된다.',
              'From '+en+'’s perspective, the two league meetings went from a '+({승리:'win',패배:'defeat',무승부:'draw'})[prior]+
                ' to a '+({승리:'win',패배:'defeat',무승부:'draw'})[current]+'.'));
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
      const rivalName=next[key];
      const opponentRecord=league?.table.find(row=>row.id===rivalName);
      if(opponentRecord?.played>=3&&next.competition!=='league'){
        const lastMeetings=all.filter(x=>x.competition==='league'&&played(x)&&x.date&&x.date<next.date&&pair(x,CLUB,rivalName))
          .sort((a,b)=>a.date.localeCompare(b.date));
        const leagueMeeting=lastMeetings.at(-1);
        let noteKo='',noteEn='';
        if(leagueMeeting&&leagueMeeting.date!==lastMeetings.at(-2)?.date){
          const score=(leagueMeeting.home===CLUB?leagueMeeting.result.score:[...leagueMeeting.result.score].reverse()).join('-');
          noteKo=' 앞선 리그 맞대결은 '+leagueMeeting.date+'에 열렸고, 스코어는 치주물루 기준 '+score+'였다.';
          noteEn=' Their most recent league meeting was on '+leagueMeeting.date+', with a '+score+' scoreline from Chizumulu’s perspective.';
        }
        blocks.push(block('next-opponent',
          '다음 컵 상대인 '+particle(ko,'은','는')+' 리그에서 '+opponentRecord.played+'경기 승점 '+opponentRecord.pts+'점으로 '+opponentRecord.rank+'위를 달리고 있다.'+noteKo,
          'Next cup opponents '+nameEn+' are '+opponentRecord.rank+' in the league with '+opponentRecord.pts+' points from '+opponentRecord.played+' matches.'+noteEn));
      }
      const later = future.slice(1,3);
      if(later.length&&new Set(future.map(fixtureKickoff)).size===future.length) blocks.push(block('later-fixtures',
        '그 뒤 현재 날짜와 시간이 잡힌 대진으로는 '+later.map(m=>
          m.date+' '+korean(m,m.home===CLUB?'away':'home')+'전').join(', ')+'이 있다.',
        'The next dates in the published fixture list after that are '+later.map(m=>
          english(m,m.home===CLUB?'away':'home')+' on '+m.date).join(' and ')+'.'));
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
