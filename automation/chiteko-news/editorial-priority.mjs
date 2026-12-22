import {fixtureKickoff} from './engine.mjs';
const DAY=86400000;
const results=new Set(['result','qualifier','correction','scorers']);
const upcoming=new Set(['fixture','schedule','lineup']);
const timestamp=value=>Date.parse(value)||0;

// A fixture first announced weeks ago can become today's result. Reading
// visibleSince avoids promoting old stories merely because their prose changed.
export function newsPriority(entry,now){
 const {article,sourceFact}=entry;
 const age=now-timestamp(entry.visibleSince||entry.publishedAt);
 const date=fixtureKickoff(sourceFact)??timestamp(sourceFact?.date||article.eventDate);
 const due=upcoming.has(article.type)&&!sourceFact?.postponed&&!sourceFact?.cancelled&&
   !sourceFact?.result&&date>now&&date<=now+7*DAY;
 if(article.club&&due)return 4;
 if(upcoming.has(article.type)&&date&&date<=now&&!sourceFact?.postponed&&!sourceFact?.cancelled)return 0;
 if(entry.status!=='active'||age>7*DAY)return 0;
 if(article.club&&results.has(article.type))return 5;
 if(article.club)return 3;
 return age<=2*DAY?2:1;
}

// Publish already verified copies and finish local checks without using a slot.
// Spend the first available free slot on a current draft when one is waiting.
// Reserve the next passes for completing work in the same priority band.
export function publicationOrder(local,existing,writing,now,prepared=new Set()){
 const priority=row=>newsPriority(row.entry,now);
 const compare=(a,b)=>priority(b)-priority(a)||
   timestamp(b.entry.visibleSince||b.entry.publishedAt)-timestamp(a.entry.visibleSince||a.entry.publishedAt);
 const current=writing.filter(priority).sort(compare);
 const first=current.shift();
 const rest=[...existing,...current,...writing.filter(row=>!priority(row))];

 // Stable sort keeps prepared audits ahead of repairs at equal priority.
 rest.sort((a,b)=>priority(b)-priority(a));
 // Keep the most urgent club result or imminent preview first, then
 // guarantee a writing slot before filling the remaining quota.
 if(first){
  const urgent=rest.findIndex(row=>priority(row)>priority(first)&&priority(row)>=4);
  rest.splice(urgent<0?0:1,0,first);
 }
 // A ready current audit gets one of the first three slots. Keep the
 // urgent lead and the reserved writer; never promote archive work here.
 const audit=rest.findIndex(row=>prepared.has(row)&&priority(row)>0);
 if(audit>=3)rest.splice(2,0,rest.splice(audit,1)[0]);
 return [...local,...rest];
}
