// Rodada 22, banca 7 (corrige a banca 6 reprovada em 12/10): um braço só, os mesmos 5 vídeos, sem juiz. O motor se adapta à marca: perfil de edição por vídeo (contexto + virais do nicho), âncoras v2 (mais imagens,
// cena em inglês), imagens de IA sem rosto conferidas pela visão, elementos com conteúdo derivado da fala, caixa ampliada do rosto, área útil de 270 a 1440, formatação conferida, sem tela cheia de cor.
//   perfil | ancoras | montar | rodar | auditar | pagina | medir   (ou "tudo")   [--so slug,slug]
//   R22_DADOS=<repo principal> R22_FREIO=11.9 R22_MAX_IA=14 npx tsx --env-file=<repo principal>/.env.local --tsconfig tsconfig.json scripts/r22-banca-6.ts <comando>
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";

import { anotar, DADOS, gastoTotal, listaDeVideos } from "./r22-banca-cortes";
import { caixaDoRosto } from "../src/lib/video/layout-rosto";
import { duracaoFinalMs, MAX_GANCHO_MS, type EdicaoVideo, type Transcricao } from "../src/lib/video/contrato";
import { palavrasFinais, posicoesDaLegenda } from "../src/lib/video/legenda";
import { bandaDaLegenda } from "../src/lib/video/legenda-posicao";
import { conferirSemRosto, consultasDasAncoras, elementoDaAncora, limpaCena, pedirAncoras, resolverImagens, type Ancora } from "../src/lib/video/broll/ancoras";
import { BancoPixabay, buscarComOrcamento, type ClipeDeBanco, type FotoDeBanco } from "../src/lib/video/broll/banco-videos";
import { pedirConteudo, pedidosDoConteudo } from "../src/lib/video/broll/conteudo";
import { montarPerfil, resumirViraisDoNicho, textoDoPerfil, type ContextoDaMarca, type PerfilDeEdicao } from "../src/lib/video/broll/perfil-edicao";
import { planejarElementos } from "../src/lib/video/broll/planejador-elementos";
import { pedidoDeCenaSeguro, planoDeBroll } from "../src/lib/video/broll/plano";
import type { RostosNoFinal } from "../src/lib/video/rosto-quadros";
import { caminhoFfmpeg } from "../src/lib/video/transcricao";
import { provedorConfigurado } from "../src/lib/llm";
import { medirCusto } from "../src/lib/llm/medidor";

const ONDA1 = path.join(DADOS, "data/qualidade/r22/banca-cortes");
const BASE = path.join(DADOS, "data/qualidade/r22/banca-imagens-4"); // edicao-C (gancho), marca, rostos e gancho.json dos mesmos 5 vídeos
const SAIDA = path.join(DADOS, "data/qualidade/r22/banca-imagens-7");
const VIRAIS = path.join(DADOS, ".worktrees/r21-validacao/data/qualidade/r21/virais-haiku-v2");
const FREIO = Number(process.env.R22_FREIO ?? 11.9);
const MAX_IA_POR_MIN = Number(process.env.R22_MAX_IA_POR_MIN ?? 11);
const SLUGS = ["estetica-draerickamarinho-18112319633013873", "bruno-img2613", "bruno-8b50", "pets-dantedogworks-18117429812013598", "bruno-img2614"];
const arg = (n: string) => (process.argv.includes(n) ? process.argv[process.argv.indexOf(n) + 1] : undefined);
const so = arg("--so")?.split(",");
const videos = () => listaDeVideos().filter((v) => SLUGS.includes(v.slug) && (!so || so.includes(v.slug)));
const ler = <T>(f: string): T => JSON.parse(readFileSync(f, "utf8")) as T;
const gravar = (f: string, v: unknown) => { mkdirSync(path.dirname(f), { recursive: true }); writeFileSync(f, JSON.stringify(v, null, 1)); };
const dir = (slug: string) => path.join(SAIDA, "V", slug);
const freio = (proximo: string) => { const g = gastoTotal(); if (g > FREIO) throw new Error(`Freio de US$ ${FREIO} atingido (US$ ${g.toFixed(3)}) antes de ${proximo}.`); if (g > FREIO - 0.4) console.log(`AVISO: gasto US$ ${g.toFixed(3)} perto do freio (${proximo}).`); };

