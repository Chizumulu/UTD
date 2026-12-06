// Read the same trusted repository declarations as scripts/validate-fixtures.mjs.
// No full application evaluation, no writes, no credentials or browser globals.
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
export function readSiteSource(source){
  new vm.Script(source,{filename:'data.js'});
  const names=['leagueData','scheduledRounds','roundsData','matchHighlights','matchLineups','upcomingMatchLineups'];
  const declarations=names.map(n=>{
    const close=n==='leagueData'?'\\]':'\\}';
    const m=source.match(new RegExp('^const '+n+' = [\\s\\S]*?^'+close+'[ \\t]*;','m'));
    // Some declarations are empty on a single line.
    const empty=source.match(new RegExp('^const '+n+' = \\{\\};','m'));
    if(empty)return empty[0];
    if(!m)throw Error('Missing declaration '+n);
    return m[0];
  });
  for(const [n,close] of [['playerDirectory','\\}'],['nameAliases','\\}'],['squadData','\\]'],['formerSquadData','\\]'],['squadMoveHistory','\\]']]){
    const m=source.match(new RegExp('^const '+n+' = [\\s\\S]*?^[ \\t]*'+close+'[ \\t]*;','m'));
    const empty=source.match(new RegExp('^const '+n+' = \\[\\];','m'));
    if(empty||m){declarations.push((empty||m)[0]);names.push(n);}
    else if(source.includes('const '+n+' = '))throw Error('Missing closing delimiter '+n);
  }
  const start=source.indexOf('function cupWinnerSide(');
  const end=source.indexOf('\n];',source.indexOf('const cupTournaments = [',start));
  if(start<0||end<start)throw Error('Missing cup source');
  const code=declarations.join('\n')+'\n'+source.slice(start,end+3)+'\n;({'+names.join(',')+',cups:getCups()})';
  // JSON clone strips cross-realm prototypes; result is data only.
  return JSON.parse(JSON.stringify(vm.runInNewContext(code,Object.create(null),{timeout:2000,contextCodeGeneration:{strings:false,wasm:false}})));
}
export function readSiteFile(path='data.js'){return readSiteSource(readFileSync(path,'utf8'));}
