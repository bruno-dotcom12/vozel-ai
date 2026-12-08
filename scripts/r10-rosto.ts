// Teste cego de provedor das fotos do founder (Rodada 10, prioridade 2 do Bruno; Prisma). As mesmas 6 cenas do produto
// (rosto/estilos.ts), com o mesmo prompt do produto (rosto/prompt.ts) e as mesmas 3 referências, em cada provedor:
//   openai  gpt-image-2 medium 1024x1536 pela função do produto (rosto/provedor.ts, gerarComReferencias);
//   gemini  gemini-3.1-flash-image (generateContent com as 3 fotos junto do texto, 2:3, 1K).
//   openai-v2  o mesmo gpt-image-2 com o prompt novo da Vitral (e86fc8a): promptDoRosto(estilo, indice), roupa por
//              variante e naturalidade. O braço "openai" foi feito com o prompt de antes (até cda74c3), em 01/10.
//   openai-v3  o prompt com o ajuste da banca 2 (mesma idade e proporções das referências, o sorriso dela), commit do
//              Maestro. O openai-v2 ficou gravado em disco; para refazer, só com o prompt.ts daquele commit.
// Higgsfield ficou fora: a conta do MCP está com 0 crédito e o rosto consistente lá é o treino de Soul ID, que pede de
// 5 a 20 fotos (temos 3 autorizadas). Registrado em docs/pesquisa/r10-rosto-provedores.md.
//
// Referências: SÓ as 3 capturas de validacao/fotos-founder/ (founder da NOZ, consentimento confirmado pelo Bruno em
// 29/09). Nunca outro rosto real. Imagens em data/qualidade/r10/rosto/ (fora do git: rosto de pessoa real).
//
//   npx tsx --tsconfig tsconfig.json scripts/r10-rosto.ts gerar --provedor openai|gemini|openai-v2
//   npx tsx --tsconfig tsconfig.json scripts/r10-rosto.ts cega [--bracos openai,openai-v2] [--pasta cega-v2]
//     (cópias sem metadado, no mesmo tamanho, com letras sorteadas)
// Custo no custos_ia como prova:r10-rosto (o livro tira o nome do script). Tetos: OpenAI US$ 1,50; Gemini US$ 1,50.
import { randomInt } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";

const RAIZ = process.cwd();
const REFS = path.join(RAIZ, "validacao/fotos-founder");
const PASTA = path.join(RAIZ, "data/qualidade/r10/rosto");
/** 6 dos 8 estilos do produto: frente, escritório, perfil (o ângulo mais difícil), rua, notebook e sério. */
export const ESTILOS = ["retrato-sorrindo", "meio-corpo-escritorio", "perfil-janela", "bracos-cruzados-rua", "cafe-notebook", "fundo-liso-serio"] as const;
const TETO: Record<string, number> = { openai: 1.5, gemini: 1.5, "openai-v2": 1, "openai-v3": 0.5 };
const MODELO_GEMINI = "gemini-3.1-flash-image";
/** Preço oficial do gemini-3.1-flash-image por 1M tokens (custo.ts, conferido em 01/10/2026). */
const PRECO_GEMINI = { entrada: 0.5, saida: 60 };

type Provedor = "openai" | "gemini" | "openai-v2" | "openai-v3";
interface Gerada {
  estilo: string;
  arquivo: string;
  usd: number;
  segundos: number;
  largura: number;
  altura: number;
}

