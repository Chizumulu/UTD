// The hub shares news rendering with the popup and mounts the existing weekly report.
import {
 NEWS_LABELS,chitekoStories,createChitekoStoryRenderer,newsButton,newsText,renderChitekoMatchday
} from './chiteko-news-popup.js';

const categories=['all','club','league','faCup2627','mmbelwaCup','video'];
const HUB={
 ko:{all:'전체',video:'영상',filters:'뉴스 분류',news:'뉴스',report:'주차별 리포트',missing:'이 분류에 새로 등록된 뉴스가 없어요.',unavailable:'이용할 수 없는 기사입니다.',home:'홈으로'},
 en:{all:'All',video:'Video',filters:'News categories',news:'News',report:'Weekly Report',missing:'There are no new stories in this category.',unavailable:'This article is unavailable.',home:'Home'}
};

export function createChitekoNewsHub(root,{onTab,onArticleChange=()=>{}}){
 let feed,language='ko',matchday,category='all',selection=null,activeTab='news',newsDirty=true,articleOnly=false;
 let listHeading,articleHeading,selectedButton,returnId=null;
 let stories=[],byId=new Map();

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

  const today=renderChitekoMatchday(matchday,language);
  if(today)content.append(today);
  const filters=newsText('div','ctn-hub-filters');
  filters.setAttribute('role','group');
  filters.setAttribute('aria-label',labels.filters);
  for(const key of categories){
   const filter=newsButton('ctn-hub-filter',labels[key]??t[key],()=>{
    if(category===key)return;
    category=key;
    renderNews();
    root.querySelector('.ctn-hub-filter[aria-pressed="true"]').focus();
   });
   filter.dataset.category=key;
   filter.setAttribute('aria-pressed',String(key===category));
   filters.append(filter);
  }
  content.append(filters);
  listHeading=newsText('h2','ctn-content-title',category==='all'?t.top:labels[category]??t[category]);
  listHeading.tabIndex=-1;
  content.append(listHeading);

  const visible=stories.filter(a=>category==='all'||(category==='club'?a.club:a.competition===category));
  if(!visible.length){
   const empty=newsText('p','ctn-empty',category==='all'?t.empty:labels.missing);
   empty.setAttribute('role','status');
   content.append(empty);
   return;
  }
  const origin=returnId;
  const open=id=>{
   selection=returnId=id;
   renderNews();
   articleHeading.focus();
   onArticleChange();
  };
  function card(a,hero){
   const node=row(a,hero,open);
   if(a.id===origin)selectedButton={id:a.id,button:node.querySelector('.ctn-read')};
   return node;
  }
  const grid=newsText('div','ctn-grid');
  if(category==='all'){
   content.append(card(visible[0],true));
   if(visible.length>1)content.append(newsText('h2','ctn-section-title',t.latest));
  }
  for(const a of category==='all'?visible.slice(1):visible)grid.append(card(a,false));
  if(grid.childElementCount)content.append(grid);
 }

 function enter({feed:nextFeed,language:nextLanguage,matchday:nextDay,articleId,preserve=false,articleOnly:nextOnly=false}){
  const reset=!preserve||feed!==nextFeed;
  const previous=selection;
  if(reset){
   category='all';
   const rows=[...nextFeed.articles,...nextFeed.archive];
   const blocked=new Set(rows.filter(a=>a?.status&&!['active','archived'].includes(a.status)).map(a=>a.id));
   stories=chitekoStories(nextFeed.articles).filter(a=>a.status!=='archived'&&!blocked.has(a.id));
   byId=new Map(chitekoStories([...stories,...nextFeed.archive]).filter(a=>!blocked.has(a.id)).map(a=>[a.id,a]));
   selection=null;
   returnId=null;
  }
  if(articleId!==undefined){
   selection=typeof articleId==='string'?articleId:null;
   returnId=selection??(!reset?previous:null);
  }
  if(reset||previous!==selection||articleOnly!==nextOnly||language!==nextLanguage||matchday?.date!==nextDay?.date)newsDirty=true;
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
