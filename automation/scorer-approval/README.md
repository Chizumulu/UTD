# WhatsApp scorer approval

This is an opt-in bridge between the existing Chizumulu structured API and the UTD repository. It does not change the live ticker in `app.js`.

## Flow

1. Every 10 minutes, the Cloudflare Worker checks `/v1/structured?limit=40`.
2. It creates a proposal for completed matches. Incomplete scorer data, explicit API conflict/review markers (`quality`, `dataQuality`, `conflict`, `hasConflict`, or a non-empty `conflicts` list), and API records without a match ID or date are marked for a second confirmation. The Worker accepts the same finished-status values as `scripts/sync-results.mjs`. It prefers a stable match ID for duplicate suppression.
3. The Worker sends a WhatsApp template message with **Approve**, **Reject**, and **Hold** quick replies.
4. Reject records the decision. Hold keeps the same proposal available so its buttons can be used later. Each proposal expires after 14 days.
5. Approve dispatches a GitHub Actions event. The action checks the fixture and score in `data.js`, adds the home and away scorer summaries, then commits the approved change directly to `main`.
6. The push triggers the repository's normal publish flow. If GitHub blocks a direct push because of branch rules, the action opens a PR instead; it never bypasses repository rules.

If API events are incomplete, the team cannot be identified, a penalty outcome is ambiguous, or scorer totals disagree with the final score, the WhatsApp message includes a 확인 필요 warning. These proposals require two separate Approve clicks: the first sends a second confirmation message, and only Approve on that second message dispatches to GitHub. The confirmation button has its own signed payload; Hold and Reject remain available.

## 1. Create and deploy the Worker

Install Wrangler and authenticate with the Cloudflare account that will host this service. From this directory:

```sh
npx wrangler kv namespace create UTD_APPROVALS
```

Copy the returned namespace ID into `wrangler.toml`, replacing `REPLACE_WITH_KV_NAMESPACE_ID`. Then set the Worker secrets:

```sh
npx wrangler secret put META_VERIFY_TOKEN
npx wrangler secret put META_APP_SECRET
npx wrangler secret put WHATSAPP_ACCESS_TOKEN
npx wrangler secret put WHATSAPP_PHONE_NUMBER_ID
npx wrangler secret put WHATSAPP_BUSINESS_ACCOUNT_ID
npx wrangler secret put WHATSAPP_ADMIN_WA_ID
npx wrangler secret put WHATSAPP_TEMPLATE_NAME
npx wrangler secret put WHATSAPP_TEMPLATE_LANGUAGE
npx wrangler secret put WHATSAPP_GRAPH_URL
npx wrangler secret put DIAGNOSTIC_TOKEN
npx wrangler secret put APPROVAL_SIGNING_SECRET
npx wrangler secret put GITHUB_REPOSITORY
npx wrangler secret put GITHUB_TOKEN
npx wrangler deploy
```

Use a random `APPROVAL_SIGNING_SECRET` of at least 32 characters. `WHATSAPP_GRAPH_URL` must be the Graph API base for the Meta API version enabled in your account, for example `https://graph.facebook.com/vXX.X`. `GITHUB_REPOSITORY` is `Chizumulu/UTD`. `GITHUB_TOKEN` must be a fine-grained token limited to this repository with **Contents: read and write** and **Pull requests: read and write** permissions. Add the same token as the GitHub Actions repository secret `SCORER_GITHUB_TOKEN`; the workflow uses it to commit the approved update and to open a PR if direct pushes are blocked.

The deployment URL will look like `https://utd-scorer-approval.<your-subdomain>.workers.dev`. Use its `/webhook` route as the Meta webhook callback URL and enter the same value set for `META_VERIFY_TOKEN` in Meta's webhook verification form. Subscribe the WhatsApp webhook to the `messages` field. The Worker validates Meta's `x-hub-signature-256` header and accepts button actions only from `WHATSAPP_ADMIN_WA_ID`.

## 2. Create the WhatsApp template

Create and get approval for a WhatsApp message template with:

- Four body text variables in this order: match and score, home scorers, away scorers, proposal ID.
- Three quick reply buttons, in this order: **Approve**, **Hold**, **Reject**.

