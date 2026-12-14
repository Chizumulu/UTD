import {hasFaCupEvidence} from '../cup-sync/match-fixtures.mjs';
import {competitionGate} from './competition-gate.mjs';

const SOURCE = 'https://api.chizumulu.net/v1/structured?limit=40';
const REPOSITORY = 'https://api.github.com/repos/Chizumulu/UTD';
const COMPETITIONS = {
  mmbelwa: {
    enabled: env => env.MMBELWA_RESULT_DISPATCH_ENABLED !== 'false',
    event: 'mmbelwa-results-observed',
    workflow: 'mmbelwa-publish.yml',
    matches: (item, match) => competitionGate(item, match) === null
  },
  fa: {
    enabled: env => env.FA_CUP_RESULT_DISPATCH_ENABLED !== 'false',
    event: 'fa-cup-results-observed',
    workflow: 'cup-sync.yml',
    matches: hasFaCupEvidence
  }
};
const HOUR = 60 * 60 * 1000;
const MAX_AGE = 24 * HOUR;
const RETRY_AFTER = 20 * 60 * 1000;
const RUN_START_TIMEOUT = 30 * 60 * 1000;
const MAX_ATTEMPTS = 3;
const MAX_BYTES = 4 * 1024 * 1024;
const FINAL = /^(?:full[_ -]?time|ft|finished|final|ended|completed|match[_ -]?ended)$/i;
const score = value => Number.isSafeInteger(value) && value >= 0;
let inFlight = false;

async function sha256(value) {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)));
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
}

export function recentFinalEvidence(items, now) {
  if (!Array.isArray(items) || items.length > 40) throw new Error('invalid_api_shape');
  const evidence = {mmbelwa: new Map(), fa: new Map()};
  for (const item of items) {
    const at = Date.parse(item?.latestObservation?.receivedAt ?? item?.sourceTimestamp ?? '');
    const source = item?.rawUpdateId;
    if (source == null || !Number.isFinite(at) || at > now + 60000 || now - at > MAX_AGE) continue;
    const matches = item?.structured?.matches;
    if (matches == null) continue;
    if (!Array.isArray(matches) || matches.length > 200) throw new Error('invalid_match_shape');
    for (const match of matches) {
      if (!match || typeof match !== 'object' || !FINAL.test(match.status ?? '')) continue;
      if (!score(match.homeScore) || !score(match.awayScore) ||
          typeof match.homeTeam !== 'string' || !match.homeTeam.trim() ||
          typeof match.awayTeam !== 'string' || !match.awayTeam.trim()) continue;
      const cups = Object.keys(COMPETITIONS).filter(cup => COMPETITIONS[cup].matches(item, match));
      if (cups.length !== 1) continue;
      // Draws can gain raw-text penalties without changing their structured score.
      const raw = match.homeScore === match.awayScore ? item.latestObservation?.text ?? null : null;
      const signature = JSON.stringify([String(source), match.matchId ?? null, match.homeTeam, match.awayTeam,
        match.homeScore, match.awayScore, match.pso ?? null, match.dateText ?? null, match.roundText ?? null,
        match.winnerSide ?? null, raw]);
      evidence[cups[0]].set(signature, at);
    }
  }
  return evidence;
}

async function readJson(response) {
  const body = await response.text();
  if (body.length > MAX_BYTES) throw new Error('oversized_response');
  return JSON.parse(body);
}

async function checkRun(config, pending, requestGitHub, now) {
  const response = await requestGitHub('/actions/workflows/' + config.workflow + '/runs?event=repository_dispatch&branch=main&per_page=30');
  if (!response.ok) return {reason: 'workflow_status_failed', status: response.status};
  const runs = (await readJson(response)).workflow_runs;
  if (!Array.isArray(runs)) throw new Error('invalid_workflow_runs');
  const title = 'Cup auto sync ' + pending.id;
  const relevant = runs.filter(run => run.display_title === title && Date.parse(run.created_at) >= pending.at - 60000);
  if (relevant.some(run => run.conclusion === 'success')) return {reason: 'workflow_succeeded'};
  if (relevant.some(run => run.status !== 'completed')) return {reason: 'workflow_pending'};
  if (relevant.length) return {reason: 'workflow_failed'};
  return {reason: now - pending.at >= RUN_START_TIMEOUT ? 'workflow_missing' : 'workflow_not_seen'};
}

