// The hub shares news rendering with the popup and mounts the existing weekly report.
import {
 NEWS_LABELS,chitekoStories,createChitekoStoryRenderer,newsButton,newsText,renderChitekoMatchday,appendNewsPages,NEWS_PAGE_SIZE
} from './chiteko-news-popup.js';

const categories=['all','club','league','faCup2627','mmbelwaCup','video'];
const HUB={
 ko:{all:'전체',video:'영상',filters:'뉴스 분류',news:'뉴스',report:'주차별 리포트',missing:'이 분류에 새로 등록된 뉴스가 없어요.',unavailable:'이용할 수 없는 기사입니다.',home:'홈으로',search:'기사 검색',searchHint:'제목·구단명·대회 검색',month:'기사 날짜',allDates:'전체 날짜',archive:'지난 뉴스 포함',results:'검색 결과',archiveTitle:'전체 기사',noResults:'조건에 맞는 기사가 없어요.',clear:'초기화',more:'더 보기',archived:'지난 뉴스',count:n=>n+'건'},
 en:{all:'All',video:'Video',filters:'News categories',news:'News',report:'Weekly Report',missing:'There are no new stories in this category.',unavailable:'This article is unavailable.',home:'Home',search:'Search articles',searchHint:'Title, club or competition',month:'Article date',allDates:'All dates',archive:'Include past news',results:'Search results',archiveTitle:'All articles',noResults:'No articles match these filters.',clear:'Reset',more:'Show more',archived:'Past news',count:n=>n+' articles'}
};

// Match only public article text and public team/category labels, never private evidence.
const pageSize=NEWS_PAGE_SIZE;
const normalizeSearch=value=>String(value??'').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
function displayDate(a,preview){return (!preview&&(a.firstPublishedAt??(!Object.hasOwn(a,'firstPublishedAt')?a.publishedAt:null)))||(a.acceptedAt??a.publishedAt);}
const monthFormatters=new Map();
function monthKey(a,language,preview){
 if(!monthFormatters.has(language))monthFormatters.set(language,new Intl.DateTimeFormat('en-CA',{timeZone:language==='ko'?'Asia/Seoul':'Africa/Blantyre',year:'numeric',month:'2-digit'}));
 const p=monthFormatters.get(language).formatToParts(new Date(displayDate(a,preview)));
 return p.find(x=>x.type==='year').value+'-'+p.find(x=>x.type==='month').value;
}
function searchText(a){
 const values=[a.competition,...(Array.isArray(a.teams)?a.teams.filter(x=>typeof x==='string'):[])];
 for(const lang of ['ko','en']){
  values.push(a[lang].title,a[lang].subtitle,...a[lang].paragraphs,NEWS_LABELS[lang][a.competition]);
  if(a.club)values.push(NEWS_LABELS[lang].club);
 }
 if(a.competition==='video')values.push('영상','Video','YouTube','유튜브');
 return normalizeSearch(values.join(' '));
}

