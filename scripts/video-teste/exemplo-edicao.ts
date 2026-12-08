// Edição automática num vídeo de exemplo (Rodada 7): gera uma fala com os defeitos de gravação de verdade (saudação,
// "éé", take abandonado e regravado, palavra repetida, recomeço e silêncios) na voz do macOS, sobre um vídeo 9:16 com
// relógio na tela (para ver os cortes), transcreve (whisper-1, centavos), roda edicaoAutomatica e queima os 5 estilos
// de legenda com o gancho. Com --guias desenha a área segura do Reels em vermelho. Saída em .teste-video/exemplo/.
// Também aceita um vídeo seu: --video caminho.mp4 (fica só nesta máquina).
//
//   npx tsx --env-file=.env.local scripts/video-teste/exemplo-edicao.ts [--guias] [--video meu.mp4] [--cor "#7C3AED"] [--fonte Montserrat]
import { mkdir, readFile, writeFile, stat } from "node:fs/promises";
import path from "node:path";
import { ESTILOS_LEGENDA, RENDER, trechosFinais, type Transcricao } from "../../src/lib/video/contrato";
import { avisoDeDuracao, edicaoAutomatica, resumoDosCortes } from "../../src/lib/video/edicao-auto";
import { detectarSilencios, infoDoVideo, rodar } from "../../src/lib/video/ffmpeg";
import { legendaAss } from "../../src/lib/video/legenda";
import { caminhoFfmpeg, transcreverVideo } from "../../src/lib/video/transcricao";
import { PASTA_TESTE } from "./comum";

const FALA =
  "Oi pessoal, tudo bem? [[slnc 1200]] Éé... [[slnc 700]] O maior erro de quem abre [[slnc 1600]] " +
  "O maior erro de quem abre clínica é contratar antes de ter processo. [[slnc 1400]] " +
  "Eu eu vi isso em três clínicas este ano. [[slnc 500]] A gente perdeu, [[slnc 300]] a gente perdeu dinheiro com isso. [[slnc 2200]] " +
  "Primeiro, escreva o passo a passo do atendimento. [[slnc 900]] Depois contrate. [[slnc 1500]] Salve este vídeo para lembrar.";

function arg(nome: string): string | undefined {
  const i = process.argv.indexOf(nome);
  return i >= 0 ? process.argv[i + 1] : undefined;
}
const existe = (p: string) => stat(p).then(() => true, () => false);

