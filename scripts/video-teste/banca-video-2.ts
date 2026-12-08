// Banca de vídeos 2 da Rodada 7, o caso principal (nota Rodada 7, "Banca de vídeos 2"): 2 vídeos gravados lendo os
// roteiros da pauta CYwp0aCg (gancho do roteiro) e 2 sem roteiro (gancho literal ou vazio). O mesmo caminho de
// produção da banca 1 (banca-video.ts): áudio, silêncios, energia e quadros com os argumentos do VPS; whisper-1;
// edição automática (com o roteiro, quando há); gancho pela IA sem roteiro; capa pelo rosto; render no VPS em destaque
// e caixa; 3 ajustes por voz. Sem roteiro, também o gancho com teto de 48 caracteres, para o Bruno decidir
// (quadros lado a lado quando muda). O roteiro vem do banco, só leitura, pela mesma limpeza da leitura da pauta.
// O custo de IA vai para o livro como prova ("prova:banca-video-2").
// Saída em .teste-video/banca-video-2/<nome>/ (fora do git), com o PACOTE.md de cada vídeo para os revisores cegos.
//
//   npx tsx --env-file=.env.local scripts/video-teste/banca-video-2.ts --transcrever   (só as transcrições)
//   RENDER_VPS_URL=https://188-245-0-210.sslip.io npx tsx --env-file=.env.local scripts/video-teste/banca-video-2.ts [--so nome,nome] [--saida pasta]
import { randomUUID } from "node:crypto";
import { mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { provedorConfigurado } from "../../src/lib/llm";
import { medirCusto } from "../../src/lib/llm/medidor";
import { humanizarAnalise } from "../../src/lib/motor/checar-numeros";
import type { RoteiroVideo } from "../../src/lib/motor/contrato";
import { clienteRadar } from "../../src/lib/radar/analise-banco";
import { aplicarOperacoes } from "../../src/lib/video/ajuste";
import { pedirAjuste } from "../../src/lib/video/ajuste-ia";
import { candidatosDaCapa, escolherQuadroDaCapa, quadroPadrao } from "../../src/lib/video/capa";
import { medirRostoNaCapa } from "../../src/lib/video/capa-rosto";
import { DURACAO_ALVO_PADRAO_S, RENDER, trechosFinais, type EdicaoVideo, type EstiloLegenda, type Transcricao } from "../../src/lib/video/contrato";
import { edicaoAutomatica } from "../../src/lib/video/edicao-auto";
import { detectarSilencios, extrairQuadro, infoDoVideo, medirEnergia, rodar } from "../../src/lib/video/ffmpeg";
import type { RoteiroParaEdicao } from "../../src/lib/video/gancho";
import { aplicarGanchoPelaIa, ganchosDoNicho } from "../../src/lib/video/gancho-ia";
import { MARCA_PADRAO } from "../../src/lib/video/index";
import { blocosDaLegenda, palavrasFinais } from "../../src/lib/video/legenda";
import { credenciaisR2, createR2 } from "../../src/lib/video/r2";
import { argumentosAudioEQuadros, escolherQuadrosEspalhados, lerTemposDoShowinfo, MAX_QUADROS } from "../../src/lib/video/tarefa-midia";
import { configuracaoVps, provedorVps, tarefaDeRender, type VideoDaTarefa } from "../../src/lib/video/tarefas";
import { caminhoFfmpeg, transcreverVideo } from "../../src/lib/video/transcricao";
import { PASTA_TESTE } from "./comum";

interface VideoDaBanca {
  nome: string;
  arquivo: string;
  /** Roteiro da pauta (id "<analise>-v<n>"): o gancho vem dele. Sem roteiro, gancho literal ou vazio. */
  roteiro_id?: string;
  nicho: string;
  /** Termos para a transcrição (o nome da empresa, como na produção). */
  termos: string[];
  ajustes: string[];
}

// Vídeos autorizados pelo Bruno (nota Rodada 7, "Banca de vídeos 2"), só locais. Conta de teste da pauta CYwp0aCg
// (Método Claro, healthtech, sem paleta: cor padrão da marca).
const VIDEOS: VideoDaBanca[] = [
  {
    nome: "roteiro1", arquivo: "video-teste/IMG_2613.MOV", roteiro_id: "CYwp0aCg-v1", nicho: "healthtech", termos: ["metodo-claro.com", "Protocolo Menopausa"],
    ajustes: ["legenda com fundo", "tira o isso eu considero extremamente benéfico", "capa quando eu falo do médico"],
  },
  {
    nome: "roteiro2", arquivo: "video-teste/IMG_2614 2.MOV", roteiro_id: "CYwp0aCg-v2", nicho: "healthtech", termos: ["metodo-claro.com", "Protocolo Menopausa"],
    ajustes: ["tira a parte do se tá frio se tá calor", "deixa com 30 segundos", "legenda com duas palavras por vez"],
  },
  // Pitch de uma plataforma para escolas de inglês: edtech (o radar tem Reels do nicho). Sem roteiro.
  {
    nome: "demoday", arquivo: "video-teste/IMG_2280.MOV", nicho: "edtech", termos: ["Recalo"],
    ajustes: ["começa no aqui na seguinte situação", "legenda verde", "deixa com 45 segundos"],
  },
  // Apresentação pessoal para uma liga de agronegócio: o produto não tem nicho de agro, então "outro" (sem radar).
  {
    nome: "leonardo", arquivo: "video-teste/957907d9-8dae-4216-b845-0db7d45079f7.mp4", nicho: "outro", termos: ["Agrolink"],
    ajustes: ["tira o se foda falou do final", "legenda discreta", "capa quando eu falo do agronegócio"],
  },
];

// --saida <nome>: outra pasta em .teste-video (a banca curta final não apaga a banca 2); a transcrição da banca 2 é
// reaproveitada.
const saidaArg = process.argv.indexOf("--saida");
const PASTA = path.join(PASTA_TESTE, saidaArg >= 0 ? process.argv[saidaArg + 1] : "banca-video-2");
const PASTA_BANCA_2 = path.join(PASTA_TESTE, "banca-video-2");
const existe = (p: string) => stat(p).then(() => true, () => false);
const custos: Record<string, number> = {};
const somar = (k: string, v: number) => (custos[k] = (custos[k] ?? 0) + v);
const TETO_USD = 3;
const total = () => Object.values(custos).reduce((s, v) => s + v, 0);

/** O roteiro como o /pronto lê (roteiroDoVideo em index.ts): a análise da pauta com a limpeza da leitura. */
async function roteiroDoBanco(id: string): Promise<RoteiroParaEdicao & { titulo: string }> {
  const analiseId = id.replace(/-v\d+$/, "");
  const { data, error } = await clienteRadar().from("analises").select("dados").eq("id", analiseId).maybeSingle();
  if (error || !data) throw new Error(`pauta ${analiseId} não encontrada`);
  const a = humanizarAnalise(data.dados as never) as { roteiros?: (RoteiroVideo & { gancho_tela?: string })[] };
  const r = (a.roteiros ?? []).find((x) => x.id === id);
  if (!r) throw new Error(`roteiro ${id} não encontrado`);
  return { titulo: r.titulo, gancho: r.gancho, gancho_tela: r.gancho_tela, cenas: r.cenas.map((c) => ({ fala: c.fala })) };
}

async function transcricaoDoVideo(vb: VideoDaBanca, pasta: string): Promise<Transcricao> {
  const arq = path.join(pasta, "transcricao.json");
  if (await existe(arq)) return JSON.parse(await readFile(arq, "utf8"));
  const daBanca2 = path.join(PASTA_BANCA_2, vb.nome, "transcricao.json");
  if (await existe(daBanca2)) {
    const t = await readFile(daBanca2, "utf8");
    await writeFile(arq, t);
    return JSON.parse(t);
  }
  const r = await transcreverVideo(vb.arquivo, { provedor: "whisper-1", termos: vb.termos });
  somar("whisper (transcrição)", r.custo_usd);
  await writeFile(arq, JSON.stringify(r.transcricao, null, 1));
  return r.transcricao;
}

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
  // Erro passageiro do R2 na espera (um 403 no HEAD derrubou a 1ª rodada) conta como "ainda não chegou".
  const chegou = (k: string) => r2.tamanho(k).catch(() => null);
  for (let i = 0; i < 600 && !(await chegou(chaves.capa)); i++) await new Promise((r) => setTimeout(r, 1000));
  for (let i = 0; i < 60 && !(await chegou(chaves.mp4)); i++) await new Promise((r) => setTimeout(r, 1000));
  const ms = Date.now() - t0;
  for (const [k, destino] of [[chaves.mp4, saidaMp4], [chaves.capa, saidaCapa]] as const) {
    const r = await fetch(r2.linkLeitura(k, 600));
    if (!r.ok) throw new Error(`não baixou ${k}: HTTP ${r.status}`);
    await writeFile(destino, Buffer.from(await r.arrayBuffer()));
    await r2.apagar(k).catch(() => {});
  }
  return ms;
}

