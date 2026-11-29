# Mmbelwa Cup discovery (phase 1, read-only)

Reads existing mmbelwaCup entry and team aliases from data.js. Scans the latest 40 Structured API items every 10 minutes when the existing UTD_HEALTH_MONITOR_ENABLED variable is true, or manually. GitHub scheduled runs can be delayed. Uses explicit Mmbelwa Cup evidence, rejects conflicting league/FA Cup markers, and holds unknown codes and teams. Reports candidate rows and announcement-only posts in Actions logs and a seven-day artifact. Deduplicates identical rows within a scan only.

No production writes, alerts, PRs, Worker changes, fabricated fixtures, or automatic activation even if rounds become populated. This is discovery, not a fixture update engine. Real API code, round format, date/time and venue semantics, and official draw must be verified before a later write-enabled implementation. API coverage is limited to the latest 40 items; image-only draws or items without explicit extracted cup evidence may be missed. No cross-run alert deduplication is needed because this phase sends no notifications.

Tests use synthetic input only; production team registry is read-only. Existing FA Cup implementation is unchanged.

## Phase 2-B: strict read-only matching

`node automation/mmbelwa-sync/strict-run.mjs [captured-api.json]` prints diagnostics to stdout. Without a file it reads the latest 40 API items. This separate CLI is not automatically invoked by the existing discovery schedule. Neither CLI can publish fixture changes or notifications.

- 47 stable internal IDs (not verified API IDs), exact normalized full names, and 15 roster aliases. IDs are explicitly stored and must survive renames. Proposed abbreviations such as AirSport, Mzuzu T Rangers, Kazomba HK and Chipohlambo Utd are not automatically accepted until verified. No fuzzy matching or reuse of FA Cup name shortcuts.
- Strict competition gate, explicit known round, unique pair in existing bracket, and winner dependencies derived only from stored results. The inferred play-off R1 remains held. 41 distinct teams appear in the registered draw; the 47-name roster is not an assertion of entry.
- Score orientation follows bracket order, not physical home/away. Numeric 3:0 and 0:3 are ordinary score candidates even without scorers. A final draw without verified penalties has no winner. No automatic forfeit classification. Contradictory snapshots or stored scores are held; identical snapshots deduplicate within a scan.
- Only Chizumulu fixtures are marked eligible for later player-data processing. No scorer or lineup payload is copied or stored by this phase. No production writes, approval dispatch, alerts, Worker edits, or changes to league/FA Cup.
- All matches remain `writeAllowed: false` and `requiresSchemaVerification: true`. Provisional cup-code names and round/date/penalty representations are not verified live API contracts. Schedule validation, persistent deduplication, protected writes, player mapping and advancement publication are future phases.
- Validation: `node --test automation/mmbelwa-sync/discover.test.mjs automation/mmbelwa-sync/strict-match.test.mjs`. Synthetic tests exercise all 1,081 team pairs, 29 fixture IDs and 17 winner references.

## Phase 2-C: schedule and score proposal engine (dry-run)

`node automation/mmbelwa-sync/plan-run.mjs [captured-api.json]` emits proposed changes, before-values, held reasons, and a cloned cup preview to stdout. It does not change the input, data.js, winner-slot names, git, Workers, or notifications. No --apply option. The existing scheduled Discovery still calls only its original CLI.

- Date contract is provisional: ISO or day-first full date (optional accurate weekday), December 5–31 of cup.year. December 5–6 is the announced event; dates outside the diagnostic window are held pending evidence. Times are local Malawi (UTC+2), 24-hour or explicit AM/PM; unknown or malformed values are held.
- A valid date is required for each proposal, including final results. Scheduled matches must be future; final results must not precede a known kickoff. No physical home/away inference or changes to manual venue translations/classifications.
- Existing values are not replaced except a future schedule field with exactly one matching, field-specific structured change notice, correct team pair and old/new values, explicit rescheduling text, and timezone-qualified publication timestamp within 48 hours. Legacy notices without field are date-only. Contradictory notices, sources, and scores fail closed. These are synthetic, provisional notice contracts, not verified live API schemas.
- Normal final 3:0 and 0:3 require no scorers; no automatic forfeit inference. Explicit special-result records and existing manual special states stay untouched. Draws can be previewed without penalties, winner remains unknown; a later valid shootout can fill an empty pso if the stored score agrees. Existing scores, final schedule, and manual venue metadata are protected.
- All 19 Round 1 matches can be processed in one synthetic post. Player data remains scope-only for Chizumulu matches, no scorer or lineup is stored. No advancement publication; 2-D remains separate. Duplicates are scan-local, not persistent.
- Every proposal is write-disabled and schema-verification-gated. Actual API match/notice/penalty semantics remain unverified; dry-run output is not a production write authorization.

## Phase 2-D: winner-slot advancement preview

`node automation/mmbelwa-sync/advancement-run.mjs [captured-api.json]` combines 2-C result proposals with a cloned bracket preview and per-link status, before-values, held reasons and winner-slot changes. No file writes, production advancement, notifications, Worker changes or --apply. The existing scheduled discovery CLI is unchanged.

- Follow only registered winner references. Current draw: 29 fixture IDs, 17 links (one inferred playoff link and sixteen Round 2 slots). Never invent missing Round 2 game 7 or future ties. Reject missing/backward/cyclic references, duplicate IDs and a winner feeding multiple slots.
- Resolve in topological round order. Use exact roster IDs and English/Korean names; leave unconfirmed draws, partial scores, invalid penalties, live and special states pending. No forfeit inference. The inferred playoff R1 cannot supply a winner until separately confirmed; the provisional stored drawConfirmed flag is tested only in synthetic fixtures and is not set on production data. Incoming playoff results remain held.
- Only blank or exact feeder-derived placeholder text can be replaced in the cloned preview. Existing confirmed participants, translations, scored targets and special states are protected. Conflicts block both target slots; unresolved upstream winners cannot advance further. Repeat previews are idempotent.
- Same-scan downstream API results still require participants verified from the original stored bracket; newly proposed winners never authorize additional results in that scan. Existing scored targets with unresolved labels are held for review, not retroactively relabeled. Cross-scan persistence/publication remains a future phase.
- All outputs remain writeAllowed:false and requiresSchemaVerification:true. Real Mmbelwa API contracts are still unverified. Synthetic tests cover all 17 links in 68 regular/penalty winner cases, the 19-match batch, and a synthetic longer dependency chain; no synthetic link is added to the live draw.
