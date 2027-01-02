import test from 'node:test';
import assert from 'node:assert/strict';
import { dispatchFixtureNoticesIfDue } from './worker-dispatch.mjs';

const now = Date.parse('2027-01-01T14:15:00Z');
const minute = 60000;
function notice() {
  return {
    rawUpdateId: 953, source: 'whatsapp', sourceTimestamp: '2027-01-01T14:05:21.000Z',
    processing: {state:'failed'}, structured: null,
    latestObservation: {text: [
      'MATCH FIXTURE RESCHEDULED',
      'Due to the unavailability of the venue on Sunday, 3 January 2027, the match between Jenda United FC and Vision S Academy has been rescheduled to Wednesday, 6 January 2027.',
      'The venue and kick-off time remain unchanged.',
      '#CINRFALeagueOne\n#NRFATransformingTheGame'
    ].join('\n\n')}
  };
}

function harness(items = [notice()]) {
  const kv = new Map(), posts = [], logs = [], runs = [];
  const env = {GITHUB_TOKEN: 'test-token', GITHUB_REPOSITORY: 'Chizumulu/UTD',
    APPROVALS: {get: async key => kv.get(key), put: async (key, body) => kv.set(key, body)}};
  const state = {items, dispatch: 204, list: 200, requests: []};
  const fetcher = async (url, options) => {
    state.requests.push({url, options});
    if (options.method === 'POST') {
      posts.push(JSON.parse(options.body));
      if (state.dispatch === 'timeout') throw new Error('private response');
      return new Response(null, {status: state.dispatch});
    }
    return Response.json({workflow_runs:runs}, {status: state.list});
  };
  const tick = (minutes = 0) => dispatchFixtureNoticesIfDue(env, Promise.resolve({items:state.items}),
    {fetcher, now: now + minutes * minute, log: line => logs.push(line)});
  function finish(minutes, conclusion, post = posts.at(-1)) {
    runs.push({display_title: 'League fixture sync ' + post.client_payload.evidenceHash,
      created_at:new Date(now + minutes * minute).toISOString(), status:conclusion ? 'completed' : 'queued', conclusion});
  }
  return {env, state, kv, posts, logs, runs, tick, finish};
}

test('failed API extraction still triggers one isolated, hash-only dispatch for notice 953', async () => {
  const h = harness([notice(), notice()]);
  assert.equal((await h.tick()).count, 1);
  assert.equal(h.posts[0].event_type, 'league-fixture-notice');
  assert.deepEqual(Object.keys(h.posts[0].client_payload), ['evidenceHash']);
  assert.match(h.posts[0].client_payload.evidenceHash, /^[a-f0-9]{64}$/);
  assert.deepEqual([...h.kv.keys()], ['league:fixture-dispatch:v1']);
  await h.tick(1);
  h.finish(2, 'success');
  await h.tick(10);
  h.state.items[0].observationCount = 44;
  await h.tick(30);
  assert.equal(h.posts.length, 1);
  assert.equal(h.state.requests.length, 2);
  const [dispatch, list] = h.state.requests;
  assert.equal(dispatch.url, 'https://api.github.com/repos/Chizumulu/UTD/dispatches');
  assert.equal(dispatch.options.headers.authorization, 'Bearer test-token');
  assert.equal(dispatch.options.redirect, 'manual');
  assert.match(list.url, /fixture-date-sync\.yml\/runs\?event=repository_dispatch/);
  assert.equal(list.options.headers.authorization, undefined);
  assert.doesNotMatch(JSON.stringify([h.logs, h.posts, ...h.kv.values()]), /Jenda|test-token|RESCHEDULED/);
});

test('pending run holds duplicates but does not block an edited source with the same ID', async () => {
  const h = harness();
  await h.tick();
  h.finish(1, null);
  await h.tick(40);
  assert.equal(h.posts.length, 1);
  h.state.items[0].latestObservation.text = notice().latestObservation.text.replace('Wednesday, 6', 'Thursday, 7');
  await h.tick(50);
  assert.equal(h.posts.length, 2);
  assert.notEqual(h.posts[0].client_payload.evidenceHash, h.posts[1].client_payload.evidenceHash);
});

test('failed, invisible and rejected runs have cooldowns and a bounded retry budget', async () => {
  const h = harness();
  await h.tick();
  h.finish(1, 'failure');
  await h.tick(10);
  assert.equal(h.posts.length, 1);
  h.state.dispatch = 403;
  assert.equal((await h.tick(20)).reason, 'dispatch_rejected');
  await h.tick(40);
  assert.equal(h.posts.length, 2);
  h.state.dispatch = 'timeout';
  assert.equal((await h.tick(50)).reason, 'dispatch_failed');
  assert.equal((await h.tick(80)).reason, 'retry_exhausted');
  assert.equal(h.posts.length, 3);
  assert.doesNotMatch(h.logs.join(' '), /private response/);
  h.finish(51, 'success');
  assert.equal((await h.tick(90)).ok, true);
  assert.equal(h.posts.length, 3);
});

test('reject stale, future, missing and unrelated input without dispatching', async () => {
  const h = harness([{...notice(), sourceTimestamp:'2026-12-29T00:00:00Z'},
    {...notice(),sourceTimestamp:'2027-01-03T00:00:00Z'}, {...notice(),rawUpdateId:null},
    {...notice(),latestObservation:{text:'#CINRFALeagueOne Full Time'}}]);
  assert.equal((await h.tick()).reason,'no_recent_notice');
  h.state.items = null;
  assert.equal((await h.tick()).reason,'feed_failed');
  h.state.items = [notice()];
  h.env.LEAGUE_FIXTURE_DISPATCH_ENABLED = 'false';
  assert.equal((await h.tick()).reason, 'disabled');
  delete h.env.LEAGUE_FIXTURE_DISPATCH_ENABLED;
  h.env.GITHUB_REPOSITORY = 'someone/fork';
  assert.equal((await h.tick()).reason, 'not_configured');
  assert.equal(h.state.requests.length,0);
  assert.equal(h.kv.size,0);
});

test('CAT matchday and first league score wake the publisher without dispatching every goal', async () => {
  const match = {homeTeam:'Lube Masters FC',awayTeam:'Chihame All Stars FC',competitionCode:'nrfa_league_one',
    status:'scheduled',timeText:'2:30PM'};
  const post = {...notice(),latestObservation:{text:'MATCHDAY\nLube Masters FC 🆚 Chihame All Stars FC @Chibavi Ground\nKick off 2:30PM\n#CINRFALeagueOne'},
    structured:{postType:'fixtures',competition:{code:'nrfa_league_one'},matches:[match]},processing:{state:'done'}};
  const h=harness([{...post,sourceTimestamp:'2026-12-31T21:59:59Z'}]);
  assert.equal((await h.tick()).reason,'no_recent_notice');
  h.state.items=[post];
  assert.equal((await h.tick()).count,1);
  h.finish(1,'success');
  const play={...post,rawUpdateId:954,latestObservation:{text:'0-0'},structured:{...post.structured,
    postType:'live_update',matches:[{...match,status:'live',homeScore:0,awayScore:0}]}};
  h.state.items=[post,play];
  assert.equal((await h.tick(10)).count,1);
  h.finish(11,'success');
  play.rawUpdateId=955;
  play.structured.matches[0].homeScore=1;
  await h.tick(20);
  assert.equal(h.posts.length,2);
  assert.doesNotMatch(JSON.stringify([h.logs,h.posts,...h.kv.values()]),/Lube|Chihame|MATCHDAY/);
});
