// Offline opt-in staging CLI. Only explicit local Git repo and trusted Git commit.
// RSS fixture optional; live network fetch only with explicit --live-rss. No push or publish.
import {readFileSync,writeFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {resolve} from 'node:path';
import {readSiteSource} from './site-source.mjs';
import {GitCheckpoint} from './git-checkpoint.mjs';
import {prepare} from './publication.mjs';
import {readRss,collectRss} from './rss-intake.mjs';
const args=process.argv.slice(2);
const opt=n=>{const i=args.indexOf(n);return i<0?null:args[i+1];};
if(!args.includes('--offline-preview')||!opt('--repo')||!opt('--source')||!opt('--output')||!opt('--at'))throw Error('Explicit --offline-preview --repo --source --output --at required');
const repo=resolve(opt('--repo')),sourceCommit=opt('--source'),output=resolve(opt('--output')),at=opt('--at');
if(!/^[a-f0-9]{40}$/.test(sourceCommit)||output.startsWith(repo+'/')||output===repo)throw Error('Use full source commit and output outside repo');
const store=new GitCheckpoint(repo),old=store.read();
const source=readSiteSource(execFileSync('git',['-C',repo,'show',sourceCommit+':data.js'],{encoding:'utf8',maxBuffer:10*1024*1024}));
const rss=opt('--rss-file')?{ok:true,videos:readRss(readFileSync(opt('--rss-file'),'utf8'))}:args.includes('--live-rss')?await collectRss():{ok:false};
const state=prepare(old.state,{source,sourceCommit,observedAt:at,rss,sourceComplete:true,verifyAncestry:(a,b)=>store.isAncestor(a,b)});
// Reserve checkpoint first; a failed output write is recoverable from its stage.body.
store.commit(state,{expectedHead:old.head,expectedSequence:old.state.sequence});
writeFileSync(output,state.stage.body,{flag:'wx',mode:0o600});
console.log(JSON.stringify({preview:true,sequence:state.sequence,digest:state.stage.digest,articles:JSON.parse(state.stage.body).articles.length}));
