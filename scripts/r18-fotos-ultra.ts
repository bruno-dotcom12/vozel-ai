// Rodada 18 (Lente): fotos do founder ultrarrealistas e baratas. Comparação às cegas de geradores de imagem com referência de rosto, só com a
// founder da NOZ (rosto autorizado pelo Bruno em 29/09; nunca outro rosto). Pedido: docs/rodada-18/pedido-fotos-ultra-lente.md. Resultado:
// docs/rodada-18/fotos-ultra.md. Teto desta etapa: US$ 2,00, cada chamada paga vai ao livro único (scripts/r18-gasto.ts) como "lente:ultra:...".
//
//   npx tsx --tsconfig tsconfig.json scripts/r18-fotos-ultra.ts gerar <candidato> [foto,foto]   Gera as fotos do candidato (padrão: as 4).
//   npx tsx --tsconfig tsconfig.json scripts/r18-fotos-ultra.ts resumo                         Custo e tempo por candidato.
//   npx tsx --tsconfig tsconfig.json scripts/r18-fotos-ultra.ts cega                           Pasta às cegas (nomes sorteados), folha única e chave fora da pasta.
//
// Candidatos: oa2m (gpt-image-2 medium; as 4 fotos que a Fase 1 já gerou, US$ 0), oa2h (gpt-image-2 high), oa25m e oa25h (gpt-image-2.5-flare
// medium e high), gfl (gemini-3.1-flash-image), gpro (gemini-3-pro-image), hgrok (Grok Image 2.0 pela API do Higgsfield, medium 1K) e
// hqwen (Qwen Image 3 edit pela API do Higgsfield, 1K; nenhum dos dois treina modelo). As 4 fotos: serio, perfil, falando, sorriso, com as mesmas 3 referências
// (as originais da founder) e o mesmo pedido de foto de celular da R17 (src/lib/rosto/prompt.ts).
// Tudo sai em data/qualidade/r18/fotos-ultra e FORA do git (rosto de pessoa real).
import { existsSync, mkdirSync, readFileSync, writeFileSync, copyFileSync } from "node:fs";
import { execSync } from "node:child_process";
import path from "node:path";
import sharp from "sharp";
import { anotarR18, conferirTetoR18, gastoR18 } from "./r18-gasto";
import { carregarEnv } from "./r13-auditoria-cadeia";

