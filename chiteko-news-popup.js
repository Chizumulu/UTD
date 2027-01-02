import {chitekoArticleTimestamp,newBadgeUntil,validFigures,instagramPostUrl,validInstagramArticle,validInstagramMedia} from './chiteko-public-feed.js';
export {newBadgeUntil};
// 3-F standalone news dialog. Explicit opt-in mount/open only; no startup or notice hooks.
export const NEWS_LABELS={ko:{brand:'치테코 뉴스',tag:'CHITEKO NEWS',intro:'말라위 북부 축구 소식',top:'오늘의 주요 뉴스',latest:'최신 소식',all:'크게 보기',detail:'자세히 보기',back:'목록으로',close:'닫기',empty:'현재 새로 등록된 뉴스가 없어요.',input:'입력',published:'확인 시각',edit:'수정',video:'영상 시청',preview:'개발 미리보기 · 실제 발행 아님',club:'치주물루',league:'리그',faCup2627:'FA컵',mmbelwaCup:'음벨와컵',transfer:'선수단 소식',instagram:'구단 SNS',high:'주요 뉴스',medium:'일반 뉴스',low:'기타 소식',archive:'전체 뉴스'},en:{brand:'Chiteko News',tag:'CHITEKO NEWS',intro:'Every moment of Northern football',top:'Top stories',latest:'Latest news',all:'View larger',detail:'Read more',back:'Back to news',close:'Close',empty:'No new stories at the moment.',input:'Accepted',published:'Published',edit:'Updated',video:'Watch video',preview:'Development preview · not published',club:'Chizumulu',league:'League',faCup2627:'FA Cup',mmbelwaCup:'M’mbelwa Cup',transfer:'Squad news',instagram:'Club social',high:'Top story',medium:'News',low:'Brief',archive:'All news'}};
export const newsText=(tag,cls,value)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(value!=null)e.textContent=String(value);return e;};
export const newsButton=(cls,label,fn)=>{const e=newsText('button',cls,label);e.type='button';e.addEventListener('click',fn);return e;};
const internalHref = value => typeof value==='string' && /^#\/(?:match\/id\/[^/?#]+|cup\/[^/?#]+\/match\/[^/?#]+|friendly\/match\/[^/?#]+|coach\/mcfallen-mafuta)$/.test(value) ? value : '';
function newsContentLink(tag,cls,label,href){
 const el=newsText(tag,cls,label);
 if(tag!=='a'||!internalHref(href))return el;
 el.href=href;
 el.addEventListener('click',event=>{
  if(event.defaultPrevented||event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
  if(typeof window.UTDOpenContentLink!=='function'){el.closest('dialog')?.close();return;}
  const articleId=el.closest('.ctn-detail')?.dataset.articleId;
  const dialog=el.closest('dialog');
  event.preventDefault();
  dialog?.close();
  if(dialog&&articleId&&typeof window.UTDOpenNewsArticleContentLink==='function')window.UTDOpenNewsArticleContentLink(href,articleId);
  else if(!window.UTDOpenContentLink(href))location.hash=href;
 });
 return el;
}
const coachMention=/(?:맥팔른\s*마푸타|맥팔른|맥\s*감독|마푸타\s*감독)|(?<![A-Za-z])(?:Mcfallen\s+Mafuta|McFarlane\s+(?:Mafuta|Maputa)|Mcfallen)(?![A-Za-z])/gi;
function appendCoachMentions(el,value,matchHref=''){
 const text=String(value||'');
 const matches=[...text.matchAll(coachMention)];
 if(!matches.length){
  if(internalHref(matchHref))el.append(newsContentLink('a','ctn-inline-link',text,matchHref));
  else el.textContent=text;
  return false;
 }
 let end=0;
 for(const m of matches){
  el.append(document.createTextNode(text.slice(end,m.index)),newsContentLink('a','ctn-inline-link ctn-coach-link',m[0],'#/coach/mcfallen-mafuta'));
  end=m.index+m[0].length;
 }
 el.append(document.createTextNode(text.slice(end)));
 return true;
}
function appendArticleParagraph(el,value,match){
 const text=String(value||'');
 const href=internalHref(match?.href);
 const scores=match?.score;
 const mentions=(names)=>names.some(n=>typeof n==='string'&&n.trim().length>2&&text.toLowerCase().includes(n.replace(/\s+FC$/i,'').toLowerCase()));
 const ranges=[...text.matchAll(coachMention)].map(m=>({from:m.index,to:m.index+m[0].length,href:'#/coach/mcfallen-mafuta',cls:'ctn-coach-link'}));
 // Only link a score in a paragraph that actually names both sides of the
 // uniquely resolved match. Reversed narrative order is accepted, not guessed.
 if(href&&Array.isArray(scores)&&scores.length===2&&scores.every(Number.isInteger)&&mentions([match.home,match.homeKo])&&mentions([match.away,match.awayKo])){
  const [h,a]=scores;
  const scorePattern=new RegExp('(?<!\\d)(?:'+h+'\\s*[:–—-]\\s*'+a+'|'+a+'\\s*[:–—-]\\s*'+h+')(?!\\d)','g');
  for(const m of text.matchAll(scorePattern))ranges.push({from:m.index,to:m.index+m[0].length,href,cls:'ctn-score-link'});
 }
 let end=0;
 for(const r of ranges.sort((a,b)=>a.from-b.from)){
  if(r.from<end)continue;
  el.append(document.createTextNode(text.slice(end,r.from)),newsContentLink('a','ctn-inline-link '+r.cls,text.slice(r.from,r.to),r.href));end=r.to;
 }
 el.append(document.createTextNode(text.slice(end)));
}
function matchdayLink(tag,cls,m,lang){
 const href=internalHref(m.matchHref);
 const el=newsContentLink(href?'a':tag,cls,null,href);
 if(href){
  el.classList.add('ctn-match-link');
  el.setAttribute('aria-label',(lang==='ko'?'경기센터: ':'Match center: ')+(lang==='ko'?m.homeKo||m.homeEn:m.homeEn)+' vs '+(lang==='ko'?m.awayKo||m.awayEn:m.awayEn));
 }
 return el;
}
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
 // Own the full retry chain. app.js must not replace the next quality with a team placeholder on 404.
 thumb.dataset.fallbackListenerAdded='true';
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
const valid=a=>a&&idOK(a.id)&&['league','faCup2627','mmbelwaCup','video','transfer','instagram'].includes(a.competition)&&validInstagramArticle(a)&&['high','medium','low'].includes(a.importance)&&isTime(a.acceptedAt??a.publishedAt)&&isTime(a.updatedAt)&&a.updatedAt>=(a.acceptedAt??a.publishedAt)&&(a.firstPublishedAt==null||(isTime(a.firstPublishedAt)&&a.firstPublishedAt>=(a.acceptedAt??a.publishedAt)))&&['ko','en'].every(l=>typeof a[l]?.title==='string'&&a[l].title.trim()&&typeof a[l].subtitle==='string'&&Array.isArray(a[l].paragraphs)&&a[l].paragraphs.every(p=>typeof p==='string'))&&(!a.status||a.status==='active'||a.status==='archived');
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
// Keep the published text intact for search, links and historical snapshots.
function localClocks(utc,lang){
 const korea=stamp(utc,'ko'),malawi=stamp(utc,'en');
 if(!korea||!malawi)return '';
 const [kd,kt]=korea.split(' '),[md,mt]=malawi.split(' ');
 const same=kd===md;
 if(lang==='ko')return kd+' · 한국 '+kt+' · 말라위 '+(same?'':md+' ')+mt;
 return md+' · '+mt+' CAT · '+(same?'':kd+' ')+kt+' KST';
}

function fixtureLine(line,lang){
 const ko=lang==='ko';
 const parts=line.split(' · ');
 const title=parts.shift(),sentence=parts.pop()||'';
 const date=parts.at(-1);
 const dated=/^\d{4}-\d{2}-\d{2}$/.test(date);
 if(dated)parts.pop();
 const pairing=title.match(ko?/^([^·]+)·([^·]+?)( 맞대결 일정 안내|전 연기 확인)$/:/^(.+?) vs (.+?)( fixture update| postponed)$/);
 if(!pairing||!sentence.includes(pairing[1])||!sentence.includes(pairing[2]))return null;
 const teams=pairing[1]+' vs '+pairing[2];
 if(!dated){
  const clock=sentence.match(/(\d{2}:\d{2}) CAT(?: 맞붙을 예정이다)?\.$/);
  return clock?{teams,group:parts.join(' · '),time:(ko?'날짜 미정 · 말라위 ':'Date TBD · ')+clock[1]+(ko?'':' CAT')}:null;
 }
 if(/연기|postponed/.test(pairing[3]) && /경기가 연기됐다\.$|has been postponed\.$/.test(sentence)){
  return {teams,group:parts.join(' · '),time:ko?'연기 · 기존 '+date:'Postponed · originally '+date};
 }
 const info=sentence.match(ko?/(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}) CAT(?: (.+)에서)? 맞붙을 예정이다\.$/:
  /are due to meet on (\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}) CAT(?: at (.+))?\.$/);
 if(!info){
  const venue=sentence.match(ko?/(\d{4}-\d{2}-\d{2}) (.+)에서 맞붙을 예정이다\.$/:/meet on (\d{4}-\d{2}-\d{2}) at (.+)\.$/);
  return venue&&venue[1]===date?{teams,group:parts.concat(venue[2]).join(' · '),time:date+(ko?' · 시간 미정':' · Time TBD')}:null;
 }
 if(info[1]!==date)return null;
 const ms=Date.parse(date+'T'+info[2]+':00+02:00');
 if(!Number.isFinite(ms))return null;
 const time=localClocks(new Date(ms).toISOString(),lang);
 return {teams,group:parts.concat(info[3]||[]).join(' · '),time};
}
export function articleLines(a,lang){
 const copy=a[lang],ko=lang==='ko';
 if(a.type==='schedule-roundup'){
  return copy.paragraphs.flatMap(p=>p.split(' / ').map(line=>fixtureLine(line,lang)||line));
 }
 if(a.type==='video'&&isTime(a.videoUploadedAt)){
  const source=ko?(a.headlineOriginal?.subtitle??copy.subtitle):copy.subtitle;
  return copy.paragraphs.flatMap(p=>{
   if(p==='치주물루 구단 채널에 새 공개 영상이 확인됐다.'||p==='A new public upload has been identified on the club channel.')return [];
   if(p===(ko?'영상 제목: ':'Video title: ')+source && (copy.title.includes(source)||copy.subtitle.includes(source)))return [];
   if(p===(ko?'영상 업로드 시각(UTC): ':'Video upload time (UTC): ')+a.videoUploadedAt)
    return [{teams:ko?'영상 업로드':'Video uploaded',time:localClocks(a.videoUploadedAt,lang),utc:a.videoUploadedAt}];
   return [p];
  });
 }
 if(!ko||!['weekly-report','schedule','result'].includes(a.type))return copy.paragraphs;
 return copy.paragraphs.map(p=>p
  .replace(/^득점 기록에서는 (.+)의 활약이 확인됐다\.$/,(_,scorers)=>{
   const single=scorers.match(/^([^,]+)의 ([^,()]+)\((\d+)골\)$/);
   if(!single)return '주요 득점 선수 · '+scorers;
   const [,club,name,goals]=single;
   return name+'('+club+') · '+goals+'골';
  })
  .replace(/(\d+)-(\d+) 승리를 배정받았다\(몰수\)\./g,'$1–$2 몰수승을 거뒀다.')
  .replace(/같은 대회에서 두 팀이 앞서 맞붙은 날은 ([\d-]+)이다\. 당시 스코어는 ([^.]+?) 기준 (\d+)-(\d+)였다\./,
   (_,date,team,h,v)=>{
    const [year,month,day]=date.split('-');
    const when=year+'년 '+Number(month)+'월 '+Number(day)+'일';
    if(h===v)return when+' 맞대결은 '+h+'–'+v+' 무승부로 끝났다.';
    const code=team.charCodeAt(team.length-1)-0xac00;
    const subject=team+(code>=0&&code<11172&&code%28?'이':'가');
    const score=h+'–'+v+(/[036]$/.test(v)?'으로':'로');
    return when+' 맞대결에서는 '+subject+' '+score+(Number(h)>Number(v)?' 이겼다.':' 졌다.');
   })
  .replace(/순위표에서 ([^.]+?)의 자리는 (\d+)위다\./,'$1의 리그 순위는 $2위다.')
  .replace(/아직 확인되지 않은 결과는 (\d+)경기다\./,'$1경기는 결과를 기다리고 있다.')
  .replace(/몰수 처리된 (\d+)경기는 공식 결과에 포함했다\. 라운드의 실제 득점 집계에서는 이 경기들을 제외했다\./,'몰수 $1경기는 공식 결과에 포함하고 주차별 득점에서는 뺐다.'));
}
function factRow(fact){
 const row=newsText('p','ctn-paragraph ux-news-row');
 if(fact.group)row.append(newsText('small','',fact.group));
 const when=newsText(fact.utc?'time':'span','',fact.time);
 if(fact.utc)when.dateTime=fact.utc;
 row.append(newsText('strong','',fact.teams),when);
 return row;
}
export function chitekoStories(rows){
 const seen=new Set();
 return (Array.isArray(rows)?rows:[]).filter(a=>valid(a)&&!seen.has(a.id)&&seen.add(a.id));
}
const validMatchdayRows=matchday=>Array.isArray(matchday?.matches)?matchday.matches.filter(m=>m&&typeof m.homeEn==='string'&&m.homeEn.trim()&&typeof m.awayEn==='string'&&m.awayEn.trim()):[];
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

