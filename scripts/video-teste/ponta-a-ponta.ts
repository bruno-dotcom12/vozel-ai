// Ponta a ponta local num vídeo real (Rodada 7): transcrição por palavra -> silêncios -> edicaoAutomatica -> render
// da Forja (renderizarVideo, o mesmo do servidor) nos 5 estilos -> capa -> quadros para conferir. Nada sobe para o
// R2 nem para o banco. Saída em .teste-video/<nome>/ (fora do git). Precisa de um ffmpeg com libass (FFMPEG_PATH).
//
//   FFMPEG_PATH=.../ffmpeg-static npx tsx --env-file=.env.local scripts/video-teste/ponta-a-ponta.ts video-teste/IMG_2601.MOV [--cor "#7C3AED"] [--fonte Montserrat]
import { mkdir, readFile, writeFile, stat } from "node:fs/promises";
import path from "node:path";
import { ESTILOS_LEGENDA, trechosFinais, type Transcricao } from "../../src/lib/video/contrato";
import { avisoDeDuracao, edicaoAutomatica, resumoDosCortes } from "../../src/lib/video/edicao-auto";
import { detectarSilencios, extrairQuadro, infoDoVideo, medirEnergia, rodar } from "../../src/lib/video/ffmpeg";
import { palavrasFinais } from "../../src/lib/video/legenda";
import { renderizarCapa, renderizarVideo } from "../../src/lib/video/render";
import { caminhoFfmpeg, transcreverVideo } from "../../src/lib/video/transcricao";
import { aplicarPosicaoLivre, medirBandasDoGancho } from "../../src/lib/video/zona-livre";
import { PASTA_TESTE } from "./comum";

function arg(nome: string): string | undefined {
  const i = process.argv.indexOf(nome);
  return i >= 0 ? process.argv[i + 1] : undefined;
}
const existe = (p: string) => stat(p).then(() => true, () => false);

async function main() {
  const entrada = process.argv[2];
  if (!entrada || entrada.startsWith("--")) throw new Error("Uso: ponta-a-ponta.ts <video> [--cor #RRGGBB] [--fonte Família]");
  const video = path.resolve(entrada);
  const pasta = path.join(PASTA_TESTE, path.basename(video, path.extname(video)).toLowerCase());
  await mkdir(pasta, { recursive: true });
  const info = await infoDoVideo(video);
  console.log(`Original: ${info.largura}x${info.altura}, ${info.fps} fps, ${(info.duracao_ms / 1000).toFixed(1)} s, áudio ${info.tem_audio ? "sim" : "não"}.`);

  const arqT = path.join(pasta, "transcricao.json");
  let t: Transcricao;
  if (await existe(arqT)) t = JSON.parse(await readFile(arqT, "utf8"));
  else {
    const r = await transcreverVideo(video, { provedor: "whisper-1", idioma: "pt" });
    t = r.transcricao;
    await writeFile(arqT, JSON.stringify(t, null, 1));
    console.log(`Transcrição: ${t.palavras.length} palavras, US$ ${r.custo_usd.toFixed(4)}, extração ${r.ms_extracao} ms, transcrição ${r.ms_transcricao} ms.`);
  }
  const silencios = await detectarSilencios(video, { duracaoMs: info.duracao_ms });
  const energia = await medirEnergia(video);
  const marca = { cor: arg("--cor") ?? "#7C3AED", fonte: arg("--fonte") ?? "Montserrat" };
  const t0 = Date.now();
  const edicaoBase = edicaoAutomatica(t, { duracao_s: info.duracao_ms / 1000, marca, silencios, energia });
  const edicao = aplicarPosicaoLivre(edicaoBase, await medirBandasDoGancho(video, caminhoFfmpeg()));
  const msEdicao = Date.now() - t0;
  await writeFile(path.join(pasta, "edicao.json"), JSON.stringify(edicao, null, 1));

  console.log("Fala:", t.palavras.map((p) => `${p.texto}@${(p.ini_ms / 1000).toFixed(2)}`).join(" "));
  console.log("Silêncios:", silencios.map((s) => `${(s.ini_ms / 1000).toFixed(2)}-${(s.fim_ms / 1000).toFixed(2)}`).join(" ") || "nenhum");
  console.log("Cortes:", resumoDosCortes(t, { duracao_s: info.duracao_ms / 1000, silencios, energia }), `(${msEdicao} ms)`);
  console.log("Trechos:", trechosFinais(edicao).map((x) => `${(x.ini_ms / 1000).toFixed(2)}-${(x.fim_ms / 1000).toFixed(2)}`).join(" "));
  console.log("Fica na legenda:", palavrasFinais(edicao, t).map((p) => p.texto).join(" "));
  console.log("Gancho:", JSON.stringify(edicao.gancho_tela.texto), "| aviso:", avisoDeDuracao(edicao));

  const ff = caminhoFfmpeg();
  for (const estilo of ESTILOS_LEGENDA) {
    const r = await renderizarVideo(video, { ...edicao, legenda: { ...edicao.legenda, estilo } }, t);
    const saida = path.join(pasta, `final-${estilo}.mp4`);
    await writeFile(saida, r.bytes);
    const fim = await infoDoVideo(saida);
    console.log(`  ${estilo}: ${fim.largura}x${fim.altura} ${(fim.duracao_ms / 1000).toFixed(2)} s, ${(r.bytes.length / 1e6).toFixed(1)} MB, ${r.lufs?.toFixed(1)} LUFS, render ${(r.ms / 1000).toFixed(1)} s`);
    // Quadros em tamanho real para ler a legenda: a cada ~1,2 s, e uma folha pequena do vídeo inteiro.
    for (let ms = 300; ms < fim.duracao_ms; ms += 1200) await extrairQuadro(saida, ms, path.join(pasta, `q-${estilo}-${String(ms).padStart(5, "0")}.jpg`), { largura: 540 });
    await rodar(ff, ["-hide_banner", "-loglevel", "error", "-y", "-i", saida, "-vf", "fps=1,scale=216:-2,tile=8x2", "-frames:v", "1", path.join(pasta, `folha-${estilo}.jpg`)]);
  }
  await writeFile(path.join(pasta, "capa.jpg"), await renderizarCapa(video, edicao, t));
  console.log(`Saída em ${path.relative(process.cwd(), pasta)}/`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
