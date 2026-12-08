# vozel.ai: product and API specification

Production base: `https://social-ai-beige.vercel.app`

## The product in one paragraph

Founders know more than anyone about their own market, product and customers, but that knowledge stays in their heads and never becomes marketing, because they lack the time and the structure. The public pages sum up the pitch: "Your business is in your head. Your marketing shouldn't be." vozel.ai turns what the founder knows into ready-to-post marketing, without hours of research, writing, reviewing or teaching an AI about their own company. In practice: the user pastes the website URL (or clicks "I don't have a website" and describes the company), answers three direct questions (the problem they solve, the question that comes up most before a purchase, and what sets them apart) and gets the week: static posts with art in the brand's identity, captions for Instagram, LinkedIn, X and Facebook, video scripts to record, and the day and time for each one. The dashboard has three tabs (Today, Calendar and Results) and learns from the metrics the founder types in. The business model is a monthly subscription priced like a tool.

The four steps of "How it works" (`src/components/landing/ComoFuncionaEspera.tsx`, identical on the home page and the waitlist page) and what exists today for each:

1. **We understand your company.** Exists: site reading (`/api/brand`), company without a site (`brandSemSite`), the three questions (`conhecimento_founder`), social handles, a brand book pasted as text, and audio transcription on the optional turbo screen.
2. **We understand the market.** Exists: suggested competitors (`/api/concorrentes`), reading of the public page of the competitors the user listed (`benchmark_concorrentes`), and the curated, sourced base of niche posts (`/api/radar`). Does not exist yet: trend monitoring, audience interest signals and reading of viral videos. The curated base only has static posts and is a snapshot, not a time series.
3. **We turn insight into strategy.** Exists: the engine (`/api/analyze`) defines the goal, audience and expected action of each post (`enderecamento`), the network and the calendar, with the source of each posting time.
4. **We deliver it ready.** Exists: posts with on-brand art, captions per network, video scripts, a closing call to action and a destination link with UTM. Each post shows three lines: **For whom** (`enderecamento.publico` and `acao_esperada`), **Why it works** (`padrao_referencia`, linking to the source) and **Came from** (`origem_tema`), with a "from your head" badge when the post came from what the founder said.

## Principles behind the decisions

API spend close to zero: the art is drawn by code (Satori), never by an image AI, and the text AI is called once per analysis, with a cache per URL. The demo never breaks: three companies come pre-processed and, without an AI key, a local rules engine builds the analysis from the site text. No metric is invented: the viral base only has a number when it was read at the source. The engine is isolated in `/api` routes with open CORS, so any interface (including one rebuilt inside Adapta) can use it.

## Public pages

**Home page (`/`).** Hero with the sentence above and the subtitle "Turn what you know about your market, product and customers into marketing that delivers results. Without hours of research, writing, reviewing or teaching an AI about your own company." The "Get started" button opens the URL field at the top (`src/components/estudio/Estudio.tsx` and `Formulario.tsx`), with "I don't have a website" right below; submitting goes to `/app`. Next come the pain section, the short product video (`VideoDemo`: `demo-vertical.mp4` 4:5 below 640 px, `demo.mp4` 16:9 above), How it works in four steps that light up on scroll, the example "From your words to a ready post" (`VideoFalaAoPost`, a 4:5 loop of `/video/fala-ao-post.mp4` with the fictional brand Rota ERP), the plans under test, the questions and the final call to action. The CTA here is "Get started" because the product already runs on this page.

**Waitlist (`/lista-de-espera`).** Same hero, same four steps and same example, with no prices and no URL field. The form (`FormularioEspera.tsx`) asks for company name and email, with the button "I want to be one of the first to test", and saves through `POST /api/lista-de-espera` into the `leads` table with `origem = 'lista-de-espera'`. The page says the product is in development and promises no date. Details in `WAITLIST.md`.

## Flows

**Onboarding (`/app`).** The home page or `/app` asks only for the URL. With a site, the next screen is the "What only you know" step (`PassoSaber.tsx`): three direct questions, one at a time, by text or voice, with "Skip for now" always visible, while the site is read in the background. Then comes the settings screen, already filled in by `/api/inferir` (audience, destination link, who signs the posts, networks and number of posts, goal with buttons and free text, competitors with suggestions from `/api/concorrentes`, tone, formats, frequency and the optional turbo with brand book, audio and inspirations). The "see example" links (Cora, Pipefy, Sallve) skip onboarding and open the demo directly. While waiting, the loading screen shows the real steps (reading the site, finding the palette, discovering the niche, comparing with the base, writing, laying out).

**No site.** Below the URL field, "I don't have a website" leads to `/app?semsite=1`. There the user describes the company (name, what it does, for whom, niche), the networks (each with "I don't have this social network") and, optionally, up to 3 competitors. The brand is built in the browser by `brandSemSite` (`src/lib/brand/sem-site.ts`), with an internal address `https://sem-site.social.ai/{slug}` that never appears in the art, and goes as `brand` to `/api/inferir` and `/api/analyze`. `readBrand` rejects that address. The chosen niche (`nicho_informado`) outweighs the guess. Then it proceeds to the three questions and the settings.

