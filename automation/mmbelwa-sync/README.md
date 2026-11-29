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