/** Original grande (210 MB) vai em partes de 50 MB, como o envio da tela; um PUT só falha. */
async function gravarOriginal(r2: ReturnType<typeof createR2>, key: string, arquivo: string) {
  const corpo = new Uint8Array(await readFile(arquivo));
  const PARTE = 50 * 1024 * 1024;
  if (corpo.length <= PARTE) return r2.gravar(key, corpo, "video/quicktime");
  const uploadId = await r2.criarEnvio(key, "video/quicktime");
  const partes: { numero: number; etag: string }[] = [];
  for (let numero = 1, ini = 0; ini < corpo.length; numero++, ini += PARTE) {
    const r = await fetch(r2.linkParte(key, uploadId, numero, 900), { method: "PUT", body: corpo.subarray(ini, ini + PARTE) });
    const etag = r.headers.get("etag");
    if (!r.ok || !etag) throw new Error(`parte ${numero} do envio: HTTP ${r.status}`);
    partes.push({ numero, etag });
  }
  await r2.concluirEnvio(key, uploadId, partes);
}

const L = 360;

/** Tira do gancho: 0 a 3 s a cada 0,5 s (7 quadros lado a lado, em tamanho de celular). */
async function tiraDoGancho(mp4: string, saida: string) {
  await rodar(caminhoFfmpeg(), ["-hide_banner", "-loglevel", "error", "-y", "-t", "3.25", "-i", mp4, "-vf", `fps=2,scale=${L}:-2,tile=7x1`, "-frames:v", "1", saida]);
}

