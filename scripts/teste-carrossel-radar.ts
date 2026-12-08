// Teste cego da Rodada 9: quem lê melhor os carrosséis e posts de imagem do radar. Claude Haiku 4.5 (hoje) x Claude
// Sonnet 5.5 x Gemini 3.8 Flash, com o mesmo pedido, as mesmas imagens e a mesma leitura de produção. Método, gabarito
// e regra de decisão em docs/pesquisa/teste-carrossel-radar.md (escritos antes de rodar). Só leitura no banco e nenhuma
// chamada à Meta: as imagens vêm dos links que a API oficial devolveu na coleta. Imagens de terceiros e respostas ficam
// em .teste-gemini/ (fora do git). O custo vai para o custos_ia como prova:teste-carrossel-radar.
//
//   npx tsx --tsconfig tsconfig.json scripts/teste-carrossel-radar.ts preparar
//   npx tsx --tsconfig tsconfig.json scripts/teste-carrossel-radar.ts rodar --braco haiku|sonnet|gemini [--so 1]
//   npx tsx --tsconfig tsconfig.json scripts/teste-carrossel-radar.ts cega
//   npx tsx --tsconfig tsconfig.json scripts/teste-carrossel-radar.ts nota
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createHash, randomInt } from "node:crypto";

for (const l of readFileSync(".env.local", "utf8").split("\n")) {
  const m = l.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
}

const PASTA = ".teste-gemini/carrossel";
const GASTO = ".teste-gemini/gasto.json";
const TETO_USD = 1.05;
const MODELO_GEMINI = process.env.GEMINI_MODEL_TESTE?.trim() || "gemini-3.8-flash";
const BRACOS = ["haiku", "sonnet", "gemini"] as const;
type Braco = (typeof BRACOS)[number];

const arg = (n: string) => {
  const i = process.argv.indexOf(n);
  return i >= 0 ? process.argv[i + 1] : undefined;
};
const ler = <T>(f: string, padrao: T): T => (existsSync(f) ? (JSON.parse(readFileSync(f, "utf8")) as T) : padrao);
const gravar = (f: string, v: unknown) => writeFileSync(f, JSON.stringify(v, null, 2));

/** Gasto do teste, somado entre execuções. Para antes de passar do teto. */
function gasto(): number {
  return ler<Record<string, number>>(GASTO, {}).carrossel ?? 0;
}
function somarGasto(usd: number) {
  const g = ler<Record<string, number>>(GASTO, {});
  g.carrossel = Math.round(((g.carrossel ?? 0) + usd) * 1e6) / 1e6;
  gravar(GASTO, g);
}

interface PostDoTeste {
  rotulo: string;
  permalink: string | null;
  arquivos: Record<string, string>;
  post: import("@/lib/radar/analise").PostPendente;
}

// ---------- preparar ----------

