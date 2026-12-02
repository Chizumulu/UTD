# CHITEKO NEWS Editorial Engine 3.1

The 3.0 writer returned fact references which the code expanded to stock sentences. Its free-form sample was comparison-only. The 3.1 writer returns a complete Korean headline, subtitle and article. The accepted fields are the fields delivered to the existing news and weekly report readers.

## Publication

Groq writes by default. Gemini audits each headline, subtitle and sentence against the fixture, standings, scorer, timing and competition evidence. Local checks reject invalid text, missing citations and conflicting numeric claims. Cloudflare's [GLM-4.7-Flash](https://developers.cloudflare.com/workers-ai/models/glm-4.7-flash/) uses an independent model family and can write when Groq is unavailable and can replace the text of specifically rejected sentences. A different provider from both the writer and any repairer audits the corrected article again. Approval preserves the submitted prose byte-for-byte at the field level and keeps its paragraph structure. The private record retains the initial draft, edited draft when present, verdict, text digests and preservation measurements.

An ordinary successful article uses two requests. An article needing targeted correction can use four. A saturated provider can defer the unfinished verification to a later scan. All three providers share the existing confirmed free limits and durable reservations. Final rejection retains the deterministic publication. Existing article IDs, first publication receipts, and revision history carry through every successful revision.

## Review and rollout

Keep `CHITEKO_EDITORIAL_NATIVE_ENABLED` disabled during the model migration. Old Qwen Cloudflare proof entries and comparisons involving the retired model do not qualify. Register the updated limits from the 3.0 provider setup and complete the native review before enabling publication.

1. Register the free-plan secrets and account limits documented in [Editorial 3.0](editorial-3.md). Use all three approved providers for the default role plan. At least two currently eligible accounts are required for an independent check.
2. From the production workflow on main, select the `native` edition and run each comparison case. Cases cover match results, previews, standings, cups, reports and sparse evidence. If a case yields with an unfinished phase, run the same case again after the account window clears. Failed cases can be rerun after a one-minute cooldown with the same evidence. The workflow emits a digest after all six accepted cases. Review the unmodified drafts, any corrected sentences and the source evidence in the private checkpoint.
3. Set `CHITEKO_EDITORIAL_NATIVE_REVIEW` to that reviewed digest and set `CHITEKO_EDITORIAL_NATIVE_ENABLED=true`. The existing schedule handles both new entries and historical revisions. The legacy benchmark and writer remain available under the previous feature settings.
4. For a read-only inventory, run `node scripts/chiteko-native-rewrite-plan.mjs /path/to/checkpoint.json` with an authorized checkpoint export. The report lists every active and archived article, its eligibility, before and current Korean body lengths, and any source exception. The major article short-rate uses the applicable major-article ranges and a 1,200-character reporting threshold.
5. Set `CHITEKO_EDITORIAL_ROLLBACK=true` to restore the retained fallback text for existing hybrid revisions through the normal publication cycle.

Mock runs establish publication, correction, quota and preservation behavior. Live model quality and the major article short-rate target are evaluated after real credentials and review are available.

The result benchmark keeps the same fixture when the grounding policy changes and refreshes its evidence from the registered snapshot. Prior failures remain recorded in the private checkpoint. The benchmark uses the production quota ledger and writes no article to the public feed. Native attempt events report provider HTTP status, elapsed milliseconds and a fixed diagnostic code without error messages or credentials. The checkpoint retains the independent audit, re-audit and locally detected issues. For forfeits, the writer can use the registered administrative score, previous played meetings and qualified promotion-model results. A scheduled kick-off supplies no evidence of the decision time, cause or whether play took place.
