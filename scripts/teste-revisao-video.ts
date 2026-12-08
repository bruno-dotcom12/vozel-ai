// Teste do protótipo da revisão do vídeo gravado (docs/pesquisa/teste-revisao-video-gemini.md): 6 vídeos de teste
// locais, com o roteiro ao lado. Braços: Gemini assistindo ao vídeo x whisper (transcrição já feita nas bancas) +
// Haiku com 3 quadros e as medidas do ffmpeg. Custo no livro custos_ia como prova. Saída em .teste-video/revisao/.
//   npx tsx --tsconfig tsconfig.json scripts/teste-revisao-video.ts --preparar   (ffmpeg: 720p, quadros, medidas; grátis)
//   npx tsx --tsconfig tsconfig.json scripts/teste-revisao-video.ts --bracos     (Gemini e Haiku)
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

const PASTA = ".teste-video/revisao";
const TETO_USD = 0.4;

interface Video {
  nome: string;
  arquivo: string;
  transcricao: string;
  /** "real": o roteiro da pauta da conta de teste; "teste": escrito para o teste (gancho conhecido). */
  origem_roteiro: "real" | "teste";
  roteiro: { gancho: string; cenas: { fala: string }[] };
}

const BANCA2 = ".teste-video/banca-video-2";
const BANCA1 = ".teste-video/banca-video";

const VIDEOS: Video[] = [
  { nome: "roteiro1", arquivo: "video-teste/IMG_2613.MOV", transcricao: `${BANCA2}/roteiro1/transcricao.json`, origem_roteiro: "real", roteiro: JSON.parse(readFileSync(`${BANCA2}/roteiro1/item.json`, "utf8")).roteiro },
  { nome: "roteiro2", arquivo: "video-teste/IMG_2614 2.MOV", transcricao: `${BANCA2}/roteiro2/transcricao.json`, origem_roteiro: "real", roteiro: JSON.parse(readFileSync(`${BANCA2}/roteiro2/item.json`, "utf8")).roteiro },
  {
    nome: "demoday", arquivo: "video-teste/IMG_2280.MOV", transcricao: `${BANCA2}/demoday/transcricao.json`, origem_roteiro: "teste",
    roteiro: { gancho: "A nossa empresa é a Recalo, e ela avisa a escola de inglês antes de o aluno desistir.", cenas: [{ fala: "A nossa empresa é a Recalo, e ela avisa a escola de inglês antes de o aluno desistir." }, { fala: "Hoje a escola só descobre quando o aluno já cancelou." }] },
  },
  {
    nome: "leonardo", arquivo: "video-teste/957907d9-8dae-4216-b845-0db7d45079f7.mp4", transcricao: `${BANCA2}/leonardo/transcricao.json`, origem_roteiro: "teste",
    roteiro: { gancho: "Boa noite, galera da Agrolink, me chamo Leonardo.", cenas: [{ fala: "Boa noite, galera da Agrolink, me chamo Leonardo." }, { fala: "Minha ligação com o agronegócio vem da minha família, da pecuária." }] },
  },
  {
    nome: "livros", arquivo: "video-teste/8B50E98B-545C-4310-996E-E9288C11B394.mp4", transcricao: `${BANCA1}/8b50e98b/transcricao.json`, origem_roteiro: "teste",
    roteiro: { gancho: "Esses três livros mudaram o jeito como eu tomo decisão.", cenas: [{ fala: "Esses três livros mudaram o jeito como eu tomo decisão." }, { fala: "O primeiro é sobre a vida de quem escreveu." }] },
  },
  {
    nome: "tela", arquivo: `video-teste/${readdirSync("video-teste").find((f) => f.startsWith("ScreenRecording")) ?? "ScreenRecording.mov"}`, transcricao: `${BANCA1}/screenrecording/transcricao.json`, origem_roteiro: "teste",
    roteiro: { gancho: "Olha o que acontece quando eu clico aqui no aplicativo.", cenas: [{ fala: "Olha o que acontece quando eu clico aqui no aplicativo." }] },
  },
];

