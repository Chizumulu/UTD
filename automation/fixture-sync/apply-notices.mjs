import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { parse } from 'acorn';
import { pairKey as pair, parseNotices, isMatchday, playedRows } from './parse-notices.mjs';
import { matchdayChanges } from './matchday.mjs';

const sameVenue = (a,b) => String(a).replace(/’/g,"'").toLowerCase() === String(b).replace(/’/g,"'").toLowerCase();
const prop = (node,key) => node?.properties?.find(p => p.key?.name === key)?.value;
const values = node => Object.fromEntries((node?.properties ?? []).filter(p =>
  !p.computed && p.key?.name && p.value?.type === 'Literal').map(p => [p.key.name,p.value.value]));

// Only read literals, never execute repository JS or paste API snippets into it.
function indexSeason(source) {
  const ast = parse(source,{ecmaVersion:'latest'});
  const vars = ast.body.flatMap(n => n.declarations ?? []);
  const get = name => vars.find(d => d.id.name === name)?.init;
  const makeup = get('MAKEUP_ROUND_KEYS').elements.map(n => Number(n.value.slice(5)));
  const clubs = get('leagueData').elements.map(t => ({
    name:values(t).nameEn, venue:values(prop(t,'venue')),
    history:(prop(t,'venueHistory')?.elements ?? []).map(h => ({...values(h),venue:values(prop(h,'venue'))}))
  }));
  const venues = clubs.flatMap(t => [t.venue,...t.history.map(h => h.venue)]);
  const rounds = [], fixtures = [];
  for (const group of ['scheduledRounds','roundsData']) {
    for (const p of get(group).properties) {
      if (!/^round\d+$/.test(p.key.name)) continue;
      const num = Number(p.key.name.slice(5));
      const week = makeup.includes(num) ? null : num - makeup.filter(x => x < num).length;
      const round = {group, num, week, array:p.value};
      rounds.push(round);
      for (const node of p.value.elements) {
        const m = values(node);
        if (m.homeEn && m.awayEn) fixtures.push({round, node, m, key:pair(m.homeEn,m.awayEn)});
      }
    }
  }
  return {rounds,fixtures,clubs,venues};
}

function state(index,round,m) {
  const home = index.clubs.find(t => t.name === m.homeEn);
  const ground = home?.history.find(h => h.fromWeek <= round.num && h.toWeek >= round.num)?.venue ?? home?.venue;
  return {date:m.kickoffDate ?? null, time:m.kickoffTime ?? null, venue:m.venueEn ?? ground?.nameEn ?? null,
    week:round.week, postponed:!!m.postponed};
}

const print = row => '{ ' + Object.entries(row).map(([key,value]) => key + ': ' + JSON.stringify(value)).join(', ') + ' }';
function planChange(index,fixture,notice,now,edits) {
  const {round,node,m} = fixture;
  const prev = state(index,round,m);
  const {before,after} = notice;
  const hold = reason => ({status:'review', reason, before:prev});
  if (m.homeScore != null || m.awayScore != null || m.pendingResult || m.cancelled || m.canceled ||
      m.forfeit || m.forfeited || m.live || m.status || m.scorersHome || m.scorersAway ||
      Object.keys(m).length !== node.properties.length || node.properties.some(p => p.key?.type !== 'Identifier')) {
    return hold('protected_fixture');
  }
  const agrees = (k,v) => k === 'venue' ? sameVenue(prev[k],v) : prev[k] === v;
  if (Object.entries(after).every(([k,v]) => agrees(k,v))) return {status:'unchanged',before:prev};
  if (!Object.entries(before).every(([k,v]) => agrees(k,v))) return hold('previous_value_mismatch');
  const target = after.week == null ? round : index.rounds.find(r => r.week === after.week);
  if (!target || (target !== round && (target.group !== 'scheduledRounds' ||
      index.fixtures.some(f => f.round === target && f.m.fixtureId === m.fixtureId)))) return hold('invalid_week');

  const next = {...m,changed:true};
  if (after.date) next.kickoffDate = after.date;
  if (after.time) next.kickoffTime = after.time;
  if (after.postponed === true) next.postponed = true;
  if (after.postponed === false) delete next.postponed;
  const recovery = notice.kind==='matchday_played' || notice.kind==='matchday_listed';
  if (m.postponed && !next.postponed && !after.date && !recovery) return hold('unknown_restart');
  const at = row => Date.parse(row.kickoffDate + 'T' + (row.kickoffTime || '00:00') + ':00+02:00');
  if ((!next.postponed && !recovery && !(at(next)>now)) || (!m.postponed && m.kickoffDate && at(m) <= now &&
      (!before.date || now-at(m)>48*3600000))) return hold('past_kickoff');
  if (after.date && (after.date.slice(0,4) < m.fixtureId.slice(4,8) ||
      Number(after.date.slice(0,4)) > Number(m.fixtureId.slice(4,8))+1)) return hold('season_mismatch');

  // A move between weeks must not silently pick a different historical home ground.
  const venue = after.venue ?? prev.venue;
  if (venue && !sameVenue(venue,state(index,target,next).venue)) {
    const known = index.venues.find(v => sameVenue(v.nameEn,venue));
    next.venueEn = known?.nameEn ?? venue;
    next.venueKo = known?.nameKo ?? venue;
  }
  if (target !== round) {
    edits.push({start:node.start,end:node.end,value:print({...m,changed:true,postponed:true,movedToWeek:target.num})});
    next.movedFromWeek = round.num;
    edits.push({start:target.array.start+1,end:target.array.start+1,value:'\n    '+print(next)+','});
  } else {
    edits.push({start:node.start,end:node.end,value:print(next)});
  }
  return {status:'applied', before:prev, after:state(index,target,next)};
}