function bancoPixabay(): BancoPixabay | null {
  const chave = process.env.PIXABAY_API_KEY?.trim();
  if (!chave) return null;
  return new BancoPixabay(chave, {
    buscar: async (url) => { const r = await fetch(url, { signal: AbortSignal.timeout(8000) }); return { status: r.status, headers: Object.fromEntries(r.headers.entries()), json: () => r.json() }; },
    agora: Date.now,
    esperar: (ms) => new Promise((ok) => setTimeout(ok, ms)),
  });
}

function dadosDe(slug: string) {
  const t = ler<Transcricao>(path.join(ONDA1, slug, "transcricao.json"));
  const e = ler<EdicaoVideo>(path.join(BASE, slug, "edicao-C.json"));
  return { t, e, palavras: palavrasFinais(e, t), dur: duracaoFinalMs(e), rostos: ler<RostosNoFinal[]>(path.join(BASE, slug, "rostos-final.json")), marca: ler<{ cor: string; fonte: string; provisoria: boolean }>(path.join(BASE, slug, "marca.json")), gancho: ler<{ entrega?: string | null }>(path.join(BASE, slug, "gancho.json")) };
}

// ---------------------------------------------------------------- 1) perfil de edição por vídeo (contexto da marca + virais do nicho)
async function perfil() {
  // o perfil da banca 6 serve (mesmas marcas e mesmos virais): copia, sem gastar
  const B6 = path.join(DADOS, "data/qualidade/r22/banca-imagens-6/V");
  if (videos().every((v) => existsSync(path.join(B6, v.slug, "perfil.json")))) {
    for (const v of videos()) { mkdirSync(dir(v.slug), { recursive: true }); copyFileSync(path.join(B6, v.slug, "perfil.json"), path.join(dir(v.slug), "perfil.json")); console.log(`${v.slug.slice(0, 28).padEnd(29)} perfil da banca 6 reaproveitado`); }
    return;
  }
  const llm = provedorConfigurado("editor");
  const modelos = ler<Parameters<typeof resumirViraisDoNicho>[1]>(path.join(VIRAIS, "modelos.json"));
  const linhaDir = path.join(VIRAIS, "linha-do-tempo");
  const linha = (await import("node:fs")).readdirSync(linhaDir).filter((f) => f.endsWith(".json") && !f.startsWith("_") && !f.includes("tentativa")).map((f) => ler<{ nicho: string; valido: boolean; metricas?: { trocas_por_minuto?: number; pct_com_imagem?: number } }>(path.join(linhaDir, f)));
  for (const v of videos()) {
    freio(`perfil de ${v.slug}`);
    const d = dadosDe(v.slug);
    const nicho = v.nicho ?? "consultoria";
    const ctx: ContextoDaMarca = { nicho, cor: d.marca.cor, corProvisoria: d.marca.provisoria, fonte: d.marca.fonte, temRosto: true, clipesDoNegocio: 0, fotosDoNegocio: 0, ...(v.origem === "bruno" ? { tom: "direto", produto: "vozel.ai" } : {}) };
    const virais = resumirViraisDoNicho(nicho, modelos, linha);
    const { valor, dolares } = await medirCusto(() => montarPerfil({ marca: ctx, virais, llm }));
    anotar(`lente:r22:banca7:perfil:${v.slug}`, llm?.nome ?? "regras", dolares);
    gravar(path.join(dir(v.slug), "perfil.json"), { contexto: ctx, virais, perfil: valor, texto: textoDoPerfil(valor) });
    console.log(`${v.slug.slice(0, 28).padEnd(29)} [${valor.origem}] ${textoDoPerfil(valor).slice(0, 230)} US$ ${dolares.toFixed(4)}`);
  }
}

