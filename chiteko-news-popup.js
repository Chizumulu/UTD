import {chitekoArticleTimestamp,newBadgeUntil,validFigures} from './chiteko-public-feed.js';
export {newBadgeUntil};
// 3-F standalone news dialog. Explicit opt-in mount/open only; no startup or notice hooks.
export const NEWS_LABELS={ko:{brand:'치테코 뉴스',tag:'CHITEKO NEWS',intro:'북부 축구의 모든 순간',top:'오늘의 주요 뉴스',latest:'최신 소식',all:'크게 보기',detail:'자세히 보기',back:'목록으로',close:'닫기',empty:'현재 새로 등록된 뉴스가 없어요.',input:'입력',published:'공개 확인',edit:'수정',video:'영상 시청',preview:'개발 미리보기 · 실제 발행 아님',club:'치주물루',league:'리그',faCup2627:'FA컵',mmbelwaCup:'음벨와컵',high:'주요 뉴스',medium:'일반 뉴스',low:'기타 소식',archive:'전체 뉴스'},en:{brand:'Chiteko News',tag:'CHITEKO NEWS',intro:'Every moment of Northern football',top:'Top stories',latest:'Latest news',all:'View larger',detail:'Read more',back:'Back to news',close:'Close',empty:'No new stories at the moment.',input:'Accepted',published:'Published',edit:'Updated',video:'Watch video',preview:'Development preview · not published',club:'Chizumulu',league:'League',faCup2627:'FA Cup',mmbelwaCup:'M’mbelwa Cup',high:'Top story',medium:'News',low:'Brief',archive:'All news'}};
export const newsText=(tag,cls,value)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(value!=null)e.textContent=String(value);return e;};
export const newsButton=(cls,label,fn)=>{const e=newsText('button',cls,label);e.type='button';e.addEventListener('click',fn);return e;};
const HOUR=3600000, DAY=24*HOUR, KST=9*HOUR;
export const NEWS_HIDDEN_KEY='nrfa-chiteko-news-hidden-until-v1';
export function newsHideUntil(mode,now=Date.now()){
 if(mode==='week')return now+7*DAY;
 if(mode==='today')return (Math.floor((now+KST)/DAY)+1)*DAY-KST;
 throw Error('Invalid news hide mode');
}
export function isNewsHidden(storage,now=Date.now()){
 try{
  const until=Number(storage.getItem(NEWS_HIDDEN_KEY));
  return Number.isSafeInteger(until)&&until>now&&until<=now+7*DAY;
 }catch{return false;}
}
const isTime=v=>typeof v==='string'&&v.length===24&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v;
const idOK=v=>typeof v==='string'&&/^[\w:.-][\w: .’'-]{0,299}$/.test(v);
const videoIdPattern=/^[\w-]{11}$/;
const youtubeHosts=new Set(['youtube.com','www.youtube.com','m.youtube.com','music.youtube.com','youtube-nocookie.com','www.youtube-nocookie.com']);
const thumbnailHosts=new Set(['i.ytimg.com','img.youtube.com','i1.ytimg.com','i2.ytimg.com','i3.ytimg.com','i4.ytimg.com']);
const thumbnailSizes=[
 {name:'maxresdefault',width:640,height:360},
 {name:'hqdefault',width:320,height:180},
 {name:'mqdefault',width:240,height:135}
];
function mediaURL(value){
 if(typeof value!=='string')return null;
 try{
  const url=new URL(value);
  return ['https:','http:'].includes(url.protocol)&&!url.username&&!url.password&&!url.port?url:null;
 }catch{return null;}
}
function youtubeVideoId(value){
 const url=mediaURL(value);
 if(!url)return null;
 const parts=url.pathname.replace(/^\/|\/$/g,'').split('/');
 let id;
 if(url.hostname==='youtu.be'&&parts.length===1)id=parts[0];
 if(youtubeHosts.has(url.hostname)){
  if(parts.length===1&&parts[0]==='watch'&&url.searchParams.getAll('v').length===1)id=url.searchParams.get('v');
  if(parts.length===2&&['embed','shorts','live','v'].includes(parts[0]))id=parts[1];
 }
 return typeof id==='string'&&videoIdPattern.test(id)?id:null;
}
export function chitekoVideoMedia(article){
 const videoArticle=article.competition==='video'||['video','video-update'].includes(article.type);
 const links=Array.isArray(article.links)?article.links:[];
 let videoSource;
 for(const link of links){
  if(!videoArticle&&link?.kind!=='video')continue;
  const id=youtubeVideoId(link?.url);
  if(id){videoSource={id,thumbnailUrl:link.thumbnailUrl};break;}
 }
 const articleId=videoArticle&&/^video:[\w-]{11}$/.test(article.id)?article.id.slice(6):null;
 const id=typeof article.videoId==='string'&&videoIdPattern.test(article.videoId)?article.videoId:
  youtubeVideoId(article.videoUrl)||videoSource?.id||articleId;
 if(!id)return null;
 const saved=mediaURL(article.thumbnailUrl??videoSource?.thumbnailUrl);
 const savedPath=saved?.pathname.match(/^\/vi(?:_webp)?\/([\w-]{11})\/(maxresdefault|hqdefault|mqdefault)\.(jpg|webp)$/);
 const matching=saved?.protocol==='https:'&&thumbnailHosts.has(saved.hostname)&&savedPath?.[1]===id;
 const thumbnails=thumbnailSizes.flatMap(size=>{
  const url='https://i.ytimg.com/vi/'+id+'/'+size.name+'.jpg';
  const savedUrl=matching&&savedPath[2]===size.name?saved.href:null;
  return savedUrl&&savedUrl!==url?[{...size,url:savedUrl},{...size,url}]:[{...size,url}];
 });
 return {
  watchUrl:'https://www.youtube.com/watch?v='+id,
  embedUrl:'https://www.youtube-nocookie.com/embed/'+id+'?autoplay=1&playsinline=1',
  thumbnails
 };
}
function attachVideoThumbnail(wrap,fallback,media,eager){
 const thumb=newsText('img','ctn-thumb');
 thumb.alt='';
 thumb.decoding='async';
 thumb.loading=eager?'eager':'lazy';
 if(eager)thumb.fetchPriority='high';
 thumb.referrerPolicy='no-referrer';
 fallback.hidden=true;
 let attempt=0;
 function showNext(){
  const next=media.thumbnails[attempt];
  if(next){thumb.src=next.url;return;}
  thumb.remove();
  fallback.hidden=false;
 }
 thumb.addEventListener('load',()=>{
  const size=media.thumbnails[attempt];
  // Some missing thumbnails decode as small JPEG placeholders.
  if(thumb.naturalWidth>=size.width&&thumb.naturalHeight>=size.height){
   thumb.classList.add('ctn-thumb-ready');
  }else{
   attempt++;
   showNext();
  }
 });
 thumb.addEventListener('error',()=>{
  attempt++;
  showNext();
 });
 wrap.append(thumb);
 showNext();
}
const valid=a=>a&&idOK(a.id)&&['league','faCup2627','mmbelwaCup','video'].includes(a.competition)&&['high','medium','low'].includes(a.importance)&&isTime(a.acceptedAt??a.publishedAt)&&isTime(a.updatedAt)&&a.updatedAt>=(a.acceptedAt??a.publishedAt)&&(a.firstPublishedAt==null||(isTime(a.firstPublishedAt)&&a.firstPublishedAt>=(a.acceptedAt??a.publishedAt)))&&['ko','en'].every(l=>typeof a[l]?.title==='string'&&a[l].title.trim()&&typeof a[l].subtitle==='string'&&Array.isArray(a[l].paragraphs)&&a[l].paragraphs.every(p=>typeof p==='string'))&&(!a.status||a.status==='active'||a.status==='archived');
function crestURL(value){
 try{if(typeof value!=='string'||!value||/[\\?#]/.test(value))return null;const u=new URL(value,document.baseURI),base=new URL('.',document.baseURI);if(u.origin!==base.origin||!u.pathname.startsWith(base.pathname)||!/\.([a-z]+)$/i.test(u.pathname)||!/\.(webp|png|svg|jpe?g)$/i.test(u.pathname))return null;return u.href;}catch{return null;}
}
const stampFormatters=new Map();
function stamp(v,lang){
 if(!isTime(v))return '';
 if(!stampFormatters.has(lang))stampFormatters.set(lang,new Intl.DateTimeFormat(lang==='ko'?'ko-KR':'en-GB',{timeZone:lang==='ko'?'Asia/Seoul':'Africa/Blantyre',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}));
 const parts=stampFormatters.get(lang).formatToParts(new Date(v));
 const m=Object.fromEntries(parts.map(p=>[p.type,p.value]));return m.year+'.'+m.month+'.'+m.day+' '+m.hour+':'+m.minute+' '+(lang==='ko'?'KST':'CAT');
}
export function chitekoStories(rows){
 const seen=new Set();
 return (Array.isArray(rows)?rows:[]).filter(a=>valid(a)&&!seen.has(a.id)&&seen.add(a.id));
}
const validMatchdayRows=matchday=>Array.isArray(matchday?.matches)?matchday.matches.filter(m=>m&&typeof m.homeEn==='string'&&m.homeEn.trim()&&typeof m.awayEn==='string'&&m.awayEn.trim()).slice(0,40):[];
 function img(src,alt,cls){
  const el=newsText('img',cls);el.alt=alt;el.decoding='async';el.loading='lazy';el.src=src;return el;
 }
function matchdayTeam(m,side,lang,shortNames){
 const wrap=newsText('div','ctn-matchday-team');
 const name=lang==='ko'?(m[side+'Ko']||m[side+'En']):m[side+'En'];
 const display=shortNames?.get(m[side+'En'])?.[lang==='ko'?'shortKo':'shortEn']||name;
 const src=crestURL(m[side+'Crest']);
 if(src){const el=img(src,'','ctn-matchday-crest');el.addEventListener('error',()=>el.remove(),{once:true});wrap.append(el);}
 if(display!==name)wrap.title=name;
 wrap.append(newsText('span','',display));return wrap;
}
const matchScore=m=>Array.isArray(m.score)&&m.score.length===2&&m.score.every(n=>Number.isInteger(n)&&n>=0)?m.score.join(' : '):null;
const finishedMatch=m=>!m.live&&(!!matchScore(m)||['home','away'].includes(m.winnerSide));

export function renderChitekoMatchday(matchday,lang,{editorial=false,shortNames=null}={}){
  const dayRows=validMatchdayRows(matchday);
  if(!dayRows.length)return null;
  const ko=lang==='ko',section=newsText('section','ctn-matchday'+(shortNames?' ctn-matchday-compact':''));
  const head=newsText('h3','ctn-matchday-title',ko?'오늘의 경기':'Today’s matches');
  const sub=newsText('p','ctn-matchday-date',(matchday.date||'')+' · '+dayRows.length+(ko?'경기':dayRows.length===1?' match':' matches'));
  section.append(head,sub);
  const grid=newsText('div','ctn-matchday-grid');
  for(const m of dayRows){
   const card=newsText('article','ctn-matchday-card'),meta=newsText('div','ctn-matchday-meta');
   meta.append(newsText('span','',ko?m.labelKo:m.labelEn));
   if(m.club)meta.append(newsText('span','ctn-club',NEWS_LABELS[lang].club));
   card.append(meta);
   const line=newsText('div','ctn-matchday-line');
   const score=matchScore(m);
   const winner=['home','away'].includes(m.winnerSide)?m.winnerSide:null;
   const middle=newsText('div','ctn-matchday-middle');
   middle.append(newsText('strong','ctn-matchday-score',score||(!winner?'VS':ko?'승패 확인':'Winner confirmed')));
   if(score&&m.forfeit&&!editorial)middle.append(newsText('span','',ko?'몰수':'Forfeit'));
   else if(score&&typeof m.pso==='string'&&/^\d+:\d+$/.test(m.pso))middle.append(newsText('span','',(ko?'승부차기 ':'Pens ')+m.pso));
   else if(!score&&winner)middle.append(newsText('span','',ko?(winner==='home'?'홈 승리':'원정 승리'):(winner==='home'?'Home win':'Away win')));
   if(editorial){
    card.dataset.status=m.forfeit?'forfeit':score||winner?'result':'scheduled';
    const status=m.forfeit?(ko?'몰수':'Forfeit'):score||winner?(ko?'결과':'Result'):(ko?'예정':'Scheduled');
    meta.append(newsText('span','ctn-match-status',status));
    if(!score&&!winner&&m.forfeit)middle.firstChild.textContent='—';
   }
   line.append(matchdayTeam(m,'home',lang,shortNames),middle,matchdayTeam(m,'away',lang,shortNames));card.append(line,newsText('p','ctn-matchday-time',ko?m.timeKo:m.timeEn));grid.append(card);
  }
  section.append(grid);return section;
 }

function renderPopupScoreboard(matchday,results,fixtures,lang,shortNames){
 const ko=lang==='ko',section=newsText('section','ctn-matchday ctn-scoreboard');
 section.append(newsText('h3','ctn-matchday-title',ko?'오늘의 주요 경기':'Featured matches'));
 const todayHasPlay=fixtures.some(m=>m.live||finishedMatch(m));
 for(const {rows,title,date} of [
  {rows:results,title:ko?'어제 결과':'Yesterday’s results',date:matchday.yesterday},
  {rows:fixtures,title:todayHasPlay?(ko?'오늘 경기':'Today’s matches'):(ko?'오늘 일정':'Today’s fixtures'),date:matchday.date}
 ]){
  if(!rows.length)continue;
  const group=newsText('section','ctn-score-group'),heading=newsText('h4','ctn-score-heading',title);
  if(/^\d{4}-\d{2}-\d{2}$/.test(date)){
   const stamp=newsText('time','',date.slice(5).replace('-','.'));stamp.dateTime=date;heading.append(stamp);
  }
  group.append(heading);
  const line=m=>{
   const row=newsText('div','ctn-score-row');
   if(m.club)row.dataset.club='true';
   const finished=finishedMatch(m),score=matchScore(m),middle=newsText('div','ctn-score-mid');
   const time=(ko?m.timeKo:m.timeEn)?.split(' (')[0];
   const winner=m.winnerSide==='home'?(ko?'홈 승리':'Home win'):(ko?'원정 승리':'Away win');
   const state=finished?(m.forfeit?(ko?'몰수':'Forfeit'):(ko?'종료':'FT')):m.live?(ko?'진행 중':'Live'):(ko?'예정':'Scheduled');
   middle.append(newsText('strong','ctn-score-value',finished?(score||winner):m.live?(score||'VS'):time),
    newsText('span','ctn-score-status',state));
   if(finished&&typeof m.pso==='string'&&/^\d+:\d+$/.test(m.pso))middle.append(newsText('span','', (ko?'승부차기 ':'Pens ')+m.pso));
   row.append(matchdayTeam(m,'home',lang,shortNames),middle,matchdayTeam(m,'away',lang,shortNames),
    newsText('span','ctn-score-round',ko?m.labelKo:m.labelEn));
   return row;
  };
  group.append(...rows.slice(0,2).map(line));
  if(rows.length>2){
   const details=newsText('details','ctn-score-extra');
   const count=rows.length-2;
   details.append(newsText('summary','',ko?`경기 ${count}개 더 보기`:`More matches (${count})`),...rows.slice(2).map(line));
   group.append(details);
  }
  section.append(group);
 }
 return section;
}

function firstPublication(a){
 return a.firstPublishedAt??(!Object.hasOwn(a,'firstPublishedAt')?a.publishedAt:null);
}
export function chitekoDisplayDate(a,preview){
 return chitekoArticleTimestamp(a,preview)?.value??'';
}
const importancePoints=a=>Number.isFinite(a.points)?a.points:0;

export function sortChitekoLatest(rows,preview=false){
 return [...rows].sort((a,b)=>{
  if(!preview){
   const publishedOrder=(firstPublication(b)??'').localeCompare(firstPublication(a)??'');
   if(publishedOrder)return publishedOrder;
  }
  return chitekoDisplayDate(b,preview).localeCompare(chitekoDisplayDate(a,preview))||
   (!preview&&importancePoints(b)-importancePoints(a))||a.id.localeCompare(b.id);
 });
}

function isRecentClubStory(a,preview,now){
 return a.club===true&&a.status!=='archived'&&a.firstPublishedAt&&newBadgeUntil(a,preview,now);
}
export function rankChitekoTopStories(rows,preview=false,now=Date.now()){
 if(preview)return rows;
 const recent=[],other=[];
 for(const a of rows)(isRecentClubStory(a,preview,now)?recent:other).push(a);
 recent.sort((a,b)=>b.firstPublishedAt.localeCompare(a.firstPublishedAt)||importancePoints(b)-importancePoints(a));
 return recent.concat(other);
}

export function freshPopupStories(articles,archive,preview,now=Date.now()){
 if(preview)return [];
 return chitekoStories([...articles,...archive]).filter(a=>newBadgeUntil(a,false,now));
}

let newBadgeTimer=null,newBadgeDeadline=Infinity;
function expireNewsBadges(){
 clearTimeout(newBadgeTimer);newBadgeTimer=null;newBadgeDeadline=Infinity;
 const now=Date.now();
 for(const node of document.querySelectorAll('.ctn-new-badge[data-new-until]')){
  const end=Number(node.dataset.newUntil);
  if(end<=now)node.remove();else scheduleBadgeExpiry(end);
 }
}
function scheduleBadgeExpiry(deadline){
 if(deadline>=newBadgeDeadline)return;
 clearTimeout(newBadgeTimer);newBadgeDeadline=deadline;
 newBadgeTimer=setTimeout(expireNewsBadges,Math.max(0,deadline-Date.now()));
}
if(typeof document!=='undefined')document.addEventListener('visibilitychange',()=>{
 if(!document.hidden)expireNewsBadges();
});
export function newsNewBadge(a,preview=false){
 const end=newBadgeUntil(a,preview);if(!end)return null;
 const badge=newsText('span','ctn-new-badge','NEW');badge.dataset.newUntil=String(end);
 scheduleBadgeExpiry(end);return badge;
}
const quotePattern = value => value.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
function popupTitle(article,lang,shortNames){
 const title=article[lang].title;
 if(article.headlineOriginal)return title;
 const names=new Map();
 for(const name of Array.isArray(article.teams)?article.teams:[]){
  const team=shortNames.get(name);
  if(!team)continue;
  const full=team[lang];
  const short=team[lang==='ko'?'shortKo':'shortEn'];
  for(const alias of [full,full.replace(/ FC$/i,'')]){
   if(alias&&alias!==short)names.set(alias.toLowerCase(),short);
  }
 }
 if(!names.size)return title;
 const alternatives=[...names.keys()].sort((a,b)=>b.length-a.length).map(quotePattern).join('|');
 // Korean particles can directly follow a club name (e.g. 마스터즈전).
 const pattern=new RegExp('(?<![\\p{L}\\p{N}])(?:'+alternatives+')'+(lang==='en'?'(?![\\p{L}\\p{N}])':''),'giu');
 return title.replace(pattern,name=>names.get(name.toLowerCase()));
}

// Display-only match facts from the frozen article, never a guessed score.
function popupMatchSummary(a,lang){
 const ko=lang==='ko',teams=a.teams;
 if(!Array.isArray(teams)||teams.length!==2||a.competition==='video')return null;
 const names=teams.map(t=>t.replace(/\s+FC$/i,'').trim());
 const en=a.en.title,kr=a.headlineOriginal?.title??a.ko.title;
 const sub=a.en.subtitle,koSub=a.headlineOriginal?.subtitle??a.ko.subtitle;
 const text=a.ko.paragraphs.join(' ');
 if(['schedule','fixture'].includes(a.type)&&/\bpostponed\b/i.test(en)&&/연기/.test(kr)){
  const pending=/일정\s*미정/.test(a.ko.title);
  return {value:ko?'연기':'Postponed',status:pending?(ko?'일정 미정':'Date TBD'):'',kind:'postponed'};
 }
 if(!['result','scorers'].includes(a.type))return null;
 // Administrative result is winner-first in the published English title.
 if(/\| Administrative result$/.test(sub)&&/몰수 경기$/.test(koSub)){
  const match=en.match(/^(.+) awarded (\d{1,2})-(\d{1,2}) forfeit win against (.+)$/i);
  if(!match||!text.includes(match[2]+'-'+match[3]+' 몰수승'))return null;
  const winner=names.findIndex(n=>n.toLowerCase()===match[1].toLowerCase());
  const loser=names.findIndex(n=>n.toLowerCase()===match[4].toLowerCase());
  if(winner<0||loser<0||winner===loser||Number(match[2])<=Number(match[3]))return null;
  const score=winner===0?[match[2],match[3]]:[match[3],match[2]];
  return {value:score.join(' : '),status:ko?'몰수':'Forfeit',kind:'forfeit'};
 }
 // Normal results only when the published home-first score names both teams.
 const score=sub.split(' | ').at(-1)?.match(new RegExp('^'+quotePattern(names[0])+' (\\d{1,2})-(\\d{1,2}) '+quotePattern(names[1])+'{language:lang,preview=false,crestByTeam={},clubCrest='./dd.svg',allowThumbnails=true,shortNames=new Map()}){
 const label=a=>a.competition==='video'?(lang==='ko'?'영상':'Video'):NEWS_LABELS[lang][a.competition];
 function visual(a,large=false,video=chitekoVideoMedia(a)){
  const wrap=newsText('div','ctn-visual'+(large?' ctn-visual-large':'')+(video?' ctn-video-visual':''));
  const crests=(Array.isArray(a.teams)?a.teams:[]).slice(0,2).map(t=>({name:t,src:crestURL(Object.hasOwn(crestByTeam,t)?crestByTeam[t]:null)})).filter(t=>t.src);
  if(!crests.length&&a.club&&crestURL(clubCrest))crests.push({name:NEWS_LABELS[lang].club,src:crestURL(clubCrest)});
  const fallback=newsText('div','ctn-crests');for(const c of crests){const e=img(c.src,c.name,'ctn-crest');e.addEventListener('error',()=>e.remove(),{once:true});fallback.append(e);}
  if(!crests.length)fallback.append(newsText('span','ctn-symbol',a.competition==='video'?'▶':a.competition==='league'?'⚽':'🏆'));
  wrap.append(fallback);
  if(video&&allowThumbnails)attachVideoThumbnail(wrap,fallback,video,large);
  if(video){const play=newsText('span','ctn-play','▶');play.setAttribute('aria-hidden','true');wrap.append(play);}
  return wrap;
 }
 function detailVisual(a,video){
  const wrap=visual(a,true,video);
  if(!video)return wrap;
  const title=`${NEWS_LABELS[lang].video}: ${a[lang].title}`;
  const trigger=newsButton('ctn-video-trigger',null,()=>{
   const player=document.createElement('iframe');
   player.className='ctn-video-player';
   player.title=title;
   player.src=video.embedUrl;
   player.referrerPolicy='strict-origin-when-cross-origin';
   player.allow='autoplay; encrypted-media; picture-in-picture';
   player.allowFullscreen=true;
   trigger.hidden=true;
   wrap.classList.add('ctn-video-playing');
   wrap.append(player);
   player.focus();
   const observer=new ResizeObserver(()=>{
    if(wrap.getClientRects().length)return;
    observer.disconnect();
    player.remove();
    wrap.classList.remove('ctn-video-playing');
    trigger.hidden=false;
   });
   observer.observe(wrap);
  });
  trigger.setAttribute('aria-label',title);
  wrap.append(trigger);
  return wrap;
 }
 function meta(a){
  const t=NEWS_LABELS[lang],el=newsText('div','ctn-meta'),acceptedAt=a.acceptedAt??a.publishedAt;
  const primary=chitekoArticleTimestamp(a,preview);
  function add(label,value){
   const time=newsText('time','',label+' '+stamp(value,lang));time.dateTime=value;el.append(time);
  }
  if(primary)add(t[primary.kind],primary.value);
  if(a.updatedAt!==acceptedAt)add(t.edit,a.updatedAt);
  return el;
 }
 function tags(a){const el=newsText('div','ctn-tags');el.append(newsText('span','ctn-category',label(a)),newsText('span','ctn-priority',NEWS_LABELS[lang][a.importance]));if(a.club)el.append(newsText('span','ctn-club',NEWS_LABELS[lang].club));const badge=newsNewBadge(a,preview);if(badge)el.append(badge);return el;}
 function row(a,hero=false,onOpen){
  const t=NEWS_LABELS[lang],copy=a[lang],video=chitekoVideoMedia(a);
  const el=newsText('article','ctn-story'+(hero?' ctn-hero':'')+(video?' ctn-video-story':''));
  el.append(visual(a,hero,video));const body=newsText('div','ctn-story-body');body.append(tags(a),newsText(hero?'h3':'h4','ctn-story-title',copy.title),newsText('p','ctn-subtitle',copy.subtitle),meta(a));
  if(hero)body.append(newsText('p','ctn-excerpt',copy.paragraphs[0]||''));
  body.append(newsButton('ctn-read',t.detail,()=>onOpen(a.id)));el.append(body);return el;
 }
 function popupRow(a,index,onOpen){
  const video=chitekoVideoMedia(a);
  const item=newsText('article','ctn-story ctn-popup-story'+(index===0?' ctn-hero':'')+(video?' ctn-video-story':''));
  if(index<2)item.classList.add('ctn-popup-lead');
  if(index===2)item.classList.add('ctn-popup-secondary');
  if(video){
   const graphic=visual(a,false,video);
   graphic.setAttribute('aria-hidden','true');
   item.append(graphic);
  }else{
   const logos=(Array.isArray(a.teams)?a.teams:[]).slice(0,2)
    .map(team=>crestURL(Object.hasOwn(crestByTeam,team)?crestByTeam[team]:null)).filter(Boolean);
   if(!logos.length&&a.club&&crestURL(clubCrest))logos.push(crestURL(clubCrest));
   if(logos.length){
    const strip=newsText('div','ctn-popup-crests');
    const summary=index<3&&logos.length===2?popupMatchSummary(a,lang):null;
    for(const [i,src] of logos.entries()){
     const crest=img(src,'','ctn-crest');
     crest.addEventListener('error',()=>{crest.remove();strip.querySelector('.ctn-popup-match-summary')?.remove();},{once:true});
     strip.append(crest);
     if(i===0&&summary){
      const middle=newsText('span','ctn-popup-match-summary');
      middle.dataset.kind=summary.kind;
      middle.append(newsText('strong','',summary.value));
      if(summary.status)middle.append(newsText('small','',summary.status));
      strip.append(middle);
     }
    }
    item.append(strip);
   }
  }
  const body=newsText('div','ctn-story-body');
  const title=newsText('h4','ctn-story-title');
  const open=newsButton('ctn-read',null,()=>onOpen(a.id));
  open.append(newsText('span','ctn-popup-title-text',popupTitle(a,lang,shortNames)));title.append(open);
  if(video){
   body.append(tags(a),title);
   if(a[lang].subtitle.trim()&&a[lang].subtitle.trim()!==a[lang].title.trim())body.append(newsText('p','ctn-subtitle',a[lang].subtitle));
   body.append(meta(a));
   item.append(body);
   return item;
  }
  const mobileMeta=newsText('div','ctn-popup-mobile-meta');
  mobileMeta.append(newsText('span','',label(a)));
  const primary=chitekoArticleTimestamp(a,preview);
  if(!preview&&primary){
   const time=newsText('time','',stamp(primary.value,lang));
   time.dateTime=primary.value;
   time.title=NEWS_LABELS[lang][primary.kind]+' '+time.textContent;
   time.setAttribute('aria-label',time.title);
   mobileMeta.append(time);
  }
  const badge=newsNewBadge(a,preview);
  if(badge)mobileMeta.append(badge);
  body.append(tags(a),title,mobileMeta);
  if(index<3&&primary){
   const time=newsText('time','ctn-popup-desktop-time',NEWS_LABELS[lang][primary.kind]+' '+stamp(primary.value,lang));
   time.dateTime=primary.value;body.append(time);
  }
  item.append(body);
  return item;
 }
 function detail(a,headingTag='h2'){
  const t=NEWS_LABELS[lang],d=newsText('article','ctn-detail');
  const title=newsText(headingTag,'ctn-detail-title',a[lang].title);title.tabIndex=-1;
  const video=chitekoVideoMedia(a);
  d.append(tags(a),title,newsText('p','ctn-subtitle',a[lang].subtitle),meta(a),detailVisual(a,video));
  for(const p of a[lang].paragraphs)d.append(newsText('p','ctn-paragraph',p));
  if(a.figures?.length&&validFigures(a.figures)){
   const table=newsText('table','ctn-stat-context');
   table.append(newsText('caption','',lang==='ko'?'치주물루 순위표 변화':'Chizumulu in the league table'));
   const header=table.createTHead().insertRow();
   for(const name of (lang==='ko'?['항목','직전 집계','현재']:['','Previous update','Current update'])){
    const cell=newsText('th','',name);cell.scope='col';header.append(cell);
   }
   const body=table.createTBody();
   const labels=lang==='ko'?{rank:'순위',points:'승점'}:{rank:'Position',points:'Points'};
   for(const {kind,before,after} of a.figures){
    const row=body.insertRow(),label=newsText('th','',labels[kind]);label.scope='row';
    row.append(label,newsText('td','',String(before)),newsText('td','',String(after)));
   }
   d.append(table);
  }
  if(video){
   const link=newsText('a','ctn-watch ctn-video-external',lang==='ko'?'유튜브에서 보기 ↗':'Watch on YouTube ↗');
   link.href=video.watchUrl;link.target='_blank';link.rel='noopener noreferrer';d.append(link);
  }
  if(a.type==='weekly-report'&&a.links?.some(l=>l.kind==='report'&&l.url==='#/report')){
   const link=newsText('a','ctn-watch',lang==='ko'?'현재 주차별 리포트 보기 →':'View current weekly report →');
   link.href='#/report';link.addEventListener('click',()=>link.closest('dialog')?.close());d.append(link);
  }
  return d;
 }
 return {row,popupRow,detail,visual,meta};
}
export const NEWS_PAGE_SIZE=20;
export function appendNewsPages(rows,grid,more,render,start=NEWS_PAGE_SIZE){
 let cursor=0,observer;
 function append(size,focus=false){
  const page=document.createDocumentFragment();
  let first;
  for(const a of rows.slice(cursor,cursor+size)){
   const card=render(a);
   first??=card;
   page.append(card);
  }
  cursor+=page.childNodes.length;
  grid.append(page);
  more.hidden=cursor>=rows.length;
  if(more.hidden)observer?.disconnect();
  if(focus)first?.querySelector('.ctn-read')?.focus();
 }
 const click=()=>append(NEWS_PAGE_SIZE,true);
 more.addEventListener('click',click);
 append(start);
 if(!more.hidden&&typeof IntersectionObserver==='function'){
  observer=new IntersectionObserver(entries=>{
   // New cards move the sentinel out of range. Ignore stale observations.
   if(more.isConnected&&!more.hidden&&entries.some(e=>e.isIntersecting))append(NEWS_PAGE_SIZE);
  },{rootMargin:'160px'});
  observer.observe(more);
 }
 return ()=>{observer?.disconnect();more.removeEventListener('click',click);};
}
function enableSheetSwipe(handle,dialog){
 let drag=null;
 function reset(){
  drag=null;
  dialog.removeAttribute('data-dragging');
  dialog.style.removeProperty('--ctn-sheet-drag');
 }
 handle.addEventListener('pointerdown',event=>{
  if(!event.isPrimary||event.button!==0||drag)return;
  drag={id:event.pointerId,y:event.clientY};
  handle.setPointerCapture(event.pointerId);
  dialog.dataset.dragging='';
 });
 handle.addEventListener('pointermove',event=>{
  if(drag?.id===event.pointerId)dialog.style.setProperty('--ctn-sheet-drag',Math.max(0,event.clientY-drag.y)+'px');
 });
 handle.addEventListener('pointerup',event=>{
  if(drag?.id!==event.pointerId)return;
  const close=event.clientY-drag.y>=88;
  reset();
  if(close&&dialog.open)dialog.close();
 });
 handle.addEventListener('lostpointercapture',reset);
 handle.addEventListener('pointercancel',reset);
 dialog.addEventListener('close',reset);
}
export function createChitekoNewsPopup({articles=[],archive=articles,language='ko',preview=false,automatic=false,onNavigate=null,crestByTeam={},clubCrest='./dd.svg',allowThumbnails=true,matchday=null,teamNames=[],canOpen=null,onClose=null,onSnooze=null}={}){
 let lang=language==='en'?'en':'ko',mode='feed',selected=null,opener=null,disposed=false,navigation=0,focusHandoff=false;
 const dialog=newsText('dialog','ctn-dialog');dialog.setAttribute('aria-labelledby','ctn-title');dialog.setAttribute('aria-modal','true');
 const root=newsText('div','ctn-shell');dialog.append(root);
 const style=document.createElement('link');style.rel='stylesheet';const cssURL=new URL('./chiteko-news-popup.css',import.meta.url);cssURL.search=new URL(import.meta.url).search;style.href=cssURL.href;
 let ready=false;const loaded=new Promise((resolve,reject)=>{style.addEventListener('load',()=>{ready=true;resolve();},{once:true});style.addEventListener('error',()=>reject(Error('News styles unavailable')),{once:true});});
 // Do not show unstyled content or modify existing styles; only mount after CSS succeeds.
 document.head.append(style);
 let feed=chitekoStories(articles).filter(a=>a.status!=='archived'),history=chitekoStories(archive);
 const shortNames=new Map(teamNames.map(team=>[team.en,team]));
 const contentOptions=()=>createChitekoStoryRenderer({language:lang,preview,crestByTeam,clubCrest,allowThumbnails,shortNames});
 const dayRows=validMatchdayRows(matchday);
 const results=validMatchdayRows({matches:matchday?.results})
  .filter(finishedMatch)
  .sort((a,b)=>Number(!!b.club)-Number(!!a.club));
 const scoreboard=Array.isArray(matchday?.results);
 const hasMatchday=results.length>0||dayRows.length>0;
 const freshStories=()=>freshPopupStories(feed,history,preview);
 function popupStories(){
  const now=Date.now();
  const fresh=freshPopupStories(feed,history,preview,now);
  const recentClub=fresh.filter(a=>isRecentClubStory(a,preview,now));
  const candidates=chitekoStories([...feed,...recentClub]);
  const rows=rankChitekoTopStories(candidates,preview,now).slice(0,8);
  if(automatic&&fresh.length&&!fresh.some(a=>rows.some(row=>row.id===a.id))){
   return [...rows.slice(0,7),sortChitekoLatest(fresh)[0]];
  }
  return rows;
 }
 const handle=newsText('div','ctn-sheet-handle');handle.setAttribute('aria-hidden','true');
 enableSheetSwipe(handle,dialog);
 let stopPaging;
 function todaySection(compact=false){return renderChitekoMatchday(matchday,lang,{shortNames:compact?shortNames:null});}
 async function navigate(type,id){
  const sequence=++navigation;
  let handled;
  try{handled=onNavigate?await onNavigate({type,id}):false;}catch{}
  if(sequence!==navigation||disposed||!dialog.open)return;
  if(typeof handled==='function'){
   focusHandoff=true;
   dialog.close();
   handled();
   return;
  }
  if(handled===true){dialog.close();return;}
  mode=type==='article'?'detail':'all';selected=id||null;render();root.querySelector('.ctn-content-title')?.focus();
 }
 function render(){
  const t=NEWS_LABELS[lang],{row,popupRow,detail}=contentOptions();dialog.lang=lang;stopPaging?.();root.replaceChildren();
  root.append(handle);
  const header=newsText('header','ctn-header'),brand=newsText('div','ctn-brand');brand.append(newsText('span','ctn-kicker',t.tag),newsText('h2','ctn-brand-title',t.brand));brand.lastChild.id='ctn-title';brand.append(newsText('p','ctn-intro',t.intro));header.append(brand);
  const actions=newsText('div','ctn-header-actions');
  if(mode==='feed'&&onSnooze){
   const choices=newsText('div','ctn-dismiss-options');
   for(const [mode,label] of [['week',lang==='ko'?'7일간 보지 않기':'Hide for 7 days'],['today',lang==='ko'?'오늘 그만보기':'Hide for today']]){
    choices.append(newsButton('ctn-snooze',label,()=>{onSnooze(newsHideUntil(mode));dialog.close();}));
   }
   actions.append(choices);
  }
  actions.append(newsButton('ctn-close',t.close+' ×',()=>dialog.close()));header.append(actions);root.append(header);
  if(preview)root.append(newsText('p','ctn-preview',t.preview));
  const content=newsText('main','ctn-content'),heading=newsText('h3','ctn-content-title',mode==='feed'?t.top:mode==='all'?t.archive:t.detail);heading.tabIndex=-1;
  if(mode==='feed'&&hasMatchday){
   content.append(scoreboard?renderPopupScoreboard(matchday,results,dayRows,lang,shortNames):todaySection(true));
  }
  let list=[];
  if(mode==='feed')list=popupStories();
  if(mode==='all'){
   const catalog=chitekoStories([...feed,...history]);
   list=preview?catalog:sortChitekoLatest(catalog);
  }
  if(mode!=='feed'||list.length||!hasMatchday)content.append(heading);
  if(mode==='detail'){
   content.prepend(newsButton('ctn-back','‹ '+t.back,()=>{mode='feed';selected=null;render();root.querySelector('.ctn-content-title')?.focus();}));
   const a=[...feed,...history].find(a=>a.id===selected);
   if(a)content.append(detail(a,'h3'));
   else content.append(newsText('p','ctn-empty',t.empty));
  }else{
   if(!list.length&&!(mode==='feed'?hasMatchday:dayRows.length))content.append(newsText('p','ctn-empty',t.empty));
   else if(list.length||mode==='all'){
    const grid=newsText('div',mode==='feed'?'ctn-popup-stories':'ctn-grid');content.append(grid);
    if(mode==='feed'){
     const leads=newsText('div','ctn-popup-leads');
     if(list.length)grid.append(leads);
     list.forEach((a,index)=>(index<3?leads:grid).append(popupRow(a,index,id=>navigate('article',id))));
    }else{
     const today=todaySection();if(today)grid.prepend(today);
     const more=newsText('button','ctn-search-more',lang==='ko'?'더 보기':'Show more');more.type='button';
     content.append(more);
     stopPaging=appendNewsPages(list,grid,more,a=>row(a,false,id=>navigate('article',id)));
    }}
  }
  root.append(content);
  const foot=newsText('footer','ctn-footer');if(mode!=='feed'||!onSnooze)foot.append(newsText('span','ctn-footer-text',t.tag));
  foot.append(newsButton('ctn-all',mode==='feed'?t.all:t.back,()=>{if(mode==='feed')navigate('all');else{mode='feed';selected=null;render();root.querySelector('.ctn-content-title')?.focus();}}));root.append(foot);
 }
 dialog.addEventListener('close',()=>{stopPaging?.();navigation++;if(!focusHandoff&&opener?.isConnected)opener.focus({preventScroll:true});focusHandoff=false;opener=null;if(!disposed&&typeof onClose==='function')onClose({news:feed.length>0,matchday:hasMatchday});});
 dialog.addEventListener('click',e=>{if(e.target===dialog){const r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close();}});
 return {dialog,async open(){if(disposed)throw Error('Disposed');if(!ready)await loaded;if(disposed)throw Error('Disposed');if(dialog.open)return true;
  // Native modal handles inert background, Tab and Escape. Never stack over existing notices.
  if((typeof canOpen==='function'&&!canOpen())||(!hasMatchday&&(automatic?!freshStories().length:matchday!==null&&!feed.length))||document.querySelector('dialog[open]')||[...document.querySelectorAll('.modal-overlay')].some(e=>e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden'))return false;
  opener=document.activeElement;mode='feed';selected=null;render();if(!dialog.isConnected)document.body.append(dialog);dialog.showModal();root.querySelector('.ctn-close').focus();return true;},
  close(){if(dialog.open)dialog.close();},setLanguage(value){lang=value==='en'?'en':'ko';if(dialog.open){render();root.querySelector('.ctn-close').focus();}},
  setArticles(next,nextArchive=next){feed=chitekoStories(next).filter(a=>a.status!=='archived');history=chitekoStories(nextArchive);if(dialog.open){render();root.querySelector('.ctn-close').focus();}},
  destroy(){disposed=true;stopPaging?.();if(dialog.open)dialog.close();dialog.remove();style.remove();}};
}

,'i'));
 if(!score||!koSub.includes(score[1]+'-'+score[2]))return null;
 return {value:score[1]+' : '+score[2],status:ko?'경기 결과':'Result',kind:'result'};
}
export function createChitekoStoryRenderer({language:lang,preview=false,crestByTeam={},clubCrest='./dd.svg',allowThumbnails=true,shortNames=new Map()}){
 const label=a=>a.competition==='video'?(lang==='ko'?'영상':'Video'):NEWS_LABELS[lang][a.competition];
 function visual(a,large=false,video=chitekoVideoMedia(a)){
  const wrap=newsText('div','ctn-visual'+(large?' ctn-visual-large':'')+(video?' ctn-video-visual':''));
  const crests=(Array.isArray(a.teams)?a.teams:[]).slice(0,2).map(t=>({name:t,src:crestURL(Object.hasOwn(crestByTeam,t)?crestByTeam[t]:null)})).filter(t=>t.src);
  if(!crests.length&&a.club&&crestURL(clubCrest))crests.push({name:NEWS_LABELS[lang].club,src:crestURL(clubCrest)});
  const fallback=newsText('div','ctn-crests');for(const c of crests){const e=img(c.src,c.name,'ctn-crest');e.addEventListener('error',()=>e.remove(),{once:true});fallback.append(e);}
  if(!crests.length)fallback.append(newsText('span','ctn-symbol',a.competition==='video'?'▶':a.competition==='league'?'⚽':'🏆'));
  wrap.append(fallback);
  if(video&&allowThumbnails)attachVideoThumbnail(wrap,fallback,video,large);
  if(video){const play=newsText('span','ctn-play','▶');play.setAttribute('aria-hidden','true');wrap.append(play);}
  return wrap;
 }
 function detailVisual(a,video){
  const wrap=visual(a,true,video);
  if(!video)return wrap;
  const title=`${NEWS_LABELS[lang].video}: ${a[lang].title}`;
  const trigger=newsButton('ctn-video-trigger',null,()=>{
   const player=document.createElement('iframe');
   player.className='ctn-video-player';
   player.title=title;
   player.src=video.embedUrl;
   player.referrerPolicy='strict-origin-when-cross-origin';
   player.allow='autoplay; encrypted-media; picture-in-picture';
   player.allowFullscreen=true;
   trigger.hidden=true;
   wrap.classList.add('ctn-video-playing');
   wrap.append(player);
   player.focus();
   const observer=new ResizeObserver(()=>{
    if(wrap.getClientRects().length)return;
    observer.disconnect();
    player.remove();
    wrap.classList.remove('ctn-video-playing');
    trigger.hidden=false;
   });
   observer.observe(wrap);
  });
  trigger.setAttribute('aria-label',title);
  wrap.append(trigger);
  return wrap;
 }
 function meta(a){
  const t=NEWS_LABELS[lang],el=newsText('div','ctn-meta'),acceptedAt=a.acceptedAt??a.publishedAt;
  const primary=chitekoArticleTimestamp(a,preview);
  function add(label,value){
   const time=newsText('time','',label+' '+stamp(value,lang));time.dateTime=value;el.append(time);
  }
  if(primary)add(t[primary.kind],primary.value);
  if(a.updatedAt!==acceptedAt)add(t.edit,a.updatedAt);
  return el;
 }
 function tags(a){const el=newsText('div','ctn-tags');el.append(newsText('span','ctn-category',label(a)),newsText('span','ctn-priority',NEWS_LABELS[lang][a.importance]));if(a.club)el.append(newsText('span','ctn-club',NEWS_LABELS[lang].club));const badge=newsNewBadge(a,preview);if(badge)el.append(badge);return el;}
 function row(a,hero=false,onOpen){
  const t=NEWS_LABELS[lang],copy=a[lang],video=chitekoVideoMedia(a);
  const el=newsText('article','ctn-story'+(hero?' ctn-hero':'')+(video?' ctn-video-story':''));
  el.append(visual(a,hero,video));const body=newsText('div','ctn-story-body');body.append(tags(a),newsText(hero?'h3':'h4','ctn-story-title',copy.title),newsText('p','ctn-subtitle',copy.subtitle),meta(a));
  if(hero)body.append(newsText('p','ctn-excerpt',copy.paragraphs[0]||''));
  body.append(newsButton('ctn-read',t.detail,()=>onOpen(a.id)));el.append(body);return el;
 }
 function popupRow(a,index,onOpen){
  const video=chitekoVideoMedia(a);
  const item=newsText('article','ctn-story ctn-popup-story'+(index===0?' ctn-hero':'')+(video?' ctn-video-story':''));
  if(index<2)item.classList.add('ctn-popup-lead');
  if(video){
   const graphic=visual(a,false,video);
   graphic.setAttribute('aria-hidden','true');
   item.append(graphic);
  }else{
   const logos=(Array.isArray(a.teams)?a.teams:[]).slice(0,2)
    .map(team=>crestURL(Object.hasOwn(crestByTeam,team)?crestByTeam[team]:null)).filter(Boolean);
   if(!logos.length&&a.club&&crestURL(clubCrest))logos.push(crestURL(clubCrest));
   if(logos.length){
    const strip=newsText('div','ctn-popup-crests');
    for(const src of logos){
     const crest=img(src,'','ctn-crest');
     crest.addEventListener('error',()=>crest.remove(),{once:true});
     strip.append(crest);
    }
    item.append(strip);
   }
  }
  const body=newsText('div','ctn-story-body');
  const title=newsText('h4','ctn-story-title');
  const open=newsButton('ctn-read',null,()=>onOpen(a.id));
  open.append(newsText('span','ctn-popup-title-text',popupTitle(a,lang,shortNames)));title.append(open);
  if(video){
   body.append(tags(a),title);
   if(a[lang].subtitle.trim()&&a[lang].subtitle.trim()!==a[lang].title.trim())body.append(newsText('p','ctn-subtitle',a[lang].subtitle));
   body.append(meta(a));
   item.append(body);
   return item;
  }
  const mobileMeta=newsText('div','ctn-popup-mobile-meta');
  mobileMeta.append(newsText('span','',label(a)));
  const primary=chitekoArticleTimestamp(a,preview);
  if(!preview&&primary){
   const time=newsText('time','',stamp(primary.value,lang));
   time.dateTime=primary.value;
   time.title=NEWS_LABELS[lang][primary.kind]+' '+time.textContent;
   time.setAttribute('aria-label',time.title);
   mobileMeta.append(time);
  }
  const badge=newsNewBadge(a,preview);
  if(badge)mobileMeta.append(badge);
  body.append(tags(a),title,mobileMeta);
  item.append(body);
  return item;
 }
 function detail(a,headingTag='h2'){
  const t=NEWS_LABELS[lang],d=newsText('article','ctn-detail');
  const title=newsText(headingTag,'ctn-detail-title',a[lang].title);title.tabIndex=-1;
  const video=chitekoVideoMedia(a);
  d.append(tags(a),title,newsText('p','ctn-subtitle',a[lang].subtitle),meta(a),detailVisual(a,video));
  for(const p of a[lang].paragraphs)d.append(newsText('p','ctn-paragraph',p));
  if(a.figures?.length&&validFigures(a.figures)){
   const table=newsText('table','ctn-stat-context');
   table.append(newsText('caption','',lang==='ko'?'치주물루 순위표 변화':'Chizumulu in the league table'));
   const header=table.createTHead().insertRow();
   for(const name of (lang==='ko'?['항목','직전 집계','현재']:['','Previous update','Current update'])){
    const cell=newsText('th','',name);cell.scope='col';header.append(cell);
   }
   const body=table.createTBody();
   const labels=lang==='ko'?{rank:'순위',points:'승점'}:{rank:'Position',points:'Points'};
   for(const {kind,before,after} of a.figures){
    const row=body.insertRow(),label=newsText('th','',labels[kind]);label.scope='row';
    row.append(label,newsText('td','',String(before)),newsText('td','',String(after)));
   }
   d.append(table);
  }
  if(video){
   const link=newsText('a','ctn-watch ctn-video-external',lang==='ko'?'유튜브에서 보기 ↗':'Watch on YouTube ↗');
   link.href=video.watchUrl;link.target='_blank';link.rel='noopener noreferrer';d.append(link);
  }
  if(a.type==='weekly-report'&&a.links?.some(l=>l.kind==='report'&&l.url==='#/report')){
   const link=newsText('a','ctn-watch',lang==='ko'?'현재 주차별 리포트 보기 →':'View current weekly report →');
   link.href='#/report';link.addEventListener('click',()=>link.closest('dialog')?.close());d.append(link);
  }
  return d;
 }
 return {row,popupRow,detail,visual,meta};
}
export const NEWS_PAGE_SIZE=20;
export function appendNewsPages(rows,grid,more,render,start=NEWS_PAGE_SIZE){
 let cursor=0,observer;
 function append(size,focus=false){
  const page=document.createDocumentFragment();
  let first;
  for(const a of rows.slice(cursor,cursor+size)){
   const card=render(a);
   first??=card;
   page.append(card);
  }
  cursor+=page.childNodes.length;
  grid.append(page);
  more.hidden=cursor>=rows.length;
  if(more.hidden)observer?.disconnect();
  if(focus)first?.querySelector('.ctn-read')?.focus();
 }
 const click=()=>append(NEWS_PAGE_SIZE,true);
 more.addEventListener('click',click);
 append(start);
 if(!more.hidden&&typeof IntersectionObserver==='function'){
  observer=new IntersectionObserver(entries=>{
   // New cards move the sentinel out of range. Ignore stale observations.
   if(more.isConnected&&!more.hidden&&entries.some(e=>e.isIntersecting))append(NEWS_PAGE_SIZE);
  },{rootMargin:'160px'});
  observer.observe(more);
 }
 return ()=>{observer?.disconnect();more.removeEventListener('click',click);};
}
function enableSheetSwipe(handle,dialog){
 let drag=null;
 function reset(){
  drag=null;
  dialog.removeAttribute('data-dragging');
  dialog.style.removeProperty('--ctn-sheet-drag');
 }
 handle.addEventListener('pointerdown',event=>{
  if(!event.isPrimary||event.button!==0||drag)return;
  drag={id:event.pointerId,y:event.clientY};
  handle.setPointerCapture(event.pointerId);
  dialog.dataset.dragging='';
 });
 handle.addEventListener('pointermove',event=>{
  if(drag?.id===event.pointerId)dialog.style.setProperty('--ctn-sheet-drag',Math.max(0,event.clientY-drag.y)+'px');
 });
 handle.addEventListener('pointerup',event=>{
  if(drag?.id!==event.pointerId)return;
  const close=event.clientY-drag.y>=88;
  reset();
  if(close&&dialog.open)dialog.close();
 });
 handle.addEventListener('lostpointercapture',reset);
 handle.addEventListener('pointercancel',reset);
 dialog.addEventListener('close',reset);
}
export function createChitekoNewsPopup({articles=[],archive=articles,language='ko',preview=false,automatic=false,onNavigate=null,crestByTeam={},clubCrest='./dd.svg',allowThumbnails=true,matchday=null,teamNames=[],canOpen=null,onClose=null,onSnooze=null}={}){
 let lang=language==='en'?'en':'ko',mode='feed',selected=null,opener=null,disposed=false,navigation=0,focusHandoff=false;
 const dialog=newsText('dialog','ctn-dialog');dialog.setAttribute('aria-labelledby','ctn-title');dialog.setAttribute('aria-modal','true');
 const root=newsText('div','ctn-shell');dialog.append(root);
 const style=document.createElement('link');style.rel='stylesheet';const cssURL=new URL('./chiteko-news-popup.css',import.meta.url);cssURL.search=new URL(import.meta.url).search;style.href=cssURL.href;
 let ready=false;const loaded=new Promise((resolve,reject)=>{style.addEventListener('load',()=>{ready=true;resolve();},{once:true});style.addEventListener('error',()=>reject(Error('News styles unavailable')),{once:true});});
 // Do not show unstyled content or modify existing styles; only mount after CSS succeeds.
 document.head.append(style);
 let feed=chitekoStories(articles).filter(a=>a.status!=='archived'),history=chitekoStories(archive);
 const shortNames=new Map(teamNames.map(team=>[team.en,team]));
 const contentOptions=()=>createChitekoStoryRenderer({language:lang,preview,crestByTeam,clubCrest,allowThumbnails,shortNames});
 const dayRows=validMatchdayRows(matchday);
 const results=validMatchdayRows({matches:matchday?.results})
  .filter(finishedMatch)
  .sort((a,b)=>Number(!!b.club)-Number(!!a.club));
 const scoreboard=Array.isArray(matchday?.results);
 const hasMatchday=results.length>0||dayRows.length>0;
 const freshStories=()=>freshPopupStories(feed,history,preview);
 function popupStories(){
  const now=Date.now();
  const fresh=freshPopupStories(feed,history,preview,now);
  const recentClub=fresh.filter(a=>isRecentClubStory(a,preview,now));
  const candidates=chitekoStories([...feed,...recentClub]);
  const rows=rankChitekoTopStories(candidates,preview,now).slice(0,8);
  if(automatic&&fresh.length&&!fresh.some(a=>rows.some(row=>row.id===a.id))){
   return [...rows.slice(0,7),sortChitekoLatest(fresh)[0]];
  }
  return rows;
 }
 const handle=newsText('div','ctn-sheet-handle');handle.setAttribute('aria-hidden','true');
 enableSheetSwipe(handle,dialog);
 let stopPaging;
 function todaySection(compact=false){return renderChitekoMatchday(matchday,lang,{shortNames:compact?shortNames:null});}
 async function navigate(type,id){
  const sequence=++navigation;
  let handled;
  try{handled=onNavigate?await onNavigate({type,id}):false;}catch{}
  if(sequence!==navigation||disposed||!dialog.open)return;
  if(typeof handled==='function'){
   focusHandoff=true;
   dialog.close();
   handled();
   return;
  }
  if(handled===true){dialog.close();return;}
  mode=type==='article'?'detail':'all';selected=id||null;render();root.querySelector('.ctn-content-title')?.focus();
 }
 function render(){
  const t=NEWS_LABELS[lang],{row,popupRow,detail}=contentOptions();dialog.lang=lang;stopPaging?.();root.replaceChildren();
  root.append(handle);
  const header=newsText('header','ctn-header'),brand=newsText('div','ctn-brand');brand.append(newsText('span','ctn-kicker',t.tag),newsText('h2','ctn-brand-title',t.brand));brand.lastChild.id='ctn-title';brand.append(newsText('p','ctn-intro',t.intro));header.append(brand);
  const actions=newsText('div','ctn-header-actions');
  if(mode==='feed'&&onSnooze){
   const choices=newsText('div','ctn-dismiss-options');
   for(const [mode,label] of [['week',lang==='ko'?'7일간 보지 않기':'Hide for 7 days'],['today',lang==='ko'?'오늘 그만보기':'Hide for today']]){
    choices.append(newsButton('ctn-snooze',label,()=>{onSnooze(newsHideUntil(mode));dialog.close();}));
   }
   actions.append(choices);
  }
  actions.append(newsButton('ctn-close',t.close+' ×',()=>dialog.close()));header.append(actions);root.append(header);
  if(preview)root.append(newsText('p','ctn-preview',t.preview));
  const content=newsText('main','ctn-content'),heading=newsText('h3','ctn-content-title',mode==='feed'?t.top:mode==='all'?t.archive:t.detail);heading.tabIndex=-1;
  if(mode==='feed'&&hasMatchday){
   content.append(scoreboard?renderPopupScoreboard(matchday,results,dayRows,lang,shortNames):todaySection(true));
  }
  let list=[];
  if(mode==='feed')list=popupStories();
  if(mode==='all'){
   const catalog=chitekoStories([...feed,...history]);
   list=preview?catalog:sortChitekoLatest(catalog);
  }
  if(mode!=='feed'||list.length||!hasMatchday)content.append(heading);
  if(mode==='detail'){
   content.prepend(newsButton('ctn-back','‹ '+t.back,()=>{mode='feed';selected=null;render();root.querySelector('.ctn-content-title')?.focus();}));
   const a=[...feed,...history].find(a=>a.id===selected);
   if(a)content.append(detail(a,'h3'));
   else content.append(newsText('p','ctn-empty',t.empty));
  }else{
   if(!list.length&&!(mode==='feed'?hasMatchday:dayRows.length))content.append(newsText('p','ctn-empty',t.empty));
   else if(list.length||mode==='all'){
    const grid=newsText('div',mode==='feed'?'ctn-popup-stories':'ctn-grid');content.append(grid);
    if(mode==='feed'){
     const leads=newsText('div','ctn-popup-leads');
     if(list.length)grid.append(leads);
     list.forEach((a,index)=>(index<2?leads:grid).append(popupRow(a,index,id=>navigate('article',id))));
    }else{
     const today=todaySection();if(today)grid.prepend(today);
     const more=newsText('button','ctn-search-more',lang==='ko'?'더 보기':'Show more');more.type='button';
     content.append(more);
     stopPaging=appendNewsPages(list,grid,more,a=>row(a,false,id=>navigate('article',id)));
    }}
  }
  root.append(content);
  const foot=newsText('footer','ctn-footer');if(mode!=='feed'||!onSnooze)foot.append(newsText('span','ctn-footer-text',t.tag));
  foot.append(newsButton('ctn-all',mode==='feed'?t.all:t.back,()=>{if(mode==='feed')navigate('all');else{mode='feed';selected=null;render();root.querySelector('.ctn-content-title')?.focus();}}));root.append(foot);
 }
 dialog.addEventListener('close',()=>{stopPaging?.();navigation++;if(!focusHandoff&&opener?.isConnected)opener.focus({preventScroll:true});focusHandoff=false;opener=null;if(!disposed&&typeof onClose==='function')onClose({news:feed.length>0,matchday:hasMatchday});});
 dialog.addEventListener('click',e=>{if(e.target===dialog){const r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close();}});
 return {dialog,async open(){if(disposed)throw Error('Disposed');if(!ready)await loaded;if(disposed)throw Error('Disposed');if(dialog.open)return true;
  // Native modal handles inert background, Tab and Escape. Never stack over existing notices.
  if((typeof canOpen==='function'&&!canOpen())||(!hasMatchday&&(automatic?!freshStories().length:matchday!==null&&!feed.length))||document.querySelector('dialog[open]')||[...document.querySelectorAll('.modal-overlay')].some(e=>e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden'))return false;
  opener=document.activeElement;mode='feed';selected=null;render();if(!dialog.isConnected)document.body.append(dialog);dialog.showModal();root.querySelector('.ctn-close').focus();return true;},
  close(){if(dialog.open)dialog.close();},setLanguage(value){lang=value==='en'?'en':'ko';if(dialog.open){render();root.querySelector('.ctn-close').focus();}},
  setArticles(next,nextArchive=next){feed=chitekoStories(next).filter(a=>a.status!=='archived');history=chitekoStories(nextArchive);if(dialog.open){render();root.querySelector('.ctn-close').focus();}},
  destroy(){disposed=true;stopPaging?.();if(dialog.open)dialog.close();dialog.remove();style.remove();}};
}

