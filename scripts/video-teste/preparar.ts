// Teste Gemini x Claude (Rodada 7, 5b), passo 2: prepara cada Reel baixado. Nada aqui chama o Gemini.
// - duração (ffprobe) e trocas de plano (scdet) -> gabarito automático, revisável;
// - quadros para o braço Claude (gancho a cada 0,5 s, depois de cada corte e a cada 3 s; até 28);
// - folhas de contato para a pessoa anotar o gabarito (3 primeiros segundos e o vídeo inteiro);
// - transcrição com tempo por palavra (whisper-1, US$ 0,006 por minuto) -> fala dos 3 s no gabarito e o braço
//   "Claude com fala". --sem-transcricao pula.
// Os campos que só uma pessoa anota (texto na tela, estilo de legenda, virada) nunca são sobrescritos.
//
//   npx tsx --env-file=.env.local scripts/video-teste/preparar.ts [--sem-transcricao] [--limiar 10]
import { mkdir, readFile, writeFile, stat } from "node:fs/promises";
import path from "node:path";
import { detectarCortes, extrairQuadro, infoDoVideo, rodar } from "../../src/lib/video/ffmpeg";
import { planoDeQuadros } from "../../src/lib/video/reels/quadros";
import type { GabaritoReel } from "../../src/lib/video/reels/medicao";
import { caminhoFfmpeg, transcreverVideo } from "../../src/lib/video/transcricao";
import type { Transcricao } from "../../src/lib/video/contrato";
import { PASTA_TESTE } from "./comum";

const existe = (p: string) => stat(p).then(() => true, () => false);
const lerJson = async <T>(p: string, padrao: T): Promise<T> => ((await existe(p)) ? (JSON.parse(await readFile(p, "utf8")) as T) : padrao);

interface ItemSelecao { id: string; nicho: string; usuario: string; permalink: string | null; video_ok: boolean }

function fala3s(t: Transcricao | null): string | null {
  if (!t) return null;
  const txt = t.palavras.filter((p) => p.ini_ms < 3000).map((p) => p.texto.trim()).join(" ").trim();
  return txt || null;
}

async function folhas(video: string, pasta: string, duracaoS: number) {
  const ff = caminhoFfmpeg();
  // 3 primeiros segundos: 7 quadros (0; 0,5; ... 3 s) lado a lado.
  await rodar(ff, ["-hide_banner", "-loglevel", "error", "-y", "-t", "3.2", "-i", video, "-vf", "fps=2,scale=270:-2,tile=7x1", "-frames:v", "1", path.join(pasta, "folha-gancho.jpg")]);
  // Vídeo inteiro: um quadro a cada 2 s (até 60), 10 por linha.
  const passo = Math.max(2, Math.ceil(duracaoS / 60));
  const linhas = Math.max(1, Math.ceil(duracaoS / passo / 10));
  await rodar(ff, ["-hide_banner", "-loglevel", "error", "-y", "-i", video, "-vf", `fps=1/${passo},scale=160:-2,tile=10x${linhas}`, "-frames:v", "1", path.join(pasta, "folha-inteira.jpg")], { timeoutMs: 300_000 });
  return passo;
}

