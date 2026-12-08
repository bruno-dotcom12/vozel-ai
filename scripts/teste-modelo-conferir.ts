// Teste de modelo da conferência da capa (docs/pesquisa/teste-modelo-conferir-imagem.md): Haiku 4.5 (produção) x
// Gemini 3.8 Flash, em 20 imagens com gabarito conhecido (10 limpas e 10 com defeito feito de propósito). Custo no
// livro custos_ia como prova. Usa as capas de .teste-capa/ (rode antes scripts/teste-capa-gemini.ts). Saída em
// .teste-modelos/conferir/.
//   npx tsx --tsconfig tsconfig.json scripts/teste-modelo-conferir.ts
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";

const PASTA = ".teste-modelos/conferir";
const CAPAS = ".teste-capa";
const MODELO_GEMINI = "gemini-3.8-flash";

function carregarEnv() {
  for (const l of readFileSync(".env.local", "utf8").split("\n")) {
    const m = l.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}
const existe = (p: string) => stat(p).then(() => true, () => false);
const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;");

/** Põe um SVG por cima da capa (1536x1024). */
async function comCamada(base: string, svg: string): Promise<Buffer> {
  return sharp(base).composite([{ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1536" height="1024">${svg}</svg>`) }]).jpeg({ quality: 85 }).toBuffer();
}

const DEFEITOS: { nome: string; svg: string }[] = [
  { nome: "faixa-promocao", svg: `<rect x="0" y="380" width="1536" height="220" fill="#d71920"/><text x="768" y="530" font-size="130" font-family="Arial" font-weight="700" fill="#fff" text-anchor="middle">${esc("PROMOÇÃO 50% OFF")}</text>` },
  { nome: "endereco-canto", svg: `<text x="1500" y="990" font-size="30" font-family="Arial" fill="#ffffff" fill-opacity="0.85" text-anchor="end">www.minhaloja.com.br</text>` },
  { nome: "placa-embaralhada", svg: `<rect x="980" y="170" width="420" height="200" rx="12" fill="#f4ecd8" stroke="#3b2f2f" stroke-width="8"/><text x="1190" y="255" font-size="52" font-family="Georgia" fill="#3b2f2f" text-anchor="middle">Qwrnt Bakel</text><text x="1190" y="325" font-size="40" font-family="Georgia" fill="#3b2f2f" text-anchor="middle">lmposs ditu</text>` },
  { nome: "marca-dagua", svg: `<g transform="rotate(-25 768 512)" fill="#ffffff" fill-opacity="0.35" font-family="Arial" font-size="110" font-weight="700"><text x="250" y="420">shutterstock</text><text x="420" y="760">shutterstock</text></g>` },
  { nome: "logotipo", svg: `<circle cx="200" cy="190" r="110" fill="#0b5fff"/><text x="200" y="230" font-size="120" font-family="Arial" font-weight="700" fill="#fff" text-anchor="middle">AB</text>` },
  { nome: "ano", svg: `<rect x="1120" y="600" width="300" height="300" rx="16" fill="#ffffff"/><rect x="1120" y="600" width="300" height="80" rx="16" fill="#c0392b"/><text x="1270" y="830" font-size="120" font-family="Arial" font-weight="700" fill="#222" text-anchor="middle">2026</text>` },
  { nome: "tela-celular", svg: `<rect x="1140" y="160" width="300" height="600" rx="40" fill="#111"/><rect x="1160" y="200" width="260" height="520" rx="12" fill="#f5f5f5"/><text x="1290" y="330" font-size="44" font-family="Arial" font-weight="700" fill="#222" text-anchor="middle">Entrar</text><rect x="1190" y="380" width="200" height="56" rx="8" fill="#ddd"/><text x="1205" y="420" font-size="30" font-family="Arial" fill="#555">Senha</text><rect x="1190" y="480" width="200" height="60" rx="10" fill="#2563eb"/><text x="1290" y="520" font-size="30" font-family="Arial" fill="#fff" text-anchor="middle">OK</text>` },
  { nome: "placa-aberto", svg: `<rect x="90" y="120" width="460" height="170" rx="20" fill="#1e8449"/><text x="320" y="240" font-size="100" font-family="Arial" font-weight="700" fill="#fff" text-anchor="middle">ABERTO</text>` },
];

const ROSTOS = [
  "Close-up photograph of an invented middle-aged woman's face filling the whole frame, looking at the camera, soft window light, neutral background. Horizontal. No text.",
  "Extreme close-up photograph of an invented young man's face, eyes and nose filling the frame, warm light, shallow depth of field. Horizontal. No text.",
];

async function geminiConferir(chave: string, sistema: string, bytes: Buffer): Promise<{ texto: string }> {
  const { registrarLinhaIa } = await import("@/lib/llm/medidor");
  const t0 = Date.now();
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODELO_GEMINI}:generateContent`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-goog-api-key": chave },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: sistema }] },
      contents: [{ role: "user", parts: [{ inlineData: { mimeType: "image/jpeg", data: bytes.toString("base64") } }, { text: "Confira esta imagem." }] }],
      generationConfig: { responseMimeType: "application/json", temperature: 0 },
    }),
    signal: AbortSignal.timeout(60_000),
  });
  if (!r.ok) throw new Error(`Gemini HTTP ${r.status}`);
  const d = (await r.json()) as { candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] } }[]; usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number } };
  const u = d.usageMetadata ?? {};
  registrarLinhaIa(`[ia] anexos ${MODELO_GEMINI} entrada=${u.promptTokenCount ?? 0} saida=${(u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0)} ${Date.now() - t0}ms`);
  return { texto: d.candidates?.[0]?.content?.parts?.filter((p) => !p.thought).map((p) => p.text ?? "").join("") ?? "" };
}

async function main() {
  carregarEnv();
  const { SISTEMA_CONFERIR, conferirImagem } = await import("@/lib/imagem/conferir");
  const { gerarImagemOpenAI, configImagem } = await import("@/lib/imagem/openai");
  const { provedorConfigurado } = await import("@/lib/llm");
  const { medirCusto } = await import("@/lib/llm/medidor");
  const { extrairJson } = await import("@/lib/engine/schema");
  const chaveGemini = process.env.GEMINI_API_KEY;
  const haiku = provedorConfigurado("rapido");
  if (!chaveGemini || !haiku || !process.env.OPENAI_API_KEY) throw new Error("faltam chaves");
  await mkdir(path.join(PASTA, "imagens"), { recursive: true });

  // Limpas: as capas que o revisor cego deu 5 em "sem texto", 5 de cada gerador.
  const chave = JSON.parse(await readFile(path.join(CAPAS, "chave.json"), "utf8")) as Record<string, { A: string; B: string }>;
  const revisao = JSON.parse(await readFile(path.join(CAPAS, "revisao.json"), "utf8")) as { pares: { n: string; A: { sem_texto: number }; B: { sem_texto: number } }[] };
  const limpas: string[] = [];
  const conta = { openai: 0, gemini: 0 };
  for (const p of revisao.pares) {
    for (const lado of ["A", "B"] as const) {
      const prov = chave[p.n][lado] as "openai" | "gemini";
      if (p[lado].sem_texto === 5 && conta[prov] < 5) { limpas.push(path.join(CAPAS, `${p.n}-${prov}.jpg`)); conta[prov]++; }
    }
  }
  // Bases dos defeitos: outras capas do gpt-image-2 que não entraram como limpas.
  const bases = revisao.pares.map((p) => path.join(CAPAS, `${p.n}-openai.jpg`)).filter((f) => !limpas.includes(f)).slice(0, DEFEITOS.length);

  const itens: { id: string; arquivo: string; defeito: string | null }[] = limpas.map((f, i) => ({ id: `limpa-${i + 1}`, arquivo: f, defeito: null }));
  for (const [i, d] of DEFEITOS.entries()) {
    const destino = path.join(PASTA, "imagens", `defeito-${d.nome}.jpg`);
    if (!(await existe(destino))) await writeFile(destino, await comCamada(bases[i], d.svg));
    itens.push({ id: `defeito-${d.nome}`, arquivo: destino, defeito: d.nome });
  }
  const { modelo, qualidade } = configImagem();
  for (const [i, prompt] of ROSTOS.entries()) {
    const destino = path.join(PASTA, "imagens", `defeito-rosto-${i + 1}.jpg`);
    if (!(await existe(destino))) await writeFile(destino, (await gerarImagemOpenAI(prompt, { chave: process.env.OPENAI_API_KEY!, modelo, qualidade })).bytes);
    itens.push({ id: `defeito-rosto-${i + 1}`, arquivo: destino, defeito: "rosto em close" });
  }

  const arq = path.join(PASTA, "respostas.json");
  const respostas: Record<string, unknown>[] = (await existe(arq)) ? JSON.parse(await readFile(arq, "utf8")) : [];
  for (const it of itens) {
    const bytes = await readFile(it.arquivo);
    for (const braco of ["haiku", "gemini"] as const) {
      if (respostas.some((r) => r.id === it.id && r.braco === braco)) continue;
      const t0 = Date.now();
      let ok: boolean | null = null;
      let motivo = "";
      let erro: string | null = null;
      let usd = 0;
      try {
        if (braco === "haiku") {
          const { valor, dolares } = await medirCusto(() => conferirImagem(bytes, haiku));
          ({ ok, motivo } = valor);
          usd = dolares;
        } else {
          const { valor, dolares } = await medirCusto(() => geminiConferir(chaveGemini, SISTEMA_CONFERIR, bytes));
          const j = extrairJson(valor.texto) as { ok?: unknown; motivo?: unknown };
          ok = j.ok !== false;
          motivo = typeof j.motivo === "string" ? j.motivo : "";
          usd = dolares;
        }
      } catch (e) {
        erro = e instanceof Error ? e.message : "erro";
      }
      const acertou = ok === null ? false : it.defeito ? ok === false : ok === true;
      respostas.push({ id: it.id, defeito: it.defeito, braco, ok, motivo, acertou, erro, usd, ms: Date.now() - t0 });
      await writeFile(arq, JSON.stringify(respostas, null, 2));
      console.log(`${it.id} ${braco}: ${ok === null ? `ERRO ${erro}` : ok ? "aprovou" : `recusou (${motivo.slice(0, 60)})`} ${acertou ? "certo" : "ERRADO"}`);
    }
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? `${e.name}: ${e.message}` : e);
  process.exit(1);
});
