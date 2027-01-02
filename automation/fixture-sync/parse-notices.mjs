// Pure and dependency-free so the 10-minute Worker and the publisher use the same feed gate.
const league = 'nrfa_league_one';
const leagueTag = /\b(?:CI\s*)?NRFA\s*League\s*(?:One|1)\b/i;
const foreign = /\b(?:cup|friendly|presidential\w*|(?:ci)?nrfa(?:division)?league(?:2|two)|nrfa\s+(?:division\s+)?league\s+(?:two|2))\b|#\w*cup\w*/i;
const change = /\b(?:re[\s-]?schedul\w*|postpone\w*|reinstat\w*|(?:fixture|match|date|venue|time|week|opponent|team|kick[\s-]?off)\s+(?:update|chang\w*|moved|revised)|change of (?:date|time|venue|fixture)|changed from|brought forward|moved (?:from|to)|will now be played)\b/i;
const protectedResult = /\b(?:cancel\w*|abandon\w*|forfeit\w*|walk[\s-]?over|awarded|withdraw\w*|disqualif\w*|expelled|replac\w*|opponent\w*|reversal|home and away|swapped)\b/i;
const uncertain = /\?|\b(?:not|never|request\w*|proposal|proposed|possible|possibly|pending|subject to|may be|might|tentative|provisional|rumou?r\w*|unconfirmed|if|could|correction|disregard|superseded|no change|retract\w*|denied)\b/i;
const rawText = item => typeof item?.latestObservation?.text === 'string'
  ? item.latestObservation.text.normalize('NFKC').replace(/[*_\u200b-\u200d\ufeff]/g,'').replace(/[–—]/g,'-').replace(/\s+/g,' ').trim() : '';
const list = a => Array.isArray(a) ? a : [];
const changes = s => list(s?.facts).filter(f => f?.type === 'notice' && f.data?.notice_type === 'schedule_change');

// A list is positive evidence for its entries. It isn't an explicit change.
export function isMatchday(item) {
  const raw = rawText(item);
  return item?.source === 'whatsapp' && /^#?match\s*day\b/i.test(raw) &&
    (leagueTag.test(raw) || item.structured?.competition?.code === league);
}

export const catDate = ms => new Date(ms + 2*3600000).toISOString().slice(0,10);
export function leagueRows(item) {
  const s = item?.structured;
  if (item?.source !== 'whatsapp' || s?.competition?.code !== league || s.competition.conflict ||
      foreign.test(s.competition.name) || foreign.test(rawText(item))) return [];
  return list(s.matches).filter(m => m?.competitionCode === league && !m.competitionConflict &&
    !foreign.test(m.competition) && !m.forfeit && !m.cancelled && !m.canceled && !m.pso);
}

export function playedRows(item) {
  return leagueRows(item).filter(m => ['live','half_time','full_time'].includes(m.status) &&
    [m.homeScore,m.awayScore].every(v => Number.isInteger(v) && v >= 0));
}

export function isFixtureNotice(item) {
  const raw = rawText(item), s = item?.structured;
  if (s?.competition?.code !== league && !leagueTag.test(raw)) return false;
  return change.test(raw) || protectedResult.test(raw) || changes(s).length > 0 ||
    list(s?.facts).some(f => f?.type === 'notice' && /postpon|cancell|forfeit|opponent|venue/i.test(f.data?.notice_type));
}