Set the matching template name and language using the Worker secrets above. The Worker fills the quick reply payloads for each proposal. Meta requires approved templates for business initiated notifications. The recipient must be able to receive the business message.

## WhatsApp diagnostics

The protected diagnostic endpoint is separate from the scheduled match scan and never reads or changes `data.js`.

Set `WHATSAPP_BUSINESS_ACCOUNT_ID` to the WABA ID shown in Meta and set a long random `DIAGNOSTIC_TOKEN` secret:

```sh
npx wrangler secret put WHATSAPP_BUSINESS_ACCOUNT_ID
npx wrangler secret put DIAGNOSTIC_TOKEN
npx wrangler deploy
```

Call the endpoint with a bearer token. The first request checks the access token and phone number, then verifies the configured template name, language, four body variables, and quick reply order. It does not send a WhatsApp message:

```powershell
$secureToken = Read-Host "Diagnostic token" -AsSecureString
$pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secureToken)
try { $diagnosticToken = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer) }
finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer) }
$headers = @{ Authorization = "Bearer $diagnosticToken" }
$body = '{"sendTest":false}'
Invoke-RestMethod -Method Post -Uri 'https://<worker-host>/admin/diagnostics' -Headers $headers -ContentType 'application/json' -Body $body
```

To send an actual test template to the configured administrator number, explicitly set `sendTest` to `true`:

```powershell
$body = '{"sendTest":true}'
Invoke-RestMethod -Method Post -Uri 'https://<worker-host>/admin/diagnostics' -Headers $headers -ContentType 'application/json' -Body $body
```

The test message contains diagnostic text and inert button payloads, so clicking its buttons cannot approve a scorer proposal. Check results include HTTP status and Meta error code/subcode. A sanitized summary is written to Worker logs and the KV key `diagnostic:last` for seven days. Never share the diagnostic token.

## 3. Enable the GitHub workflow

Merge the workflow and scripts from this branch first. GitHub only runs `repository_dispatch` workflows once the workflow exists on the default branch.

Add the same fine-grained token as a repository Actions secret named `SCORER_GITHUB_TOKEN`. The workflow uses it to check out and push the approved change. Keep its access limited to this repository.

## Decisions and retries

- **Approve** commits a normal proposal after one approval. A proposal marked 확인 필요 requires approval on its original message and a second approval on the follow-up confirmation message. If a direct push is blocked, the workflow opens a PR for the required GitHub review.
- **Reject** records the rejection.
- **Hold** preserves the proposal for up to 14 days. Click Approve or Reject on that original WhatsApp message when ready.
- A team pair/date is deduplicated for 14 days to avoid repeated alerts. For a corrected API post after a decision, remove the `match:<key>` and `proposal:<id>` keys from the Worker KV namespace after reviewing the change.
- A protected `main` branch can reject the direct push when it requires a pull request, review, or status check. In that case the workflow creates a PR and leaves it open; it never bypasses those rules.
- If Actions fails to commit the data or open the fallback PR, inspect the run log. The action fails closed when the API teams do not uniquely match a fixture or the approved score conflicts with `data.js`.

## References

