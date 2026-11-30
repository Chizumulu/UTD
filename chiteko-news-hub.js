// 3-J uses the same article presentation and source as the desktop popup.
import {
 NEWS_LABELS,chitekoStories,createChitekoStoryRenderer,newsButton,newsText,renderChitekoMatchday
} from './chiteko-news-popup.js';

const categories=['all','club','league','faCup2627','mmbelwaCup','video'];
const HUB={
 ko:{all:'전체',video:'영상',filters:'뉴스 분류',report:'주차별 리포트',missing:'이 분류에 새로 등록된 뉴스가 없어요.'},
 en:{all:'All',video:'Video',filters:'News categories',report:'Weekly Report',missing:'There are no new stories in this category.'}
};

export function createChitekoNewsHub(root,{onReport}={}){
 let feed,language='ko',matchday,category='all',selection=null;
 let listHeading,articleHeading,selectedButton,returnId=null;
 let stories=[],byId=new Map();

 function render(){
  const t=NEWS_LABELS[language],labels=HUB[language];
  const {row,detail}=createChitekoStoryRenderer({
   language,preview:feed.preview===true,crestByTeam:feed.crestByTeam??{},allowThumbnails:false
  });
  root.lang=language;
  root.replaceChildren();
  listHeading=articleHeading=selectedButton=null;
  const header=newsText('header','ctn-hub-header');
  const brand=newsText('div','ctn-hub-brand');
  const title=newsText('h1','ctn-brand-title',t.brand);
  title.tabIndex=-1;
  brand.append(title);
  if(feed.preview===true)brand.append(newsText('p','ctn-hub-preview',t.preview));
  header.append(brand,newsButton('ctn-hub-report',labels.report,onReport));
  root.append(header);

  const content=newsText('div','ctn-hub-content');
  root.append(content);
  if(selection){
   const back=newsButton('ctn-back','‹ '+t.back,()=>{
    const returning=selection;
    selection=null;
    render();
    if(selectedButton?.id===returning)selectedButton.button.focus();
    else listHeading.focus();
    returnId=null;
   });
   const article=detail(byId.get(selection));
   content.append(back,article);
   articleHeading=article.querySelector('.ctn-detail-title');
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
    render();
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
   render();
   articleHeading.focus();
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

 function enter(input){
  feed=input.feed;
  language=input.language;
  matchday=input.matchday;
  category='all';
  stories=chitekoStories(feed.articles).filter(a=>a.status!=='archived');
  byId=new Map(chitekoStories([...stories,...feed.archive]).map(a=>[a.id,a]));
  selection=byId.has(input.articleId)?input.articleId:null;
  returnId=selection;
  render();
 }
 return {
  enter,
  focus(){(articleHeading??listHeading)?.focus()},
  setLanguage(value){if(language!==value){language=value;render();}}
 };
}
