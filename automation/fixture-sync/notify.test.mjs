import test from 'node:test';
import assert from 'node:assert/strict';
import { notify } from './notify.mjs';

test('review stays open, applied alert closes, retries never duplicate an issue or share source text',()=>{
  const now = Date.parse('2027-01-01T18:00:00Z');
  const row = {id:'123',digest:'bd01bf552a2284',published:new Date(now).toISOString(),status:'review',
    reason:'manual_review',raw:'PRIVATE'};
  const rows = [row,{...row,id:'124',status:'applied',after:{date:'2027-01-06',time:'14:30'}},
    {...row,id:'125',bootstrap:true},{...row,id:'126',status:'unchanged'}];
  const issues = [];
  function gh(group,action,...args){
    assert.equal(group,'issue');
    if(action==='list') return JSON.stringify(issues);
    if(action==='create'){
      assert.ok(!args.join(' ').includes('PRIVATE'));
      const number=issues.length+1;
      issues.push({number,title:args[1],state:'OPEN',body:args[3]});
      return 'https://example.test/issues/'+number;
    }
    assert.equal(action,'close');
    issues[Number(args[0])-1].state='CLOSED';
  }
  notify(rows,'owner',gh,now);
  notify(rows,'owner',gh,now+600000);
  assert.deepEqual(issues.map(i=>i.state),['OPEN','CLOSED']);
  assert.match(issues[1].body,/14:30 CAT/);
  notify(rows,'owner',()=>assert.fail('expired'),now+49*3600000);
});
