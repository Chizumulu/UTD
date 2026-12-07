// 4-E: opt-in public feed reader. No background polling or persistent cache.
export const MAX_FEED_BYTES=4*1024*1024;
const MAX_MANIFEST=32*1024;
const builtHeadlines=null;
const hex=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const sha=v=>typeof v==='string'&&/^[a-f0-9]{40}$/.test(v);
const utc=v=>typeof v==='string'&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v;
const id=v=>typeof v==='string'&&/^[\w:.-][\w: .’'-]{0,299}$/.test(v);
const str=(v,n)=>typeof v==='string'&&v.length<=n;
const record=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const permitted=(v,keys)=>record(v)&&Object.keys(v).every(k=>keys.includes(k));
const fields=['id','status','type','competition','club','importance','points','acceptedAt','firstPublishedAt','updatedAt','visibleSince','ko','en','links','teams','eventDate','videoUploadedAt','figures','hybridCopy','instagramMedia'];
// Use the same primary timestamp for the article label and its NEW window.
export function chitekoArticleTimestamp(article,preview=false){
 if(!article)return null;
 const publication=Object.hasOwn(article,'firstPublishedAt')?article.firstPublishedAt:article.publishedAt;
 if(!preview&&utc(publication))return {kind:'published',value:publication};
 const input=article.acceptedAt??article.publishedAt;
 return utc(input)?{kind:'input',value:input}:null;
}
const NEW_WINDOW_MS=24*60*60*1000;
export function newBadgeUntil(article,preview=false,now=Date.now()){
 if(preview||!article||(article.status&&article.status!=='active'&&article.status!=='archived'))return 0;
 const timestamp=chitekoArticleTimestamp(article);
 if(!timestamp)return 0;
 const begins=Date.parse(timestamp.value),ends=begins+NEW_WINDOW_MS;
 return begins<=now&&now<ends?ends:0;
}

export function validFigures(value){
 return Array.isArray(value)&&value.length<=2&&new Set(value.map(f=>f?.kind)).size===value.length&&
  value.every(f=>permitted(f,['kind','before','after'])&&['rank','points'].includes(f.kind)&&
   [f.before,f.after].every(n=>Number.isSafeInteger(n)&&n>=(f.kind==='rank'?1:0)&&n<=999)&&f.before!==f.after);
}
// Accept only canonical HTTPS public post/reel links, never arbitrary embed HTML.
export function instagramPostUrl(value){
 if(typeof value!=='string'||value.length>2048)return null;
 try{
  const u=new URL(value);
  if(u.protocol!=='https:'||!['instagram.com','www.instagram.com'].includes(u.hostname)||u.username||u.password||u.port||!/^\/(?:p|reel|tv)\/[A-Za-z0-9_-]{3,100}\/?$/u.test(u.pathname))return null;
  return 'https://www.instagram.com'+u.pathname.replace(/\/$/u,'')+'/';
 }catch{return null;}
}
// Only explicitly approved, existing same-origin public media assets.
export function validInstagramMedia(m){
 return permitted(m,['source','images'])&&instagramPostUrl(m.source)===m.source&&Array.isArray(m.images)&&m.images.length>=1&&m.images.length<=10&&new Set(m.images).size===m.images.length&&m.images.every(p=>typeof p==='string'&&/^news-media\/instagram\/[A-Za-z0-9_-]{1,120}\.(?:webp|jpg|jpeg|png)$/u.test(p));
}
export function validInstagramArticle(a){
 const links=Array.isArray(a?.links)?a.links.filter(l=>l?.kind==='instagram'):[];
 if(links.some(l=>!permitted(l,['kind','url'])||instagramPostUrl(l.url)!==l.url)||new Set(links.map(l=>l.url)).size!==links.length)return false;
 if(a?.instagramMedia!==undefined&&(!validInstagramMedia(a.instagramMedia)||!links.some(l=>l.url===a.instagramMedia.source)))return false;
 if(a?.competition!=='instagram')return true;
 return a.type==='instagram-brief'&&/^instagram:\d{5,30}$/u.test(a.id)&&a.club===true&&links.length===1&&a.links.length===1&&a.teams?.length===0&&!a.figures?.length&&a.videoUploadedAt==null;
}
function article(a){
 if(!permitted(a,fields)||!id(a.id)||!['active','archived'].includes(a.status)||!['league','faCup2627','mmbelwaCup','video','transfer','instagram'].includes(a.competition)||
 !['high','medium','low'].includes(a.importance)||typeof a.club!=='boolean'||!str(a.type,80)||!Number.isFinite(a.points)||
 !utc(a.acceptedAt)||!utc(a.updatedAt)||a.updatedAt<a.acceptedAt||!utc(a.visibleSince)||
 (a.firstPublishedAt!==null&&(!utc(a.firstPublishedAt)||a.firstPublishedAt<a.acceptedAt))||
 !['ko','en'].every(l=>permitted(a[l],['title','subtitle','paragraphs'])&&str(a[l].title,1024)&&a[l].title.trim()&&str(a[l].subtitle,2048)&&
 Array.isArray(a[l].paragraphs)&&a[l].paragraphs.length<=40&&a[l].paragraphs.every(p=>str(p,8192)))||
 (a.hybridCopy!==undefined&&(a.hybridCopy!==true||a.type!=='weekly-report'))||
 (a.figures!==undefined&&!validFigures(a.figures))||
 !Array.isArray(a.teams)||a.teams.length>2||!a.teams.every(t=>str(t,200))||
 !Array.isArray(a.links)||a.links.length>12||!a.links.every(l=>record(l)&&str(l.url,2048))||!validInstagramArticle(a))throw Error('Invalid public article');
}
function rows(list){
 if(!Array.isArray(list))throw Error('Invalid public article count');
 const ids=new Set();
 for(const a of list){article(a);if(ids.has(a.id))throw Error('Duplicate article');ids.add(a.id);}
}
export function validatePublicFeed(f){
 if(!permitted(f,['version','preview','revision','articles','archive','crestByTeam','sourceCommit','generatedAt','publicationId'])||
 f.version!==1||f.preview!==false||!hex(f.revision)||!sha(f.sourceCommit)||!utc(f.generatedAt)||
 !Number.isSafeInteger(f.publicationId)||f.publicationId<1||!record(f.crestByTeam)||Object.keys(f.crestByTeam).length>300||
 !Object.entries(f.crestByTeam).every(([k,v])=>str(k,200)&&str(v,512)))throw Error('Invalid public feed');
 rows(f.articles);rows(f.archive);
 const past=new Map(f.archive.map(a=>[a.id,a]));
 for(const a of f.articles){const other=past.get(a.id);if(other&&JSON.stringify(a)!==JSON.stringify(other))throw Error('Conflicting article copies');}
 return f;
}
export function applyHeadlineProjection(feed,digest,projection=builtHeadlines){
 if(feed.preview||projection?.version!==1||projection.feedSha256!==digest||!Array.isArray(projection.edits))return feed;
 try{
  const edits=new Map();
  for(const edit of projection.edits){
   if(!id(edit.id)||!str(edit.title,1024)||!edit.title.trim()||!str(edit.subtitle,2048)||edits.has(edit.id))return feed;
   edits.set(edit.id,edit);
  }
  if(!edits.size)return feed;
  function decorate(article){
   const edit=edits.get(article.id);
   if(!edit)return article;
   const {title,subtitle}=edit;
   return {...article,ko:{...article.ko,title,subtitle},
    headlineOriginal:{title:article.ko.title,subtitle:article.ko.subtitle}};
  }
  return {...feed,articles:feed.articles.map(decorate),archive:feed.archive.map(decorate)};
 }catch{return feed;}
}

async function read(fetcher,url,limit,signal){
 const response=await fetcher(url,{cache:'no-store',credentials:'same-origin',redirect:'error',signal});
 if(!response.ok)throw Error('Feed HTTP '+response.status);
 if(Number(response.headers.get('content-length'))>limit||!response.body)throw Error('Invalid feed response size');
 const reader=response.body.getReader();const chunks=[];let size=0;
 try{while(true){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;if(size>limit)throw Error('Feed too large');chunks.push(value);}}
 finally{reader.releaseLock();}
 const bytes=new Uint8Array(size);let offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.byteLength;}
 return bytes;
}
const json=b=>JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(b));
function manifest(b){
 const m=json(b);
 if(m?.version!==1||!sha(m.commit)||!hex(m.chitekoNewsSha256))throw Error('Public news feed not declared');
 return m;
}
export function createPublicFeedLoader({base=globalThis.document?.baseURI,fetcher=fetch,crypto=globalThis.crypto,now=()=>Date.now(),ttlMs=60000,timeoutMs=3500}={}){
 const dir=new URL('.',base);
 if(!['https:','http:'].includes(dir.protocol)||!crypto?.subtle||!Number.isFinite(ttlMs)||ttlMs<0||!Number.isFinite(timeoutMs)||timeoutMs<1)throw Error('Feed loader unavailable');
 const url=name=>new URL(name,dir).href;
 let cached=null,expires=0,inflight=null,highest=0,lastDigest=null;
 async function load(){
  const controller=new AbortController();let timer;
  try{
   const work=async()=>{
    const m=manifest(await read(fetcher,url('publication.json'),MAX_MANIFEST,controller.signal));
    const bytes=await read(fetcher,url('chiteko-news-feed.json'),MAX_FEED_BYTES,controller.signal);
    const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');
    if(hash!==m.chitekoNewsSha256)throw Error('Feed checksum mismatch');
    const f=validatePublicFeed(json(bytes));
    const again=manifest(await read(fetcher,url('publication.json'),MAX_MANIFEST,controller.signal));
    if(again.commit!==m.commit||again.chitekoNewsSha256!==hash)throw Error('Deployment changed during read');
    if(f.publicationId<highest||(f.publicationId===highest&&lastDigest!==hash))throw Error('Stale or conflicting feed');
    return {f,hash};
   };
   const {f,hash}=await Promise.race([work(),new Promise((_,reject)=>{timer=setTimeout(()=>{controller.abort();reject(Error('Feed timeout'));},timeoutMs);})]);
   highest=f.publicationId;lastDigest=hash;cached=applyHeadlineProjection(f,hash);expires=now()+ttlMs;return cached;
  }catch{cached=null;expires=0;return null;}
  finally{clearTimeout(timer);controller.abort();}
 }
 return {get(){
  if(cached&&now()<expires)return Promise.resolve(cached);
  if(!inflight)inflight=load().finally(()=>{inflight=null;});
  return inflight;
 }};
}