- [Meta WhatsApp interactive message templates](https://developers.facebook.com/docs/whatsapp/api/messages/message-templates/interactive-message-templates)
- [GitHub Actions events, including repository_dispatch](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows)


## League scorer evidence v2 (proposed; Worker redeploy required)

Only NRFA League One's WhatsApp scorer analysis and approval lifecycle change; FA Cup, lineup, own-site alerts and the existing 10-minute schedule stay separate. The first latest-40 page defines the only fixtures eligible for alerts; up to four extra bounded cursor pages are read for unresolved candidates, never as a historical notification sweep. Same fixture/date and same latest final score are evaluated snapshot by snapshot. Timed goals count once per exact player/team/minute; explicit untimed totals and scoped original text can corroborate counts. Unverified untimed duplication, source conflicts, missing scorers, contradictory teams, unverified penalties and unknown own-goal orientation are held. No positional team assignment, fuzzy name merging, or positional Korean translation. Text-only names are never given a team from score arithmetic. A Korean name is retained only when attached to that structured player. An unresolved league proposal is reject/hold-only, including a legacy proposal with no v2 evidence; do not bypass by double-confirming. Older explicitly approved dispatches remain compatible until Worker deployment; new v2 payloads are also validated in the writer.

Reject preserves the exact immutable proposal, timestamp, rejected scorer fingerprint and generic administrator rejection reason, not a ground-truth label. A newer time-qualified source must supply a materially changed and fully verified scorer list before a rejected fixture can reopen; original buttons stay invalid and a fresh proposal ID is generated. The canonical match pointer and legacy known keys are checked; ambiguous or missing state stops rather than recreating it. Recent rejected fingerprints and ancestor IDs are bounded (12), and old/identical data is suppressed. Meta delivery ambiguity is held for administrator review, not automatically resent. A pending proposal can be superseded only by newer evidence; a new version is never approved with an old button. Existing unversioned pending proposals require renewed source evidence before they can be approved. The 14-day KV TTL and eventual consistency remain: read-back checks and a per-isolate lock are best-effort, not distributed atomicity, exactly-once guarantees or indefinite rejection history. No KV migration, production state reset, Worker deployment, new secrets or configuration is performed by this PR. A separate deployment decision and actual production-state migration audit are required. No claim of model learning from rejection or of official scorer correctness without corroboration.

Actual source audit follow-up: the 29 November feed contains dated final source 670 and earlier date-less updates; those are now attached only as diagnostic evidence to a unique same-day dated final within six hours. Conflicting undated final records block approval. Normalize observed keycap/dash score formatting and isolated trailing `t` typo only when the exact team identity is otherwise proven. The `x4 OG` token is not an authoritative own-goal assignment: retain a provisional regular count only when an earlier linked source has at least four corresponding normal rows, and keep all approval gates closed. Explicit player affiliation or a beneficiary field is required before crediting an own goal. No official truth claim.


## KV migration preflight (M-1–M-8; Draft only)

Do not delete old match/proposal keys to reopen a rejected game. Do not deploy yet. The new runtime inventories bounded match/proposal/history keys using native KV bulk reads, then compares normalized fixture identity from the actual old proposal body, not merely currently observed aliases. It fails closed for orphaned, ambiguous, conflicting, missing or malformed records. Existing proposal IDs and original rejected records are preserved. A legacy pending or held proposal with the same verified original source can be replaced by a fresh ID (hold state retained); older approvals and dispatches are never replayed automatically. A compact non-expiring, season/date-scoped `league-history:` record captures known prior IDs and scorer fingerprints. New reservations precede delivery; independent immutable `league-delivery:`, `league-decision:`, `league-dispatch:` and `league-dispatch-result:` keys distinguish acknowledged effects from interrupted writes. Missing delivery/result markers, failed readbacks and unresolved state hold the fixture; no automatic rollback/retry after possible external delivery. Old 14-day proposal keys are still subject to expiry. History for records already expired or not encountered before expiry cannot be recovered. Retention of the compact markers is intentional; review namespace usage and establish a separately authorized archival policy before deployment.

Preflight is a local CLI only, never a CI production call or Worker endpoint. Use a Cloudflare token restricted to Workers KV Storage Read and the intended account/namespace. Set `KV_PREFLIGHT_ACCOUNT_ID`, `KV_PREFLIGHT_NAMESPACE_ID`, `KV_PREFLIGHT_READ_TOKEN` locally without committing credentials; run `node automation/scorer-approval/league-kv-preflight.mjs --live-read-only`. It makes only GET requests to Cloudflare API, never follows redirects, never prints raw records or token, and compares two complete bounded reads (400 keys maximum; fail closed above the limit). Alternatively run `node automation/scorer-approval/league-kv-preflight.mjs --snapshot path-to-local-private-snapshot.json` on a local export with schema 1 and entries of `{key,value,expiration?}` (up to 1500 entries); do not commit the export. CI only tests mocked GET/synthetic snapshots. Report is aggregate-only, always `deploymentAllowed:false`; stable repeated reads are not an atomic snapshot. `legacyUnarchived` identifies records needing a separately authorized preservation step before expiry; this tool does not do that step. Nonzero exit on missing/unstable/corrupt/oversized inventory or blockers.

Rollback: a v1 binary cannot enforce the v2 durable markers or strict approvals. The read-only report rejects direct v1 rollback once any v2 state or marker exists. Before any rollout, secure a private read-only backup of actual legacy keys/values/expiry, reconcile every unresolved or expiring record and externally delivered/dispatching proposal, and decide on a compatible forward fix or supervised recovery. Never restore a stale snapshot over a live namespace or restart old Worker code blindly. The tests exercise old-format proposals generated by the actual pre-change source, fault injection around every publication step, ambiguous remote effects, same-isolate and independent-isolate mocks. Two deliberately stale mock regions can still both send: Cloudflare KV is eventually consistent and cannot enforce distributed compare-and-swap. A separately reviewed atomic coordination design and production preflight are deployment blockers; no environment, Worker configuration, or production namespace change in this PR. There is no exactly-once guarantee and no actual production migration or rollback performed.

Compatibility guard: a legacy reject/hold click now archives the fixture before mutating its TTL-limited proposal even if no scheduled scan has occurred. The actual old callback is replayed in a VM to demonstrate why downgrading after v2 activation is unsafe (mock dispatch only). The actual old and new GitHub data writers are compared on an isolated temporary fixture; legacy approved payloads remain byte-compatible, while v2 league payloads require state approved and strict evidence. No real data.js edits occur in CI tests.


## C-7/C-8: recorded correction receipt and identity safeguards (Draft)

A successful repository_dispatch is acceptance, not a published correction. The scorer workflow now includes the proposal UUID and a remote-main ancestry check in its existing publication receipt. `committed_to_main` is Git publication only, not Pages deployment; a recovery branch is `recovery_pr_pending`. Other workflows retain the existing receipt shape. Do not send a WhatsApp message claiming a completed update solely on dispatch acceptance or Actions success. A verified receipt-to-Worker notification channel, authentication, duplicate suppression, delivery recovery and WhatsApp conversation/template eligibility still require separate implementation and tests. No extra production secrets/settings are provisioned here.

TONNY MSUKWA and TONY MSUKWA are spelling candidates, not proven identical by the available screenshot or repository. Do not create a production alias or infer identity by edit distance. Only a verified explicit alias may link them; regression tests cover distinct and explicitly linked spellings. No data.js or player directory mutation.


## Existing main evidence and correction behavior (retained for integration review)

## Focused league scorer and reject reanalysis (Draft)
NRFA League One only. Existing Worker, APPROVALS binding, match:/proposal: keys, signing, template and 14-day TTL retained. No Durable Objects, SQLite, bulk migration or production settings. Ordinary scan uses latest final score, exact team/player/minute identity and scoped raw list; historical date-less rows attach only with a unique same-day dated anchor. Ambiguous own goals and conflicts are explicitly provisional or blocked. No fuzzy names or positional translation. On reject, immediately refetch up to five API pages and compare a different evidence path: each historical final raw list and explicitly scoped events separately. Verified materially changed result can open a new UUID; disputed earlier corroborated alternative can be shown as provisional only if the previous count discrepancy improves. Equal-ranked contradictory alternatives are not selected. Rejected fingerprints suppress identical results; maximum two immediate analyses across a chain, then watch new verified source evidence in the existing cron. No improved candidate sends one text status in the user-opened WhatsApp conversation, no new active buttons. Old buttons remain invalid. Existing legacy pending league approvals require renewed evidence before approval; reject remains usable. Existing already-recorded fixture gate is retained. Cup/lineup/forfeit routes remain separate. Source conflict is not ground truth. Exact observed legacy key lookup is bounded to currently observed source rows; unseen historical aliases and already expired records cannot be recovered, and KV eventual consistency means distributed duplicate prevention is best-effort, not atomic. No extra infrastructure is introduced. Audit compares old/new score discrepancy and exact scorer match against available repository records (not official ground truth). All send/dispatch tests use mocks; live API audit is GET-only. Do not deploy or merge without review.

Repeated earlier same-score structured lists may support a *provisional* full candidate when at least two distinct source IDs have identical explicitly team-scoped event lists, no own-goal ambiguity or mixed timed/untimed events, and better score reconciliation. Repeated API updates are not independent ground truth; this candidate always stays approval-blocked and is marked provisional. No new data is required for this reanalysis.

Phase 2: same source historical data.js is parsed as literal text, never executed. Prior dates only, no target or future fixture records for affiliation. Raw full lists can recover provisional scorer candidates from exact prior club history, same-fixture earlier event affiliation, or an unambiguous clean sheet; missing separators after explicit xN and uniquely known adjacent names supported. No team allocation by list order, no fuzzy name matching, no promotion to approval merely because total matches. Explicit repository aliases are used for prior identity and separately measured audit metrics. Earlier partial subsets no longer automatically conflict with a complete final; contradictory names/counts still block. The audit replays pinned phase 1 and phase 2 on the same API input; repository reference is not official truth.

Phase 3: when a complete scoped raw list contains real named scorers but only some have prior exact team affiliation, a bounded unique remaining-score assignment is permitted as a provisional candidate only. Require independent affiliation for at least one name, exactly one assignment, no conflicting third club, no invented name, no promotion to approval. Existing exact aliases may split adjacent known names. Raw-only older incomplete subsets may corroborate a later full result; contradictory/unmapped names still block. Prior valid historical side records survive missing opposite-side lists. Audit compares phase 2 on the identical API sample and separately measures rejecting the current result.

Phase 4: the strict raw parser also recognizes a missing comma immediately after explicit goal counts, but only independently team-scoped same-final event evidence may verify the full list. A complete-score rejected list may be reconsidered when two distinct dated same-fixture raw+structured corroborations support one alternative; it remains provisional. Registered aliases also suppress equivalent rejected results. Ambiguous OG cases expose observed chronological scores without inventing an own-goal player or beneficiary. Audit separates exact repository forfeit score/date/team matches with no scorer evidence from contradictory forfeit/scorer records, and compares phase 3 and 4 on identical input. No change to forfeit handling or storage infrastructure.

Phase 5: prioritize the latest dated final result roundup or scoped correction (typed result, explicit heading, or multiple scoped dated completed match rows). A self-contained final raw list and scoped structured events can override earlier inconsistent observations without unioning goals. If incomplete, earlier fixture observations and prior dated exact affiliations serve only as corroboration; final raw recovery may verify only all independently scoped names, exact counts, no conflicting warning, no score-only or inferred sides. Rejection may reconsider earlier independently corroborated alternatives as provisional. League scorer forfeit path temporarily required match-specific explicit evidence in phase 5; see the subsequent policy adjustment below. Audit includes user-confirmed normal Vision S–Euthini 2026-11-28, despite existing repository forfeit flag; repository data remains unchanged and recorded conflicts are logged, not automatically rewritten. Same-input phase 4/5 comparisons use corrected denominator.

Phase 5 policy adjustment (user instruction): restore 3:0/0:3 with no named or other goal evidence as a league forfeit approval candidate even without explicit wording. Keep existing approval/confirmation flow, empty scorer list and no automatic dispatch. Prior linked scorer evidence or unresolved data conflicts prevent forfeit classification. Scope explicit annotations to the fixture. Already recorded results are not automatically revised by this scan, including existing forfeit flags; user-confirmed Vision S correction and general existing-result reconciliation are deferred. Shared cup and other automation unchanged.


The focused lifecycle now routes through canonical KV safety checks. Old pointer/button assumptions are exercised by the retained main regression suite and may require adaptation. The earlier statement that recorded corrections are deferred is historical and superseded by C-series changes. No operational rollout is authorized.


## D-series isolated publication and correction verification

D-1 replays the API-audited Chilumba source 670 shape, including the original fixture UUID, 3:0 score and Tony Msukwa (2), Waliko Mhango (1). The timestamp is rebased only for the 48-hour test clock. Actual signed Worker callbacks, 20 concurrent confirmations, exactly one mocked dispatch and the real writer on temporary data.js are checked, with unrelated fixture preservation and repeat idempotence. Real spelling and explicitly registered synthetic alias cases are distinct; no production alias is established by this test.

D-2 includes a minimal scorer-run correlation artifact for successful/failed runs and a draft-only notice planner/transport contract. A trusted future caller must verify the run, attempt, proposal and receipt via authenticated GitHub reads, and remote main ancestry or the actual open recovery PR. Main commit is not Pages deployment. Failures do not prove that data was unchanged. The module has no configured transport, no production route, no KV adapter, and no credential access; it only calls explicitly supplied mock/test adapters. The future adapter must enforce a verified inbound WhatsApp conversation window or approved template, authenticated evidence and atomic durable reservation. Any ambiguous delivery remains held. Production notification activation is blocked pending separate review.

D-3 prevents the isolated SQLite coordinator from approving a recorded correction before it supports the independently revalidated two-step protocol; 100 concurrent mixed clicks must not dispatch. This is a fail-closed guard, not a production coordinator migration or completed two-step DO implementation. The legacy production Worker is not fenced by this local code. D-4 retains the exact source spelling absent verified alias evidence. D-5 runs existing parallel suites including the new local tests. No operational rollout, production KV access, settings change, site data change or Worker deploy.


## D-2-2 to D-5-2 isolated integration

The fenced transition coordinator now reserves one confirmation message, waits for its authenticated delivery observation, and accepts a separately HMAC-authenticated, nonce/epoch/UUID-bound fresh revalidation (maximum 60 seconds old) only on the signed confirm button. It rebuilds the exact candidate from supplied bounded source rows and saved data.js, requires a unique fixture and identical baseline/fingerprint, then reserves one GitHub outbox entry in SQLite. Concurrent requests, stale proof, changed baseline, outage and ambiguous dispatch are held. The proof provider is still local/trusted; actual authenticated API collection, global Worker binding, Cloudflare cutover and production reconciliation are not enabled. The original basic DO pilot remains fail-closed for corrections.

The publication tracking adapter reads the exact run attempt and artifacts from an injected authenticated read-only provider, checks SHA-256 of the bytes at the receipt commit and remote-main ancestry or recovery PR before invoking the notice contract. No default provider, actual network transport, production route, or live WhatsApp configuration is added. The existing publication monitor remains unchanged. A trusted real provider, public Pages manifest verification, atomic durable notice outbox and authorized transport must be separately integrated before use.

D-4-2 repository review: the stored Chilumba match and player directory use TONNY MSUKWA; the actual source 670 audit supplies Tony Msukwa. No verified stable shared player ID or explicit alias was established by these inputs. Keep spellings distinct; do not mutate nameAliases, playerDirectory, data.js or historical totals. Prior D-1 tests cover both the unlinked spelling and explicitly registered synthetic alias with unrelated records preserved. D-5-2 reuses the existing parallel CI and local transition pilot. No production change is authorized.


## D-4 revised operator identity policy

Operator explicitly accepts TONY MSUKWA = TONNY MSUKWA for Chilumba Barracks. Canonical output uses the existing TONNY MSUKWA directory spelling, preserving Korean name and existing totals. This supersedes the prior D-4 decision for this club. The raw API name and evidence fingerprint remain unchanged; contextual matching is applied only to verified league output and recorded-result comparison. Outside this club there is no global TONY alias. For other names, permit a single first-name edit with exact surname or reversed two-token name only against one unique same-club stored/prior scorer, no exact registered distinct name, no competing incoming name or cross-club history. Own goals and ambiguous cases keep original names. Two-character changes require additional evidence and are not automatically merged here. No production data.js, directory, CSS or alert code change.


## D-2-3 / D-3-3 disabled integration

The Node GitHub CLI provider is an explicit, read-only implementation of the publication tracker interface. It validates run/attempt correlation, receipt size, exact data.js bytes, main ancestry, recovery PR repository and exact Pages manifest plus public asset hash. A later deployment is not proof of the original fixture; it never produces an exact Pages success. No authenticated live call was made by this commit. The local SQLite ledger persists notice reservations across handles and restart, retains ambiguous delivery, and uses an atomic insert; it is not a deployed distributed DO store. Test-only send functions simulate WhatsApp, with no default transport or real delivery.

The bounded correction collector implements GET-only API paging and main data.js reads, recomputes baseline and fingerprint, binds proof to proposal/epoch/nonce and signs it. Freshness is measured from start of reads, and the 60-second boundary is tested. A dependency-injected local bridge connects collection and the confirmation adapter; no automatic fallback. The exported production bridge is hard-disabled regardless of environment, with no new route, cron, configuration, secret, or deploy. Actual trusted credentialed provider and global DO routing/ownership cutover remain to be reviewed. Existing production Worker paths are unchanged.
