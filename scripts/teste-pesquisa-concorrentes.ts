// Teste cego da Rodada 9: pesquisa de concorrentes com Claude Sonnet 5 e a busca na web básica (hoje) x Gemini 3.8
// Flash com a busca do Google. Mesmo sistema (SISTEMA_PESQUISA), mesmo pedido (montarPromptConcorrentes) e mesma
// leitura e conferência de sites da produção, em 5 empresas fictícias de data/qualidade/founders-ficticios/. Método e
// regra de decisão em docs/pesquisa/teste-pesquisa-concorrentes.md (escritos antes de rodar). Não grava a pesquisa no
// banco (buscarConcorrentes grava; aqui a leitura é repetida sem isso). O custo vai para o custos_ia como
// prova:teste-pesquisa-concorrentes. Respostas em .teste-gemini/concorrentes/ (fora do git).
//
//   npx tsx --tsconfig tsconfig.json scripts/teste-pesquisa-concorrentes.ts rodar --braco sonnet|gemini [--so 1]
//   npx tsx --tsconfig tsconfig.json scripts/teste-pesquisa-concorrentes.ts cega
//   npx tsx --tsconfig tsconfig.json scripts/teste-pesquisa-concorrentes.ts nota
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { randomInt } from "node:crypto";

for (const l of readFileSync(".env.local", "utf8").split("\n")) {
  const m = l.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
}

const PASTA = ".teste-gemini/concorrentes";
const GASTO = ".teste-gemini/gasto.json";
const TETO_USD = 1.35;
const MODELO_GEMINI = process.env.GEMINI_MODEL_TESTE?.trim() || "gemini-3.8-flash";
/** Busca do Google no Gemini: 5.000 pedidos grátis por mês (todos os Gemini 3.x), depois US$ 14 por mil (01/10/2026). */
const BUSCA_GOOGLE_USD = 0.014;
const EMPRESAS = ["saas-b2b", "fintech", "ecommerce-dtc", "contabilidade", "turismo"];
const BRACOS = ["sonnet", "gemini"] as const;
type Braco = (typeof BRACOS)[number];

const arg = (n: string) => {
  const i = process.argv.indexOf(n);
  return i >= 0 ? process.argv[i + 1] : undefined;
};
const ler = <T>(f: string, padrao: T): T => (existsSync(f) ? (JSON.parse(readFileSync(f, "utf8")) as T) : padrao);
const gravar = (f: string, v: unknown) => writeFileSync(f, JSON.stringify(v, null, 2));
function gasto(): number {
  return ler<Record<string, number>>(GASTO, {}).concorrentes ?? 0;
}
function somarGasto(usd: number) {
  const g = ler<Record<string, number>>(GASTO, {});
  g.concorrentes = Math.round(((g.concorrentes ?? 0) + usd) * 1e6) / 1e6;
  gravar(GASTO, g);
}

interface Ficticio {
  nicho: string;
  empresa: { nome: string; cidade: string; titulo_site: string; descricao_site: string; secoes_site: string[]; paragrafos_site: string[] };
  publico_alvo?: string;
}

/** O perfil de marca de quem não tem site, com o texto do site fictício nos mesmos campos que a leitura de site enche. */
async function marcaDe(f: Ficticio) {
  const { brandSemSite } = await import("@/lib/brand/sem-site");
  const base = brandSemSite({ nome: f.empresa.nome, descricao: `${f.empresa.descricao_site} Fica em ${f.empresa.cidade}.`, publico: f.publico_alvo });
  return { ...base, title: f.empresa.titulo_site, headings: { ...base.headings, h1: [f.empresa.titulo_site], h2: f.empresa.secoes_site }, paragrafos: f.empresa.paragrafos_site };
}

interface Link {
  url: string;
  status: number | string;
  abre: boolean;
}

/** Abre o link (GET, 8 s, segue redirecionamento) e anota o status. Recusa de robô (403, 429) conta como "existe". */
async function abrir(url: string): Promise<Link> {
  try {
    const r = await fetch(url, { redirect: "follow", signal: AbortSignal.timeout(8000), headers: { "user-agent": "Mozilla/5.0 (Macintosh) teste-vozel" } });
    return { url, status: r.status, abre: r.status < 400 || r.status === 403 || r.status === 429 };
  } catch (e) {
    return { url, status: e instanceof Error ? e.name : "erro", abre: false };
  }
}