export function createChitekoNewsHub(root,{onTab,onArticleChange=()=>{}}){
 let feed,language='ko',matchday,category='all',selection=null,activeTab='news',newsDirty=true,articleOnly=false;
 let listHeading,articleHeading,selectedButton,returnId=null,stopPaging;
 let stories=[],byId=new Map(),catalog=null,query='',month='',includeArchive=false,visibleLimit=pageSize;
 const searchable=new Map(),monthCache=new Map(),availableMonths=new Map();
 function sortedCatalog(){
  if(!catalog)catalog=[...byId.values()].sort((a,b)=>displayDate(b,feed.preview===true).localeCompare(displayDate(a,feed.preview===true))||a.id.localeCompare(b.id));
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
 const previewLabel=newsText('p','ctn-hub-preview');
 brand.append(title,previewLabel);
 header.append(brand);
 const tablist=newsText('div','ctn-hub-tabs');
 tablist.setAttribute('role','tablist');
 chrome.append(header,tablist);

 const content=newsText('div','ctn-hub-content');
 content.id='chitekoNewsPanel';
 const reportPanel=newsText('div','ctn-hub-report-panel');
 reportPanel.id='chitekoReportPanel';
 const panels={news:content,report:reportPanel};
 const tabs={};
 for(const [key,panel] of Object.entries(panels)){
  const tab=newsButton('ctn-hub-tab','',()=>{
   if(key===activeTab)focusTab();
   else onTab(key);
  });
  tab.id=key==='news'?'chitekoNewsTab':'chitekoReportTab';
  tab.setAttribute('role','tab');
  tab.setAttribute('aria-controls',panel.id);
  tablist.append(tab);
  tabs[key]=tab;
  panel.setAttribute('role','tabpanel');
  panel.setAttribute('aria-labelledby',tab.id);
 }
 // Manual activation lets users visit a tab with the keyboard before loading a report.
 tablist.addEventListener('keydown',event=>{
  const {key}=event;
  if(event.target!==tabs.news&&event.target!==tabs.report)return;
  if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End'].includes(key))return;
  // The site's delegated tab handler auto-activates on arrows; this tablist loads on Enter or Space.
  event.stopPropagation();
  if(key==='ArrowUp'||key==='ArrowDown')return;
  event.preventDefault();
  const target=key==='Home'?'news':key==='End'?'report':event.target===tabs.news?'report':'news';
  for(const [id,tab] of Object.entries(tabs))tab.tabIndex=id===target?0:-1;
  tabs[target].focus();
 });
 tablist.addEventListener('focusout',event=>{
  if(tablist.contains(event.relatedTarget))return;
  for(const [key,tab] of Object.entries(tabs))tab.tabIndex=key===activeTab?0:-1;
 });
 root.replaceChildren(chrome,content,reportPanel);

 function localize(){
  const labels=HUB[language],t=NEWS_LABELS[language];
  root.lang=language;
  title.textContent=t.brand;
  tablist.setAttribute('aria-label',t.brand);
  tabs.news.textContent=labels.news;
  tabs.report.textContent=labels.report;
  previewLabel.hidden=feed.preview!==true;
  previewLabel.textContent=feed.preview===true?t.preview:'';
 }

 function focusTab(){tabs[activeTab].focus();}

 function showTab(key,reportView,reportLanguage){
  activeTab=key;
  for(const [id,tab] of Object.entries(tabs)){
   const current=id===key;
   tab.setAttribute('aria-selected',String(current));
   tab.tabIndex=current?0:-1;
   panels[id].hidden=!current;
  }
  if(key==='report'){
   reportPanel.lang=reportLanguage;
   reportPanel.append(reportView);
  }else if(newsDirty)renderNews();
 }

 function renderNews(){
  const t=NEWS_LABELS[language],labels=HUB[language];
  const {row,detail}=createChitekoStoryRenderer({
   language,preview:feed.preview===true,crestByTeam:feed.crestByTeam??{},allowThumbnails:false
  });
  stopPaging?.();
  content.replaceChildren();
  listHeading=articleHeading=selectedButton=null;
  newsDirty=false;
  if(selection!==null){
   if(!articleOnly){
    const back=newsButton('ctn-back','‹ '+t.back,()=>{
     const returning=selection;
     selection=null;
     renderNews();
     if(selectedButton?.id===returning)selectedButton.button.focus();
     else listHeading.focus();
     returnId=null;
     onArticleChange();
    });
    content.append(back);
   }
   const story=byId.get(selection);
   if(story){
    const article=detail(story);
    content.append(article);
    articleHeading=article.querySelector('.ctn-detail-title');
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

  const filters=newsText('div','ctn-hub-filters');
  filters.setAttribute('role','group');
  filters.setAttribute('aria-label',labels.filters);
  for(const key of categories){
   const filter=newsButton('ctn-hub-filter',labels[key]??t[key],()=>{
    if(category===key)return;
    category=key;
    visibleLimit=pageSize;
    renderNews();
    root.querySelector('.ctn-hub-filter[aria-pressed="true"]').focus();
   });
   filter.dataset.category=key;
   filter.setAttribute('aria-pressed',String(key===category));
   filters.append(filter);
  }
  content.append(filters);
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
   query='';month='';includeArchive=false;category='all';visibleLimit=pageSize;
   renderNews();root.querySelector('#chitekoArticleSearch')?.focus();
  });
  search.append(searchField,monthField,archiveLabel,clear);content.append(search);
  listHeading=newsText('h2','ctn-content-title');listHeading.tabIndex=-1;
  const count=newsText('p','ctn-search-count');count.setAttribute('role','status');
  const results=newsText('div','ctn-search-results');content.append(listHeading,count,results);
  const origin=returnId;
  const open=id=>{
   selection=returnId=id;
   renderNews();
   articleHeading.focus();
   onArticleChange();
  };
  function card(a,hero){
   const node=row(a,hero,open);
   if(a.status==='archived')node.querySelector('.ctn-tags')?.append(newsText('span','ctn-archive-tag',labels.archived));
   if(a.id===origin)selectedButton={id:a.id,button:node.querySelector('.ctn-read')};
   return node;
  }
  function drawResults(){
   selectedButton=null;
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
   const today=featured?renderChitekoMatchday(matchday,language):null;
   if(!visible.length&&!today){
    const empty=newsText('p','ctn-empty',expanded?labels.noResults:category==='all'?t.empty:labels.missing);
    empty.setAttribute('role','status');results.append(empty);return;
   }
   const grid=newsText('div','ctn-grid');
   if(today)grid.append(today);
   if(featured&&visible.length){
    grid.append(card(visible[0],true));
    if(visible.length>1)grid.append(newsText('h2','ctn-section-title',t.latest));
   }
   const remaining=featured?visible.slice(1):visible;
   if(remaining.length||today||visible.length)results.append(grid);
   if(remaining.length){
    const more=newsText('button','ctn-search-more',labels.more);more.type='button';
    results.append(more);
    const returnIndex=remaining.findIndex(a=>a.id===origin);
    visibleLimit=Math.max(pageSize,visibleLimit,returnIndex+1);
    stopPaging=appendNewsPages(remaining,grid,more,a=>card(a,false),visibleLimit);
   }
  }
  const update=()=>{visibleLimit=pageSize;drawResults();};
  input.addEventListener('input',event=>{query=input.value;if(!event.isComposing)update();});
  input.addEventListener('compositionend',()=>{query=input.value;update();});
  dates.addEventListener('change',()=>{month=dates.value;update();});
  archive.addEventListener('change',()=>{includeArchive=archive.checked;update();});
  drawResults();
 }

 function enter({feed:nextFeed,language:nextLanguage,matchday:nextDay,articleId,preserve=false,articleOnly:nextOnly=false}){
  const reset=!preserve||feed!==nextFeed;
  const previous=selection;
  if(reset){
   category='all';query='';month='';includeArchive=false;visibleLimit=pageSize;
   const rows=[...nextFeed.articles,...nextFeed.archive];
   const blocked=new Set(rows.filter(a=>a?.status&&!['active','archived'].includes(a.status)).map(a=>a.id));
   stories=chitekoStories(nextFeed.articles).filter(a=>a.status!=='archived'&&!blocked.has(a.id));
   byId=new Map(chitekoStories([...stories,...nextFeed.archive]).filter(a=>!blocked.has(a.id)).map(a=>[a.id,a]));
   const projected=new Set(stories.map(a=>a.id));
   stories.push(...[...byId.values()].filter(a=>a.status!=='archived'&&!projected.has(a.id)).sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt)||a.id.localeCompare(b.id)));
   catalog=null;
   searchable.clear();monthCache.clear();availableMonths.clear();
   selection=null;
   returnId=null;
  }
  if(articleId!==undefined){
   selection=typeof articleId==='string'?articleId:null;
   returnId=selection??(!reset?previous:null);
  }
  if(reset||previous!==selection||articleOnly!==nextOnly||language!==nextLanguage||JSON.stringify(matchday)!==JSON.stringify(nextDay))newsDirty=true;
  articleOnly=nextOnly;
  tablist.hidden=articleOnly;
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
   tablist.hidden=value;
   newsDirty=true;
   if(activeTab==='news')renderNews();
  },
  focus(){if(activeTab==='report')focusTab();else (articleHeading??selectedButton?.button??listHeading)?.focus();},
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
