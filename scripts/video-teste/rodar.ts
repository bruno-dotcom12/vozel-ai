// Teste Gemini x Claude (Rodada 7, 5b), passo 3: roda um braço em todos os Reels preparados e guarda as respostas,
// o custo e o tempo em .teste-video/respostas/<braco>--<modelo>.json. Reel já respondido não roda de novo.
//
// Braços:
//   claude       capa + quadros (sem áudio): o que o radar consegue hoje com o Claude.
//   claude-fala  capa + quadros + a transcrição com tempos (a mesma que o produto já terá para os vídeos do founder).
//                A fala dos 3 s do gabarito vem dessa transcrição: neste braço o critério "fala" não vale.
//   gemini       o vídeo inteiro (imagem e áudio) pela File API. SÓ RODA COM --confirmado (o Bruno confirma antes).
//
//   npx tsx --env-file=.env.local scripts/video-teste/rodar.ts --braco claude [--modelo claude-haiku-4-5] [--so <id>]
//   npx tsx --env-file=.env.local scripts/video-teste/rodar.ts --braco gemini --modelo gemini-3.8-flash --confirmado [--fps 2]
import { mkdir, readdir, readFile, writeFile, stat } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { analisarComClaude, analisarComGemini, apagarVideoGemini, enviarVideoGemini, type ImagemRotulada } from "../../src/lib/video/reels/bracos";
import type { ExecucaoReel } from "../../src/lib/video/reels/medicao";
import { OQUEVEIO_GEMINI, oQueVeioClaude, pedidoDoReel } from "../../src/lib/video/reels/pedido";
import { transcricaoComTempos } from "../../src/lib/video/reels/quadros";
import type { Transcricao } from "../../src/lib/video/contrato";
import { PASTA_TESTE } from "./comum";

const BRACOS = ["claude", "claude-fala", "gemini"] as const;
type Braco = (typeof BRACOS)[number];

function arg(nome: string): string | undefined {
  const i = process.argv.indexOf(nome);
  return i >= 0 ? process.argv[i + 1] : undefined;
}
const existe = (p: string) => stat(p).then(() => true, () => false);

interface ItemSelecao { id: string; nicho: string; usuario: string; legenda: string | null; video_ok: boolean; capa_ok: boolean }
type Execucao = ExecucaoReel & { modelo: string; tokens?: unknown };

async function imagensDoReel(pasta: string, comCapa: boolean): Promise<{ imagens: ImagemRotulada[]; tempos: number[] }> {
  const { tempos_ms } = JSON.parse(await readFile(path.join(pasta, "quadros.json"), "utf8")) as { tempos_ms: number[] };
  const arquivos = new Set(await readdir(path.join(pasta, "quadros")));
  const imagens: ImagemRotulada[] = [];
  // A API do Claude recusa imagem acima de 2000 px quando vêm várias: a capa desce para a largura dos quadros.
  if (comCapa) imagens.push({ rotulo: "Imagem 1: capa do Reels.", jpeg: await sharp(path.join(pasta, "capa.jpg")).resize({ width: 480, withoutEnlargement: true }).jpeg({ quality: 80 }).toBuffer() });
  const tempos: number[] = [];
  for (const t of tempos_ms) {
    const nome = `${String(t).padStart(7, "0")}.jpg`;
    if (!arquivos.has(nome)) continue;
    tempos.push(t);
    imagens.push({ rotulo: `Imagem ${imagens.length + 1}: quadro em ${(t / 1000).toFixed(1)} s.`, jpeg: await readFile(path.join(pasta, "quadros", nome)) });
  }
  return { imagens, tempos };
}