interface Resultado {
  nicho: string;
  empresa: string;
  ok: boolean;
  erro?: string;
  dolares: number;
  buscas: number;
  ms: number;
  texto: string;
  confirmados: { nome: string; url: string; motivo: string; o_que_publica: string; confianca: string }[];
  descartados: { nome: string; url: string; motivo: string }[];
  pesquisa: unknown;
  links: Link[];
}

async function rodar() {
  const braco = arg("--braco") as Braco;
  if (!BRACOS.includes(braco)) throw new Error("Use --braco sonnet ou gemini.");
  const so = Number(arg("--so") ?? 0);
  const { SISTEMA_PESQUISA, MAX_BUSCAS, PRAZO_PESQUISA_MS, PRAZO_SITE_MS, MAX_SUGESTOES, montarPromptConcorrentes, lerSugestoesIA, lerPesquisaIA, siteResponde } = await import("@/lib/motor/concorrentes");
  const { provedorConfigurado } = await import("@/lib/llm");
  const { medirCusto, registrarLinhaIa } = await import("@/lib/llm/medidor");
  const { custoGemini } = await import("@/lib/llm/gemini-video");
  const { normalizeUrl } = await import("@/lib/brand/fetch");
  const { hostDe } = await import("@/lib/motor/benchmark");

  mkdirSync(PASTA, { recursive: true });
  const arquivo = `${PASTA}/${braco}${so ? "-piloto" : ""}.json`;
  const feitas = ler<Resultado[]>(arquivo, []);
  const llm = braco === "sonnet" ? provedorConfigurado("pesquisa") : null;
  if (braco === "sonnet" && !llm?.pesquisar) throw new Error("Sem Claude com busca.");
  if (llm) console.log(`braço ${braco}: ${llm.nome}`);

  /** Gemini com a busca do Google, no mesmo prazo da produção. Sem JSON no modo de busca: o texto é lido como na produção. */
  async function gemini(sistema: string, pedido: string): Promise<{ texto: string; dolares: number; buscas: number }> {
    const t0 = Date.now();
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODELO_GEMINI}:generateContent`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY! },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: sistema }] },
        contents: [{ role: "user", parts: [{ text: pedido }] }],
        tools: [{ google_search: {} }],
        generationConfig: { maxOutputTokens: 16000 },
      }),
      signal: AbortSignal.timeout(PRAZO_PESQUISA_MS),
    });
    if (!res.ok) throw new Error(`Gemini HTTP ${res.status}: ${(await res.text()).slice(0, 300)}`);
    const data = (await res.json()) as {
      candidates?: { finishReason?: string; content?: { parts?: { text?: string; thought?: boolean }[] }; groundingMetadata?: { webSearchQueries?: string[] } }[];
      usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number; toolUsePromptTokenCount?: number };
    };
    const c = data.candidates?.[0];
    const u = data.usageMetadata ?? {};
    // Os resultados da busca que entram no contexto também são cobrados como entrada.
    const tokens = { entrada: (u.promptTokenCount ?? 0) + (u.toolUsePromptTokenCount ?? 0), saida: (u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0) };
    const buscas = c?.groundingMetadata?.webSearchQueries?.length ?? 0;
    registrarLinhaIa(`[ia] pesquisar ${MODELO_GEMINI} entrada=${tokens.entrada} saida=${tokens.saida} buscas=${buscas} ${Date.now() - t0}ms`);
    if (buscas) console.info(`[ia] buscas: ${(c?.groundingMetadata?.webSearchQueries ?? []).join(" | ").slice(0, 600)}`);
    const texto = c?.content?.parts?.filter((p) => !p.thought).map((p) => p.text ?? "").join("") ?? "";
    return { texto, dolares: custoGemini(MODELO_GEMINI, tokens) + buscas * BUSCA_GOOGLE_USD, buscas };
  }

  const lista = EMPRESAS.slice(0, so || undefined);
  for (const nicho of lista) {
    if (feitas.some((f) => f.nicho === nicho)) continue;
    if (gasto() > TETO_USD - 0.12) {
      console.log("Teto do teste atingido: parando.");
      break;
    }
    const f = ler<Ficticio>(`data/qualidade/founders-ficticios/${nicho}.json`, null as unknown as Ficticio);
    const brand = await marcaDe(f);
    const pedido = montarPromptConcorrentes(brand as never, f.publico_alvo ?? null);
    const t0 = Date.now();
    let texto = "";
    let dolares = 0;
    let buscas = 0;
    let erro: string | undefined;
    try {
      if (braco === "sonnet") {
        const r = await medirCusto(() => llm!.pesquisar!(SISTEMA_PESQUISA, pedido, { maxBuscas: MAX_BUSCAS, prazoMs: PRAZO_PESQUISA_MS }));
        texto = r.valor;
        dolares = r.dolares;
      } else {
        ({ texto, dolares, buscas } = await gemini(SISTEMA_PESQUISA, pedido));
      }
    } catch (e) {
      erro = e instanceof Error ? e.message.slice(0, 200) : "erro";
    }
    const ms = Date.now() - t0;
    // A leitura e a conferência de sites de buscarConcorrentes, sem gravar a pesquisa.
    const lida = texto ? lerPesquisaIA(texto) : null;
    const candidatos: { nome: string; url: string; motivo: string; o_que_publica: string; confianca: string; host: string }[] = [];
    for (const s of texto ? lerSugestoesIA(texto) : []) {
      let url: string;
      try {
        url = normalizeUrl(s.url);
      } catch {
        continue;
      }
      const host = hostDe(url);
      if (!host || candidatos.some((c) => c.host === host)) continue;
      candidatos.push({ nome: s.nome, url, motivo: s.motivo, o_que_publica: s.o_que_publica ?? "", confianca: s.confianca ?? "media", host });
    }
    const respondem = await Promise.all(candidatos.map((c) => siteResponde(c.url, PRAZO_SITE_MS).catch(() => false)));
    const confirmados = candidatos.filter((_, i) => respondem[i]).slice(0, MAX_SUGESTOES).map(({ host: _h, ...c }) => c);
    const descartados = candidatos.filter((_, i) => !respondem[i]).map((c) => ({ nome: c.nome, url: c.url, motivo: "site não respondeu" }));
    // Links das fontes (em alta e virais): o revisor vê se abrem.
    const urlsFontes = [...(lida?.em_alta ?? []), ...(lida?.virais_ao_vivo ?? [])].map((x) => (x as { url?: string }).url).filter((u): u is string => !!u);
    const links = await Promise.all([...new Set(urlsFontes)].map(abrir));
    const ok = !!lida && (confirmados.length > 0 || (lida.em_alta?.length ?? 0) > 0);
    const r: Resultado = {
      nicho, empresa: f.empresa.nome, ok, erro: erro ?? (ok ? undefined : "sem JSON legível"), dolares, buscas, ms, texto: texto.slice(0, 20000),
      confirmados, descartados, pesquisa: lida, links,
    };
    somarGasto(dolares);
    feitas.push(r);
    gravar(arquivo, feitas);
    console.log(`${braco} ${nicho}: ${ok ? "ok" : `FALHOU (${r.erro})`}, ${confirmados.length} concorrentes (${descartados.length} sem site), ${lida?.em_alta?.length ?? 0} em alta, ${lida?.virais_ao_vivo?.length ?? 0} virais, ${links.filter((l) => l.abre).length}/${links.length} links abrem · US$ ${dolares.toFixed(4)} ${(ms / 1000).toFixed(0)} s · gasto do teste US$ ${gasto().toFixed(3)}`);
  }
  await new Promise((r) => setTimeout(r, 3000));
}

// ---------- cega ----------

function mostrar(r: Resultado | undefined): string {
  if (!r || !r.ok) return "(pesquisa inválida: não voltou em JSON legível no prazo)";
  const p = (r.pesquisa ?? {}) as { mercado?: string; em_alta?: Record<string, string>[]; virais_ao_vivo?: Record<string, string>[] };
  const abre = (u?: string) => (u ? ` [link ${r.links.find((l) => l.url === u)?.abre ? "abre" : "NÃO abre"}]` : " [sem link]");
  return [
    `- mercado: ${p.mercado ?? ""}`,
    `- concorrentes (o que o founder veria; site conferido):`,
    ...(r.confirmados.length ? r.confirmados.map((c) => `  - ${c.nome}: ${c.url} (confiança ${c.confianca}). Motivo: ${c.motivo}${c.o_que_publica ? ` O que publica: ${c.o_que_publica}` : ""}`) : ["  - (nenhum)"]),
    ...(r.descartados.length ? [`- descartados pela conferência (site não respondeu): ${r.descartados.map((d) => `${d.nome} ${d.url}`).join("; ")}`] : []),
    `- em alta:`,
    ...((p.em_alta ?? []).length ? (p.em_alta ?? []).map((x) => `  - tema: ${x.tema}. Gancho: ${x.gancho}. Por quê: ${x.por_que}. Quem: ${x.quem}. ${x.url ?? ""}${abre(x.url)}`) : ["  - (nenhum)"]),
    `- virais ao vivo:`,
    ...((p.virais_ao_vivo ?? []).length ? (p.virais_ao_vivo ?? []).map((x) => `  - ${x.rede} ${x.formato}: "${x.gancho}". Por quê: ${x.por_que}. Quem: ${x.quem}. ${x.url ?? ""}${abre(x.url)}`) : ["  - (nenhum)"]),
  ].join("\n");
}

async function cega() {
  const { montarPromptConcorrentes } = await import("@/lib/motor/concorrentes");
  const res = Object.fromEntries(BRACOS.map((b) => [b, ler<Resultado[]>(`${PASTA}/${b}.json`, [])]));
  const chave: Record<string, Record<string, Braco>> = {};
  const blocos: string[] = [];
  for (const [i, nicho] of EMPRESAS.entries()) {
    const f = ler<Ficticio>(`data/qualidade/founders-ficticios/${nicho}.json`, null as unknown as Ficticio);
    const ordem = randomInt(2) ? (["sonnet", "gemini"] as Braco[]) : (["gemini", "sonnet"] as Braco[]);
    const rot = `E${i + 1}`;
    chave[rot] = { A: ordem[0], B: ordem[1] };
    blocos.push([
      `## ${rot}: ${f.empresa.nome} (${f.empresa.cidade})`,
      `O que a pesquisa recebeu (empresa fictícia, sem site):\n\`\`\`json\n${montarPromptConcorrentes((await marcaDe(f)) as never, f.publico_alvo ?? null)}\n\`\`\``,
      `### Pesquisa A\n${mostrar(res[ordem[0]].find((r) => r.nicho === nicho))}`,
      `### Pesquisa B\n${mostrar(res[ordem[1]].find((r) => r.nicho === nicho))}`,
    ].join("\n\n"));
  }
  writeFileSync(`${PASTA}/para-revisor.md`, blocos.join("\n\n"));
  gravar(`${PASTA}/chave.json`, chave);
  console.log(`Material em ${PASTA}/para-revisor.md; chave em ${PASTA}/chave.json (não mostrar ao revisor).`);
}