function carregarEnv() {
  for (const l of readFileSync(path.join(RAIZ, ".env.local"), "utf8").split("\n")) {
    const m = l.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}

/** As referências como o produto prepara (rosto/index.ts): girada pelo EXIF, até 1536 px, JPEG 90. */
async function referencias(): Promise<Buffer[]> {
  const arqs = readdirSync(REFS).filter((f) => /\.(png|jpe?g)$/i.test(f)).sort();
  if (arqs.length !== 3) throw new Error(`Esperava as 3 fotos autorizadas em ${REFS}, achei ${arqs.length}.`);
  return Promise.all(arqs.map((f) => sharp(readFileSync(path.join(REFS, f))).rotate().resize({ width: 1536, height: 1536, fit: "inside", withoutEnlargement: true }).jpeg({ quality: 90 }).toBuffer()));
}

/** Gemini com as referências junto do texto. Custo pelo usageMetadata; a linha vai ao livro como "rosto". */
async function gerarGemini(prompt: string, refs: Buffer[]): Promise<{ bytes: Buffer; custo_usd: number; segundos: number }> {
  const { registrarLinhaIa } = await import("@/lib/llm/medidor");
  const chave = process.env.GEMINI_API_KEY?.trim();
  if (!chave) throw new Error("Sem GEMINI_API_KEY.");
  const t0 = Date.now();
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODELO_GEMINI}:generateContent`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-goog-api-key": chave },
    body: JSON.stringify({
      contents: [{ role: "user", parts: [...refs.map((b) => ({ inlineData: { mimeType: "image/jpeg", data: b.toString("base64") } })), { text: prompt }] }],
      generationConfig: { responseModalities: ["IMAGE"], imageConfig: { aspectRatio: "2:3", imageSize: "1K" } },
    }),
    signal: AbortSignal.timeout(180_000),
  });
  if (!res.ok) throw new Error(`Gemini HTTP ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const data = (await res.json()) as {
    candidates?: { finishReason?: string; content?: { parts?: { inlineData?: { data?: string }; thought?: boolean }[] } }[];
    promptFeedback?: { blockReason?: string };
    usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number };
  };
  const b64 = data.candidates?.[0]?.content?.parts?.find((p) => !p.thought && p.inlineData?.data)?.inlineData?.data;
  const u = data.usageMetadata ?? {};
  const entrada = u.promptTokenCount ?? 0;
  const saida = (u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0);
  const custo = Math.round(((entrada * PRECO_GEMINI.entrada + saida * PRECO_GEMINI.saida) / 1e6) * 10_000) / 10_000;
  const segundos = Math.round((Date.now() - t0) / 100) / 10;
  registrarLinhaIa(`[ia] rosto ${MODELO_GEMINI} 2:3 entrada_img=${entrada} saida=${saida} usd=${custo} ${Date.now() - t0}ms`);
  if (!b64) throw new Error(`Gemini sem imagem (${data.promptFeedback?.blockReason ?? data.candidates?.[0]?.finishReason ?? "?"})`);
  return { bytes: Buffer.from(b64, "base64"), custo_usd: custo, segundos };
}

async function gerar(provedor: Provedor) {
  const { promptDoRosto } = await import("@/lib/rosto/prompt");
  const { gerarComReferencias, configRosto } = await import("@/lib/rosto/provedor");
  const refs = await referencias();
  const dir = path.join(PASTA, provedor);
  mkdirSync(dir, { recursive: true });
  const arqMeta = path.join(dir, "meta.json");
  const meta: Gerada[] = existsSync(arqMeta) ? JSON.parse(readFileSync(arqMeta, "utf8")) : [];
  for (const estilo of ESTILOS) {
    if (meta.some((m) => m.estilo === estilo)) continue;
    const gasto = meta.reduce((s, m) => s + m.usd, 0);
    // Custo medido nas bancas: US$ 0,058 (gpt-image-2 medium) e 0,080 (Gemini); a folga cobre uma tentativa a mais.
    const passo = provedor === "gemini" ? 0.1 : 0.07;
    if (gasto + passo > TETO[provedor]) {
      console.log(`Parei antes de ${estilo}: ${provedor} já gastou US$ ${gasto.toFixed(3)} de ${TETO[provedor]}.`);
      break;
    }
    // O prompt novo recebe o índice da variante (a roupa muda de foto para foto); o antigo não tinha esse parâmetro.
    const prompt = (provedor === "openai-v2" || provedor === "openai-v3" ? promptDoRosto(estilo, ESTILOS.indexOf(estilo)) : promptDoRosto(estilo))!;
    try {
      const r = provedor !== "gemini" ? await gerarComReferencias({ prompt, referencias: refs }, configRosto()) : await gerarGemini(prompt, refs);
      const arquivo = `${estilo}.jpg`;
      const { data, info } = await sharp(r.bytes).jpeg({ quality: 90 }).toBuffer({ resolveWithObject: true });
      writeFileSync(path.join(dir, arquivo), data);
      meta.push({ estilo, arquivo, usd: r.custo_usd, segundos: r.segundos, largura: info.width, altura: info.height });
      writeFileSync(arqMeta, JSON.stringify(meta, null, 1) + "\n");
      console.log(`${provedor} ${estilo}: US$ ${r.custo_usd.toFixed(4)}, ${r.segundos} s, ${info.width}x${info.height}`);
    } catch (e) {
      console.error(`${provedor} ${estilo} falhou: ${e instanceof Error ? e.message : e}`);
    }
  }
  console.log(`${provedor}: ${meta.length} imagens, US$ ${meta.reduce((s, m) => s + m.usd, 0).toFixed(4)}`);
}

