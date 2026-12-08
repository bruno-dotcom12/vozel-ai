// Banca de vídeos da Rodada 7: cada vídeo pelo caminho de produção e o material para os revisores cegos.
// 1. Áudio, silêncios, energia e quadros da capa com os MESMOS argumentos do VPS (tarefa-midia.ts), rodados aqui
//    (o VPS devolve isso ao site pelo retorno assinado, que este script não recebe).
// 2. Transcrição whisper-1 (a de produção), edição automática, gancho literal pelos Reels do nicho (GANCHO_IA_VIDEO=1),
//    capa pelo rosto (Haiku entre os quadros que ficaram).
// 3. Render no VPS (RENDER_VPS_URL) nos estilos destaque e caixa, e numa versão com 3 pedidos de ajuste por voz.
// 4. Material cego: tira do gancho (0 a 3 s a cada 0,5 s), quadros das legendas com as zonas dos botões do Reels
//    marcadas, a capa, e o vídeo final transcrito de novo pelo whisper (palavra cortada aparece aqui).
// Saída em .teste-video/banca-video/<nome>/ (fora do git). Custo de IA somado no fim.
//
//   RENDER_VPS_URL=https://188-245-0-210.sslip.io npx tsx --env-file=.env.local scripts/video-teste/banca-video.ts
import { randomUUID } from "node:crypto";
import { mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { provedorConfigurado } from "../../src/lib/llm";
import { medirCusto } from "../../src/lib/llm/medidor";
import { clienteRadar } from "../../src/lib/radar/analise-banco";
import { aplicarOperacoes } from "../../src/lib/video/ajuste";
import { pedirAjuste } from "../../src/lib/video/ajuste-ia";
import { candidatosDaCapa, escolherQuadroDaCapa, quadroPadrao } from "../../src/lib/video/capa";
import { DURACAO_ALVO_PADRAO_S, RENDER, trechosFinais, type EdicaoVideo, type EstiloLegenda, type Transcricao } from "../../src/lib/video/contrato";
import { edicaoAutomatica } from "../../src/lib/video/edicao-auto";
import { detectarSilencios, extrairQuadro, infoDoVideo, medirEnergia, rodar } from "../../src/lib/video/ffmpeg";
import { aplicarGanchoPelaIa } from "../../src/lib/video/gancho-ia";
import { blocosDaLegenda, palavrasFinais } from "../../src/lib/video/legenda";
import { credenciaisR2, createR2 } from "../../src/lib/video/r2";
import { argumentosAudioEQuadros, escolherQuadrosEspalhados, lerTemposDoShowinfo, MAX_QUADROS } from "../../src/lib/video/tarefa-midia";
import { configuracaoVps, provedorVps, tarefaDeRender, type VideoDaTarefa } from "../../src/lib/video/tarefas";
import { caminhoFfmpeg, transcreverVideo } from "../../src/lib/video/transcricao";
import { PASTA_TESTE } from "./comum";

interface VideoDaBanca {
  nome: string;
  arquivo: string;
  nicho: string;
  /** Transcrição já feita (o mesmo whisper-1), para não pagar de novo. */
  transcricao?: string;
  ajustes: string[];
}

// Vídeos autorizados pelo Bruno (nota Rodada 7, "Banca de vídeos e idioma"), só locais. O ScreenRecording tem um espaço
// especial do macOS no nome: vai por uma cópia em .teste-video/banca-video/screenrecording/original.mov.
const VIDEOS: VideoDaBanca[] = [
  {
    nome: "img_2601", arquivo: "video-teste/IMG_2601.MOV", nicho: "edtech", transcricao: ".teste-video/img_2601/transcricao.json",
    ajustes: ["tira o calma aí do final", "legenda amarela", "começa no manda você acertar"],
  },
  {
    nome: "img_2601_60s", arquivo: ".teste-video/img_2601_60s/original.mov", nicho: "edtech", transcricao: ".teste-video/img_2601_60s/transcricao.json",
    ajustes: ["deixa com 30 segundos", "legenda com duas palavras por vez", "capa quando eu falo chegou o dia"],
  },
  {
    nome: "8b50e98b", arquivo: "video-teste/8B50E98B-545C-4310-996E-E9288C11B394.mp4", nicho: "edtech", transcricao: ".teste-video/banca-video/8b50e98b/transcricao.json",
    ajustes: ["começa no tem esse que é famoso", "legenda com fundo", "deixa com 30 segundos"],
  },
  {
    nome: "e42af776", arquivo: "video-teste/E42AF776-5543-491F-A960-7ED2A721383E.mp4", nicho: "servicos-locais", transcricao: ".teste-video/banca-video/e42af776/transcricao.json",
    ajustes: ["corta a parte do dentinho", "legenda amarela", "coloca uma música de fundo"],
  },
  {
    nome: "screenrecording", arquivo: ".teste-video/banca-video/screenrecording/original.mov", nicho: "ecommerce-dtc", transcricao: ".teste-video/banca-video/screenrecording/transcricao.json",
    ajustes: ["legenda amarela", "começa no why is there a duck", "tira o that's it"],
  },
];

const existe = (p: string) => stat(p).then(() => true, () => false);
const custos: Record<string, number> = {};
const somar = (k: string, v: number) => (custos[k] = (custos[k] ?? 0) + v);

async function prepararAudio(arquivo: string, pasta: string, duracaoMs: number) {
  const dirQ = path.join(pasta, "quadros-capa");
  await mkdir(dirQ, { recursive: true });
  const { stderr } = await rodar(caminhoFfmpeg(), argumentosAudioEQuadros(arquivo, path.join(pasta, "audio.mp3"), path.join(dirQ, "q%03d.jpg"), 360, false), { timeoutMs: 300_000 });
  const tempos = lerTemposDoShowinfo(stderr);
  const pos = escolherQuadrosEspalhados(tempos, MAX_QUADROS, duracaoMs);
  const quadros = pos.map((p, i) => ({ i, ms: tempos[p], arquivo: path.join(dirQ, `q${String(p + 1).padStart(3, "0")}.jpg`) }));
  const silencios = await detectarSilencios(arquivo, { duracaoMs });
  const energia = await medirEnergia(arquivo);
  return { quadros, silencios, energia };
}

async function renderNoVps(v: { id: string; r2_key: string; edicao: EdicaoVideo; t: Transcricao }, saidaMp4: string, saidaCapa: string) {
  const vps = configuracaoVps();
  const cred = credenciaisR2();
  if (!vps || !cred) throw new Error("Faltam RENDER_VPS_URL/RENDER_VPS_SECRET ou R2_*.");
  const r2 = createR2(cred);
  const tarefa: VideoDaTarefa = { id: v.id, conta_id: "teste", r2_key: v.r2_key, edicao: v.edicao, transcricao: v.t };
  const chaves = { mp4: `teste/${v.id}/final-${randomUUID().slice(0, 6)}.mp4`, capa: `teste/${v.id}/capa-${randomUUID().slice(0, 6)}.jpg` };
  const t0 = Date.now();
  await provedorVps(vps).enviar(tarefaDeRender(tarefa, r2, chaves, { retorno: "https://social-ai-beige.vercel.app/api/render/pronto", segredo: vps.segredo }));
  for (let i = 0; i < 600 && !(await r2.tamanho(chaves.capa)); i++) await new Promise((r) => setTimeout(r, 1000));
  for (let i = 0; i < 60 && !(await r2.tamanho(chaves.mp4)); i++) await new Promise((r) => setTimeout(r, 1000));
  const ms = Date.now() - t0;
  for (const [k, destino] of [[chaves.mp4, saidaMp4], [chaves.capa, saidaCapa]] as const) {
    const r = await fetch(r2.linkLeitura(k, 600));
    if (!r.ok) throw new Error(`não baixou ${k}: HTTP ${r.status}`);
    await writeFile(destino, Buffer.from(await r.arrayBuffer()));
    await r2.apagar(k).catch(() => {});
  }
  return ms;
}

/** Material cego de um render: tira do gancho, quadros das legendas com as zonas do Reels, a capa. */
async function materialCego(mp4: string, capa: string, pasta: string, rotulo: string, e: EdicaoVideo, t: Transcricao) {
  const ff = caminhoFfmpeg();
  const a = RENDER.area_segura;
  const L = 360;
  const esc = L / RENDER.largura;
  // Zonas que o Reels cobre (botões à direita, legenda do post embaixo, topo), em vermelho translúcido.
  const zonas = [
    `drawbox=x=0:y=0:w=iw:h=${Math.round(a.topo * esc)}:color=red@0.22:t=fill`,
    `drawbox=x=0:y=ih-${Math.round(a.base * esc)}:w=iw:h=${Math.round(a.base * esc)}:color=red@0.22:t=fill`,
    `drawbox=x=iw-${Math.round(a.direita * esc)}:y=${Math.round(a.topo * esc)}:w=${Math.round(a.direita * esc)}:h=ih-${Math.round((a.topo + a.base) * esc)}:color=red@0.22:t=fill`,
  ].join(",");
  // Gancho: 0 a 3 s a cada 0,5 s (7 quadros lado a lado, em tamanho de celular).
  await rodar(ff, ["-hide_banner", "-loglevel", "error", "-y", "-t", "3.25", "-i", mp4, "-vf", `fps=2,scale=${L}:-2,tile=7x1`, "-frames:v", "1", path.join(pasta, `${rotulo}-gancho-3s.jpg`)]);
  // Legendas: o meio de cada bloco (até 12), com as zonas do Reels.
  const blocos = blocosDaLegenda(palavrasFinais(e, t), e.legenda.estilo, e.legenda.palavras_por_bloco);
  const passo = Math.max(1, Math.ceil(blocos.length / 12));
  const tempos = blocos.filter((_, k) => k % passo === 0).slice(0, 12).map((b) => Math.round((b.ini_ms + b.fim_ms) / 2));
  const tmp = path.join(pasta, `tmp-${rotulo}`);
  await mkdir(tmp, { recursive: true });
  for (const [k, ms] of tempos.entries()) await extrairQuadro(mp4, ms, path.join(tmp, `l${String(k).padStart(2, "0")}.jpg`), { largura: L });
  const n = tempos.length;
  const colunas = Math.min(6, n);
  await rodar(ff, ["-hide_banner", "-loglevel", "error", "-y", "-framerate", "1", "-i", path.join(tmp, "l%02d.jpg"), "-vf", `${zonas},tile=${colunas}x${Math.ceil(n / colunas)}:padding=6:color=white`, "-frames:v", "1", path.join(pasta, `${rotulo}-legendas.jpg`)]);
  await rm(tmp, { recursive: true, force: true });
  await rodar(ff, ["-hide_banner", "-loglevel", "error", "-y", "-i", capa, "-vf", `scale=${L}:-2`, path.join(pasta, `${rotulo}-capa.jpg`)]);
  // O vídeo final ouvido de novo: palavra cortada ou colada aparece aqui.
  const ouvida = await transcreverVideo(mp4, { provedor: "whisper-1" });
  somar("whisper (conferência)", ouvida.custo_usd);
  return { tempos_legenda_ms: tempos, fala_do_final: ouvida.transcricao.texto };
}

async function main() {
  const so = process.argv.indexOf("--so");
  const lista = so >= 0 ? VIDEOS.filter((v) => process.argv[so + 1].split(",").includes(v.nome)) : VIDEOS;
  const cred = credenciaisR2();
  if (!cred) throw new Error("Faltam R2_*.");
  const r2 = createR2(cred);
  const relatorio = [];
  for (const vb of lista) {
    const pasta = path.join(PASTA_TESTE, "banca-video", vb.nome);
    await mkdir(pasta, { recursive: true });
    const info = await infoDoVideo(vb.arquivo);
    console.log(`\n== ${vb.nome}: ${info.largura}x${info.altura}, ${(info.duracao_ms / 1000).toFixed(1)} s`);
    let t: Transcricao;
    if (vb.transcricao && (await existe(vb.transcricao))) t = JSON.parse(await readFile(vb.transcricao, "utf8"));
    else {
      const r = await transcreverVideo(vb.arquivo, { provedor: "whisper-1" });
      t = r.transcricao;
      somar("whisper (transcrição)", r.custo_usd);
    }
    const audio = await prepararAudio(vb.arquivo, pasta, info.duracao_ms);
    const automatica = edicaoAutomatica(t, { duracao_s: info.duracao_ms / 1000, marca: { cor: "#7C3AED", fonte: "Montserrat" }, silencios: audio.silencios, energia: audio.energia, duracao_alvo_s: DURACAO_ALVO_PADRAO_S.max });
    const g = await aplicarGanchoPelaIa(automatica, t, { nicho: vb.nicho, temRoteiro: false, cliente: clienteRadar });
    somar("gancho (Haiku)", g.gancho?.dolares ?? 0);
    const edicao = g.edicao;
    const candidatos = candidatosDaCapa(audio.quadros, edicao);
    const imgs = await Promise.all(candidatos.map((q) => readFile(audio.quadros[q.i].arquivo)));
    const { valor: escolha, dolares } = await medirCusto(() => escolherQuadroDaCapa(provedorConfigurado("rapido"), imgs.map((b) => new Uint8Array(b))));
    somar("capa (Haiku)", dolares);
    const quadro_ms = escolha.indice != null ? candidatos[escolha.indice].ms : quadroPadrao(edicao, candidatos);
    const final: EdicaoVideo = { ...edicao, capa: { ...edicao.capa, quadro_ms } };
    await writeFile(path.join(pasta, "edicao.json"), JSON.stringify(final, null, 1));
    console.log(`Gancho (${g.gancho?.fonte}${g.gancho?.motivo ? `: ${g.gancho.motivo}` : ""}): "${final.gancho_tela.texto}". Capa: ${quadro_ms} ms (${escolha.indice != null ? `IA: ${escolha.motivo}` : "padrão"}).`);
    console.log(`Trechos: ${trechosFinais(final).map((x) => `${(x.ini_ms / 1000).toFixed(2)}-${(x.fim_ms / 1000).toFixed(2)}`).join(" ")}`);

    // Original no R2 uma vez; renders no VPS.
    const id = randomUUID();
    const r2_key = `teste/${id}/original${path.extname(vb.arquivo).toLowerCase()}`;
    await r2.gravar(r2_key, new Uint8Array(await readFile(vb.arquivo)), "video/quicktime");
    const renders = [];
    const versoes: { rotulo: string; e: EdicaoVideo; resumo?: string[]; ajustes?: unknown[] }[] = (["destaque", "caixa"] as EstiloLegenda[]).map((estilo) => ({ rotulo: estilo, e: { ...final, legenda: { ...final.legenda, estilo } } }));
    // Os 3 pedidos de ajuste por voz, em sequência, sobre a versão destaque.
    let ajustada = versoes[0].e;
    const ajustes = [];
    for (const pedido of vb.ajustes) {
      const r = await pedirAjuste({ pedido, edicao: ajustada, transcricao: t, duracao_ms: info.duracao_ms });
      somar("ajuste por voz (Haiku)", r.dolares);
      const ap = aplicarOperacoes(ajustada, r.operacoes, t, info.duracao_ms);
      ajustada = ap.edicao;
      ajustes.push({ pedido, resumo: ap.resumo, recusadas: ap.recusadas.map((x) => x.motivo), pergunta: r.pergunta ?? null, nao_da: r.nao_da ?? null, ms: r.ms });
      console.log(`Ajuste "${pedido}": ${r.pergunta ? `pergunta: ${r.pergunta.texto}` : r.nao_da ?? ap.resumo.join("; ")}`);
    }
    versoes.push({ rotulo: "ajustada", e: ajustada, ajustes });
    for (const v of versoes) {
      const mp4 = path.join(pasta, `${v.rotulo}.mp4`);
      const capa = path.join(pasta, `${v.rotulo}-capa-original.jpg`);
      const ms = await renderNoVps({ id, r2_key, edicao: v.e, t }, mp4, capa);
      const fim = await infoDoVideo(mp4);
      const mat = await materialCego(mp4, capa, pasta, v.rotulo, v.e, t);
      renders.push({ rotulo: v.rotulo, render_ms: ms, duracao_s: fim.duracao_ms / 1000, largura: fim.largura, altura: fim.altura, ...mat, ajustes: v.ajustes ?? null });
      console.log(`  ${v.rotulo}: ${fim.largura}x${fim.altura} ${(fim.duracao_ms / 1000).toFixed(1)} s, render VPS ${(ms / 1000).toFixed(1)} s. Ouvido: "${mat.fala_do_final.slice(0, 120)}..."`);
    }
    await r2.apagar(r2_key).catch(() => {});
    relatorio.push({
      nome: vb.nome, duracao_original_s: info.duracao_ms / 1000, gancho: final.gancho_tela, capa_ms: quadro_ms, capa_pela_ia: escolha.indice != null, capa_motivo: escolha.motivo,
      idioma: t.idioma, fala_original: t.palavras.map((p) => p.texto).join(" "), fala_esperada: palavrasFinais(final, t).map((p) => p.texto).join(" "), renders,
    });
  }
  await writeFile(path.join(PASTA_TESTE, "banca-video", "relatorio.json"), JSON.stringify({ custos, relatorio }, null, 1));
  const total = Object.values(custos).reduce((s, v) => s + v, 0);
  console.log(`\nCusto de IA: ${Object.entries(custos).map(([k, v]) => `${k} US$ ${v.toFixed(4)}`).join("; ")}. Total US$ ${total.toFixed(4)}.`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
