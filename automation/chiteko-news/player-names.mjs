// Replace only registered full names, never guess a transliteration.
const key=s=>String(s??'').trim().replace(/\s+/g,' ').toUpperCase();
export function playerNameLocalizer(directory={},aliases={},squad=[]){
 const names=new Map(),redirects=new Map();
 const add=(k,v)=>{
  k=key(k);if(!k||!/[가-힣]/.test(v||''))return;
  if(names.has(k)&&names.get(k)!==v)names.set(k,null);else names.set(k,v);
 };
 for(const [k,v] of Object.entries(directory)){add(k,v?.nameKo);add(v?.nameEn,v?.nameKo);}
 for(const p of squad){add(p.nameEn,p.nameKo);for(const a of p.aliasesEn||[])redirects.set(key(a),key(p.nameEn));}
 for(const [a,b] of Object.entries(aliases))redirects.set(key(a),key(b));
 for(const [a,b] of redirects){let target=b;const seen=new Set([a]);while(redirects.has(target)&&!seen.has(target)&&redirects.get(target)!==target){seen.add(target);target=redirects.get(target);}
  const v=names.get(target);if(v&&!seen.has(target))names.set(a,v);
 }
 const keys=[...names].filter(([k,v])=>v&&k.length>=3).map(([k])=>k).sort((a,b)=>b.length-a.length||a.localeCompare(b));
 const escape=s=>s.replace(/[.*+?^$(){}|[\]\\]/g,'\\$&').replace(/ /g,'\\s+');
 if(!keys.length)return s=>s;
 // ASCII word boundaries allow Korean particles directly following the name.
 const pattern=new RegExp('(?<![A-Za-z0-9])(?:'+keys.map(escape).join('|')+')(?![A-Za-z0-9])','gi');
 return s=>typeof s==='string'?s.replace(pattern,v=>names.get(key(v))??v):s;
}
export function localizeArticleNames(article,translate){
 if(!article?.ko)return article;
 const ko=article.ko;
 return {...article,ko:{...ko,title:translate(ko.title),subtitle:translate(ko.subtitle),paragraphs:ko.paragraphs.map(translate)}};
}
