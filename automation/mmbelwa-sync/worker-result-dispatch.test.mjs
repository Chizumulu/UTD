import test from 'node:test';
import assert from 'node:assert/strict';
import {recentFinalEvidence, dispatchCupResultsIfDue} from './worker-result-dispatch.mjs';

const now = Date.parse('2026-12-08T15:20:00Z');
const minute = 60000;
const mmbelwa = {homeTeam: 'Sonda United FC', awayTeam: 'MAFU Stars FC', status: 'full_time', homeScore: 1, awayScore: 2};
const fa = {homeTeam: 'Brazil Vuwa', awayTeam: 'Blue Sport', status: 'full_time', homeScore: 3, awayScore: 3};
function item(id, match = mmbelwa, code = 'nrfa_mmbelwa_cup', text = '', time = now) {
  return {rawUpdateId: id, sourceTimestamp: new Date(time).toISOString(), latestObservation: {text},
    structured: {competition: {code}, matches: [match]}};
}

test('dispatch evidence recognizes separate cups and rejects live, invalid and cross-competition rows', () => {
  const evidence = recentFinalEvidence([
    item(740), item(740), item(1, {...mmbelwa, status: 'live'}), item(2, {...mmbelwa, homeScore: null}),
    item(3, mmbelwa, 'nrfa_mmbelwa_cup', '', now - 25 * 60 * minute),
    item(4, fa, 'nrfa_league_one', '#PresidentialFACupPlayOffs'),
    item(5, fa, 'nrfa_mmbelwa_cup', '#PresidentialFACupPlayOffs'),
    item(732, fa, null, 'Penalties: 2-4\n#PresidentialFACupPlayOffs')
  ], now);
  assert.equal(evidence.mmbelwa.size, 1);
  assert.equal(evidence.fa.size, 1);
});

function harness(initialItems) {
  const kv = new Map(), writes = new Set(), posts = [], workflowRuns = new Map();
  const env = {GITHUB_TOKEN: 'test-token', GITHUB_REPOSITORY: 'Chizumulu/UTD',
    APPROVALS: {get: async key => kv.get(key), put: async (key, value) => {
      assert.equal(writes.has(key), false, 'KV permits only one immediate write per key');
      writes.add(key);
      kv.set(key, value);
    }} };
  const state = {items: initialItems, failure: null, apiGets: 0};
  const fetcher = async (url, options) => {
    assert.notEqual(options.redirect, 'error', 'Worker-compatible redirect mode');
    if (url.startsWith('https://api.chizumulu.net/')) {
      assert.equal(options.headers.authorization, undefined, 'public API never receives GitHub credentials');
      state.apiGets++;
      return Response.json({items: state.items});
    }
    assert.equal(options.redirect, 'manual', 'GitHub redirects must never forward credentials');
    if (options.method === 'POST') {
      posts.push(JSON.parse(options.body));
      return new Response(null, {status: state.failure ?? 204});
    }
    return Response.json({workflow_runs: workflowRuns.get(url.includes('/cup-sync.yml') ? 'fa' : 'mmbelwa') ?? []});
  };
  const tick = (minutes = 0) => {
    writes.clear();
    return dispatchCupResultsIfDue(env, {now: now + minutes * minute, fetcher, log: () => {}});
  };
  function finish(cup, minutes, conclusion) {
    const post = posts.findLast(post => post.event_type === (cup === 'fa' ? 'fa-cup-results-observed' : 'mmbelwa-results-observed'));
    workflowRuns.set(cup, [{display_title: 'Cup auto sync ' + post.client_payload.evidenceHash,
      created_at: new Date(now + minutes * minute).toISOString(), status: 'completed', conclusion}]);
  }
  return {env, state, posts, finish, tick};
}

test('one source read dispatches both cups and workflow success suppresses already processed evidence', async () => {
  const h = harness([item(740), item(732, fa, null, '#PresidentialFACupPlayOffs')]);
  assert.equal((await h.tick()).ok, true);
  assert.equal(h.state.apiGets, 1);
  assert.deepEqual(h.posts.map(p => p.event_type).sort(), ['fa-cup-results-observed', 'mmbelwa-results-observed']);
  assert.deepEqual(Object.keys(h.posts[0].client_payload), ['evidenceHash']);
  await h.tick(10);
  assert.equal(h.posts.length, 2);
  h.finish('mmbelwa', 1, 'success');
  h.finish('fa', 2, 'success');
  h.state.items.push(item(741, {...mmbelwa, homeScore: 2}));
  assert.equal((await h.tick(20)).ok, true);
  assert.deepEqual(h.posts.slice(2).map(p => p.event_type), ['mmbelwa-results-observed']);
});

test('failed workflow and rejected dispatch retry within the same bounded batch', async () => {
  const h = harness([item(740)]);
  await h.tick();
  h.finish('mmbelwa', 1, 'failure');
  await h.tick(10);
  assert.equal(h.posts.length, 1);
  h.state.failure = 403;
  assert.equal((await h.tick(20)).ok, false);
  assert.equal((await h.tick(40)).ok, true);
  assert.equal((await h.tick(50)).ok, false);
  assert.equal((await h.tick(80)).ok, false);
  assert.equal((await h.tick(90)).ok, true);
  assert.equal(h.posts.length, 3);
  assert.equal(new Set(h.posts.map(p => p.client_payload.evidenceHash)).size, 1);
});

test('cup switches isolate dispatches and raw shootout evidence changes the signature', async () => {
  const first = item(732, fa, null, '#PresidentialFACupPlayOffs');
  const complete = item(732, fa, null, 'Penalties: 2-4\n#PresidentialFACupPlayOffs');
  assert.notDeepEqual(recentFinalEvidence([first], now).fa, recentFinalEvidence([complete], now).fa);
  const h = harness([item(740), complete]);
  h.env.MMBELWA_RESULT_DISPATCH_ENABLED = 'false';
  await h.tick();
  assert.deepEqual(h.posts.map(p => p.event_type), ['fa-cup-results-observed']);
});


test('source failure reports only the safe diagnostic stage and never dispatches', async () => {
  const h = harness([item(740)]);
  const result = await dispatchCupResultsIfDue(h.env, {now, log: () => {}, fetcher: async () => { throw new Error('private upstream details'); }});
  assert.deepEqual(result, {ok: false, reason: 'source_scan_failed', stage: 'source_fetch'});
  assert.equal(h.posts.length, 0);
});