**Three-tab dashboard** (`src/components/estudio/Painel.tsx` and `abas.tsx`; on desktop the tabs sit in the header, on mobile in a fixed bar at the bottom).

- **Today** (`Hoje.tsx`): only the post of the day, the next pending one in calendar order, with Approve and Reject in a fixed bar. Deciding moves to the next one. If a video is scheduled for today or the same day, it appears alongside. The tab shows how many posts are still undecided.
- **Calendar** (`Calendario.tsx`): the week (`SuaSemana.tsx`, 7 days from the first calendar date, with time, network, hook, the source of the time ("niche hypothesis", "test" or "your audience") and the "from your head" badge), all posts and the videos to record, "Approve all pending", "Approve selected" and "Download everything as ZIP".
- **Results** (`SeusResultados.tsx` and `Concorrentes.tsx`): what was approved, the numbers for what was posted, what the engine learned from them (`aprendizados`) and "Competitors and niche", with the `benchmark_concorrentes` (no performance numbers) and the niche posts that went past 1.5x the median in the curated base (`/api/radar`).

Each post has Approve, Reject, Customize (edits hook, slides and caption, and the art is redrawn), Edit in Canva (downloads the art and opens Canva in the network's format; no official integration) and I posted it (reach, likes, comments, saves, shares). Each video script (`roteiros`) includes the hook for the first 3 seconds, the scenes, the closing call to action, the caption, the recording tip and the schedule. Diagnosis, strategy and virals stay inside the engine and do not appear in the dashboard.

**Learning from metrics.** The metrics the founder types in come back in the next CONTEXT as `desempenho_proprio` (with hook, format, pattern, topic origin, day and time) and `aprendizados_calculados` (`src/lib/motor/aprendizados.ts`: the average per group compared with the founder's own median, with "small sample" under 3 posts). The AI returns `aprendizados { funcionou, nao_funcionou, ajuste }` and applies them. Without AI, the local engine writes the learnings and reorders patterns and posts. The cache key gets `#r:<hash>` of the results.

**Decision learning loop.** Each decision goes to `POST /api/feedback` and is also kept in the browser's `localStorage`, under the key `socialai:historico:{dominio}`, so the metrics survive a new analysis of the same site. On the next `POST /api/analyze` with AI, the engine reads the brand's decisions and results (`store.listarDecisoes` and `store.listarResultados`) and, with at least 4 decisions, `textoPreferencias` (`src/lib/feedback.ts`) adds to the prompt the section "What this founder approved before", with the approval rate and the reported engagement per format. The demos and the cache (same URL within 7 days) do not use this history. Approvals and metrics for videos stay in the browser only, because `/api/feedback` accepts only static post formats. The numbers are typed in by the founder: there is no integration with the Instagram, LinkedIn or X APIs.

**Download.** The download is direct, without asking for an email. The ZIP is built in the browser: one folder per post with the images (one per slide in a carousel), a `legendas.md` with the four captions and the suggested date, and a `calendario.csv` at the root.

**Ideas of the day (off screen).** The swipe deck (`src/components/baralho/Baralho.tsx`, mounted in `src/components/estudio/IdeiasEMetricas.tsx`) and the Opportunity Score remain in the repository, but the three-tab dashboard does not use them.

**Pain validation.** The landing page no longer has a pain form. `POST /api/validacao` still accepts answers and the `GET` feeds `/admin/entrevistas`.

**Team area.** `/admin/lista-de-espera` shows the waitlist signups (total, today, last 7 days, unique and repeated emails), with search, a refresh every 30 seconds and a button to download a CSV. `/admin/virais` registers and verifies items in the base. `/admin/entrevistas` records interviews with founders from a phone and computes the pitch numbers live. `/admin` redirects to `/admin/entrevistas`. All pages go through a password screen (`PortaoAdmin.tsx`) that checks `GET /api/admin/verificar`; the correct password is kept in the browser's `localStorage` for the next visit. The data routes require the `x-admin-password` header to equal `ADMIN_PASSWORD`. Without `ADMIN_PASSWORD`, they are open only in local development and closed on Vercel.

**Demo mode.** `cora.com.br`, `pipefy.com` and `sallve.com.br` respond instantly with pre-processed analyses, with or without internet and with or without a key. `DEMO_MODE=1` turns the AI off for any URL and forces the local engine. As long as there is no `GEMINI_API_KEY` or `ANTHROPIC_API_KEY` in production, any site outside the demos goes through the local engine.

## API contracts

All routes respond with JSON (except the art route, which returns PNG), accept `OPTIONS` and send `access-control-allow-origin: *`. The exception is `POST /api/lista-de-espera`, built only for the form on its own page: it has no `OPTIONS` and no open CORS. Errors follow `{ "erro": "message in Portuguese", ...details }` with the appropriate HTTP status.

### POST /api/brand

Reads the site and returns the brand profile. Does not use AI. Never fails because of a slow or blocked site: it returns what it managed to get, with warnings.

Input:

```json
{
  "url": "cora.com.br",
  "instagram": "@cora.contapj",
  "linkedin": "linkedin.com/company/cora-contapj",
  "x": "@cora",
  "facebook": "facebook.com/cora.contapj",
  "paletaInstagram": ["#fe3e6d", "#1a1a1a"]
}
```

Only `url` is required. `paletaInstagram` holds colors extracted in the browser from a screenshot of the Instagram grid (the interface does this with node-vibrant, without uploading the image).

Output (abridged):

```json
{
  "url": "https://www.cora.com.br/",
  "dominio": "cora.com.br",
  "nome": "Cora",
  "title": "Cora - Conta Digital PJ sem Taxas e com Gestão Financeira Simplificada",
  "description": "...",
  "og": { "title": "...", "description": "...", "image": "https://www.cora.com.br/assets/og-image.png" },
  "favicon": "https://www.cora.com.br/favicon.ico",
  "appleTouchIcon": null,
  "logo": "https://www.cora.com.br/assets/logo-cora.svg",
  "themeColor": null,
  "headings": { "h1": ["A Conta PJ de quem faz acontecer"], "h2": ["..."] },
  "paragrafos": ["Conta + Cartão PJ Cora sem anuidade..."],
  "redesEncontradas": { "instagram": "https://www.instagram.com/cora.contapj/", "linkedin": "..." },
  "handles": { "instagram": "@cora.contapj", "linkedin": "@cora-contapj", "facebook": "@cora.contapj" },
  "paleta": {
    "primaria": "#fe3e6d",
    "secundaria": "#007aff",
    "destaque": "#fc82a0",
    "fundo": "#ffffff",
    "texto": "#3b3b3b",
    "todas": [{ "hex": "#fe3e6d", "fonte": "css", "peso": 10 }]
  },
  "fontes": { "titulo": "Plus Jakarta Sans", "corpo": "Plus Jakarta Sans", "encontradas": ["larkenFont"], "sugeridas": true },
  "avisos": ["O site usa larkenFont, que não está no Google Fonts. Sugeri Plus Jakarta Sans como alternativa parecida."],
  "lidoEm": "2026-09-26T04:49:30.090Z"
}
```

How the palette is built: colors from inline CSS, from `<style>` tags and from up to three stylesheets, ranked by frequency (variables with brand-like names weigh more, whole framework palettes are ignored), with blacks, whites and grays kept separate, completed with node-vibrant on the logo and the `og:image`. Fonts come from the CSS and from Google Fonts links; if none is a Google family, it suggests a compatible pair.

Errors: `400` without `url`, `422` for an invalid or internal address.

### POST /api/analyze

Classifies the niche, picks the niche's viral patterns and generates diagnosis, strategy, calendar and posts. One AI call per analysis (with a single retry only if the JSON comes back invalid). Output validated by zod and free of em dashes.

Input:

```json
{
  "brand": { "...": "object returned by /api/brand" },
  "quantidade": 6,
  "email": "founder@startup.com.br",
  "forcarNovo": false
}
```

It also accepts `{ "url": "cora.com.br", "quantidade": 6 }` without `brand`, in which case it reads the brand itself (useful for simple integrations). `quantidade` ranges from 1 to 12. `email` is used for the demo limit (default 3 AI analyses per email; without an email, it counts per IP). `forcarNovo` bypasses the cache, but only applies with the correct `x-admin-password` header (bypassing the cache costs an AI call); without it, it is ignored.

Decision order: example company, cache for the same URL and quantity (7 days), configured AI (Gemini by default, Claude with `LLM_PROVIDER=claude`), local engine. Any AI failure falls back to the local engine with a warning; the route does not return an error because of the AI.

Output (abridged, real example from demo mode):

```json
{
  "id": "demo-cora",
  "url": "https://www.cora.com.br/",
  "nicho": "fintech",
  "resumo_negocio": "A Cora é uma conta digital PJ sem mensalidade nem taxa de manutenção...",
  "publico": "Donos de pequenas empresas e prestadores de serviço PJ...",
  "tom_de_voz": "Corajoso, próximo e direto...",
  "posicionamento": "Para quem empreende sem departamento financeiro, a Cora é a conta PJ que cobra, recebe e organiza o dinheiro sem cobrar tarifa por isso.",
  "pilares": [{ "nome": "Dinheiro de PJ sem mistério", "descricao": "..." }],
  "diagnostico": [{ "titulo": "O nicho vence com contraste, e a Cora ainda fala baixo", "texto": "..." }],
  "estrategia": [{ "rede": "instagram", "frequencia_semanal": 3, "foco": "..." }],
  "posts": [
    {
      "id": "cora-p1",
      "rede_principal": "instagram",
      "formato": "carrossel",
      "template": "capa-gancho",
      "gancho": "Como cobrar cliente atrasado sem virar o chato",
      "slides": [
        { "titulo": "Como cobrar cliente atrasado sem virar o chato", "texto": "4 passos que funcionam para qualquer PJ" },
        { "titulo": "1. Combine antes", "texto": "Data de vencimento, multa e juros no primeiro contato..." }
      ],
      "legendas": { "instagram": "...", "linkedin": "...", "x": "...", "facebook": "..." },
      "hashtags": ["contapj", "empreendedorismo"],
      "padrao_inspirador": "carrossel--erro-comum",
      "por_que": "Ataca a dor mais emocional do PJ com um passo a passo salvável..."
    }
  ],
  "calendario": [{ "data": "2026-09-28", "dia_semana": "segunda", "horario": "19:00", "rede": "instagram", "post_id": "cora-p1" }],
  "brand": { "...": "brand profile used" },
  "origem": "demo",
  "provedor": "pré-processado",
  "avisos": ["Exemplo pré-processado do modo demo, gerado a partir do site público da empresa."],
  "criadoEm": "2026-09-26T04:23:00.000Z"
}
```

`origem` can be `ia` (written just now by the LLM), `cache`, `demo` or `local` (rules engine). Formats: `carrossel`, `imagem-unica`, `print-tweet`, `citacao`, `lista`, `antes-depois`, `dado-impacto`, `bastidor-founder`. Templates: `capa-gancho`, `lista`, `citacao`, `dado-impacto`, `print-x`, `bastidor`, `antes-depois`, `checklist`.

#### Optional field `preferencias` (post engine)

`POST /api/analyze` accepts `preferencias`, the result of screens 1 to 3 of the layered onboarding. Schema in `src/lib/motor/contrato.ts` (`preferenciasSchema`); everything is optional and has a default:

```json
{
  "preferencias": {
    "perfil_alvo": "founder | empresa | ambos",
    "publico_alvo": "Donos de pequenas empresas que fazem o financeiro sozinhos pelo celular",
    "founder": { "nome": "", "instagram": "", "linkedin": "", "x": "", "transcricao_audio": "" },
    "objetivos": ["autoridade_founder", "gerar_clientes"],
    "tom_de_voz": { "formal_descontraido": 0.5, "tecnico_simples": 0.5, "serio_humor": 0.3, "cauteloso_provocador": 0.4 },
    "formatos_permitidos": ["estatico", "carrossel", "noticia_comentada", "print_de_tweet", "citacao", "dado_de_impacto", "bastidor"],
    "frequencia_escolhida": "leve | constante | intenso",
    "proibicoes": ["nada de política"],
    "inspiracoes": [{ "url": "https://...", "tipo": "post | perfil | video" }],
    "conhecimento_founder": {
      "problema_cliente": "Dono de pequena empresa cobra no papel e perde dinheiro sem perceber.",
      "objecao_cliente": "Todo cliente pergunta se precisa trocar de banco para usar a conta.",
      "diferencial": "Cobrança e conta no mesmo app, com o caixa do dia no celular."
    },
    "objetivo_livre": "Fechar mais clientes pelo LinkedIn até dezembro",
    "link_destino": "https://wa.me/5511999999999",
    "concorrentes": ["https://concorrente.com.br"],
    "brand_book_texto": "",
    "noticias": [{ "titulo": "", "resumo": "", "url": "https://...", "data": "2026-09-20" }]
  }
}
```

If the input is invalid, the route responds 400 with `erro` in Portuguese and `detalhes` in the format `preferencias.campo: motivo`. The founder's handles go only into the engine's context, not into `brand.handles`.

With preferences and AI configured, the engine builds the CONTEXT object from the engine prompt (not included in this copy; `src/lib/motor/contexto.ts`: site read without AI, the niche's curated base, history of decisions and typed-in metrics, og:title and og:description of the inspirations read in up to 4 s each) and uses the system prompt from Part 3 (`src/lib/llm/prompt-motor.ts`). Audience time slots and benchmarks always come out as `nao_disponivel`: nothing is invented. The model output goes through a tolerant schema and is converted to the usual format (`src/lib/motor/saida.ts`). Without AI, the local engine generates extra candidates and filters by allowed format, prohibitions and profile (`src/lib/motor/local-filtros.ts`). The cache key includes a hash of the preferences. Without `preferencias`, the flow is identical to the previous one; demo mode responds the same.

#### Founder knowledge (`conhecimento_founder`)

Optional answers, up to 600 characters each (above that, 400 with "Cada resposta pode ter até 600 caracteres."), coming from the "What only you know" step (`src/components/onboarding/PassoSaber.tsx`), which appears right after the URL and uses the time the site takes to be read. Each question accepts text or voice (Web Speech API in the browser, `useDitado`), and "Skip for now" is always in view. The three questions on the screen:

- `problema_cliente`: the problem the company solves for the customer.
- `objecao_cliente`: the question that comes up most before someone buys.
- `diferencial`: why the customer chooses this company over another option.

`crenca_contraria` ("What does your market believe that you think is wrong?") and `historia` ("Tell me about a moment in the company that changed how you see the problem.") belong to the earlier version of the screen. They are still accepted (preferences saved in the browser) and used the same way. `CHAVES_CONHECIMENTO` lists all five.

In the engine's CONTEXT, `conhecimento_founder` comes right after `publico_alvo`, always with the five keys (an empty answer becomes `null`; everything empty becomes `null`), and coexists with `founder.transcricao_audio`. The system prompt puts the **topic** sources in this order: founder knowledge, transcript, site, brand book, news (the evidence hierarchy for metrics and times does not change). With answers, at least half of the posts come from them:

- the problem becomes an educational `gerar_clientes` post, with a common-mistake hook or a question hook that describes the problem as the customer lives it;
- the objection becomes a `gerar_clientes` post with a question hook that dismantles the doubt (if the sources have no answer, `[PREENCHER: a sua resposta]` and a note in `precisa_revisao`);
- the differentiator becomes a before and after or a comparison, with the founder's text in the "after" and the alternative described neutrally, never by competitor name;
- the belief becomes a counterintuitive or controversy hook; the story becomes a behind-the-scenes post.

What the founder wrote can be used as fact; any number or customer beyond that remains forbidden. It is still one AI call per analysis.

Without AI (`src/lib/motor/local-founder.ts`), each answer becomes a deterministic post, in the order problem, objection, differentiator, belief, story, interleaved at the front of the batch (founder, other, founder...), without going through the format or prohibition filter:

- problem: a carousel when the text has 3 to 6 sentences (cover, one founder sentence per slide, a closing to save); otherwise a single image (template `citacao`) with a common-mistake hook. Goal `gerar_clientes`.
- objection: a tweet screenshot with a question hook and goal `gerar_clientes`, flagged so the founder adds the answer.
- differentiator: with a problem on record, a before and after (before = the problem in the founder's words, after = the differentiator); without a problem, a single image with the differentiator sentence. Goal `gerar_clientes`.
- belief: a quote with a counterintuitive hook. Story: founder behind-the-scenes.

The text is the founder's answer plus neutral linking sentences. The video scripts without AI (`src/lib/motor/roteiros-locais.ts`) prefer problem and objection, then the story when it exists. In the problem video, the "how we solve it" scene uses the founder's differentiator; without it, it stays `[PREENCHER]` with a note in `precisa_revisao`. In the demos (Cora, Pipefy, Sallve), the same posts are interleaved into the pre-processed analysis, which stays instant and offline; without answers, the demo is unchanged.

#### Goal written by the founder (`objetivo_livre`)

Optional text of up to 200 characters, next to the goal buttons. It goes into the CONTEXT as `objetivo_livre` (empty becomes `null`) and enters the preferences cache hash. The system prompt treats the text as the goal in the founder's own words: `enderecamento.objetivo` is still always an id (with no button chosen, the id closest to the text), and the text guides `acao_esperada` and `chamada_final`. Without AI, the text only enters the goal rotation when it clearly points to one id (`objetivoDoTextoLivre` in `src/lib/motor/enderecamento.ts`: cues for a single goal only; "hire and sell" or "grow" do not count) and still fits within the maximum of 2; otherwise it is ignored.

#### Competitor benchmark (`benchmark_concorrentes`)

When `preferencias.concorrentes` has links, the analysis returns `benchmark_concorrentes`: one item per competitor with `{ url, nome, formatos, angulos, oportunidade }`. With AI, it comes from the same analysis call (section 1c of the system prompt), built only from `concorrencia[].descricao_extraida` (og:title and og:description of the public page, read in up to 4 s). The output goes through `limparBenchmark` (`src/lib/motor/benchmark.ts`): only competitors the founder listed, in the founder's order, with no audience numbers and no performance statements. Without AI, `benchmarkLocal` builds one item per page read: name from the og:title (or the domain), empty `formatos`, `angulos` from words on the page (price, speed, simplicity, security, specific audience...) and a neutral opportunity sentence; a page that could not be read is left out. The demo never reads competitors and has no benchmark. The interface must say there is no performance number: the networks do not release that data.

#### Where the topic came from (`origem_tema`)

Every new post carries `origem_tema`: `founder`, `site`, `noticia` or `nicho`. The AI output goes through `normalizarOrigemTema` (`src/lib/motor/saida.ts`): missing or unknown becomes `site`, without breaking the analysis. The local engine marks `site` when the post template uses a fact from the site and `nicho` when it starts from the niche topic. Old demos and cache entries do not have the field; the interface shows "your site".

#### Destination link with UTM (`link_destino`)

Optional one-line field on the settings screen: "Where do you want to send people who like the post?". If provided, each caption of posts with `enderecamento.objetivo = "gerar_clientes"` ends with "Quer conversar sobre isso?" and the link with `utm_source={network of the caption}&utm_medium=social&utm_campaign=socialai&utm_content={post_id}` (`src/lib/motor/link-destino.ts`). Parameters the link already had are kept. On X (280) and LinkedIn (3000), the caption body is trimmed to fit, never the link. It is idempotent and applies to AI, the local engine and the demo. No other tracking, and the interface does not promise conversion.

Extra output fields (all optional; old demos and cache entries do not have them):

- On each post: `trilho` (`founder` or `empresa`), `objetivo`, `enderecamento` (see below), `formato_motor` (engine id), `origem_tema`, `padrao_referencia` `{ nome, fonte_url }` (when missing, it is completed from the catalog with the pattern name and the link of the first verified example), `chamada_final`, `precisa_revisao` (list of what to check before publishing).
- On the analysis: `contexto_inferido` `{ nicho, publico, tom_resumo, objetivos, confianca }`, `por_rede` `[{ rede, papel }]`, `comentario_frequencia`, `o_que_aprendi`, `perfil_alvo`, `benchmark_concorrentes` (only with competitors provided, see above).
- On each calendar item: `fonte` (`sua audiência`, `hipótese do nicho` or `teste`) when the calendar came from the model. If the model's slots are not coherent, the calendar is built from the usual time windows.

#### Addressed goal (`enderecamento`)

Every post that comes out of `POST /api/analyze` (AI with or without preferences, local engine, demo and cache) carries `enderecamento`, to say who needs to recognize themselves in it and why:

```json
{
  "enderecamento": {
    "objetivo": "gerar_clientes",
    "publico": "Dona de agência pequena que mistura conta pessoal e PJ",
    "gatilho_identificacao": "Ainda lidar com burocracias ou taxas escondidas",
    "acao_esperada": "Salvar o post para consultar depois e mandar para quem precisa"
  }
}
```

- `objetivo`: an id from `OBJETIVOS` (`autoridade_founder`, `gerar_clientes`, `lancar_produto`, `contratar`, `atrair_investidor`, `comunidade`).
- `publico`: a concrete slice of the target audience (role and situation), never generic.
- `gatilho_identificacao`: the pain, desire or situation that makes this person think "that's me", taken from the site, the brand book, the transcript or the news.
- `acao_esperada`: what the person should do after reading.

The target audience comes from `preferencias.publico_alvo` (free text, up to 300 characters); if empty, the one inferred from the site applies (`publicoAlvoDoSite`, the same one `/api/inferir` returns). It goes into the engine's CONTEXT as `publico_alvo` and is part of the preferences cache hash. Both system prompts require `enderecamento` on every post, with the hook and the first slide speaking directly to the trigger; in the flow without preferences, goals alternate between `gerar_clientes` and `autoridade_founder`.

The model output goes through a tolerant schema (`enderecamentoIASchema`): a missing, empty or invalid field never breaks the analysis. Whatever is missing is filled in deterministically (`src/lib/motor/enderecamento.ts`): goal in rotation over the preference's goals (with no choice: those of the profile, or those suggested by the site), audience from `publico_alvo` or `contexto_inferido.publico`, trigger from the hook and action from `chamada_final`, the end of the caption or the goal. When this happens with AI text (or with an old cached analysis), the post gets `"Confirmar público deste post"` in `precisa_revisao`. In the local engine and the demo, the trigger comes from the pains written on the site itself (pain phrases and what follows "sem ..." ("without ...")), with the situation from the niche topic when the site barely mentions pain; those posts are not flagged for review.

### POST /api/inferir

Fills in screen 2 of onboarding from the site, without AI. Input: `{ "brand": { "...": "object from /api/brand" } }` or `{ "url": "cora.com.br" }`. Output (`SugestoesOnboarding`, real example for Cora):

```json
{
  "nicho": "fintech",
  "publico_alvo": "Donos de pequenas empresas e MEIs que pagam tarifa no banco tradicional e cuidam do financeiro pelo celular, entre um cliente e outro.",
  "objetivos": ["gerar_clientes", "autoridade_founder"],
  "tom_de_voz": { "formal_descontraido": 0.74, "tecnico_simples": 0.75, "serio_humor": 0.26, "cauteloso_provocador": 0.36 },
  "exemplo_tom": "Olha o que mudou quando a gente simplificou esse processo.",
  "formatos": ["carrossel", "citacao", "dado_de_impacto", "bastidor"],
  "frequencia": "constante",
  "porque_frequencia": "5 posts por semana dão constância para o algoritmo e ainda cabem na rotina de um founder."
}
```

`nicho` uses the app's ids (`saas-b2b`, `fintech`, `healthtech`, `edtech`, `ecommerce-dtc`). `publico_alvo` is an editable sentence, never empty: the audience of the topic detected in the site text plus the segments the site names literally (SMBs, MEIs, accountants, clinics...). Goals come from words on the site (jobs, launch, B2B), at most 2. Tone sliders come from the use of "você" (the informal "you"), informality, exclamation marks and technical jargon. Formats come from the niche's curated base, with carousel always included and impact data only if the site has a real number. Frequency is `constante`, or `leve` when the focus is authority and the site is lean. Errors: 400 for invalid input, 422 for an address that cannot be read.

### POST /api/concorrentes

Suggests up to 5 competitors or references for the settings screen. Input: `{ "brand": { "...": "object from /api/brand or from the company without a site" }, "publico": "optional, up to 300 characters" }`, with the same minimal check as `/api/inferir` (`brandParaInferencia`). Output:

```json
{
  "sugestoes": [
    { "nome": "Feegow", "url": "https://feegow.com.br/", "motivo": "Software de gestão para clínicas.", "fonte": "ia" },
    { "nome": "a healthtech founder", "url": "https://pt.linkedin.com/posts/...", "motivo": "Referência do nicho na nossa base curada, com post verificado.", "fonte": "base_nicho" }
  ]
}
```

With AI configured (`src/lib/motor/concorrentes.ts`): one small call asks for real companies in the same market in Brazil, with the official site and a one-line reason, JSON only. Each site goes through the safe fetch (no internal network, 3 s at most, in parallel); a site that does not respond, returns 404 or repeats a domain is dropped, and the company itself never gets in (a bot block, 403, counts as a site that exists). These come out with `fonte: "ia"`. Whatever is missing to reach 5 comes from the niche's curated base (`palpiteNicho`, with the stated niche applying for those without a site): verified items with author and `link_fonte`, one per author, without the brand itself, with `fonte: "base_nicho"`. Without AI, with the AI past its deadline (12 s), with an error or with no confirmed site, the response is the base only. Example companies (demo) use only the base, instantly and without network. No URL is invented. In-memory limit per instance: `LIMITE_CONCORRENTES_POR_IP` (default 10) and `LIMITE_CONCORRENTES_DIA` (default 200) AI calls per day; beyond that, base only. The route never returns an error for an AI or network failure; 400 only for invalid input.

### GET /api/analise/{id}

Returns a saved analysis (or one of the demos, with `demo-cora`, `demo-pipefy`, `demo-sallve`). `404` if it does not exist; without Supabase, analyses made in production may expire.

### GET /api/render/{postId}

Returns the art PNG. Query parameters, all optional:

| Parameter | Values | Default |
| --- | --- | --- |
| `slide` | slide index (carousel) | `0` |
| `tamanho` | `feed` (1080x1350), `quadrado` (1080x1080), `linkedin` (1200x627), `x` (1600x900) | by the post's network; carousel always `feed` |
| `template` | one of the 8 templates; the content is re-adapted without AI | the post's own |
| `cor` | hex of the main color, e.g. `%23ff4a1c` | the brand's primary |
| `foto` | URL of a photo for the `bastidor` template | none |
| `d` | base64url of `{ "post": PostGerado without captions, "brand": minimal profile }` | used when the analysis is not saved |

Examples: `https://social-ai-beige.vercel.app/api/render/cora-p1?slide=2`, `https://social-ai-beige.vercel.app/api/render/pipefy-p3?tamanho=x`, `https://social-ai-beige.vercel.app/api/render/sallve-p1?template=citacao&cor=%23111111`.

Contrast is guaranteed automatically: every text and background pair goes through a WCAG check and is adjusted if it fails. Brand fonts come from Google Fonts; offline, it uses the embedded fonts.

### GET /api/demo

Lists the example companies: `[{ "id": "demo-cora", "nome": "Cora", "url": "...", "dominio": "cora.com.br", "nicho": "fintech", "cor": "#fe3e6d", "posts": 8 }]`.

### POST /api/feedback

Records a decision (approve or reject) or the result of a published post. The `tipo` field defines the format.

Decision:

```json
{
  "tipo": "decisao",
  "analise_id": "demo-cora",
  "post_id": "cora-p1",
  "dominio": "cora.com.br",
  "nicho": "fintech",
  "formato": "carrossel",
  "template": "capa-gancho",
  "padrao": "carrossel--erro-comum",
  "rede": "instagram",
  "decisao": "aprovado"
}
```

`decisao` is `aprovado` or `pulado` (the Reject button records `pulado`). `nicho` and `formato` must be known values; `padrao` is optional (default `""`).

Result:

```json
{
  "tipo": "resultado",
  "analise_id": "demo-cora",
  "post_id": "cora-p1",
  "dominio": "cora.com.br",
  "formato": "carrossel",
  "alcance": 1800,
  "curtidas": 95,
  "comentarios": 7,
  "salvamentos": 12,
  "compartilhamentos": 3
}
```

The numbers are integers from 0 to 1 billion, or `null` when the founder did not report them. `compartilhamentos` is optional (the column was added to `metricas` later). The `dominio` is stored in lowercase.

Output: `{ "ok": true }`. Errors: `400` for invalid data, `503` when storage fails. With Supabase, decisions go to the `feedback` table and results to `metricas`; without Supabase, to `.data/` (or `/tmp` on Vercel).

### GET /api/feedback?dominio={dominio}

Per-format summary for a brand. Counts only the most recent decision for each post and the most recent result for each post. Formats sorted by approval rate.

```json
{
  "total": 5,
  "aprovados": 3,
  "formatos": [
    { "formato": "carrossel", "aprovados": 2, "pulados": 0, "taxa": 1, "engajamento": 0.0633, "publicados": 1 },
    { "formato": "citacao", "aprovados": 1, "pulados": 2, "taxa": 0.3333, "engajamento": null, "publicados": 0 }
  ]
}
```

Illustrative example. `taxa` and `engajamento` range from 0 to 1. `engajamento` is `null` when no post of that format has a reported reach. Error: `400` without `dominio`.

### GET /api/radar?nicho={nicho}

Niche signals from the curated base (file plus Supabase). Niches: `saas-b2b`, `fintech`, `healthtech`, `edtech`, `ecommerce-dtc`.

Output (abridged, fintech with the current base):

```json
{
  "nicho": "fintech",
  "totalBase": 15,
  "frequencias": { "print-tweet--prova-social": 2, "carrossel--erro-comum": 1, "imagem-unica--polemica": 1 },
  "outliers": [
    {
      "id": "fintech-03",
      "gancho": "Fomos eleitos a marca de banco número 1 do mundo. E não foi por causa de anúncio.",
      "autor": "a fintech co-founder (Nubank)",
      "rede": "linkedin",
      "formato": "imagem-unica",
      "link": "https://www.linkedin.com/posts/...",
      "curtidas": 1323,
      "multiplo": 1.64
    }
  ]
}
```

`frequencias` counts the niche's items per pattern (`formato--tipo_gancho`). An outlier only gets in if the item is `verificado`, has likes read at the source and a `link_fonte`. The median is computed over those items, and those that reach 1.5x of it get in, from the highest `multiplo` to the lowest. Error: `400` without a valid niche.

### POST /api/validacao

```json
{
  "email": "founder@startup.com.br",
  "analise_id": "demo-cora",
  "respostas": {
    "quem_cuida": "Eu mesmo, sozinho",
    "horas_semana": "De 1 a 3 horas",
    "dor": "4",
    "usaria": "Sim, com pequenos ajustes",
    "pagaria": "De R$ 51 a R$ 150",
    "comentario": "..."
  }
}
```

`GET /api/validacao` (admin) lists the answers.

### POST /api/lista-de-espera

Waitlist signup. Input:

```json
{ "empresa": "Rota ERP", "email": "voce@suaempresa.com", "website": "" }
```

`empresa` from 2 to 120 characters, `email` valid up to 254 (stored in lowercase). `website` is a hidden anti-bot field: if it comes filled in, the route responds 400. A body above 2 KB responds 413.

Output: `{ "ok": true }`. Writes to `leads` with `origem = 'lista-de-espera'`. It only confirms with Supabase configured: without a database, or if the write fails, it responds 503 with `erro` and the form does not show success. It does not merge repeated signups and does not send a confirmation email.

### Admin routes

All require the `x-admin-password` header to equal `ADMIN_PASSWORD` and respond 401 with `erro` when it is missing or wrong. Without `ADMIN_PASSWORD`, they open only in local development.

`GET /api/admin/verificar`: `{ "ok": true }` with the correct password. This is what the admin password screen uses; each error waits 400 ms before responding.

`GET /api/admin/lista-de-espera`: the list's signups, newest first, without merging repeated emails.

```json
{
  "itens": [{ "empresa": "Rota ERP", "email": "voce@suaempresa.com", "criado_em": "2026-09-26T22:10:00.000Z" }],
  "total": 1,
  "armazenamento": "supabase",
  "persistente": true
}
```

`persistente` is `false` when there is no Supabase. A read failure responds 500.

`GET` and `POST /api/admin/virais`: lists the base and the pattern catalog; registers or updates an item, validated with the curation rules (verified requires a source, a metric requires a note on where it was read, no em dashes).

`GET`, `POST` and `DELETE /api/admin/entrevistas`: list, save and remove interviews; every response includes `numeros`, the pitch indicators computed only from what was recorded.

## Opportunity Score

Outside the current dashboard: only the Ideas of the day deck (`IdeiasEMetricas.tsx`), which is not on screen, uses the score. Computed in the browser by `pontuar` in `src/lib/oportunidade.ts`, from 0 to 100, with three signals the product can measure today:

- **Pattern strength in the niche (40%).** Frequency of the post's `padrao_inspirador` in the curated base, relative to the niche's most frequent pattern: `0.25 + 0.75 x freq / freqMax`. Without radar data, it stays at 0.5.
- **Fit with the brand (40%).** The founder's approvals in the same format with smoothing: `(approved + 1) / (decisions + 2)`, which gives 50% with no history. If there are results with reach in the format, it blends 70% of that with 30% of the reported engagement (5% engagement or more counts as full marks).
- **Freshness (20%).** `1 / (1 + 0.5 x recent approvals of the format)`, looking at the last 10 decisions. Avoids repeating the format that was just approved.

Each signal produces a text reason only when there is a real number behind it (for example, "You approved 2 of 3 carousel ideas."). A tie in the score is broken by the post id.

**Next steps, not yet implemented.** Trend velocity: the score does not measure whether a pattern is growing, because that requires a time series from the networks, and the curated base is a snapshot. Integration with the Instagram, LinkedIn and X APIs: today the metrics of published posts are typed in by the founder.

## Data

Supabase, provisioned through the Vercel Marketplace (variables in `DEPLOY.md`) with `supabase/schema.sql` applied: `virais`, `analises` (cache), `uso` (demo limit), `leads` (waitlist signups carry `origem = 'lista-de-espera'`), `validacao`, `entrevistas`, `feedback` (approve and reject decisions), `metricas` (reported post results) and the public bucket `posts`. Without Supabase, everything goes to `.data/` locally (or to `/tmp` on Vercel, which is temporary).

The viral base is versioned in `data/virais/<nicho>/itens.json` and the catalog in `data/virais/catalogo.json` (`npm run virais:catalogo`). Demos live in `data/demo/`, generated by `npm run demo:gerar` from `data/demo/conteudo/`.