function popupPenaltyScore(m,lang){
 if(!finishedMatch(m)||m.forfeit||m.score?.[0]!==m.score?.[1]||!matchScore(m)||typeof m.pso!=='string')return null;
 const raw=m.pso.match(/^(\d+)\s*:\s*(\d+)$/);if(!raw)return null;
 const [h,a]=raw.slice(1).map(Number);
 if(![h,a].every(Number.isSafeInteger)||h===a||(m.winnerSide&&m.winnerSide!==(h>a?'home':'away')))return null;
 const row=newsText('span','ctn-pk-score');row.setAttribute('aria-label',(lang==='ko'?'승부차기 ':'Penalties ')+h+':'+a);
 row.append(newsText('span','','PK'),newsText('span',h>a?'ctn-pk-winner':'',h),newsText('span','',':'),newsText('span',a>h?'ctn-pk-winner':'',a));
 return row;
}

export function renderChitekoMatchday(matchday,lang,{editorial=false,shortNames=null}={}){
  const dayRows=validMatchdayRows(matchday);
  const pastRows=editorial?validMatchdayRows({matches:matchday?.results}).filter(finishedMatch):[];
  if(!dayRows.length&&!pastRows.length)return null;
  const ko=lang==='ko',section=newsText('section','ctn-matchday'+(shortNames?' ctn-matchday-compact':''));
  for(const {rows,date,title} of [{rows:pastRows,date:matchday.yesterday,title:ko?'어제의 경기 결과':'Yesterday’s results'},
    {rows:dayRows,date:matchday.date,title:ko?'오늘의 경기':'Today’s matches'}]){
  if(!rows.length)continue;
  const head=newsText('h3','ctn-matchday-title',title);
  const sub=newsText('p','ctn-matchday-date',(date||'')+' · '+rows.length+(ko?'경기':rows.length===1?' match':' matches'));
  section.append(head,sub);
  const grid=newsText('div','ctn-matchday-grid');
  for(const m of rows){
   const card=matchdayLink('article','ctn-matchday-card',m,lang),meta=newsText('div','ctn-matchday-meta');
   meta.append(newsText('span','',ko?m.labelKo:m.labelEn));
   if(m.club)meta.append(newsText('span','ctn-club',NEWS_LABELS[lang].club));
   card.append(meta);
   const line=newsText('div','ctn-matchday-line');
   const score=matchScore(m);
   const winner=['home','away'].includes(m.winnerSide)?m.winnerSide:null;
   const middle=newsText('div','ctn-matchday-middle');
   middle.append(newsText('strong','ctn-matchday-score',score||(!winner?'VS':ko?'승패 확인':'Winner confirmed')));
   if(score&&m.forfeit&&!editorial)middle.append(newsText('span','',ko?'몰수':'Forfeit'));
   else {const pens=popupPenaltyScore(m,lang);if(pens)middle.append(pens);else if(!score&&winner)middle.append(newsText('span','',ko?(winner==='home'?'홈 승리':'원정 승리'):(winner==='home'?'Home win':'Away win')));}
   if(editorial){
    card.dataset.status=m.forfeit?'forfeit':score||winner?'result':'scheduled';
    const status=m.forfeit?(ko?'몰수':'Forfeit'):score||winner?(ko?'결과':'Result'):(ko?'예정':'Scheduled');
    meta.append(newsText('span','ctn-match-status',status));
    if(!score&&!winner&&m.forfeit)middle.firstChild.textContent='—';
   }
   line.append(matchdayTeam(m,'home',lang,shortNames),middle,matchdayTeam(m,'away',lang,shortNames));card.append(line,newsText('p','ctn-matchday-time',ko?m.timeKo:m.timeEn));grid.append(card);
  }
  section.append(grid);
  }
  return section;
 }

