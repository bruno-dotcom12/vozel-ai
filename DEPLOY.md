# Deploy

## Subscription backend: do not enable in production

The Stripe backend on this branch is **sandbox only**. Keep
`BILLING_MODE=disabled` by default. Merging does not enable billing or change
the current screens; wiring up routes and screens depends on the redesign and a separate PR.
Do not change Vercel variables or apply remote SQL as part of this PR.

The legacy schema stays in `supabase/schema.sql`. For subscriptions, use
the additive migrations in `supabase/migrations/`, in lexicographic order,
**once each**, in the SQL Editor of a test Supabase project, after review
by the founder. Record which ones were applied. They are not replaced by
rerunning the legacy schema and are not idempotent by default; do not reapply
them or drop tables to work around an error. Nothing is applied automatically
in the build. On failure, inspect the state before any new run.

Run the files in `supabase/tests/` only on a disposable database; they use
synthetic users and privilege checks. The concurrency recipe
needs two real PostgreSQL connections. Use the Stripe CLI and Stripe's test cards for
checkout tests.

The legacy publishing instructions below do not authorize enabling real
billing. The `.data/`/demo fallback described for the old product does not apply to the
subscription backend, which fails closed when a dependency does not respond.

Production: **https://social-ai-beige.vercel.app** (project `social-ai` on the owner's Vercel account, linked to this folder through `.vercel/`).

## Publish a new version

```bash
vercel deploy --prod --yes
```

`vercel.json` pins the framework to Next.js. Without it, Vercel created the project with the "Other" preset and everything returned 404; do not remove it.

## Turn on the AI (Gemini, free quota)

1. Generate the key at https://aistudio.google.com/apikey.
2. Register it on Vercel and publish again:

```bash
vercel env add GEMINI_API_KEY production     # paste the key when prompted
vercel env add LLM_PROVIDER production       # type: gemini
vercel deploy --prod --yes
```

To use Claude instead of Gemini: `vercel env add ANTHROPIC_API_KEY production`, `LLM_PROVIDER=claude` and, to spend less, `ANTHROPIC_MODEL=claude-haiku-4-5`.

Locally, put the same variables in `.env.local` (that file already exists, created by the Vercel CLI; just add the lines).

## Supabase (Vercel Marketplace)

The database comes from the Supabase integration in the Vercel Marketplace, linked to the `social-ai` project. The integration registered the variables on its own in production, preview and development: `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` (the two the app reads, in `src/lib/store/index.ts`), `NEXT_PUBLIC_SUPABASE_ANON_KEY` and the other `SUPABASE_*` and `POSTGRES_*`. `supabase/schema.sql` has already been applied.

- **Open the Supabase dashboard:** in the Vercel dashboard, project `social-ai`, Storage tab, open the Supabase database and use the button that leads to the Supabase dashboard.
- **Schema changed:** paste the whole `supabase/schema.sql` into the Supabase SQL Editor and run it. It uses `if not exists` and `add column if not exists`, so it only creates what is missing.
- **Run locally against the real database:** `vercel env pull .env.local` brings the development variables. Without them, the app writes to `.data/`.
- The Supabase variables are managed by the integration. To change databases, change the integration, not the variables.

The repository's viral base does not need to be migrated: the engine merges file and database. Items saved in `/admin/virais` go to the database.

## See the waitlist signups

1. Open `https://social-ai-beige.vercel.app/admin/lista-de-espera` (the waitlist admin page) and type the team password (`ADMIN_PASSWORD`). The browser keeps the password for the next visit; "Sair" (sign out) clears it.
2. The page shows the total, today's signups, those from the last 7 days and how many repeat the same email, with search and a refresh every 30 seconds. "Baixar CSV" exports company, email and date.
3. Directly in the database: in the Supabase dashboard, Table Editor, `leads` table, filter `origem` equal to `lista-de-espera`.

Repeated signups are not merged and nobody receives a confirmation email (see `WAITLIST.md`).

## Change the admin password (`ADMIN_PASSWORD`)

The password is set in production and preview. Never write the value in a repository file, a commit or a chat message. To change it:

```bash
vercel env rm ADMIN_PASSWORD production --yes
vercel env add ADMIN_PASSWORD production      # type the new password when prompted
vercel env rm ADMIN_PASSWORD preview --yes
vercel env add ADMIN_PASSWORD preview         # the same or another, also only at the prompt
vercel deploy --prod --yes
```

The new password only takes effect after the deploy: the variable is read when the function starts. Anyone with the old password saved in the browser falls back to the password screen and must type the new one. Locally, without `ADMIN_PASSWORD` in `.env.local`, the admin opens without a password; on Vercel, without the variable, it stays closed.

## Plan B on stage

If the internet or the AI quota fails, turn on demo mode and publish:

```bash
vercel env add DEMO_MODE production   # type: 1
vercel deploy --prod --yes
```

With `DEMO_MODE=1`, Cora, Pipefy and Sallve stay identical and any other URL goes through the local engine, without AI. To turn it off: `vercel env rm DEMO_MODE production` and publish again.

## Check that everything is up

```bash
B=https://social-ai-beige.vercel.app
curl -s -o /dev/null -w "%{http_code}\n" $B/
curl -s $B/api/demo
curl -s "$B/api/radar?nicho=fintech" | head -c 300
curl -s "$B/api/feedback?dominio=cora.com.br"
curl -s -o /dev/null -w "%{http_code} %{content_type}\n" "$B/api/render/cora-p1"
curl -s -X POST $B/api/analyze -H 'content-type: application/json' -d '{"url":"rdstation.com","quantidade":3}' | head -c 300
```