async function syncCompetition(cup, evidence, env, requestGitHub, now, report) {
  const config = COMPETITIONS[cup];
  if (!config.enabled(env)) return report(true, 'disabled', {cup});

  const key = 'cup:result-dispatch:v2:' + cup;
  const raw = await env.APPROVALS.get(key);
  const state = raw ? JSON.parse(raw) : {done: {}, pending: null};
  const save = () => env.APPROVALS.put(key, JSON.stringify(state), {expirationTtl: 2 * 24 * 60 * 60});
  const done = (ok, reason, details = {}) => report(ok, reason, {cup, ...details});
  const observed = await Promise.all(Array.from(evidence, async ([value, time]) => [await sha256(value), time]));

  let stateChanged = false;
  if (state.pending) {
    const pending = state.pending;
    if (now - pending.at < 10 * 60 * 1000) return done(true, 'retry_cooldown', {evidenceHash: pending.id});
    const result = await checkRun(config, pending, requestGitHub, now);
    if (['workflow_status_failed', 'workflow_pending', 'workflow_not_seen'].includes(result.reason)) {
      return done(result.reason !== 'workflow_status_failed', result.reason, {evidenceHash: pending.id, status: result.status});
    }
    if (result.reason !== 'workflow_succeeded' && now - pending.at < RETRY_AFTER) {
      return done(true, 'retry_cooldown', {evidenceHash: pending.id});
    }
    if (result.reason === 'workflow_succeeded' || pending.attempts >= MAX_ATTEMPTS) {
      for (const [id, time] of pending.evidence) state.done[id] = time;
      state.pending = null;
      for (const id of Object.keys(state.done)) {
        if (now - state.done[id] > MAX_AGE) delete state.done[id];
      }
      if (result.reason !== 'workflow_succeeded') {
        await save();
        return done(false, 'retry_exhausted', {evidenceHash: pending.id});
      }
      stateChanged = true;
      done(true, 'workflow_succeeded', {evidenceHash: pending.id});
    }
  }

  if (!state.pending) {
    const next = observed.filter(([id]) => !Object.hasOwn(state.done, id)).sort(([a], [b]) => a.localeCompare(b));
    if (!next.length) {
      if (stateChanged) await save();
      return done(true, observed.length ? 'already_processed' : 'no_recent_final_evidence');
    }
    state.pending = {id: await sha256(JSON.stringify(next.map(([id]) => id))), evidence: next, attempts: 0};
  }

  const pending = state.pending;
  pending.at = now;
  pending.attempts++;
  // Persist once before POST so a transport failure can be reconciled by run
  // title on the next tick without writing the same Workers KV key twice.
  await save();
  const response = await requestGitHub('/dispatches', {
    method: 'POST',
    body: JSON.stringify({event_type: config.event, client_payload: {evidenceHash: pending.id}})
  });
  if (!response.ok) return done(false, 'github_dispatch_failed', {status: response.status, evidenceHash: pending.id});
  return done(true, 'dispatch_accepted', {status: response.status, evidenceHash: pending.id, candidates: pending.evidence.length});
}

export async function dispatchCupResultsIfDue(env, {
  fetcher = fetch, now = Date.now(), log = console.log, signal = AbortSignal.timeout(20000)
} = {}) {
  const report = (ok, reason, extra = {}) => {
    const result = {ok, reason, ...extra};
    log(JSON.stringify({event: 'cup_result_dispatch', ...result}));
    return result;
  };
  if (!Object.values(COMPETITIONS).some(config => config.enabled(env))) return report(true, 'disabled');
  if (!env.GITHUB_TOKEN || String(env.GITHUB_REPOSITORY ?? '').toLowerCase() !== 'chizumulu/utd' || !env.APPROVALS) {
    return report(false, 'dispatch_not_configured');
  }
  if (inFlight) return report(true, 'scan_in_progress');
  inFlight = true;
  const requestGitHub = (path, options = {}) => fetcher(REPOSITORY + path, {
    ...options, signal, redirect: 'manual', headers: {
      // The repository's run list is public. The existing Worker token is
      // needed only for dispatch, which already uses Contents write.
      ...(options.method === 'POST' ? {authorization: 'Bearer ' + env.GITHUB_TOKEN} : {}),
      accept: 'application/vnd.github+json', 'content-type': 'application/json',
      'x-github-api-version': '2022-11-28', 'user-agent': 'utd-cup-result-dispatch'
    }
  });
  let sourceStage = 'source_fetch';
  try {
    // Use the same public-source redirect behavior as the existing Worker scans.
    // No credential is attached; GitHub requests above still reject redirects via !response.ok.
    const response = await fetcher(SOURCE, {signal, headers: {accept: 'application/json'}});
    if (!response.ok) return report(false, 'source_http_error', {status: response.status});
    sourceStage = 'source_decode';
    const payload = await readJson(response);
    sourceStage = 'source_evidence';
    const evidence = recentFinalEvidence(payload.items, now);
    const results = await Promise.all(Object.entries(evidence).map(async ([cup, rows]) => {
      try {
        return await syncCompetition(cup, rows, env, requestGitHub, now, report);
      } catch {
        return report(false, 'dispatch_state_or_request_failed', {cup});
      }
    }));
    const ok = results.every(result => result.ok);
    return {ok, reason: ok ? 'cups_checked' : 'cup_dispatch_incomplete', results};
  } catch {
    return report(false, 'source_scan_failed', {stage: sourceStage});
  } finally {
    inFlight = false;
  }
}
