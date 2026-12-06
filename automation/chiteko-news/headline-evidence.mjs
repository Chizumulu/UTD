// Read-only evidence for headline candidates. Never look up a current table for an old story.
import { CLUB, snapshot, youtubeId } from './engine.mjs';
import { renderArticle } from './article.mjs';
import { playerNameLocalizer, localizeArticleNames } from './player-names.mjs';
import editorial from '../../report.js';

export const cleanHeadlineText=value=>typeof value==='string'?value.normalize('NFC').replace(/\s+/gu,' ').trim():'';
const competitionNames={league:'NRFA 리그 원',faCup2627:'대통령배 FA컵',mmbelwaCup:'음벨와컵'};
const dayPattern=/^\d{4}-\d{2}-\d{2}$/;
const publishedBody=(article,lang)=>article[lang].paragraphs.join(' ');
const isDay=day=>dayPattern.test(day||'')&&Number.isFinite(Date.parse(day))&&new Date(day).toISOString().slice(0,10)===day;
const kwachaFactor={M:1e6,K:1e3};
const compare=(a,b)=>a<b?-1:a>b?1:0;
const matchNames=f=>[editorial.short(f.homeKo),editorial.short(f.awayKo)].map(cleanHeadlineText);
const shorten=(name,english)=>english===CLUB?'치주물루':name;
const scoreFor=(f,side)=>side==='home'?f.result.score:[...f.result.score].reverse();
const numbers=(match,start=1)=>match?.slice(start).map(Number);
export const koreanDay=day=>Number(day.slice(5,7))+'월 '+Number(day.slice(8,10))+'일';

function fixtureFor(article,ctx){
 const f=ctx.matches.get(article.id);
 if(!f?.resolved||f.competition!==article.competition||f.date!==article.eventDate||
  article.teams.length!==2||article.teams[0]!==f.home||article.teams[1]!==f.away)return null;
 const names=matchNames(f);
 if(names.some(n=>!n||!/[\p{L}\p{N}]/u.test(n)||/[<>]/.test(n)))return null;
 return f;
}

function ruleArticle(f,type,ctx){
 const draft=renderArticle({id:f.id,type,fact:f},{context:ctx.snapshot}).article;
 return draft&&localizeArticleNames(draft,ctx.localize);
}

const postponementCopy=(article,rule)=>article.ko.paragraphs.includes(rule.ko.paragraphs[0])||
 article.ko.paragraphs.includes('해당 경기는 연기 상태로 등록돼 있다.');
function unpublishedReplacement(f,ctx){
 const raw=ctx.rawMatches.get(f.id);
 return f.postponed&&raw?.postponed===true&&raw.movedToWeek==null;
}

