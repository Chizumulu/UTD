import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {gzipSync} from 'node:zlib';
import {Script} from 'node:vm';
import {minifyJs} from './minify-pages-assets.mjs';
import {splitArchiveView} from './archive-view-split.mjs';

test('archive view rendering isolated while data and navigation remain in initial app',async()=>{
 const source=readFileSync('app.js','utf8');
 const {app,file,code}=await splitArchiveView(source);
 assert.equal(file,'archive-view.js');
 new Script(app);new Script(code);
 for(const name of ['buildArchiveClubHtml','buildArchiveScorersHtml','buildArchiveMatchesHtml','renderArchiveTeamGrid','archiveLogoHtml'])assert.ok(!app.includes('function '+name+'('),name);
 for(const name of ['openSeasonArchive','exitSeasonArchive','setArchiveMode','setArchiveTab','loadArchiveData','prepareArchiveForView','archiveDataReady','archiveCurrentTeam','coachOpponentGroups','renderArchiveMain','renderArchiveClubs','renderArchive','closeArchiveTeamModal'])assert.ok(app.includes('function '+name+'('),name);
 assert.ok(app.includes(file+'?v='+createHash('sha256').update(code).digest('hex').slice(0,16)));
 assert.ok(app.includes('if (archiveEntryPending || !archiveDataReady())'));
 assert.ok(app.includes('if (request !== archiveEntryRequest) return;'));
 const before=await minifyJs(source),after=await minifyJs(app);
 const savings=gzipSync(before).length-gzipSync(after).length;
 assert.ok(savings>0);
 console.log('Archive view initial app bytes saved: '+(Buffer.byteLength(before)-Buffer.byteLength(after))+'; gzip bytes saved: '+savings+'; optional asset bytes: '+Buffer.byteLength(code));
 await assert.rejects(()=>splitArchiveView('bad'));
});

test('coach opponent aliases work with archive data but without loading the archive view module',async()=>{
 const {app}=await splitArchiveView(readFileSync('app.js','utf8'));
 const shared=app.match(/^  function archiveCurrentTeam\(arch\) \{[\s\S]*?^  \}/m)?.[0];
 const group=app.match(/^  function coachOpponentGroups\(rows, seasonFilter\) \{[\s\S]*?^  \}/m)?.[0];
 assert.ok(shared&&group,'both shared helpers must remain in the split initial app');
 const fixtures=`
 const leagueData=[{nameEn:'Chihame All Stars FC',nameKo:'치하메 올스타즈 FC'},{nameEn:'Ekwendeni FC',nameKo:'에크웬데니 FC'}];
 const ARCHIVE_ALIAS_MAP={'Chihame All Stars':'Chihame All Stars FC','Ekwendeni United FC':'Ekwendeni FC'};
 const rows=[
  {season:'25/26',oppEn:'Chihame All Stars',oppKo:'치하메 올스타즈'},
  {season:'26/27',oppEn:'Chihame All Stars FC',oppKo:'치하메 올스타즈 FC'},
  {season:'25/26',oppEn:'Ekwendeni United FC',oppKo:'에크웬데니 유나이티드 FC'},
  {season:'25/26',oppEn:'Ekwendeni Hardnockers FC',oppKo:'에크웬데니 하드녹커스 FC'}
 ];
 JSON.stringify({all:coachOpponentGroups(rows,'all').map(g=>[g.nameEn,g.nameKo,g.matches.length]),
  archive:coachOpponentGroups(rows.filter(r=>r.season==='25/26'),'25/26').map(g=>g.nameEn)});
 `;
 const result=JSON.parse(new Script(shared+'\n'+group+'\n'+fixtures).runInNewContext());
 assert.deepEqual(result.all,[['Chihame All Stars FC','치하메 올스타즈 FC',2],['Ekwendeni FC','에크웬데니 FC',1],['Ekwendeni Hardnockers FC','에크웬데니 하드녹커스 FC',1]]);
 assert.deepEqual(result.archive,['Chihame All Stars','Ekwendeni Hardnockers FC','Ekwendeni United FC']);
});
