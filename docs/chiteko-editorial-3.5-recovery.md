# Editorial 3.5 recovery checkpoint

## Comparison baseline

Main b4babe99bf6a831cb4ddf12e7f3a650160079675, production run [96](https://github.com/Chizumulu/UTD/actions/runs/47070123402), private checkpoint sequence 365, public feed blob e3e6c4b2117c9b3c359023ee40ffdd8957c2f59c.

At 2026-12-03 08:50 UTC the queue contained 22 writing, 10 independent audit and 1 correction job. Of 33 unfinished jobs, 30 had a recorded enqueue timestamp. Their p50/p95 ages were 247.5/817.0 minutes. The feed contained 34 distinct article IDs across the active list (18) and archive (34). One existing native edition matched the Korean public copy. This workflow-run invocation staged zero articles. Schedule health was delayed. The Groq reservation and reported total were 5918 and 1366 tokens. Cloudflare's were 2667 and 515.

## Rollout controls

All switches below default off. Changing production variables requires owner approval. Set an individual variable to the string `true` only in the approved environment. Clear it to roll back on the next invocation. The existing rollback switch takes precedence over all editorial publication.

- CHITEKO_EDITORIAL_BASELINE_FIRST prioritizes a changed public projection over editorial work until the normal public receipt is obtained. Editorial processing can resume on the next full scan.
- CHITEKO_EDITORIAL_CLUB_RESULT_CANARY limits native processing to club result entries, including already queued eligible work. Other existing tasks remain in the checkpoint.
- CHITEKO_EDITORIAL_MEASURED_USAGE charges completed requests with a consistent input/output/total breakdown against the local ledger. Missing or contradictory usage, uncertain delivery, and overruns keep the conservative reservation. Existing reservations are never recomputed.

Inspect chiteko-free-limit-health on trusted runs. Renew the existing CHITEKO_EDITORIAL_FREE_LIMITS only after checking the actual account's free status, exclusive usage, model ID, and limits. The existing parser accepts a future expiresAt no more than 30 days away. It now warns within seven days. For Gemini Lite, both project and model eligibility matter. Keep credentials out of logs and PRs.

## External schedule setup after approval

Use a free cron-job.org job every ten minutes. Compared with a separate Cloudflare Cron Worker, this route adds no Worker deployment, KV namespace or provider-side code. A separate Worker could keep the credential in a Worker secret but would require another account deployment and maintenance.

Enable the repository variable CHITEKO_EXTERNAL_TICK_ENABLED only after approval. Use a fine-grained GitHub token restricted to this repository with Actions write and a short, recorded expiry. Configure HTTP POST to https://api.github.com/repos/Chizumulu/UTD/actions/workflows/chiteko-external-tick.yml/dispatches with a JSON body `{"ref":"main"}`. In the scheduler's private header settings set Authorization to Bearer followed by the token, Content-Type to application/json and Accept to application/vnd.github+json. Enable failure notifications and automatic deactivation on repeated failure. Check the token expiry separately before renewal. Treat an accepted POST as a request only. Verify the production run and its durable publication step in Actions. Disable the external job and clear the variable to roll back. The original GitHub schedule remains available.

The preflight serializes overlapping ticks, checks pending and active production runs, and suppresses a recent dispatch. A GitHub schedule can still arrive between check and dispatch. Production concurrency, receipt validation and checkpoint CAS remain authoritative in this race. No job is forcibly cancelled.

CHITEKO_EDITORIAL_RECOVERY_SCHEDULING gives existing audits and corrections priority, retaining a slot for a writer waiting at least one day. Together with baseline-first it permits one short rescan after a zero-call pass. Measured accounting also uses Pacific calendar dates for Gemini daily request counts. The 80% ceilings apply separately to the model and shared limit.

Offline replay of private checkpoint 365 validated all 35 ledger entries, 34 stored jobs, 13 preserved original drafts, and all 34 reproducible canonical plan keys. The checkpoint digest remained identical. The fixture contains private material and is deliberately kept out of the repository. At baseline the stored original audit issues included five factual claims mislabeled as style, three unsupported forfeit details, three leaked editorial instructions, one fixture-status conflict and one deterministic conflict. These are issue counts, not article counts.