export function planFixtures(source,items,history=[],now=Date.now()) {
  if (!Array.isArray(history)) throw Error('Invalid fixture history');
  const notices = parseNotices(items,now);
  const events = [], edits = [];
  if (!notices.length && !items.some(i=>isMatchday(i) || playedRows(i).length)) return {source,events};
  const index = indexSeason(source);
  notices.push(...matchdayChanges(items,now,index.fixtures,history,notices));
  const seen = new Set(history.map(e => e.digest));
  for (const n of notices) {
    const digest = createHash('sha256').update(JSON.stringify(n)).digest('hex');
    if (seen.has(digest)) continue;
    seen.add(digest);
    const key = pair(n.home,n.away);
    const candidates = index.fixtures.filter(f => f.key === key && !f.m.movedToWeek);
    const f = candidates.length === 1 ? candidates[0] : null;
    const fixtureId = f?.m.fixtureId ?? null;
    const event = {id:n.id,published:new Date(n.published).toISOString(),digest,fixtureId};
    if (n.kind) event.kind = n.kind;
    const conflict = notices.some(o => o !== n && pair(o.home,o.away) === key &&
      o.published >= n.published && JSON.stringify(o) !== JSON.stringify(n));
    let reason = n.review;
    if (!reason && (!fixtureId || index.fixtures.filter(x => !x.m.movedToWeek && x.m.fixtureId === fixtureId).length !== 1)) reason='fixture_not_unique';
    const corrected = n.kind==='matchday_listed' && history.some(e=>e.id===n.id && e.fixtureId===fixtureId &&
      e.kind==='matchday_omission' && e.status==='applied' && Date.parse(e.published)<=n.published);
    if (!reason && !corrected && history.some(e => e.id === n.id && (!n.kind || e.fixtureId===fixtureId))) reason='edited_notice';
    if (!reason && (conflict || (!corrected && history.some(e => e.fixtureId === fixtureId && Date.parse(e.published) >= n.published)))) reason='superseded_or_conflicting';
    const result = reason ? {status:'review',reason} : planChange(index,f,n,now,edits);
    events.push({...event,...result});
  }
  for (const {start,end,value} of edits.sort((a,b) => b.start-a.start)) {
    source = source.slice(0,start) + value + source.slice(end);
  }
  return {source,events};
}

export function updateFixtures(source,items,now=Date.now()) {
  return planFixtures(source,items,[],now).source;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const historyFile = new URL('./history.json',import.meta.url);
  const history = JSON.parse(fs.readFileSync(historyFile,'utf8'));
  const source = fs.readFileSync('data.js','utf8');
  const {items} = JSON.parse(fs.readFileSync(process.argv[2],'utf8'));
  const result = planFixtures(source,items,history);
  if (result.source !== source) fs.writeFileSync('data.js',result.source);
  if (result.events.length) fs.writeFileSync(historyFile,JSON.stringify([...history,...result.events],null,2)+'\n');
  console.log('New NRFA fixture decisions: %d',result.events.length);
  for (const row of result.events) console.log(JSON.stringify(row));
}