function renderPopupScoreboard(matchday,results,fixtures,lang,shortNames){
 const ko=lang==='ko',section=newsText('section','ctn-matchday ctn-scoreboard');
 section.append(newsText('h3','ctn-matchday-title',ko?'오늘의 주요 경기':'Featured matches'));
 // Popup only: preserve the day/competition identity, suppress repeated rows,
 // and put today's club fixtures before yesterday's results.
 const unique=rows=>{
  const seen=new Set();
  return rows.filter(m=>{
   const pair=[m.homeEn,m.awayEn].map(n=>n.trim().toLowerCase()).sort();
   const key=JSON.stringify([m.labelEn||m.labelKo||'',...pair]);
   if(seen.has(key))return false;
   seen.add(key);return true;
  });
 };
 const today=unique(fixtures).sort((a,b)=>Number(!!b.club)-Number(!!a.club)),past=unique(results);
 const todayGroup=rows=>({rows,date:matchday.date,title:rows.some(m=>m.live||finishedMatch(m))?
  (ko?'오늘 경기':'Today’s matches'):(ko?'오늘 일정':'Today’s fixtures')});
 // Keep each date together. Retain the results-first order when the club is not playing today.
 const groups=[todayGroup(today),{rows:past,title:ko?'어제 결과':'Yesterday’s results',date:matchday.yesterday}];
 if(!today.some(m=>m.club))groups.reverse();
 for(const {rows,title,date} of groups){
  if(!rows.length)continue;
  const group=newsText('section','ctn-score-group'),heading=newsText('h4','ctn-score-heading',title);
  if(/^\d{4}-\d{2}-\d{2}$/.test(date)){
   const stamp=newsText('time','',date.slice(5).replace('-','.'));stamp.dateTime=date;heading.append(stamp);
  }
  group.append(heading);
  const line=m=>{
   const row=matchdayLink('div','ctn-score-row',m,lang);
   if(m.club)row.dataset.club='true';
   const finished=finishedMatch(m),score=matchScore(m),middle=newsText('div','ctn-score-mid');
   const time=(ko?m.timeKo:m.timeEn)?.split(' (')[0];
   const winnerOnly=finished&&!score&&['home','away'].includes(m.winnerSide);
   const state=finished?(m.forfeit?(ko?'몰수':'Forfeit'):(ko?'종료':'FT')):m.live?(ko?'진행 중':'Live'):(ko?'예정':'Scheduled');
   if(winnerOnly){
    row.dataset.winnerOnly='true';
    middle.append(newsText('strong','ctn-score-status',state));
   }else{
    middle.append(newsText('strong','ctn-score-value',finished?score:m.live?(score||'VS'):time),
     newsText('span','ctn-score-status',state));
   }
   const team=side=>{
    const teamEl=matchdayTeam(m,side,lang,shortNames);
    if(!winnerOnly)return teamEl;
    const won=m.winnerSide===side,wrap=newsText('div','ctn-score-side');
    const result=newsText('span','ctn-score-team-result',ko?(won?'승':'패'):(won?'W':'L'));
    result.dataset.outcome=won?'win':'loss';
    result.setAttribute('aria-label',ko?(won?'승리':'패배'):(won?'Win':'Loss'));
    wrap.append(teamEl,result);return wrap;
   };
   const pens=popupPenaltyScore(m,lang);if(pens)middle.append(pens);
   row.append(team('home'),middle,team('away'),
    newsText('span','ctn-score-round',ko?m.labelKo:m.labelEn));
   return row;
  };
  const shown=Math.max(2,rows.findLastIndex(m=>m.club||m.cupPriority!=null)+1);
  group.append(...rows.slice(0,shown).map(line));
  if(rows.length>shown){
   const details=newsText('details','ctn-score-extra');
   const count=rows.length-shown;
   details.append(newsText('summary','',ko?`경기 ${count}개 더 보기`:`More matches (${count})`),...rows.slice(shown).map(line));
   group.append(details);
  }
  section.append(group);
 }
 return section;
}

