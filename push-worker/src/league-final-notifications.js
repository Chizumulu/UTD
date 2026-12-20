// Canonical league final delivery: one result per registered fixture, independent of the live API.
export const LEAGUE_FINAL_MAX_AGE = 48 * 60 * 60 * 1000;
const RETRY_MS = 24 * 60 * 60 * 1000;
const PREFIX = "league_final_v1:";
const MINUTE = 60000;
const teamKey = name => {
  const key = String(name || "").toLowerCase().normalize("NFKD")
    .replace(/[^a-z0-9]+/g, " ").trim().replace(/\bfc\b/g, "").replace(/\butd\b/g, "united").replace(/\s+/g, "");
  if (key === "chizumulu") return "chizumuluunited";
  if (key === "visionacademy") return "visionsacademy";
  if (key === "mafu") return "mafustars";
  return key;
};
function pairing(f, match) {
  const h = teamKey(match.homeTeam), a = teamKey(match.awayTeam);
  if (!h || !a || h === a) return null;
  const fh = teamKey(f.homeEn), fa = teamKey(f.awayEn);
  return h === fh && a === fa ? { swapped: false } : h === fa && a === fh ? { swapped: true } : null;
}
const validFixture = f => !!f?.fixtureId && Number.isFinite(f.kickoffAt) &&
  ["scheduled", "completed"].includes(f.status) &&
  [f.homeEn, f.awayEn].some(name => teamKey(name) === "chizumuluunited");
