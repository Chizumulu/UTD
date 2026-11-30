// No production routing. This exported seam is permanently disabled until
// separately reviewed cutover wiring exists. No env flag can activate it.
export const productionCorrectionBridge=Object.freeze({
 async confirm(){return {status:'integration_disabled'}},
 async track(){return {status:'integration_disabled'}}
});
// Dependency-injected integration for local CI only. No legacy fallback.
export function localCorrectionBridge({mode,collect,confirm,track}={}){
 if(mode!=='isolated-test'||![collect,confirm,track].every(x=>typeof x==='function'))throw Error('isolated_transport_required');
 return Object.freeze({
  async confirm(input,payload){
   try{const result=await collect(input);if(result.status!=='verified')return result;return await confirm(payload,result.proof,result.signature)}
   catch{return {status:'integration_held'}}
  },
  async track(input){try{return await track(input)}catch{return {status:'tracking_unavailable'}}}
 });
}
