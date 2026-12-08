// Rodada 22: teste de ponta a ponta do servidor de render, SEM o site. Roda no Mac do Bruno, fala com o VPS e com o R2 (usa só links assinados de curta duração e guarda tudo em
// videos/teste-vps/<id>/, apagado no fim). Não usa API paga. Precisa do ambiente do site (o mesmo do .env.local): R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET_VIDEOS,
// RENDER_VPS_URL, RENDER_VPS_SECRET, e RETORNO_URL (um endereço https que o VPS aceita como retorno: https://vozel.ai/api/render/pronto; o site recusa o retorno de teste, e está certo:
// a prova aqui é o arquivo que aparece no R2, não o retorno).
//   npx tsx scripts/r22-vps-teste.ts rosto  <video-curto.mp4>
//   npx tsx scripts/r22-vps-teste.ts musica <video-curto.mp4> [arquivo-da-faixa.mp3]
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { assinar, CABECALHO_ASSINATURA, lerRostosMedidos, type TarefaMidia } from "../src/lib/video/tarefa-midia";
import { carregarManifesto, volumeDaFaixa } from "../src/lib/video/musica";
import { chaveRostos } from "../src/lib/video/rosto-guardado";
import { configuracaoVps, criarTicket } from "../src/lib/video/tarefas";
import { r2 } from "../src/lib/video/r2";

const ESPERA_MS = 15 * 60_000;
const agora = () => Date.now();
const dormir = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
const MP4 = "video/mp4";

/** ASS mínimo e válido: uma linha de teste, para o libass ter o que desenhar. */
const ASS_TESTE = [
  "[Script Info]", "ScriptType: v4.00+", "PlayResX: 1080", "PlayResY: 1920", "",
  "[V4+ Styles]",
  "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
  "Style: Default,Inter,72,&H00FFFFFF,&H000000FF,&H00000000,&H64000000,-1,0,0,0,100,100,0,0,1,4,0,2,60,60,420,1", "",
  "[Events]", "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
  "Dialogue: 0,0:00:00.50,0:00:03.00,Default,,0,0,0,,Teste do servidor de video",
].join("\n");

function ambiente() {
  const cli = r2();
  const vps = configuracaoVps();
  const retorno = process.env.RETORNO_URL?.trim();
  const faltam = [!cli && "R2_*", !vps && "RENDER_VPS_URL/RENDER_VPS_SECRET", !retorno?.startsWith("https://") && "RETORNO_URL (https)"].filter(Boolean);
  if (faltam.length || !cli || !vps || !retorno) {
    console.error(`Falta no ambiente: ${faltam.join(", ")}. Use o mesmo .env.local do site (nunca cole segredo no terminal compartilhado).`);
    process.exit(2);
  }
  return { cli, vps, retorno };
}

async function enviarArquivo(cli: ReturnType<typeof ambiente>["cli"], chave: string, arquivo: string) {
  await cli.gravar(chave, new Uint8Array(readFileSync(arquivo)), MP4);
}

async function postar(vps: { url: string; segredo: string }, t: TarefaMidia) {
  const corpo = JSON.stringify(t);
  const r = await fetch(`${vps.url.replace(/\/+$/, "")}/tarefas`, { method: "POST", headers: { "content-type": "application/json", [CABECALHO_ASSINATURA]: assinar(vps.segredo, corpo) }, body: corpo, signal: AbortSignal.timeout(15_000) });
  if (r.status !== 202) throw new Error(`o VPS recusou a tarefa: HTTP ${r.status} ${await r.text().catch(() => "")}`.slice(0, 300));
}

/** Espera o objeto aparecer no R2 (HEAD por tamanho). */
async function esperarObjeto(cli: ReturnType<typeof ambiente>["cli"], chave: string, ms = ESPERA_MS): Promise<number> {
  const fim = agora() + ms;
  while (agora() < fim) {
    const n = await cli.tamanho(chave).catch(() => null);
    if (n) return n;
    await dormir(3000);
  }
  throw new Error(`passou de ${Math.round(ms / 60000)} min e ${chave} não apareceu no R2. Veja: docker compose logs --tail 80 render`);
}

