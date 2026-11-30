// Local-only backup and recovery. Full Git history; no network, no automatic deletion.
import {createHash} from 'node:crypto';
import {chmodSync,closeSync,lstatSync,mkdtempSync,openSync,readFileSync,readSync,realpathSync,rmSync,statSync,writeFileSync} from 'node:fs';
import {join,relative,isAbsolute} from 'node:path';
import {GitCheckpoint,STATE_REF} from './git-checkpoint.mjs';
import {bytesHash} from './publication.mjs';
import {storageHealth} from './storage-limits.mjs';
const sha=s=>typeof s==='string'&&/^[a-f0-9]{40}$/.test(s);
const hex=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
const zero='0'.repeat(40);
function localBare(repo){
 const store=new GitCheckpoint(realpathSync(repo));
 if(store.git(['rev-parse','--is-bare-repository'])!=='true'||store.git(['remote'])!=='')throw Error('Dedicated local bare repository without remotes required');
 return store;
}
function outside(repo,dir){
 const d=relative(realpathSync(repo),realpathSync(dir));
 if(d===''||(!d.startsWith('..'+(process.platform==='win32'?'\\':'/'))&&d!=='..'&&!isAbsolute(d)))throw Error('Backup must be outside source repository');
}
function regular(file){
 const st=lstatSync(file);if(!st.isFile()||st.isSymbolicLink())throw Error('Regular backup file required');return st;
}
function fileHash(file){
 regular(file);
 const h=createHash('sha256'),buf=Buffer.alloc(1024*1024),fd=openSync(file,'r');
 try{for(let n;(n=readSync(fd,buf,0,buf.length,null))>0;)h.update(buf.subarray(0,n));}finally{closeSync(fd);}
 return h.digest('hex');
}
function inspect(store,head){
 if(!sha(head))throw Error('Checkpoint does not exist');
 const {state}=store.readAt(head);
 const historyCount=Number(store.git(['rev-list','--count',head]));
 if(historyCount!==state.sequence)throw Error('Checkpoint history length mismatch');
 const recordBytes=Number(store.git(['cat-file','-s',head+':checkpoint.json']));
 const recordHash=bytesHash(JSON.stringify(state));
 return {head,sequence:state.sequence,historyCount,recordBytes,recordHash,health:storageHealth({recordBytes})};
}
export function inspectLocalStorage(repo){
 const store=localBare(repo),head=store.head();
 if(!head)return {head:null,sequence:0,historyCount:0,recordBytes:0,health:storageHealth({recordBytes:0})};
 return inspect(store,head);
}
export function createLocalBackup(repo,destination){
 const store=localBare(repo);
 outside(store.repo,destination);
 const head=store.head(),info=inspect(store,head);
 const folder=mkdtempSync(join(realpathSync(destination),'chiteko-backup-'));
 try{
  const bundle=join(folder,'checkpoint.bundle');
  // Git bundle references an actual ref. Check that it was not changed during creation.
  store.git(['bundle','create',bundle,STATE_REF]);
  const advertised=store.git(['bundle','list-heads',bundle]);
  if(advertised!==head+' '+STATE_REF||store.head()!==head)throw Error('Checkpoint changed during backup; retry');
  store.git(['bundle','verify',bundle]);
  const manifest={version:1,head,sequence:info.sequence,historyCount:info.historyCount,recordHash:info.recordHash,bundleBytes:statSync(bundle).size,bundleSha256:fileHash(bundle)};
  // mkdtemp is owner-only; enforce private file modes even when process umask is permissive.
  chmodSync(bundle,0o600);
  writeFileSync(join(folder,'manifest.json'),JSON.stringify(manifest,null,2)+'\n',{flag:'wx',mode:0o600});
  return {folder,manifest};
 }catch(error){rmSync(folder,{recursive:true,force:true});throw error;}
}
export function restoreLocalBackup(repo,folder,{expectedHead}={}){
 const store=localBare(repo);
 outside(store.repo,folder);
 // Never overwrite an existing checkpoint or another branch.
 if(expectedHead!==null||store.head()!==null||store.git(['for-each-ref','--format=%(refname)'])!=='')throw Error('Restore requires an explicitly empty local bare repository');
 const manifestPath=join(realpathSync(folder),'manifest.json'),bundle=join(realpathSync(folder),'checkpoint.bundle');
 if(regular(manifestPath).size>16384)throw Error('Invalid backup manifest size');
 const m=JSON.parse(readFileSync(manifestPath,'utf8'));
 if(m.version!==1||!sha(m.head)||!hex(m.recordHash)||!hex(m.bundleSha256)||!Number.isSafeInteger(m.sequence)||m.sequence<=0||m.historyCount!==m.sequence||
  !Number.isSafeInteger(m.bundleBytes)||m.bundleBytes<=0||regular(bundle).size!==m.bundleBytes||fileHash(bundle)!==m.bundleSha256)throw Error('Backup integrity mismatch');
 if(store.git(['bundle','list-heads',bundle])!==m.head+' '+STATE_REF)throw Error('Unexpected backup refs');
 store.git(['bundle','verify',bundle]);
 store.git(['fetch','--no-tags','--no-write-fetch-head','--refmap=','--',bundle,STATE_REF]);
 const info=inspect(store,m.head);
 if(info.sequence!==m.sequence||info.historyCount!==m.historyCount||info.recordHash!==m.recordHash)throw Error('Backup checkpoint mismatch');
 store.git(['fsck','--full','--no-reflogs',m.head]);
 // Atomic create; an intervening state write is never overwritten.
 store.git(['update-ref',STATE_REF,m.head,zero]);
 return info;
}
