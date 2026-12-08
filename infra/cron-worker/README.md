# Sunday content-plan cron (Cloudflare Worker)

Vercel Hobby does not accept a cron more frequent than daily. This Worker (Cloudflare's free plan) calls
`GET /api/cron/pauta-domingo` on vozel.ai every 10 minutes on Sunday and Monday (UTC), with the same
`CRON_SECRET` as Vercel. The route decides the rest: it only acts on Sunday in Brasília time, at the hour each account chose, for up to
2 accounts per call, one content plan per week per account.

## Deploy

```sh
cd infra/cron-worker
npx wrangler login
npx wrangler secret put CRON_SECRET   # paste the same value as Vercel's CRON_SECRET
npx wrangler deploy
```

The app URL is set in `APP_URL` in `wrangler.toml`. To watch the triggers: `npx wrangler tail`.

## Test without waiting for Sunday

```sh
npx wrangler dev
curl "http://localhost:8787/cdn-cgi/local/scheduled?cron=*/10+*+*+*+SUN,MON"
```

Outside Sunday the route responds `{"motivo":"hoje não é domingo"}` ("today is not Sunday"). Without the right secret, 401.

## Free plan limits (Cloudflare, checked on 09/29/2026)

- 5 cron triggers per account (this one uses 2).
- 10 ms of CPU per execution; waiting for the route's response does not count as CPU.
- Up to 15 minutes of duration per scheduled execution; the function on Vercel Hobby runs up to 5 minutes.

## Niche radar and post numbers (Round 6)

The second trigger, `17 * * * *` (hourly), calls `GET /api/cron/radar` (reads overdue reference profiles through
Meta's official API, once a day each, and analyzes the new virals) and `GET /api/cron/metricas` (reads the numbers of
posts published through Zernio at 24 h, 72 h and 7 days). Both use the same `CRON_SECRET`. Without `META_GRAPH_TOKEN`, the
radar responds `{"radar":"desligado"}` ("off") and nothing changes.

```sh
curl "http://localhost:8787/cdn-cgi/local/scheduled?cron=17+*+*+*+*"
```