async function main() {
  const semTranscricao = process.argv.includes("--sem-transcricao");
  const i = process.argv.indexOf("--limiar");
  const limiar = i >= 0 ? Number(process.argv[i + 1]) || 10 : 10;
  const selecao = await lerJson<ItemSelecao[]>(path.join(PASTA_TESTE, "selecao.json"), []);
  if (!selecao.length) throw new Error("Rode antes scripts/video-teste/baixar.ts");
  const arqGab = path.join(PASTA_TESTE, "gabarito.json");
  const anteriores = new Map((await lerJson<GabaritoReel[]>(arqGab, [])).map((g) => [g.id, g]));
  const gabaritos: GabaritoReel[] = [];
  const anotar: string[] = ["# Gabarito para anotar (teste Gemini x Claude)", "", "Para cada Reel: abra o vídeo (video.mp4) e as folhas; preencha em gabarito.json `texto_tela_3s` (texto escrito nos 3 s que não é legenda da fala; null se não houver), `estilo_legenda` (destaque, frase, caixa, salta, discreta, sem_legenda, outro), `virada_s` (segundo em que o vídeo muda de chave; null se não houver). Confira `fala_3s` e `cortes_s`; no fim, `revisado: true`.", ""];
  let custo = 0;

  for (const s of selecao.filter((x) => x.video_ok)) {
    const pasta = path.join(PASTA_TESTE, s.id);
    const video = path.join(pasta, "video.mp4");
    const info = await infoDoVideo(video);
    const cortes = await detectarCortes(video, { limiar });
    const plano = planoDeQuadros(info.duracao_ms, cortes);
    await mkdir(path.join(pasta, "quadros"), { recursive: true });
    for (const t of plano) {
      const destino = path.join(pasta, "quadros", `${String(t).padStart(7, "0")}.jpg`);
      if (!(await existe(destino))) await extrairQuadro(video, t, destino, { largura: 480 });
    }
    await writeFile(path.join(pasta, "quadros.json"), JSON.stringify({ tempos_ms: plano, cortes_ms: cortes }, null, 1));
    const passoFolha = await folhas(video, pasta, info.duracao_ms / 1000);

    let transcricao: Transcricao | null = await lerJson<Transcricao | null>(path.join(pasta, "transcricao.json"), null);
    if (!transcricao && !semTranscricao && info.tem_audio) {
      try {
        const r = await transcreverVideo(video, { provedor: "whisper-1" });
        transcricao = r.transcricao;
        custo += r.custo_usd;
      } catch (e) {
        // Só música ou sem fala: o gabarito da fala é "sem fala".
        if ((e as { codigo?: string }).codigo !== "vazia") throw e;
        transcricao = { provedor: "whisper-1", idioma: "", palavras: [], texto: "" };
      }
      await writeFile(path.join(pasta, "transcricao.json"), JSON.stringify(transcricao));
    }

    const antes = anteriores.get(s.id);
    const g: GabaritoReel = {
      id: s.id,
      duracao_s: Math.round(info.duracao_ms / 100) / 10,
      // Revisado por pessoa: fica o que ela deixou.
      cortes_s: antes?.revisado ? antes.cortes_s : cortes.map((c) => Math.round(c / 100) / 10),
      fala_3s: antes?.revisado ? antes.fala_3s : fala3s(transcricao),
      ...(antes && "texto_tela_3s" in antes ? { texto_tela_3s: antes.texto_tela_3s } : {}),
      ...(antes?.estilo_legenda ? { estilo_legenda: antes.estilo_legenda } : {}),
      ...(antes && "virada_s" in antes ? { virada_s: antes.virada_s } : {}),
      revisado: antes?.revisado ?? false,
    };
    gabaritos.push(g);
    anotar.push(
      `## ${s.id} (${s.nicho}, @${s.usuario}, ${g.duracao_s} s)`,
      `- Post: ${s.permalink ?? "sem link"}`,
      `- Vídeo: ${path.relative(PASTA_TESTE, video)} | folhas: ${s.id}/folha-gancho.jpg (0 a 3 s, a cada 0,5 s), ${s.id}/folha-inteira.jpg (a cada ${passoFolha} s)`,
      `- Automático: ${g.cortes_s.length} cortes; fala 3 s: ${g.fala_3s ? `"${g.fala_3s}"` : "sem fala"}`,
      "",
    );
    console.log(`${s.id} ${g.duracao_s}s cortes=${cortes.length} quadros=${plano.length} fala=${g.fala_3s ? "sim" : "não"}`);
  }
  await writeFile(arqGab, JSON.stringify(gabaritos, null, 2));
  await writeFile(path.join(PASTA_TESTE, "ANOTAR.md"), anotar.join("\n"));
  console.log(`gabarito.json e ANOTAR.md prontos (${gabaritos.length} Reels). Transcrição: US$ ${custo.toFixed(4)}.`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
