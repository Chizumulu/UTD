# Chiteko News Analytics 1.0

Actual detail opens only; list impressions and preview excluded. GA4 event ctn_article_view uses article_id (register event-scoped custom dimension) and site_language. Public counters hide on error; no historical values fabricated.

## Required Cloudflare setup
Create D1 utd-news-analytics, apply news-analytics.sql from automation/scorer-approval, add [[d1_databases]] to its wrangler.toml with binding = "NEWS_ANALYTICS", database_name = "utd-news-analytics" and actual database_id UUID. Redeploy existing utd Worker without changing its KV, env or cron. Check /health and /news/analytics with Origin: https://chizumulu.github.io. Verify an article read increments once and repeat opens within 30 min do not. Verify public counts and popular news. 

Random browser token is hashed on the server, no explicit IP storage. Tokens can be reset/spoofed; counts are not verified unique people. Add edge rate limiting before public rollout. Periodically delete news_reader rows older than 30 minutes (daily totals survive). Review privacy notice and consent settings before rollout.