function scheduleEvidence(article,ctx){
 const f=fixtureFor(article,ctx);
 if(!f||f.result)return null;
 const rule=ruleArticle(f,'schedule',ctx);
 if(!rule||article.ko.title!==rule.ko.title)return null;
 const [home,away]=matchNames(f).map((name,i)=>shorten(name,i===0?f.home:f.away));
 const club=f.club?(f.home===CLUB?{opponent:away,side:'홈'}:{opponent:home,side:'원정'}):null;
 const common={home,away,club,competition:f.competition,league:competitionNames[f.competition],date:f.date};
 if(f.postponed){
  if(!postponementCopy(article,rule))return null;
  return {...common,kind:'postponed',pending:unpublishedReplacement(f,ctx)};
 }
 const round=rule.ko.subtitle.split(' · ').find(x=>/라운드$/.test(x));
 // An undated, fully resolved pairing is news in its own right, not a
 // postponement or a confirmed kickoff. Preserve the frozen bilingual evidence.
 if(!f.date){
  if(f.competition==='league'||!round||f.time||f.venue||
   article.ko.subtitle!==rule.ko.subtitle||article.en.subtitle!==rule.en.subtitle||
   !article.ko.paragraphs.includes('대진은 확인됐으나 구체적인 일정은 아직 등록되지 않았다.')||
   !article.en.paragraphs.includes('The pairing is confirmed; schedule details are not yet available.'))return null;
  return {...common,kind:'pairing',round};
 }
 if(!isDay(f.date)||!article.ko.subtitle.includes(f.date)||!publishedBody(article,'ko').includes(f.date))return null;
 const former=publishedBody(article,'ko').match(/종전 일정에는 (\d{4}-\d{2}-\d{2})로 표시돼 있었다\./)?.[1];
 const english=publishedBody(article,'en');
 const oldDate=isDay(former)&&former!==f.date&&english.includes('previously been listed for '+former)?former:null;
 if(former&&!oldDate)return null;
 const previous=publishedBody(article,'ko').match(/앞서 맞붙은 날은 (\d{4}-\d{2}-\d{2})이다\. 당시 스코어는 .+? 기준 (\d+)-(\d+)였다\./);
 const recent=previous&&ctx.snapshot.facts.find(x=>x.kind==='match'&&x.competition===f.competition&&
  x.date===previous[1]&&x.date<f.date&&x.result?.kind==='score'&&
  ((x.home===f.home&&x.away===f.away)||(x.away===f.home&&x.home===f.away))&&
  scoreFor(x,x.home===f.home?'home':'away').join('-')===previous.slice(2).join('-'));
 const lastScore=recent&&club?scoreFor(recent,recent.home===CLUB?'home':'away').join('-'):null;
 return {...common,kind:'fixture',round,oldDate,lastScore};
}

function resultEvidence(article,ctx){
 const f=fixtureFor(article,ctx);
 if(!f?.result||f.postponed)return null;
 const rule=ruleArticle(f,article.type,ctx);
 if(!rule)return null;
 const [home,away]=matchNames(f).map((name,i)=>shorten(name,i===0?f.home:f.away));
 const round=rule.ko.subtitle.split(' · ').find(x=>/라운드$/.test(x));
 const leagueName=competitionNames[f.competition];
 const exact=article.ko.title===rule.ko.title&&article.en.title===rule.en.title&&
  article.ko.subtitle===rule.ko.subtitle&&article.en.subtitle===rule.en.subtitle&&
  article.ko.paragraphs.includes(rule.ko.paragraphs[0])&&article.en.paragraphs.includes(rule.en.paragraphs[0]);
 if(f.result.kind==='winner-only'){
  if(!exact||f.competition==='league'||!f.result.winner||f.result.score!==null||f.result.pso!==null)return null;
  return {kind:'winner-only',home,away,round,league:leagueName,winner:f.result.winner==='home'?home:away,opponent:f.result.winner==='home'?away:home};
 }
 if(f.result.kind==='score'&&f.result.pso){
  if(!exact||f.competition==='league'||!f.result.winner||f.result.score[0]!==f.result.score[1])return null;
  const pen=f.result.winner==='home'?f.result.pso:[...f.result.pso].reverse();
  return {kind:'penalties',home,away,round,league:leagueName,winner:f.result.winner==='home'?home:away,opponent:f.result.winner==='home'?away:home,
   result:f.result.score.join('-'),penalty:pen.join('-')};
 }
 if(f.result.kind==='score'&&!f.result.winner){
  if(!exact||f.result.score[0]!==f.result.score[1])return null;
  return {kind:'draw',home,away,round,league:leagueName,result:f.result.score.join('-'),cup:f.competition!=='league'};
 }
 if(!f.result.winner||!['score','forfeit'].includes(f.result.kind))return null;
 const side=f.result.winner,other=side==='home'?'away':'home';
 const winner=shorten(editorial.short(f[side+'Ko']),f[side]);
 const opponent=shorten(editorial.short(f[other+'Ko']),f[other]);
 const [goals,conceded]=scoreFor(f,side);
 const result=goals+'-'+conceded;
 const ko=publishedBody(article,'ko');
 const league=competitionNames[f.competition];
 if(f.result.kind==='forfeit'){
  if(article.ko.title!==rule.ko.title||!article.ko.subtitle.endsWith(' | 몰수 경기')||
   !ko.includes(result+' 몰수승')||!ko.includes('실제 득점 기록을 뜻하지 않는다'))return null;
  return {kind:'forfeit',winner,opponent,result,league,points:f.competition==='league'?3:null};
 }
 const firstStar=(ctx.snapshot.editorial[f.id]?.stars||[]).find(g=>g.side===side);
 const star=firstStar&&{name:ctx.localize(firstStar.name),goals:firstStar.count};
 const scorer=star?star.name+' '+star.goals+'골':null;
 // The previous rule renderer also emitted a redundant win clause. Only strip it
 // when the rest of the frozen headline and deterministic body match the verified match.
 const rawWinner=editorial.short(f[side+'Ko']),rawOpponent=editorial.short(f[other+'Ko']);
 const oldWinTitle=scorer&&scorer+'… '+rawWinner+'의 '+result+' 승리… '+editorial.particle(rawOpponent,'을','를')+' 꺾었다';
 const duplicateRule=article.type==='result'&&article.ko.title===oldWinTitle&&
  article.ko.paragraphs[0]===rule.ko.paragraphs[0]&&article.en.title.includes(result);
 if(article.ko.title!==rule.ko.title&&!duplicateRule)return null;
 if(!article.ko.subtitle.includes(f.result.score.join('-'))||!ko.includes(result)||
  (scorer&&!ko.includes(star.name)))return null;
 return {kind:'result',winner,opponent,result,league,scorer,margin:goals-conceded};
}

