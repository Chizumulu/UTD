# Editorial Engine 3.2 reliability

The native writer and evidence model remain in place. Publication requires the existing enable flag and a reviewed 3.2 digest covering the six independently accepted cases. Prior 3.1 digests cannot activate this release.

## Provider recovery

- Gemini 503 meant provider capacity or unavailability in the recorded attempts. A deadline with no HTTP headers is a client-side deadline, and its upstream cause cannot be determined from the run logs. Cloudflare HTTP 200 with parseable JSON failed the audit verdict contract, distinct from both transport failure and factual rejection.
- Calls distinguish response headers from completion time. Request deadlines are Groq 25 s, Gemini Flash 60 s, Gemini Flash-Lite 25 s, and Cloudflare 55 s. These are trial deadlines, not provider availability promises.
- A retryable call backs off for 2, 4, then 8 minutes or the larger provider delay. HTTP Retry-After and Google RetryInfo are honored. At most three requests per model per phase, twelve per case, and a two-day case lifetime apply. Provider shortages defer a case while a viable route remains. Explicit factual rejection enters targeted repair. Final failures retain the rules-based copy.
- Cloudflare accepts a complete fenced JSON object as a transport correction. Prose and duplicate keys fail. No key, reference, or verdict is inferred. The original audit schema and deterministic fact checks apply after decoding.

## Free plan and benchmark

Gemini 3.5 Flash-Lite uses the same API key and confirmed free exclusive project as Gemini 3.8 Flash. The user-reviewed Lite ceilings are 15 RPM, 500 RPD and 250,000 input TPM. The combined Gemini traffic is additionally restricted to those ceilings at 80%, and a 429 pauses both model routes. For a stricter shared account ceiling, optionally add `"geminiShared":{"rpm":15,"rpd":500,"tpm":250000}` with the account values to the existing `CHITEKO_EDITORIAL_FREE_LIMITS` object. The existing project proof and its expiry remain required. A separate optional `gemini-lite` proof can lower its limits. Flash and Flash-Lite belong to the same reviewer family and cannot audit each other's writing or edits.

From the existing main-branch production workflow choose `suite` and `native` to start the six-case private comparison. Each invocation covers at most two cases. The existing schedule resumes an active suite and the suite stops after at most 36 passes or two days. Use `compare` with `native` to check the same pinned result draft on both Gemini models, recording elapsed time, verdict and token usage without changing the benchmark's verdict. The private checkpoint contains each draft and accepted text. There is no external publication during a comparison. Keep `CHITEKO_EDITORIAL_NATIVE_ENABLED` off until all approvals have been reviewed.

## Prior Lube Masters samples

Counts exclude headline and standfirst and include paragraph separators. The four compared evidence items are the 3–0 administrative score, 0–0 prior meeting, 2.9% estimate, and conditional ten additional league points. Coverage counts only correctly stated items.

| Copy | Characters | Coverage | Observed quality |
| --- | ---: | ---: | --- |
| Rules baseline | 209 | 3 / 4 | Concise, prior meeting omitted |
| Run 52 draft | 1,004 | 2 / 4 | Repeated administrative result, asserted withdrawal and exact decision timing |
| Run 53 revised | 985 | 2 / 4 | Some repetition removed, material claims still contradicted the evidence |
| Run 54 draft | 1,081 | 3 / 4 | Used the estimate, misstated the points scenario, speculated about the table and team morale |
| Run 56 draft | 469 | 3 / 4 | Three shorter paragraphs and fewer repetitions, still misstated the points as a score margin and claimed information was not announced |

The length reduction followed the sparse-evidence prompt and removal of filler and unsupported details. Length alone is not a publication signal.

## 3.2.1 schedule reliability

An active suite may resume on the existing scheduled workflow, a verified independent schedule-recovery event, or a verified full non-feed Pages deployment. Receipt-only, untrusted, and ordinary manual publication events never resume it. Explicit manual suite dispatch remains supported. All routes share a durable ten-minute interval and reserve a round using the existing checkpoint CAS before contacting providers. Source run IDs prevent replay of a claimed event; the bounded list and round claim survive a crash. The existing 36-round / 48-hour ceiling, free quotas, evidence, drafts, and review gate remain intact. A failed round can be resumed by a later eligible event, not by repeating its claim. No new scheduler or operational credentials are required. GitHub scheduling is still best effort.