export function chitekoDisplayDate(a,preview){
 return chitekoArticleTimestamp(a,preview)?.value??'';
}
const importancePoints=a=>Number.isFinite(a.points)?a.points:0;

export function sortChitekoLatest(rows,preview=false){
 return [...rows].sort((a,b)=>{
  return chitekoDisplayDate(b,preview).localeCompare(chitekoDisplayDate(a,preview))||
   (!preview&&importancePoints(b)-importancePoints(a))||a.id.localeCompare(b.id);
 });
}

function isRecentClubStory(a,preview,now){
 return a.club===true&&a.status!=='archived'&&newBadgeUntil(a,preview,now);
}
const yearReviewId='analysis:league:year-review-2026-12-30';
// Anchor to first public deployment. Later results, edits and rebuilds must not restart the week.
const reviewStart=Date.parse('2026-12-30T04:50:30+09:00'),reviewEnd=reviewStart+7*DAY;
const reviewPinned=now=>now>=reviewStart&&now<reviewEnd;
export function scheduleChitekoLeadExpiry(lead,preview,now,refresh){
 if(!preview&&lead?.id===yearReviewId&&reviewPinned(now)){
  return setTimeout(refresh,Math.max(0,reviewEnd-Date.now()));
 }
}
export function rankChitekoTopStories(rows,preview=false,now=Date.now(),archive=[]){
 if(preview)return rows;
 const recent=[],other=[];
 for(const a of rows)(isRecentClubStory(a,preview,now)?recent:other).push(a);
 recent.sort((a,b)=>chitekoDisplayDate(b,preview).localeCompare(chitekoDisplayDate(a,preview))||importancePoints(b)-importancePoints(a));
 const ranked=recent.concat(other);
 if(reviewPinned(now)){
  // A new league result can move the dated column to the public archive.
  const eligible=a=>a.id===yearReviewId&&a.type==='column'&&['active','archived'].includes(a.status);
  const lead=ranked.find(eligible)??Array.from(archive).find(eligible);
  if(lead)return [lead,...ranked.filter(a=>a.id!==yearReviewId)];
 }
 return ranked;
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
 if(!Array.isArray(teams)||teams.length!==2||!teams.every(t=>typeof t==='string')||a.competition==='video')return null;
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
 const score=sub.split(' | ').at(-1)?.match(new RegExp('^'+quotePattern(names[0])+' (\\d{1,2})-(\\d{1,2}) '+quotePattern(names[1])+'$','i'));
 if(!score||!koSub.includes(score[1]+'-'+score[2]))return null;
 return {value:score[1]+' : '+score[2],status:ko?'경기 결과':'Result',kind:'result'};
}
// Use a link on every detail; no third-party load until explicitly requested.
// The iframe uses a fixed Instagram origin, never source-supplied HTML or scripts.
function instagramSourcePanel(a,lang){
 const urls=[...new Set((Array.isArray(a.links)?a.links:[]).filter(l=>l?.kind==='instagram').map(l=>instagramPostUrl(l.url)).filter(Boolean))];
 if(!urls.length)return null;
 const panel=newsText('section','ctn-instagram-source');
 panel.append(newsText('h3','ctn-instagram-heading',lang==='ko'?'구단 공식 인스타그램':'Official club Instagram'));
 for(const url of urls){
  const row=newsText('div','ctn-instagram-post');
  const external=newsText('a','ctn-watch ctn-instagram-external',lang==='ko'?'인스타그램 원본 보기 ↗':'View original on Instagram ↗');
  external.href=url;external.target='_blank';external.rel='noopener noreferrer';
  let frame=null;
  const toggle=newsButton('ctn-watch ctn-instagram-toggle',lang==='ko'?'게시물 불러오기':'Load post',()=>{
   if(frame){frame.remove();frame=null;toggle.textContent=lang==='ko'?'게시물 불러오기':'Load post';toggle.setAttribute('aria-expanded','false');return;}
   frame=newsText('iframe','ctn-instagram-embed');
   frame.title=lang==='ko'?'인스타그램 원본 게시물':'Original Instagram post';
   frame.setAttribute('sandbox','allow-scripts allow-same-origin allow-popups');
   frame.referrerPolicy='no-referrer';frame.loading='lazy';
   frame.src=url+'embed/';
   row.append(frame);toggle.textContent=lang==='ko'?'게시물 접기':'Hide post';toggle.setAttribute('aria-expanded','true');
  });
  toggle.setAttribute('aria-expanded','false');
  row.append(external,toggle);panel.append(row);
 }
 return panel;
}
function instagramImages(a){
 return validInstagramMedia(a.instagramMedia)&&validInstagramArticle(a)?a.instagramMedia.images:[];
}
function instagramGallery(a,lang){
 const paths=instagramImages(a).slice(1);if(!paths.length)return null;
 const gallery=newsText('section','ctn-instagram-gallery');
 gallery.setAttribute('aria-label',lang==='ko'?'게시물 추가 사진':'Additional post images');
 for(const path of paths){
  const image=newsText('img','ctn-instagram-gallery-img');
  image.alt='';image.loading='lazy';image.decoding='async';
  image.addEventListener('error',()=>image.remove(),{once:true});image.src=path;gallery.append(image);
 }
 return gallery;
}
// Column paragraphs use readable text, including in search and older clients.
// [kind] Caption, then one line per row, with cells separated by |.
// Table/compare include a header. Numeric charts use label | percentage.
// Brackets use stage | team | team, in chronological order along one path.
function columnBlock(text){
 const [heading,...lines]=text.split(/\r?\n/);
 const match=/^\[(table|compare|bars|donut|line|bracket|note|heading)\] (.{1,150})$/.exec(heading);
 if(!match||lines.length>20)return null;
 const [,kind,title]=match;
 if(kind==='heading')return lines.length?null:newsText('h3','ctn-column-heading',title);
 const box=newsText('figure','ctn-chart ctn-chart-'+kind);
 box.append(newsText('figcaption','ctn-chart-title',title));
 if(kind==='note'){
  if(lines.length!==1||!lines[0].trim())return null;
  box.append(newsText('p','ctn-chart-copy',lines[0]));
  return box;
 }
 const rows=lines.map(line=>line.split('|').map(s=>s.trim()));
 if(!rows.length||rows.some(row=>row.some(cell=>!cell||cell.length>180)))return null;
 if(kind==='table'||kind==='compare'){
  const width=rows[0].length;
  if(width<2||width>6||rows.length<2||rows.some(row=>row.length!==width))return null;
  const table=newsText('table','ctn-chart-grid');
  table.setAttribute('aria-label',title);
  const head=table.createTHead(),body=table.createTBody();
  rows.forEach((row,i)=>{
   const tr=(i?body:head).insertRow();
   row.forEach((value,j)=>{
    const cell=newsText(i&&j?'td':'th','',value);
    if(!i||!j)cell.scope=i?'row':'col';
    tr.append(cell);
   });
  });
  const scroll=newsText('div','ctn-chart-scroll');
  if(width>3){scroll.tabIndex=0;scroll.setAttribute('role','region');scroll.setAttribute('aria-label',title);}
  scroll.append(table);box.append(scroll);
 }else if(kind==='bracket'){
  if(rows.some(row=>row.length!==3))return null;
  const path=newsText('ol','ctn-chart-path');
  for(const [stage,first,second] of rows){
   const item=newsText('li','ctn-chart-round');
   item.append(newsText('strong','',stage),newsText('span','',first),newsText('span','',second));
   path.append(item);
  }
  box.append(path);
 }else{
  if(rows.some(row=>row.length!==2||!/^\d{1,3}(?:\.\d{1,2})?%$/.test(row[1])))return null;
  const values=rows.map(row=>Number(row[1].slice(0,-1)));
  if(values.some(n=>n>100))return null;
  if(kind==='line'){
   if(rows.length<2||rows.length>6)return null;
   // Bounds rounded to ten points avoid magnifying tiny changes on a truncated axis.
   const low=Math.max(0,Math.floor(Math.min(...values)/10)*10-10);
   const high=Math.min(100,Math.ceil(Math.max(...values)/10)*10+10);
   const plot=newsText('div','ctn-chart-plot');
   const svgNode=name=>document.createElementNS('http://www.w3.org/2000/svg',name);
   const svg=svgNode('svg'),line=svgNode('polyline');
   svg.setAttribute('viewBox','0 0 100 100');
   svg.setAttribute('preserveAspectRatio','none');
   svg.setAttribute('aria-hidden','true');
   const y=n=>100*(high-n)/(high-low);
   line.setAttribute('points',values.map((v,i)=>[(i+.5)*100/rows.length,y(v)].join(',')).join(' '));
   svg.append(line);plot.append(svg);
   for(const tick of [high,low]){
    const mark=newsText('span','ctn-chart-tick',tick+'%');
    mark.style.top=y(tick)+'%';plot.append(mark);
   }
   rows.forEach(([date,value],i)=>{
    const point=newsText('div','ctn-chart-point');
    point.style.setProperty('--point',y(values[i])+'%');
    point.append(newsText('span','',date),newsText('b','',value));plot.append(point);
   });
   box.append(plot);
  }else{
   if(kind==='donut'){
    if(rows.length!==2||Math.abs(values[0]+values[1]-100)>0.001)return null;
    const ring=newsText('div','ctn-chart-ring');
    ring.setAttribute('aria-hidden','true');
    ring.style.setProperty('--share',values[0]+'%');
    ring.append(newsText('b','',rows[0][1]));box.append(ring);
   }
   const list=newsText('dl','ctn-chart-list');
   for(const [label,value] of rows){
    const pair=newsText('div','ctn-chart-pair');
    pair.append(newsText('dt','',label),newsText('dd','',value));
    if(kind==='bars'){
     const track=newsText('span','ctn-chart-track');
     track.style.setProperty('--share',value);
     pair.lastChild.append(track);
    }
    list.append(pair);
   }
   box.append(list);
  }
 }
 return box;
}