function rankEvidence(article,ctx){
 if(!article.id.startsWith('analysis:league:rank:')||article.teams.length!==1)return null;
 const team=ctx.leagueTeams.get(article.teams[0]);
 if(!team)return null;
 const name=editorial.short(team.nameKo),subject=shorten(name,team.nameEn);
 const parsed=article.ko.title.match(/^(.+), (\d+)위에서 (\d+)위로 (상승|하락)$/);
 if(!parsed||parsed[1]!==name)return null;
 const [before,after]=numbers(parsed,2),up=after<before;
 const english=article.en.title.match(/ (rise|fall) from (\d+) to (\d+)$/);
 if(!before||!after||before===after||before>ctx.leagueTeams.size||after>ctx.leagueTeams.size||
  parsed[4]!== (up?'상승':'하락')||!english||english[1]!==(up?'rise':'fall')||
  Number(english[2])!==before||Number(english[3])!==after)return null;
 const change=Math.abs(before-after);
 if(!publishedBody(article,'ko').includes('순위가 '+change+'계단 '+(up?'올랐다':'내려갔다'))||
  !publishedBody(article,'en').includes((up?'rose':'fell')+' by '+change+' places'))return null;
 const figures=article.figures?.find(f=>f.kind==='rank');
 if(figures&&(figures.before!==before||figures.after!==after))return null;
 const points=publishedBody(article,'ko').match(/승점은 \d+점에서 (\d+)점으로 변했으며/);
 return {kind:'rank',subject,before,after,change,up,points:points?Number(points[1]):null};
}

