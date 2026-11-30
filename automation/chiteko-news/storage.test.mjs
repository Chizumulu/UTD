import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,rmSync,readFileSync,writeFileSync,appendFileSync,statSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {GitCheckpoint,CheckpointConflict,STATE_REF} from './git-checkpoint.mjs';
import {emptyCheckpoint,prepare,acknowledge,reservePublication,pendingPublication} from './publication.mjs';
import {readSiteFile} from './site-source.mjs';
import {verifyPrivateRepository} from './private-checkpoint.mjs';
import {createLocalBackup,restoreLocalBackup,inspectLocalStorage} from './checkpoint-backup.mjs';
import {storageHealth,assertStorage,STORAGE_LIMITS} from './storage-limits.mjs';
const source=readSiteFile(),sourceCommit='a'.repeat(40),pages='b'.repeat(40);
const at='2026-11-30T08:00:00.000Z';
const state=()=>prepare(emptyCheckpoint(),{source,sourceCommit,observedAt:at,sourceComplete:true,rss:{ok:false}});
const metadata={id:42,full_name:'Example/private-news',private:true,visibility:'private',fork:false,archived:false,disabled:false,size:100,permissions:{pull:true,push:true}};
const options=(overrides={})=>({repository:metadata.full_name,repositoryId:42,token:'test-token',fetcher:async(url,opts)=>{
 assert.equal(url,'https://api.github.com/repos/Example/private-news');assert.equal(opts.redirect,'error');assert.equal(opts.headers.authorization,'Bearer test-token');
 return Response.json({...metadata,...overrides});
}});
test('private repository pin, visibility, access and safe canonical remote',async()=>{
 const value=await verifyPrivateRepository(options());assert.equal(value.remote,'https://github.com/Example/private-news.git');assert.equal(value.repositoryId,42);assert.equal(JSON.stringify(value).includes('test-token'),false);
 for(const change of [{private:false},{visibility:'internal'},{id:43},{fork:true},{archived:true},{disabled:true},{permissions:{pull:true,push:false}},{full_name:'Other/news'},{size:undefined},{size:STORAGE_LIMITS.repoStopKiB}]){
  await assert.rejects(verifyPrivateRepository(options(change)));
 }
 for(const change of [{repository:'Chizumulu/UTD'},{repositoryId:0},{repository:'https://github.com/Example/private-news'},{token:''}]){
  await assert.rejects(verifyPrivateRepository({...options(),...change}));
 }
 await assert.rejects(verifyPrivateRepository({...options(),fetcher:async()=>new Response('',{status:403})}),/HTTP 403/);
});
test('storage threshold boundaries and unknown/invalid measurements',()=>{
 const l=STORAGE_LIMITS;
 assert.deepEqual(storageHealth({recordBytes:l.recordWarn-1}).warnings,[]);
 assert.deepEqual(storageHealth({recordBytes:l.recordWarn,repoKiB:l.repoWarnKiB}).warnings,['checkpoint','repository']);
 assert.throws(()=>assertStorage({recordBytes:l.recordStop}),/checkpoint/);
 assert.throws(()=>assertStorage({repoKiB:l.repoStopKiB}),/repository/);
 assert.throws(()=>storageHealth({repoKiB:-1}));assert.throws(()=>storageHealth({recordBytes:NaN}));
 assert.equal(storageHealth().repoKiB,null);
});
function fixture(fn){
 const root=mkdtempSync(join(tmpdir(),'ctn-backup-'));
 try{
  const fresh=name=>{const p=join(root,name);execFileSync('git',['init','-q','--bare',p]);return p;};
  const repo=fresh('source'),dest=join(root,'backups');mkdirSync(dest,{mode:0o700});
  const store=new GitCheckpoint(repo),s=state();const first=store.commit(s,{expectedHead:null,expectedSequence:0});
  const next=acknowledge(s,{sourceCommit,pagesCommit:pages,availableAt:at,body:s.stage.body});
  const second=store.commit(next,{expectedHead:first.head,expectedSequence:1});
  fn({root,fresh,repo,dest,store,first,second,next});
 }finally{rmSync(root,{recursive:true,force:true});}
}
test('full history backup restores exact head, history and state, then resumes CAS writes',()=>fixture(({fresh,repo,dest,store,second,next})=>{
 const backup=createLocalBackup(repo,dest);assert.equal(backup.manifest.sequence,2);
 assert.equal(backup.manifest.head,second.head);assert.equal(inspectLocalStorage(repo).historyCount,2);
 assert.equal(statSync(join(backup.folder,'checkpoint.bundle')).mode&0o777,0o600);
 const restored=fresh('restore');assert.equal(restoreLocalBackup(restored,backup.folder,{expectedHead:null}).head,second.head);
 const recovered=new GitCheckpoint(restored);assert.deepEqual(recovered.read().state,next);
 const third={...next,sequence:3};recovered.commit(third,{expectedHead:second.head,expectedSequence:2});
 assert.equal(recovered.read().state.sequence,3);assert.equal(store.head(),second.head);
 assert.throws(()=>recovered.commit(third,{expectedHead:second.head,expectedSequence:2}),CheckpointConflict);
 assert.throws(()=>restoreLocalBackup(restored,backup.folder,{expectedHead:null}),/empty/);
}));
test('backup rejects corrupted payload and manifest without changing destination refs',()=>fixture(({fresh,repo,dest})=>{
 const a=createLocalBackup(repo,dest),bad=fresh('bad');
 appendFileSync(join(a.folder,'checkpoint.bundle'),'tampered');
 assert.throws(()=>restoreLocalBackup(bad,a.folder,{expectedHead:null}),/integrity/);assert.equal(new GitCheckpoint(bad).head(),null);
 const b=createLocalBackup(repo,dest),path=join(b.folder,'manifest.json'),m=JSON.parse(readFileSync(path,'utf8'));m.recordHash='0'.repeat(64);writeFileSync(path,JSON.stringify(m));
 assert.throws(()=>restoreLocalBackup(bad,b.folder,{expectedHead:null}),/checkpoint mismatch/);assert.equal(new GitCheckpoint(bad).head(),null);
}));
test('backup forbids source directory, configured remote and implicit overwrite',()=>fixture(({fresh,repo,dest,store})=>{
 assert.throws(()=>createLocalBackup(repo,repo),/outside/);
 const b=createLocalBackup(repo,dest),target=fresh('target');
 assert.throws(()=>restoreLocalBackup(target,b.folder,{}),/explicitly empty/);
 store.git(['remote','add','origin',target]);
 assert.throws(()=>createLocalBackup(repo,dest),/without remotes/);
}));
test('backup retains pending publication reservation exactly without publishing',()=>fixture(({fresh,repo,dest,store,next,second})=>{
 const staged=prepare(next,{source,sourceCommit,observedAt:'2026-11-30T09:00:00.000Z',sourceComplete:true,rss:{ok:false}});
 const third=store.commit(staged,{expectedHead:second.head,expectedSequence:2});
 const reserved=reservePublication(staged);store.commit(reserved,{expectedHead:third.head,expectedSequence:3});
 assert.ok(pendingPublication(reserved));
 const b=createLocalBackup(repo,dest),target=fresh('pending');restoreLocalBackup(target,b.folder,{expectedHead:null});
 assert.deepEqual(new GitCheckpoint(target).read().state,reserved);
}));
