# Instagram Editorial Integration 1.0 — intake preview (not activated)
 
- Source: existing Instagram business discovery client in automation/instagram-lineup/discover.mjs, account chizumuluutd.
- The isolated intake consumes already-fetched verified metadata; it does not call the API, persist anything, modify the lineup scanner, or publish articles.
- Successful first observation establishes a cutoff; incomplete feeds never advance state. Stable Instagram IDs distinguish new posts from edits. Canonical-review routes avoid creating competing match/lineup/transfer/highlight articles. Training and announcements are review candidates only. Captions are untrusted evidence, not instructions or independently confirmed facts.
- Before activation: measure existing API use and documented limit across all callers (80% hard cap), verify existing credential scopes without exposing credentials, choose a durable checkpoint transport that does not modify production Worker/KV/Cron/Secrets without owner approval. Confirm complete paging, overlapping scans and revision/withdrawal semantics with real metadata. Integrate new fact kind, article and feed validators, independent editorial audit, existing article ID linking, safe rendering and original post embed with link fallback; test Korean/English and mobile/desktop. Review thumbnail permissions; no image rehosting by default.
- The preview explicitly marks every candidate publishable:false. No production workflow, public feed, credentials, or existing operating configuration is changed in this phase.
 
Run: node --test automation/chiteko-news/instagram-intake.test.mjs

## Review and UI staging

The preview composer, bilingual audit planner and strict verdict validator are implemented. The review transport reuses the existing private editorial usage ledger and its 80% cap; no production entrypoint invokes it. Public feed and article renderer accept canonical Instagram links, with a user-initiated embed and permanent external link. These are not evidence of real credential availability, audit success or publication. Activation remains blocked on authoritative Instagram usage accounting shared with the existing lineup scanner, credential scope verification, durable intake/canonical-link persistence, successful real independent review and live UI validation. The GitHub connector rejected read-only secret-metadata and workflow-history endpoints; no secret values were accessed or changed.

## Owner-selected caption-only mode

The caption-only writer and separate bilingual audit use the existing shared quota-reserved transport. Images, OCR, vision, media URLs and image bytes are excluded from LLM input. Approved existing same-origin assets may be selected in post order for a representative image and gallery; missing images retain crest/original-link fallback. No asset acquisition, rights attestation, storage, production ledger integration or live publication is enabled by this change. Canonical match/transfer/lineup stories remain review-routed, not competing articles.

## Shadow public feed rehearsal

Caption drafts that pass an independent bilingual verdict can now be materialized against the exact public feed schema in an isolated shadow feed. Test cases exercise immutable article IDs, exposure timestamps, rejected audit, stale evidence, approved image links, and duplicate candidates. The rehearsal output is explicitly nonpublishable and never touches the production publisher or checkpoint. A real authenticated source, durable pending-candidate queue, verified usage accounting shared with the existing lineup client, rights-approved assets and real model audit remain activation prerequisites. Do not deploy or present the shadow feed as public news.

## Shared scanner and publication staging

The lineup scanner caches up to 48 hours of caption metadata from its existing authenticated Business Discovery scan. The integration does not add a Meta API request. The read-only Worker endpoint serves the snapshot only when the same dedicated read token is configured on the Worker and in the `chiteko-news-production` environment. It uses the existing KV binding and a short cache expiry.

The publisher is off unless `CHITEKO_INSTAGRAM_MODE` is set. In `shadow`, it verifies the source, stores a private checkpoint and runs the existing caption-only writer and independent bilingual audit without adding any article to the feed. Switch to `publish` only after verifying the live transport and at least one real independent audit. Switching modes starts a new observation cutoff. Older posts are not backfilled. The editorial rollback flag pauses this integration.

Only supported training and club announcements are eligible for automatic publication. Lineup, transfer, highlights, fixture and result posts stay with their established editorial pipelines. The private queue deduplicates by official post ID, retries transient editorial failures, and keeps review decisions tied to the caption version. A missing or stale cache never withdraws a public article. The public feed includes the original post link without Instagram images or extracted media. The existing publisher and Pages receipt process publish and verify the staged bytes.

An overlap gap is reported and pauses ingestion. To recover, first verify the source coverage and preserve the accepted archive before resetting the private observation cutoff. Runtime validation must confirm the official account, fresh coverage and two independent verified free editorial providers before enabling publication.