function videoEvidence(article){
 const id=article.id.match(/^video:([\w-]{11})$/)?.[1];
 if(!id||article.competition!=='video'||!article.club||
  !article.links.some(link=>link.kind==='video'&&youtubeId(link.url)===id))return null;
 const title=article.ko.paragraphs.find(line=>line.startsWith('영상 제목: '))?.slice(7);
 if(!title||title!==article.ko.subtitle||!article.en.paragraphs.includes('Video title: '+title))return null;
 const upload=article.videoUploadedAt;
 if(!upload||!article.ko.paragraphs.includes('영상 업로드 시각(UTC): '+upload))return null;
 const plainTitle=cleanHeadlineText(title);
 if(!plainTitle||[...plainTitle].length>96||/[<>]/.test(plainTitle))return null;
 if(article.type==='video'&&article.ko.title==='치주물루 구단 채널, 새로운 영상 공개'){
  return {kind:'video',sourceTitle:plainTitle,caption:plainTitle,channel:'치주물루 구단 채널'};
 }
 if(article.type!=='video-update'||!/^치주물루(?:·.+전 하이라이트 공개| 경기 하이라이트 등록)$/.test(article.ko.title))return null;
 const withoutSeries=plainTitle.replace(/^(?:\*[^*]{1,40}\*\s*)?(?:\[[^\]]{1,65}\]\s*)/u,'');
 if(!withoutSeries.includes('하이라이트'))return null;
 // Quote the recorded upload caption. A YouTube label does not establish match facts.
 return {kind:'highlight',sourceTitle:plainTitle,caption:withoutSeries,channel:'치주물루 구단 채널'};
}

function scheduledMembers(article,ctx){
 const count=Number(article.ko.subtitle.match(/^(\d+)경기 일정$/)?.[1]);
 if(!count||count>160)return null;
 const rows=article.ko.paragraphs.flatMap(line=>line.split(' / '));
 if(rows.length!==count)return null;
 const members=[];
 for(const row of rows){
  const [title,league,...parts]=row.split(' · ');
  const date=parts.find(isDay);
  if(!date||league!==competitionNames[article.competition])return null;
  const matches=ctx.scheduleTitles.get(article.competition+'|'+date+'|'+title);
  if(matches?.length!==1)return null;
  members.push(matches[0]);
 }
 return new Set(members.map(f=>f.id)).size===count?members:null;
}

function openingEvidence(article,cup,dates){
 if(!cup?.updatedAt||cup.updatedAt>article.acceptedAt.slice(0,10))return null;
 const info=Object.fromEntries(cup.infoKo||[]),english=Object.fromEntries(cup.infoEn||[]);
 const window=typeof info['개최 기간']==='string'&&info['개최 기간'].match(/^(\d{4})년 (\d{1,2})월 (\d{1,2})~(\d{1,2})일 \(개막 일정\)$/);
 if(!window)return null;
 const [year,month,first,last]=numbers(window);
 if(year!==cup.year)return null;
 const toDay=n=>[year,String(month).padStart(2,'0'),String(n).padStart(2,'0')].join('-');
 const start=toDay(first),end=toDay(last);
 if(!isDay(start)||!isDay(end)||!dates.includes(start)||dates.some(date=>date<start||date>end)||
  article.acceptedAt.slice(0,10)>start)return null;
 const teams=Number(typeof info['등록 팀 수']==='string'&&info['등록 팀 수'].match(/^총 (\d+)팀 \(발표 기준\)$/)?.[1]);
 const registered=Number.isSafeInteger(cup.registeredTeamCount)&&teams===cup.registeredTeamCount?teams:null;
 const prize=[info['우승 상금'],english['Winner’s prize']].map(items=>
  Array.isArray(items)?items.find(row=>row.hl===true)?.meta:null);
 const match=/^K(\d+)([MK])$/.exec(prize[0]);
 const amount=match&&prize[0]===prize[1]?Number(match[1])*kwachaFactor[match[2]]:0;
 const prizeText=amount>0&&Number.isSafeInteger(amount)?(amount%10000===0?amount/10000+'만':String(amount))+' 콰차':null;
 return {start,end,registered,prize:prizeText};
}

