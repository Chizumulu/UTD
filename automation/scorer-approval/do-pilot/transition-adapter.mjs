// Only a local command transport and mock provider. No network defaults.
import {buildLeagueProposal} from '../league-scorer-evidence.mjs';
import {identity} from '../league-kv-safety.mjs';
export function transitionAdapter({command,epoch}){
 if(typeof command!=='function'||!Number.isSafeInteger(epoch))throw Error('local_transport_required');
 const call=(op,body={})=>command({op,protocol:1,epoch,...body});
 return Object.freeze({
  // Same input shape as the existing Worker league scan evidence builder.
  async scan(snapshots){const proposal=buildLeagueProposal(snapshots);return proposal?call('submit',{proposal}):{status:'no_candidate'}},
  async button(payload){return call('action',{payload})},
  async confirmCorrection(payload,revalidation,revalidationSignature){return call('action',{payload,revalidation,revalidationSignature})},
  async submitRecordedCorrection(proposal){if(!proposal?.recordedResult)return {status:'not_a_correction'};return call('submit',{proposal})},
  async resend({home,away,date,id,recorded}){
   if(recorded===true)return {status:'already_in_data'};
   const q=await call('inspect_transition',{id}),p=q.ledger?.proposal;
   if(!p||identity(p)!==identity({home,away,matchDate:date}))return {status:'not_found'};
   return call('resend',{id});
  },
  async preview(snapshots){const proposal=buildLeagueProposal(snapshots);return proposal?call('preview',{proposal}):{status:'no_candidate'}},
  async claim(id){return call('claim',{id})},
  async reconcile(evidence,signature){return call('reconcile',{evidence,signature})}
 });
}
// Lease wraps *all* work of the cooperating legacy mock, including outbound
// effects. A crash is uncertain, not an implicit release or success.
export async function withLegacyLease(command,epoch,work){
 const base={protocol:1,epoch},lease=await command({...base,op:'legacy_begin'});
 if(lease.status!=='leased')return lease;
 try{const value=await work();const done=await command({...base,op:'legacy_finish',id:lease.id,outcome:'complete'});if(done.status!=='complete')throw Error('lease_finish_failed');return value}
 catch(e){await command({...base,op:'legacy_finish',id:lease.id,outcome:'uncertain'});throw e}
}
