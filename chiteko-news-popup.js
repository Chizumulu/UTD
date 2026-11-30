// 3-F standalone news dialog. Explicit opt-in mount/open only; no startup or notice hooks.
const UI={ko:{brand:'치테코 뉴스',tag:'CHITEKO NEWS',intro:'북부 축구의 모든 순간',top:'오늘의 주요 뉴스',latest:'최신 소식',all:'크게 보기',detail:'자세히 보기',back:'목록으로',close:'닫기',empty:'현재 새로 등록된 뉴스가 없어요.',input:'입력',edit:'수정',video:'영상 시청',preview:'개발 미리보기 · 실제 발행 아님',club:'치주물루',league:'리그',faCup2627:'FA컵',mmbelwaCup:'음벨와컵',high:'주요 뉴스',medium:'일반 뉴스',low:'기타 소식',archive:'전체 뉴스'},en:{brand:'Chiteko News',tag:'CHITEKO NEWS',intro:'Every moment of Northern football',top:'Top stories',latest:'Latest news',all:'View larger',detail:'Read more',back:'Back to news',close:'Close',empty:'No new stories at the moment.',input:'Published',edit:'Updated',video:'Watch video',preview:'Development preview · not published',club:'Chizumulu',league:'League',faCup2627:'FA Cup',mmbelwaCup:'M’mbelwa Cup',high:'Top story',medium:'News',low:'Brief',archive:'All news'}};
const text=(tag,cls,value)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(value!=null)e.textContent=String(value);return e;};
const button=(cls,label,fn)=>{const e=text('button',cls,label);e.type='button';e.addEventListener('click',fn);return e;};
const isTime=v=>typeof v==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(v)&&Number.isFinite(Date.parse(v));
const idOK=v=>typeof v==='string'&&/^[\w:.-][\w: .’'-]{0,299}$/.test(v);
const ytID=v=>{try{const u=new URL(v);const id=u.searchParams.get('v');return u.protocol==='https:'&&u.hostname==='www.youtube.com'&&!u.username&&!u.password&&!u.port&&u.pathname==='/watch'&&u.searchParams.getAll('v').length===1&&/^[\w-]{11}$/.test(id||'')?id:null;}catch{return null;}};
const valid=a=>a&&idOK(a.id)&&['league','faCup2627','mmbelwaCup','video'].includes(a.competition)&&['high','medium','low'].includes(a.importance)&&isTime(a.publishedAt)&&isTime(a.updatedAt)&&a.updatedAt>=a.publishedAt&&['ko','en'].every(l=>typeof a[l]?.title==='string'&&a[l].title.trim()&&typeof a[l].subtitle==='string'&&Array.isArray(a[l].paragraphs)&&a[l].paragraphs.every(p=>typeof p==='string'))&&(!a.status||a.status==='active'||a.status==='archived');
function crestURL(value){
 try{if(typeof value!=='string'||!value||/[\\?#]/.test(value))return null;const u=new URL(value,document.baseURI),base=new URL('.',document.baseURI);if(u.origin!==base.origin||!u.pathname.startsWith(base.pathname)||!/\.([a-z]+)$/i.test(u.pathname)||!/\.(webp|png|svg|jpe?g)$/i.test(u.pathname))return null;return u.href;}catch{return null;}
}
function stamp(v,lang){
 if(!isTime(v))return '';
 const parts=new Intl.DateTimeFormat(lang==='ko'?'ko-KR':'en-GB',{timeZone:lang==='ko'?'Asia/Seoul':'Africa/Blantyre',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date(v));
 const m=Object.fromEntries(parts.map(p=>[p.type,p.value]));return m.year+'.'+m.month+'.'+m.day+' '+m.hour+':'+m.minute+' '+(lang==='ko'?'KST':'CAT');
}
export function createChitekoNewsPopup({articles=[],archive=articles,language='ko',preview=false,onNavigate=null,crestByTeam={},clubCrest='./dd.svg',allowThumbnails=true,matchday=null,canOpen=null,onClose=null}={}){
 let lang=language==='en'?'en':'ko',mode='feed',selected=null,opener=null,disposed=false;
 const dialog=text('dialog','ctn-dialog');dialog.setAttribute('aria-labelledby','ctn-title');dialog.setAttribute('aria-modal','true');
 const root=text('div','ctn-shell');dialog.append(root);
 const style=document.createElement('link');style.rel='stylesheet';style.href=new URL('./chiteko-news-popup.css',import.meta.url).href;
 let ready=false;const loaded=new Promise((resolve,reject)=>{style.addEventListener('load',()=>{ready=true;resolve();},{once:true});style.addEventListener('error',()=>reject(Error('News styles unavailable')),{once:true});});
 // Do not show unstyled content or modify existing styles; only mount after CSS succeeds.
 document.head.append(style);
 const uniq=arr=>{const seen=new Set();return (Array.isArray(arr)?arr:[]).filter(a=>valid(a)&&!seen.has(a.id)&&seen.add(a.id));};
 let feed=uniq(articles).filter(a=>a.status!=='archived'),history=uniq(archive);
 const dayRows=Array.isArray(matchday?.matches)?matchday.matches.filter(m=>m&&typeof m.homeEn==='string'&&m.homeEn.trim()&&typeof m.awayEn==='string'&&m.awayEn.trim()).slice(0,40):[];
 function todaySection(){
  const ko=lang==='ko',section=text('section','ctn-matchday');
  const head=text('h3','ctn-matchday-title',ko?'오늘의 경기':'Today’s matches');
  const sub=text('p','ctn-matchday-date',(matchday.date||'')+' · '+dayRows.length+(ko?'경기':' matches'));
  section.append(head,sub);
  const grid=text('div','ctn-matchday-grid');
  for(const m of dayRows){
   const card=text('article','ctn-matchday-card'),meta=text('div','ctn-matchday-meta');
   meta.append(text('span','',ko?m.labelKo:m.labelEn));
   if(m.club)meta.append(text('span','ctn-club',UI[lang].club));
   card.append(meta);
   const line=text('div','ctn-matchday-line');
   function side(home){
    const key=home?'home':'away',wrap=text('div','ctn-matchday-team');
    const name=ko?(m[key+'Ko']||m[key+'En']):m[key+'En'],src=crestURL(m[key+'Crest']);
    if(src){const el=img(src,'','ctn-matchday-crest');el.addEventListener('error',()=>el.remove(),{once:true});wrap.append(el);}
    wrap.append(text('span','',name));return wrap;
   }
   const score=Array.isArray(m.score)&&m.score.length===2&&m.score.every(n=>Number.isInteger(n)&&n>=0)?m.score.join(' : '):null;
   const winner=['home','away'].includes(m.winnerSide)?m.winnerSide:null;
   const middle=text('div','ctn-matchday-middle');
   middle.append(text('strong','ctn-matchday-score',score||(!winner?'VS':ko?'승패 확인':'Winner confirmed')));
   if(score&&m.forfeit)middle.append(text('span','',ko?'몰수':'Forfeit'));
   else if(score&&typeof m.pso==='string'&&/^\d+:\d+$/.test(m.pso))middle.append(text('span','',(ko?'승부차기 ':'Pens ')+m.pso));
   else if(!score&&winner)middle.append(text('span','',ko?(winner==='home'?'홈 승리':'원정 승리'):(winner==='home'?'Home win':'Away win')));
   line.append(side(true),middle,side(false));card.append(line,text('p','ctn-matchday-time',ko?m.timeKo:m.timeEn));grid.append(card);
  }
  section.append(grid);return section;
 }
 const label=a=>a.competition==='video'?(lang==='ko'?'영상':'Video'):UI[lang][a.competition];
 function img(src,alt,cls){
  const el=text('img',cls);el.alt=alt;el.decoding='async';el.loading='lazy';el.src=src;return el;
 }
 function visual(a,large=false){
  const wrap=text('div','ctn-visual'+(large?' ctn-visual-large':''));
  const video=(a.links||[]).map(l=>ytID(l.url)).find(Boolean);
  const crests=(Array.isArray(a.teams)?a.teams:[]).slice(0,2).map(t=>({name:t,src:crestURL(Object.hasOwn(crestByTeam,t)?crestByTeam[t]:null)})).filter(t=>t.src);
  if(!crests.length&&a.club&&crestURL(clubCrest))crests.push({name:UI[lang].club,src:crestURL(clubCrest)});
  const fallback=text('div','ctn-crests');for(const c of crests){const e=img(c.src,c.name,'ctn-crest');e.addEventListener('error',()=>e.remove(),{once:true});fallback.append(e);}
  if(!crests.length)fallback.append(text('span','ctn-symbol',a.competition==='video'?'▶':a.competition==='league'?'⚽':'🏆'));
  wrap.append(fallback);
  if(video&&allowThumbnails){const thumb=img('https://i.ytimg.com/vi/'+video+'/hqdefault.jpg','', 'ctn-thumb');thumb.referrerPolicy='no-referrer';thumb.addEventListener('load',()=>{fallback.hidden=true;thumb.classList.add('ctn-thumb-ready');},{once:true});thumb.addEventListener('error',()=>thumb.remove(),{once:true});wrap.append(thumb);}
  if(video){const play=text('span','ctn-play','▶');play.setAttribute('aria-hidden','true');wrap.append(play);}
  return wrap;
 }
 function meta(a){const t=UI[lang],el=text('div','ctn-meta');const pub=text('time','',t.input+' '+stamp(a.publishedAt,lang));pub.dateTime=a.publishedAt;el.append(pub);if(a.updatedAt!==a.publishedAt){const up=text('time','',t.edit+' '+stamp(a.updatedAt,lang));up.dateTime=a.updatedAt;el.append(up);}return el;}
 function tags(a){const el=text('div','ctn-tags');el.append(text('span','ctn-category',label(a)),text('span','ctn-priority',UI[lang][a.importance]));if(a.club)el.append(text('span','ctn-club',UI[lang].club));return el;}
 function navigate(type,id){
  if(typeof onNavigate==='function'){const handled=onNavigate({type,id});if(handled===true){dialog.close();return;}}
  mode=type==='article'?'detail':'all';selected=id||null;render();root.querySelector('.ctn-content-title')?.focus();
 }
 function row(a,hero=false){const t=UI[lang],copy=a[lang],el=text('article','ctn-story'+(hero?' ctn-hero':''));
  el.append(visual(a,hero));const body=text('div','ctn-story-body');body.append(tags(a),text(hero?'h3':'h4','ctn-story-title',copy.title),text('p','ctn-subtitle',copy.subtitle),meta(a));
  if(hero)body.append(text('p','ctn-excerpt',copy.paragraphs[0]||''));
  body.append(button('ctn-read',t.detail,()=>navigate('article',a.id)));el.append(body);return el;
 }
 function render(){
  const t=UI[lang];dialog.lang=lang;root.replaceChildren();
  const header=text('header','ctn-header'),brand=text('div','ctn-brand');brand.append(text('span','ctn-kicker',t.tag),text('h2','ctn-brand-title',t.brand));brand.lastChild.id='ctn-title';brand.append(text('p','ctn-intro',t.intro));header.append(brand,button('ctn-close',t.close+' ×',()=>dialog.close()));root.append(header);
  if(preview)root.append(text('p','ctn-preview',t.preview));
  const content=text('main','ctn-content'),heading=text('h3','ctn-content-title',mode==='feed'?t.top:mode==='all'?t.archive:t.detail);heading.tabIndex=-1;content.append(heading);
  if(mode==='feed'&&dayRows.length){content.append(todaySection());}
  if(mode==='detail'){
   content.prepend(button('ctn-back','‹ '+t.back,()=>{mode='feed';selected=null;render();root.querySelector('.ctn-content-title')?.focus();}));
   const a=[...feed,...history].find(a=>a.id===selected);
   if(a){const d=text('article','ctn-detail');d.append(tags(a),text('h3','ctn-detail-title',a[lang].title),text('p','ctn-subtitle',a[lang].subtitle),meta(a),visual(a,true));for(const p of a[lang].paragraphs)d.append(text('p','ctn-paragraph',p));const v=(a.links||[]).map(l=>ytID(l.url)).find(Boolean);if(v){const link=text('a','ctn-watch',t.video+' ↗');link.href='https://www.youtube.com/watch?v='+v;link.target='_blank';link.rel='noopener noreferrer';d.append(link);}content.append(d);}
   else content.append(text('p','ctn-empty',t.empty));
  }else{
   const list=mode==='all'?history:feed;
   if(!list.length)content.append(text('p','ctn-empty',t.empty));
   else{if(mode==='feed'){content.append(row(list[0],true));if(list.length>1)content.append(text('h3','ctn-section-title',t.latest));}
    const grid=text('div','ctn-grid');for(const a of (mode==='feed'?list.slice(1):list)){grid.append(row(a));}content.append(grid);}
  }
  root.append(content);
  const foot=text('footer','ctn-footer');foot.append(text('span','ctn-footer-text',t.tag),button('ctn-all',mode==='feed'?t.all:t.back,()=>{if(mode==='feed')navigate('all');else{mode='feed';selected=null;render();root.querySelector('.ctn-content-title')?.focus();}}));root.append(foot);
 }
 dialog.addEventListener('close',()=>{if(opener?.isConnected)opener.focus({preventScroll:true});opener=null;if(!disposed&&typeof onClose==='function')onClose({news:feed.length>0,matchday:dayRows.length>0});});
 dialog.addEventListener('click',e=>{if(e.target===dialog){const r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close();}});
 return {dialog,async open(){if(disposed)throw Error('Disposed');if(!ready)await loaded;if(disposed)throw Error('Disposed');if(dialog.open)return true;
  // Native modal handles inert background, Tab and Escape. Never stack over existing notices.
  if((typeof canOpen==='function'&&!canOpen())||(!feed.length&&!dayRows.length&&matchday!==null)||document.querySelector('dialog[open]')||[...document.querySelectorAll('.modal-overlay')].some(e=>e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden'))return false;
  opener=document.activeElement;mode='feed';selected=null;render();if(!dialog.isConnected)document.body.append(dialog);dialog.showModal();root.querySelector('.ctn-close').focus();return true;},
  close(){if(dialog.open)dialog.close();},setLanguage(value){lang=value==='en'?'en':'ko';if(dialog.open){render();root.querySelector('.ctn-close').focus();}},
  setArticles(next,nextArchive=next){feed=uniq(next).filter(a=>a.status!=='archived');history=uniq(nextArchive);if(dialog.open){render();root.querySelector('.ctn-close').focus();}},
  destroy(){disposed=true;if(dialog.open)dialog.close();dialog.remove();style.remove();}};
}