/** Material cego de um render: tira do gancho, quadros das legendas com as zonas do Reels, a capa, a fala ouvida de novo. */
async function materialCego(mp4: string, capa: string, pasta: string, rotulo: string, e: EdicaoVideo, t: Transcricao) {
  const ff = caminhoFfmpeg();
  const a = RENDER.area_segura;
  const esc = L / RENDER.largura;
  const zonas = [
    `drawbox=x=0:y=0:w=iw:h=${Math.round(a.topo * esc)}:color=red@0.22:t=fill`,
    `drawbox=x=0:y=ih-${Math.round(a.base * esc)}:w=iw:h=${Math.round(a.base * esc)}:color=red@0.22:t=fill`,
    `drawbox=x=iw-${Math.round(a.direita * esc)}:y=${Math.round(a.topo * esc)}:w=${Math.round(a.direita * esc)}:h=ih-${Math.round((a.topo + a.base) * esc)}:color=red@0.22:t=fill`,
  ].join(",");
  await tiraDoGancho(mp4, path.join(pasta, `${rotulo}-gancho-3s.jpg`));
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
  const ouvida = await transcreverVideo(mp4, { provedor: "whisper-1" });
  somar("whisper (conferência)", ouvida.custo_usd);
  return { tempos_legenda_ms: tempos, fala_do_final: ouvida.transcricao.texto };
}

