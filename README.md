# vozel.ai

**Live demo:** https://vozel-ai-demo.vercel.app (no AI keys: brand reader + local rules engine. Click Cora, Pipefy or Sallve for a full sample, or paste any site.)

> **Why one commit:** this is a public snapshot of a private repository with about 1,400 commits since the Adapta Hackathon. The history stays private because it contains customer research and third-party material. Details in [About this repository](#about-this-repository).

Small-business founders know their market, their product and their customer better than any agency. What they lack is the time to turn that into posts every week. vozel.ai does that part.

The founder pastes the company's website (or says they have none), answers three short questions about the business, and gets the week back: static posts with artwork in the brand's own colors and fonts, captions for Instagram, LinkedIn, X and Facebook, short video scripts to record, and the day and time to post each one. After posting, the founder types in reach, likes, saves and shares, and the next week's plan changes based on what worked.

The product is built for the Brazilian market, so the interface, the generated copy and most code comments are in Portuguese. This README and the other docs are in English.

Built for the Adapta Hackathon and developed further afterwards.

## About this repository

This is a public snapshot of a private repository with about 1,400 commits. The history was not copied, and some material was left out:

- research data, quality-review rounds and internal notes;
- demos built for specific people and companies, and material collected from real brands' websites and social profiles;
- tests and scripts that depended on that material.

The three sample analyses in `data/demo/` (Cora, Pipefy and Sallve) are generated from those companies' public websites. They show what the tool produces and are not affiliated with those companies.

What remains is the full application: 167k lines of TypeScript, 72 database migrations and about 7,000 passing tests.

## How it works

1. **Brand reader** (`src/lib/brand`, no AI). Fetches the site, pulls the logo, palette and fonts from HTML and CSS, and reads what the company says about itself.
2. **Context and strategy** (`src/lib/motor`, `src/lib/llm`). One model call per analysis turns the site, the three answers and the niche knowledge base into a positioning and a week of posts, validated against a zod schema. Results are cached by URL.
3. **Viral patterns** (`data/virais`, `src/lib/virais`, `src/lib/radar`). A curated base of high-performing posts per niche, broken down by hook type, structure and visual pattern. Posts borrow the form of what works in the niche, never the content.
4. **Rendering** (`src/lib/render`). JSX templates rendered to PNG with Satori, with automatic contrast checks so text stays readable on any brand color.
5. **Feedback loop** (`src/lib/aprendizado`, `src/lib/resultados`). Approvals, rejections and post results feed the next analysis.

It runs without any API key: the brand reader is deterministic, and a local rules engine writes the strategy. With an Anthropic or Gemini key, the strategy and posts are written by the model.

## Running it

```bash
npm install
cp .env.example .env.local   # every variable is optional
npm run dev                  # http://localhost:3000
```

With no keys the app runs in demo mode: the sample companies are already processed, and any other URL goes through the real brand reader and gets a strategy from the local rules engine. To force demo mode even with keys set, use `DEMO_MODE=1`.

Without Supabase keys, data is saved to `.data/` on disk. With them, the app uses Supabase for the database, auth and storage. The schema is in `supabase/migrations`.

## Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | development server |
| `npm run build` | production build |
| `npm run typecheck` | TypeScript check |
| `npm run lint` | lint |
| `npm test` | tests (vitest) |
| `npm run virais:catalogo` | rebuilds the pattern catalog from `data/virais/` |
| `npm run demo:gerar` | reprocesses the sample companies into `data/demo/` |

## Stack

Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS, Supabase (Postgres, auth, storage), Anthropic and Gemini APIs, OpenAI image generation (optional), Satori and sharp for rendering, Stripe (sandbox only, off by default), Vitest.

## Pages

- `/`: home page. The product runs here: "Começar agora" opens the URL field and leads to `/app`.
- `/app`: onboarding (three questions and adjustments) and the dashboard, with three tabs: Today, Calendar and Results.
- `/lista-de-espera`: the waitlist page. See `WAITLIST.md`.
- `/admin`: team area behind a password (`ADMIN_PASSWORD`). See `DEPLOY.md`.

## Layout

```
src/app/page.tsx              home page (the product runs here)
src/app/app                   onboarding and the three-tab dashboard
src/app/api/brand             brand reader (no AI)
src/app/api/analyze           analysis and strategy engine (one AI call)
src/app/api/inferir           fills the adjustments screen from the site, without AI
src/app/api/concorrentes      suggests competitors and references in the niche
src/app/api/render            post artwork as PNG via Satori templates
src/app/api/feedback          approvals, rejections and results of published posts
src/app/api/radar             pattern frequency and outliers in the curated base
src/lib/brand                 HTML extraction, palette and fonts
src/lib/motor                 contract, context, local engine, scripts and learnings
src/lib/llm                   Claude or Gemini adapter, prompts and zod schema
src/lib/render                JSX templates and automatic contrast
src/lib/store                 Supabase when configured, local files when not
src/components                landing, onboarding, dashboard and admin UI
data/virais                   curated viral posts, one folder per niche
data/conhecimento             niche knowledge base used by the strategy
data/demo                     pre-processed analyses for demo mode
supabase/migrations           database schema
infra                         render server and cron worker (see their READMEs)
```

More detail: `SPEC.md` (product and API contracts) and `DEPLOY.md`.