function carregarEnv() {
  for (const l of readFileSync(".env.local", "utf8").split("\n")) {
    const m = l.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}
const existe = (p: string) => stat(p).then(() => true, () => false);
const QUADROS_MS = [300, 700, 1000, 2000, 3000];

async function preparar() {
  const { rodar, infoDoVideo, extrairQuadro } = await import("@/lib/video/ffmpeg");
  const { caminhoFfmpeg } = await import("@/lib/video/transcricao");
  for (const v of VIDEOS) {
    const dir = path.join(PASTA, v.nome);
    await mkdir(dir, { recursive: true });
    const info = await infoDoVideo(v.arquivo);
    const leve = path.join(dir, "720p.mp4");
    if (!(await existe(leve))) {
      // O lado maior em 1280 (720p), com o áudio: é o que o Gemini assiste.
      await rodar(caminhoFfmpeg(), ["-hide_banner", "-loglevel", "error", "-y", "-i", v.arquivo, "-vf", "scale='if(gt(ih,iw),-2,1280)':'if(gt(ih,iw),1280,-2)'",
        "-c:v", "libx264", "-preset", "veryfast", "-crf", "26", "-c:a", "aac", "-b:a", "96k", "-movflags", "+faststart", leve], { timeoutMs: 600_000 });
    }
    for (const ms of [...QUADROS_MS, Math.round(info.duracao_ms / 2)]) {
      const q = path.join(dir, `quadro-${ms}.jpg`);
      if (!(await existe(q))) await extrairQuadro(v.arquivo, ms, q, { largura: 480 });
    }
    const { stderr } = await rodar(caminhoFfmpeg(), ["-hide_banner", "-i", v.arquivo, "-vn", "-af", "volumedetect", "-f", "null", "-"], { timeoutMs: 300_000 });
    const volume = (k: string) => Number(stderr.match(new RegExp(`${k}: (-?[\\d.]+) dB`))?.[1] ?? NaN);
    const proporcao = info.largura && info.altura ? Math.round((Math.min(info.largura, info.altura) / Math.max(info.largura, info.altura)) * 1000) / 1000 : null;
    const medidas = {
      largura: info.largura, altura: info.altura, duracao_s: Math.round(info.duracao_ms / 100) / 10, proporcao,
      em_pe: !!info.altura && !!info.largura && info.altura > info.largura,
      volume_medio_db: volume("mean_volume"), volume_pico_db: volume("max_volume"),
    };
    await writeFile(path.join(dir, "medidas.json"), JSON.stringify(medidas, null, 2));
    await writeFile(path.join(dir, "roteiro.json"), JSON.stringify({ origem: v.origem_roteiro, ...v.roteiro }, null, 2));
    console.log(v.nome, JSON.stringify(medidas));
  }
}

async function bracos() {
  const { revisarGravacaoGemini, SISTEMA_REVISAO, pedidoRevisao, lerRevisao } = await import("@/lib/video/revisao-gemini");
  const { provedorConfigurado } = await import("@/lib/llm");
  const { medirCusto } = await import("@/lib/llm/medidor");
  const chave = process.env.GEMINI_API_KEY;
  const haiku = provedorConfigurado("rapido");
  if (!chave || !haiku?.gerarComAnexos) throw new Error("faltam GEMINI_API_KEY ou o Claude (rapido) com anexos");
  let total = 0;
  for (const v of VIDEOS) {
    const dir = path.join(PASTA, v.nome);
    const medidas = JSON.parse(await readFile(path.join(dir, "medidas.json"), "utf8"));
    if (total > TETO_USD) { console.log(`teto de US$ ${TETO_USD}; parei em ${v.nome}`); break; }

    const arqG = path.join(dir, "gemini.json");
    if (!(await existe(arqG))) {
      const t0 = Date.now();
      try {
        const { valor: r, dolares } = await medirCusto(() => revisarGravacaoGemini(readFileSync(path.join(dir, "720p.mp4")), "video/mp4", v.roteiro, { chave, modelo: process.env.GEMINI_MODEL_RADAR || "gemini-3.8-flash" }));
        total += dolares;
        await writeFile(arqG, JSON.stringify({ revisao: r.revisao, bruto: r.revisao ? undefined : r.bruto, usd: dolares, ms: Date.now() - t0 }, null, 2));
        console.log(`${v.nome} gemini: US$ ${dolares.toFixed(4)} em ${((Date.now() - t0) / 1000).toFixed(1)} s`);
      } catch (e) {
        console.log(`${v.nome} gemini falhou: ${e instanceof Error ? e.message : e}`);
      }
    }

    const arqH = path.join(dir, "haiku.json");
    if (!(await existe(arqH))) {
      const t = JSON.parse(await readFile(v.transcricao, "utf8")) as { texto: string; idioma?: string; palavras?: { texto: string; ini_ms: number; fim_ms: number }[] };
      const tresSeg = (t.palavras ?? []).filter((p) => p.ini_ms < 3000).map((p) => `${p.texto} (${(p.ini_ms / 1000).toFixed(1)} s)`).join(" ");
      // O quadro do meio: o que não é dos primeiros segundos.
      const meio = readdirSync(dir).map((f) => Number(f.match(/^quadro-(\d+)\.jpg$/)?.[1])).find((ms) => Number.isFinite(ms) && !QUADROS_MS.includes(ms))!;
      const quadros = [300, 1000, meio].map((ms) => ({ mime: "image/jpeg" as const, dadosBase64: readFileSync(path.join(dir, `quadro-${ms}.jpg`)).toString("base64") }));
      const extras = [
        "Você não vê o vídeo: recebe 3 quadros (0,3 s, 1 s e o meio do vídeo), a transcrição da fala (whisper) e as medidas do arquivo.",
        `Medidas: ${medidas.largura}x${medidas.altura}, ${medidas.duracao_s} s, volume médio ${medidas.volume_medio_db} dB, pico ${medidas.volume_pico_db} dB.`,
        `Fala nos primeiros 3 s, com o início de cada palavra: ${tresSeg || "(nenhuma palavra)"}`,
        `Transcrição inteira (${t.idioma ?? "?"}): ${t.texto.slice(0, 3000)}`,
      ].join("\n");
      const t0 = Date.now();
      try {
        const { valor: texto, dolares } = await medirCusto(() => haiku.gerarComAnexos!(SISTEMA_REVISAO, pedidoRevisao(v.roteiro, extras), quadros, { temperatura: 0 }));
        total += dolares;
        const revisao = lerRevisao(texto);
        await writeFile(arqH, JSON.stringify({ revisao, bruto: revisao ? undefined : texto, usd: dolares, ms: Date.now() - t0 }, null, 2));
        console.log(`${v.nome} haiku: US$ ${dolares.toFixed(4)} em ${((Date.now() - t0) / 1000).toFixed(1)} s`);
      } catch (e) {
        console.log(`${v.nome} haiku falhou: ${e instanceof Error ? e.message : e}`);
      }
    }
  }
  console.log(`\nTotal desta rodada: US$ ${total.toFixed(4)}`);
}

async function main() {
  carregarEnv();
  if (process.argv.includes("--preparar")) return preparar();
  if (process.argv.includes("--bracos")) return bracos();
  console.log("Use --preparar ou --bracos.");
}

main().catch((e) => {
  console.error(e instanceof Error ? `${e.name}: ${e.message}` : e);
  process.exit(1);
});
