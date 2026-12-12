// Text snapshot shared with the existing official account scanner.
export const EDITORIAL_FEED_PATH = '/internal/chiteko/instagram';
export const EDITORIAL_FEED_KEY = 'instagram-editorial:v1:latest';
export const MAX_EDITORIAL_FEED_BYTES = 160 * 1024;
export const EDITORIAL_WINDOW_MS = 48 * 60 * 60 * 1000;

export function editorialFeedToken(value) {
 return typeof value === 'string' && /^[A-Za-z0-9._~-]{32,256}$/u.test(value) ? value : null;
}

export async function captureEditorialFeed(env, posts, {account, now, cutoff}) {
 if (!editorialFeedToken(env.CHITEKO_INSTAGRAM_FEED_TOKEN)) return;
 try {
  const completeSince = Math.max(cutoff, now - EDITORIAL_WINDOW_MS);
  if (!Number.isFinite(completeSince) || completeSince > now || !Array.isArray(posts) || posts.length > 250) return;
  const rows = [];
  for (const post of posts) {
   const timestamp = Date.parse(post?.timestamp);
   if (!Number.isFinite(timestamp) || timestamp > now) return;
   if (timestamp <= completeSince) continue;
   if (typeof post.caption !== 'undefined' && (typeof post.caption !== 'string' || post.caption.length > 10000)) return;
   const {id, media_type, permalink, caption = ''} = post;
   rows.push({id, media_type, permalink, caption, timestamp: new Date(timestamp).toISOString()});
  }
  const body = JSON.stringify({version:1, account, observedAt:new Date(now).toISOString(),
   completeSince:new Date(completeSince).toISOString(), posts:rows});
  if (new TextEncoder().encode(body).byteLength > MAX_EDITORIAL_FEED_BYTES) return;
  await env.APPROVALS.put(EDITORIAL_FEED_KEY, body, {expirationTtl: 7200});
 } catch {
  // A cache error must not affect the lineup approval path.
  console.warn('Instagram editorial cache unavailable');
 }
}

export async function serveEditorialFeed(request, env, secureEqual) {
 const headers = {'cache-control':'private, no-store', 'content-type':'application/json'};
 const token = editorialFeedToken(env.CHITEKO_INSTAGRAM_FEED_TOKEN);
 if (!token || !env.APPROVALS) return new Response(null, {status:404, headers});
 if (!secureEqual(request.headers.get('authorization') || '', 'Bearer '+token)) return new Response(null, {status:401, headers});
 if (request.method !== 'GET') return new Response(null, {status:405, headers:{...headers, allow:'GET'}});
 const raw = await env.APPROVALS.get(EDITORIAL_FEED_KEY);
 return new Response(raw, {status:raw ? 200 : 503, headers});
}
