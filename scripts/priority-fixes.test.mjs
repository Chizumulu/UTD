import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const app=readFileSync('app.js','utf8');
function section(start,end){
  const a=app.indexOf(start), b=app.indexOf(end,a+start.length);
  assert.ok(a>=0&&b>a,start);
  return app.slice(a,b);
}
const selection=[
  section('function kickoffUTCMillis(', '\n  }')+'\n}',
  section('function allRoundKeysIncludingScheduled()', '\n  }')+'\n}',
  section('function relIsPlayed(', 'function relDateShort(')
].join('\n');

test('league comparison uses dates and skips inactive fixtures, including postponed earlier rounds',()=>{
  const make=(day,changes={})=>({homeEn:'A',awayEn:'B',kickoffDate:'2026-12-'+day,kickoffTime:'14:30',...changes});
  const scheduledRounds={
    round21:[make(20,{homeScore:2,awayScore:1})],
    round22:[make(22,{postponed:true}),make(23,{cancelled:true}),make(24,{movedToWeek:25})],
    round23:[make(25,{forfeit:true}),make(26,{homeScore:1,awayScore:0}),make(31)],
    round24:[make(29,{awayEn:'C'}),make(30,{awayEn:'D'})],
    round25:[make(18),make(27,{canceled:true}),make(28,{kickoffDate:null})]
  };
  const next=vm.runInNewContext(selection+'\nrelNextMatchOf',{
    scheduledRounds,roundsData:{},roundKeyPos:key=>Number(key.slice(5))
  });
  const now=Date.parse('2026-12-21T09:00Z');
  assert.equal(next('A','', 'round21','B',now).match.awayEn,'C');
  assert.equal(next('A','', 'round24','C',now).match.awayEn,'D');
  assert.equal(next('A','', 'round24','D',now).match.kickoffDate,'2026-12-31');
  assert.equal(next('A','', 'round21','B',Date.parse('2027-01-01T00:00Z')),null);
});

function client(){
  const elements={};
  const button={setAttribute(){},style:{},classList:{toggle(){}}};
  elements.pushAlertBtn=button;
  elements.pushAlertLbl={setAttribute(){}};
  const dialog=elements.repairMatchAlertsDialog={showModal(){this.open=true},close(){this.open=false;this.onclose?.()}};
  const state={removed:0,created:0,registered:0,notices:[],error:'invalid_push_endpoint'};
  function subscription(endpoint){
    return {endpoint,options:{applicationServerKey:new Uint8Array([1]).buffer},
      toJSON(){return {endpoint}},async unsubscribe(){state.removed++;state.current=null;return true}};
  }
  state.current=subscription('old');
  const pushManager={getSubscription:async()=>state.current,subscribe:async()=>{
    state.created++;return state.current=subscription('replacement');
  }};
  const window={UTD_PUSH_API_URL:'https://example.invalid',PushManager:true,Notification:{permission:'granted'},
    showToast(){},showNoticeSheet:n=>state.notices.push(n)};
  let refresh;
  const document={getElementById:id=>elements[id],addEventListener:(event,fn)=>{if(event==='DOMContentLoaded')refresh=fn}};
  const fetch=async url=>{
    const data=url.endsWith('/config')?{publicKey:'AQ'}:url.endsWith('/status')?
      (state.error?{error:state.error}:{registered:true}):{ok:true};
    if(url.endsWith('/subscriptions')){state.registered++;state.error=null}
    return {ok:!data.error,json:async()=>data};
  };
  vm.runInNewContext(readFileSync('push-client.js','utf8'),{window,document,Notification:window.Notification,
    navigator:{serviceWorker:{getRegistration:async()=>({pushManager})}},fetch,btoa,atob,Uint8Array,ArrayBuffer});
  return {window,refresh,state,dialog,button};
}
test('invalid address requires consent and replaces only the rejected subscription once',async()=>{
  const {window,refresh,state,dialog,button}=client();
  await refresh();
  assert.equal(button.disabled,false);
  await window.toggleMatchAlerts();
  assert.ok(dialog.open);
  assert.equal(state.removed,0);
  await Promise.all([window.replaceRejectedMatchAlerts(),window.replaceRejectedMatchAlerts()]);
  assert.deepEqual([state.removed,state.created,state.registered],[1,1,1]);
  assert.equal(button.title,'');
});
test('cancel, address change and transient errors never remove a subscription',async()=>{
  const {window,refresh,state,dialog,button}=client();
  await window.toggleMatchAlerts();
  dialog.close();
  await window.replaceRejectedMatchAlerts();
  await window.toggleMatchAlerts();
  state.current={...state.current,endpoint:'changed'};
  await window.replaceRejectedMatchAlerts();
  state.error='HTTP 503';
  await refresh();
  assert.equal(button.disabled,false);
  await window.toggleMatchAlerts();
  assert.ok(!dialog.open);
  assert.equal(state.removed,0);
  assert.equal(state.notices.length,1);
});
