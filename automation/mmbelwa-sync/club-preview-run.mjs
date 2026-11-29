import {readFileSync} from 'node:fs';
import {planClubPlayers,planClubAlerts} from './club-players-alerts.mjs';
// Captured API / published source snapshot only. No write or dispatch.
const args=process.argv.slice(2);
if(args.length<1||args.length>3||args.some(x=>x.startsWith('-')))throw Error('Usage: node automation/mmbelwa-sync/club-preview-run.mjs captured-api.json [published-data.js] [alert-state.json]');
const items=JSON.parse(readFileSync(args[0],'utf8')).items;
const source=readFileSync('data.js','utf8'),now=Date.now();
const playerPlan=planClubPlayers(source,items,{now});
const alerts=args[1]?planClubAlerts(readFileSync(args[1],'utf8'),{state:args[2]?JSON.parse(readFileSync(args[2],'utf8')):undefined,observedAt:now,now}):null;
console.log(JSON.stringify({mode:'dry_run',writeAllowed:false,dispatchAllowed:false,requiresSchemaVerification:true,playerPlan,alerts},null,2));
