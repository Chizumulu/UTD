# CHITEKO NEWS Editorial Engine 3.0

The production writer needs an approved comparison and an explicit enable variable. The comparison runs independently of publication. Published Korean copy uses editorial fact references. An independent validator expands only verified references, checks their order and required coverage, and rejects unsupported prose. Free-form comparison drafts stay in the private checkpoint. The reader continues to show the existing English article.

## Free provider setup

In **Settings → Environments → chiteko-news-production**, add the relevant secrets to the existing production environment. Use credentials for dedicated free accounts or projects with no other inference consumers and no paid plan or billing connection.

| Provider | Secret names | Model | Official reference |
| --- | --- | --- | --- |
| Groq | `GROQ_API_KEY` | `qwen/qwen3.8-27b` | [Free limits](https://console.groq.com/docs/rate-limits) |
| Cloudflare | `CLOUDFLARE_AI_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` | `@cf/zai-org/glm-4.7-flash` | [Pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/), [limits](https://developers.cloudflare.com/workers-ai/platform/limits/) |
| Google | `GEMINI_API_KEY` | `gemini-3.8-flash` | [Pricing](https://ai.google.dev/gemini-api/docs/pricing), [project limits](https://aistudio.google.com/rate-limit) |

Give the Cloudflare token access to Workers AI inference on the specified account. The HTTP adapter calls Workers AI directly. Review vendor terms for data submitted to free inference before registering credentials.

Set the Actions variable `CHITEKO_EDITORIAL_FREE_LIMITS` to a JSON object keyed by provider. Each configured entry requires its model ID, `free` and `exclusive` set to true, an ISO `expiresAt` within the next 30 days, and these positive integer limits from the account's dashboard.

| Provider key | Required limits | Public ceilings at review |
| --- | --- | --- |
| `groq` | `rpm`, `rpd`, `tpm`, `tpd` | 30, 1,000, 8,000, 200,000 respectively |
| `cloudflare` | `rpm`, `neurons` | 300 and 10,000 per day respectively |
| `gemini` | `rpm`, `rpd`, `tpm`; add `tpd` if listed | 5, 20, 250,000 respectively for this project |

For the limits confirmed on 2026-12-02, use the following JSON through its stated expiration. Confirm that this project's provider credentials and Cloudflare account budget are exclusive to editorial inference before setting `exclusive` to true. Reuse the registered secrets.

```json
{
  "groq": {
    "model": "qwen/qwen3.8-27b",
    "free": true,
    "exclusive": true,
    "expiresAt": "2026-12-29T00:00:00Z",
    "rpm": 30,
    "rpd": 1000,
    "tpm": 8000,
    "tpd": 200000
  },
  "cloudflare": {
    "model": "@cf/zai-org/glm-4.7-flash",
    "free": true,
    "exclusive": true,
    "expiresAt": "2026-12-29T00:00:00Z",
    "rpm": 300,
    "neurons": 10000
  },
  "gemini": {
    "model": "gemini-3.8-flash",
    "free": true,
    "exclusive": true,
    "expiresAt": "2026-12-29T00:00:00Z",
    "rpm": 5,
    "rpd": 20,
    "tpm": 250000
  }
}
```

The working limits are Groq 24 RPM, 800 RPD, 6,400 TPM and 160,000 TPD, Gemini 4 RPM, 16 RPD and 200,000 input TPM, and Cloudflare 240 RPM and 8,000 Neurons per day. Cloudflare reserves 5,500 Neurons per million input tokens and 36,400 per million completion tokens, rounding each reservation up. Input is reserved at the full rate even if cached. Requests go directly to the Workers AI endpoint on the confirmed Workers Free account without AI Gateway credits.

Check the dashboard again before renewing the expiry. The Actions runner reserves input, output and inference units at 80% of the confirmed ceilings, before sending each request. Rolling windows are deliberately conservative across daily resets. A missing key, expired quota confirmation or unapproved model makes that provider unavailable.

## Evaluation and activation

1. Dispatch **Chiteko News production publication** from `main` with each comparison case selected in turn. Cases cover result, preview, race, cup, report and sparse evidence. Each run uses the same pinned brief for all three providers. Inspect the logged response, verification and usage metrics. Free-form drafts, baselines and evidence are in the existing private checkpoint under `hybridEditorial.benchmark`.
2. Read the drafts against their evidence. Compare Korean fluency, coverage, errors, body length and depth. Low-information cases can correctly remain short. Complete review before choosing the best verified provider per case. The digest is printed only after all 18 live samples are present.
3. Set `CHITEKO_EDITORIAL_REVIEW` to the reviewed `digest` and a `preferred` mapping of the six cases to provider keys. Then set `CHITEKO_EDITORIAL_HYBRID_ENABLED=true`. The normal schedule prioritizes recent changes and reviews historical articles over successive runs.
4. Observe `chiteko-hybrid-attempt` and the ordinary publication receipt. Use `CHITEKO_EDITORIAL_ROLLBACK=true` to restore the verified baseline paragraphs in the normal publication cycle. The existing history records the prior public text.

The current limit confirmation cannot derive billing tier or synchronize unrelated consumers from vendor APIs. Dedication and the free plan declaration must reflect the actual project. The private checkpoint retains free-form drafts and detailed quota records.
