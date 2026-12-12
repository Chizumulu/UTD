import {USERNAME} from '../instagram-lineup/discover.mjs';
import {EDITORIAL_FEED_PATH, EDITORIAL_WINDOW_MS, MAX_EDITORIAL_FEED_BYTES, editorialFeedToken} from '../instagram-lineup/editorial-feed.mjs';
import {emptyInstagramPreview, planInstagramPreview, validateInstagramPreviewState} from './instagram-intake.mjs';
import {draftCaptionPreview, auditCaptionPreview} from './instagram-caption-draft.mjs';
import {materializeInstagramReview} from './instagram-publication-rehearsal.mjs';
import {providerConfig, providerFamily} from './hybrid-providers.mjs';
import {validInstagramArticle} from '../../chiteko-public-feed.js';

const FRESHNESS_MS = 30 * 60 * 1000;
const RETRY_MS = 10 * 60 * 1000;
const id = value => typeof value === 'string' && /^instagram:\d{5,30}$/u.test(value);
const iso = value => typeof value === 'string' && Number.isFinite(Date.parse(value)) &&
 new Date(value).toISOString() === value;
const retryable = new Set(['verified-provider-unavailable','shared-free-budget-unavailable','draft-unavailable','audit-unavailable']);

export function validateInstagramPublication(state) {
 if (state === undefined) return;
 if (state?.version !== 1 || !['shadow', 'publish'].includes(state.mode) ||
     !Array.isArray(state.pending) || state.pending.length > 250 || !Array.isArray(state.articles)) throw Error('Invalid Instagram publication checkpoint');
 validateInstagramPreviewState(state.preview);
 const queued = new Set();
 for (const {item, retryAt, draft} of state.pending) {
  if (!id(item?.id) || queued.has(item.id) || item.disposition !== 'candidate-review' ||
      !iso(item.evidence?.publishedAt) || !Number.isSafeInteger(retryAt) || retryAt < 0 ||
      (draft !== null && draft?.status !== 'draft-review')) throw Error('Invalid queued Instagram candidate');
  queued.add(item.id);
 }
 const accepted = new Set();
 for (const {article, visible} of state.articles) {
  if (!id(article?.id) || article.competition !== 'instagram' || !validInstagramArticle(article) ||
      accepted.has(article.id) || typeof visible !== 'boolean' || !iso(article.acceptedAt) ||
      !iso(article.updatedAt) || !iso(article.visibleSince) || article.acceptedAt > article.updatedAt) throw Error('Invalid accepted Instagram article');
  accepted.add(article.id);
 }
}