function roundupEvidence(article,ctx){
 const league=competitionNames[article.competition];
 if(!league||article.ko.title!==(article.competition==='league'?'리그':article.competition==='faCup2627'?'FA컵':league)+' 일정 종합')return null;
 const members=scheduledMembers(article,ctx);
 if(!members)return null;
 const dates=[...new Set(members.map(f=>f.date))].sort(compare);
 const start=dates[0],end=dates.at(-1);
 if(members.every(f=>f.postponed)){
  const count=members.length;
  const weekend=dates.length===2&&new Date(start).getUTCDay()===6&&Date.parse(end)-Date.parse(start)===86400000;
  const scope=weekend?ctx.snapshot.facts.filter(f=>f.kind==='match'&&f.competition===article.competition&&dates.includes(f.date)):[];
  const all=scope.length>=count&&scope.every(f=>{
   const row=ctx.byId.get(f.id);
   return f.postponed&&row&&fixtureFor(row,ctx)&&row.type==='schedule'&&
    /전 연기 확인$/.test(row.ko.title)&&/연기/.test(publishedBody(row,'ko'));
  });
  return {kind:'roundup-postponed',league,start,end,count:all?scope.length:count,weekend,all,
   pending:(all?scope:members).every(f=>unpublishedReplacement(f,ctx))};
 }
 const opening=openingEvidence(article,ctx.cups.get(article.competition),dates);
 const first=members.slice().sort((a,b)=>compare(a.date,b.date)||compare(a.id,b.id))[0];
 return {kind:'roundup',league,start,end,count:members.length,opening,
  pair:matchNames(first).join('·')+'전',scheduled:members.every(f=>!f.postponed)};
}

const leagueResult=f=>f.kind==='match'&&f.competition==='league'&&f.resolved&&['score','forfeit'].includes(f.result?.kind);
const teamPoints=f=>{const [a,b]=scoreFor(f,f.home===CLUB?'home':'away');return a>b?3:a===b?1:0;};
function reportEvidence(article,ctx){
 const ko=publishedBody(article,'ko'),en=publishedBody(article,'en');
 const week=article.id.match(/^league:weekly-report-round(\d+)$/);
 if(week&&article.type==='weekly-report'&&
  article.ko.title.startsWith('NRFA 리그 원 '+Number(week[1])+'라운드 종합 리포트')){
  const rows=ctx.snapshot.facts.filter(f=>f.competition==='league'&&f.kind==='match'&&f.round==='round'+week[1]);
  const official=rows.filter(f=>leagueResult(f)&&(!f.date||f.date<=article.acceptedAt.slice(0,10)));
  const totals=article.ko.subtitle.match(/^(\d+)\/(\d+)경기 결과 확인$/);
  if(!totals||Number(totals[1])!==official.length||Number(totals[2])!==rows.length)return null;
  const admin=official.filter(f=>f.club&&f.result.kind==='forfeit');
  const points=admin.reduce((sum,f)=>sum+teamPoints(f),0);
  const games=official.filter(f=>f.result.kind==='score');
  const goals=games.reduce((sum,f)=>sum+f.result.score[0]+f.result.score[1],0);
  const confirmedAdmin=admin.length>0&&ko.includes('치주물루의 '+admin.length+'경기는 모두 몰수로 기록됐다.')&&ko.includes('치주물루 몫은 '+points+'점이다.');
  const confirmedGoals=games.length>0&&ko.includes('그라운드에서 치른 '+games.length+'경기에서는 모두 '+goals+'골이 나왔다.');
  if(!confirmedAdmin&&!confirmedGoals)return null;
  return {kind:'weekly',round:Number(week[1]),points:confirmedAdmin?points:null,forfeits:confirmedAdmin?admin.length:null,games:confirmedGoals?games.length:null,goals:confirmedGoals?goals:null};
 }
 const month=article.id.match(/^league:monthly-report-(\d{4})-(0[1-9]|1[0-2])$/);
 if(!month||article.type!=='monthly-report'||article.ko.title!==month[1]+'년 '+Number(month[2])+'월 NRFA 리그 원 결산')return null;
 const official=ctx.snapshot.facts.filter(f=>leagueResult(f)&&f.date?.startsWith(month[1]+'-'+month[2]));
 const club=official.filter(f=>f.club),points=club.reduce((sum,f)=>sum+teamPoints(f),0);
 const games=official.filter(f=>f.result.kind==='score');
 const goals=games.reduce((sum,f)=>sum+f.result.score[0]+f.result.score[1],0);
 if(!club.length||!games.length||!ko.includes('리그 경기는 '+club.length+'경기다.')||
  !ko.includes('공식 승점은 '+points+'점이다.')||!en.includes('took '+points+' points from '+club.length+' confirmed league results')||
  !ko.includes(games.length+'경기에서는 '+goals+'골이 나왔다.')||!en.includes(games.length+' games on the pitch produced '+goals+' goals'))return null;
 return {kind:'monthly',year:Number(month[1]),month:Number(month[2]),clubGames:club.length,points,games:games.length,goals};
}