async function preparar() {
  const { createClient } = await import("@supabase/supabase-js");
  const sharp = (await import("sharp")).default;
  const { urlsDoPost } = await import("@/lib/radar/analise");
  const c = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
  const desde = new Date(Date.now() - 48 * 3_600_000).toISOString();
  const { data, error } = await c
    .from("nicho_posts")
    .select("id,nicho,usuario,media_type,media_product_type,legenda,permalink,media_url,thumbnail_url,filhos_urls,curtidas,comentarios,visualizacoes,multiplo,seguidores_na_leitura,idioma")
    .eq("viral", true)
    .in("media_type", ["CAROUSEL_ALBUM", "IMAGE"])
    .gte("lido_em", desde)
    .not("legenda", "is", null)
    .order("multiplo", { ascending: false })
    .limit(400);
  if (error) throw error;
  // Português primeiro (o produto é para founder brasileiro), na ordem do múltiplo.
  const linhas = [...(data ?? [])].sort((a, b) => Number(b.idioma === "pt") - Number(a.idioma === "pt"));
  const quer = { CAROUSEL_ALBUM: 14, IMAGE: 6 } as Record<string, number>;
  const porPerfil = new Map<string, number>();
  const porNicho = new Map<string, number>();
  const escolhidos: PostDoTeste[] = [];
  mkdirSync(`${PASTA}/imagens`, { recursive: true });
  for (const r of linhas) {
    if (escolhidos.length >= 20) break;
    const tipo = r.media_type as string;
    if (!quer[tipo]) continue;
    if (tipo === "CAROUSEL_ALBUM" && (r.filhos_urls ?? []).length < 3) continue;
    if ((porPerfil.get(r.usuario) ?? 0) >= 2 || (porNicho.get(r.nicho) ?? 0) >= 3) continue;
    const post = {
      id: r.id, nicho: r.nicho, usuario: r.usuario, media_type: r.media_type, media_product_type: r.media_product_type, legenda: r.legenda,
      media_url: r.media_url, thumbnail_url: r.thumbnail_url, filhos_urls: r.filhos_urls ?? [], curtidas: r.curtidas, comentarios: r.comentarios,
      visualizacoes: r.visualizacoes, multiplo: r.multiplo, seguidores_na_leitura: r.seguidores_na_leitura,
    };
    // As mesmas URLs que a análise de produção baixa (capa e as lâminas guardadas).
    const urls = urlsDoPost(post);
    const arquivos: Record<string, string> = {};
    let ok = true;
    for (const [i, u] of urls.entries()) {
      try {
        const res = await fetch(u, { signal: AbortSignal.timeout(15_000) });
        if (!res.ok) throw new Error(String(res.status));
        const bruto = Buffer.from(await res.arrayBuffer());
        const nome = `${PASTA}/imagens/${createHash("sha1").update(r.id).digest("hex").slice(0, 10)}-${i}.jpg`;
        // Cópia em JPEG para o revisor olhar; a análise recebe os bytes originais (lidos de .bin).
        writeFileSync(`${nome}.bin`, bruto);
        await sharp(bruto).rotate().resize({ width: 1080, height: 1350, fit: "inside", withoutEnlargement: true }).jpeg({ quality: 82 }).toFile(nome);
        arquivos[u] = nome;
      } catch {
        ok = false;
        break;
      }
    }
    if (!ok) continue;
    quer[tipo]--;
    porPerfil.set(r.usuario, (porPerfil.get(r.usuario) ?? 0) + 1);
    porNicho.set(r.nicho, (porNicho.get(r.nicho) ?? 0) + 1);
    escolhidos.push({ rotulo: `P${String(escolhidos.length + 1).padStart(2, "0")}`, permalink: r.permalink, arquivos, post });
  }
  gravar(`${PASTA}/posts.json`, escolhidos);
  // Material do gabarito: só imagens e legenda (nenhuma resposta existe ainda).
  const md = escolhidos.map((e) => [
    `## ${e.rotulo} (${e.post.nicho}, ${e.post.media_type === "IMAGE" ? "imagem única" : `carrossel, ${Object.keys(e.arquivos).length} lâminas guardadas`})`,
    `Perfil: @${e.post.usuario}. Imagens, na ordem: ${Object.values(e.arquivos).map((f) => `${process.cwd()}/${f}`).join(" ; ")}`,
    `Legenda:\n"""\n${(e.post.legenda ?? "").slice(0, 1800)}\n"""`,
  ].join("\n")).join("\n\n");
  writeFileSync(`${PASTA}/para-gabarito.md`, md);
  console.log(`${escolhidos.length} posts (${escolhidos.filter((e) => e.post.media_type === "CAROUSEL_ALBUM").length} carrosséis), em ${PASTA}/posts.json`);
  console.log(escolhidos.map((e) => `${e.rotulo} ${e.post.nicho} @${e.post.usuario} ${e.post.media_type} ${e.post.multiplo?.toFixed(1)}x`).join("\n"));
}

// ---------- rodar ----------

interface Resposta {
  rotulo: string;
  ok: boolean;
  analise: unknown;
  erro?: string;
  dolares: number;
  ms: number;
}

