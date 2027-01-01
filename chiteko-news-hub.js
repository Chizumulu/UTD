// The hub shares news rendering with the popup and mounts the existing weekly report.
import {
 NEWS_LABELS,chitekoStories,chitekoDisplayDate,rankChitekoTopStories,scheduleChitekoLeadExpiry,sortChitekoLatest,chitekoVideoMedia,
 createChitekoStoryRenderer,newsButton,newsText,renderChitekoMatchday,appendNewsPages,NEWS_PAGE_SIZE,newsNewBadge,articleLines
} from './chiteko-news-popup.js';

import {createNewsAnalytics} from './chiteko-analytics.js?v=1';

const categories=['all','club','league','faCup2627','mmbelwaCup','video']; // SNS posts appear in the existing club category.
const HUB={
 ko:{all:'전체',video:'영상',filters:'뉴스 분류',news:'뉴스',report:'주차별 리포트',missing:'이 분류에 새로 등록된 뉴스가 없어요.',unavailable:'이용할 수 없는 기사입니다.',home:'홈으로',search:'기사 검색',searchHint:'제목·구단명·대회 검색',month:'기사 날짜',allDates:'전체 날짜',archive:'지난 뉴스 포함',results:'검색 결과',archiveTitle:'전체 기사',noResults:'조건에 맞는 기사가 없어요.',clear:'초기화',more:'더 보기',archived:'지난 뉴스',count:n=>n+'건'},
 en:{all:'All',video:'Video',filters:'News categories',news:'News',report:'Weekly Report',missing:'There are no new stories in this category.',unavailable:'This article is unavailable.',home:'Home',search:'Search articles',searchHint:'Title, club or competition',month:'Article date',allDates:'All dates',archive:'Include past news',results:'Search results',archiveTitle:'All articles',noResults:'No articles match these filters.',clear:'Reset',more:'Show more',archived:'Past news',count:n=>n+' articles'}
};
const EDITION={
 ko:{options:'필터',related:'관련 뉴스',result:'경기 결과',fixture:'경기 일정',qualifier:'컵 진출',forfeit:'몰수 경기',video:'하이라이트',edition:'ko-KR',zone:'Asia/Seoul'},
 en:{options:'Filters',related:'Related news',result:'Match result',fixture:'Fixtures',qualifier:'Cup qualification',forfeit:'Forfeit',video:'Highlights',edition:'en-GB',zone:'Africa/Blantyre'}
};
function storyType(a){
 if(a.competition==='video')return 'video';
 // Use the paired public article labels emitted for administrative results.
 if(a.ko.subtitle.endsWith(' | 몰수 경기')&&a.en.subtitle.endsWith(' | Administrative result'))return 'forfeit';
 return a.type==='schedule'?'fixture':a.type;
}
const comparable=value=>String(value??'').normalize('NFKC').replace(/[^\p{L}\p{N}]+/gu,'').toLowerCase();

// Some columns are filed on the day of publication, not the day of the game.
// Keep only the reviewed cross-references here. Titles, dates and media stay in the feed.
const karonga='faCup2627:north-r2-4';
const playerFeature='analysis:league:player-01-steve-phiri-2026-12-29';
const columnFixture=new Map([
 [playerFeature,karonga],
 ['analysis:league:fa-cup-karonga-rumphi-2026-12-23',karonga],
 ['analysis:league:fa-cup-r32-dedza-2026-12-31','faCup2627:fa-r32-10']
]);
function bundleMatch(a){
 if(!a.club||!['league','faCup2627','mmbelwaCup'].includes(a.competition))return null;
 const fixtureId=a.type==='column'&&columnFixture.get(a.id);
 if(!fixtureId&&a.teams?.length!==2)return null;
 try{
  const m=window.UTDResolveNewsMatch?.(fixtureId?{...a,fixtureId}:a);
  if(!m?.id||!m.href?.startsWith('#/')||fixtureId&&fixtureId!==a.competition+':'+m.id)return null;
  if(a.teams?.length&&!([m.home,m.away].every(team=>a.teams.includes(team))))return null;
  return m;
 }catch{return null;}
}

