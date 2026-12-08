// Teste de modelo da transcrição (docs/pesquisa/teste-modelo-transcricao.md): whisper-1 (vídeo, tempo por palavra),
// gpt-transcribe (gravações, só texto) e Gemini 3.8 Flash ouvindo o áudio, em 3 falas sintéticas com texto conhecido
// (WER) e nos 6 vídeos de teste. O Scribe v2 entra quando houver ELEVENLABS_API_KEY. Custo no livro custos_ia como
// prova. Saída em .teste-modelos/transcricao/.
//   npx tsx --tsconfig tsconfig.json scripts/teste-modelo-transcricao.ts
import { execFileSync } from "node:child_process";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

const PASTA = ".teste-modelos/transcricao";
const TETO_USD = 0.4;
const MODELO_GEMINI = "gemini-3.8-flash";

const REFERENCIA =
  "Quando eu abri a minha primeira loja, eu achava que o problema era o preço. Passei meses baixando a margem e " +
  "nada mudava. Um dia uma cliente me disse que nunca tinha ouvido falar da gente, mesmo morando na mesma rua. " +
  "Foi aí que eu entendi que ninguém compra o que não conhece. Comecei a gravar vídeos curtos contando os " +
  "bastidores, mostrando como a gente escolhe cada fornecedor e por que a entrega demora um pouco mais. Em poucas " +
  "semanas o movimento mudou. Hoje metade dos pedidos chega pelo Instagram, e a maioria das pessoas fala que " +
  "confiou na marca por causa das histórias.";
const TERMOS_TEXTO =
  "Meu nome é Ana Paula e eu criei o Protocolo Menopausa Leve em Belo Horizonte, em 2019. A consulta custa mil " +
  "duzentos e noventa reais e dura quarenta minutos. Quem quiser saber mais entra no site metodo claro ponto com e " +
  "me chama no Instagram ou no LinkedIn. Eu atendo de segunda a sexta, e a primeira conversa é por vídeo.";
const TERMOS = ["Ana Paula", "Protocolo Menopausa Leve", "Belo Horizonte", "metodo-claro.com", "Instagram", "LinkedIn"];

const BANCA2 = ".teste-video/banca-video-2";
const tela = readdirSync("video-teste").find((f) => f.startsWith("ScreenRecording")) ?? "";
const VIDEOS = [
  { nome: "roteiro1", arquivo: "video-teste/IMG_2613.MOV", termos: ["Protocolo Menopausa Leve"] },
  { nome: "roteiro2", arquivo: "video-teste/IMG_2614 2.MOV", termos: ["Protocolo Menopausa Leve"] },
  { nome: "demoday", arquivo: "video-teste/IMG_2280.MOV", termos: ["Recalo", "Demoday"] },
  { nome: "leonardo", arquivo: "video-teste/957907d9-8dae-4216-b845-0db7d45079f7.mp4", termos: ["Agrolink", "Leonardo"] },
  { nome: "livros", arquivo: "video-teste/8B50E98B-545C-4310-996E-E9288C11B394.mp4", termos: [] as string[] },
  { nome: "tela", arquivo: `video-teste/${tela}`, termos: [] as string[] },
];
void BANCA2;

function carregarEnv() {
  for (const l of readFileSync(".env.local", "utf8").split("\n")) {
    const m = l.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}
const existe = (p: string) => stat(p).then(() => true, () => false);

function normalizar(t: string): string[] {
  return t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}\s]+/gu, " ").split(/\s+/).filter(Boolean);
}
/** WER por distância de edição entre palavras (a mesma de scripts/medir-transcricao-video.ts). */
function wer(referencia: string, hipotese: string): number {
  const r = normalizar(referencia);
  const h = normalizar(hipotese);
  let ant = Array.from({ length: h.length + 1 }, (_, j) => j);
  for (let i = 1; i <= r.length; i++) {
    const atual = [i];
    for (let j = 1; j <= h.length; j++) atual[j] = Math.min(ant[j] + 1, atual[j - 1] + 1, ant[j - 1] + (r[i - 1] === h[j - 1] ? 0 : 1));
    ant = atual;
  }
  return r.length ? ant[h.length] / r.length : 0;
}
/** O termo aparece escrito certo (sem acento e sem caixa; "metodo-claro.com" aceita "metodo claro ponto com"). */
function termoCerto(termo: string, texto: string): boolean {
  const t = normalizar(texto).join(" ");
  const alvo = normalizar(termo).join(" ");
  return t.includes(alvo) || (termo === "metodo-claro.com" && /metodo ?claro ?(ponto )?com/.test(t));
}