const yearCards=[
 ["0–6으로 진 날엔 몰랐다", "The year in review"],
 ["1월 4일 스티브 피리가 넣은 첫 골", "Steve Phiri’s goal at Chihame"],
 ["엠방웨니전 0–6 패배와 12위", "A 6–0 defeat at Embangweni"],
 ["75분과 76분, TK의 두 골과 6연승", "TK scores twice in two minutes"],
 ["3월 1일 올해 첫 리그 원정승", "The first away win of 2026"],
 ["한가람의 사흘에서 코치진의 25일로", "Three days with Han Ga-ram and a 25-day trip"],
 ["포항 원정석에서 휴대폰으로 메모한 맥팔른 감독", "Mcfallen takes notes at Pohang"],
 ["얌피위 학교를 찾은 로버트 코치", "Robert visits Dyamphwi School"],
 ["선수 계약서와 미디어 담당자의 등장", "Contracts and a new media officer"],
 ["윙어 한 자리와 스쿠카의 잔류", "The decision on the wing"],
 ["개막전 세 골에 모두 관여한 디킨스", "Dickies has a hand in all three opening goals"],
 ["새 시즌 첫 네 차례 원정 무득점", "Four away games without a goal"],
 ["마야미코의 말라위 U-23 발탁", "Mayamiko’s Malawi U-23 call-up"],
 ["음벨와 원정에서 주장 완장을 찬 TK", "TK captains United at M’mbelwa"],
 ["50분 TK 동점골과 64분 디킨스 역전골", "The equaliser on 50 and winner on 64"],
 ["골키퍼 티나시와 센터백 조셉이 올린 도움", "Assists by Tinashe and Joseph"],
 ["페널티킥을 막아 첫 원정승을 지킨 티나시", "Tinashe saves a penalty"],
 ["임마누엘의 방출과 포춘의 테스트 탈락", "Emmanuel’s release and Fortune’s trial"],
 ["칠롭웨에서 임대로 합류한 제임스와 켈빈", "Two loans from Chilobwe"],
 ["제임스의 치바비전 데뷔골", "James scores on debut"],
 ["켈빈 반다와 조셉 반다의 중앙 수비", "Kelvin and Joseph in central defence"],
 ["네 골을 도운 모버트 카타파", "Four assists for Movert Katapa"],
 ["루비리전 TK 해트트릭", "TK’s hat-trick against Luviri"],
 ["리그 16경기 모두 선발로 나선 조셉", "Joseph starts all 16 matches played"],
 ["팀이 넣은 40골 중 TK의 15골", "TK scores 15 of the 40 goals on the pitch"],
 ["연간 리그 17승 4무 9패", "17 wins, four draws, nine defeats"],
 ["홈 15승과 원정 2승", "15 home wins and two away"],
 ["열리지 못했던 홈 다섯 경기", "Five home walkovers"],
 ["최근 리그 5경기 7골 중 직접 넣은 한 골", "One goal on the pitch in five fixtures"],
 ["음벨와 5세의 후원과 북부 컵대회 신설", "The launch of the M’mbelwa Cup"],
 ["디자이어 에노시의 친테체전 2골 1도움", "Two goals and an assist for Desire"],
 ["대통령 FA컵의 10억 콰차 예산", "The K1 billion FA Cup budget"],
 ["예선 83팀이 다툰 본선 열여섯 자리", "83 sides compete for 16 national places"],
 ["투톱에서 원톱으로 바뀐 두 경기 선발진", "A front two and a lone striker"],
 ["피리의 78분 결승골과 32강 진출", "Phiri sends United through in the 78th minute"],
 ["북부 예선을 통과한 네 팀", "The four northern qualifiers"],
 ["승점 34, 리그 3위 치유", "Third with 34 points"],
 ["원정에서 득점한 네 선수와 남은 네 원정", "Four away scorers, four trips left"],
 ["남은 아홉 경기와 승격 조건", "Nine games left in the promotion race"],
 ["새해에는 세 골을 모두 볼 수 있기를", "A wish for the new year"]
];
function yearCard(number,lang){
 const n=String(number).padStart(2,'0'),ko=lang==='ko';
 const link=newsText('a','ctn-year-card');
 link.href='./news-media/year-2026/'+n+'.webp';
 link.target='_blank';link.rel='noopener noreferrer';
 link.style.cssText='display:block;width:100%;min-width:0';
 const image=newsText('img','ctn-instagram-gallery-img');
 image.width=1920;image.height=1080;image.style.height='auto';
 image.alt=(ko?'카드뉴스 ':'Card ')+n+'/40 · '+yearCards[number-1][ko?0:1];
 link.title=ko?'원본 크기로 보기':'Open full-size card';
 image.decoding='async';image.loading=number===1?'eager':'lazy';
 image.addEventListener('error',()=>{link.textContent=image.alt+' ↗';},{once:true});
 image.src=link.href;link.append(image);
 return link;
}
// Keep each section next to the corresponding run of cards in the printed edition.
function appendYearReview(d,copy,lang){
 const ko=lang==='ko';
 const counts=[2,2,3,2,3,4,4,7,1,4,3,4];
 let card=1,section=0;
 const hint=newsText('p','ctn-subtitle',ko?'카드뉴스 40장 · 이미지를 누르면 원본 크기로 볼 수 있어요.':'40 cards in Korean · Open any image for the full-size edition.');
 d.append(hint,yearCard(card,lang));
 for(const block of copy.paragraphs){
  if(block.startsWith('[heading] ')){
   d.append(newsText('h3','ctn-column-heading',block.slice(10)));continue;
  }
  const parts=block.split('\n\n'),count=counts[section++]??0;
  for(const [i,text] of parts.entries()){
   const para=newsText('p','ctn-paragraph');
   appendArticleParagraph(para,text,null);d.append(para);
   // Space illustrations between paragraphs, retaining the original reading order.
   const slots=Math.floor((i+1)*count/parts.length)-Math.floor(i*count/parts.length);
   for(let j=0;j<slots;j++)d.append(yearCard(++card,lang));
  }
 }
 const sources=newsText('details','ux-fold');
 sources.append(newsText('summary','',ko?'경기 기록과 참고 자료':'Records and sources'));
 for(const [name,src] of [
  ["말라위축구협회 · FA컵 본선 진출팀 명단", "https://fam.mw/presidential-fa-cup-national-draw-set-for-wednesday/"],
  ["말라위축구협회 · FA컵 북부 예선 결과", "https://fam.mw/ndl-clubs-dominate-northern-region-fa-cup-qualifiers/"],
  ["FCB 냐샤 빅불렛츠 · 말라위 U-23 소집 명단", "https://nyasabigbullets.com/internationals/bullets-trio-earn-malawi-u23-call-ups"],
  ["고양인 · 구단 첫 U-23 발탁 소식", "https://www.goyangin.net/news/articleView.html?idxno=8365"],
  ["AfricaBrief · 엠방웨니 우승과 승격", "https://africabrief.substack.com/p/embangweni-united-crowned-mmbelwa"],
  ["EveryLeague · 북부 리그원 순위", "https://everyleague.co/nrfa/index.html"],
  ["치유 기록실 · 2025/26 시즌 경기 기록", "https://github.com/Chizumulu/UTD/blob/main/archive-2526.js"],
  ["치유 기록실 · 2026/27 시즌 경기와 선발 명단", "https://github.com/Chizumulu/UTD/blob/main/data.js"],
  ["구단주 영상 · 홈 경기 수입 (14분 36초)", "https://www.youtube.com/watch?v=z7V-XmzNyp8&t=876s"],
  ["구단주 영상 · 투톱과 중원의 연결 (32분 07초)", "https://www.youtube.com/watch?v=z7V-XmzNyp8&t=1927s"],
  ["구단주 영상 · 섬의 팬들 (41분 09초)", "https://www.youtube.com/watch?v=z7V-XmzNyp8&t=2469s"],
  ["FC안양 · 치주물루 유나이티드와 업무협약", "https://fc-anyang.com/news/newsDetail.asp?menu=TNews&seq=1049"],
  ["산경일보 · 4월과 5월의 FC안양 연수 일정", "https://www.sankyungilbo.com/news/articleView.html?idxno=514025"],
  ["구단주 영상 · 치유 코치진 세 사람의 한국 연수", "https://www.youtube.com/watch?v=6XnzA-TzszA"],
  ["치주물루 TV · 연수 영상 영문 자막", "https://tv.chizumulu.net/videos/6XnzA-TzszA/"],
  ["굿네이버스 · 로버트 코치와 얌피위 학교 축구팀", "https://www.goodneighbors.kr/story/storycast/3285/view.gn"],
  ["월간치유 7월호 · 한국 연수 뒷이야기", "https://www.youtube.com/watch?v=vjNbBheS6Po&t=144s"],
  ["월간치유 8월호 · 계약서와 미디어 업무", "https://www.youtube.com/watch?v=rVfQPRvyikU&t=132s"],
  ["월간치유 8월호 · 두 윙어의 거취", "https://www.youtube.com/watch?v=rVfQPRvyikU&t=965s"],
  ["구단주 영상 · 음벨와전 동점골부터 페널티킥 선방까지", "https://www.youtube.com/watch?v=NjG16iYc0Go&t=990s"],
  ["구단주 영상 · 원정 첫 승 뒤의 회상", "https://www.youtube.com/watch?v=NjG16iYc0Go&t=1711s"],
  ["월간치유 9월호 · 칠롭웨 임대 협의와 선수 두 명의 이별", "https://www.youtube.com/watch?v=bj4XqTYA-ho&t=832s"],
  ["구단주 영상 · 치바비전 명단 확인과 제임스의 골", "https://www.youtube.com/watch?v=dO1XK79_DFM&t=543s"],
  ["Nyasa Times · 음벨와 5세와 북부 컵대회 후원", "https://www.nyasatimes.com/mmbelwa-v-unveils-k50-million-football-sponsorship-for-new-northern-region-cup/"],
  ["Malawi24 · 북부의 새 컵대회 발표 현장", "https://malawi24.com/2026/09/09/mmbelwa-launches-malawi-northern-region-football-trophy-in-lilongwe/"],
  ["말라위축구협회 · 대통령 FA컵 출범과 예산", "https://fam.mw/fam-unveils-k1-billion-presidential-fa-cup/"],
  ["말라위축구협회 · 2026/27 FA컵 참가 기준과 예선 방식", "https://fam.mw/2026-2027-fa-cup-information-pack/"]
 ]){
  const row=newsText('p','ctn-paragraph'),a=newsText('a','ctn-inline-link',name+' ↗');
  a.href=src;a.target='_blank';a.rel='noopener noreferrer';row.append(a);sources.append(row);
 }
 d.append(sources);
}