async function main() {
  const braco = arg("--braco") as Braco | undefined;
  if (!braco || !BRACOS.includes(braco)) throw new Error(`--braco ${BRACOS.join(" | ")}`);
  const modelo = arg("--modelo") ?? (braco === "gemini" ? "gemini-3.8-flash" : "claude-haiku-4-5");
  const so = arg("--so");
  if (braco === "gemini") {
    if (!process.argv.includes("--confirmado")) throw new Error("O braço Gemini só roda com --confirmado, depois do ok do Bruno.");
    if (!process.env.GEMINI_API_KEY) throw new Error("Falta GEMINI_API_KEY no .env.local.");
  } else if (!process.env.ANTHROPIC_API_KEY) throw new Error("Falta ANTHROPIC_API_KEY.");
  const fps = arg("--fps") ? Number(arg("--fps")) : undefined;
  const resolucao = arg("--resolucao") as "MEDIA_RESOLUTION_LOW" | "MEDIA_RESOLUTION_MEDIUM" | "MEDIA_RESOLUTION_HIGH" | undefined;

  const selecao = (JSON.parse(await readFile(path.join(PASTA_TESTE, "selecao.json"), "utf8")) as ItemSelecao[])
    .filter((s) => s.video_ok && (!so || s.id === so));
  const pastaResp = path.join(PASTA_TESTE, "respostas");
  await mkdir(pastaResp, { recursive: true });
  const rotulo = `${braco}--${modelo}${fps ? `--fps${fps}` : ""}${resolucao ? `--${resolucao.replace("MEDIA_RESOLUTION_", "").toLowerCase()}` : ""}`;
  const arq = path.join(pastaResp, `${rotulo}.json`);
  const feitas: Execucao[] = (await existe(arq)) ? JSON.parse(await readFile(arq, "utf8")) : [];
  const porId = new Map(feitas.filter((e) => e.resposta).map((e) => [e.id, e]));

  const duracoes = new Map((JSON.parse(await readFile(path.join(PASTA_TESTE, "gabarito.json"), "utf8")) as { id: string; duracao_s: number }[]).map((g) => [g.id, g.duracao_s]));
  const fila = selecao.filter((s) => !porId.has(s.id));
  console.log(`${rotulo}: ${fila.length} Reels a rodar (${porId.size} já feitos).`);
  const rodarUm = async (s: ItemSelecao): Promise<Execucao> => {
    const pasta = path.join(PASTA_TESTE, s.id);
    const t0 = Date.now();
    try {
      if (braco === "gemini") {
        const mime = "video/mp4";
        const arquivo = await enviarVideoGemini(await readFile(path.join(pasta, "video.mp4")), mime, s.id, { chave: process.env.GEMINI_API_KEY!, modelo });
        try {
          const r = await analisarComGemini(arquivo, mime, pedidoDoReel({ nicho: s.nicho, usuario: s.usuario, legenda_post: s.legenda }, OQUEVEIO_GEMINI), {
            chave: process.env.GEMINI_API_KEY!, modelo, fps, resolucao,
          });
          // Tempo total conta o envio: é o que a análise custaria no radar.
          return { id: s.id, resposta: r.resposta, modelo: r.modelo, tokens: r.tokens, dolares: r.dolares, ms: Date.now() - t0 };
        } finally {
          await apagarVideoGemini(arquivo.name, { chave: process.env.GEMINI_API_KEY! });
        }
      }
      const comCapa = s.capa_ok && (await existe(path.join(pasta, "capa.jpg")));
      const { imagens, tempos } = await imagensDoReel(pasta, comCapa);
      const duracao_ms = Math.round((duracoes.get(s.id) ?? 0) * 1000);
      let fala: string | undefined;
      if (braco === "claude-fala" && (await existe(path.join(pasta, "transcricao.json")))) {
        const t = JSON.parse(await readFile(path.join(pasta, "transcricao.json"), "utf8")) as Transcricao;
        fala = t.palavras.length ? transcricaoComTempos(t.palavras) : "(sem fala)";
      }
      const pedido = pedidoDoReel({ nicho: s.nicho, usuario: s.usuario, legenda_post: s.legenda }, oQueVeioClaude(tempos, comCapa, duracao_ms, fala));
      const r = await analisarComClaude(pedido, imagens, { chave: process.env.ANTHROPIC_API_KEY!, modelo });
      return { id: s.id, resposta: r.resposta, modelo: r.modelo, tokens: r.tokens, dolares: r.dolares, ms: Date.now() - t0 };
    } catch (e) {
      return { id: s.id, resposta: null, erro: (e as Error).message.slice(0, 300), modelo, dolares: 0, ms: Date.now() - t0 };
    }
  };

  // Três de cada vez: o bastante para medir o tempo real sem bater em limite de taxa.
  const resultados: Execucao[] = [];
  for (let i = 0; i < fila.length; i += 3) {
    const lote = await Promise.all(fila.slice(i, i + 3).map(rodarUm));
    for (const r of lote) console.log(`  ${r.id} ${r.resposta ? "ok" : `ERRO ${r.erro}`} US$ ${r.dolares.toFixed(4)} ${(r.ms / 1000).toFixed(1)}s`);
    resultados.push(...lote);
    const todas = [...porId.values(), ...resultados];
    await writeFile(arq, JSON.stringify(todas, null, 1));
  }
  const todas = [...porId.values(), ...resultados];
  const custo = todas.reduce((s, e) => s + e.dolares, 0);
  console.log(`${path.relative(process.cwd(), arq)}: ${todas.filter((e) => e.resposta).length}/${todas.length} ok, US$ ${custo.toFixed(4)}.`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
