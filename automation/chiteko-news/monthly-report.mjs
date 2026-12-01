import editorial from '../../report.js';
import {CLUB,fingerprint} from './engine.mjs';

const DAY = 86400000;
const localMonth = now => new Date(Date.parse(now) + 2 * 3600000).toISOString().slice(0,7);
const monthBefore = month => new Date(Date.parse(month+'-01T00:00:00Z')-DAY).toISOString().slice(0,7);
const clubFirst = m => m.home === CLUB ? m.result.score : [...m.result.score].reverse();
const formatMonth = month => new Intl.DateTimeFormat('en',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(month+'-01T00:00:00Z'));
export const isMonthlyReport = id => /^league:monthly-report-\d{4}-(0[1-9]|1[0-2])$/.test(id);

export function monthlyReports(snapshot,entries,now) {
  const previous = monthBefore(localMonth(now));
  const at = Date.parse(now);
  const recent = at - Date.parse(localMonth(now)+'-01T00:00:00+02:00') < 7*DAY;
  const existing = new Map(entries.filter(e=>isMonthlyReport(e.id)).map(e=>[e.id.slice(-7),e]));
  const periods = new Set(existing.keys());
  if (recent) periods.add(previous);
  const output = [];
  for (const month of periods) {
    if (month >= localMonth(now)) continue;
    const id = 'league:monthly-report-'+month;
    const known = existing.get(month);
    const fixtures = snapshot.facts.filter(f=>f.kind==='match'&&f.competition==='league'&&f.resolved&&f.date?.slice(0,7)===month);
    const results = fixtures.filter(f=>!f.postponed&&f.result?.score);
    const club = results.filter(f=>f.club);
    if (results.length<6||!club.length) {
      if (known) output.push({id});
      continue;
    }
    const physical = results.filter(f=>f.result.kind==='score');
    const admin = results.length-physical.length;
    const evidence = {month,members:results.map(f=>f.id)};
    const evidenceHash = fingerprint([evidence,fixtures.map(f=>[f.id,f.date,f.result,f.postponed])]);
    if (known?.article.evidenceHash===evidenceHash) {
      output.push({id,article:known.article});
      continue;
    }
    const blocks = [];
    const name = formatMonth(month), [year,n] = month.split('-');
    const label = year+'년 '+Number(n)+'월';
    const points = club.reduce((sum,m)=>{
      const [h,a] = clubFirst(m);
      return sum + (h>a?3:h===a?1:0);
    },0);
    blocks.push(editorial.block('month-lead',
      label+' 일정 가운데 결과가 확인된 치주물루의 리그 경기는 '+club.length+'경기다. 이 대진에서 치주물루에 돌아간 공식 승점은 '+points+'점이다.',
      'Chizumulu took '+points+' points from '+club.length+' confirmed league results on the '+name+' schedule.'));
    const played = club.filter(f=>f.result.kind==='score');
    if (played.length) {
      const tallies = played.reduce((row,match)=>{
        const [h,a]=clubFirst(match);
        row.wins+=Number(h>a);row.draws+=Number(h===a);row.for+=h;row.against+=a;
        return row;
      },{wins:0,draws:0,for:0,against:0});
      const losses=played.length-tallies.wins-tallies.draws;
      const record=[tallies.wins,tallies.draws,losses];
      blocks.push(editorial.block('month-record',
        '실제 치른 경기에서는 '+record[0]+'승 '+record[1]+'무 '+record[2]+'패를 기록했다. 이 경기들의 득점은 '+tallies.for+'골, 실점은 '+tallies.against+'골이다.',
        'On the pitch they won '+record[0]+', drew '+record[1]+' and lost '+record[2]+', scoring '+tallies.for+' and conceding '+tallies.against+'.'));
    }
    const weeks = [...new Set(physical.map(f=>f.round))];
    if (weeks.length) {
      const goals=physical.reduce((sum,m)=>sum+m.result.score[0]+m.result.score[1],0);
      const draws=physical.filter(m=>m.result.score[0]===m.result.score[1]).length;
      blocks.push(editorial.block('month-league',
        '리그 전체에서 실제로 치른 '+physical.length+'경기에서는 '+goals+'골이 나왔다. 무승부는 '+draws+'경기였고, 이 결과들은 '+weeks.length+'개 라운드에 걸쳐 있다.',
        'Across the league, '+physical.length+' games on the pitch produced '+goals+' goals and '+draws+
          ' draws. The fixtures span '+weeks.length+' rounds.'));
    }
    if (admin) blocks.push(editorial.block('month-admin',
      '같은 달 일정에는 '+admin+'건의 몰수 결과도 있다. 공식 성적에는 반영되며 실제 득점 합계와는 따로 집계했다.',
      'The month’s schedule also contains '+admin+(admin===1?' forfeit.':' forfeits.')+
        ' Those rulings count in the official results, with their scores excluded from the on-pitch tally.'));
    if (fixtures.length>results.length) blocks.push(editorial.block('month-pending',
      '스코어가 확인될 때까지 '+(fixtures.length-results.length)+'경기는 이 집계에서 제외했다.',
      'The tally leaves out '+(fixtures.length-results.length)+' fixtures pending a verified result.'));
    const copy=editorial.compose({title:{ko:label+' NRFA 리그 원 결산',en:'NRFA League One review | '+name},
      subtitle:{ko:'치주물루 성적과 리그 전체 결과',en:'Chizumulu and the league in numbers'},blocks});
    if (copy) output.push({id,article:{id,sourceFactId:id,type:'monthly-report',competition:'league',club:true,
      importance:'low',points:30,ko:copy.ko,en:copy.en,links:[{kind:'report',url:'#/report'}],eventDate:null,videoUploadedAt:null,
      editorialVersion:editorial.version,evidence,evidenceHash}});
  }
  return output;
}
