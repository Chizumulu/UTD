// Validate every cold/warm observation. Report page-target traffic separately
// from worker subrequests, which this CDP session cannot fully observe.
import {readFileSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const [beforePath,afterPath,output,beforeSha,afterSha]=process.argv.slice(2);
const arms={before:JSON.parse(readFileSync(beforePath)),after:JSON.parse(readFileSync(afterPath))};
const median=a=>{const s=[...a].sort((a,b)=>a-b);return (s[(s.length-1)>>1]+s[s.length>>1])/2};
const groups={};
for(const [side,report] of Object.entries(arms)){
 assert.equal(report.valid,true);
 assert.equal(report.publicationBefore.commit,side==='before'?beforeSha:afterSha);
 assert.equal(report.publicationAfter.commit,report.publicationBefore.commit);
 assert.equal(report.observations.length,16);
 assert.equal(report.workerSource.hasFetchHandler,false);
 assert.equal(report.workerSource.hasPushHandler,true);
 const keys=new Set();
 for(const row of report.observations){
  const key=[row.device,row.workerEnabled,row.round,row.visit].join(':');
  assert.ok(!keys.has(key),'Duplicate observation '+key);keys.add(key);
  assert.equal(row.errors.length,0);
  assert.ok(row.requests.length>0);
  assert.ok(row.requests.every(r=>!r.fromServiceWorker),'Unexpected SW interception');
  assert.equal(!!row.metrics.controller,row.workerEnabled&&row.visit==='warm');
  assert.equal(row.metrics.versions.data,report.publicationBefore.dataSha256.slice(0,16));
  const stats={requests:row.requests.length,cacheHits:row.requests.filter(r=>r.cacheEvent||r.fromDiskCache).length,networkBytes:row.requests.reduce((n,r)=>n+(r.encodedDataLength||0),0),fcp:row.metrics.paint.find(p=>p.name==='first-contentful-paint')?.startTime,dcl:row.metrics.navigation[0]?.domContentLoaded};
  assert.ok(Number.isFinite(stats.fcp)&&Number.isFinite(stats.dcl));
  const group=[side,row.device,row.workerEnabled?'worker':'no-worker',row.visit].join('-');
  (groups[group]??=[]).push(stats);
 }
}
const summary=Object.fromEntries(Object.entries(groups).map(([k,rows])=>{
 assert.equal(rows.length,2);
 return [k,{n:rows.length,...Object.fromEntries(Object.keys(rows[0]).map(metric=>[metric,median(rows.map(r=>r[metric]))]))}];
}));
const totals={expected:32,actual:arms.before.observations.length+arms.after.observations.length,groups:summary,scope:'local simulated HTTP max-age=600; page-target transfer only, not production CDN or dedicated worker traffic'};
writeFileSync(output,JSON.stringify(totals,null,2));console.log('Cache pair '+JSON.stringify(totals));