const aliases = new Map([['vision academy','vision s academy'], ['mafu','mafu stars']]);
export function normalizeTeam(name) {
  const key = String(name ?? '').normalize('NFKC').toLowerCase().replace(/[’']/g,'')
    .replace(/[^a-z0-9]+/g,' ').trim().replace(/ fc$/, '').replace(/\butd\b/g,'united');
  return aliases.get(key) ?? key;
}
export const pairKey = (a,b) => JSON.stringify([normalizeTeam(a),normalizeTeam(b)]);

const months = 'january february march april may june july august september october november december'.split(' ');
const days = 'sunday monday tuesday wednesday thursday friday saturday'.split(' ');
const clean = v => String(v ?? '').trim().replace(/\s+/g,' ');
export function date(v) {
  const s = clean(v).toLowerCase();
  const iso = s.match(/^(20\d\d)-(\d\d)-(\d\d)$/);
  const dmy = s.match(/^(?:([a-z]{3,9})[,\s-]+)?(\d{1,2})(?:st|nd|rd|th)?[\s/-]+([a-z]{3,9}|\d{1,2})[,\s/-]+(20\d\d)$/);
  if (!iso && !dmy) return;
  const day = +(iso ? iso[3] : dmy[2]), year = +(iso ? iso[1] : dmy[4]);
  const name = iso ? iso[2] : dmy[3];
  const month = /^\d+$/.test(name) ? +name : 1 + months.findIndex(m=>m===name || m.slice(0,3)===name);
  const d = new Date(Date.UTC(year,month-1,day)), dow = days[d.getUTCDay()];
  if (d.getUTCMonth() !== month-1 || d.getUTCDate() !== day || (dmy?.[1] && ![dow,dow.slice(0,3)].includes(dmy[1]))) return;
  return d.toISOString().slice(0,10);
}
export function time(v) {
  const m = clean(v).toLowerCase().match(/^(\d{1,2}):([0-5]\d)\s*(am|pm)?(?:\s*cat)?$/);
  if (!m || (m[3] ? +m[1]<1 || +m[1]>12 : +m[1]>23)) return;
  return String(m[3] ? +m[1]%12 + (m[3]==='pm' ? 12 : 0) : +m[1]).padStart(2,'0') + ':' + m[2];
}
function week(v) {
  const m = clean(v).match(/^(?:week\s*)?([1-9]|[12]\d|30)$/i);
  if (m) return Number(m[1]);
}
function venue(v) {
  const s = clean(v);
  if (/^[A-Za-z0-9][A-Za-z0-9 ’'()-]{1,90}$/.test(s) && !/\b(?:TBA|TBD|unknown|unconfirmed|to be|pending|changed|from|instead|and|or)\b/i.test(s)) return s;
}
const parse = {date, time, week, venue};
const pair = v => clean(v).replace(/^(?:the )?(?:match|fixture) between /i,'')
  .match(/^([a-z0-9 ’'.-]{2,72}?)\s+(?:vs\.?|and)\s+([a-z0-9 ’'.-]{2,72}?)(?: fixture)?$/i);
const same = (x,y) => normalizeTeam(x) === normalizeTeam(y);
const fieldName = s => {
  const key = clean(s ?? 'date').toLowerCase().replace(/[-_ ]/g,'');
  if (['date','kickoffdate','matchdate'].includes(key)) return 'date';
  if (['time','kickofftime','kickoff'].includes(key)) return 'time';
  if (['venue','venueen','ground'].includes(key)) return 'venue';
  if (['week','matchweek','gameweek'].includes(key)) return 'week';
  if (['status','postponed'].includes(key)) return 'postponed';
};

// No date inference from incidental dates, relative phrases, or unsupported edits.
// Consume the whole announcement, apart from the known boilerplate.
function fromText(raw) {
  const text = raw.replace(/(?:\s*#[a-z0-9]+)+$/i,'').replace(/^#?(?:CI\s*)?NRFA\s*League\s*(?:One|1)\s*[:|-]?\s*/i,'')
    .replace(/^(?:match )?fixture (?:re-?scheduled|change|update|postponement|postponed)\s*[:|-]?\s*/i,'')
    .replace(/ We sincerely apologise for any inconvenience caused and appreciate your understanding and cooperation\.?$/i,'')
    .replace(/ (?:The )?venue and kick[- ]?off time remain unchanged\.?$/i,'').replace(/\.$/,'').trim()
    .replace(/, (originally scheduled for|scheduled for)/i,' $1')
    .replace(/^(kick[- ]?off time|venue|date) for (.{3,150}?) (?:has been )?changed from /i,'$2: $1 changed from ');
  // NRFA #953 names the old date in the reason, not a "from" clause.
  const special = text.match(/^Due to the unavailability of the venue on (.{1,40}?), the match between (.{3,150}?) has been re-?scheduled to (.{1,40})$/i);
  const regular = text.match(/^(?:the )?(?:(?:match|fixture) between )?(.{3,150}?)(?: (?:originally )?scheduled for (.{1,40}?),?)?(?:\s*:\s*|\s+)(?:(?:has been|is) )?(?:(date|kick[- ]?off(?: time)?|time|venue|week) )?(?:(re-?scheduled|changed|moved|postponed|brought forward|will now be played) )?(?:from (.{1,100}?) )?(?:to|on) (.{1,100})$/i);
  const delay = text.match(/^(?:the )?(?:(?:match|fixture) between )?(.{3,150}?) (?:originally )?(?:scheduled for |on )(.{1,40}?) (?:has been |is )?postponed(?: until further notice)?$/i)
    ?? (/\bfixture postponed\b/i.test(raw) ? text.match(/^(.{3,150}?) (?:scheduled for|on) (.{1,40})$/i) : null);
  const teams = pair(special?.[2] ?? delay?.[1] ?? regular?.[1]);
  if (!teams) {
    // Recover the pair on held notices too, so an older edit cannot override a cancellation.
    const hint = text.replace(/^(?:match )?fixture (?:cancelled|canceled|abandoned|forfeited)\s*:?\s*/i,'')
      .split(/(?:\s+|:\s*)(?:has been|is|was|are|cancelled|canceled|forfeited|abandoned|postponed|re-?scheduled|originally|scheduled|moved|from|venue|kick[- ]?off|changed|will now)\b/i)[0];
    const p = pair(hint);
    if (p) return {home:p[1],away:p[2],review:'pair_only'};
    return;
  }
  const home = teams[1], away = teams[2];
  const review = {home,away,review:'unverified_change'};
  if (delay) return date(delay[2]) ? {home,away,before:{date:date(delay[2])},after:{postponed:true}} : review;
  if (regular && !special && !regular[4] && !regular[5]) return review;
  const old = special?.[1] ?? regular?.[5] ?? regular?.[2], next = special?.[3] ?? regular?.[6];
  const field = special ? 'date' : fieldName(regular?.[3] ?? (/^week /i.test(old) ? 'week' : 'date'));
  if (!field || (!special && regular[2] && regular[5])) return review;
  const prev = parse[field](old), value = parse[field](next);
  if (prev == null || value == null || prev === value) return review;
  return {home,away,before:{[field]:prev},after:{[field]:value,...(field==='date'?{postponed:false}:{})}};
}

// Cross-check structured facts against the exact dated fixture. Never fill
// in a field from a match row alone; a match row can contain provisional data.
function fromFacts(s,raw) {
  const groups = new Map(), matches = list(s.matches);
  for (const {data} of changes(s)) {
    const p = pair(data.subject);
    if (!p) return [{review:'invalid_subject'}];
    const key = normalizeTeam(p[1])+'|'+normalizeTeam(p[2]);
    if (!groups.has(key)) groups.set(key,{home:p[1],away:p[2],facts:[]});
    groups.get(key).facts.push(data);
  }
  return [...groups.values()].map(({home,away,facts})=>{
    const hold = review => ({home,away,review});
    const candidates = matches.filter(m=>m && same(home,m.homeTeam) && same(away,m.awayTeam));
    const m = candidates[0];
    if (candidates.length!==1 || m.competitionConflict || (m.competitionCode && m.competitionCode!==league)
        || foreign.test(m.competition) || !['scheduled','postponed'].includes(m.status)
        || m.forfeit || m.homeScore!=null || m.awayScore!=null || m.cancelled || m.winnerSide) return hold('match_conflict');
    const before={}, after={};
    const values = {date:m.dateText,time:m.timeText,venue:m.venue,week:m.week??m.weekNumber};
    for (const f of facts) {
      const k = fieldName(f.field);
      if (!k || Object.hasOwn(after,k)) return hold('invalid_change_field');
      if (k==='postponed') {
        if (m.status!=='postponed' || !/^(postponed|true)$/i.test(f.new_value) || !/\bpostponed\b/i.test(raw)) return hold('status_conflict');
        after.postponed=true;
        if (m.dateText) before.date = date(m.dateText);
        if (!before.date) return hold('missing_old_date');
        continue;
      }
      const prev = parse[k](f.old_value), next = parse[k](f.new_value);
      if ((k!=='date' || clean(f.old_value)) && prev==null) return hold('invalid_previous_value');
      if (next==null || next===prev || parse[k](values[k])!==next) return hold('change_conflict');
      if (k!=='date' && (!raw.includes(clean(f.old_value)) || !raw.includes(clean(f.new_value)))) return hold('unsupported_raw_values');
      if (prev!=null) before[k]=prev;
      after[k]=next;
    }
    if (after.date && after.postponed) return hold('status_conflict');
    if (m.status==='postponed' && !after.postponed && !(after.date && /\bre-?scheduled\b/i.test(raw))) return hold('status_conflict');
    if (after.date) after.postponed=false;
    // Where the source supplies dates, a conflicting day or a missing target
    // cannot be rescued by two structured fields agreeing with each other.
    const dates = raw.match(/\b(?:20\d\d-\d\d-\d\d|(?:(?:mon(?:day)?|tue(?:sday)?|wed(?:nesday)?|thu(?:rsday)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?)[,\s-]+)?\d{1,2}(?:st|nd|rd|th)?[\s/-]+(?:[a-z]{3,9}|\d{1,2})[,\s/-]+20\d\d)\b/gi)?.map(date) ?? [];
    if (after.date && dates.length && (!dates.includes(after.date) ||
        dates.some(d=>!d || (d!==after.date && d!==before.date)))) return hold('source_date_conflict');
    if (after.postponed && dates.some(d=>d!==before.date)) return hold('source_date_conflict');
    return {home,away,before,after};
  });
}

function unresolvedField(raw,after) {
  const changed = raw
    .replace(/(?:the )?(?:venue and kick[- ]?off time|kick[- ]?off time and venue|time and venue|venue|time|kick[- ]?off time) remains? unchanged/ig,'')
    .replace(/unavailability of the venue on/ig,'');
  return (!after.time && /\b(?:kick[- ]?off|time|\d{1,2}:\d\d)\b/i.test(changed)) ||
    (!after.venue && /\b(?:venue|ground|stadium)\b/i.test(changed)) ||
    (!after.week && /\b(?:week|gameweek|matchweek)\s*\d/i.test(changed)) ||
    (!after.date && !after.postponed && /\b20\d\d\b/.test(changed)) ||
    (!after.postponed && /\bpostponed\b(?!\s+(?:from|to)\b)/i.test(changed));
}

export function parseNotices(items,now=Date.now()) {
  if (!Array.isArray(items) || !Number.isFinite(now)) throw Error('Invalid fixture feed or clock');
  const notices=[];
  for (const item of items) {
    if (!isFixtureNotice(item)) continue;
    const id = String(item.rawUpdateId ?? ''), published = Date.parse(item.sourceTimestamp);
    if (!/^[a-z0-9_-]{1,80}$/i.test(id) || !/(?:Z|[+-]\d{2}:\d{2})$/.test(item.sourceTimestamp)
        || !Number.isFinite(published) || published>now || now-published>48*3600000) continue;
    const raw = rawText(item), s = item.structured;
    const post = {id,published,before:{},after:{}};
    if (raw.length>4096) { notices.push({...post,review:'oversize_notice'}); continue; }
    const parsed = fromText(raw);
    const facts = changes(s);
    let reason;
    if ((item.source && item.source!=='whatsapp') || s?.competition?.conflict || foreign.test(raw) || foreign.test(s?.competition?.name)
        || (s?.competition?.code && s.competition.code!==league)) reason='untrusted_competition';
    else if (protectedResult.test(raw) || uncertain.test(raw) || !change.test(raw)
             || list(s?.facts).some(f=>f?.type==='notice' && f.data?.notice_type!=='schedule_change')) reason='manual_review';
    else if (!facts.length && (!leagueTag.test(raw) || s!=null)) reason='missing_notice_evidence';
    else if (facts.length && s?.competition?.code!==league) reason='missing_league_code';
    const proposals = facts.length ? fromFacts(s,raw) : [parsed ?? {review:'unsupported_notice'}];
    for (const proposal of proposals) {
      const match = list(s?.matches).length===1 ? s.matches[0] : null;
      const home = proposal.home ?? parsed?.home ?? match?.homeTeam;
      const away = proposal.away ?? parsed?.away ?? match?.awayTeam;
      const row = {...post,home,away};
      let review = reason ?? proposal.review;
      if (!review && (!normalizeTeam(home) || !normalizeTeam(away) || same(home,away))) review='invalid_teams';
      if (!review && unresolvedField(raw,proposal.after)) review='unverified_companion_field';
      if (!review && facts.length && parsed && (parsed.review==='unverified_change' || !same(home,parsed.home) || !same(away,parsed.away) ||
          (!parsed.review && ['before','after'].some(key=>Object.entries(parsed[key]).some(([k,v])=>proposal[key][k]!==v))))) review='raw_structured_conflict';
      notices.push(review ? {...row,review} : {...post,...proposal});
    }
  }
  return notices;
}