async function rodar() {
  const braco = arg("--braco") as Braco;
  if (!BRACOS.includes(braco)) throw new Error("Use --braco haiku, sonnet ou gemini.");
  const so = Number(arg("--so") ?? 0);
  if (braco === "sonnet") process.env.ANTHROPIC_MODEL = "claude-sonnet-5-5";
  else delete process.env.ANTHROPIC_MODEL;
  const { analisarViral, imagensDoPost, lerAnaliseViral, pedidoDaAnalise, semPadrao, SISTEMA_ANALISE_VIRAL } = await import("@/lib/radar/analise");
  const { provedorConfigurado } = await import("@/lib/llm");
  const { extrairJson } = await import("@/lib/engine/schema");
  const { custoGemini } = await import("@/lib/llm/gemini-video");
  const { registrarLinhaIa } = await import("@/lib/llm/medidor");

  const posts = ler<PostDoTeste[]>(`${PASTA}/posts.json`, []).slice(0, so || undefined);
  if (!posts.length) throw new Error("Rode preparar antes.");
  mkdirSync(`${PASTA}/respostas`, { recursive: true });
  const arquivo = `${PASTA}/respostas/${braco}${so ? "-piloto" : ""}.json`;
  const feitas = ler<Resposta[]>(arquivo, []);
  const llm = braco === "gemini" ? null : provedorConfigurado("rapido");
  if (braco !== "gemini" && !llm) throw new Error("Sem ANTHROPIC_API_KEY.");
  if (llm) console.log(`braço ${braco}: ${llm.nome}`);
  const chave = process.env.GEMINI_API_KEY;
  if (braco === "gemini" && !chave) throw new Error("Sem GEMINI_API_KEY.");

  async function gemini(p: PostDoTeste["post"], baixar: (u: string) => Promise<Buffer>) {
    const imagens = await imagensDoPost(p, baixar);
    const t0 = Date.now();
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODELO_GEMINI}:generateContent`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": chave! },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: SISTEMA_ANALISE_VIRAL }] },
        // A mesma ordem do provedor Gemini do app (partesGemini): o pedido e depois as imagens.
        contents: [{ role: "user", parts: [{ text: pedidoDaAnalise(p, imagens.length) }, ...imagens.map((b) => ({ inlineData: { mimeType: "image/jpeg", data: b.toString("base64") } }))] }],
        generationConfig: { responseMimeType: "application/json", temperature: 0, maxOutputTokens: 6000 },
      }),
      signal: AbortSignal.timeout(90_000),
    });
    if (!res.ok) throw new Error(`Gemini HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
    const data = (await res.json()) as {
      candidates?: { finishReason?: string; content?: { parts?: { text?: string; thought?: boolean }[] } }[];
      usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number };
    };
    const u = data.usageMetadata ?? {};
    const tokens = { entrada: u.promptTokenCount ?? 0, saida: (u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0) };
    registrarLinhaIa(`[ia] anexos ${MODELO_GEMINI} entrada=${tokens.entrada} saida=${tokens.saida} ${Date.now() - t0}ms`);
    const dolares = custoGemini(MODELO_GEMINI, tokens);
    const texto = data.candidates?.[0]?.content?.parts?.filter((x) => !x.thought).map((x) => x.text ?? "").join("") ?? "";
    let bruto: unknown = null;
    try {
      bruto = extrairJson(texto);
    } catch {
      return { analise: null, dolares, erro: "resposta sem JSON" };
    }
    if (Array.isArray(bruto) && bruto.length === 1) bruto = bruto[0];
    if (semPadrao(bruto)) return { analise: null, dolares, erro: "sem_padrao" };
    const analise = lerAnaliseViral(bruto, p);
    return { analise, dolares, erro: analise ? undefined : "fora do formato" };
  }

  const fila = posts.filter((e) => !feitas.some((f) => f.rotulo === e.rotulo));
  let i = 0;
  const trabalhar = async () => {
    for (let e = fila[i++]; e; e = fila[i++]) {
      if (gasto() > TETO_USD - 0.05) {
        console.log("Teto do teste atingido: parando.");
        return;
      }
      const baixar = async (u: string) => readFileSync(`${e.arquivos[u]}.bin`);
      const t0 = Date.now();
      let r: Resposta;
      try {
        if (braco === "gemini") {
          const g = await gemini(e.post, baixar);
          r = { rotulo: e.rotulo, ok: !!g.analise, analise: g.analise, erro: g.erro, dolares: g.dolares, ms: Date.now() - t0 };
        } else {
          const a = await analisarViral(e.post, llm!, baixar);
          r = { rotulo: e.rotulo, ok: true, analise: a.analise, dolares: a.dolares, ms: Date.now() - t0 };
        }
      } catch (x) {
        r = { rotulo: e.rotulo, ok: false, analise: null, erro: x instanceof Error ? x.message.slice(0, 200) : "erro", dolares: (x as { dolares?: number }).dolares ?? 0, ms: Date.now() - t0 };
      }
      somarGasto(r.dolares);
      feitas.push(r);
      gravar(arquivo, feitas);
      console.log(`${braco} ${r.rotulo} ${r.ok ? "ok" : `FALHOU (${r.erro})`} US$ ${r.dolares.toFixed(4)} ${(r.ms / 1000).toFixed(1)} s · gasto do teste US$ ${gasto().toFixed(3)}`);
    }
  };
  await Promise.all([trabalhar(), trabalhar(), trabalhar()]);
  // O livro grava sem esperar: dá tempo de as últimas linhas chegarem ao banco.
  await new Promise((r) => setTimeout(r, 3000));
}