/** Os cortes da edição em texto, para o revisor (o que saiu entre um trecho e outro). */
function cortesEmTexto(e: EdicaoVideo, t: Transcricao, duracaoOriginalS: number): string[] {
  const P = t.palavras;
  const tr = trechosFinais(e);
  const meio = (p: { ini_ms: number; fim_ms: number }) => (p.ini_ms + p.fim_ms) / 2;
  // A mesma regra da legenda (palavrasFinais): o que ela mostra é o que ficou.
  const ficaram = new Set(palavrasFinais(e, t).map((p) => p.indice));
  const dentro = (p: { ini_ms: number; fim_ms: number }) => ficaram.has(P.indexOf(p as (typeof P)[number]));
  const s = (ms: number) => (ms / 1000).toFixed(2);
  const out: string[] = [];
  if (tr.length && tr[0].ini_ms > 0) {
    const fora = P.filter((p) => !dentro(p) && p.fim_ms <= tr[0].ini_ms + 50).map((p) => p.texto);
    out.push(`- Começo: o vídeo começa em ${s(tr[0].ini_ms)} s do original; saiu antes disso: "${fora.join(" ") || "(só pausa ou imagem sem fala)"}"`);
  }
  for (const [k, a] of tr.slice(0, -1).entries()) {
    const b = tr[k + 1];
    const saiu = P.filter((p) => !dentro(p) && a.fim_ms <= meio(p) && meio(p) < b.ini_ms).map((p) => p.texto);
    // Contexto pelas palavras que ficaram (a do lado do corte pode estar esticada sobre ele).
    const antes = P.filter((p) => dentro(p) && p.ini_ms < a.fim_ms).slice(-3).map((p) => p.texto);
    const depois = P.filter((p) => dentro(p) && Math.max(p.fim_ms, p.ini_ms) > b.ini_ms).slice(0, 3).map((p) => p.texto);
    out.push(`- Corte de ${s(a.fim_ms)} a ${s(b.ini_ms)} s (${s(b.ini_ms - a.fim_ms)} s): "...${antes.join(" ")}" | saiu: "${saiu.join(" ") || "(só pausa)"}" | "${depois.join(" ")}..."`);
  }
  const fimFala = Math.max(0, ...P.map((p) => p.fim_ms));
  if (tr.length) out.push(`- Fim: o vídeo termina em ${s(tr[tr.length - 1].fim_ms)} s do original (a fala termina em ${s(fimFala)} s; o original tem ${duracaoOriginalS.toFixed(1)} s)`);
  return out;
}

function pacote(nome: string, v: { idioma: string; duracao_original_s: number; fala_original: string; fala_esperada: string; gancho: string; cortes: string[]; renders: Record<string, { duracao_s: number; fala_do_final: string }> }) {
  const gancho = v.gancho
    ? `"${v.gancho}"`
    : "(nenhum: o vídeo não tem texto escrito nos 3 primeiros segundos; na tela do app, o dono do vídeo é convidado a escrever o gancho)";
  return `# Pacote do vídeo ${nome}

Idioma da fala: ${v.idioma}. Duração do original: ${v.duracao_original_s.toFixed(1)} s. Duração do vídeo final: ${v.renders.destaque.duracao_s.toFixed(1)} s.

## Fala original (transcrição automática, com as hesitações)
${v.fala_original}

## Fala que ficou no vídeo final (o que a legenda mostra)
${v.fala_esperada}

## O vídeo final ouvido de novo pela transcrição (sinal de palavra cortada ou colada; a transcrição de fala informal varia um pouco a cada vez)
- destaque: ${v.renders.destaque.fala_do_final}
- caixa: ${v.renders.caixa.fala_do_final}

## Cortes da edição automática
${v.cortes.join("\n")}

## Gancho escrito na tela (0 a 3 s)
${gancho}

## Imagens (abra com a ferramenta de ler arquivo)
Em cada imagem, cada quadro tem 360 px de largura (tamanho de celular). Nas imagens de legendas, as faixas vermelhas translúcidas são as áreas que o Reels cobre (botões à direita, legenda do post embaixo, topo): texto ali fica escondido.
- Estilo destaque: ${nome}/destaque-gancho-3s.jpg (0 a 3 s, a cada 0,5 s), ${nome}/destaque-legendas.jpg (um quadro por bloco de legenda), ${nome}/destaque-capa.jpg (a capa)
- Estilo caixa: ${nome}/caixa-gancho-3s.jpg, ${nome}/caixa-legendas.jpg, ${nome}/caixa-capa.jpg
`;
}