// ---------------------------------------------------------------- 2) âncoras v2 e conteúdo dos elementos (o modelo escreve; o código confere contra a fala)
async function ancoras() {
  const llm = provedorConfigurado("editor");
  if (!llm) throw new Error("Sem chave do modelo (ANTHROPIC_API_KEY).");
  for (const v of videos()) {
    freio(`âncoras de ${v.slug}`);
    const d = dadosDe(v.slug);
    const p = ler<{ perfil: PerfilDeEdicao; texto: string }>(path.join(dir(v.slug), "perfil.json"));
    const a = await medirCusto(() => pedirAncoras({ palavras: d.palavras, duracaoFinalMs: d.dur, fimGanchoMs: MAX_GANCHO_MS, imagens: true, perfil: p.texto, llm }));
    anotar(`lente:r22:banca7:ancoras:${v.slug}`, llm.nome, a.dolares);
    const c = await medirCusto(() => pedirConteudo({ palavras: d.palavras, duracaoFinalMs: d.dur, fimGanchoMs: MAX_GANCHO_MS, perfil: p.texto, llm }));
    anotar(`lente:r22:banca7:conteudo:${v.slug}`, llm.nome, c.dolares);
    gravar(path.join(dir(v.slug), "ancoras.json"), a.valor);
    gravar(path.join(dir(v.slug), "conteudo.json"), c.valor);
    const imgs = a.valor.ancoras.filter((x) => x.consulta).length;
    const por: Record<string, number> = {};
    for (const x of c.valor.conteudos) por[x.tipo] = (por[x.tipo] ?? 0) + 1;
    console.log(`${v.slug.slice(0, 28).padEnd(29)} âncoras ${a.valor.ancoras.length} (${imgs} de imagem, ${a.valor.recusadas.length} recusadas) | conteúdos ${c.valor.conteudos.length} ${JSON.stringify(por)} (${c.valor.recusados.length} recusados) | US$ ${(a.dolares + c.dolares).toFixed(4)}`);
  }
  console.log(`Gasto acumulado: US$ ${gastoTotal().toFixed(4)}.`);
}