const scoresValid = (h, a) => Number.isInteger(h) && h >= 0 && Number.isInteger(a) && a >= 0;
export function matchRegisteredLeagueFixture(fixtures, match) {
  const seen = Date.parse(match.lastSeenAt);
  if (!Number.isFinite(seen)) return null;
  const date = /^\d{4}-\d{2}-\d{2}$/.test(match.date || "") ? match.date : null;
  const candidates = fixtures.flatMap(f => {
    if (!validFixture(f) || (date && date !== f.kickoffDate) || seen < f.kickoffAt - 5 * MINUTE || seen > f.kickoffAt + LEAGUE_FINAL_MAX_AGE) return [];
    const sides = pairing(f, match);
    return sides ? [{ fixture: f, ...sides }] : [];
  });
  return candidates.length === 1 ? candidates[0] : null;
}
export function leagueFinalCandidates(fixtures, matches, now) {
  const finals = new Map();
  for (const match of matches) {
    if (match.status !== "full_time" || !scoresValid(match.homeScore, match.awayScore)) continue;
    const hit = matchRegisteredLeagueFixture(fixtures, match);
    const seen = Date.parse(match.lastSeenAt);
    if (!hit || seen > now || now - seen > RETRY_MS || hit.fixture.forfeit) continue;
    const f = hit.fixture;
    const candidate = { fixture: f, home: hit.swapped ? match.awayScore : match.homeScore,
      away: hit.swapped ? match.homeScore : match.awayScore, seen, source: "api", forfeit: false };
    const old = finals.get(f.fixtureId);
    if (!old || old.seen < seen) finals.set(f.fixtureId, candidate);
  }
  for (const f of fixtures) {
    if (!validFixture(f) || f.status !== "completed" || !scoresValid(f.homeScore, f.awayScore)) continue;
    // A bounded recovery window prevents an initial deployment from broadcasting the season archive.
    const age = now - f.kickoffAt;
    if (age > LEAGUE_FINAL_MAX_AGE || age < (f.forfeit ? -LEAGUE_FINAL_MAX_AGE : 0)) continue;
    finals.set(f.fixtureId, { fixture: f, home: f.homeScore, away: f.awayScore,
      seen: now, source: "published", forfeit: !!f.forfeit });
  }
  return finals;
}
export function leagueFinalPayload(candidate) {
  const {fixture:f, home, away, forfeit} = candidate;
  const score = home + "–" + away;
  return {
    category: "result",
    title: (forfeit ? "몰수 결과 · " : "경기 종료 · ") + score,
    body: (f.homeKo || f.homeEn) + " " + score + " " + (f.awayKo || f.awayEn) + (forfeit ? " (몰수)" : ""),
    icon: "/UTD/apple-touch-icon.png",
    tag: "utd-match-final-" + f.fixtureId,
    renotify: true,
    data: { url: "https://chizumulu.github.io/UTD/#/match/id/" + encodeURIComponent(f.fixtureId) }
  };
}
const stateKey = id => PREFIX + id;
async function putIfAbsent(db, key, state) {
  await db.prepare("INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO NOTHING")
    .bind(key, JSON.stringify(state)).run();
  const row = await db.prepare("SELECT value FROM app_settings WHERE key = ?").bind(key).first();
  return row ? JSON.parse(row.value) : null;
}
async function complete(db, key, state, now, status="sent") {
  await db.prepare("UPDATE app_settings SET value = ? WHERE key = ? AND value = ?")
    .bind(JSON.stringify({...state, status, finishedAt:now}), key, JSON.stringify(state)).run();
}
// D1 records freeze the initial audience and payload, retaining retry state even when the API disappears.
// The existing push_deliveries lease handles partial delivery and concurrent polls per subscription.
export async function pollLeagueFinals(env, fixtures, matches, now, broadcast) {
  const db = env.DB;
  const existing = await db.prepare("SELECT key, value FROM app_settings WHERE key LIKE ?").bind(PREFIX+"%").all();
  const states = new Map(existing.results.map(row=>[row.key.slice(PREFIX.length), JSON.parse(row.value)]));
  // Persisted identity also suppresses API replays during a temporary schedule fetch outage.
  const byId = new Map([...states.values()].filter(s=>s.fixture?.fixtureId).map(s=>[s.fixture.fixtureId,s.fixture]));
  for(const f of fixtures) if(f.fixtureId) byId.set(f.fixtureId,f);
  const registered = [...byId.values()];
  const candidates = leagueFinalCandidates(registered, matches, now);
  const newCandidates = [...candidates.keys()].filter(id=>!states.has(id));
  let legacy = [];
  if (newCandidates.length) {
    const result = await db.prepare("SELECT home_team, away_team, last_seen_at FROM match_states WHERE status = ? AND last_seen_at >= ?")
      .bind("full_time", new Date(now - 3 * LEAGUE_FINAL_MAX_AGE).toISOString()).all();
    legacy = result.results.map(row=>({homeTeam:row.home_team, awayTeam:row.away_team, lastSeenAt:row.last_seen_at}));
  }
  for (const [id,candidate] of candidates) {
    if (states.has(id)) continue;
    // Previous Worker versions recorded the final state only after the broadcast completed.
    const alreadyFinal = !candidate.forfeit && legacy.some(m=>matchRegisteredLeagueFixture(registered,m)?.fixture.fixtureId===id);
    const state = {status:alreadyFinal?"sent":"pending", source:candidate.source, observedAt:now,
      createdBefore:candidate.seen, fixture:candidate.fixture, notification:leagueFinalPayload(candidate)};
    const stored = await putIfAbsent(db,stateKey(id),state);
    if(stored) states.set(id,stored);
  }
  for (const [id,state] of states) {
    if (state.status !== "pending") continue;
    if (now - state.observedAt >= RETRY_MS) {
      await complete(db,stateKey(id),state,now,"expired");
      console.warn("League final notification retry window expired:",id);
      continue;
    }
    const delivery = await broadcast(env,state.notification,{
      deliveryId: JSON.stringify(["league-final-v1",id]),createdBefore:state.createdBefore
    });
    if (delivery.transient === 0) await complete(db,stateKey(id),state,now);
  }
  return {closed:new Set([...states.keys(),...candidates.keys()]),fixtures:registered};
}