async function main() {
  const pasta = path.join(PASTA_TESTE, "exemplo");
  await mkdir(pasta, { recursive: true });
  const ff = caminhoFfmpeg();
  const video = arg("--video") ? path.resolve(arg("--video")!) : path.join(pasta, "bruto.mp4");
  if (!arg("--video") && !(await existe(video))) {
    const aiff = path.join(pasta, "fala.aiff");
    await rodar("say", ["-v", "Luciana", "-r", "175", "-o", aiff, FALA]);
    // Fundo com relógio (testsrc2) em 9:16: o número na tela mostra onde cada corte caiu.
    await rodar(ff, ["-hide_banner", "-loglevel", "error", "-y", "-i", aiff, "-f", "lavfi", "-i", `testsrc2=s=${RENDER.largura}x${RENDER.altura}:r=30`,
      "-shortest", "-map", "1:v", "-map", "0:a", "-c:v", "libx264", "-preset", "veryfast", "-crf", "30", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "128k", video]);
  }
  const info = await infoDoVideo(video);
  const arqT = path.join(pasta, `${path.basename(video, path.extname(video))}.transcricao.json`);
  let t: Transcricao;
  if (await existe(arqT)) t = JSON.parse(await readFile(arqT, "utf8"));
  else {
    const r = await transcreverVideo(video, { provedor: "whisper-1", idioma: "pt" });
    t = r.transcricao;
    await writeFile(arqT, JSON.stringify(t, null, 1));
    console.log(`Transcrição: ${t.palavras.length} palavras, US$ ${r.custo_usd.toFixed(4)}.`);
  }
  const silencios = await detectarSilencios(video, { duracaoMs: info.duracao_ms });
  const marca = { cor: arg("--cor") ?? "#7C3AED", fonte: arg("--fonte") ?? "Montserrat" };
  const edicao = edicaoAutomatica(t, { duracao_s: info.duracao_ms / 1000, marca, silencios });
  await writeFile(path.join(pasta, "edicao.json"), JSON.stringify(edicao, null, 1));

  const trechos = trechosFinais(edicao);
  console.log("Transcrição:", t.palavras.map((p) => p.texto).join(" "));
  console.log("Resumo:", resumoDosCortes(t, { duracao_s: info.duracao_ms / 1000, silencios }));
  console.log("Gancho na tela:", JSON.stringify(edicao.gancho_tela.texto), "| aviso:", avisoDeDuracao(edicao));
  console.log("Trechos:", trechos.map((x) => `${(x.ini_ms / 1000).toFixed(2)}-${(x.fim_ms / 1000).toFixed(2)}`).join(" "));

  // Prévia do render (a de verdade é da Forja: -14 LUFS, H.264 1080x1920): trechos em ordem, escala 9:16 e a legenda.
  const fontes = path.resolve("assets/fonts");
  const partes = trechos.map((x, i) =>
    `[0:v]trim=start=${x.ini_ms / 1000}:end=${x.fim_ms / 1000},setpts=PTS-STARTPTS[v${i}];[0:a]atrim=start=${x.ini_ms / 1000}:end=${x.fim_ms / 1000},asetpts=PTS-STARTPTS[a${i}]`);
  const concat = `${trechos.map((_, i) => `[v${i}][a${i}]`).join("")}concat=n=${trechos.length}:v=1:a=1[vc][ac]`;
  const escala = `[vc]scale=${RENDER.largura}:${RENDER.altura}:force_original_aspect_ratio=increase,crop=${RENDER.largura}:${RENDER.altura},setsar=1[ve]`;
  const a = RENDER.area_segura;
  const guias = process.argv.includes("--guias")
    ? `,drawbox=x=${a.esquerda}:y=${a.topo}:w=${RENDER.largura - a.esquerda - a.direita}:h=${RENDER.altura - a.topo - a.base}:color=red@0.8:t=4`
    : "";
  for (const estilo of ESTILOS_LEGENDA) {
    const ass = path.join(pasta, `legenda-${estilo}.ass`);
    await writeFile(ass, legendaAss({ ...edicao, legenda: { ...edicao.legenda, estilo } }, t));
    const saida = path.join(pasta, `final-${estilo}.mp4`);
    const esc = (p: string) => p.replace(/\\/g, "/").replace(/:/g, "\\:").replace(/'/g, "\\'");
    const filtro = [...partes, concat, escala, `[ve]ass=filename='${esc(ass)}':fontsdir='${esc(fontes)}'${guias}[vo]`].join(";");
    await rodar(ff, ["-hide_banner", "-loglevel", "error", "-y", "-i", video, "-filter_complex", filtro, "-map", "[vo]", "-map", "[ac]",
      "-c:v", "libx264", "-preset", "veryfast", "-crf", "26", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", saida], { timeoutMs: 600_000 });
    // Folha: 1 quadro a cada 1,5 s, para conferir legenda, gancho e área segura sem abrir o vídeo.
    await rodar(ff, ["-hide_banner", "-loglevel", "error", "-y", "-i", saida, "-vf", "fps=2/3,scale=270:-2,tile=8x2", "-frames:v", "1", path.join(pasta, `folha-${estilo}.jpg`)]);
    const final = await infoDoVideo(saida);
    console.log(`  ${estilo}: ${(final.duracao_ms / 1000).toFixed(1)} s -> ${path.relative(process.cwd(), saida)}`);
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
