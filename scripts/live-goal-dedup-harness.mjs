import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const src=readFileSync('app.js','utf8');
const slice=(a,b)=>{
 const start=src.indexOf(a),end=src.indexOf(b,start+1);
 if(start<0||end<=start)throw Error('Source extraction boundary missing: '+a);
 return src.slice(start,end);
};
const code=[
 slice('  function mmbelwaLiveText(', '  // ===== 라이브 창 활성 시간 판정'),
 slice('  function leagueTimedGoalMinuteKey(', '  function leagueKnownTeamForScorer('),
 slice('  function parseLeagueScorerCounts(', '  // "마지막으로 확인된 라이브 상태" 캐시:'),
 slice('  function attachLeagueGoalEvents(', '  // 라이브 카드 "경기 진행" 타임라인:'),
].join('\n');
export const HOME='Chihame All Stars FC',AWAY='Raiply FC';
export function createHarness(items=[]){
 const ctx=vm.createContext({
  fetch:async()=>({ok:true,json:async()=>({items})}),
  CHIZUMULU_API_BASE:'https://api.chizumulu.net',CHIZUMULU_STRUCTURED_LIMIT:40,
  resolveLeagueTeamNameEn:({name}={})=>/chihame/i.test(name??'')?HOME:/raiply/i.test(name??'')?AWAY:null,
  leagueTeamPairKey:(a,b)=>[a,b].sort().join('|'),
  leagueRosterSide:()=>null,
  getCups:()=>[],mmbelwaClubLiveCache:[],liveEngine2Enabled:()=>false,
  chitekoConfirmedCupSide:n=>typeof n==='string'&&!/winner|\//i.test(n),
  kickoffUTCMillis:(d,t)=>Date.parse(d+'T'+t+':00+02:00'),
  cleanLeagueCommentary:s=>String(s??''),
 });
 vm.runInContext(code+';globalThis.api={readLeagueStructuredRecentMatches,attachLeagueGoalEvents,applyLeagueScorerCounts,normalizeLeagueGoalEvents,parseLeagueScorerCounts,leagueScorerNameKey,mmbelwaClubLiveFixtures,mmbelwaLiveFixtureIdentity,mmbelwaCompetitionEvidence,selectMmbelwaClubLive};',ctx);
 return ctx.api;
}
export const goal=(name,minuteText,count=1,team=AWAY,extra={})=>({type:'goal',team,minuteText,players:[{name,role:'scorer',count}],...extra});
export const post=(events,{score=[1,5],text='',ts='2026-11-29T13:30:00Z',status='live',home=HOME,away=AWAY}={})=>({sourceTimestamp:ts,latestObservation:{text},structured:{postType:'live_update',matches:[{homeTeam:home,awayTeam:away,homeScore:score[0],awayScore:score[1],status,events}]}});
export async function evaluate(items,{score=[1,5],status='live',home=HOME,away=AWAY}={}){
 const api=createHarness(items);
 const {entries}=await api.readLeagueStructuredRecentMatches();
 const live={homeTeam:{name:home},awayTeam:{name:away},score:{home:score[0],away:score[1]},status,minute:30};
 return JSON.parse(JSON.stringify(api.attachLeagueGoalEvents([live],entries)[0]));
}