// ---------------------------------------------------------------- 3) montar: busca, visão, imagens de IA conferidas, plano e elementos
async function quadroDoClipe(c: ClipeDeBanco, pasta: string): Promise<Buffer | null> {
  const id = c.id.replace(/[^a-z0-9]/gi, "_");
  const jpg = path.join(pasta, `${id}.jpg`);
  if (existsSync(jpg)) return readFileSync(jpg);
  if (!/^https:\/\/cdn\.pixabay\.com\//.test(c.url_arquivo)) return null;
  const mp4 = path.join(pasta, `${id}.mp4`);
  if (!existsSync(mp4)) {
    const r = await fetch(c.url_arquivo, { signal: AbortSignal.timeout(25_000) });
    if (!r.ok) return null;
    mkdirSync(pasta, { recursive: true });
    writeFileSync(mp4, Buffer.from(await r.arrayBuffer()));
  }
  execFileSync(caminhoFfmpeg(), ["-y", "-loglevel", "error", "-ss", String(Math.max(0.2, c.duracao_s * 0.4)), "-i", mp4, "-frames:v", "1", "-vf", "scale=512:-2", "-q:v", "4", jpg]);
  return readFileSync(jpg);
}

/** A foto do repositório (CDN da Pixabay), em JPEG pequeno para a visão; guarda o original ao lado. */
async function quadroDaFoto(f: FotoDeBanco, pasta: string): Promise<Buffer | null> {
  const id = f.id.replace(/[^a-z0-9]/gi, "_");
  const orig = path.join(pasta, `${id}.orig.jpg`);
  if (!existsSync(orig)) {
    if (!/^https:\/\/(cdn\.)?pixabay\.com\//.test(f.url)) return null;
    const r = await fetch(f.url, { signal: AbortSignal.timeout(25_000) });
    if (!r.ok) return null;
    mkdirSync(pasta, { recursive: true });
    writeFileSync(orig, Buffer.from(await r.arrayBuffer()));
  }
  return sharp(readFileSync(orig)).resize(512).jpeg({ quality: 80 }).toBuffer();
}

/** A imagem de IA do pedido, conferida pela visão (mostra o literal, sem rosto); uma segunda tentativa se não passar. Guarda no cache que a etapa de fontes lê. */
async function imagemDeIaConferida(slug: string, a: Ancora, visao: ReturnType<typeof provedorConfigurado>): Promise<{ ok: boolean; motivo: string }> {
  const { gerarImagemOpenAI } = await import("../src/lib/imagem/openai");
  const { custoDoUso } = await import("../src/lib/rosto/provedor");
  const chave = process.env.OPENAI_API_KEY;
  if (!chave) return { ok: false, motivo: "sem OPENAI_API_KEY" };
  const descricao = limpaCena(a.cena ?? a.consulta!);
  for (let tentativa = 0; tentativa < 2; tentativa++) {
    const pedido = pedidoDeCenaSeguro(tentativa === 0 ? descricao : `${descricao}, tight close-up of the objects only`);
    if (!pedido) return { ok: false, motivo: "pedido com pessoa" };
    const cache = path.join(dir(slug), "ia-cache", `${createHash("sha256").update(pedido).digest("hex").slice(0, 16)}.jpg`);
    freio(`imagem de IA de ${slug}`);
    let bytes: Buffer;
    if (existsSync(cache)) bytes = readFileSync(cache);
    else {
      const img = await gerarImagemOpenAI(pedido, { chave, modelo: "gpt-image-2.5-flare", qualidade: "medium", tamanho: "1024x1536", timeoutMs: 120_000 });
      anotar(`lente:r22:banca7:cena:${slug}`, "gpt-image-2.5-flare", custoDoUso("gpt-image-2.5-flare", { input_tokens_details: { text_tokens: img.uso.entrada }, output_tokens: img.uso.saida }));
      mkdirSync(path.dirname(cache), { recursive: true });
      writeFileSync(cache, img.bytes);
      bytes = img.bytes;
    }
    const pequeno = await sharp(bytes).resize(512).jpeg({ quality: 80 }).toBuffer();
    const { valor, dolares } = await medirCusto(() => conferirSemRosto({ llm: visao, quadro: pequeno }));
    anotar(`lente:r22:banca7:visao-ia:${slug}`, visao?.nome ?? "haiku", dolares);
    if (valor.ok) return { ok: true, motivo: valor.o_que_ve };
    if (tentativa === 1) return { ok: false, motivo: `a visão viu rosto ou texto: ${valor.o_que_ve}` };
  }
  return { ok: false, motivo: "falhou" };
}

async function montar() {
  const banco = bancoPixabay();
  if (!banco) console.log("(sem PIXABAY_API_KEY: só imagem de IA e elementos)");
  const visao = provedorConfigurado("rapido", "conferir-imagem");
  for (const v of videos()) {
    freio(`montagem de ${v.slug}`);
    const d = dadosDe(v.slug);
    const lista = ler<{ ancoras: Ancora[] }>(path.join(dir(v.slug), "ancoras.json")).ancoras;
    const conteudos = ler<{ conteudos: Parameters<typeof pedidosDoConteudo>[0] }>(path.join(dir(v.slug), "conteudo.json")).conteudos;
    for (const f of ["edicao-C.json", "marca.json", "rostos-final.json", "gancho.json"]) { mkdirSync(dir(v.slug), { recursive: true }); copyFileSync(path.join(BASE, v.slug, f), path.join(dir(v.slug), f)); }
    const min = d.dur / 60_000;
    const t0 = Date.now();
    const busca = banco ? await buscarComOrcamento(banco, consultasDasAncoras(lista), {}) : null;
    const buscaMs = Date.now() - t0;
    const clipes = busca?.itens ?? [];
    const pastaFrames = path.join(SAIDA, "comum", v.slug, "quadros");
    const iaMax = Math.ceil(min * MAX_IA_POR_MIN);
    const { valor: resolvidas, dolares } = await medirCusto(() =>
      resolverImagens(lista, { candidatos: (a) => clipes.filter((x) => x.frases.includes(a.palavra_indice)).map((x) => x.clipe), quadro: (c) => quadroDoClipe(c, pastaFrames), visao, maxPorAncora: 3, exigirEspecifica: false,
        fotos: async (a) => (banco && a.consulta ? banco.buscarFotos(a.consulta, { max: 8 }) : []), quadroDaFoto: (f) => quadroDaFoto(f, pastaFrames), maxFotos: 3 }, { iaMax }),
    );
    anotar(`lente:r22:banca7:visao-banco:${v.slug}`, visao?.nome ?? "haiku", dolares);
    // as imagens de IA são geradas e conferidas AQUI (a etapa de fontes só as lê do cache); a que a visão recusa duas vezes sai do plano
    const escolhas = [];
    const recusadasIa: { literal: string; motivo: string }[] = [];
    const fotosWeb: { literal: string; pagina: string; autor: string; licenca: string }[] = [];
    for (const r of resolvidas) {
      if (!r.escolha) continue;
      if (r.via === "foto_web" && r.foto && r.escolha?.fonte.tipo === "ia") {
        // a foto do repositório entra pelo mesmo cache da cena (a etapa de fontes lê dali), cortada em pé 1024x1536 sem custo
        const orig = path.join(pastaFrames, `${r.foto.id.replace(/[^a-z0-9]/gi, "_")}.orig.jpg`);
        const cache = path.join(dir(v.slug), "ia-cache", `${createHash("sha256").update(pedidoDeCenaSeguro(r.escolha.fonte.pedido) ?? r.escolha.fonte.pedido).digest("hex").slice(0, 16)}.jpg`);
        mkdirSync(path.dirname(cache), { recursive: true });
        writeFileSync(cache, await sharp(readFileSync(orig)).resize(1024, 1536, { fit: "cover" }).jpeg({ quality: 88 }).toBuffer());
        fotosWeb.push({ literal: r.ancora.literal, pagina: r.foto.pagina, autor: r.foto.autor, licenca: r.foto.licenca });
      }
      if (r.via === "ia") {
        const c = await imagemDeIaConferida(v.slug, r.ancora, visao);
        if (!c.ok) { recusadasIa.push({ literal: r.ancora.literal, motivo: c.motivo }); continue; }
      }
      escolhas.push(r.escolha);
    }
    gravar(path.join(dir(v.slug), "resolvidas.json"), { resolvidas, recusadasIa, fotosWeb });
    const plano = await planoDeBroll({ palavras: d.palavras, estilo: "mesclado", duracaoFinalMs: d.dur, fimGanchoMs: MAX_GANCHO_MS, biblioteca: clipes.map((x) => x.item), cartoes: escolhas, rostos: d.rostos }, null);
    gravar(path.join(dir(v.slug), "plano.json"), plano);
    gravar(path.join(dir(v.slug), "pixabay.json"), clipes.map((x) => x.clipe));
    gravar(path.join(dir(v.slug), "tempos-plano.json"), { busca_ms: buscaMs, busca: busca?.stats ?? null, ancoras: lista.length, clipes_achados: clipes.length });
    // elementos: o conteúdo da fala (pergunta, consequência, antes→agora, chips); o número sobe por código; sem tela cheia de cor
    const bandas = posicoesDaLegenda(d.e, d.t, d.rostos).map((b) => ({ ini_ms: b.ini_ms, fim_ms: b.fim_ms, ...bandaDaLegenda(b.pos) }));
    const el = await planejarElementos({ palavras: d.palavras, duracaoFinalMs: d.dur, fimGanchoMs: MAX_GANCHO_MS, insercoes: plano.insercoes, rostos: d.rostos, marca: { cor: d.marca.cor, fonte: d.marca.fonte }, estilo: "vidro", llm: null, soAncoras: true, sobreImagemProxima: true, legendaBandas: bandas, ancoras: [...pedidosDoConteudo(conteudos, d.palavras, { semPerguntas: true }), ...lista.map((a) => elementoDaAncora(a)).filter((p): p is NonNullable<typeof p> => !!p && p.modelo === "cartao")], ...(d.gancho.entrega ? { entrega: d.gancho.entrega } : {}) });
    gravar(path.join(dir(v.slug), "elementos.json"), el);
    const via: Record<string, number> = {};
    for (const r of resolvidas) via[r.via] = (via[r.via] ?? 0) + 1;
    const mot: Record<string, number> = {};
    for (const x of el.descartados) mot[x.motivo.split(":")[0]] = (mot[x.motivo.split(":")[0]] ?? 0) + 1;
    console.log(`${v.slug.slice(0, 28).padEnd(29)} ${plano.insercoes.length} imagens (${(plano.insercoes.length / min).toFixed(1)}/min; resolvidas ${JSON.stringify(via)}, fotos da web ${fotosWeb.length}, IA recusada pela visão ${recusadasIa.length}) + ${el.elementos.length} elementos (${(el.elementos.length / min).toFixed(1)}/min; descartados ${JSON.stringify(mot)}) | busca ${(buscaMs / 1000).toFixed(1)} s`);
  }
  console.log(`Gasto acumulado: US$ ${gastoTotal().toFixed(4)}.`);
}

// ---------------------------------------------------------------- 3b) só os elementos de novo (sem custo): as regras do Bruno/Prisma mudam o conteúdo, não as imagens
async function elementos() {
  for (const v of videos()) {
    const d = dadosDe(v.slug);
    const lista = ler<{ ancoras: Ancora[] }>(path.join(dir(v.slug), "ancoras.json")).ancoras;
    const conteudos = ler<{ conteudos: Parameters<typeof pedidosDoConteudo>[0] }>(path.join(dir(v.slug), "conteudo.json")).conteudos;
    const plano = ler<Awaited<ReturnType<typeof planoDeBroll>>>(path.join(dir(v.slug), "plano.json"));
    const min = d.dur / 60_000;
    const bandas = posicoesDaLegenda(d.e, d.t, d.rostos).map((b) => ({ ini_ms: b.ini_ms, fim_ms: b.fim_ms, ...bandaDaLegenda(b.pos) }));
    const el = await planejarElementos({ palavras: d.palavras, duracaoFinalMs: d.dur, fimGanchoMs: MAX_GANCHO_MS, insercoes: plano.insercoes, rostos: d.rostos, marca: { cor: d.marca.cor, fonte: d.marca.fonte }, estilo: "vidro", llm: null, soAncoras: true, sobreImagemProxima: true, legendaBandas: bandas, ancoras: [...pedidosDoConteudo(conteudos, d.palavras, { semPerguntas: true }), ...lista.map((a) => elementoDaAncora(a)).filter((p): p is NonNullable<typeof p> => !!p && p.modelo === "cartao")], ...(d.gancho.entrega ? { entrega: d.gancho.entrega } : {}) });
    gravar(path.join(dir(v.slug), "elementos.json"), el);
    const mot: Record<string, number> = {};
    for (const x of el.descartados) mot[x.motivo.split(":")[0]] = (mot[x.motivo.split(":")[0]] ?? 0) + 1;
    const tipos: Record<string, number> = {};
    for (const x of el.elementos) tipos[x.elemento.modelo] = (tipos[x.elemento.modelo] ?? 0) + 1;
    console.log(`${v.slug.slice(0, 28).padEnd(29)} ${el.elementos.length} elementos (${(el.elementos.length / min).toFixed(1)}/min) ${JSON.stringify(tipos)} descartados ${JSON.stringify(mot)}`);
  }
}

// ---------------------------------------------------------------- 4) fontes e render (as etapas já existentes), sem música
function rodar() {
  const lista = videos().map((v) => v.slug).join(",");
  for (const etapa of ["fontes", "render"]) {
    freio(etapa);
    console.log(`== ${etapa} ==`);
    const r = spawnSync("npx", ["tsx", "--env-file=" + path.join(DADOS, ".env.local"), "--tsconfig", "tsconfig.json", "scripts/r22-banca-imagens.ts", etapa, "--so", lista, ...(etapa === "render" ? ["--sem-musica"] : [])], {
      stdio: "inherit", env: { ...process.env, R22_DADOS: DADOS, R22_FONTE: path.join(SAIDA, "V"), R22_SAIDA: SAIDA, R22_TETO: String(FREIO), R22_MAX_IA: process.env.R22_MAX_IA ?? "30" },
    });
    if (r.status !== 0) throw new Error(`${etapa} falhou (código ${r.status}).`);
  }
}

// ---------------------------------------------------------------- 5) auditoria visual (o script da banca 5, apontado para esta pasta)
function auditar() {
  const r = spawnSync("npx", ["tsx", "--tsconfig", "tsconfig.json", "scripts/r22-auditoria-banca5.ts"], { stdio: "inherit", env: { ...process.env, R22_DADOS: DADOS, R22_AUD_SAIDA: SAIDA, R22_AUD_BRACOS: "V" } });
  if (r.status !== 0) throw new Error(`auditoria falhou (código ${r.status}).`);
}

// ---------------------------------------------------------------- 6) página e medidas
const PERGUNTAS: [string, string][] = [
  ["imagens", "As imagens mostram o que a pessoa fala, entrando na palavra (nem antes, nem depois)?"],
  ["elementos", "Os elementos combinam com a fala e variam (palavra, lista, antes e depois, número, digitando)?"],
  ["animacao", "Os elementos se mexem de verdade (entram, se movem, saem)?"],
  ["gancho", "O gancho, sem caixa, ficou legível e bonito?"],
  ["rosto", "O rosto ficou livre, sem nada por cima?"],
  ["bonito", "A edição ficou mais bonita e menos feita por IA?"],
];
/** O quadro de checagem (pedido do Bruno): um quadro real do vídeo com a caixa ampliada do rosto (vermelho), a zona da interface do Reels (azul: topo 220, base 420, direita 120) e a faixa da legenda (verde) desenhadas. */
function checagem(slug: string): string {
  const d = dadosDe(slug);
  const t = Math.round(d.dur * 0.45);
  const bl = posicoesDaLegenda(d.e, d.t, d.rostos).find((b) => t >= b.ini_ms && t < b.fim_ms) ?? posicoesDaLegenda(d.e, d.t, d.rostos)[0];
  const rs = d.rostos.filter((r) => r.t_ms <= t).slice(-1)[0]?.rostos ?? [];
  const box = (r: { x: number; y: number; w: number; h: number }, cor: string, esp: number | "fill" = 6) => `drawbox=x=${Math.round(r.x)}:y=${Math.round(r.y)}:w=${Math.round(r.w)}:h=${Math.round(r.h)}:color=${cor}:t=${esp}`;
  const zonas = [box({ x: 0, y: 0, w: 1080, h: 220 }, "blue@0.35", "fill"), box({ x: 0, y: 1500, w: 1080, h: 420 }, "blue@0.35", "fill"), box({ x: 960, y: 220, w: 120, h: 1280 }, "blue@0.35", "fill")];
  const filtros = [...zonas, ...rs.map((r) => box(caixaDoRosto(r), "red@0.95")), ...(bl ? [box(bandaDaLegenda(bl.pos), "lime@0.95")] : []), "scale=432:-2"].join(",");
  const saida = path.join(SAIDA, "checagem", `${slug}.jpg`);
  mkdirSync(path.dirname(saida), { recursive: true });
  execFileSync(caminhoFfmpeg(), ["-y", "-loglevel", "error", "-ss", String(t / 1000), "-i", path.join(dir(slug), "F.mp4"), "-frames:v", "1", "-vf", filtros, "-q:v", "3", saida]);
  return `banca-imagens-7/checagem/${slug}.jpg`;
}

/** Os virais do índice (referencias/indice-virais.json) que serviram de base para a marca: por nicho do vídeo, com a receita e o que copiar. */
function viraisDeBase(slug: string): { id: string; perfil: string; copiar: string[] }[] {
  const arq = path.join(DADOS, "data/qualidade/r22/referencias/indice-virais.json");
  if (!existsSync(arq)) return [];
  const ind = ler<{ por_nicho: Record<string, string[]>; reels: { id: string; perfil: string; copiar?: string[] }[] }>(arq);
  const nichos = slug.startsWith("bruno-") ? ["tecnologia/IA", "marca pessoal/criador", "negócios/finanças"] : ["pequeno negócio/profissional liberal", "marca pessoal/criador"];
  const ids = [...new Set(nichos.flatMap((n) => ind.por_nicho[n] ?? []))];
  return ids.map((id) => ind.reels.find((r) => r.id === id)).filter((r): r is NonNullable<typeof r> => !!r).slice(0, 6).map((r) => ({ id: r.id, perfil: r.perfil, copiar: (r.copiar ?? []).slice(0, 2) }));
}

function pagina() {
  const secoes = videos().map((v, n) => {
    const p = ler<{ texto: string }>(path.join(dir(v.slug), "perfil.json"));
    const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
    const campos = PERGUNTAS.map(([k, q]) => `<fieldset><legend>${q}</legend>${["sim", "mais ou menos", "não"].map((o) => `<label><input type="radio" name="${n + 1}-${k}" value="${o}">${o}</label>`).join("")}</fieldset>`).join("");
    return `<section class="par" data-par="${n + 1}" data-slug="${v.slug}"><h2>Vídeo ${n + 1}</h2><p class="perfil"><b>Perfil de edição escolhido para este vídeo:</b> ${esc(p.texto)}</p>
<p class="perfil"><b>Virais do nicho que serviram de base (radar catalogo/modelos.json + referências da Prisma/Ocre):</b> ${viraisDeBase(v.slug).map((r) => esc(`${r.id} (${r.perfil}): ${r.copiar.join("; ")}`)).join(" | ")}</p>
<video controls playsinline preload="metadata" src="banca-imagens-7/V/${v.slug}/F.mp4"></video>
<details open><summary>Quadro de checagem das zonas (vermelho: caixa ampliada do rosto; azul: interface do Reels, topo 220 px, base 420 px, direita 120 px; verde: faixa da legenda)</summary><img src="${checagem(v.slug)}" alt="zonas" style="max-width:260px;border-radius:8px"></details>
${campos}<textarea placeholder="Comentário (o que faltou, o que mudaria)"></textarea></section>`;
  }).join("\n");
  const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Banca do vídeo 7</title>
<style>:root{--bg:#f7f5f1;--card:#fff;--tx:#1d1b18;--mut:#6b655c;--li:#e4dfd6;--ac:#1f7a5a}
@media (prefers-color-scheme:dark){:root:not([data-theme="light"]){--bg:#151412;--card:#1f1d1a;--tx:#ece8e1;--mut:#a39d93;--li:#34312c;--ac:#4cc79a}}
:root[data-theme="dark"]{--bg:#151412;--card:#1f1d1a;--tx:#ece8e1;--mut:#a39d93;--li:#34312c;--ac:#4cc79a}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--tx);font:16px/1.5 -apple-system,system-ui,sans-serif}main{max-width:760px;margin:0 auto;padding:24px 16px 100px}
.sub,.perfil{color:var(--mut)}.par{background:var(--card);border:1px solid var(--li);border-radius:14px;padding:16px;margin:16px 0}
video{width:100%;max-height:75vh;background:#000;border-radius:10px;margin:8px 0}
fieldset{border:0;padding:4px 0;margin:0}legend{font-weight:600}label{margin-right:16px}textarea{width:100%;min-height:60px;margin-top:8px;border:1px solid var(--li);border-radius:8px;background:transparent;color:var(--tx);padding:8px}
.barra{position:fixed;left:0;right:0;bottom:0;background:var(--card);border-top:1px solid var(--li);padding:10px;text-align:center}button{background:var(--ac);color:#fff;border:0;border-radius:10px;padding:10px 16px;font-size:15px}</style></head><body><main>
<h1>Banca do vídeo 7</h1><p class="sub">Uma versão só por vídeo, sem música e com a legenda de sempre. O motor montou um perfil de edição para cada vídeo a partir da marca e dos virais do nicho (o texto de cada um está abaixo do título).</p>
${secoes}
</main><div class="barra"><button id="b">Baixar respostas</button></div>
<script>document.getElementById('b').onclick=()=>{const out={gerado_em:new Date().toISOString(),videos:{}};document.querySelectorAll('.par').forEach(p=>{const r={slug:p.dataset.slug};p.querySelectorAll('input:checked').forEach(i=>r[i.name.split('-')[1]]=i.value);r.comentario=p.querySelector('textarea').value;out.videos[p.dataset.par]=r});const b=new Blob([JSON.stringify(out,null,2)],{type:'application/json'});const a=document.createElement('a');a.href=URL.createObjectURL(b);a.download='banca-video-7-respostas.json';a.click()};</script></body></html>`;
  const arq = path.join(DADOS, "data/qualidade/r22/banca-video-7.html");
  writeFileSync(arq, html);
  console.log(`Página em ${arq}`);
}

function medir() {
  const gastoDe = (slug: string) => Math.round(1e4 * ler<{ tarefa: string; dolares: number }[]>(path.join(DADOS, "data/qualidade/r22/gasto.json")).filter((g) => g.tarefa.startsWith("lente:r22:banca7") && g.tarefa.endsWith(slug)).reduce((s, g) => s + g.dolares, 0)) / 1e4;
  const linhas: unknown[] = [];
  for (const v of videos()) {
    const m = ler<{ duracao_s: number; imagens: number; elementos: number; pct_imagem_ou_elemento: number; rosto_coberto: unknown; trocas_por_min: number; maior_ausencia_ms?: number; pct_pessoa?: number }>(path.join(dir(v.slug), "medidas-F.json"));
    const t = existsSync(path.join(dir(v.slug), "tempos.json")) ? ler<Record<string, unknown>>(path.join(dir(v.slug), "tempos.json")) : {};
    const min = m.duracao_s / 60;
    linhas.push({ video: v.slug, duracao_s: m.duracao_s, apoios: m.imagens, apoios_por_min: Math.round((m.imagens / min) * 10) / 10, elementos: m.elementos, elementos_por_min: Math.round((m.elementos / min) * 10) / 10, pct_pessoa_na_tela: m.pct_pessoa ?? null, rosto_coberto: m.rosto_coberto, tempos: t, gasto_do_video_usd: gastoDe(v.slug) });
  }
  gravar(path.join(SAIDA, "medidas-banca7.json"), linhas);
  for (const l of linhas as { video: string; apoios_por_min: number; elementos_por_min: number; pct_pessoa_na_tela: number | null; rosto_coberto: unknown; gasto_do_video_usd: number }[]) console.log(`${l.video.slice(0, 26).padEnd(27)} apoios ${String(l.apoios_por_min).padStart(5)}/min  elementos ${String(l.elementos_por_min).padStart(5)}/min  pessoa na tela ${l.pct_pessoa_na_tela}%  rosto coberto ${JSON.stringify(l.rosto_coberto)}  US$ ${l.gasto_do_video_usd}`);
  console.log(`Gasto acumulado: US$ ${gastoTotal().toFixed(4)}.`);
}

const mapa: Record<string, () => unknown> = { perfil, ancoras, montar, elementos, rodar, auditar, pagina, medir };
const cmd = process.argv[2];
if (cmd === "tudo") void (async () => { await perfil(); await ancoras(); await montar(); rodar(); auditar(); pagina(); medir(); })().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
else if (!mapa[cmd]) console.log("Use: perfil | ancoras | montar | rodar | auditar | pagina | medir | tudo  [--so slug,slug]");
else void Promise.resolve(mapa[cmd]()).catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
