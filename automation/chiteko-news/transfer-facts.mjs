// Trusted repository roster facts. No network, guesses or model calls.
import {createHash} from 'node:crypto';
const label=v=>typeof v==='string'&&/^[\p{L}\p{N}][\p{L}\p{N} .’'&()-]{0,99}$/u.test(v.trim())?v.trim():null;
const key=v=>String(v??'').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
const idOf=v=>'transfer:'+createHash('sha256').update(JSON.stringify(v)).digest('hex').slice(0,24);
const day=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v?v:null;
const num=v=>Number.isInteger(v)&&v>0&&v<100?v:null;
const types=new Set(['signed','loan','returned','released','terminated']);
const incoming=new Set(['signed','loan','returned']),departure=new Set(['released','terminated']);
const identity=(a,b)=>a.keys.some(k=>b.keys.includes(k));
function player(p,former=false){
 const nameEn=label(p?.nameEn),nameKo=label(p?.nameKo),number=num(p?.number);
 if(!nameEn||!nameKo||!['FW','MF','DF','GK'].includes(p.position)||p.number!=null&&number===null)return null;
 return {nameEn,nameKo,keys:[...new Set([nameEn,nameKo,...(Array.isArray(p.aliasesEn)?p.aliasesEn.filter(label):[]),...(Array.isArray(p.aliasesKo)?p.aliasesKo.filter(label):[])].map(key))].sort(),number,position:p.position,
  ...(former?{status:departure.has(p.status)?p.status:null}:{loan:p.isLoan===true,clubKo:label(p.loanClubKo),clubEn:label(p.loanClubEn)})};
}
function fact(id,p,action,{date=null,oldNumber=null,clubKo=null,clubEn=null,contractEndSeason=null,videoId=null,publishable=true,backfill=false,origin='roster',moveKey=null}={}){
 return {id,kind:'transfer',competition:'transfer',club:true,action,nameEn:p.nameEn,nameKo:p.nameKo,position:p.position,number:p.number,date,oldNumber,clubKo,clubEn,contractEndSeason,videoId,publishable,backfill,origin,moveKey};
}
const transferWord={signed:/영입|sign(?:ed|ing|s)?\b/i,loan:/임대|loan/i,returned:/복귀|return/i,released:/방출|release/i,terminated:/계약\s*종료|terminat/i};
function associateVideo(f,videos,prior){
 if(f.videoId)return f;
 const word=transferWord[f.action];if(!word)return f;
 // Date bounds and exact full-name evidence are required for an inferred link.
 if(!f.date)return f;
 const names=[f.nameKo,f.nameEn].map(key);
 const candidates=videos.filter(v=>!v.registered&&v.title&&word.test(v.title)&&names.some(n=>n&&key(v.title).includes(n))&&v.uploadedAt&&Math.abs(Date.parse(v.uploadedAt)-Date.parse(f.date))<3*86400000);
 if(candidates.length===1)return {...f,videoId:candidates[0].videoId};
 return prior?.videoId?{...f,videoId:prior.videoId}:f;
}
export function transferSnapshot(input,previous,at,videos,issues){
 const previousFacts=(previous?.facts||[]).filter(f=>f.kind==='transfer');
 const unchanged=()=>({facts:previousFacts,roster:previous?.transferRoster});
 if(!Array.isArray(input.squadData)||!input.squadData.length||
  (input.formerSquadData!==undefined&&!Array.isArray(input.formerSquadData))||
  (input.squadMoveHistory!==undefined&&!Array.isArray(input.squadMoveHistory)))return unchanged();
 const active=input.squadData.map(p=>player(p)),former=(input.formerSquadData||[]).map(p=>player(p,true));
 if([...active,...former].some(p=>!p)||active.some((p,i)=>active.some((q,j)=>i!==j&&(identity(p,q)||p.number!==null&&p.number===q.number)))||
  former.some((p,i)=>former.some((q,j)=>i!==j&&identity(p,q)))){
  issues.push({code:'ambiguous-transfer-roster'});return unchanged();
 }
 const roster={active,former},old=previous?.transferRoster;
 const today=new Date(Date.parse(at)+7200000).toISOString().slice(0,10);
 const priorById=new Map(previousFacts.map(f=>[f.id,f]));
 const facts=new Map(previousFacts.filter(f=>f.origin==='roster').map(f=>[f.id,f]));
 const explicit=new Map(),bad=new Set(),observed=new Set();
 for(const m of input.squadMoveHistory||[]){
  if(!types.has(m?.type)||!label(m.nameEn))continue;
  const candidates=[...active,...former].filter(p=>p.keys.includes(key(m.nameEn)));
  const preferred=candidates.filter(p=>incoming.has(m.type)?active.includes(p):former.includes(p));
  const p=preferred.length===1?preferred[0]:candidates.length===1?candidates[0]:null;
  if(!p){issues.push({code:'unresolved-transfer-player'});continue;}
  const d=day(m.date),notBefore=day(m.newsNotBefore);
  if(m.date!=null&&!d||m.newsNotBefore!=null&&!notBefore||d&&d>today)continue;
  if(m.newsId!=null&&(typeof m.newsId!=='string'||!/^[a-z0-9][a-z0-9.-]{0,79}$/i.test(m.newsId)))continue;
  const clubKo=label(m.clubKo),clubEn=label(m.clubEn);
  if(m.clubKo!=null&&!clubKo||m.clubEn!=null&&!clubEn)continue;
  const season=typeof m.contractEndSeason==='string'&&/^\d{4}\/\d{2}$/.test(m.contractEndSeason)?m.contractEndSeason:null;
  const vid=typeof m.announcementVideoId==='string'&&/^[\w-]{11}$/.test(m.announcementVideoId)?m.announcementVideoId:null;
  if(m.announcementVideoId!=null&&!vid)continue;
  const backfill=m.newsBackfill===true&&(!notBefore||today>=notBefore);
  const moveKey=m.newsId?'manual:'+m.newsId:JSON.stringify([key(p.nameEn),m.type,d,clubEn||clubKo]);
  const possible=previousFacts.filter(f=>f.origin==='history'&&f.action===m.type&&p.keys.includes(key(f.nameEn))&&
    (f.moveKey===moveKey||(!m.newsId&&!f.date&&(!f.clubEn||!clubEn||f.clubEn===clubEn))));
  if(possible.length>1){issues.push({code:'ambiguous-transfer-history'});continue;}
  let id=possible.length===1?possible[0].id:idOf([moveKey]);
  if(!possible.length&&['signed','loan'].includes(m.type)){
   const implicit=previousFacts.filter(f=>f.origin==='roster'&&p.keys.includes(key(f.nameEn))&&(f.action==='registered'||m.type==='loan'&&f.action==='loan'));
   if(implicit.length===1&&!d){id=implicit[0].id;facts.delete(id);}
  }
  const prev=priorById.get(id);
  const publishable=prev?.publishable===true||backfill||!!old&&!prev&&(!notBefore||today>=notBefore);
  const stable=prev?.origin==='history'?{...p,nameEn:prev.nameEn,nameKo:prev.nameKo,number:prev.number,position:prev.position}:p;
  const f=associateVideo(fact(id,stable,m.type,{date:d,clubKo,clubEn,contractEndSeason:season,videoId:vid,
    publishable,backfill:prev?.backfill===true||backfill,origin:'history',moveKey}),videos,prev);
  if(explicit.has(id)&&JSON.stringify(explicit.get(id))!==JSON.stringify(f)){bad.add(id);issues.push({code:'conflicting-transfer-record',id});}
  explicit.set(id,f);
  if(publishable&&!bad.has(id)&&(!prev||!prev.publishable||prev.origin==='roster'))observed.add(key(p.nameEn)+'|'+(incoming.has(m.type)?'in':'out'));
 }
 for(const [id,f] of explicit)if(!bad.has(id))facts.set(id,f);
 // First scan seeds the roster. Later complete scans only report verified state changes.
 if(old&&Array.isArray(old.active)&&Array.isArray(old.former)){
  const add=(p,action,opts={})=>{
   const id=idOf([key(p.nameEn),action,opts.oldNumber??null,p.number,at]);
   if(!facts.has(id))facts.set(id,associateVideo(fact(id,p,action,opts),videos,null));
  };
  for(const p of active){
   const hits=old.active.filter(q=>identity(p,q));
   if(hits.length>1)continue;
   const q=hits[0];
   if(!q){
    if(!observed.has(key(p.nameEn)+'|in'))add(p,p.loan?'loan':'registered',{clubKo:p.clubKo,clubEn:p.clubEn});
   }else{
    if(p.loan&&!q.loan&&!observed.has(key(p.nameEn)+'|in'))add(p,'loan',{clubKo:p.clubKo,clubEn:p.clubEn});
    if(q.number!==null&&p.number!==null&&q.number!==p.number)add(p,'number',{oldNumber:q.number});
   }
  }
  for(const p of former){
   if(!p.status||observed.has(key(p.nameEn)+'|out'))continue;
   if(old.active.some(q=>identity(p,q))&&!active.some(q=>identity(p,q))&&!old.former.some(q=>identity(p,q)&&q.status===p.status))add(p,p.status);
  }
 }
 for(const [id,f] of facts)facts.set(id,associateVideo(f,videos,priorById.get(id)));
 return {facts:[...facts.values()],roster};
}
export function validTransferFact(f){
 return f?.kind==='transfer'&&f.competition==='transfer'&&f.club===true&&/^transfer:[a-f0-9]{24}$/.test(f.id)&&
  (types.has(f.action)||['registered','number'].includes(f.action))&&!!label(f.nameKo)&&!!label(f.nameEn)&&
  ['FW','MF','DF','GK'].includes(f.position)&&(f.number===null||num(f.number)!==null)&&
  (f.action!=='number'||num(f.oldNumber)!==null&&num(f.number)!==null&&f.oldNumber!==f.number)&&
  (f.date===null||!!day(f.date))&&[f.clubKo,f.clubEn].every(v=>v===null||!!label(v))&&
  (f.contractEndSeason===null||/^\d{4}\/\d{2}$/.test(f.contractEndSeason))&&
  (f.videoId===null||/^[\w-]{11}$/.test(f.videoId))&&typeof f.publishable==='boolean';
}
const j=(s,c,o)=>s+(/[가-힣]$/.test(s)&&(s.charCodeAt(s.length-1)-0xac00)%28?c:o);
export function transferCopy(f,ko){
 if(!validTransferFact(f)||!f.publishable)return null;
 const name=ko?f.nameKo:f.nameEn,club=ko?(f.clubKo||f.clubEn):(f.clubEn||f.clubKo);
 const pos=({FW:['공격수','forward'],MF:['미드필더','midfielder'],DF:['수비수','defender'],GK:['골키퍼','goalkeeper']})[f.position][ko?0:1];
 const verbs={signed:['영입','sign'],loan:['임대 영입','sign on loan'],returned:['복귀','return'],released:['방출','release'],terminated:['계약 종료','end contract'],registered:['선수단 등록','register'],number:['등번호 변경','change shirt number']};
 const [kr,en]=verbs[f.action];
 let title,lead;
 if(ko){
  title=f.action==='signed'?'치주물루, '+(club?club+' 출신 ':'')+pos+' '+name+' 영입'+(f.number?'… 등번호 '+f.number+'번':''):'치주물루, '+name+' '+kr;
  lead=f.action==='signed'?'치주물루 유나이티드가 '+(club?club+' 출신 ':'')+pos+' '+j(name,'을','를')+' 영입했다.':
   f.action==='loan'?'치주물루 유나이티드가 '+(club?club+' 소속 ':'')+j(name,'을','를')+' 임대로 영입했다.':
   f.action==='returned'?j(name,'이','가')+' 치주물루 유나이티드 선수단에 복귀했다.':
   f.action==='released'?'치주물루 유나이티드의 '+name+' 방출이 확인됐다.':
   f.action==='terminated'?'치주물루 유나이티드와 '+name+'의 계약 종료가 확인됐다.':
   f.action==='number'?name+'의 등록 등번호가 '+f.oldNumber+'번에서 '+f.number+'번으로 변경됐다.':
   '치주물루 유나이티드 선수단에 '+pos+' '+j(name,'이','가')+' 새로 등록됐다.';
 }else{
  title=f.action==='signed'?'Chizumulu sign '+name+(club?' from '+club:''):
   f.action==='returned'?name+' returns to Chizumulu':
   f.action==='number'?name+' changes shirt number at Chizumulu':
   f.action==='terminated'?'Chizumulu confirm end of '+name+' contract':
   'Chizumulu '+en+' '+name;
  lead=f.action==='signed'?'Chizumulu United have signed '+pos+' '+name+(club?' from '+club:'')+'.':
   f.action==='loan'?'Chizumulu United have signed '+name+' on loan'+(club?' from '+club:'')+'.':
   f.action==='returned'?name+' has returned to the Chizumulu United squad.':
   f.action==='released'?'Chizumulu United have released '+name+'.':
   f.action==='terminated'?'The end of '+name+'’s contract with Chizumulu United has been confirmed.':
   f.action==='number'?name+'’s registered shirt number has changed from '+f.oldNumber+' to '+f.number+'.':
   'The Chizumulu United squad now includes '+pos+' '+name+'.';
 }
 const body=[lead];
 if(!departure.has(f.action)&&f.action!=='number'&&f.number!==null)body.push(ko?'등록된 등번호는 '+f.number+'번이다.':'The registered shirt number is '+f.number+'.');
 if(f.contractEndSeason)body.push(ko?'계약 기간은 '+f.contractEndSeason+' 시즌 종료까지다.':'The contract runs until the end of the '+f.contractEndSeason+' season.');
 if(f.date)body.push(ko?'선수단 변동 기록의 날짜는 '+f.date+'이다.':'The registered squad-move date is '+f.date+'.');
 if(f.videoId)body.push(ko?'구단 채널에 공개된 관련 영상은 기사에 연결했다.':'The related club video is linked to this article.');
 const subtitle=ko?[f.number!==null&&!departure.has(f.action)?'등번호 '+f.number+'번':null,f.contractEndSeason?f.contractEndSeason+' 시즌 종료까지 계약':null].filter(Boolean).join(' · ')||'치주물루 선수단 소식':
  [f.number!==null&&!departure.has(f.action)?'No. '+f.number:null,f.contractEndSeason?'Contract through '+f.contractEndSeason:null].filter(Boolean).join(' · ')||'Chizumulu squad news';
 return {title,subtitle,body,links:f.videoId?[{kind:'video',url:'https://www.youtube.com/watch?v='+f.videoId}]:[]};
}
