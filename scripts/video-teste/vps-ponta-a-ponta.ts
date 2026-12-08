// Ponta a ponta pelo VPS de render (Rodada 7): sobe o original para o R2 (teste/...), manda a tarefa de áudio e a de
// render ao VPS (RENDER_VPS_URL/RENDER_VPS_SECRET) e mede até o arquivo aparecer no R2. Não toca no banco. O retorno do
// VPS vai para --retorno (padrão: produção), que responde 404/400 sem efeito porque o vídeo não existe lá.
// Precisa de .teste-video/<nome>/transcricao.json e edicao.json (gerados pelo ponta-a-ponta.ts local).
//
//   npx tsx --env-file=.env.local scripts/video-teste/vps-ponta-a-ponta.ts video-teste/IMG_2601.MOV [--nome img_2601] [--sufixo 60s]
import { randomUUID } from "node:crypto";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import type { EdicaoVideo, Transcricao } from "../../src/lib/video/contrato";
import { credenciaisR2, createR2 } from "../../src/lib/video/r2";
import { QUADROS_POR_VIDEO, chaveQuadro, configuracaoVps, provedorVps, tarefaDeAudio, tarefaDeRender, type VideoDaTarefa } from "../../src/lib/video/tarefas";
import { PASTA_TESTE } from "./comum";

const arg = (n: string) => { const i = process.argv.indexOf(n); return i >= 0 ? process.argv[i + 1] : undefined; };
const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const entrada = path.resolve(process.argv[2]);
  const nome = arg("--nome") ?? path.basename(entrada, path.extname(entrada)).toLowerCase();
  const retorno = (arg("--retorno") ?? "https://social-ai-beige.vercel.app") + "/api/render/pronto";
  const vps = configuracaoVps();
  const cred = credenciaisR2();
  if (!vps || !cred) throw new Error("Faltam RENDER_VPS_URL/RENDER_VPS_SECRET ou R2_* no ambiente.");
  const r2 = createR2(cred);
  const provedor = provedorVps(vps);
  const t: Transcricao = JSON.parse(await readFile(path.join(PASTA_TESTE, nome, "transcricao.json"), "utf8"));
  const edicao: EdicaoVideo = JSON.parse(await readFile(path.join(PASTA_TESTE, nome, "edicao.json"), "utf8"));

  const id = randomUUID();
  console.log(`Vídeo de teste ${id}`);
  const conta = "teste";
  const ext = path.extname(entrada).slice(1).toLowerCase();
  const v: VideoDaTarefa = { id, conta_id: conta, r2_key: `teste/${id}/original.${ext}`, edicao, transcricao: t };
  const bytes = (await stat(entrada)).size;

  let t0 = Date.now();
  await r2.gravar(v.r2_key, new Uint8Array(await readFile(entrada)), "video/quicktime");
  console.log(`Envio ao R2: ${(bytes / 1e6).toFixed(1)} MB em ${((Date.now() - t0) / 1000).toFixed(1)} s (da máquina local).`);

  const aguardar = async (key: string, rotulo: string, inicio: number) => {
    for (let i = 0; i < 600; i++) {
      const tam = await r2.tamanho(key);
      if (tam) { console.log(`${rotulo}: ${((Date.now() - inicio) / 1000).toFixed(1)} s (${(tam / 1e6).toFixed(2)} MB)`); return; }
      await esperar(1000);
    }
    throw new Error(`${rotulo}: não apareceu em 10 min.`);
  };

  // Áudio: a chave de saída é videos/<conta>/<id>/audio.mp3 (chaveAudio).
  t0 = Date.now();
  await provedor.enviar(tarefaDeAudio(v, r2, { retorno, segredo: vps.segredo }));
  await aguardar(`videos/${conta}/${id}/audio.mp3`, "Extração do áudio (VPS, do pedido ao MP3 no R2)", t0);

  const quadros = Array.from({ length: QUADROS_POR_VIDEO }, (_, i) => chaveQuadro(conta, id, i));
  const achados = (await Promise.all(quadros.map((k) => r2.tamanho(k)))).filter(Boolean).length;
  console.log(`Quadros para a capa no R2: ${achados} de ${QUADROS_POR_VIDEO}.`);

  const chaves = { mp4: `teste/${id}/final.mp4`, capa: `teste/${id}/capa.jpg` };
  t0 = Date.now();
  await provedor.enviar(tarefaDeRender(v, r2, chaves, { retorno, segredo: vps.segredo }));
  await aguardar(chaves.mp4, "Render (VPS, do pedido ao MP4 no R2)", t0);
  await aguardar(chaves.capa, "Capa", t0);

  const saida = path.join(PASTA_TESTE, nome, `vps-final${arg("--sufixo") ? "-" + arg("--sufixo") : ""}.mp4`);
  const mp4 = await fetch(r2.linkLeitura(chaves.mp4, 600));
  await import("node:fs/promises").then((fs) => mp4.arrayBuffer().then((b) => fs.writeFile(saida, Buffer.from(b))));
  console.log(`MP4 baixado em ${saida}`);
  for (const k of [...quadros, v.r2_key, `videos/${conta}/${id}/audio.mp3`, chaves.mp4, chaves.capa]) await r2.apagar(k).catch(() => {});
  console.log("Arquivos de teste apagados do R2.");
}

main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