export function headlineContext(feed,site,articles){
 const current=snapshot(site,{observedAt:feed.generatedAt});
 const matches=new Map(current.facts.filter(f=>f.kind==='match').map(f=>[f.id,f]));
 const rawMatches=new Map();
 for(const rows of Object.values({...site.scheduledRounds,...site.roundsData})){
  for(const row of rows)if(row.fixtureId&&row.movedToWeek==null)rawMatches.set('league:'+row.fixtureId,row);
 }
 for(const cup of site.cups)for(const round of cup.rounds)for(const row of round.matches)if(row.id)rawMatches.set(cup.id+':'+row.id,row);
 const ctx={snapshot:current,matches,rawMatches,byId:new Map(articles.map(a=>[a.id,a])),
  cups:new Map(site.cups.map(c=>[c.id,c])),leagueTeams:new Map(site.leagueData.map(t=>[t.nameEn,t])),
  localize:playerNameLocalizer(site.playerDirectory,site.nameAliases,site.squadData),scheduleTitles:new Map()};
 for(const f of matches.values()){
  if(!f.resolved||f.result||!f.date)continue;
  const rule=ruleArticle(f,'schedule',ctx);
  if(!rule)continue;
  const key=f.competition+'|'+f.date+'|'+rule.ko.title;
  const rows=ctx.scheduleTitles.get(key)||[];
  rows.push(f);
  ctx.scheduleTitles.set(key,rows);
 }
 return ctx;
}

function lineupEvidence(article,ctx){
 const f=fixtureFor(article,ctx);
 if(!f?.lineup||!f.club||f.result||f.postponed)return null;
 const rule=ruleArticle(f,'lineup',ctx);
 if(!rule||rule.ko.title!==article.ko.title||
  !article.ko.paragraphs.includes(rule.ko.paragraphs[0]))return null;
 const opponent=editorial.short(f.home===CLUB?f.awayKo:f.homeKo);
 const formation=cleanHeadlineText(f.lineup.formation);
 const players=f.lineup.players.length;
 if(!formation||!/^\d(?:-\d){1,4}$/.test(formation)||
  formation.split('-').reduce((sum,position)=>sum+Number(position),0)!==10||
  !article.ko.paragraphs.some(line=>line.includes('포메이션은 '+formation+'이다')))return null;
 return {kind:'lineup',opponent,formation,players};
}

export function extractHeadlineEvidence(article,ctx){
 if(article.hybridCopy===true||/^\[정정\]/.test(article.ko.title))return null;
 switch(article.type){
  case 'video':case 'video-update':return videoEvidence(article);
  case 'rank-change':return rankEvidence(article,ctx);
  case 'result':case 'qualifier':case 'scorers':return resultEvidence(article,ctx);
  case 'lineup':return lineupEvidence(article,ctx);
  case 'schedule':case 'fixture':return scheduleEvidence(article,ctx);
  case 'schedule-roundup':return roundupEvidence(article,ctx);
  case 'weekly-report':case 'monthly-report':return reportEvidence(article,ctx);
  default:return null;
 }
}
