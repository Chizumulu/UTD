import { catDate, date, time, isMatchday, leagueRows, playedRows, normalizeTeam, pairKey as pair } from './parse-notices.mjs';

const slotTime = v => time(String(v).replace(/^(\d{1,2})\s+(\d\d)/,'$1:$2'));

// Consume the entire WhatsApp post. A partial extraction or an unexpected
// extra line must never turn a real match into an omission.
function readList(item,day) {
  const s = item.structured, raw = item.latestObservation?.text;
  if (typeof raw !== 'string' || raw.length > 4096 || s?.postType !== 'fixtures' ||
      (item.processing && item.processing.state !== 'done') || s.facts?.length) return;
  const lines = raw.normalize('NFKC').replace(/[*_\u200b-\u200d\ufeff\ufe0f]/g,'')
    .split(/\r?\n/).map(l=>l.trim().replace(/\s+/g,' ')).filter(Boolean);
  if (!/^#?match\s*day:?$/i.test(lines.shift())) return;
  const start = lines.findIndex(l=>l.startsWith('#'));
  if (start < 0) return;
  const tags = lines.splice(start).join(' ');
  if (!/^#(?:CI)?NRFALeague(?:One|1)(?: #NRFATransformingTheGame)?$/i.test(tags)) return;
  const kick = slotTime(lines.pop()?.match(/^kick[- ]?off(?: time)?[: ]+(.+)$/i)?.[1]);
  const rows = leagueRows(item);
  if (!kick || !rows.length || rows.length !== s.matches.length || rows.length !== lines.length) return;
  const keys = new Set(), teams = new Set();
  for (const line of lines) {
    const p = line.match(/^([^@]+?)\s+(?:🆚|vs\.?)\s+([^@]+?)\s*@\s*([^@]+)$/i);
    if (!p) return;
    const key = pair(p[1],p[2]);
    const m = rows.find(r=>pair(r.homeTeam,r.awayTeam)===key);
    if (!m || m.status !== 'scheduled' || m.homeScore != null || m.awayScore != null ||
        m.events?.length || m.winnerSide || slotTime(m.timeText) !== kick ||
        (m.dateText && date(m.dateText) !== day) ||
        String(m.venue ?? '').trim().toLowerCase() !== p[3].trim().toLowerCase()) return;
    for (const name of [normalizeTeam(p[1]),normalizeTeam(p[2])]) {
      if (!name || teams.has(name)) return;
      teams.add(name);
    }
    keys.add(key);
  }
  return {kick,keys};
}

function evidence(items,now) {
  const lists = [], scores = [], today = catDate(now);
  let incomplete = false;
  for (const item of items) {
    const published = Date.parse(item?.sourceTimestamp), id = String(item?.rawUpdateId ?? '');
    if (!Number.isFinite(published) || published > now || now-published > 48*3600000) continue;
    const day = catDate(published);
    if (!/^[a-z0-9_-]{1,80}$/i.test(id) || !/(?:Z|[+-]\d{2}:\d{2})$/.test(item.sourceTimestamp)) {
      if (isMatchday(item) && day === today) incomplete = true;
      continue;
    }
    if (isMatchday(item) && day === today) {
      const post = readList(item,day);
      if (post) lists.push({id,published,day,...post});
      else incomplete = true;
    }
    for (const m of playedRows(item)) {
      if (!m.dateText || date(m.dateText) === day) scores.push({id,published,day,key:pair(m.homeTeam,m.awayTeam)});
    }
  }
  scores.sort((a,b)=>b.published-a.published);
  return {lists,scores,incomplete};
}

// Explicit notices always take precedence. Never infer from the absence of
// a feed item, and never restart a match delayed by a person or a notice.
export function matchdayChanges(items,now,fixtures,history,explicit) {
  const {lists,scores,incomplete} = evidence(items,now);
  if (!lists.length && !scores.length) return [];
  const active = fixtures.filter(f=>!f.m.movedToWeek);
  const valid = lists.filter(l=>[...l.keys].every(key=>{
    const hits = active.filter(f=>f.key===key);
    return hits.length===1 && hits[0].m.fixtureId && hits[0].m.kickoffDate===l.day && hits[0].m.kickoffTime===l.kick;
  })).sort((a,b)=>b.published-a.published || a.id.localeCompare(b.id));
  const changes = [];
  for (const {m,key} of active) {
    const {fixtureId,kickoffDate:day,kickoffTime:kick} = m;
    if (!fixtureId || !day || !kick || explicit.some(n=>pair(n.home,n.away)===key)) continue;
    const at = Date.parse(day+'T'+kick+':00+02:00');
    if (!Number.isFinite(at)) continue;
    const slot = valid.filter(l=>l.day===day && l.kick===kick);
    const listed = slot.find(l=>l.keys.has(key));
    // Kickoffs can run early. A same-day score always vetoes an omission,
    // and only evidence newer than the inference can reverse it.
    const played = scores.find(s=>s.key===key && s.day===day);
    const prev = history.findLast(e=>e.fixtureId===fixtureId);
    const propose = (post,kind,postponed) => changes.push({
      kind,id:post.id,published:post.published,home:m.homeEn,away:m.awayEn,
      before:{date:day,time:kick,postponed:!postponed},after:{postponed}
    });
    if (m.postponed) {
      if (prev?.kind!=='matchday_omission' || prev.status!=='applied' ||
          prev.after?.date!==day || prev.after.time!==kick || !prev.after.postponed) continue;
      const proof = played ?? listed;
      if (proof && (proof.published>Date.parse(prev.published) ||
          (proof.id===prev.id && proof.published===Date.parse(prev.published)))) {
        propose(proof,played?'matchday_played':'matchday_listed',false);
      }
    } else if (!incomplete && lists.length===valid.length && slot.length && !listed && !played && at>now &&
        !m.pendingResult && !m.cancelled && !m.canceled && !m.forfeit && !m.forfeited &&
        !m.live && !m.status && m.homeScore==null && m.awayScore==null) {
      // Combine split bulletins for the same slot. A small fragment of a
      // larger programme cannot by itself postpone most of that programme.
      const known = new Set(slot.flatMap(l=>[...l.keys]));
      const programme = active.filter(f=>f.m.kickoffDate===day && f.m.kickoffTime===kick);
      // Once a slot was evaluated, a fragment remaining in the rolling feed
      // may restore an inferred game, but must not omit another set of games.
      if (history.some(e=>e.kind==='matchday_omission' && e.status==='applied' &&
          e.after?.date===day && e.after.time===kick)) continue;
      if (known.size*2 < programme.length || programme.some(f=>f.m.postponed && known.has(f.key)) ||
          (prev && Date.parse(prev.published)>=slot[0].published)) continue;
      propose(slot[0],'matchday_omission',true);
    }
  }
  return changes;
}
