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