interface Palavra { texto: string; ini_ms: number; fim_ms: number }

async function geminiTranscrever(chave: string, audio: Buffer, termos: string[]): Promise<{ texto: string; palavras: Palavra[] }> {
  const { registrarLinhaIa } = await import("@/lib/llm/medidor");
  const t0 = Date.now();
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODELO_GEMINI}:generateContent`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-goog-api-key": chave },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: "Você transcreve áudio palavra por palavra, sem resumir nem corrigir o que foi dito. Responda só com JSON: {\"texto\": \"a fala inteira, com pontuação\", \"palavras\": [{\"t\": \"palavra\", \"ini\": segundos, \"fim\": segundos}]}. Uma entrada por palavra falada, na ordem, com o início e o fim em segundos (duas casas)." }] },
      contents: [{ role: "user", parts: [{ inlineData: { mimeType: "audio/mp3", data: audio.toString("base64") } }, { text: `Transcreva.${termos.length ? ` Nomes e termos que podem aparecer: ${termos.join(", ")}.` : ""}` }] }],
      generationConfig: { responseMimeType: "application/json", temperature: 0, maxOutputTokens: 16000 },
    }),
    signal: AbortSignal.timeout(180_000),
  });
  if (!r.ok) throw new Error(`Gemini HTTP ${r.status}`);
  const d = (await r.json()) as { candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] } }[]; usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number } };
  const u = d.usageMetadata ?? {};
  registrarLinhaIa(`[ia] transcricao ${MODELO_GEMINI} entrada=${u.promptTokenCount ?? 0} saida=${(u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0)} ${Date.now() - t0}ms`);
  const j = JSON.parse(d.candidates?.[0]?.content?.parts?.filter((p) => !p.thought).map((p) => p.text ?? "").join("") || "{}") as { texto?: string; palavras?: { t?: string; ini?: number; fim?: number }[] };
  return {
    texto: j.texto ?? "",
    palavras: (j.palavras ?? []).map((p) => ({ texto: String(p.t ?? ""), ini_ms: Math.round(Number(p.ini ?? 0) * 1000), fim_ms: Math.round(Number(p.fim ?? 0) * 1000) })),
  };
}

function medidasDasPalavras(ps: Palavra[], fimFala_ms: number | null) {
  const zero = ps.filter((p) => p.fim_ms <= p.ini_ms).length;
  const fora = ps.filter((p, i) => i > 0 && p.ini_ms < ps[i - 1].ini_ms).length;
  return {
    palavras: ps.length, duracao_zero: zero, duracao_zero_pct: ps.length ? Math.round((zero / ps.length) * 1000) / 10 : 0, fora_de_ordem: fora,
    fim_ultima_s: ps.length ? Math.round(ps[ps.length - 1].fim_ms / 100) / 10 : null, fim_fala_s: fimFala_ms === null ? null : Math.round(fimFala_ms / 100) / 10,
  };
}

async function main() {
  carregarEnv();
  const { transcreverVideo, caminhoFfmpeg } = await import("@/lib/video/transcricao");
  const { transcrever } = await import("@/lib/transcricao");
  const { medirCusto } = await import("@/lib/llm/medidor");
  const chaveGemini = process.env.GEMINI_API_KEY;
  if (!chaveGemini || !process.env.OPENAI_API_KEY) throw new Error("faltam OPENAI_API_KEY ou GEMINI_API_KEY");
  await mkdir(PASTA, { recursive: true });

  // Áudios sintéticos com texto conhecido.
  const sinteticos = [
    { nome: "luciana", texto: REFERENCIA, voz: "Luciana", ruido: false, termos: ["Instagram"] },
    { nome: "luciana-ruido", texto: REFERENCIA, voz: "Luciana", ruido: true, termos: ["Instagram"] },
    { nome: "eddy-termos", texto: TERMOS_TEXTO, voz: "Eddy (Português (Brasil))", ruido: false, termos: TERMOS },
  ];
  const casos: { nome: string; arquivo: string; referencia: string | null; termos: string[] }[] = [];
  for (const s of sinteticos) {
    const aiff = path.join(PASTA, `${s.nome}.aiff`);
    const mp3 = path.join(PASTA, `${s.nome}.mp3`);
    if (!(await existe(mp3))) {
      execFileSync("say", ["-v", s.voz, "-r", "170", "-o", aiff, s.texto]);
      const filtro = s.ruido ? ["-filter_complex", "anoisesrc=color=pink:amplitude=0.06[r];[0:a][r]amix=inputs=2:duration=first:weights=1 1"] : [];
      execFileSync(caminhoFfmpeg(), ["-hide_banner", "-loglevel", "error", "-y", "-i", aiff, ...filtro, "-ac", "1", "-ar", "16000", "-b:a", "48k", mp3]);
    }
    casos.push({ nome: s.nome, arquivo: mp3, referencia: s.texto, termos: s.termos });
  }
  for (const v of VIDEOS) {
    const mp3 = path.join(PASTA, `${v.nome}.mp3`);
    if (!(await existe(mp3))) execFileSync(caminhoFfmpeg(), ["-hide_banner", "-loglevel", "error", "-y", "-i", v.arquivo, "-vn", "-ac", "1", "-ar", "16000", "-b:a", "48k", mp3]);
    casos.push({ nome: v.nome, arquivo: mp3, referencia: null, termos: v.termos });
  }

  const arq = path.join(PASTA, "respostas.json");
  const respostas: Record<string, unknown>[] = (await existe(arq)) ? JSON.parse(await readFile(arq, "utf8")) : [];
  const gasto = () => respostas.reduce((s, r) => s + Number(r.usd ?? 0), 0);
  const bracos = ["whisper-1", "gpt-transcribe", "gemini"] as const;
  // --palavras: só os vídeos pedidos, guardando o tempo de cada palavra (conferir o tempo do Gemini com o do whisper).
  const so = process.argv.includes("--palavras") ? ["roteiro1", "leonardo"] : null;
  for (const c of casos.filter((x) => !so || so.includes(x.nome)).map((x) => (so ? { ...x, nome: `${x.nome}-palavras` } : x))) {
    const audio = await readFile(c.arquivo);
    for (const b of bracos.filter((x) => !so || x !== "gpt-transcribe")) {
      if (respostas.some((r) => r.caso === c.nome && r.braco === b)) continue;
      if (gasto() > TETO_USD) { console.log(`teto de US$ ${TETO_USD}`); break; }
      const t0 = Date.now();
      let texto = "";
      let palavras: Palavra[] | null = null;
      let usd = 0;
      let erro: string | null = null;
      try {
        if (b === "whisper-1") {
          const { valor, dolares } = await medirCusto(() => transcreverVideo(path.resolve(c.arquivo), { provedor: "whisper-1", termos: c.termos }));
          texto = valor.transcricao.texto;
          palavras = valor.transcricao.palavras;
          usd = dolares || valor.custo_usd;
        } else if (b === "gpt-transcribe") {
          const { valor, dolares } = await medirCusto(() => transcrever({ audio: new Uint8Array(audio), mime: "audio/mpeg", nomeArquivo: "audio.mp3", vocabulario: c.termos, idioma: c.nome === "tela" ? undefined : "pt" }));
          texto = valor.texto;
          usd = dolares;
        } else {
          const { valor, dolares } = await medirCusto(() => geminiTranscrever(chaveGemini, audio, c.termos));
          texto = valor.texto;
          palavras = valor.palavras;
          usd = dolares;
        }
      } catch (e) {
        erro = e instanceof Error ? e.message.slice(0, 200) : "erro";
      }
      const ms = Date.now() - t0;
      const linha: Record<string, unknown> = {
        caso: c.nome, braco: b, ms, usd, erro, texto,
        ...(c.referencia ? { wer: Math.round(wer(c.referencia, texto) * 1000) / 10 } : {}),
        termos: c.termos.map((t) => ({ termo: t, certo: termoCerto(t, texto) })),
        ...(palavras ? { medidas: medidasDasPalavras(palavras, null) } : {}),
        ...(palavras && process.argv.includes("--palavras") ? { palavras } : {}),
      };
      respostas.push(linha);
      await writeFile(arq, JSON.stringify(respostas, null, 2));
      console.log(`${c.nome} ${b}: ${erro ? `ERRO ${erro}` : `${c.referencia ? `WER ${linha.wer}% ` : ""}${palavras ? `zero ${(linha.medidas as { duracao_zero_pct: number }).duracao_zero_pct}% ` : ""}`}${(ms / 1000).toFixed(1)} s US$ ${usd.toFixed(4)}`);
    }
  }
  console.log(`\nTotal US$ ${gasto().toFixed(4)}`);
}

main().catch((e) => {
  console.error(e instanceof Error ? `${e.name}: ${e.message}` : e);
  process.exit(1);
});
