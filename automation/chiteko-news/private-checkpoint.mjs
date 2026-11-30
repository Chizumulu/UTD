// Read-only metadata gate; never provisions repositories or changes permissions.
import {RemoteGitCheckpoint} from './git-checkpoint.mjs';
import {assertStorage} from './storage-limits.mjs';
const slug=/^[A-Za-z0-9][A-Za-z0-9-]{0,38}\/[A-Za-z0-9_.-]{1,100}$/;
export async function verifyPrivateRepository({repository,repositoryId,token,fetcher=fetch}={}){
 if(typeof repository!=='string'||!slug.test(repository)||repository.toLowerCase()==='chizumulu/utd'||
  !Number.isSafeInteger(repositoryId)||repositoryId<=0||typeof token!=='string'||!token.trim()||/\s/.test(token))throw Error('Explicit dedicated repository ID and credential required');
 const response=await fetcher('https://api.github.com/repos/'+repository,{headers:{accept:'application/vnd.github+json',authorization:'Bearer '+token},redirect:'error',cache:'no-store',signal:AbortSignal.timeout(10_000)});
 if(!response.ok)throw Error('Private repository verification failed: HTTP '+response.status);
 const metadata=await response.json();
 if(metadata.id!==repositoryId||metadata.full_name?.toLowerCase()!==repository.toLowerCase()||
  metadata.private!==true||metadata.visibility!=='private'||metadata.fork!==false||metadata.archived!==false||metadata.disabled!==false||
  metadata.permissions?.pull!==true||metadata.permissions?.push!==true)throw Error('Dedicated private writable repository required');
 if(!Number.isSafeInteger(metadata.size)||metadata.size<0)throw Error('Repository storage measurement unavailable');
 const health=assertStorage({repoKiB:metadata.size});
 return {repositoryId,repository:metadata.full_name,remote:'https://github.com/'+metadata.full_name+'.git',health};
}
// Call only from a trusted future operator. Git authentication is deliberately
// separate from metadata credentials (use scoped credential helper, never URL tokens).
// Recheck privacy/permissions before EACH write; do not export a raw store to callers.
export async function openPrivateCheckpoint(repo,options){
 const first=await verifyPrivateRepository(options);
 const store=new RemoteGitCheckpoint(repo,{remote:first.remote});
 return {
  async read(){await verifyPrivateRepository(options);return store.read();},
  async commit(state,expected){const verified=await verifyPrivateRepository(options);if(verified.remote!==first.remote)throw Error('Repository renamed during operation');return store.commit(state,expected);},
  async health(){return (await verifyPrivateRepository(options)).health;}
 };
}
