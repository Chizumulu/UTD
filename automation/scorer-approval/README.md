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


## Focused league scorer and reject reanalysis (Draft)
NRFA League One only. Existing Worker, APPROVALS binding, match:/proposal: keys, signing, template and 14-day TTL retained. No Durable Objects, SQLite, bulk migration or production settings. Ordinary scan uses latest final score, exact team/player/minute identity and scoped raw list; historical date-less rows attach only with a unique same-day dated anchor. Ambiguous own goals and conflicts are explicitly provisional or blocked. No fuzzy names or positional translation. On reject, immediately refetch up to five API pages and compare a different evidence path: each historical final raw list and explicitly scoped events separately. Verified materially changed result can open a new UUID; disputed earlier corroborated alternative can be shown as provisional only if the previous count discrepancy improves. Equal-ranked contradictory alternatives are not selected. Rejected fingerprints suppress identical results; maximum two immediate analyses across a chain, then watch new verified source evidence in the existing cron. No improved candidate sends one text status in the user-opened WhatsApp conversation, no new active buttons. Old buttons remain invalid. Existing legacy pending league approvals require renewed evidence before approval; reject remains usable. Existing already-recorded fixture gate is retained. Cup/lineup/forfeit routes remain separate. Source conflict is not ground truth. Exact observed legacy key lookup is bounded to currently observed source rows; unseen historical aliases and already expired records cannot be recovered, and KV eventual consistency means distributed duplicate prevention is best-effort, not atomic. No extra infrastructure is introduced. Audit compares old/new score discrepancy and exact scorer match against available repository records (not official ground truth). All send/dispatch tests use mocks; live API audit is GET-only. Do not deploy or merge without review.

Repeated earlier same-score structured lists may support a *provisional* full candidate when at least two distinct source IDs have identical explicitly team-scoped event lists, no own-goal ambiguity or mixed timed/untimed events, and better score reconciliation. Repeated API updates are not independent ground truth; this candidate always stays approval-blocked and is marked provisional. No new data is required for this reanalysis.

Phase 2: same source historical data.js is parsed as literal text, never executed. Prior dates only, no target or future fixture records for affiliation. Raw full lists can recover provisional scorer candidates from exact prior club history, same-fixture earlier event affiliation, or an unambiguous clean sheet; missing separators after explicit xN and uniquely known adjacent names supported. No team allocation by list order, no fuzzy name matching, no promotion to approval merely because total matches. Explicit repository aliases are used for prior identity and separately measured audit metrics. Earlier partial subsets no longer automatically conflict with a complete final; contradictory names/counts still block. The audit replays pinned phase 1 and phase 2 on the same API input; repository reference is not official truth.

Phase 3: when a complete scoped raw list contains real named scorers but only some have prior exact team affiliation, a bounded unique remaining-score assignment is permitted as a provisional candidate only. Require independent affiliation for at least one name, exactly one assignment, no conflicting third club, no invented name, no promotion to approval. Existing exact aliases may split adjacent known names. Raw-only older incomplete subsets may corroborate a later full result; contradictory/unmapped names still block. Prior valid historical side records survive missing opposite-side lists. Audit compares phase 2 on the identical API sample and separately measures rejecting the current result.

Phase 4: the strict raw parser also recognizes a missing comma immediately after explicit goal counts, but only independently team-scoped same-final event evidence may verify the full list. A complete-score rejected list may be reconsidered when two distinct dated same-fixture raw+structured corroborations support one alternative; it remains provisional. Registered aliases also suppress equivalent rejected results. Ambiguous OG cases expose observed chronological scores without inventing an own-goal player or beneficiary. Audit separates exact repository forfeit score/date/team matches with no scorer evidence from contradictory forfeit/scorer records, and compares phase 3 and 4 on identical input. No change to forfeit handling or storage infrastructure.

Phase 5: prioritize the latest dated final result roundup or scoped correction (typed result, explicit heading, or multiple scoped dated completed match rows). A self-contained final raw list and scoped structured events can override earlier inconsistent observations without unioning goals. If incomplete, earlier fixture observations and prior dated exact affiliations serve only as corroboration; final raw recovery may verify only all independently scoped names, exact counts, no conflicting warning, no score-only or inferred sides. Rejection may reconsider earlier independently corroborated alternatives as provisional. League scorer forfeit path temporarily required match-specific explicit evidence in phase 5; see the subsequent policy adjustment below. Audit includes user-confirmed normal Vision S–Euthini 2026-11-28, despite existing repository forfeit flag; repository data remains unchanged and recorded conflicts are logged, not automatically rewritten. Same-input phase 4/5 comparisons use corrected denominator.

Phase 5 policy adjustment (user instruction): restore 3:0/0:3 with no named or other goal evidence as a league forfeit approval candidate even without explicit wording. Keep existing approval/confirmation flow, empty scorer list and no automatic dispatch. Prior linked scorer evidence or unresolved data conflicts prevent forfeit classification. Scope explicit annotations to the fixture. Already recorded results are not automatically revised by this scan, including existing forfeit flags; user-confirmed Vision S correction and general existing-result reconciliation are deferred. Shared cup and other automation unchanged.