const RAIZ = process.cwd();
function raizPrincipal(): string {
  try {
    const comum = execSync("git rev-parse --path-format=absolute --git-common-dir", { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
    return path.dirname(comum);
  } catch {
    return RAIZ;
  }
}
const PRINCIPAL = raizPrincipal();
const R17_2B = path.join(PRINCIPAL, "data/qualidade/r17/rosto-noz-2b");
const R18_ROSTO = path.join(RAIZ, "data/qualidade/r18/rosto-noz");
const SAIDA = path.join(RAIZ, "data/qualidade/r18/fotos-ultra");
const RESULTADO = path.join(SAIDA, "resultado.json");
const TETO = 2.0;
const PREFIXO = "lente:ultra";

/** As 4 fotos pedidas: o estilo do produto e a roupa (variante) são os mesmos para todo candidato. */
const FOTOS = {
  serio: { estilo: "meio-corpo-escritorio", variante: 13, baseline: "v-meio-corpo-escritorio" },
  perfil: { estilo: "perfil-janela", variante: 12, baseline: "v-perfil-janela" },
  falando: { estilo: "falando-camera", variante: 10, baseline: "v-falando-camera" },
  sorriso: { estilo: "rindo", variante: 0, baseline: "u-rindo" },
} as const;
type Foto = keyof typeof FOTOS;

type Candidato = { id: string; nome: string; provedor: "openai" | "gemini" | "higgsfield"; modelo: string; qualidade?: "medium" | "high"; extra?: Record<string, unknown> };
const CANDIDATOS: Candidato[] = [
  { id: "oa2m", nome: "gpt-image-2 medium", provedor: "openai", modelo: "gpt-image-2", qualidade: "medium" },
  { id: "oa2h", nome: "gpt-image-2 high", provedor: "openai", modelo: "gpt-image-2", qualidade: "high" },
  { id: "oa25m", nome: "gpt-image-2.5-flare medium", provedor: "openai", modelo: "gpt-image-2.5-flare", qualidade: "medium" },
  { id: "oa25h", nome: "gpt-image-2.5-flare high", provedor: "openai", modelo: "gpt-image-2.5-flare", qualidade: "high" },
  { id: "oa25s", nome: "gpt-image-2.5-sunburst medium", provedor: "openai", modelo: "gpt-image-2.5-sunburst", qualidade: "medium" },
  { id: "gfl", nome: "gemini-3.1-flash-image", provedor: "gemini", modelo: "gemini-3.1-flash-image" },
  { id: "gpro", nome: "gemini-3-pro-image", provedor: "gemini", modelo: "gemini-3-pro-image" },
  { id: "hgrok", nome: "Grok Image 2.0 (Higgsfield API) medium 1K", provedor: "higgsfield", modelo: "xai/grok-imagine-image-2.0", extra: { quality: "medium", resolution: "1k" } },
  { id: "hqwen", nome: "Qwen Image 3 edit (Higgsfield API) 1K", provedor: "higgsfield", modelo: "alibaba/qwen-image-3/edit", extra: { resolution: "1k", prompt_extend: false, enable_thinking: false } },
];

// ---------- API do Higgsfield (HIGGSFIELD_API_KEY no .env.local; nunca impressa) ----------
const HF = "https://api.higgsfield.ai";
function hfCabecalho(): Record<string, string> {
  const key = process.env.HIGGSFIELD_API_KEY?.trim();
  const secret = process.env.HIGGSFIELD_API_SECRET?.trim();
  if (!key) throw new Error("Falta HIGGSFIELD_API_KEY.");
  return { Authorization: `Key ${secret ? `${key}:${secret}` : key}`, "Content-Type": "application/json" };
}
async function hf(method: "GET" | "POST", url: string, body?: unknown): Promise<Record<string, unknown>> {
  const r = await fetch(url, { method, headers: hfCabecalho(), body: body === undefined ? undefined : JSON.stringify(body) });
  const t = await r.text();
  if (!r.ok) throw new Error(`Higgsfield HTTP ${r.status} em ${method} ${url.replace(HF, "")}: ${t.slice(0, 300)}`);
  return JSON.parse(t) as Record<string, unknown>;
}
/** Sobe as referências (URL temporária da própria Higgsfield) e devolve os links públicos. */
async function hfSubir(refs: Buffer[]): Promise<string[]> {
  return Promise.all(refs.map(async (b) => {
    const u = (await hf("POST", `${HF}/files/generate-upload-url`, { content_type: "image/jpeg" })) as { public_url: string; upload_url: string; upload_headers: Record<string, string> };
    const put = await fetch(u.upload_url, { method: "PUT", headers: u.upload_headers, body: new Uint8Array(b) });
    if (!put.ok) throw new Error(`Subida da referência falhou: HTTP ${put.status}`);
    return u.public_url;
  }));
}
async function gerarHiggsfield(c: Candidato, prompt: string, refs: Buffer[]): Promise<{ bytes: Buffer; dolares: number; credits: string }> {
  const urls = await hfSubir(refs);
  const corpo = { prompt, image_urls: urls, aspect_ratio: "2:3", ...(c.extra ?? {}) };
  const est = (await hf("POST", `${HF}/estimate/${c.modelo}`, corpo)) as { credits?: string; usd?: string };
  const dolares = Number(est.usd);
  if (!Number.isFinite(dolares)) throw new Error("A estimativa do Higgsfield não trouxe o preço.");
  // Regra do Maestro: só gera se a foto custar até ~US$ 0,15 e não exigir treino de modelo.
  if (dolares > 0.15) throw new Error(`Higgsfield ${c.modelo}: US$ ${dolares} por foto passa de US$ 0,15; não gera sem o Maestro aprovar.`);
  conferirTetoR18(PREFIXO, TETO, dolares);
  const envio = await hf("POST", `${HF}/${c.modelo}`, corpo);
  const statusUrl = String(envio.status_url ?? `${HF}/requests/${String(envio.request_id)}/status`);
  let st: Record<string, unknown> = envio;
  const limite = Date.now() + 5 * 60_000;
  let atraso = 2000;
  while (!["completed", "failed", "nsfw", "canceled"].includes(String(st.status))) {
    if (Date.now() > limite) throw new Error(`Tempo esgotado esperando o Higgsfield (último status ${String(st.status)}).`);
    await new Promise((ok) => setTimeout(ok, atraso));
    atraso = Math.min(atraso * 1.5, 8000);
    st = await hf("GET", statusUrl);
  }
  if (st.status !== "completed") throw new Error(`Higgsfield terminou como "${String(st.status)}" (sem cobrança).`);
  const url = (st.images as { url: string }[] | undefined)?.[0]?.url;
  if (!url) throw new Error("Higgsfield completed sem images[0].url.");
  const img = await fetch(url);
  if (!img.ok) throw new Error(`Download do Higgsfield falhou: HTTP ${img.status}`);
  return { bytes: Buffer.from(await img.arrayBuffer()), dolares, credits: String(est.credits) };
}

/** Preço por milhão de tokens (OpenAI: developers.openai.com/api/docs/pricing; Gemini: ai.google.dev/pricing, agregadores para o Pro). */
const GEMINI_PRECOS: Record<string, { entrada: number; saida: number }> = {
  "gemini-3.1-flash-image": { entrada: 0.5, saida: 60 },
  // Imagem de saída do Pro: US$ 0,134 por imagem 1K/2K (1.120 tokens a US$ 120 por milhão).
  "gemini-3-pro-image": { entrada: 2, saida: 120 },
};

interface Linha { candidato: string; foto: Foto; arquivo: string; dolares: number; segundos: number; tokens?: Record<string, number>; fonte: string }
const lerJson = <T>(f: string): T => JSON.parse(readFileSync(f, "utf8")) as T;
const gravar = (f: string, v: unknown) => {
  mkdirSync(path.dirname(f), { recursive: true });
  writeFileSync(f, JSON.stringify(v, null, 1));
};
const linhas = (): Linha[] => (existsSync(RESULTADO) ? lerJson<Linha[]>(RESULTADO) : []);

function protegerDoGit() {
  mkdirSync(SAIDA, { recursive: true });
  writeFileSync(path.join(SAIDA, ".gitignore"), "# Rosto de pessoa real (a founder da NOZ, autorizada pelo Bruno): nada desta pasta vai ao git; ela fica só na máquina.\n*\n!.gitignore\n");
}

/** As 3 originais da founder, redimensionadas como o produto faz (1536 de lado maior, JPEG 90). */
async function referencias(): Promise<Buffer[]> {
  const lista = lerJson<{ nome: string; arquivo: string; origem: string }[]>(path.join(R18_ROSTO, "biblioteca.json")).filter((e) => e.origem === "upload");
  if (lista.length !== 3) throw new Error("Esperava as 3 originais da founder em data/qualidade/r18/rosto-noz/biblioteca.json (rode o script r18-rosto.ts preparar).");
  return Promise.all(lista.map((e) => sharp(readFileSync(e.arquivo)).rotate().resize({ width: 1536, height: 1536, fit: "inside", withoutEnlargement: true }).jpeg({ quality: 90 }).toBuffer()));
}

async function gerarUma(c: Candidato, foto: Foto, refs: Buffer[]): Promise<Linha> {
  const { promptDoRosto } = await import("@/lib/rosto/prompt");
  const f = FOTOS[foto];
  const prompt = promptDoRosto(f.estilo, f.variante)!;
  const inicio = Date.now();
  let bytes: Buffer;
  let dolares: number;
  let tokens: Record<string, number> | undefined;
  if (c.provedor === "openai") {
    const { configRosto, gerarComReferencias, custoDoUso } = await import("@/lib/rosto/provedor");
    void custoDoUso;
    const cfg = { ...configRosto(), modelo: c.modelo, qualidade: c.qualidade ?? "medium" };
    const r = await gerarComReferencias({ prompt, referencias: refs }, cfg);
    bytes = r.bytes;
    dolares = r.custo_usd;
  } else if (c.provedor === "higgsfield") {
    const r = await gerarHiggsfield(c, prompt, refs);
    bytes = r.bytes;
    dolares = r.dolares;
    tokens = { creditos: Number(r.credits) };
    const m = await sharp(r.bytes).metadata();
    console.log(`  saída original ${m.width}x${m.height} (${(r.bytes.length / 1024).toFixed(0)} KB)`);
  } else {
    const { gerarImagemGemini } = await import("@/lib/imagem/gemini");
    const chave = process.env.GEMINI_API_KEY?.trim();
    if (!chave) throw new Error("Falta GEMINI_API_KEY.");
    const r = await gerarImagemGemini(prompt, { chave, modelo: c.modelo, referencias: refs, aspecto: "2:3", tamanho: { largura: 1024, altura: 1536 }, timeoutMs: 150_000 });
    const p = GEMINI_PRECOS[c.modelo];
    tokens = { entrada: r.uso.entrada, saida: r.uso.saida };
    dolares = Math.round(((r.uso.entrada * p.entrada + r.uso.saida * p.saida) / 1e6) * 10_000) / 10_000;
    bytes = r.bytes;
  }
  const segundos = Math.round((Date.now() - inicio) / 100) / 10;
  const arquivo = path.join(c.id, `${foto}.jpg`);
  mkdirSync(path.join(SAIDA, c.id), { recursive: true });
  // O gerador devolve PNG ou JPEG; guarda tudo como JPEG 1024x1536 para a banca ver o mesmo formato.
  writeFileSync(path.join(SAIDA, arquivo), await sharp(bytes).resize(1024, 1536, { fit: "cover" }).jpeg({ quality: 92 }).toBuffer());
  return { candidato: c.id, foto, arquivo, dolares, segundos, ...(tokens ? { tokens } : {}), fonte: `${c.nome}, estilo ${f.estilo}, prompt de celular da R17` };
}

async function gerar() {
  protegerDoGit();
  const id = process.argv[3];
  const c = CANDIDATOS.find((x) => x.id === id);
  if (!c) throw new Error(`Candidato desconhecido: ${id}. Use ${CANDIDATOS.map((x) => x.id).join(", ")}.`);
  const pedidas = (process.argv[4] ?? "serio,perfil,falando,sorriso").split(",").filter(Boolean) as Foto[];
  if (pedidas.some((f) => !(f in FOTOS))) throw new Error("Foto desconhecida (serio, perfil, falando, sorriso).");
  const todas = linhas();
  if (c.id === "oa2m") {
    // As 4 fotos da Fase 1, pelo mesmo caminho e prompt: custo medido na hora (US$ 0,0591 cada, no livro como lente:gerar:*).
    for (const f of pedidas) {
      if (todas.some((l) => l.candidato === c.id && l.foto === f)) continue;
      const origem = FOTOS[f].baseline === "u-rindo" ? path.join(R17_2B, "biblioteca-fotos/u-rindo.jpg") : path.join(R18_ROSTO, "biblioteca-fotos", `${FOTOS[f].baseline}.jpg`);
      mkdirSync(path.join(SAIDA, c.id), { recursive: true });
      copyFileSync(origem, path.join(SAIDA, c.id, `${f}.jpg`));
      todas.push({ candidato: c.id, foto: f, arquivo: path.join(c.id, `${f}.jpg`), dolares: 0.0591, segundos: 30, fonte: `${c.nome}, foto já gerada na Fase 1 (US$ 0,0591 medido, já no livro)` });
    }
    gravar(RESULTADO, todas);
    console.log(`${c.nome}: ${pedidas.length} fotos reaproveitadas da Fase 1 (custo já anotado).`);
    return;
  }
  const refs = await referencias();
  for (const f of pedidas) {
    if (todas.some((l) => l.candidato === c.id && l.foto === f)) continue;
    conferirTetoR18(PREFIXO, TETO, 0.3);
    const l = await gerarUma(c, f, refs);
    anotarR18(`${PREFIXO}:${c.id}:${f}`, c.provedor, c.modelo + (c.qualidade ? ` ${c.qualidade}` : ""), l.dolares);
    todas.push(l);
    gravar(RESULTADO, todas);
    console.log(`${c.nome} ${f}: US$ ${l.dolares}, ${l.segundos} s${l.tokens ? ` (tokens ${JSON.stringify(l.tokens)})` : ""}`);
  }
  console.log(`Gasto de fotos ultra: US$ ${gastoR18(PREFIXO).toFixed(3)} de ${TETO}.`);
}

function resumo() {
  const todas = linhas();
  for (const c of CANDIDATOS) {
    const l = todas.filter((x) => x.candidato === c.id);
    if (!l.length) continue;
    const total = l.reduce((s, x) => s + x.dolares, 0);
    console.log(`${c.id.padEnd(6)} ${c.nome.padEnd(30)} ${l.length} fotos, US$ ${(total / l.length).toFixed(4)} por foto, ${(l.reduce((s, x) => s + x.segundos, 0) / l.length).toFixed(0)} s em média (${l.map((x) => x.foto).join(", ")})`);
  }
  console.log(`Gasto de fotos ultra no livro: US$ ${gastoR18(PREFIXO).toFixed(3)} de ${TETO}.`);
}

// ---------- banca cega ----------

/** Pasta às cegas: cada foto vira F01, F02... em ordem sorteada; a chave fica fora da pasta; folha única com as referências para o Bruno. */
async function cega() {
  // cega [pasta] [candidato/foto,candidato/foto]: a pasta (padrão "cega") e quais fotos entram (padrão: todas).
  const nomePasta = process.argv[3] ?? "cega";
  const so = (process.argv[4] ?? "").split(",").filter(Boolean);
  const todas = linhas().filter((l) => existsSync(path.join(SAIDA, l.arquivo)) && (!so.length || so.includes(`${l.candidato}/${l.foto}`)));
  const ordem = [...todas].sort(() => Math.random() - 0.5);
  const pasta = path.join(SAIDA, nomePasta);
  mkdirSync(pasta, { recursive: true });
  const chave: Record<string, { candidato: string; foto: string; dolares: number }> = {};
  const L = 640, A = 960;
  const thumbs: { n: string; buf: Buffer }[] = [];
  for (const [k, l] of ordem.entries()) {
    const n = `F${String(k + 1).padStart(2, "0")}`;
    const img = sharp(path.join(SAIDA, l.arquivo));
    writeFileSync(path.join(pasta, `${n}.jpg`), await img.clone().resize(768, 1152, { fit: "cover" }).jpeg({ quality: 88 }).toBuffer());
    thumbs.push({ n, buf: await img.clone().resize(L, A, { fit: "cover" }).jpeg({ quality: 86 }).toBuffer() });
    chave[n] = { candidato: l.candidato, foto: l.foto, dolares: l.dolares };
  }
  // As 3 originais lado a lado (referência da banca).
  const lista = lerJson<{ arquivo: string; origem: string }[]>(path.join(R18_ROSTO, "biblioteca.json")).filter((e) => e.origem === "upload");
  const refs = await Promise.all(lista.map((e) => sharp(readFileSync(e.arquivo)).rotate().resize({ height: 960, fit: "inside" }).jpeg({ quality: 88 }).toBuffer()));
  const larg = await Promise.all(refs.map(async (b) => (await sharp(b).metadata()).width ?? 480));
  const W = larg.reduce((s, x) => s + x + 12, 12);
  let x = 12;
  const comp: { input: Buffer; left: number; top: number }[] = [];
  refs.forEach((b, i) => { comp.push({ input: b, left: x, top: 12 }); x += larg[i] + 12; });
  writeFileSync(path.join(pasta, "referencias.jpg"), await sharp({ create: { width: W, height: 984, channels: 3, background: "#ffffff" } }).composite(comp).jpeg({ quality: 88 }).toBuffer());
  // Folha única (Bruno): referências em cima, todas as fotos numeradas embaixo, sem dizer quem gerou.
  const cols = 5;
  const linhasN = Math.ceil(thumbs.length / cols);
  const cw = 340, ch = Math.round((cw * A) / L), gap = 10, topo = 560;
  const largura = cols * cw + (cols + 1) * gap;
  const refsPeq = await Promise.all(refs.map((b) => sharp(b).resize({ height: 520, fit: "inside" }).jpeg({ quality: 86 }).toBuffer()));
  const rl = await Promise.all(refsPeq.map(async (b) => (await sharp(b).metadata()).width ?? 300));
  const folhaComp: { input: Buffer; left: number; top: number }[] = [];
  let rx = gap;
  refsPeq.forEach((b, i) => { folhaComp.push({ input: b, left: rx, top: 30 }); rx += rl[i] + gap; });
  folhaComp.push({ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="900" height="28"><text x="10" y="21" font-family="Helvetica, Arial, sans-serif" font-size="20" font-weight="700" fill="#111">AS 3 FOTOS ORIGINAIS DA PESSOA (referência)</text></svg>`), left: 0, top: 0 });
  for (const [i, t] of thumbs.entries()) {
    const left = gap + (i % cols) * (cw + gap);
    const top = topo + Math.floor(i / cols) * (ch + gap + 30) + 30;
    folhaComp.push({ input: await sharp(t.buf).resize(cw, ch, { fit: "cover" }).jpeg({ quality: 84 }).toBuffer(), left, top });
    folhaComp.push({ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${cw}" height="28"><text x="4" y="22" font-family="Helvetica, Arial, sans-serif" font-size="22" font-weight="700" fill="#111">${t.n}</text></svg>`), left, top: top - 30 });
  }
  writeFileSync(path.join(SAIDA, nomePasta === "cega" ? "folha-para-o-bruno.jpg" : `folha-${nomePasta}.jpg`), await sharp({ create: { width: largura, height: topo + linhasN * (ch + gap + 30) + 40, channels: 3, background: "#ffffff" } }).composite(folhaComp).jpeg({ quality: 86 }).toBuffer());
  gravar(path.join(SAIDA, nomePasta === "cega" ? "chave-da-banca-cega.json" : `chave-${nomePasta}.json`), chave);
  console.log(`${thumbs.length} fotos em ${pasta} (F01 a F${String(thumbs.length).padStart(2, "0")}), referencias.jpg, folha-para-o-bruno.jpg; a chave fica fora da pasta.`);
}