export async function readInstagramEditorialFeed(token, fetcher = fetch) {
 if (!editorialFeedToken(token)) return null;
 try {
  const url = new URL(EDITORIAL_FEED_PATH, 'https://utd.likey00700.workers.dev');
  const response = await fetcher(url, {headers:{authorization:'Bearer '+token}, redirect:'error', cache:'no-store', signal:AbortSignal.timeout(8000)});
  if (!response.ok || !response.body) return null;
  const stream = response.body.getReader();
  const chunks = [];
  let bytes = 0;
  for (;;) {
   const {value, done} = await stream.read();
   if (done) break;
   bytes += value.byteLength;
   if (bytes > MAX_EDITORIAL_FEED_BYTES) {
    await stream.cancel();
    return null;
   }
   chunks.push(value);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
 } catch {
  return null;
 }
}

function collect(state, source, now) {
 if (source?.version !== 1 || source.account !== USERNAME || !iso(source.observedAt) ||
     !iso(source.completeSince) || source.completeSince > source.observedAt ||
     Date.parse(source.observedAt) > now || now - Date.parse(source.observedAt) > FRESHNESS_MS ||
     Date.parse(source.observedAt) - Date.parse(source.completeSince) > EDITORIAL_WINDOW_MS) return 'source-unavailable';
 if (state.preview.lastSuccess && state.preview.lastSuccess >= source.observedAt) return 'already-observed';
 if (state.preview.lastSuccess && source.completeSince > state.preview.lastSuccess) return 'source-coverage-gap';
 const result = planInstagramPreview(state.preview, {...source, ok:true, complete:true}, {now:state.preview.lastSuccess ? Date.parse(source.observedAt) : now});
 if (!['initialized','preview'].includes(result.status)) return result.status;
 const pending = new Map(state.pending.filter(({item}) => now - Date.parse(item.evidence.publishedAt) <= EDITORIAL_WINDOW_MS)
  .map(entry => [entry.item.id, entry]));
 const accepted = new Map(state.articles.map(entry => [entry.article.id, entry]));
 for (const item of result.items) {
  const existing = accepted.get(item.id);
  if (existing && state.mode === 'publish') existing.visible = false;
  if (item.disposition === 'candidate-review') pending.set(item.id, {item, draft:null, retryAt:0});
  else pending.delete(item.id);
 }
 if (pending.size > 250) return 'queue-full';
 state.preview = {...result.state, seen:result.state.seen.filter(row => now - Date.parse(row.at) <= EDITORIAL_WINDOW_MS)};
 state.pending = [...pending.values()];
 return result.status;
}

async function saveInstagramState(store, old, instagram) {
 return store.commit({...old.state, instagram:structuredClone(instagram), sequence:old.state.sequence+1},
  {expectedHead:old.head, expectedSequence:old.state.sequence});
}

// Run only inside the serialized publisher. The shared free-usage ledger is
// committed by the existing writer/verifier before this callback returns.
export async function prepareInstagramPublication({old, next, store, env, report = () => {},
 read = readInstagramEditorialFeed, draft = draftCaptionPreview, audit = auditCaptionPreview, clock = Date.now}) {
 const mode = env.CHITEKO_INSTAGRAM_MODE;
 if (!['shadow','publish'].includes(mode)) return old;
 const acceptedAt = next.stage.generatedAt;
 const now = Date.parse(acceptedAt);
 const state = old.state.instagram?.mode === mode ? structuredClone(old.state.instagram) :
  {version:1, mode, preview:emptyInstagramPreview(), pending:[], articles:structuredClone(old.state.instagram?.articles ?? [])};
 const source = await read(env.CHITEKO_INSTAGRAM_FEED_TOKEN);
 const status = collect(state, source, now);
 const row = state.pending.find(({retryAt, item}) => retryAt <= now && now - Date.parse(item.evidence.publishedAt) <= EDITORIAL_WINDOW_MS);
 state.pending = state.pending.filter(({item}) => now - Date.parse(item.evidence.publishedAt) <= EDITORIAL_WINDOW_MS);
 let editorial = 'idle';
 if (row && ['preview','already-observed'].includes(status)) {
  const providers = Object.keys(providerConfig(env, clock()));
  const writerId = row.draft?.writerId ?? providers[0];
  const auditorId = providers.find(provider => providerFamily(provider) !== providerFamily(writerId));
  if (providers.includes(writerId) && auditorId) {
   if (status === 'preview') old = await saveInstagramState(store,old,state);
   const cachedDraft = row.draft;
   const written = cachedDraft ?? await draft(row.item,{old,store,env,writerId,clock});
   old = written.checkpoint ?? old;
   editorial = written.reason ?? written.status;
   if (written.status === 'draft-review') {
    row.draft = {status:written.status, copy:written.copy, key:written.key, writerId:written.writerId};
    if (!cachedDraft) old = await saveInstagramState(store,old,state);
    const reviewed = await audit(row.item,row.draft,{old,store,env,auditorId,clock});
    old = reviewed.checkpoint ?? old;
    editorial = reviewed.reason ?? reviewed.status;
    if (reviewed.status === 'audited-draft-preview') {
     const index = state.articles.findIndex(entry => entry.article.id === row.item.id);
     const result = materializeInstagramReview(row.item,{...reviewed,draft:row.draft.copy,
      acceptedAt,prior:state.articles[index]?.article});
     editorial = result.reason ?? (mode === 'shadow' ? 'audited-in-shadow' : 'approved');
     if (result.status === 'rehearsal-ready' && mode === 'publish') {
      const saved = {article:result.article,visible:true};
      if (index < 0) state.articles.push(saved);
      else state.articles[index] = saved;
     }
    }
   }
   if (retryable.has(editorial)) row.retryAt = now + RETRY_MS;
   else state.pending = state.pending.filter(entry => entry !== row);
  } else {
   if (row.draft && !providers.includes(writerId)) row.draft = null;
   editorial = 'independent-free-providers-unavailable';
  }
 }
 next.instagram = state;
 validateInstagramPublication(state);
 report({event:'chiteko-instagram',mode,status,editorial,pending:state.pending.length});
 return old;
}

export function projectInstagramPublication(state, at) {
 const archive = (state?.articles ?? []).filter(entry => entry.visible).map(({article}) => {
  const {acceptedAt, firstPublishedAt, ...fields} = article;
  const active = Date.parse(at) - Date.parse(article.visibleSince) < 3 * 86400000;
  return {...fields, status:active ? 'active' : 'archived', publishedAt:acceptedAt};
 });
 return {archive, articles:archive.filter(article => article.status === 'active')};
}
