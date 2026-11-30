// Local persistent SQLite implementation of the notice reservation contract.
// Explicit local file required. Not a distributed Cloudflare binding.
import {DatabaseSync} from 'node:sqlite';
import {randomUUID} from 'node:crypto';
import {isAbsolute,relative} from 'node:path';
import {tmpdir} from 'node:os';
import {realpathSync,lstatSync} from 'node:fs';
const keyOk=k=>typeof k==='string'&&/^scorer-publication:[a-f0-9-]{36}:\d+:\d+:(?:run_failed|committed_to_main|pages_verified|recovery_pr_pending)$/i.test(k)&&k.length<=160;
export function openLocalNoticeStore(file){
 if(typeof file!=='string'||!isAbsolute(file))throw Error('absolute_local_file_required');
 const root=realpathSync(tmpdir()),parent=realpathSync(new URL('.', 'file://'+file).pathname),rel=relative(root,parent);
 if(!rel||rel.startsWith('..')||isAbsolute(rel))throw Error('isolated_temp_directory_required');
 try{if(lstatSync(file).isSymbolicLink())throw Error('symlink_forbidden')}catch(e){if(e.code!=='ENOENT')throw e}
 const db=new DatabaseSync(file);
 db.exec('PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS notices (key TEXT PRIMARY KEY, token TEXT NOT NULL, state TEXT NOT NULL, created TEXT NOT NULL)');
 const insert=db.prepare("INSERT OR IGNORE INTO notices VALUES (?,?,'reserved',?)"),finish=db.prepare("UPDATE notices SET state=? WHERE key=? AND token=? AND state='reserved'");
 return Object.freeze({
  async reserve(key){if(!keyOk(key))throw Error('invalid_notice_key');const token=randomUUID();return Number(insert.run(key,token,new Date().toISOString()).changes)===1?{token}:null},
  async settle(key,token,state){if(!keyOk(key)||typeof token!=='string'||!['accepted','uncertain'].includes(state))throw Error('invalid_settlement');if(Number(finish.run(state,key,token).changes)!==1)throw Error('reservation_not_current')},
  inspect(key){return db.prepare('SELECT state FROM notices WHERE key=?').get(key)?.state??null},
  close(){db.close()}
 });
}
