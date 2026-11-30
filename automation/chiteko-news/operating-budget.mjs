// 4-F planning model. Explicit assumptions, no paid services or scheduler.
const integer=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
const MiB=1024*1024;
export function estimateRequests({intervalMinutes=10,days=365,publishedPerDay=2}={}){
 if(!integer(intervalMinutes,5,1440)||!integer(days,1,366*5)||!integer(publishedPerDay,0,288))throw Error('Invalid operating assumptions');
 const scansPerDay=Math.ceil(1440/intervalMinutes),scans=days*scansPerDay;
 return {intervalMinutes,days,scansPerDay,scans,normalGitReads:[5*scans,6*scans],maxCollectionGitReads:24*scans,
 normalRssReads:[scans,2*scans],maxCollectionRssReads:4*scans,checkpointCommits:2*scans+days*Math.min(scansPerDay,publishedPerDay),
 collectionReadsPerHour:Math.ceil(60/intervalMinutes)*24};
}
export function estimateStorage({baselinePackBytes,incrementalPackBytes,sampleScans,baselineRecordBytes,incrementalRecordBytes,sampleArticles,articlesPerDay=2,intervalMinutes=10,safetyFactor=2}={}){
 for(const v of [baselinePackBytes,incrementalPackBytes,baselineRecordBytes,incrementalRecordBytes])if(!integer(v,0,Number.MAX_SAFE_INTEGER))throw Error('Invalid measured bytes');
 if(!integer(sampleScans,1,100000)||!integer(sampleArticles,1,100000)||!integer(articlesPerDay,0,1000)||!integer(safetyFactor,1,10))throw Error('Invalid projection assumptions');
 return [1,3,5].map(years=>{
  const {scans}=estimateRequests({intervalMinutes,days:365*years,publishedPerDay:Math.min(articlesPerDay,288)});
  const packedBytes=Math.ceil(baselinePackBytes+incrementalPackBytes/sampleScans*scans*safetyFactor);
  const recordBytes=Math.ceil(baselineRecordBytes+incrementalRecordBytes/sampleArticles*articlesPerDay*365*years*safetyFactor);
  return {years,scans,packedBytes,recordBytes,packedMiB:Math.round(packedBytes/MiB*100)/100,recordMiB:Math.round(recordBytes/MiB*100)/100,
   storageWarning:packedBytes>=700*MiB||recordBytes>=8*MiB,storageStop:packedBytes>=900*MiB||recordBytes>=24*MiB};
 });
}