// ---------- calibração do portão de idade e parecença ----------

/** Roda o portão (src/lib/rosto/portao.ts) em todas as fotos do resultado e compara com a nota do revisor cego (revisor-1.json). */
async function portao() {
  const { conferirFotoDeProducao } = await import("@/lib/rosto");
  const { provedorConfigurado } = await import("@/lib/llm");
  const uso = (process.argv[3] ?? "posts") as "rapido" | "posts";
  const llm = provedorConfigurado(uso);
  const refs = await referencias();
  const revisor = existsSync(path.join(SAIDA, "revisor-1.json")) ? lerJson<Record<string, { mesma_pessoa: number; idade: string }>>(path.join(SAIDA, "revisor-1.json")) : {};
  // portao [uso] [candidato/foto,...]: o nível do modelo (padrão "posts", o de produção) e quais fotos ler (padrão: todas).
  const so = (process.argv[4] ?? "").split(",").filter(Boolean);
  const todas = linhas().filter((l) => existsSync(path.join(SAIDA, l.arquivo)) && (!so.length || so.includes(`${l.candidato}/${l.foto}`)));
  const guardado = path.join(SAIDA, `portao-${uso}.json`);
  const lidas: Record<string, unknown> = existsSync(guardado) ? lerJson<Record<string, unknown>>(guardado) : {};
  let acordo = 0, comNota = 0, custo = 0;
  console.log(`modelo: ${llm?.nome ?? "sem visão"}`);
  for (const l of todas) {
    conferirTetoR18(PREFIXO, TETO, 0.05);
    const r = await conferirFotoDeProducao(readFileSync(path.join(SAIDA, l.arquivo)), refs, llm);
    custo += r.dolares ?? 0;
    anotarR18(`${PREFIXO}:portao:${uso}:${l.candidato}:${l.foto}`, "anthropic", llm?.nome ?? "?", r.dolares ?? 0);
    const rev = revisor[`${l.candidato}/${l.foto}`];
    // O que o revisor teria feito com a regra do portão: falha se claramente mais velha ou parecença abaixo de 3.
    const revFalha = rev ? rev.idade === "claramente_mais_velha" || rev.mesma_pessoa < 3 : undefined;
    const portaoFalha = !r.veredito.ok;
    lidas[`${l.candidato}/${l.foto}`] = { veredito: r.veredito, leitura: r.leitura ?? null, dolares: r.dolares ?? 0 };
    gravar(guardado, lidas);
    if (rev) { comNota++; if (revFalha === portaoFalha) acordo++; }
    console.log(`${l.candidato.padEnd(6)} ${l.foto.padEnd(8)} portão: ${r.lido ? `pessoa ${r.leitura!.mesma_pessoa}, ${r.leitura!.idade}` : "sem leitura"} => ${r.veredito.ok ? "passa" : `FALHA (${(r.veredito as { motivo: string }).motivo})`}${rev ? ` | revisor: pessoa ${rev.mesma_pessoa}, ${rev.idade}${revFalha ? " => falharia" : ""}` : ""}${r.leitura?.motivo ? ` | ${r.leitura.motivo}` : ""}`);
  }
  console.log(`Acordo com o revisor (passa ou falha): ${acordo} de ${comNota}. Custo da leitura: US$ ${custo.toFixed(4)} (${(custo / Math.max(1, todas.length)).toFixed(4)} por foto). Gasto de fotos ultra: US$ ${gastoR18(PREFIXO).toFixed(3)} de ${TETO}.`);
}

async function main() {
  carregarEnv();
  const cmd = process.argv[2];
  if (cmd === "gerar") await gerar();
  else if (cmd === "resumo") resumo();
  else if (cmd === "cega") await cega();
  else if (cmd === "portao") await portao();
  else console.log("Use: gerar <candidato> [foto,foto] | resumo | cega");
}
main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
