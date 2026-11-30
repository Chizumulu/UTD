// Synthetic isolated Git stress benchmark. No external credentials, network, or production writes.
import {mkdtempSync,rmSync,readdirSync,statSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {GitCheckpoint,STATE_REF} from './git-checkpoint.mjs';
import {prepare,reservePublication,pendingPublication} from './publication.mjs';
import {readSiteFile} from './site-source.mjs';
import {CHANNEL} from '../youtube-highlights/rss.mjs';
import {estimateStorage,estimateRequests} from './operating-budget.mjs';
const stamp=ms=>new Date(ms).toISOString();
export function measureStorage({scans=36,uploadEvery=6}={}){
 if(!Number.isInteger(scans)||scans<12||scans>144||!Number.isInteger(uploadEvery)||uploadEvery<1||uploadEvery>scans)throw Error('Invalid rehearsal size');
 const root=mkdtempSync(join(tmpdir(),'ctn-growth-'));
 try{
  execFileSync('git',['init','-q','--bare',root]);
  const store=new GitCheckpoint(root),source=readSiteFile(),sourceCommit='a'.repeat(40),pagesCommit='b'.repeat(40);
  const epoch=Date.parse('2026-11-30T08:00:00.000Z');let last=store.read(),published=0;
  const videos=[];
  const commit=state=>{last=store.commit(state,{expectedHead:last.head,expectedSequence:last.state.sequence});};
  function step(i){
   const at=stamp(epoch+i*600000);
   if(i&&i%uploadEvery===0)videos.push({id:'X'+String(i).padStart(10,'0'),channel:CHANNEL,title:'New club video '+i,published:at});
   commit(prepare(last.state,{source,sourceCommit,observedAt:at,sourceComplete:true,rss:{ok:true,videos:videos.slice(-15)}}));
   commit(reservePublication(last.state));
   const pending=pendingPublication(last.state);
   if(pending){
    const next=structuredClone(last.state);next.sequence++;
    next.publicationReceipt={digest:pending.digest,revision:pending.revision,sourceCommit,pagesCommit,availableAt:at,deployedAt:at,runId:1,jobId:1,deploymentId:1,statusId:1};
    next.firstPublished??={};const feed=JSON.parse(pending.body);
    for(const a of [...feed.articles,...feed.archive])next.firstPublished[a.id]??=at;
    commit(next);published++;
   }
  }
  function metrics(){
   store.git(['gc','--prune=now']);
   const dir=join(root,'objects','pack');
   const packBytes=readdirSync(dir).filter(f=>/\.(pack|idx|rev)$/.test(f)).reduce((sum,f)=>sum+statSync(join(dir,f)).size,0);
   const recordBytes=Number(store.git(['cat-file','-s',last.head+':checkpoint.json']));
   return {packBytes,recordBytes,commits:Number(store.git(['rev-list','--count',STATE_REF])),articles:last.state.ledger.articles.length};
  }
  step(0);const baseline=metrics();
  for(let i=1;i<=scans;i++)step(i);
  const measured=metrics();
  const articles=measured.articles-baseline.articles;
  if(articles<1)throw Error('No synthetic articles generated');
  const model={baselinePackBytes:baseline.packBytes,incrementalPackBytes:Math.max(0,measured.packBytes-baseline.packBytes),sampleScans:scans,
   baselineRecordBytes:baseline.recordBytes,incrementalRecordBytes:Math.max(0,measured.recordBytes-baseline.recordBytes),sampleArticles:articles};
  return {baseline,measured,scans,published,assumptions:{synthetic:true,intervalMinutes:10,articlesPerDay:2,safetyFactor:2},
   projections:estimateStorage(model),requests:[1,3,5].map(y=>estimateRequests({days:365*y}))};
 }finally{rmSync(root,{recursive:true,force:true});}
}
