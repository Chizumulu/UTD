import { catDate, isFixtureNotice, isMatchday, normalizeTeam, playedRows } from './parse-notices.mjs';

// The Worker only wakes the serialized publisher. GitHub re-reads the source,
// checks the current fixture and decides whether to apply, hold or skip it.
const REPO = 'Chizumulu/UTD';
const URL_BASE = 'https://api.github.com/repos/' + REPO;
const KV_KEY = 'league:fixture-dispatch:v1';
const MINUTE = 60_000;
const MAX_AGE = 48 * 60 * MINUTE;
const MAX_ATTEMPTS = 3;
let scanning = false;

async function hash(value) {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  const result = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(result), b => b.toString(16).padStart(2, '0')).join('');
}

async function candidates(items, now) {
  if (!Array.isArray(items) || items.length > 40) throw new Error('invalid_feed');
  const found = new Map();
  for (const item of items) {
    const published = Date.parse(item?.sourceTimestamp);
    if (item?.rawUpdateId == null || !Number.isFinite(published) || published > now ||
        now - published > MAX_AGE) continue;
    if (!isFixtureNotice(item) && !isMatchday(item)) {
      // A first score can contradict an earlier omission. Wake once per game,
      // not once per goal, without sending team names or scores to GitHub.
      for (const m of playedRows(item)) {
        const key = await hash(['played',catDate(published),normalizeTeam(m.homeTeam),normalizeTeam(m.awayTeam)]);
        found.set(key,published);
      }
      continue;
    }
    if (isMatchday(item) && catDate(published) !== catDate(now)) continue;
    // Ignore polling metadata. A corrected post or repaired structured facts
    // must wake the publisher even when the upstream ID stays the same.
    const {competition, matches, facts} = item.structured || {};
    const id = await hash([String(item.rawUpdateId), published, item.latestObservation?.text,
      competition, matches, facts, ...(isMatchday(item) ? [item.structured?.postType,item.processing?.state] : [])]);
    found.set(id, published);
  }
  return found;
}

const headers = {
  accept: 'application/vnd.github+json',
  'x-github-api-version': '2022-11-28',
  'user-agent': 'utd-league-fixture-sync'
};

async function listRuns(fetcher) {
  const response = await fetcher(URL_BASE + '/actions/workflows/fixture-date-sync.yml/runs?event=repository_dispatch&branch=main&per_page=30',
    {headers, redirect: 'manual', signal: AbortSignal.timeout(8000)});
  if (!response.ok) throw new Error('run_list_failed');
  const {workflow_runs: runs} = await response.json();
  if (!Array.isArray(runs)) throw new Error('invalid_runs');
  return runs;
}

export async function dispatchFixtureNoticesIfDue(env, feed, {now = Date.now(), fetcher = fetch, log = console.log} = {}) {
  const report = (ok, reason, extra = {}) => {
    const result = {ok, reason, ...extra};
    log(JSON.stringify({event: 'league_fixture_dispatch', ...result}));
    return result;
  };
  if (env.LEAGUE_FIXTURE_DISPATCH_ENABLED === 'false') return report(true, 'disabled');
  if (!env.GITHUB_TOKEN || !env.APPROVALS || String(env.GITHUB_REPOSITORY).toLowerCase() !== REPO.toLowerCase()) {
    return report(false, 'not_configured');
  }
  if (scanning) return report(true, 'already_scanning');
  scanning = true;
  let stage = 'feed';
  try {
    const observed = await candidates((await feed).items, now);
    if (!observed.size) return report(true, 'no_recent_notice');
    stage = 'storage';
    const state = JSON.parse(await env.APPROVALS.get(KV_KEY) || '{}');
    const save = () => env.APPROVALS.put(KV_KEY, JSON.stringify(state), {expirationTtl: 3 * 86400});
    for (const [id, row] of Object.entries(state)) {
      if (now - row.published > MAX_AGE) delete state[id];
    }

    // Separate evidence may arrive while a previous run is still queued.
    // A pending or failed run must never block a new notice.
    const due = [];
    let runs, dirty = false, exhausted = false, lookupFailed = false;
    for (const id of observed.keys()) {
      const row = state[id];
      if (!row) { due.push(id); continue; }
      if (row.done || now - row.sent < 9 * MINUTE) continue;
      if (runs === undefined) {
        try { runs = await listRuns(fetcher); }
        catch { runs = []; lookupFailed = true; }
      }
      const related = runs.filter(r => r.display_title === 'League fixture sync ' + row.batch &&
        Date.parse(r.created_at) >= row.sent - MINUTE);
      if (related.some(r => r.conclusion === 'success')) {
        row.done = true;
        dirty = true;
        continue;
      }
      if (related.some(r => r.status !== 'completed')) continue;
      // If GitHub timed out after accepting our POST, allow time for the run
      // to appear. Destructive writes and repeated sends are never performed here.
      if (now - row.sent < (related.length ? 20 : 30) * MINUTE) continue;
      if (row.attempts >= MAX_ATTEMPTS) { exhausted = true; continue; }
      due.push(id);
    }

    if (!due.length) {
      if (dirty) await save();
      if (exhausted) return report(false, 'retry_exhausted');
      if (lookupFailed) return report(false, 'run_lookup_failed');
      return report(true, 'already_handled_or_pending');
    }
    const batch = await hash(due.sort());
    for (const id of due) {
      state[id] = {published: observed.get(id), batch, sent: now, attempts: (state[id]?.attempts ?? 0) + 1};
    }
    // Persist before the request. An uncertain transport outcome can be
    // reconciled by run title on the next tick without double-writing KV.
    await save();
    stage = 'dispatch';
    const response = await fetcher(URL_BASE + '/dispatches', {
      method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(8000),
      headers: {...headers, authorization: 'Bearer ' + env.GITHUB_TOKEN, 'content-type': 'application/json'},
      body: JSON.stringify({event_type: 'league-fixture-notice', client_payload: {evidenceHash: batch}})
    });
    if (response.status !== 204) return report(false, 'dispatch_rejected', {status: response.status});
    return report(!exhausted && !lookupFailed, 'dispatch_accepted', {count: due.length, exhausted, lookupFailed});
  } catch {
    return report(false, stage + '_failed');
  } finally {
    scanning = false;
  }
}
