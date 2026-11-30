// Conservative project thresholds, not GitHub billing limits.
export const MiB=1024*1024;
export const STORAGE_LIMITS=Object.freeze({recordWarn:8*MiB,recordStop:24*MiB,repoWarnKiB:700*1024,repoStopKiB:900*1024});
export function storageHealth({recordBytes,repoKiB}={}){
 for(const [key,value] of Object.entries({recordBytes,repoKiB})){
  if(value!==undefined&&(!Number.isSafeInteger(value)||value<0))throw Error('Invalid storage measurement: '+key);
 }
 const warnings=[],blocks=[];
 for(const [value,warn,stop,label] of [[recordBytes,STORAGE_LIMITS.recordWarn,STORAGE_LIMITS.recordStop,'checkpoint'],[repoKiB,STORAGE_LIMITS.repoWarnKiB,STORAGE_LIMITS.repoStopKiB,'repository']]){
  if(value===undefined)continue;
  if(value>=stop)blocks.push(label);else if(value>=warn)warnings.push(label);
 }
 return {warnings,blocks,recordBytes:recordBytes??null,repoKiB:repoKiB??null};
}
export function assertStorage(measurement){
 const result=storageHealth(measurement);
 if(result.blocks.length)throw Error('Storage safety limit reached: '+result.blocks.join(', '));
 return result;
}
