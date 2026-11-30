// Local SQLite preview persistence only. No network; no production paths by default.
import {DatabaseSync} from 'node:sqlite';
import {fingerprint} from './engine.mjs';
import {emptyLedger,assertLedger,reconcile} from './ledger.mjs';
export class RevisionConflict extends Error {constructor(){super('Ledger revision conflict; reload and recompute');this.name='RevisionConflict';}}
export class LedgerStore {
 constructor(path){
  if(typeof path!=='string'||!path)throw Error('Explicit local database path required');
  this.db=new DatabaseSync(path);
  this.db.exec('PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL;');
  this.db.exec('CREATE TABLE IF NOT EXISTS ledger (id INTEGER PRIMARY KEY CHECK(id=1), revision INTEGER NOT NULL, digest TEXT NOT NULL, body TEXT NOT NULL)');
  const s=emptyLedger();this.db.prepare('INSERT OR IGNORE INTO ledger VALUES (1,?,?,?)').run(s.revision,fingerprint(s),JSON.stringify(s));
 }
 read(){
  const row=this.db.prepare('SELECT revision,digest,body FROM ledger WHERE id=1').get();
  const s=assertLedger(JSON.parse(row.body));if(s.revision!==row.revision||fingerprint(s)!==row.digest)throw Error('Ledger integrity mismatch');
  return s;
 }
 apply(next,{expectedRevision,...options}={}){
  if(!Number.isSafeInteger(expectedRevision)||expectedRevision<0)throw Error('Expected revision required');
  this.db.exec('BEGIN IMMEDIATE');
  try{
   const prev=this.read();if(prev.revision!==expectedRevision)throw new RevisionConflict();
   const s=reconcile(prev,next,options);
   if(s.revision!==prev.revision){const r=this.db.prepare('UPDATE ledger SET revision=?,digest=?,body=? WHERE id=1 AND revision=?').run(s.revision,fingerprint(s),JSON.stringify(s),expectedRevision);if(r.changes!==1)throw new RevisionConflict();}
   this.db.exec('COMMIT');return s;
  }catch(e){this.db.exec('ROLLBACK');throw e;}
 }
 close(){this.db.close();}
}