// ---------- nota ----------

interface NotaEmpresa {
  empresa: string;
  pesquisas: Record<"A" | "B", { reais: number; sem_inventar: number; fontes: number; utilidade: number; certos: number; errados: number; inventados: number; obs?: string }>;
}

function nota() {
  const chave = ler<Record<string, Record<string, Braco>>>(`${PASTA}/chave.json`, {});
  const notas = ler<NotaEmpresa[]>(`${PASTA}/notas.json`, []);
  const res = Object.fromEntries(BRACOS.map((b) => [b, ler<Resultado[]>(`${PASTA}/${b}.json`, [])]));
  const linhas = BRACOS.map((b) => {
    const minhas = notas.flatMap((n) => Object.entries(n.pesquisas).filter(([rot]) => chave[n.empresa]?.[rot] === b).map(([, v]) => v));
    const media = (k: keyof (typeof minhas)[number]) => Math.round((minhas.reduce((t, v) => t + Number(v[k]), 0) / Math.max(1, minhas.length)) * 10) / 10;
    const soma = (k: keyof (typeof minhas)[number]) => minhas.reduce((t, v) => t + Number(v[k]), 0);
    const rs = res[b];
    const links = rs.flatMap((r) => r.links);
    return {
      braco: b,
      nota: Math.round((minhas.reduce((t, v) => t + (v.reais + v.sem_inventar + v.fontes + v.utilidade) / 4, 0) / Math.max(1, minhas.length)) * 10) / 10,
      reais: media("reais"), sem_inventar: media("sem_inventar"), fontes: media("fontes"), utilidade: media("utilidade"),
      certos: soma("certos"), errados: soma("errados"), inventados: soma("inventados"),
      links_abrem: `${links.filter((l) => l.abre).length}/${links.length}`,
      invalidas: rs.filter((r) => !r.ok).length,
      usd_pesquisa: rs.length ? Math.round((rs.reduce((t, r) => t + r.dolares, 0) / rs.length) * 10000) / 10000 : 0,
      tempo_medio_s: rs.length ? Math.round(rs.reduce((t, r) => t + r.ms, 0) / rs.length / 1000) : 0,
    };
  });
  console.table(linhas);
  gravar(`${PASTA}/resultado.json`, linhas);
}

const cmd = process.argv[2];
const acoes: Record<string, () => unknown> = { rodar, cega, nota };
if (!acoes[cmd]) throw new Error("Use rodar, cega ou nota.");
Promise.resolve(acoes[cmd]()).catch((e) => {
  console.error(e);
  process.exit(1);
});