async function rosto(video: string, manter: boolean) {
  const { cli, vps, retorno } = ambiente();
  const id = randomUUID();
  const base = `videos/teste-vps/${id}`;
  const chaves = { original: `${base}/original.mp4`, mp3: `${base}/audio.mp3`, json: chaveRostos("teste-vps", id) };
  try {
    console.log("1/4 enviando o vídeo de teste ao R2…");
    await enviarArquivo(cli, chaves.original, video);
    const t: TarefaMidia = {
      id: randomUUID(), tipo: "audio", video_id: id, ticket: criarTicket({ v: id, w: "teste-vps", j: "teste", t: "audio" }, vps.segredo),
      entrada: cli.linkLeitura(chaves.original, 1800), retorno,
      audio: { saida_mp3: cli.linkEnvio(chaves.mp3, 1800), rosto: { quadros_por_segundo: 5, saida_json: cli.linkEnvio(chaves.json, 1800) } },
    };
    console.log("2/4 disparando a tarefa de áudio com o pedido de rosto…");
    const t0 = agora();
    await postar(vps, t);
    console.log("3/4 esperando o rostos.json no R2 (a fase 'rosto' vem depois do MP3)…");
    await esperarObjeto(cli, chaves.mp3);
    console.log(`    MP3 pronto em ${Math.round((agora() - t0) / 1000)} s`);
    const bytes = await esperarObjeto(cli, chaves.json);
    console.log(`    rostos.json pronto em ${Math.round((agora() - t0) / 1000)} s (${bytes} bytes)`);
    console.log("4/4 conferindo o conteúdo…");
    const bruto = await fetch(cli.linkLeitura(chaves.json, 300)).then((r) => r.json());
    const m = lerRostosMedidos(bruto);
    if (!m) throw new Error("o rostos.json existe mas NÃO passa na validação do site (formato torto).");
    const com = m.amostras.filter((a) => a.rostos.length).length;
    console.log(`OK: detector ${m.detector}, ${m.amostras.length} amostras a ${m.quadros_por_segundo}/s, rosto em ${com} (${Math.round((100 * com) / Math.max(1, m.amostras.length))}%), original ${m.origem.largura}x${m.origem.altura}.`);
    if (!com) console.log("ATENÇÃO: nenhum rosto achado. Se o vídeo tem alguém de frente, o detector não está funcionando: veja docker compose logs render.");
  } finally {
    if (!manter) await Promise.all(Object.values(chaves).map((k) => cli.apagar(k).catch(() => {})));
    else console.log(`Mantido em ${base}/ (apague depois).`);
  }
}

async function musica(video: string, arquivoFaixa: string | undefined, manter: boolean) {
  const { cli, vps, retorno } = ambiente();
  const faixa = carregarManifesto().faixas.find((f) => f.arquivo === arquivoFaixa) ?? carregarManifesto().faixas.find((f) => f.energia === "baixa")!;
  const chaveFaixa = `banco/musica/${faixa.arquivo}`;
  const tam = await cli.tamanho(chaveFaixa).catch(() => null);
  if (!tam) throw new Error(`a faixa ${chaveFaixa} não está no R2 (suba os 15 MP3 antes).`);
  const id = randomUUID();
  const base = `videos/teste-vps/${id}`;
  const chaves = { original: `${base}/original.mp4`, final: `${base}/final.mp4`, capa: `${base}/capa.jpg` };
  try {
    console.log(`1/3 faixa ${faixa.arquivo} (${(tam / 1e6).toFixed(1)} MB, ganho ${volumeDaFaixa(faixa)} dB) encontrada no R2; enviando o vídeo de teste…`);
    await enviarArquivo(cli, chaves.original, video);
    const t: TarefaMidia = {
      id: randomUUID(), tipo: "render", video_id: id, ticket: criarTicket({ v: id, w: "teste-vps", j: "teste", t: "render" }, vps.segredo),
      entrada: cli.linkLeitura(chaves.original, 1800), retorno,
      render: { trechos: [{ ini_ms: 0, fim_ms: 8000 }], ass: ASS_TESTE, saida_mp4: cli.linkEnvio(chaves.final, 1800), capa: null, musica: { url: cli.linkLeitura(chaveFaixa, 1800), volume_db: volumeDaFaixa(faixa) } },
    };
    console.log("2/3 disparando o render de 8 s com a trilha…");
    const t0 = agora();
    await postar(vps, t);
    const bytes = await esperarObjeto(cli, chaves.final);
    console.log(`    MP4 pronto em ${Math.round((agora() - t0) / 1000)} s (${(bytes / 1e6).toFixed(2)} MB)`);
    console.log("3/3 baixe e ouça (link válido por 10 min): a voz deve estar clara e a música baixa por baixo, caindo quando ele fala:");
    console.log(cli.linkLeitura(chaves.final, 600));
    if (!manter) {
      console.log("Apagando em 10 min… (Ctrl+C se já terminou de ouvir; rode de novo com --manter para ficar com os arquivos)");
      await dormir(10 * 60_000);
    }
  } finally {
    if (!manter) await Promise.all(Object.values(chaves).map((k) => cli.apagar(k).catch(() => {})));
  }
}

async function main() {
  const args = process.argv.slice(2);
  const manter = args.includes("--manter");
  const [modo, video, faixa] = args.filter((a) => a !== "--manter");
  if (!video || !["rosto", "musica"].includes(modo ?? "")) {
    console.error("uso: r22-vps-teste.ts rosto <video.mp4> | musica <video.mp4> [faixa.mp3] [--manter]");
    process.exit(2);
  }
  try {
    if (modo === "rosto") await rosto(video, manter);
    else await musica(video, faixa, manter);
  } catch (e) {
    console.error(`FALHOU: ${e instanceof Error ? e.message : e}`);
    process.exit(1);
  }
}

if (typeof require !== "undefined" && require.main === module) void main();
