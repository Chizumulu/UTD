# Editorial Engine 3.5.1 publication recovery

## Incident baseline

Production run [47118611513](https://github.com/Chizumulu/UTD/actions/runs/47118611513) recorded eight requests, zero staged copies and zero public changes. Checkpoint 385 retained the queue. Its pre-pass queue had 1 correction and 11 independent audits. The post-pass snapshot moved items between stages. It includes three repair tasks and ten audit or re-audit tasks.

| Article | Calls and results |
| --- | --- |
| Chizumulu vs Lube Masters | Groq and Gemini Lite returned a targeted repair that was still below the length requirement. Gemini returned HTTP 503. |
| Video gXAbTbQmExE | Gemini Lite marked factual claims as style on two units. The deterministic verifier rejected those verdicts. The Cloudflare repair returned an invalid targeted edit. |
| Mmbelwa schedule roundup | Gemini Lite drafted below the length range. Cloudflare audit identified two conflicts and one missing required fact. Gemini Lite completed one repair batch. That batch did not produce an independently approved copy. |

## Patch

- Compact Gemini audit schema places the verdict rules once. The verifier still requires every unit ID exactly once, validates citations and rejects factual discrepancies. The request continues to reserve the full UTF-8 upper bound and full output limit. No quota increase.
- Durable reservation and request CAS run before generation. A successful provider response with complete and consistent measured usage can settle against those counts. Invalid or incomplete responses and uncertain delivery keep the reservation. Vendor limits and the 80% guard continue to apply.
- First audits get deterministic checks for known factual conflicts, leaked editorial instructions and known drafts outside the length range. The editor can remove an explicit instruction when paragraph retention and quality checks still pass. Otherwise it queues a bounded targeted repair. The original remains in the checkpoint. An independent audit and deterministic recheck still gate publication.
- The existing audit and repair queue has priority, with already-written club work first. In a pass with several existing jobs, each job can spend at most two calls. Under-length repairs receive the remaining character deficit and expanded but bounded output allowance.
- The Cloudflare keyed schema and other provider upper bounds remain conservative. Further reductions require provider tokenization or a reproducibly smaller prompt.

## External scheduler and canary

The existing cron-job.org preflight already serializes dispatch checks and verifies production cycle completion through Actions. Review [the external schedule setup](chiteko-editorial-3.5-recovery.md#external-schedule-setup-after-approval). After owner approval, use a repository-scoped fine-grained token with Actions write in the cron service's private headers, configure the documented POST on a ten-minute interval, and set CHITEKO_EXTERNAL_TICK_ENABLED=true. Verify one successful preflight and one successful full production job. Monitor reported completion separately from HTTP 2xx. Keep the existing GitHub schedule as fallback. Roll back by disabling the external job and clearing its opt-in variable.

For a club-result canary, require separate owner approval to set CHITEKO_EDITORIAL_CLUB_RESULT_CANARY=true. Check one independently audited, deterministic-approved article in the actual public feed and report the queue movement. The patch does not require any operational configuration changes for ordinary production runs.