// ---------- cega ----------

/** O que o revisor vê de cada resposta: o que o founder e o motor usam, sem nada que denuncie o modelo. */
function resumoDaResposta(a: Record<string, unknown> | null, erro?: string): string {
  if (!a && /sem_padrao|sem ideia/.test(erro ?? "")) return "(sem análise: o modelo respondeu que o post não tem ideia legível para aprender)";
  if (!a) return "(resposta inválida: não passou na leitura de produção)";
  const pv = (a.padrao_visual ?? {}) as Record<string, unknown>;
  return [
    `- formato: ${a.formato}; tipo de gancho: ${a.tipo_gancho}`,
    `- texto da capa: "${a.texto_gancho}"`,
    `- estrutura:\n${((a.estrutura as string[]) ?? []).map((l) => `  - ${l}`).join("\n")}`,
    `- visual: fundo ${pv.fundo}; ${pv.estilo}`,
    `- motivo de salvar: ${a.gatilho_salvar}; de compartilhar: ${a.gatilho_compartilhar}; emoção: ${a.emocao}`,
    `- serve de modelo: ${a.serve_de_modelo ? "sim" : `não (${a.motivo_nao_modelo ?? "sem motivo"})`}; depende de: ${((a.depende_de as string[]) ?? []).join(", ")}`,
    `- por que: "${a.por_que}"`,
  ].join("\n");
}