function matchPlayers(match,competition){
 if(!match.score?.every(Number.isInteger)||typeof squadData==='undefined')return [];
 const league=competition==='league';
 const records=league?squadPlayerStats:squadPlayerStatsByCup[competition];
 return Object.entries(records||{}).flatMap(([id,record])=>{
  const player=findProfilePlayer(id)?.player;
  if(!player)return [];
  const event=record.history?.find(h=>league?
   findOurLineupMatch(h.roundKey,h)?.fixtureId===match.id:
   h.roundKey===competition+':'+match.id&&(!h.date||h.date===match.date));
  return event&&(event.wasMotm||event.goals)?[{id,player,event}]:[];
 }).sort((a,b)=>Number(b.event.wasMotm)-Number(a.event.wasMotm)||b.event.goals-a.event.goals);
}

// Match only public article text and public team/category labels, never private evidence.
const pageSize=NEWS_PAGE_SIZE;
const normalizeSearch=value=>String(value??'').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const monthFormatters=new Map();
function monthKey(a,language,preview){
 if(!monthFormatters.has(language))monthFormatters.set(language,new Intl.DateTimeFormat('en-CA',{timeZone:language==='ko'?'Asia/Seoul':'Africa/Blantyre',year:'numeric',month:'2-digit'}));
 const p=monthFormatters.get(language).formatToParts(new Date(chitekoDisplayDate(a,preview)));
 return p.find(x=>x.type==='year').value+'-'+p.find(x=>x.type==='month').value;
}
function searchText(a){
 const values=[a.competition,...(Array.isArray(a.teams)?a.teams.filter(x=>typeof x==='string'):[])];
 for(const lang of ['ko','en']){
  values.push(a[lang].title,a[lang].subtitle,...a[lang].paragraphs,NEWS_LABELS[lang][a.competition]);
  if(a.club)values.push(NEWS_LABELS[lang].club);
 if(a.headlineOriginal)values.push(a.headlineOriginal.title,a.headlineOriginal.subtitle);
 }
 if(a.competition==='video')values.push('영상','Video','YouTube','유튜브');
 if(a.competition==='instagram'||a.links?.some(l=>l.kind==='instagram'))values.push('인스타그램','Instagram','SNS');
 return normalizeSearch(values.join(' '));
}

