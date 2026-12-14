const origin='https://chizumulu.github.io';
const allowedId=v=>typeof v==='string'&&/^[\w:.-][\w: .’'-]{0,299}$/.test(v);
const headers={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'GET, POST, OPTIONS','Access-Control-Allow-Headers':'Content-Type','Vary':'Origin','Content-Type':'application/json','Cache-Control':'no-store'};
const reply=(data,status=200)=>new Response(JSON.stringify(data),{status,headers});
let catalog=null,until=0;
async function published(){
 if(catalog&&Date.now()<until)return catalog;
 const r=await fetch('https://chizumulu.github.io/UTD/chiteko-news-feed.json',{signal:AbortSignal.timeout(5000)});if(!r.ok)throw Error('Feed unavailable');
 const f=await r.json();if(f.preview!==false||!Array.isArray(f.articles)||!Array.isArray(f.archive))throw Error('Invalid feed');
 catalog=new Set([...f.articles,...f.archive].filter(a=>['active','archived'].includes(a.status)&&allowedId(a.id)).map(a=>a.id));until=Date.now()+300000;return catalog;
}
export async function handleNewsAnalytics(request,env){
 if(request.headers.get('Origin')!==origin)return reply({error:'Origin not allowed'},403);
 if(request.method==='OPTIONS')return new Response(null,{status:204,headers});
 const db=env.NEWS_ANALYTICS;if(!db)return reply({error:'Analytics unavailable'},503);
 try{
  if(request.method==='GET'){
   const {results}=await db.prepare("SELECT article_id AS id,SUM(views) AS total,SUM(CASE WHEN day=date('now','+9 hours') THEN views ELSE 0 END) AS today,SUM(CASE WHEN day>=date('now','+9 hours','-6 days') THEN views ELSE 0 END) AS week,SUM(CASE WHEN day>=date('now','+9 hours','-29 days') THEN views ELSE 0 END) AS month FROM news_daily GROUP BY article_id").all();
   return reply({articles:results});
  }
  if(request.method!=='POST')return reply({error:'Method not allowed'},405);
  if(/bot|crawler|spider|headless|preview/i.test(request.headers.get('User-Agent')||''))return reply({error:'Automated request'},403);
  if(Number(request.headers.get('Content-Length'))>2048)return reply({error:'Too large'},413);
  const raw=await request.text();if(raw.length>2048)return reply({error:'Too large'},413);
  let data;try{data=JSON.parse(raw);}catch{return reply({error:'Invalid JSON'},400);}
  if(!allowedId(data?.id)||typeof data.visitor!=='string'||!/^[a-f0-9]{32}$/.test(data.visitor))return reply({error:'Invalid input'},400);
  if(!(await published()).has(data.id))return reply({error:'Unknown article'},404);
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(data.visitor))),b=>b.toString(16).padStart(2,'0')).join('');
  const now=Math.floor(Date.now()/1000);
  const [,total]=await db.batch([db.prepare("INSERT INTO news_reader(article_id,reader_hash,counted_at) VALUES(?,?,?) ON CONFLICT(article_id,reader_hash) DO UPDATE SET counted_at=excluded.counted_at WHERE excluded.counted_at-news_reader.counted_at>=1800").bind(data.id,hash,now),db.prepare('SELECT COALESCE(SUM(views),0) AS total FROM news_daily WHERE article_id=?').bind(data.id)]);
  return reply({total:total.results[0].total});
 }catch{return reply({error:'Analytics unavailable'},503);}
}
