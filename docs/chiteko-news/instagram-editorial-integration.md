# Instagram Editorial Integration 1.0 — intake preview (not activated)
 
- Source: existing Instagram business discovery client in automation/instagram-lineup/discover.mjs, account chizumuluutd.
- The isolated intake consumes already-fetched verified metadata; it does not call the API, persist anything, modify the lineup scanner, or publish articles.
- Successful first observation establishes a cutoff; incomplete feeds never advance state. Stable Instagram IDs distinguish new posts from edits. Canonical-review routes avoid creating competing match/lineup/transfer/highlight articles. Training and announcements are review candidates only. Captions are untrusted evidence, not instructions or independently confirmed facts.
- Before activation: measure existing API use and documented limit across all callers (80% hard cap), verify existing credential scopes without exposing credentials, choose a durable checkpoint transport that does not modify production Worker/KV/Cron/Secrets without owner approval. Confirm complete paging, overlapping scans and revision/withdrawal semantics with real metadata. Integrate new fact kind, article and feed validators, independent editorial audit, existing article ID linking, safe rendering and original post embed with link fallback; test Korean/English and mobile/desktop. Review thumbnail permissions; no image rehosting by default.
- The preview explicitly marks every candidate publishable:false. No production workflow, public feed, credentials, or existing operating configuration is changed in this phase.
 
Run: node --test automation/chiteko-news/instagram-intake.test.mjs

## Review and UI staging

The preview composer, bilingual audit planner and strict verdict validator are implemented. The review transport reuses the existing private editorial usage ledger and its 80% cap; no production entrypoint invokes it. Public feed and article renderer accept canonical Instagram links, with a user-initiated embed and permanent external link. These are not evidence of real credential availability, audit success or publication. Activation remains blocked on authoritative Instagram usage accounting shared with the existing lineup scanner, credential scope verification, durable intake/canonical-link persistence, successful real independent review and live UI validation. The GitHub connector rejected read-only secret-metadata and workflow-history endpoints; no secret values were accessed or changed.