function appendFaR32Sources(detail,lang){
 const ko=lang==='ko';
 const cup=newsText('a','ctn-watch',ko?'32강 대진과 홈·중립 계산기 →':'Round of 32 draw and venue calculator →');
 cup.href='#/cup/faCup2627/r32';
 cup.addEventListener('click',()=>cup.closest('dialog')?.close());
 const sources=newsText('details','ux-fold');
 sources.append(newsText('summary','',ko?'기록과 취재 근거':'Records and sources'));
 sources.append(newsText('p','ctn-paragraph',ko
  ? '2025년과 2026년 경기별 전반·최종 점수, 데자 72경기 기록, 치유 사이트 경기 기록과 예측 모형을 이용했다. 선발 배치와 압박 방법은 필자의 제안이다.'
  : 'The analysis draws on 2025 and 2026 half-time and final scores, 72 Dedza matches and United’s records and projections. The line-up and pressing plan are the author’s suggestions.'));
 for(const [name,en,src] of [
  ["말라위축구협회 추첨 방식", "FAM draw procedure", "https://fam.mw/presidential-fa-cup-national-draw-set-for-wednesday/"],
  ["32강 추첨 결과와 경기장 발표 계획", "FAM draw and venue announcement", "https://fam.mw/capital-city-derby-headlines-presidential-fa-cup-draw/"],
  ["빅 불리츠 구단 발표", "FCB Nyasa Big Bullets on the draw", "https://nyasabigbullets.com/first-team/bullets-draw-mzuzu-city-hammers-in-presidential-fam-cup"],
  ["협회 4월 승인 목록", "FAM stadium approvals in April", "https://fam.mw/fam-approves-14-stadiums-for-2026-27-elite-season/"],
  ["6월 임시 폐쇄 공지", "FAM temporary closures in June", "https://fam.mw/fam-announces-temporary-closure-of-three-stadia/"],
  ["디시 12월 30일 댓글", "DC Inside comment on 30 December", "https://gall.dcinside.com/mgallery/board/view/?id=chizumuluunitedfc&no=12903&page=1#focus_cmt"],
  ["다음 날 후속 글", "Follow-up post on 31 December", "https://gall.dcinside.com/mgallery/board/view/?id=chizumuluunitedfc&no=12961&page=1"],
  ["데자현 자료", "Dedza District Council", "https://wesnetwork.org/wp-content/uploads/2022/10/Dedza-DSIP-Final_20220412.pdf#page=13"],
  ["더 네이션 승격 보도", "The Nation on promotion", "https://mwnation.com/dedza-promoted-to-super-league/"],
  ["말라위 슈퍼리그 구단 기록", "Super League club profile", "https://sulommw.com/club/goshen-city-dedza-dynamos/"],
  ["공식 순위", "Official standings", "https://sulommw.com/table/fdh-2026-27/"],
  ["경기별 득점", "Scorers by match", "https://everyleague.co/sl/clubs/SL_GSD.html"],
  ["와 음피라 카롱가전 보도", "Wa Mpira on the Karonga United game", "https://wampiramw.com/kananji-gets-first-win-on-birthday-as-dedza-hammer-karonga/"],
  ["카스텔컵 4강", "Castel semi-final", "https://fam.mw/dedza-dynamos-edge-blue-eagles-on-penalties-to-reach-castel-challenge-cup-final/"],
  ["결승", "Castel final", "https://fam.mw/kajoke-brace-fires-bullets-to-castel-challenge-cup-glory/"],
  ["2025년 전반 점수", "2025 half-time scores", "https://sportmeridian.com/en/football/match/1365450/"],
  ["2026년 전반 점수", "2026 half-time scores", "https://sportmeridian.com/en/football/match/1538762/"],
 ]){
  const row=newsText('p','ctn-paragraph'),link=newsText('a','ctn-inline-link',(ko?name:en)+' ↗');
  link.href=src;link.target='_blank';link.rel='noopener noreferrer';row.append(link);sources.append(row);
 }
 detail.append(cup,sources);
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
  if(a.id==='analysis:league:player-01-steve-phiri-2026-12-29'){
   const portrait=img('./no98.png',lang==='ko'?'98번 스티브 피리':'No. 98 Steve Phiri','ctn-thumb');
   portrait.style.objectFit='contain';
   portrait.addEventListener('load',()=>{fallback.hidden=true;portrait.classList.add('ctn-thumb-ready');},{once:true});
   portrait.addEventListener('error',()=>{portrait.remove();fallback.hidden=false;},{once:true});
   wrap.append(portrait);
  }
  else if(video&&allowThumbnails)attachVideoThumbnail(wrap,fallback,video,large);
  else if(allowThumbnails&&instagramImages(a).length){
   const photo=newsText('img','ctn-thumb ctn-instagram-thumb');photo.alt='';photo.loading='lazy';photo.decoding='async';
   photo.addEventListener('load',()=>{fallback.hidden=true;photo.classList.add('ctn-thumb-ready');},{once:true});
   photo.addEventListener('error',()=>{photo.remove();fallback.hidden=false;},{once:true});photo.src=instagramImages(a)[0];wrap.append(photo);
  }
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
  if(hero&&!['video','schedule-roundup'].includes(a.type))body.append(newsText('p','ctn-excerpt',articleLines(a,lang)[0]||''));
  body.append(newsButton('ctn-read',t.detail,()=>onOpen(a.id)));el.append(body);return el;
 }
 function popupRow(a,index,onOpen,seenMedia){
  const video=chitekoVideoMedia(a);
  const item=newsText('article','ctn-story ctn-popup-story'+(index===0?' ctn-hero':'')+(video?' ctn-video-story':''));
  if(index<2)item.classList.add('ctn-popup-lead');
  if(index===2)item.classList.add('ctn-popup-secondary');
  if(video){
   const graphic=visual(a,false,video);
   // Keep both articles and the play control, but feature a shared video only once.
   if(seenMedia?.has(video.watchUrl))item.classList.add('ctn-shared-video');
   seenMedia?.add(video.watchUrl);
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
  d.dataset.articleId=a.id;
  let match=null;try{if(!preview)match=window.UTDResolveNewsMatch?.(a)||null;}catch{}
  const href=internalHref(match?.href);
  const title=newsText(headingTag,'ctn-detail-title');title.tabIndex=-1;
  const coachInTitle=appendCoachMentions(title,a[lang].title,href);
  const postponed=a.type==='schedule'&&/연기/.test(a.ko.title)&&/postponed/i.test(a.en.title);
  const deck=a[lang].subtitle;
  const subtitle=newsText('p','ctn-subtitle');
  appendCoachMentions(subtitle,postponed?deck.replace(/\d{4}-\d{2}-\d{2}$/,date=>(lang==='ko'?'기존 일정 ':'Originally ')+date):deck);
  if(a.type==='schedule-roundup'&&/^\d+경기 일정$/.test(deck)&&a[lang].title.includes(deck))subtitle.hidden=true;
  const video=chitekoVideoMedia(a);
  d.append(tags(a),title,subtitle,meta(a));
  if(a.id===yearReviewId&&a.type==='column'){
   appendYearReview(d,a[lang],lang);return d;
  }
  d.append(detailVisual(a,video));
  if(href&&coachInTitle)d.append(newsContentLink('a','ctn-inline-link ctn-article-match-link',lang==='ko'?'경기센터 →':'Match center →',href));
  const lines=articleLines(a,lang);
  let target=d;
  for(const [i,p] of lines.entries()){
   if(i===1&&a.type==='schedule'&&lines.length>2){
    target=newsText('details','ux-fold');
    target.append(newsText('summary','',lang==='ko'?'맞대결과 시즌 기록':'Past meetings and season stats'));
    d.append(target);
   }
   if(typeof p!=='string'){target.append(factRow(p));continue;}
   const block=a.type==='column'&&p.startsWith('[')&&columnBlock(p);
   if(block){d.append(block);continue;}
   const paragraph=newsText('p','ctn-paragraph');
   appendArticleParagraph(paragraph,p,match);
   target.append(paragraph);
  }
  if(a.competition==='league' && a[lang].paragraphs.some(p=>/%/.test(p)&&/승격|promotion/i.test(p))){
   d.append(newsText('p','ctn-subtitle',lang==='ko'
    ? '승격 확률은 기사 작성 당시의 추정치예요. 리그 예측은 최신 기록으로 별도 시뮬레이션을 진행해 수치가 다를 수 있어요.'
    : 'Promotion odds reflect the estimate at publication. The League Prediction page runs a separate simulation using the latest results, so the odds may differ.'));
  }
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
  if(a.type==='column'&&a.id==='analysis:league:fa-cup-r32-dedza-2026-12-31')appendFaR32Sources(d,lang);
  const gallery=instagramGallery(a,lang);if(gallery)d.append(gallery);
  const instagram=instagramSourcePanel(a,lang);if(instagram)d.append(instagram);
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
 function popupStories(now){
  const fresh=freshPopupStories(feed,history,preview,now);
  const recentClub=fresh.filter(a=>isRecentClubStory(a,preview,now));
  const candidates=chitekoStories([...feed,...recentClub]);
  const rows=rankChitekoTopStories(candidates,preview,now,history).slice(0,8);
  if(automatic&&fresh.length&&!fresh.some(a=>rows.some(row=>row.id===a.id))){
   return [...rows.slice(0,7),sortChitekoLatest(fresh)[0]];
  }
  return rows;
 }
 const handle=newsText('div','ctn-sheet-handle');handle.setAttribute('aria-hidden','true');
 enableSheetSwipe(handle,dialog);
 let stopPaging,leadTimer;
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
  clearTimeout(leadTimer);
  const t=NEWS_LABELS[lang],{row,popupRow,detail}=contentOptions();dialog.lang=lang;stopPaging?.();root.replaceChildren();
  root.append(handle);
  const header=newsText('header','ctn-header'),brand=newsText('div','ctn-brand');brand.append(newsText('span','ctn-kicker',t.tag),newsText('h2','ctn-brand-title',t.brand));brand.lastChild.id='ctn-title';brand.append(newsText('p','ctn-intro',t.intro));header.append(brand);
  const actions=newsText('div','ctn-header-actions');
  if(mode==='feed'&&onSnooze){
   const choices=newsText('div','ctn-dismiss-options');
   for(const [mode,label] of [['week',lang==='ko'?'7일간 보지 않기':'Hide for 7 days'],['today',lang==='ko'?'오늘 그만보기':'Hide for today']]){
    const button=newsButton('ctn-snooze',label,()=>{onSnooze(newsHideUntil(mode));dialog.close();});
    button.setAttribute('aria-label',label);
    button.dataset.compact=mode==='week'?(lang==='ko'?'7일 숨김':'Hide 7d'):(lang==='ko'?'오늘 숨김':'Hide today');
    choices.append(button);
   }
   actions.append(choices);
  }
  const close=newsButton('ctn-close',t.close+' ×',()=>dialog.close());
  close.setAttribute('aria-label',t.close);
  actions.append(close);header.append(actions);root.append(header);
  if(preview)root.append(newsText('p','ctn-preview',t.preview));
  const content=newsText('main','ctn-content'),heading=newsText('h3','ctn-content-title',mode==='feed'?t.top:mode==='all'?t.archive:t.detail);heading.tabIndex=-1;
  if(mode==='feed'&&hasMatchday){
   content.append(scoreboard?renderPopupScoreboard(matchday,results,dayRows,lang,shortNames):todaySection(true));
  }
  let list=[];
  if(mode==='feed'){
   const now=Date.now();
   list=popupStories(now);
   leadTimer=scheduleChitekoLeadExpiry(list[0],preview,now,()=>{
    if(!disposed&&dialog.open&&mode==='feed'){render();root.querySelector('.ctn-close').focus({preventScroll:true});}
   });
  }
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
     const seenMedia=new Set();
   list.forEach((a,index)=>(index<3?leads:grid).append(popupRow(a,index,id=>navigate('article',id),seenMedia)));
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
 dialog.addEventListener('close',()=>{clearTimeout(leadTimer);stopPaging?.();navigation++;if(!focusHandoff&&opener?.isConnected)opener.focus({preventScroll:true});focusHandoff=false;opener=null;if(!disposed&&typeof onClose==='function')onClose({news:feed.length>0,matchday:hasMatchday});});
 dialog.addEventListener('click',e=>{if(e.target===dialog){const r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close();}});
 return {dialog,async open(){if(disposed)throw Error('Disposed');if(!ready)await loaded;if(disposed)throw Error('Disposed');if(dialog.open)return true;
  // Native modal handles inert background, Tab and Escape. Never stack over existing notices.
  if((typeof canOpen==='function'&&!canOpen())||(!hasMatchday&&(automatic?!freshStories().length:matchday!==null&&!feed.length))||document.querySelector('dialog[open]')||[...document.querySelectorAll('.modal-overlay')].some(e=>e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden'))return false;
  opener=document.activeElement;mode='feed';selected=null;render();if(!dialog.isConnected)document.body.append(dialog);dialog.showModal();root.querySelector('.ctn-close').focus();return true;},
  close(){if(dialog.open)dialog.close();},setLanguage(value){lang=value==='en'?'en':'ko';if(dialog.open){render();root.querySelector('.ctn-close').focus();}},
  setArticles(next,nextArchive=next){feed=chitekoStories(next).filter(a=>a.status!=='archived');history=chitekoStories(nextArchive);if(dialog.open){render();root.querySelector('.ctn-close').focus();}},
  destroy(){disposed=true;clearTimeout(leadTimer);stopPaging?.();if(dialog.open)dialog.close();dialog.remove();style.remove();}};
}

