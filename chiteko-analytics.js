// Counts remain hidden when the analytics service is unavailable.
const endpoint='https://utd.likey00700.workers.dev/news/analytics';
const interval=1800000;
export function createNewsAnalytics(){
 let snapshot=null,expires=0,pending=null;
 const labels=new Map(),local=new Map(),inflight=new Map();
 function visitor(){try{let v=localStorage.getItem('ctn-reader');if(!/^[a-f0-9]{32}$/.test(v||'')){v=crypto.randomUUID().replaceAll('-','');localStorage.setItem('ctn-reader',v);}return v;}catch{return null;}}
 function paint(id,total){const nodes=labels.get(id)||[];for(const n of nodes)if(n.isConnected){n.hidden=false;n.textContent='◉ '+total.toLocaleString(n.lang);}labels.set(id,nodes.filter(n=>n.isConnected));}
 async function api(body){const res=await fetch(endpoint,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),credentials:'omit',signal:AbortSignal.timeout(5000)}:{credentials:'omit',signal:AbortSignal.timeout(5000)});if(!res.ok)throw Error('Analytics unavailable');return res.json();}
 function load(){
  if(snapshot&&Date.now()<expires)return Promise.resolve(snapshot);
  if(!pending)pending=api().then(data=>{if(!Array.isArray(data.articles))throw Error('Invalid analytics');snapshot=new Map(data.articles.filter(r=>typeof r.id==='string'&&Number.isSafeInteger(r.total)&&r.total>=0).map(r=>[r.id,r]));expires=Date.now()+60000;for(const id of labels.keys())paint(id,snapshot.get(id)?.total??0);return snapshot;}).catch(()=>null).finally(()=>{pending=null;});
  return pending;
 }
 function label(parent,id,lang){
  if(!parent)return;
  const n=document.createElement('span');n.lang=lang;n.className='ctn-view-count';n.hidden=true;n.setAttribute('aria-label',lang==='ko'?'조회수':'Views');n.style.marginInlineStart='.5em';
  parent.append(n);labels.set(id,[...(labels.get(id)||[]).filter(x=>x.isConnected),n]);load().then(rows=>{if(rows&&n.isConnected){n.hidden=false;n.textContent='◉ '+(rows.get(id)?.total??0).toLocaleString(lang);}});
 }
 function view(id,lang){
  if(document.visibilityState==='hidden'||/bot|crawler|spider|headless|preview/i.test(navigator.userAgent))return;
  const v=visitor();if(!v)return;
  const key='ctn-view:'+id;let previous=local.get(id)||0;try{previous=Math.max(previous,Number(localStorage.getItem(key))||0);}catch{}
  if(Date.now()-previous>=interval){
   const now=Date.now();local.set(id,now);try{localStorage.setItem(key,String(now));}catch{}
   try{if(id.length<=100)window.gtag?.('event','ctn_article_view',{article_id:id,site_language:lang});}catch{}
  }
  if(inflight.has(id))return;
  const task=api({id,visitor:v}).then(data=>{if(!Number.isSafeInteger(data.total)||data.total<0)return;if(snapshot){const old=snapshot.get(id)||{id,week:0};snapshot.set(id,{...old,total:data.total});}paint(id,data.total);}).catch(()=>{}).finally(()=>inflight.delete(id));inflight.set(id,task);
 }
 return {label,view,popular:async()=>[...((await load())?.values()||[])].sort((a,b)=>b.week-a.week||b.total-a.total)};
}