function cega() {
  const posts = ler<PostDoTeste[]>(`${PASTA}/posts.json`, []);
  const respostas = Object.fromEntries(BRACOS.map((b) => [b, ler<Resposta[]>(`${PASTA}/respostas/${b}.json`, [])]));
  const gabarito = readFileSync(`${PASTA}/gabarito.md`, "utf8");
  const chave: Record<string, Record<string, Braco>> = {};
  const blocos = posts.map((e) => {
    const ordem = [...BRACOS];
    for (let i = ordem.length - 1; i > 0; i--) {
      const j = randomInt(i + 1);
      [ordem[i], ordem[j]] = [ordem[j], ordem[i]];
    }
    chave[e.rotulo] = Object.fromEntries(ordem.map((b, i) => ["ABC"[i], b]));
    const resp = ordem.map((b, i) => {
      const r = respostas[b].find((x) => x.rotulo === e.rotulo);
      return `### Resposta ${"ABC"[i]}\n${resumoDaResposta((r?.analise as Record<string, unknown>) ?? null, r?.erro)}`;
    });
    return [
      `## ${e.rotulo} (${e.post.nicho}, ${e.post.media_type === "IMAGE" ? "imagem única" : `carrossel, ${Object.keys(e.arquivos).length} lâminas guardadas`})`,
      `Imagens, na ordem: ${Object.values(e.arquivos).map((f) => `${process.cwd()}/${f}`).join(" ; ")}`,
      `Legenda:\n"""\n${(e.post.legenda ?? "").slice(0, 1800)}\n"""`,
      ...resp,
    ].join("\n");
  });
  writeFileSync(`${PASTA}/para-revisor.md`, `# Gabarito (anotado antes, sem ver as respostas)\n\n${gabarito}\n\n# Respostas a avaliar\n\n${blocos.join("\n\n")}`);
  gravar(`${PASTA}/chave.json`, chave);
  console.log(`Material do revisor em ${PASTA}/para-revisor.md; chave em ${PASTA}/chave.json (não mostrar ao revisor).`);
}

// ---------- nota ----------

interface NotaPost {
  post: string;
  respostas: Record<"A" | "B" | "C", { gancho: number; estrutura: number; motivo: number; modelo: number; erro_grave: boolean; obs?: string }>;
}

function nota() {
  const chave = ler<Record<string, Record<string, Braco>>>(`${PASTA}/chave.json`, {});
  const notas = ler<NotaPost[]>(`${PASTA}/notas.json`, []);
  const respostas = Object.fromEntries(BRACOS.map((b) => [b, ler<Resposta[]>(`${PASTA}/respostas/${b}.json`, [])]));
  const soma = Object.fromEntries(BRACOS.map((b) => [b, { pontos: 0, max: 0, gancho: 0, estrutura: 0, motivo: 0, modelo: 0, graves: 0, n: 0 }]));
  for (const n of notas) {
    for (const [rot, v] of Object.entries(n.respostas)) {
      const b = chave[n.post]?.[rot];
      if (!b) continue;
      const s = soma[b];
      s.gancho += v.gancho;
      s.estrutura += v.estrutura;
      s.motivo += v.motivo;
      s.modelo += v.modelo;
      s.pontos += v.gancho + v.estrutura + v.motivo + v.modelo;
      s.max += 8;
      s.graves += v.erro_grave ? 1 : 0;
      s.n++;
    }
  }
  const mediana = (xs: number[]) => {
    const o = [...xs].sort((a, b) => a - b);
    return o.length ? o[Math.floor(o.length / 2)] : 0;
  };
  const linhas = BRACOS.map((b) => {
    const s = soma[b];
    const rs = respostas[b];
    const pct = (x: number) => Math.round((x / (2 * Math.max(1, s.n))) * 100);
    return {
      braco: b,
      nota: s.max ? Math.round((s.pontos / s.max) * 100) : 0,
      gancho: pct(s.gancho),
      estrutura: pct(s.estrutura),
      motivo: pct(s.motivo),
      modelo: pct(s.modelo),
      graves: s.graves,
      invalidas: rs.filter((r) => !r.ok).length,
      usd_post: rs.length ? Math.round((rs.reduce((t, r) => t + r.dolares, 0) / rs.length) * 10000) / 10000 : 0,
      tempo_mediana_s: Math.round(mediana(rs.map((r) => r.ms)) / 100) / 10,
    };
  });
  console.table(linhas);
  gravar(`${PASTA}/resultado.json`, linhas);
}

const cmd = process.argv[2];
const acoes: Record<string, () => unknown> = { preparar, rodar, cega, nota };
if (!acoes[cmd]) throw new Error("Use preparar, rodar, cega ou nota.");
Promise.resolve(acoes[cmd]()).catch((e) => {
  console.error(e);
  process.exit(1);
});