export function createChitekoNewsHub(root,{onTab,onArticleChange=()=>{}}){
 let feed,language='ko',matchday,category='all',selection=null,activeTab='news',newsDirty=true,articleOnly=false;
 let listHeading,articleHeading,selectedButton,returnId=null,stopPaging,leadTimer,listPosition=null,optionsOpen=false;
 let stories=[],byId=new Map(),catalog=null,query='',month='',includeArchive=false,visibleLimit=pageSize;
 const analytics=createNewsAnalytics();
 const searchable=new Map(),monthCache=new Map(),availableMonths=new Map();
 function sortedCatalog(){
  if(!catalog)catalog=sortChitekoLatest(byId.values(),feed.preview===true);
  return catalog;
 }
 function getMonth(a){
  const key=language+'|'+a.id;
  if(!monthCache.has(key))monthCache.set(key,monthKey(a,language,feed.preview===true));
  return monthCache.get(key);
 }
 function getMonths(){
  if(!availableMonths.has(language))availableMonths.set(language,[...new Set([...byId.values()].map(getMonth))].sort().reverse());
  return availableMonths.get(language);
 }
 function getSearch(a){
  if(!searchable.has(a.id))searchable.set(a.id,searchText(a));
  return searchable.get(a.id);
 }

 const chrome=newsText('div','ctn-hub-chrome');
 const header=newsText('header','ctn-hub-header');
 const brand=newsText('div','ctn-hub-brand');
 const title=newsText('h1','ctn-brand-title');
 title.lang='en';
 const masthead=newsText('div','ctn-masthead');
 const signature=newsText('span','ctn-edition-name');
 const intro=newsText('p','ctn-edition-intro');
 const editionDate=newsText('time','ctn-edition-date');
 const previewLabel=newsText('p','ctn-hub-preview');
 masthead.append(title,signature,intro);
 brand.append(masthead,editionDate);
 header.append(brand,previewLabel);
 const toolbar=newsText('div','ctn-hub-toolbar');
 const tablist=newsText('div','ctn-hub-tabs ctn-hub-filters');
 tablist.setAttribute('role','tablist');
 const searchSlot=newsText('div','ctn-hub-search-slot');
 searchSlot.hidden=true;
 toolbar.append(tablist,searchSlot);
 chrome.append(header,toolbar);

 const content=newsText('div','ctn-hub-content');
 content.id='chitekoNewsPanel';
 const reportPanel=newsText('div','ctn-hub-report-panel');
 reportPanel.id='chitekoReportPanel';
 const panels={news:content,report:reportPanel};
 const tabs={};
 const navKeys=[...categories,'report'];
 const selectedKey=()=>activeTab==='report'?'report':category;
 function syncNavigation(){
  const current=selectedKey();
  for(const [key,tab] of Object.entries(tabs)){
   tab.setAttribute('aria-selected',String(key===current));
   tab.tabIndex=key===current?0:-1;
  }
  content.setAttribute('aria-labelledby',tabs[category].id);
  reportPanel.setAttribute('aria-labelledby',tabs.report.id);
  searchSlot.hidden=activeTab!=='news'||selection!==null||articleOnly;
 }
 for(const key of navKeys){
  const tab=newsButton('ctn-hub-tab'+(key==='report'?'':' ctn-hub-filter'),'',()=>{
   if(key==='report'){
    if(activeTab==='report')focusTab();
    else onTab('report');
    return;
   }
   const wasReport=activeTab==='report';
   const changed=category!==key;
   category=key;
   if(changed){visibleLimit=pageSize;newsDirty=true;}
   if(wasReport){
    onTab('news');
   }else if(selection!==null){
    selection=null;returnId=null;listPosition=null;visibleLimit=pageSize;
    renderNews();onArticleChange();
   }else if(changed)renderNews();
   syncNavigation();
   tabs[key].focus();
  });
  tab.id=key==='all'?'chitekoNewsTab':key==='report'?'chitekoReportTab':'chitekoCategoryTab-'+key;
  tab.setAttribute('role','tab');
  tab.setAttribute('aria-controls',key==='report'?reportPanel.id:content.id);
  if(key!=='report')tab.dataset.category=key;
  tablist.append(tab);
  tabs[key]=tab;
 }
 for(const panel of Object.values(panels))panel.setAttribute('role','tabpanel');
 tablist.addEventListener('keydown',event=>{
  const {key}=event;
  const current=navKeys.findIndex(id=>event.target===tabs[id]);
  if(current<0||!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End'].includes(key))return;
  event.stopPropagation();
  if(key==='ArrowUp'||key==='ArrowDown')return;
  event.preventDefault();
  const target=key==='Home'?0:key==='End'?navKeys.length-1:(current+(key==='ArrowRight'?1:-1)+navKeys.length)%navKeys.length;
  for(const [id,tab] of Object.entries(tabs))tab.tabIndex=id===navKeys[target]?0:-1;
  tabs[navKeys[target]].focus();
 });
 tablist.addEventListener('focusout',event=>{
  if(!tablist.contains(event.relatedTarget))syncNavigation();
 });
 root.replaceChildren(chrome,content,reportPanel);

 function localize(){
  const labels=HUB[language],t=NEWS_LABELS[language];
  const edition=EDITION[language];
  root.lang=language;
  title.textContent=t.tag;
  signature.textContent=language==='ko'?t.brand:'';
  signature.hidden=language!=='ko';
  intro.textContent=t.intro;
  const now=new Date();
  editionDate.dateTime=new Intl.DateTimeFormat('en-CA',{timeZone:edition.zone,year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
  editionDate.textContent=new Intl.DateTimeFormat(edition.edition,{timeZone:edition.zone,year:'numeric',month:'short',day:'numeric',weekday:'short'}).format(now);
  tablist.setAttribute('aria-label',t.brand);
  for(const key of categories)tabs[key].textContent=labels[key]??t[key];
  tabs.report.textContent=labels.report;
  syncNavigation();
  previewLabel.hidden=feed.preview!==true;
  previewLabel.textContent=feed.preview===true?t.preview:'';
 }

 function focusTab(){tabs[selectedKey()].focus();}

 function showTab(key,reportView,reportLanguage){
  activeTab=key;
  for(const [id,panel] of Object.entries(panels))panel.hidden=id!==key;
  syncNavigation();
  if(key==='report'){
   reportPanel.lang=reportLanguage;
   reportPanel.append(reportView);
  }else if(newsDirty||(!feed.preview&&selection===null))renderNews();
 }

 function renderNews(){
  const t=NEWS_LABELS[language],labels=HUB[language];
  const edition=EDITION[language];
  const {detail,visual,meta}=createChitekoStoryRenderer({
   language,preview:feed.preview===true,crestByTeam:feed.crestByTeam??{}
  });
  clearTimeout(leadTimer);
  stopPaging?.();
  content.replaceChildren();
  searchSlot.replaceChildren();
  syncNavigation();
  listHeading=articleHeading=selectedButton=null;
  newsDirty=false;
  if(selection!==null){
   if(!articleOnly){
    const back=newsButton('ctn-back','‹ '+t.back,()=>{
     returnId??=selection;
     selection=null;
     renderNews();
     onArticleChange();
     restoreList();
    });
    content.append(back);
   }
   const story=byId.get(selection);
   if(story){
    const article=detail(story);
    article.querySelector('.ctn-tags').replaceWith(storyLabel(story));
    const subtitle=article.querySelector('.ctn-subtitle');
    if(!hasDeck(story))subtitle.remove();
    if(!story.club&&!article.querySelector('.ctn-crest,.ctn-play'))article.querySelector('.ctn-visual').remove();
    content.append(article);
    if(!feed.preview){analytics.label(article.querySelector('.ctn-meta'),story.id,language);analytics.view(story.id,language);}
    articleHeading=article.querySelector('.ctn-detail-title');
    if(!articleOnly&&feed.preview!==true){
     let actions=[];try{actions=window.UTDNewsDataLinks?.(story)||[];}catch{}
     if(actions.length){
      const section=newsText('section','ctn-data-links');
      const heading=newsText('h3','ctn-editorial-heading',language==='ko'?'관련 경기·선수 데이터':'Related match & player data');
      heading.id='chitekoRelatedData';section.setAttribute('aria-labelledby',heading.id);
      const links=newsText('div');
      for(const action of actions)links.append(newsButton('ctn-data-link',language==='ko'?action.ko:action.en,action.run));
      section.append(heading,links);content.append(section);
     }
    }
    if(!articleOnly&&!appendBundle(content,story)){
     const teams=new Set(Array.isArray(story.teams)?story.teams:[]);
     const candidates=sortedCatalog().filter(a=>a.id!==story.id&&a.status!=='archived');
     const related=candidates.filter(a=>Array.isArray(a.teams)&&a.teams.some(team=>teams.has(team)));
     for(const a of candidates){
      if(related.length>=3)break;
      if(a.competition===story.competition&&!related.includes(a))related.push(a);
     }
     if(related.length){
      const section=newsText('section','ctn-related');
      const heading=newsText('h3','ctn-editorial-heading',edition.related);
      heading.id='chitekoRelatedNews';
      section.setAttribute('aria-labelledby',heading.id);
      const links=newsText('ul','ctn-related-links');
      for(const a of related.slice(0,3)){
       const item=newsText('li');
       const video=chitekoVideoMedia(a);
       item.append(video?card(a,'related',video):storyLink(a));
       links.append(item);
      }
      section.append(heading,links);
      content.append(section);
     }
    }
   }else{
    articleHeading=newsText('h2','ctn-detail-title ctn-empty',labels.unavailable);
    articleHeading.tabIndex=-1;
    articleHeading.setAttribute('role','status');
    content.append(articleHeading);
   }
   if(articleOnly){
    const home=newsText('a','ctn-back',labels.home);
    home.href='#/';
    content.append(home);
   }
   return;
  }

  const search=newsText('div','ctn-hub-search');
  const searchLabel=newsText('label','ctn-search-label',labels.search);
  const input=newsText('input','ctn-search-input');
  input.id='chitekoArticleSearch';input.type='search';input.maxLength=160;input.placeholder=labels.searchHint;input.value=query;input.autocomplete='off';
  searchLabel.htmlFor=input.id;
  const searchField=newsText('div','ctn-search-field');searchField.append(searchLabel,input);
  const monthField=newsText('div','ctn-search-field'),monthLabel=newsText('label','ctn-search-label',labels.month);
  const dates=newsText('select','ctn-search-month');dates.id='chitekoArticleMonth';monthLabel.htmlFor=dates.id;
  const months=[...getMonths()];
  if(month&&!months.includes(month))months.push(month);
  for(const value of ['',...months]){
   const option=newsText('option','',value||labels.allDates);option.value=value;dates.append(option);
  }
  dates.value=month;monthField.append(monthLabel,dates);
  const archiveLabel=newsText('label','ctn-search-archive'),archive=newsText('input','');
  archive.type='checkbox';archive.checked=includeArchive;archive.id='chitekoIncludeArchive';archiveLabel.append(archive,newsText('span','',labels.archive));
  const clear=newsButton('ctn-search-reset',labels.clear,()=>{
   query='';month='';includeArchive=false;category='all';visibleLimit=pageSize;optionsOpen=false;
   renderNews();root.querySelector('#chitekoArticleSearch')?.focus();
  });
  const options=newsText('div','ctn-search-options');
  options.id='chitekoSearchOptions';
  options.append(monthField,archiveLabel,clear);
  const filterToggle=newsButton('ctn-search-toggle',edition.options,()=>{
   optionsOpen=!optionsOpen;
   syncOptions();
  });
  filterToggle.setAttribute('aria-controls',options.id);
  function syncOptions(){
   const active=Number(Boolean(month))+Number(includeArchive);
   options.hidden=!optionsOpen;
   filterToggle.setAttribute('aria-expanded',String(optionsOpen));
   filterToggle.textContent=edition.options+(active?' ('+active+')':'');
  }
  syncOptions();
  search.append(searchField,filterToggle,options);
  search.addEventListener('keydown',event=>{
   if(event.key==='Escape'&&optionsOpen){event.preventDefault();optionsOpen=false;syncOptions();filterToggle.focus();}
  });
  searchSlot.append(search);
  listHeading=newsText('h2','ctn-content-title');listHeading.tabIndex=-1;
  const count=newsText('p','ctn-search-count');count.setAttribute('role','status');
  const results=newsText('div','ctn-search-results');content.append(listHeading,count,results);
  function card(a,placement,video=chitekoVideoMedia(a)){
   const hero=placement==='lead';
   const node=newsText('article','ctn-story ctn-editorial-story ctn-editorial-'+placement+(hero?' ctn-hero':'')+(video?' ctn-video-story':''));
   const graphic=visual(a,hero,video);
   if(graphic.querySelector('.ctn-crest,.ctn-play')){
    graphic.setAttribute('aria-hidden','true');
    node.append(graphic);
   }
   const body=newsText('div','ctn-story-body');
   const heading=newsText(placement==='latest'?'h4':'h3','ctn-story-title');
   const link=storyLink(a);
   heading.append(link);
   body.append(storyLabel(a),heading);
   if((hero||video)&&hasDeck(a))body.append(newsText('p','ctn-subtitle',a[language].subtitle));
   if(hero&&!video&&a.type!=='schedule-roundup'){
    const copy=a[language];
    const excerpt=articleLines(a,language).find(p=>typeof p==='string'&&comparable(p)&&![comparable(copy.title),comparable(copy.subtitle)].includes(comparable(p)));
    if(excerpt)body.append(newsText('p','ctn-excerpt',excerpt));
   }
   const metadata=meta(a);body.append(metadata);
   if(!feed.preview)analytics.label(metadata,a.id,language);
   node.append(body);
   if(placement!=='related'&&a.id===returnId)selectedButton={id:a.id,button:link};
   return node;
  }
  // A club-only handshake between the public feed and the same resolver used in
  // the article body. Never infer fixtures from a video title or a shared opponent.
  function appendBundle(host,anchor,leadId){
   if(feed.preview)return;
   const match=bundleMatch(anchor);
   if(!match)return;
   const key=anchor.competition+':'+match.id;
   const front=leadId!==undefined;
   const omit=front?leadId:anchor.id;
   const same=sortedCatalog().filter(a=>{
    if(a.id===omit||a.competition!==anchor.competition||!a.club)return false;
    if(a.id===anchor.id)return true;
    if(a.id!==key&&columnFixture.get(a.id)!==key&&
      !(match.date&&a.eventDate===match.date&&a.teams?.includes(match.home)&&a.teams.includes(match.away)))return false;
    return bundleMatch(a)?.id===match.id;
   });
   if(!same.length||front&&same.length<2)return;
   const priority=a=>a.id===anchor.id?0:a.id===key?1:a.id===playerFeature?2:3;
   same.sort((a,b)=>priority(a)-priority(b));
   const [main,...others]=same;
   const related=others.slice(0,3);
   // Separate broader follow-ups from exact coverage. Keep these in the
   // article view only so the front page never displaces an unrelated lead.
   if(!front){
    for(const a of sortedCatalog()){
     if(related.length===3)break;
     if(a.id!==omit&&a.club&&a.status!=='archived'&&a.competition===anchor.competition&&!same.includes(a))related.push(a);
    }
   }
   const ny=new URLSearchParams(location.search).get('lang');
   const tr=(ko,en,chewa)=>language==='ko'?ko:ny==='ny'||ny==='chichewa'?chewa:en;
   const section=newsText('section','ctn-match-bundle'+(front?'':' ctn-related'));
   section.dataset.fixture=key;
   const heading=newsText('h3','ctn-editorial-heading',tr('한 경기 모아보기','Match coverage','Nkhani za masewera'));
   heading.id='chitekoMatchCoverage';
   section.setAttribute('aria-labelledby',heading.id);
   const score=match.score?.length===2&&match.score.every(Number.isInteger)?match.score.join('–'):'vs';
   const team=side=>language==='ko'&&match[side+'Ko']||match[side];
   heading.append(newsText('span','ctn-bundle-fixture',[t[anchor.competition],match.date,team('home')+' '+score+' '+team('away')].filter(Boolean).join(' · ')));
   const body=newsText('div','ctn-bundle-body');
   const primary=card(main,'bundle-main');
   primary.classList.add('ctn-bundle-main');
   body.append(primary);
   if(related.length){
    const side=newsText('div','ctn-bundle-side');
    const list=newsText('ul','ctn-related-links ctn-bundle-links');
    list.id='chitekoMatchStories';
    for(const a of related){
     const item=newsText('li');
     const link=storyLink(a);
     if(!same.includes(a))item.append(newsText('small','ctn-bundle-label',tr('같은 대회','Same competition','Mpikisano womwewo')));
     else if(a.status==='archived')item.append(newsText('small','ctn-bundle-label',labels.archived));
     if(front&&a.id===returnId)selectedButton={id:a.id,button:link};
     item.append(link);list.append(item);
    }
    side.append(list);
    if(related.length>2){
     const toggle=newsButton('ctn-bundle-toggle','',()=>expand(toggle.getAttribute('aria-expanded')!=='true'));
     toggle.setAttribute('aria-controls',list.id);
     function expand(value){
      toggle.setAttribute('aria-expanded',String(value));
      toggle.textContent=value?tr('접기','Show less','Chepetsani'):tr('기사 더 보기','More stories','Nkhani zina');
      list.classList.toggle('ctn-bundle-open',value);
     }
     expand(front&&related[2].id===returnId);
     side.append(toggle);
    }
    body.append(side);
   }
   const links=newsText('div','ctn-bundle-actions');
   const record=newsText('a','ctn-inline-link ctn-bundle-record',tr('경기 기록 보기','Match centre','Zambiri za masewera')+' →');
   record.href=match.href;
   record.addEventListener('click',event=>{
    if(!event.defaultPrevented&&!event.button&&!event.metaKey&&!event.ctrlKey&&!event.shiftKey&&!event.altKey&&window.UTDOpenContentLink?.(record.hash))event.preventDefault();
   });
   links.append(record);
  for(const {player,id,event} of matchPlayers(match,anchor.competition).slice(0,2)){
   const role=event.wasMotm?'MOTM':tr('득점','Scorer','Wagoletsa');
   const profile=newsText('a','ctn-inline-link ctn-bundle-player',role+' · '+(language==='ko'?player.nameKo:player.nameEn)+' →');
   profile.href='#/player/'+encodeURIComponent(id);links.append(profile);
  }
  if(anchor.competition==='faCup2627'&&/^fa-r32-/.test(match.id)){
   const route=newsText('a','ctn-inline-link',tr('32강 특집','Round of 32','Matimu 32')+' →');
   route.href='#/cup/faCup2627/r32';links.append(route);
  }
  if(key===karonga){
    if(byId.has('analysis:league:year-review-2026-12-30')){
     const image=newsText('a','ctn-inline-link',tr('결승골 카드뉴스','Winning goal · card in Korean','Chigoli chopambana · Chikorea')+' ↗');
     image.href='./news-media/year-2026/35.webp';image.target='_blank';image.rel='noopener noreferrer';links.append(image);
    }
   }
   section.append(heading,body,links);host.append(section);
   return new Set([main,...related].map(a=>a.id));
  }
  let resultsVersion=0;
  function drawResults(){
   const version=++resultsVersion;
   selectedButton=null;
   clearTimeout(leadTimer);
   stopPaging?.();
   results.replaceChildren();
   const words=normalizeSearch(query).split(' ').filter(Boolean);
   // A nonempty query or date always looks beyond the priority-limited home feed.
   const expanded=includeArchive||!!query.trim()||!!month;
   const source=expanded?sortedCatalog():stories;
   const visible=source.filter(a=>(category==='all'||(category==='club'?a.club:a.competition===category))&&
    (!month||getMonth(a)===month)&&(!query.trim()||(words.length>0&&words.every(w=>getSearch(a).includes(w)))));
   listHeading.textContent=expanded?(query.trim()||month?labels.results:labels.archiveTitle):category==='all'?t.top:labels[category]??t[category];
   count.hidden=!expanded;count.textContent=expanded?labels.count(visible.length):'';
   const featured=!expanded&&category==='all';
   const today=featured?renderChitekoMatchday(matchday,language,{editorial:true}):null;
   const preview=feed.preview===true,now=Date.now();
   const top=featured?rankChitekoTopStories(visible,preview,now,byId.values()):visible;
   if(!top.length&&!today){
    const empty=newsText('p','ctn-empty',expanded?labels.noResults:category==='all'?t.empty:labels.missing);
    empty.setAttribute('role','status');results.append(empty);return;
   }
   const grid=newsText('div','ctn-grid ctn-editorial-front');
   let remaining=featured||expanded||preview?visible:sortChitekoLatest(visible);
   if(featured&&top.length){
    leadTimer=scheduleChitekoLeadExpiry(top[0],preview,now,()=>{
     if(activeTab==='news'&&selection===null&&results.isConnected)drawResults();
    });
    const lead=newsText('div','ctn-lead-layout');
    lead.append(card(top[0],'lead'));
    const bundle=document.createDocumentFragment();
    let bundled;
    if(!preview){
     const club=top.filter(a=>a.club&&['result','scorers','qualifier'].includes(a.type));
     for(const a of club.slice(0,5)){
      bundled=appendBundle(bundle,a,top[0].id);
      if(bundled)break;
     }
    }
    const rest=top.slice(1).filter(a=>!bundled?.has(a.id));
    const followups=rest.slice(0,3);
    if(followups.length){
     const stack=newsText('div','ctn-followups');
     for(const a of followups)stack.append(card(a,'followup'));
     lead.append(stack);
    }
    grid.append(lead,bundle);
    remaining=sortChitekoLatest(rest.slice(followups.length),preview);
   }
   if(today)grid.append(today);
   if(featured&&!preview){
    const records=globalThis.UTDRecords?.desk(true);
    if(records)grid.append(records);
   }
   if(grid.childElementCount)results.append(grid);
   if(remaining.length){
    const list=newsText('section','ctn-editorial-list');
    if(featured){
     const heading=newsText('h3','ctn-editorial-heading',t.latest);
     heading.id='chitekoLatestNews';
     list.setAttribute('aria-labelledby',heading.id);
     list.append(heading);
    }
    const rows=newsText('div','ctn-editorial-rows');
    const more=newsText('button','ctn-search-more',labels.more);more.type='button';
    list.append(rows,more);
    results.append(list);
    const returnIndex=remaining.findIndex(a=>a.id===returnId);
    visibleLimit=Math.max(pageSize,visibleLimit,returnIndex+1);
    stopPaging=appendNewsPages(remaining,rows,more,a=>card(a,featured?'latest':'section'),visibleLimit);
   }
   if(featured&&!preview)drawPopular(version);
  }
  const update=()=>{visibleLimit=pageSize;drawResults();};
  input.addEventListener('input',event=>{query=input.value;if(!event.isComposing)update();});
  input.addEventListener('compositionend',()=>{query=input.value;update();});
  dates.addEventListener('change',()=>{month=dates.value;syncOptions();update();});
  archive.addEventListener('change',()=>{includeArchive=archive.checked;syncOptions();update();});
  drawResults();
  function drawPopular(version){
   analytics.popular().then(rows=>{
    if(version!==resultsVersion||!results.isConnected||selection!==null||category!=='all'||query.trim()||month||includeArchive)return;
    const ranked=rows.filter(row=>byId.has(row.id)&&row.week>0).slice(0,5);
    if(!ranked.length)return;
    const panel=newsText('section','ctn-popular');
    const heading=newsText('h3','ctn-editorial-heading',language==='ko'?'많이 본 뉴스 · 최근 7일':'Most read · last 7 days');
    heading.id='chitekoPopularNews';
    panel.setAttribute('aria-labelledby',heading.id);
    const list=newsText('ol','ctn-popular-links');
    for(const [index,row] of ranked.entries()){
     const li=newsText('li');
     const rank=newsText('span','ctn-popular-rank',String(index+1));rank.setAttribute('aria-hidden','true');
     const views=newsText('span','ctn-popular-views');
     const eye=newsText('span','ctn-popular-eye');eye.setAttribute('aria-hidden','true');
     const number=row.week.toLocaleString(language);
     views.setAttribute('aria-label',language==='ko'?number+'회 조회':number+' views');
     views.append(eye,newsText('span','',number));
     li.append(rank,storyLink(byId.get(row.id)),views);
     list.append(li);
    }
    panel.append(heading,list);
    results.insertBefore(panel,results.querySelector(':scope > .ctn-editorial-list'));
   });
  }

  function hasDeck(a){
   const copy=a[language];
   const subtitle=comparable(copy.subtitle);
 if(a.type==='schedule-roundup'&&/^\d+경기 일정$/.test(copy.subtitle)&&copy.title.includes(copy.subtitle))return false;
   return Boolean(subtitle&&subtitle!==comparable(copy.title));
  }
  function storyLabel(a){
   const label=newsText('div','ctn-editorial-label');
   const type=storyType(a);
   label.append(newsText('span','ctn-category',type==='video'?edition.video:t[a.competition]));
   if(['result','fixture','qualifier','forfeit'].includes(type)){
    const kind=newsText('span','ctn-edition-type',edition[type]);
    kind.dataset.kind=type;
    label.append(kind);
   }
   if(a.club)label.append(newsText('span','ctn-edition-club',t.club));
   if(a.status==='archived')label.append(newsText('span','ctn-archive-tag',labels.archived));
   const badge=newsNewBadge(a,feed.preview===true);if(badge)label.append(badge);
   return label;
  }
  function storyLink(a){
   const link=newsText('a','ctn-read',a[language].title);
   link.href='#/news/article/'+encodeURIComponent(a.id);
   link.addEventListener('click',event=>{
    if(event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
    event.preventDefault();
    if(selection===null){
     returnId=a.id;
     listPosition={y:window.scrollY,offset:link.getBoundingClientRect().top};
     visibleLimit=Math.max(visibleLimit,content.querySelector('.ctn-editorial-rows')?.childElementCount??0);
    }
    selection=a.id;
    renderNews();
    onArticleChange();
    articleHeading.focus();
   });
   return link;
  }
 }

 function restoreList(){
  const target=selectedButton?.button;
  (target??listHeading)?.focus({preventScroll:!!listPosition});
  if(listPosition){
   const y=target?window.scrollY+target.getBoundingClientRect().top-listPosition.offset:listPosition.y;
   window.scrollTo({top:y,behavior:'instant'});
  }
  returnId=null;
  listPosition=null;
 }

 function enter({feed:nextFeed,language:nextLanguage,matchday:nextDay,articleId,preserve=false,articleOnly:nextOnly=false}){
  const reset=!preserve||feed!==nextFeed;
  const previous=selection;
  if(reset){
   category='all';query='';month='';includeArchive=false;visibleLimit=pageSize;optionsOpen=false;
   listPosition=null;
   const rows=[...nextFeed.articles,...nextFeed.archive];
   const blocked=new Set(rows.filter(a=>a?.status&&!['active','archived'].includes(a.status)).map(a=>a.id));
   stories=chitekoStories(nextFeed.articles).filter(a=>a.status!=='archived'&&!blocked.has(a.id));
   byId=new Map(chitekoStories([...stories,...nextFeed.archive]).filter(a=>!blocked.has(a.id)).map(a=>[a.id,a]));
   const projected=new Set(stories.map(a=>a.id));
   stories.push(...sortChitekoLatest([...byId.values()].filter(a=>a.status!=='archived'&&!projected.has(a.id)),nextFeed.preview===true));
   catalog=null;
   searchable.clear();monthCache.clear();availableMonths.clear();
   selection=null;
   returnId=null;
  }
  if(articleId!==undefined){
   selection=typeof articleId==='string'?articleId:null;
   returnId=reset?selection:returnId??selection??previous;
  }
  if(reset||previous!==selection||articleOnly!==nextOnly||language!==nextLanguage||JSON.stringify(matchday)!==JSON.stringify(nextDay))newsDirty=true;
  articleOnly=nextOnly;
  toolbar.hidden=articleOnly;tablist.hidden=articleOnly;
  feed=nextFeed;
  language=nextLanguage;
  matchday=nextDay;
  localize();
 }
 return {
  enter,showTab,focusTab,articleId:()=>selection,
  setArticleOnly(value){
   if(articleOnly===value)return;
   articleOnly=value;
   toolbar.hidden=value;tablist.hidden=value;
   newsDirty=true;
   if(activeTab==='news')renderNews();
  },
  focus(){
   if(activeTab==='report')focusTab();
   else if(selection===null&&returnId!==null)restoreList();
   else (articleHeading??listHeading)?.focus();
  },
  setLanguage(value,reportLanguage){
   reportPanel.lang=reportLanguage;
   if(language===value)return;
   language=value;
   localize();
   newsDirty=true;
   if(activeTab==='news')renderNews();
  }
 };
}