async function main() {
  const so = process.argv.indexOf("--so");
  const lista = so >= 0 ? VIDEOS.filter((v) => process.argv[so + 1].split(",").includes(v.nome)) : VIDEOS;

  // Refaz só os PACOTE.md (cortes em texto) a partir do que já está na pasta, sem render.
  if (process.argv.includes("--pacotes")) {
    for (const vb of lista) {
      const pasta = path.join(PASTA, vb.nome);
      const item = JSON.parse(await readFile(path.join(pasta, "item.json"), "utf8"));
      const e = JSON.parse(await readFile(path.join(pasta, "edicao.json"), "utf8")) as EdicaoVideo;
      const t = JSON.parse(await readFile(path.join(pasta, "transcricao.json"), "utf8")) as Transcricao;
      const cortes = cortesEmTexto(e, t, item.duracao_original_s);
      await writeFile(path.join(pasta, "item.json"), JSON.stringify({ ...item, cortes }, null, 1));
      await writeFile(path.join(pasta, "PACOTE.md"), pacote(vb.nome, { ...item, cortes, gancho: e.gancho_tela.texto }));
      console.log(`${vb.nome}:\n${cortes.join("\n")}`);
    }
    return;
  }
  if (process.argv.includes("--transcrever")) {
    for (const vb of lista) {
      const pasta = path.join(PASTA, vb.nome);
      await mkdir(pasta, { recursive: true });
      const t = await transcricaoDoVideo(vb, pasta);
      const info = await infoDoVideo(vb.arquivo);
      console.log(`\n== ${vb.nome} (${info.largura}x${info.altura}, ${(info.duracao_ms / 1000).toFixed(1)} s, ${t.idioma}):\n${t.texto}`);
      if (vb.roteiro_id) console.log(`Roteiro: ${JSON.stringify(await roteiroDoBanco(vb.roteiro_id))}`);
    }
    console.log(`\nCusto: US$ ${total().toFixed(4)}`);
    return;
  }

  const cred = credenciaisR2();
  if (!cred) throw new Error("Faltam R2_*.");
  const r2 = createR2(cred);
  const relatorio = [];
  for (const vb of lista) {
    if (total() > TETO_USD * 0.8) throw new Error(`Perto do teto de US$ ${TETO_USD}: parei em ${vb.nome}.`);
    const pasta = path.join(PASTA, vb.nome);
    await mkdir(pasta, { recursive: true });
    const info = await infoDoVideo(vb.arquivo);
    console.log(`\n== ${vb.nome}: ${info.largura}x${info.altura}, ${(info.duracao_ms / 1000).toFixed(1)} s`);
    const t = await transcricaoDoVideo(vb, pasta);
    const roteiro = vb.roteiro_id ? await roteiroDoBanco(vb.roteiro_id) : null;
    const audio = await prepararAudio(vb.arquivo, pasta, info.duracao_ms);
    const automatica = edicaoAutomatica(t, {
      duracao_s: info.duracao_ms / 1000,
      roteiro,
      marca: MARCA_PADRAO,
      silencios: audio.silencios,
      energia: audio.energia,
      duracao_alvo_s: DURACAO_ALVO_PADRAO_S.max,
    });
    // No /pronto, nicho "outro" vira null (sem radar): o gancho fica com a edição automática.
    const nicho = vb.nicho !== "outro" ? vb.nicho : null;
    const ganchos = nicho && !roteiro ? await ganchosDoNicho(nicho, clienteRadar) : null;
    const g = await aplicarGanchoPelaIa(automatica, t, { nicho, temRoteiro: !!roteiro, cliente: clienteRadar, ganchos });
    somar("gancho (Haiku)", g.gancho?.dolares ?? 0);
    // O mesmo gancho com teto de 48 caracteres (só sem roteiro; com roteiro o gancho vem do roteiro).
    const g48 = !roteiro ? await aplicarGanchoPelaIa(automatica, t, { nicho, temRoteiro: false, cliente: clienteRadar, ganchos, maxCaracteres: 48 }) : null;
    somar("gancho 48 (Haiku)", g48?.gancho?.dolares ?? 0);
    const edicao = g.edicao;
    const candidatos = candidatosDaCapa(audio.quadros, edicao);
    const imgs = await Promise.all(candidatos.map((q) => readFile(audio.quadros[q.i].arquivo)));
    const { valor: escolha, dolares } = await medirCusto(() => escolherQuadroDaCapa(provedorConfigurado("rapido"), imgs.map((b) => new Uint8Array(b))));
    somar("capa (Haiku)", dolares);
    const quadro_ms = escolha.indice != null ? candidatos[escolha.indice].ms : quadroPadrao(edicao, candidatos);
    // Como o servidor (Forja): o rosto medido no quadro escolhido, para o título da capa não cobrir os olhos.
    const escolhido = candidatos.find((q) => q.ms === quadro_ms);
    const { valor: rosto, dolares: usdRosto } = escolhido
      ? await medirCusto(async () => medirRostoNaCapa(provedorConfigurado("rapido"), new Uint8Array(await readFile(audio.quadros[escolhido.i].arquivo))))
      : { valor: null, dolares: 0 };
    somar("rosto da capa (Haiku)", usdRosto);
    const final: EdicaoVideo = { ...edicao, capa: { ...edicao.capa, quadro_ms, ...(rosto ? { rosto: { quadro_ms, ...rosto } } : {}) } };
    await writeFile(path.join(pasta, "edicao.json"), JSON.stringify(final, null, 1));
    const fonte = roteiro ? "roteiro" : g.gancho ? `${g.gancho.fonte}${g.gancho.motivo ? `: ${g.gancho.motivo}` : ""}` : "edição automática";
    console.log(`Gancho (${fonte}): "${final.gancho_tela.texto}"${final.gancho_tela.sugestoes ? ` sugestões: ${final.gancho_tela.sugestoes.map((s) => s.nome).join("; ")}` : ""}. Com 48: ${g48 ? `"${g48.edicao.gancho_tela.texto}"` : "-"}. Capa: ${quadro_ms} ms (${escolha.indice != null ? `IA: ${escolha.motivo}` : "padrão"}).`);
    console.log(`Capa: "${final.capa.texto}", rosto ${JSON.stringify(rosto)}`);
    console.log(`Trechos: ${trechosFinais(final).map((x) => `${(x.ini_ms / 1000).toFixed(2)}-${(x.fim_ms / 1000).toFixed(2)}`).join(" ")}`);

    const id = randomUUID();
    const r2_key = `teste/${id}/original${path.extname(vb.arquivo).toLowerCase()}`;
    await gravarOriginal(r2, r2_key, vb.arquivo);
    try {
      const renders: Record<string, { rotulo: string; render_ms: number; duracao_s: number; largura: number | null; altura: number | null; fala_do_final: string; tempos_legenda_ms: number[]; ajustes: unknown }> = {};
      const versoes: { rotulo: string; e: EdicaoVideo; ajustes?: unknown[] }[] = (["destaque", "caixa"] as EstiloLegenda[]).map((estilo) => ({ rotulo: estilo, e: { ...final, legenda: { ...final.legenda, estilo } } }));
      let ajustada = versoes[0].e;
      const ajustes = [];
      for (const pedido of vb.ajustes) {
        const r = await pedirAjuste({ pedido, edicao: ajustada, transcricao: t, duracao_ms: info.duracao_ms });
        somar("ajuste por voz (Haiku)", r.dolares);
        const ap = aplicarOperacoes(ajustada, r.operacoes, t, info.duracao_ms);
        ajustada = ap.edicao;
        const resumo = [...(r.resumo ?? []), ...ap.resumo];
        ajustes.push({ pedido, resumo, recusadas: ap.recusadas.map((x) => x.motivo), pergunta: r.pergunta ?? null, nao_da: r.nao_da ?? null, ms: r.ms });
        console.log(`Ajuste "${pedido}": ${r.pergunta ? `pergunta: ${r.pergunta.texto} [${r.pergunta.opcoes.join(" | ")}]` : r.nao_da ?? resumo.join("; ")}`);
      }
      versoes.push({ rotulo: "ajustada", e: ajustada, ajustes });
      for (const v of versoes) {
        const mp4 = path.join(pasta, `${v.rotulo}.mp4`);
        const capa = path.join(pasta, `${v.rotulo}-capa-original.jpg`);
        const ms = await renderNoVps({ id, r2_key, edicao: v.e, t }, mp4, capa);
        const fim = await infoDoVideo(mp4);
        const mat = await materialCego(mp4, capa, pasta, v.rotulo, v.e, t);
        renders[v.rotulo] = { rotulo: v.rotulo, render_ms: ms, duracao_s: fim.duracao_ms / 1000, largura: fim.largura, altura: fim.altura, ...mat, ajustes: v.ajustes ?? null };
        console.log(`  ${v.rotulo}: ${fim.largura}x${fim.altura} ${(fim.duracao_ms / 1000).toFixed(1)} s, render VPS ${(ms / 1000).toFixed(1)} s. Ouvido: "${mat.fala_do_final.slice(0, 120)}..."`);
      }
      // 42 x 48: quando o gancho muda, renderiza o de 48 e põe as duas tiras dos 3 s uma embaixo da outra.
      let comparacao: string | null = null;
      if (g48 && g48.edicao.gancho_tela.texto !== final.gancho_tela.texto) {
        const e48: EdicaoVideo = { ...g48.edicao, capa: { ...g48.edicao.capa, quadro_ms } };
        const mp4 = path.join(pasta, "destaque-48.mp4");
        await renderNoVps({ id, r2_key, edicao: e48, t }, mp4, path.join(pasta, "destaque-48-capa-original.jpg"));
        await tiraDoGancho(mp4, path.join(pasta, "destaque-48-gancho-3s.jpg"));
        comparacao = path.join(PASTA, `gancho-42x48-${vb.nome}.jpg`);
        await rodar(caminhoFfmpeg(), ["-hide_banner", "-loglevel", "error", "-y", "-i", path.join(pasta, "destaque-gancho-3s.jpg"), "-i", path.join(pasta, "destaque-48-gancho-3s.jpg"), "-filter_complex", "vstack=inputs=2", comparacao]);
        console.log(`  42 x 48: ${comparacao}`);
      }
      const item = {
        nome: vb.nome, roteiro_id: vb.roteiro_id ?? null, roteiro, duracao_original_s: info.duracao_ms / 1000, idioma: t.idioma,
        gancho: final.gancho_tela, gancho_fonte: fonte, gancho_48: g48 ? g48.edicao.gancho_tela.texto : null, comparacao_42x48: comparacao,
        capa_ms: quadro_ms, capa_pela_ia: escolha.indice != null, capa_motivo: escolha.motivo,
        fala_original: t.palavras.map((p) => p.texto).join(" "), fala_esperada: palavrasFinais(final, t).map((p) => p.texto).join(" "),
        cortes: cortesEmTexto(final, t, info.duracao_ms / 1000), renders,
      };
      await writeFile(path.join(pasta, "PACOTE.md"), pacote(vb.nome, { ...item, gancho: final.gancho_tela.texto }));
      await writeFile(path.join(pasta, "item.json"), JSON.stringify({ ...item, custos_ate_aqui: { ...custos } }, null, 1));
      relatorio.push(item);
    } finally {
      await r2.apagar(r2_key).catch(() => {});
    }
  }
  await writeFile(path.join(PASTA, `relatorio${so >= 0 ? `-${process.argv[so + 1].replace(/,/g, "-")}` : ""}.json`), JSON.stringify({ custos, relatorio }, null, 1));
  console.log(`\nCusto de IA: ${Object.entries(custos).map(([k, v]) => `${k} US$ ${v.toFixed(4)}`).join("; ")}. Total US$ ${total().toFixed(4)}.`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
