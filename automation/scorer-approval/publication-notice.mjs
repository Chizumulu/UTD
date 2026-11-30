// Draft-only publication notice contract. No network or production binding.
// A trusted caller must retrieve GitHub run/attempt + correlation + receipt
// using authenticated read-only APIs. Caller supplies an atomic reservation
// and an approved WhatsApp transport. Unknown deliveries are never replayed.
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const positive=v=>/^\d+$/.test(String(v))&&Number.isSafeInteger(Number(v))&&Number(v)>0;
const sha=v=>typeof v==='string'&&/^[a-f0-9]{40}$/.test(v);
const digest=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const matches=(a,b)=>String(a)===String(b);
export function planScorerPublicationNotice({run,correlation,receipt=null,pr=null,mainAncestryVerified=false,pagesVerified=false,proposal,lastInboundAt,now=Date.now()}={}){
 if(!uuid(proposal?.id)||proposal.state!=='approved'||!positive(run?.id)||!positive(run?.run_attempt)||run.event!=='repository_dispatch'||run.path!=='.github/workflows/scorer-approval.yml'||run.repository?.full_name!=='Chizumulu/UTD')return {status:'untrusted_context'};
 if(correlation?.version!==1||correlation.proposalId!==proposal.id||!matches(correlation.runId,run.id)||!matches(correlation.runAttempt,run.run_attempt))return {status:'correlation_mismatch'};
 if(run.status!=='completed')return {status:'pending'};
 if(!Number.isFinite(now)||!Number.isFinite(Date.parse(lastInboundAt))||Date.parse(lastInboundAt)>now||now-Date.parse(lastInboundAt)>=24*3600000)return {status:'conversation_window_closed'};
 const runUrl='https://github.com/Chizumulu/UTD/actions/runs/'+run.id;
 let status,text;
 if(run.conclusion==='failure'||run.conclusion==='cancelled'||run.conclusion==='timed_out'){
  status='run_failed';text='득점자 정정 작업이 실패하거나 중단되었습니다. 반영 여부를 확인해야 하며 자동 재승인하지 않습니다.';
 }else if(run.conclusion==='success'){
  if(receipt?.version!==1||receipt.proposalId!==proposal.id||!matches(receipt.runId,run.id)||!matches(receipt.runAttempt,run.run_attempt)||!sha(receipt.commit)||!digest(receipt.dataSha256)||receipt.receiptScope!=='git_commit_not_pages_deployment')return {status:'receipt_unverified'};
  if(receipt.branch==='main'&&receipt.publicationStatus==='committed_to_main'&&mainAncestryVerified===true){
   status=pagesVerified===true?'pages_verified':'committed_to_main';text=pagesVerified===true?'득점자 정정 커밋과 해당 공개 사이트 배포 데이터의 체크섬을 확인했습니다.':'득점자 정정 데이터가 GitHub main에 반영된 커밋을 확인했습니다. 공개 사이트 배포 여부는 별도 확인이 필요합니다.';
  }else if(/^automation\/scorer-[a-zA-Z0-9-]+$/.test(receipt.branch)&&receipt.publicationStatus==='recovery_pr_pending'&&pr?.base?.ref==='main'&&pr?.head?.ref===receipt.branch&&pr.head.sha===receipt.commit&&pr.state==='open'&&!pr.merged_at&&positive(pr.number)){
   status='recovery_pr_pending';text='직접 반영되지 않아 복구 PR이 열려 있습니다. 병합 전까지 완료된 것으로 판단하지 않습니다. https://github.com/Chizumulu/UTD/pull/'+pr.number;
  }else return {status:'receipt_unverified'};
 }else return {status:'pending'};
 return {status,key:['scorer-publication',proposal.id,run.id,run.run_attempt,status].join(':'),body:text+'\n제안 ID: '+proposal.id+'\n'+runUrl};
}
// reserve must be atomic (e.g. a future fenced SQLite outbox). A KV
// read-then-put adapter is deliberately not supplied. Reserve before send;
// any ambiguous/failed external result stays held for supervised review.
export async function deliverScorerPublicationNotice(input,{reserve,send,settle}={}){
 const planned=planScorerPublicationNotice(input);
 if(!planned.key)return planned;
 if(typeof reserve!=='function'||typeof send!=='function'||typeof settle!=='function')return {status:'transport_disabled'};
 const lease=await reserve(planned.key);
 if(!lease||typeof lease.token!=='string'||!lease.token)return {status:'duplicate_or_held'};
 let result;
 try{result=await send(planned.body)}catch{await settle(planned.key,lease.token,'uncertain');return {status:'delivery_uncertain'}}
 if(result?.accepted!==true){await settle(planned.key,lease.token,'uncertain');return {status:'delivery_uncertain'}}
 await settle(planned.key,lease.token,'accepted');
 return {status:'notice_accepted',noticeStatus:planned.status};
}


// Authenticated read-only provider interface. No default credentials, network
// or send route. Fetch exact run/attempt artifacts, then independently verify
// the bytes at the reported commit and ancestry before allowing a notice.
export async function trackScorerPublication({runId,proposal,lastInboundAt,now=Date.now()},provider,transport){
 if(!positive(runId)||!provider||!uuid(proposal?.id))return {status:'untrusted_context'};
 try{
  const run=await provider.getRun(runId);
  if(!matches(run?.id,runId)||run?.repository?.full_name!=='Chizumulu/UTD'||run.path!=='.github/workflows/scorer-approval.yml'||run.event!=='repository_dispatch')return {status:'untrusted_context'};
  if(run.status!=='completed')return {status:'pending'};
  const correlation=await provider.getArtifact(run.id,run.run_attempt,'scorer-run-correlation');
  let receipt=null,pr=null,mainAncestryVerified=false,pagesVerified=false;
  if(run.conclusion==='success'){
   receipt=await provider.getArtifact(run.id,run.run_attempt,'publication-receipt');
   if(!sha(receipt?.commit)||!digest(receipt?.dataSha256))return {status:'receipt_unverified'};
   const bytes=await provider.getDataBytes(receipt.commit);
   if(!(bytes instanceof Uint8Array))return {status:'receipt_unverified'};
   const hash=[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(x=>x.toString(16).padStart(2,'0')).join('');
   if(hash!==receipt.dataSha256)return {status:'receipt_unverified'};
   if(receipt.branch==='main'){
    mainAncestryVerified=await provider.isMainAncestor(receipt.commit)===true;
    if(mainAncestryVerified&&typeof provider.verifyExactPages==='function'){
     try{pagesVerified=await provider.verifyExactPages(receipt)===true}catch{/* main evidence remains valid; no Pages success claim */}
    }
   }
   else if(/^automation\/scorer-[a-zA-Z0-9-]+$/.test(receipt.branch))pr=await provider.getRecoveryPR(receipt.branch,receipt.commit);
  }
  return await deliverScorerPublicationNotice({run,correlation,receipt,pr,mainAncestryVerified,pagesVerified,proposal,lastInboundAt,now},transport);
 }catch{return {status:'tracking_unavailable'}}
}
