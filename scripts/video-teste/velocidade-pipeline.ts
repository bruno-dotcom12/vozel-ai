// Velocidade do vídeo ponta a ponta (Rodada 7, antes do deploy), local, com o código do servidor: a tarefa de áudio do
// VPS (executarTarefa, arquivo local no lugar do R2), a transcrição de verdade, a edição automática, o gancho e a capa
// pela IA (antes: um depois do outro; depois: ao mesmo tempo) e o render (antes: veryfast crf 21; depois: o de agora).
// Mede o tempo até a legenda e até o MP4. Custo: a transcrição e duas chamadas ao Haiku por vídeo (grava como prova).
//
//   npx tsx --tsconfig tsconfig.json scripts/video-teste/velocidade-pipeline.ts "video-teste/IMG_2614 2.MOV" [--nicho healthtech]
import { execFile } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";

const rodar = promisify(execFile);
const arg = (n: string) => { const i = process.argv.indexOf(n); return i >= 0 ? process.argv[i + 1] : undefined; };
const seg = (ms: number) => `${(ms / 1000).toFixed(1)} s`;

async function main() {
  for (const l of (await readFile(".env.local", "utf8")).split("\n")) {
    const m = l.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }

  const { provedorConfigurado } = await import("../../src/lib/llm");
  const { edicaoAutomatica } = await import("../../src/lib/video/edicao-auto");
  const { aplicarGanchoPelaIa } = await import("../../src/lib/video/gancho-ia");
  const { candidatosDaCapa, escolherQuadroDaCapa } = await import("../../src/lib/video/capa");
  const { transcreverAudioVideo } = await import("../../src/lib/video/transcricao");
  const { argumentosRender, binarioFfmpeg, executarTarefa } = await import("../../src/lib/video/tarefa-midia");
  const { legendaAss } = await import("../../src/lib/video/legenda");
  const { trechosFinais } = await import("../../src/lib/video/contrato");
  const { clienteRadar } = await import("../../src/lib/radar/analise-banco");
  const { LARGURA_QUADRO, QUADROS_POR_VIDEO } = await import("../../src/lib/video/tarefas");
  const entrada = path.resolve(process.argv[2] ?? "");
  const nicho = arg("--nicho") ?? "healthtech";
  const pasta = path.join(".teste-video", "velocidade-pipeline", path.basename(entrada).replace(/\W+/g, "_"));
  await mkdir(pasta, { recursive: true });

  // 1) Tarefa de áudio do VPS: o "R2" é um fetch que guarda o que subiria.
  const subidos = new Map<string, Uint8Array>();
  const fetchFalso = (async (url: string | URL, init?: RequestInit) => {
    subidos.set(String(url), new Uint8Array(await new Response(init?.body as BodyInit).arrayBuffer()));
    return new Response(null, { status: 200 });
  }) as typeof fetch;
  const saidas = Array.from({ length: QUADROS_POR_VIDEO }, (_, i) => `https://r2.local/q${i}.jpg`);
  const t0 = Date.now();
  const audio = await executarTarefa({
    id: "a", tipo: "audio", video_id: "v", ticket: "t", entrada, retorno: "https://local",
    audio: { saida_mp3: "https://r2.local/audio.mp3", quadros: { saidas, largura: LARGURA_QUADRO } },
  }, { fontes: path.join(process.cwd(), "assets", "fonts"), fetch: fetchFalso });
  const msAudio = Date.now() - t0;
  if (!audio.ok || !audio.audio) throw new Error(audio.erro ?? "áudio falhou");

  // 2) Transcrição de verdade (o provedor configurado).
  const t1 = Date.now();
  const tr = await transcreverAudioVideo({ audio: subidos.get("https://r2.local/audio.mp3")!, nomeArquivo: "audio.mp3", mime: "audio/mpeg", termos: [], duracao_s: audio.audio.duracao_s });
  const msTranscricao = Date.now() - t1;

  // 3) Edição automática (código, milissegundos).
  const automatica = edicaoAutomatica(tr.transcricao, {
    duracao_s: audio.audio.duracao_s, marca: { cor: "#FFD400", fonte: "Inter" }, silencios: audio.audio.silencios, energia: audio.audio.energia, duracao_alvo_s: 60,
  });
  const candidatos = candidatosDaCapa(audio.audio.quadros ?? [], automatica);
  const llm = provedorConfigurado("rapido");
  const gancho = () => aplicarGanchoPelaIa(automatica, tr.transcricao, { nicho, temRoteiro: false, cliente: clienteRadar, llm }).catch(() => null);
  const capa = () => escolherQuadroDaCapa(llm, candidatos.map((q) => subidos.get(saidas[q.i])!).filter(Boolean));

  // 4) Gancho e capa: antes (um depois do outro) e depois (ao mesmo tempo). Uma chamada de aquecimento antes (cache do
  // banco e conexão), para as duas formas partirem do mesmo lugar.
  await gancho();
  const t2 = Date.now();
  await gancho();
  await capa();
  const msSequencial = Date.now() - t2;
  const t3 = Date.now();
  const [g] = await Promise.all([gancho(), capa()]);
  const msParalelo = Date.now() - t3;
  const edicao = g?.edicao ?? automatica;

  // 5) Render: antes (veryfast crf 21, escala e decoder de sempre) e depois (o de agora), com o tempo de CPU.
  const ass = path.join(pasta, "legenda.ass");
  await writeFile(ass, legendaAss(edicao, tr.transcricao), "utf8");
  const fontes = path.join(process.cwd(), "assets", "fonts");
  const bin = binarioFfmpeg();
  const trechos = trechosFinais(edicao);
  const render = async (nome: "antes" | "depois") => {
    let a = argumentosRender({ entrada, ass, fontes, saida: path.join(pasta, `${nome}.mp4`), trechos, remoto: false });
    if (nome === "antes") {
      a = a.filter((x, i) => x !== "-skip_loop_filter" && a[i - 1] !== "-skip_loop_filter")
        .map((x) => x.replace(":flags=bilinear", "").replace(/^superfast$/, "veryfast").replace(/^23$/, "21"));
    }
    a.splice(a.indexOf("-i"), 0, "-threads", "4");
    a.splice(a.indexOf("-c:v"), 0, "-threads", "4");
    const t = Date.now();
    const x = await rodar("/usr/bin/time", ["-p", bin, ...a], { maxBuffer: 1 << 24 });
    const cpu = Number(x.stderr.match(/user\s+([\d.]+)/)?.[1] ?? 0) + Number(x.stderr.match(/sys\s+([\d.]+)/)?.[1] ?? 0);
    return { relogio: Date.now() - t, cpu: cpu * 1000 };
  };
  const rAntes = await render("antes");
  const rDepois = await render("depois");

  const finalS = trechos.reduce((s, x) => s + x.fim_ms - x.ini_ms, 0) / 1000;
  const legendaAntes = msAudio + msTranscricao + msSequencial;
  const legendaDepois = msAudio + msTranscricao + msParalelo;
  const linhas = [
    `## ${path.basename(entrada)} (${audio.audio.duracao_s.toFixed(1)} s; final ${finalS.toFixed(1)} s)`,
    "",
    "| Etapa | Antes | Depois |",
    "|---|---|---|",
    `| Áudio e quadros (tarefa do VPS, aqui) | ${seg(msAudio)} | ${seg(msAudio)} |`,
    `| Transcrição (${tr.provedor}) | ${seg(msTranscricao)} | ${seg(msTranscricao)} |`,
    `| Gancho e capa pela IA | ${seg(msSequencial)} (um depois do outro) | ${seg(msParalelo)} (ao mesmo tempo) |`,
    `| **Até a legenda na tela** | **${seg(legendaAntes)}** | **${seg(legendaDepois)}** |`,
    `| Render (CPU, 4 threads) | ${seg(rAntes.cpu)} | ${seg(rDepois.cpu)} |`,
    `| Render (relógio, máquina compartilhada) | ${seg(rAntes.relogio)} | ${seg(rDepois.relogio)} |`,
    `| **MP4 pronto** | só depois do clique: +${seg(rAntes.relogio)} | sozinho, ${seg(legendaDepois + rDepois.relogio)} depois do envio |`,
    "",
  ];
  console.log(linhas.join("\n"));
  await writeFile(path.join(pasta, "RESULTADO.md"), linhas.join("\n"));
}

main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