/**
 * A pasta da banca: cada provedor vira uma letra sorteada; as imagens são recodificadas sem metadado (o JPEG da OpenAI
 * pode levar C2PA) e no mesmo tamanho (832x1248), para o tamanho não entregar o provedor. A chave fica fora da pasta.
 */
async function cega() {
  const pedidos = process.argv.includes("--bracos") ? process.argv[process.argv.indexOf("--bracos") + 1].split(",") : ["openai", "gemini"];
  const CEGA = path.join(PASTA, process.argv.includes("--pasta") ? process.argv[process.argv.indexOf("--pasta") + 1] : "cega");
  const provs = (pedidos as Provedor[]).filter((p) => existsSync(path.join(PASTA, p, "meta.json")));
  const letras = ["A", "B", "C"].slice(0, provs.length);
  for (let i = letras.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [letras[i], letras[j]] = [letras[j], letras[i]];
  }
  mkdirSync(CEGA, { recursive: true });
  const chave: Record<string, string> = {};
  for (const [k, p] of provs.entries()) {
    chave[letras[k]] = p;
    const meta = JSON.parse(readFileSync(path.join(PASTA, p, "meta.json"), "utf8")) as Gerada[];
    for (const m of meta) {
      const n = ESTILOS.indexOf(m.estilo as (typeof ESTILOS)[number]) + 1;
      await sharp(path.join(PASTA, p, m.arquivo)).resize(832, 1248, { fit: "cover" }).jpeg({ quality: 88 }).toFile(path.join(CEGA, `${letras[k]}-${n}.jpg`));
    }
  }
  // As referências também vão para a pasta da banca, com nome neutro.
  const refs = readdirSync(REFS).filter((f) => /\.(png|jpe?g)$/i.test(f)).sort();
  for (const [i, f] of refs.entries()) await sharp(path.join(REFS, f)).jpeg({ quality: 90 }).toFile(path.join(CEGA, `referencia-${i + 1}.jpg`));
  writeFileSync(path.join(PASTA, `chave-da-banca${CEGA.endsWith("/cega") ? "" : `-${path.basename(CEGA)}`}.json`), JSON.stringify(chave, null, 1) + "\n");
  console.log(`banca: ${provs.length} letras, ${readdirSync(CEGA).length} arquivos em ${path.relative(RAIZ, CEGA)}; chave em chave-da-banca.json`);
}

carregarEnv();
const cmd = process.argv[2];
const provedor = (process.argv.includes("--provedor") ? process.argv[process.argv.indexOf("--provedor") + 1] : "") as Provedor;
(cmd === "gerar" && (provedor === "openai" || provedor === "gemini" || provedor === "openai-v2" || provedor === "openai-v3") ? gerar(provedor) : cmd === "cega" ? cega() : Promise.reject(new Error("Use gerar --provedor openai|gemini, ou cega.")))
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  });
