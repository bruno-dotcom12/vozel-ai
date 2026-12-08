// Rodada 22, banca 10 (notas do Bruno sobre a banca 8: auditoria de imagens genéricas, enumeração em itens numerados, alternar elemento e imagem, imagem com cara de vídeo; mantém da 9: IA 9/min, logos da web, coerência; antes, na 8: imagem ou elemento onde não cabe elemento livre, gancho pela análise do rosto, acervo/provas antes de IA): um braço só, os mesmos 5 vídeos, sem juiz. O motor se adapta à marca: perfil de edição por vídeo (contexto + virais do nicho), âncoras v2 (mais imagens,
// cena em inglês), imagens de IA sem rosto conferidas pela visão, elementos com conteúdo derivado da fala, caixa ampliada do rosto, área útil de 270 a 1440, formatação conferida, sem tela cheia de cor.
//   perfil | ancoras | montar | rodar | auditar | pagina | medir   (ou "tudo")   [--so slug,slug]
//   R22_DADOS=<repo principal> R22_FREIO=11.9 R22_MAX_IA=14 npx tsx --env-file=<repo principal>/.env.local --tsconfig tsconfig.json scripts/r22-banca-6.ts <comando>
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";

import { anotar, DADOS, gastoTotal, listaDeVideos } from "./r22-banca-cortes";
import { caixaDoRosto } from "../src/lib/video/layout-rosto";
import { duracaoFinalMs, MAX_GANCHO_MS, type EdicaoVideo, type Transcricao } from "../src/lib/video/contrato";
import { palavrasFinais, posicoesDaLegenda } from "../src/lib/video/legenda";
import { bandaDaLegenda } from "../src/lib/video/legenda-posicao";
import { filtrarFilmaveis, auditarImagem, type AuditoriaDeImagem, conferirSemRosto, consultasDasAncoras, elementoDaAncora, limpaCena, pedirAncoras, pedirImagensParaElementos, resolverImagens, type Ancora, type ItemDeAcervo } from "../src/lib/video/broll/ancoras";
import { BancoPixabay, buscarComOrcamento, type ClipeDeBanco, type FotoDeBanco } from "../src/lib/video/broll/banco-videos";
import { itensPorOrdinais, pedirConteudo, pedidosDoConteudo, semImagemParaEntidades } from "../src/lib/video/broll/conteudo";
import { alternarElementosEImagens, tempoEmpilhadoMs } from "../src/lib/video/broll/alternar";
import { elementoDeReserva } from "../src/lib/video/broll/ancoras";
import { comLogos } from "../src/lib/video/broll/entidades";
import { resolverLogos, type DependenciasDeLogo } from "../src/lib/video/broll/logos";
import { ajusteDoTexto } from "../src/lib/video/broll/elementos";
import { sobreposicoesComALegenda } from "../src/lib/video/broll/formatacao";
import { montarPerfil, resumirViraisDoNicho, textoDoPerfil, type ContextoDaMarca, type PerfilDeEdicao } from "../src/lib/video/broll/perfil-edicao";
import { planejarElementos } from "../src/lib/video/broll/planejador-elementos";
import { pedidoDeCenaSeguro, planoDeBroll } from "../src/lib/video/broll/plano";
import type { RostosNoFinal } from "../src/lib/video/rosto-quadros";
import { caminhoFfmpeg } from "../src/lib/video/transcricao";
import { provedorConfigurado } from "../src/lib/llm";
import { medirCusto } from "../src/lib/llm/medidor";

const ONDA1 = path.join(DADOS, "data/qualidade/r22/banca-cortes");
const BASE = path.join(DADOS, "data/qualidade/r22/banca-imagens-4"); // edicao-C (gancho), marca, rostos e gancho.json dos mesmos 5 vídeos
const SAIDA = path.join(DADOS, "data/qualidade/r22/banca-imagens-10");
const VIRAIS = path.join(DADOS, ".worktrees/r21-validacao/data/qualidade/r21/virais-haiku-v2");
const FREIO = Number(process.env.R22_FREIO ?? 11.9);
const MAX_IA_POR_MIN = Number(process.env.R22_MAX_IA_POR_MIN ?? 9); // banca 9 (decisão do Bruno): 9 imagens de IA por minuto, mantendo coerência geográfica e visão 'específica'
const ACERVO = path.join(DADOS, "data/qualidade/r22/acervo"); // <slug>/*.jpg|png (e legenda.json opcional {arquivo: descrição}): fotos do próprio founder
const BANCA7 = path.join(DADOS, "data/qualidade/r22/banca-imagens-8/V");
process.env.R22_REFAZER ??= "1"; // banca 10: o conteúdo ganha o tipo "item" e as receitas dos virais, e as âncoras exigem o substantivo exato: pede de novo ao modelo // (o nome fica: é a banca anterior, de onde vêm perfil, âncoras, conteúdo e imagens já feitas)
process.env.R22_LOGOS ??= "1"; // banca 9: logos ligadas (teste de 6 marcas passou: 6 de 6)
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
  const B6 = BANCA7;
  if (videos().every((v) => existsSync(path.join(B6, v.slug, "perfil.json")))) {
    for (const v of videos()) { mkdirSync(dir(v.slug), { recursive: true }); copyFileSync(path.join(B6, v.slug, "perfil.json"), path.join(dir(v.slug), "perfil.json")); console.log(`${v.slug.slice(0, 28).padEnd(29)} perfil da banca 7 reaproveitado`); }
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
    anotar(`lente:r22:banca10:perfil:${v.slug}`, llm?.nome ?? "regras", dolares);
    gravar(path.join(dir(v.slug), "perfil.json"), { contexto: ctx, virais, perfil: valor, texto: textoDoPerfil(valor) });
    console.log(`${v.slug.slice(0, 28).padEnd(29)} [${valor.origem}] ${textoDoPerfil(valor).slice(0, 230)} US$ ${dolares.toFixed(4)}`);
  }
}

// ---------------------------------------------------------------- 2) âncoras v2 e conteúdo dos elementos (o modelo escreve; o código confere contra a fala)
async function ancoras() {
  // as âncoras e o conteúdo da banca 7 servem (mesma fala, mesmas regras de conteúdo): copia, sem gastar; R22_REFAZER=1 pede de novo ao modelo
  if (!process.env.R22_REFAZER && videos().every((v) => existsSync(path.join(BANCA7, v.slug, "ancoras.json")) && existsSync(path.join(BANCA7, v.slug, "conteudo.json")))) {
    for (const v of videos()) { mkdirSync(dir(v.slug), { recursive: true }); for (const f of ["ancoras.json", "conteudo.json"]) copyFileSync(path.join(BANCA7, v.slug, f), path.join(dir(v.slug), f)); const c = path.join(BANCA7, v.slug, "ia-cache"); if (existsSync(c)) execFileSync("cp", ["-R", c, path.join(dir(v.slug), "ia-cache")]); console.log(`${v.slug.slice(0, 28).padEnd(29)} âncoras, conteúdo e imagens de IA já feitas da banca 7 reaproveitados`); }
    return;
  }
  const llm = provedorConfigurado("editor");
  if (!llm) throw new Error("Sem chave do modelo (ANTHROPIC_API_KEY).");
  for (const v of videos()) {
    freio(`âncoras de ${v.slug}`);
    const d = dadosDe(v.slug);
    const p = ler<{ perfil: PerfilDeEdicao; texto: string }>(path.join(dir(v.slug), "perfil.json"));
    const a = await medirCusto(() => pedirAncoras({ palavras: d.palavras, duracaoFinalMs: d.dur, fimGanchoMs: MAX_GANCHO_MS, imagens: true, perfil: p.texto, llm }));
    anotar(`lente:r22:banca10:ancoras:${v.slug}`, llm.nome, a.dolares);
    const c = await medirCusto(() => pedirConteudo({ palavras: d.palavras, duracaoFinalMs: d.dur, fimGanchoMs: MAX_GANCHO_MS, perfil: p.texto, llm }));
    anotar(`lente:r22:banca10:conteudo:${v.slug}`, llm.nome, c.dolares);
    if (!c.valor.conteudos.some((x) => x.tipo === "item")) c.valor.conteudos.push(...itensPorOrdinais(d.palavras)); // rede de segurança por código: "primeiro... segundo... terceiro..."
    c.valor.conteudos.sort((x, y) => d.palavras.findIndex((p) => p.indice === x.palavra_indice) - d.palavras.findIndex((p) => p.indice === y.palavra_indice));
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
async function imagemDeIaConferida(slug: string, a: Ancora, visao: ReturnType<typeof provedorConfigurado>, frase: string): Promise<{ ok: boolean; motivo: string; auditoria?: AuditoriaDeImagem }> {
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
      anotar(`lente:r22:banca10:cena:${slug}`, "gpt-image-2.5-flare", custoDoUso("gpt-image-2.5-flare", { input_tokens_details: { text_tokens: img.uso.entrada }, output_tokens: img.uso.saida }));
      mkdirSync(path.dirname(cache), { recursive: true });
      writeFileSync(cache, img.bytes);
      bytes = img.bytes;
    }
    const pequeno = await sharp(bytes).resize(512).jpeg({ quality: 80 }).toBuffer();
    const { valor, dolares } = await medirCusto(() => conferirSemRosto({ llm: visao, quadro: pequeno }));
    anotar(`lente:r22:banca10:visao-ia:${slug}`, visao?.nome ?? "haiku", dolares);
    if (valor.ok) {
      // banca 10: a auditoria de imagem genérica (a visão julga contra o substantivo exato da fala; nunca aprova sozinha)
      const aud = await medirCusto(() => auditarImagem({ llm: visao, quadro: pequeno, literal: a.literal, frase }));
      anotar(`lente:r22:banca10:auditoria-ia:${slug}`, visao?.nome ?? "haiku", aud.dolares);
      if (aud.valor.aprovada) return { ok: true, motivo: aud.valor.motivo, auditoria: aud.valor };
      if (tentativa === 1) return { ok: false, motivo: `genérica: ${aud.valor.motivo}`, auditoria: aud.valor };
      continue;
    }
    if (tentativa === 1) return { ok: false, motivo: `a visão viu rosto, texto ou símbolo nacional: ${valor.o_que_ve}` };
  }
  return { ok: false, motivo: "falhou" };
}

/** As dependências reais do resolvedor de logos: rede com tempo limite de 6 s, cache em catalogo/logos, visão barata (Haiku) e conversão para PNG pelo sharp. */
function depsDeLogo(visao: ReturnType<typeof provedorConfigurado>): DependenciasDeLogo {
  const pasta = path.join(process.cwd(), "catalogo/logos");
  return {
    buscar: async (url) => { const r = await fetch(url, { signal: AbortSignal.timeout(6000), headers: { "user-agent": "vozel-ai-logo-resolver/1.0" } }); return { status: r.status, contentType: r.headers.get("content-type") ?? "", bytes: Buffer.from(await r.arrayBuffer()) }; },
    lerCache: (slug) => { for (const [ext, mime] of [["svg", "image/svg+xml"], ["png", "image/png"]] as const) { const f = path.join(pasta, `${slug}.${ext}`); if (existsSync(f)) return { bytes: readFileSync(f), mime }; } return null; },
    gravarCache: (slug, bytes, mime) => { mkdirSync(pasta, { recursive: true }); writeFileSync(path.join(pasta, `${slug}.${mime === "image/svg+xml" ? "svg" : "png"}`), bytes); },
    visao,
    paraPng: async (bytes) => sharp(bytes, { density: 200 }).resize(256, 256, { fit: "contain", background: "#ffffff" }).flatten({ background: "#ffffff" }).png().toBuffer(),
  };
}
/** Com R22_LOGOS=1, a entidade ganha o logo achado na web (cadeia sem chave) e conferido pela visão; sem a variável, só o cache e o nome. Grava o relatório em logos.json. */
async function comLogosDaWeb(slug: string, pedidos: ReturnType<typeof pedidosDoConteudo>, visao: ReturnType<typeof provedorConfigurado>) {
  if (!process.env.R22_LOGOS) return comLogos(pedidos, [path.join(process.cwd(), "catalogo/logos"), path.join(ACERVO, slug, "logos")]);
  const r = await resolverLogos(pedidos, depsDeLogo(visao));
  gravar(path.join(dir(slug), "logos.json"), r.relatorio);
  for (const x of r.relatorio) console.log(`  logo ${x.nome}: ${x.fonte ?? "só o nome"} (${x.ms} ms) ${JSON.stringify(x.tentativas)}`);
  return r.pedidos;
}

/** O acervo do founder (fotos), da pasta data/qualidade/r22/acervo/<slug>; vazio se não houver. */
function acervoDe(slug: string): (ItemDeAcervo & { arquivo: string })[] {
  const pasta = path.join(ACERVO, slug);
  if (!existsSync(pasta)) return [];
  const leg = existsSync(path.join(pasta, "legenda.json")) ? ler<Record<string, string>>(path.join(pasta, "legenda.json")) : {};
  return (readdirSync(pasta)).filter((f) => /\.(jpe?g|png|webp)$/i.test(f)).map((f) => ({ id: `acervo:${f}`, arquivo: path.join(pasta, f), ...(leg[f] ? { descricao: leg[f] } : {}) }));
}

type ItemBusca = Awaited<ReturnType<typeof buscarComOrcamento>>["itens"][number];
type Estado = { escolhas: Awaited<ReturnType<typeof resolverImagens>>[number]["escolha"][]; resolvidas: Awaited<ReturnType<typeof resolverImagens>>; recusadasIa: { literal: string; motivo: string }[]; fotosWeb: { literal: string; pagina: string; autor: string; licenca: string }[]; acervoUsado: { literal: string; arquivo: string }[]; auditoria: { literal: string; via: string; aprovada: boolean; motivo: string; o_que_ve: string; frase: string }[]; reservas: ReturnType<typeof elementoDeReserva>[] };

/** Resolve as âncoras (acervo → clipes e fotos do repositório → IA conferida) e guarda cada foto no cache que a etapa de fontes lê. */
async function resolverEGuardar(v: { slug: string }, lista: Ancora[], ctx: { banco: BancoPixabay | null; visao: ReturnType<typeof provedorConfigurado>; pastaFrames: string; iaMax: number; clipes: ItemBusca[]; fala: string; palavrasDaFala: { indice: number; texto: string }[] }, rotulo: string): Promise<Estado> {
  const acervo = acervoDe(v.slug);
  const { valor: resolvidas, dolares } = await medirCusto(() =>
    resolverImagens(lista, {
      candidatos: (a) => ctx.clipes.filter((x) => x.frases.includes(a.palavra_indice)).map((x) => x.clipe), quadro: (c) => quadroDoClipe(c, ctx.pastaFrames), visao: ctx.visao, maxPorAncora: 5, exigirEspecifica: true, contextoDaFala: ctx.fala,
      fotos: async (a) => (ctx.banco && a.consulta ? ctx.banco.buscarFotos(a.consulta, { max: 8 }) : []), quadroDaFoto: (f) => quadroDaFoto(f, ctx.pastaFrames), maxFotos: 3,
      ...(acervo.length ? { acervo: async () => acervo, quadroDoAcervo: async (f: ItemDeAcervo) => sharp(readFileSync(acervo.find((x) => x.id === f.id)!.arquivo)).resize(512).jpeg({ quality: 80 }).toBuffer(), maxAcervo: 6 } : {}),
    }, { iaMax: ctx.iaMax }),
  );
  anotar(`lente:r22:banca10:visao-banco:${rotulo}:${v.slug}`, ctx.visao?.nome ?? "haiku", dolares);
  const escolhas: Estado["escolhas"] = [];
  const recusadasIa: Estado["recusadasIa"] = [];
  const fotosWeb: Estado["fotosWeb"] = [];
  const acervoUsado: Estado["acervoUsado"] = [];
  const auditoria: Estado["auditoria"] = [];
  const reservas: Estado["reservas"] = [];
  const fraseDe = (a: Ancora) => { const k = Math.max(0, ctx.palavrasDaFala.findIndex((p) => p.indice === a.palavra_indice)); return ctx.palavrasDaFala.slice(Math.max(0, k - 6), k + 10).map((p) => p.texto).join(" "); };
  const grava = async (pedido: string, bytes: Buffer) => {
    const cache = path.join(dir(v.slug), "ia-cache", `${createHash("sha256").update(pedidoDeCenaSeguro(pedido) ?? pedido).digest("hex").slice(0, 16)}.jpg`);
    mkdirSync(path.dirname(cache), { recursive: true });
    writeFileSync(cache, await sharp(bytes).resize(1024, 1536, { fit: "cover" }).jpeg({ quality: 88 }).toBuffer());
  };
  for (const r of resolvidas) {
    // o relatório: cada candidato do repositório que a visão recusou (e por quê) e o escolhido
    for (const vv of r.vistos) if (!(vv.mostra && vv.especifica)) auditoria.push({ literal: r.ancora.literal, via: "repositório", aprovada: false, motivo: vv.mostra ? "genérica: não é específica ao substantivo" : "não mostra o substantivo", o_que_ve: vv.o_que_ve, frase: fraseDe(r.ancora) });
    if (r.via === "banco" || r.via === "foto_web" || r.via === "acervo") { const vv = r.vistos[r.vistos.length - 1]; auditoria.push({ literal: r.ancora.literal, via: r.via, aprovada: true, motivo: "mostra e é específica (visão; a aprovação final é do Bruno)", o_que_ve: vv?.o_que_ve ?? "", frase: fraseDe(r.ancora) }); }
    if (r.via === "elemento" || r.via === "rosto") auditoria.push({ literal: r.ancora.literal, via: "sem imagem", aprovada: false, motivo: "nada específico achado: virou elemento tipográfico (ou só o rosto)", o_que_ve: "", frase: fraseDe(r.ancora) });
    if (!r.escolha) continue;
    if (r.via === "foto_web" && r.foto && r.escolha.fonte.tipo === "ia") {
      await grava(r.escolha.fonte.pedido, readFileSync(path.join(ctx.pastaFrames, `${r.foto.id.replace(/[^a-z0-9]/gi, "_")}.orig.jpg`)));
      fotosWeb.push({ literal: r.ancora.literal, pagina: r.foto.pagina, autor: r.foto.autor, licenca: r.foto.licenca });
    }
    if (r.via === "acervo" && r.acervoItem && r.escolha.fonte.tipo === "ia") {
      const arq = acervo.find((x) => x.id === r.acervoItem!.id)!.arquivo;
      await grava(r.escolha.fonte.pedido, readFileSync(arq));
      acervoUsado.push({ literal: r.ancora.literal, arquivo: path.basename(arq) });
    }
    if (r.via === "ia") {
      const c = await imagemDeIaConferida(v.slug, r.ancora, ctx.visao, fraseDe(r.ancora));
      auditoria.push({ literal: r.ancora.literal, via: "IA", aprovada: c.ok, motivo: c.motivo, o_que_ve: c.auditoria?.o_que_ve ?? "", frase: fraseDe(r.ancora) });
      if (!c.ok) { recusadasIa.push({ literal: r.ancora.literal, motivo: c.motivo }); const res = elementoDeReserva(r.ancora); if (res) reservas.push(res); continue; }
    }
    escolhas.push(r.escolha);
  }
  return { escolhas, resolvidas, recusadasIa, fotosWeb, acervoUsado, auditoria, reservas };
}

async function montar() {
  const banco = bancoPixabay();
  if (!banco) console.log("(sem PIXABAY_API_KEY: só acervo, imagem de IA e elementos)");
  const visao = provedorConfigurado("rapido", "conferir-imagem");
  const llm = provedorConfigurado("editor");
  for (const v of videos()) {
    freio(`montagem de ${v.slug}`);
    const d = dadosDe(v.slug);
    const conteudos = ler<{ conteudos: Parameters<typeof pedidosDoConteudo>[0] }>(path.join(dir(v.slug), "conteudo.json")).conteudos;
    const listaBruta = semImagemParaEntidades(ler<{ ancoras: Ancora[] }>(path.join(dir(v.slug), "ancoras.json")).ancoras, conteudos, d.palavras);
    const filmaveis = await medirCusto(() => filtrarFilmaveis({ llm: provedorConfigurado("rapido", "classificar"), ancoras: listaBruta, palavras: d.palavras }));
    anotar(`lente:r22:banca10:filmaveis:${v.slug}`, "haiku", filmaveis.dolares);
    const lista = filmaveis.valor.mantidas;
    const abstratas = filmaveis.valor.recusadas;
    const perfilTxt = existsSync(path.join(dir(v.slug), "perfil.json")) ? ler<{ texto: string }>(path.join(dir(v.slug), "perfil.json")).texto : undefined;
    for (const f of ["edicao-C.json", "marca.json", "rostos-final.json", "gancho.json"]) { mkdirSync(dir(v.slug), { recursive: true }); copyFileSync(path.join(BASE, v.slug, f), path.join(dir(v.slug), f)); }
    const min = d.dur / 60_000;
    const t0 = Date.now();
    const busca = banco ? await buscarComOrcamento(banco, consultasDasAncoras(lista), {}) : null;
    const buscaMs = Date.now() - t0;
    const clipes = busca?.itens ?? [];
    const pastaFrames = path.join(SAIDA, "comum", v.slug, "quadros");
    const iaMax = Math.ceil(min * MAX_IA_POR_MIN);
    const ctx = { banco, visao, pastaFrames, iaMax, clipes, fala: d.palavras.map((p) => p.texto).join(" "), palavrasDaFala: d.palavras };
    const e1 = await resolverEGuardar(v, lista, ctx, "1");
    const bandas = posicoesDaLegenda(d.e, d.t, d.rostos).map((b) => ({ ini_ms: b.ini_ms, fim_ms: b.fim_ms, ...bandaDaLegenda(b.pos) }));
    const pedidos = [...(await comLogosDaWeb(v.slug, pedidosDoConteudo(conteudos, d.palavras, { semPerguntas: true }), visao)), ...lista.map((a) => elementoDaAncora(a)).filter((p): p is NonNullable<typeof p> => !!p && p.modelo === "cartao")];
    // banca 10: os elementos são planejados SEM imagem por baixo (nada de elemento sobre imagem): entram quando a pessoa fala sozinha; depois a imagem espera o elemento acabar (alternar)
    const planejar = async (escolhas: Estado["escolhas"], reservas: Estado["reservas"]) => {
      const plano = await planoDeBroll({ palavras: d.palavras, estilo: "mesclado", duracaoFinalMs: d.dur, fimGanchoMs: MAX_GANCHO_MS, biblioteca: clipes.map((x) => x.item), cartoes: escolhas.filter((x): x is NonNullable<typeof x> => !!x), rostos: d.rostos }, null);
      const todos = [...pedidos, ...reservas.filter((r): r is NonNullable<typeof r> => !!r && !pedidos.some((p) => p.palavra_indice === r.palavra_indice))];
      const el = await planejarElementos({ palavras: d.palavras, duracaoFinalMs: d.dur, fimGanchoMs: MAX_GANCHO_MS, insercoes: [], rostos: d.rostos, marca: { cor: d.marca.cor, fonte: d.marca.fonte }, estilo: "vidro", llm: null, soAncoras: true, ancoras: todos, ...(d.gancho.entrega ? { entrega: d.gancho.entrega } : {}) });
      const alt = alternarElementosEImagens(plano.insercoes, el.elementos, { duracaoFinalMs: d.dur });
      return { plano: { ...plano, insercoes: alt.insercoes, descartadas: [...plano.descartadas, ...alt.descartadas.map((x) => ({ motivo: "apertado" as const, palavra_indice: x.palavra_indice }))] }, el, alt };
    };
    let escolhas = e1.escolhas;
    let { plano, el, alt } = await planejar(escolhas, e1.reservas);
    // Rodada 2 (Bruno: "ou coloca elemento ou coloca imagem"): cada elemento sem espaço livre ao lado do rosto ganha uma imagem NA PALAVRA dele (acervo → repositório → IA conferida), que o recebe por cima.
    const semEspaco = el.descartados.filter((x) => x.motivo === "sem_espaco_livre");
    let e2: Estado | null = null;
    if (semEspaco.length) {
      freio(`imagens dos elementos sem espaço de ${v.slug}`);
      const por = new Map(d.palavras.map((p) => [p.indice, p.texto]));
      const pedidosImg = [...new Map(semEspaco.map((x) => [x.palavra_indice, { palavra_indice: x.palavra_indice, literal: (por.get(x.palavra_indice) ?? "").replace(/[^\p{L}\p{N}]/gu, "") }])).values()].filter((x) => x.literal.length >= 3);
      const a2 = await medirCusto(() => pedirImagensParaElementos({ palavras: d.palavras, pedidos: pedidosImg, ...(perfilTxt ? { perfil: perfilTxt } : {}), llm }));
      anotar(`lente:r22:banca10:imagens-dos-elementos:${v.slug}`, llm?.nome ?? "sonnet", a2.dolares);
      const lista2 = a2.valor.ancoras.filter((a) => !lista.some((x) => x.palavra_indice === a.palavra_indice));
      const busca2 = banco ? await buscarComOrcamento(banco, consultasDasAncoras(lista2), {}) : null;
      const ctx2 = { ...ctx, iaMax: Math.max(0, iaMax - e1.resolvidas.filter((r) => r.via === "ia").length), clipes: busca2?.itens ?? [] };
      e2 = await resolverEGuardar(v, lista2, ctx2, "2");
      // as novas vão na frente: o elemento precisa delas
      escolhas = [...e2.escolhas, ...e1.escolhas];
      ({ plano, el, alt } = await planejar(escolhas, [...e1.reservas, ...e2.reservas]));
      gravar(path.join(dir(v.slug), "ancoras-dos-elementos.json"), { pedidos: pedidosImg, ancoras: lista2, recusadas: a2.valor.recusadas });
    }
    gravar(path.join(dir(v.slug), "auditoria-imagens.json"), { auditoria: [...abstratas.map((x) => ({ literal: x.literal, via: "antes de gerar", aprovada: false, motivo: x.motivo, o_que_ve: "" })), ...e1.auditoria, ...(e2?.auditoria ?? [])], alternar: { adiadas: alt.adiadas, cortadas: alt.cortadas, descartadas: alt.descartadas } });
    gravar(path.join(dir(v.slug), "resolvidas.json"), { rodada1: e1.resolvidas, rodada2: e2?.resolvidas ?? [], recusadasIa: [...e1.recusadasIa, ...(e2?.recusadasIa ?? [])], fotosWeb: [...e1.fotosWeb, ...(e2?.fotosWeb ?? [])], acervoUsado: [...e1.acervoUsado, ...(e2?.acervoUsado ?? [])] });
    gravar(path.join(dir(v.slug), "plano.json"), plano);
    gravar(path.join(dir(v.slug), "pixabay.json"), [...clipes.map((x) => x.clipe)]);
    gravar(path.join(dir(v.slug), "tempos-plano.json"), { busca_ms: buscaMs, busca: busca?.stats ?? null, ancoras: lista.length, clipes_achados: clipes.length });
    gravar(path.join(dir(v.slug), "elementos.json"), el);
    const via: Record<string, number> = {};
    for (const r of [...e1.resolvidas, ...(e2?.resolvidas ?? [])]) via[r.via] = (via[r.via] ?? 0) + 1;
    const mot: Record<string, number> = {};
    for (const x of el.descartados) mot[x.motivo.split(":")[0]] = (mot[x.motivo.split(":")[0]] ?? 0) + 1;
    const comb = (plano.insercoes.length + el.elementos.length) / min;
    console.log(`${v.slug.slice(0, 28).padEnd(29)} ${plano.insercoes.length} imagens + ${el.elementos.length} elementos = ${comb.toFixed(1)}/min combinados (resolvidas ${JSON.stringify(via)}; itens numerados ${el.elementos.filter((x) => x.elemento.modelo === "item").length}; imagens adiadas/cortadas/fora ${alt.adiadas}/${alt.cortadas}/${alt.descartadas.length}; empilhado ${tempoEmpilhadoMs(plano.insercoes, el.elementos)} ms; descartados ${JSON.stringify(mot)}) | busca ${(buscaMs / 1000).toFixed(1)} s`);
  }
  console.log(`Gasto acumulado: US$ ${gastoTotal().toFixed(4)}.`);
}

// ---------------------------------------------------------------- 3b) só os elementos de novo (sem custo): as regras do Bruno/Prisma mudam o conteúdo, não as imagens
async function elementos() {
  for (const v of videos()) {
    const d = dadosDe(v.slug);
    const listaBruta = ler<{ ancoras: Ancora[] }>(path.join(dir(v.slug), "ancoras.json")).ancoras;
    const conteudos = ler<{ conteudos: Parameters<typeof pedidosDoConteudo>[0] }>(path.join(dir(v.slug), "conteudo.json")).conteudos;
    const plano = ler<Awaited<ReturnType<typeof planoDeBroll>>>(path.join(dir(v.slug), "plano.json"));
    const min = d.dur / 60_000;
    const cartoes = listaBruta.map((a) => elementoDaAncora(a)).filter((p): p is NonNullable<typeof p> => !!p && p.modelo === "cartao");
    const pedidos = [...(await comLogosDaWeb(v.slug, pedidosDoConteudo(conteudos, d.palavras, { semPerguntas: true }), provedorConfigurado("rapido", "conferir-imagem"))), ...cartoes];
    // elementos primeiro (prioridade sobre o lugar); a legenda cede (legendaAss recebe os elementos) e a imagem entra depois
    const el = await planejarElementos({ palavras: d.palavras, duracaoFinalMs: d.dur, fimGanchoMs: MAX_GANCHO_MS, insercoes: [], rostos: d.rostos, marca: { cor: d.marca.cor, fonte: d.marca.fonte }, estilo: "vidro", llm: null, soAncoras: true, ancoras: pedidos, ...(d.gancho.entrega ? { entrega: d.gancho.entrega } : {}) });
    const alt = alternarElementosEImagens(plano.insercoes, el.elementos, { duracaoFinalMs: d.dur });
    gravar(path.join(dir(v.slug), "plano.json"), { ...plano, insercoes: alt.insercoes });
    gravar(path.join(dir(v.slug), "elementos.json"), el);
    const mot: Record<string, number> = {};
    for (const x of el.descartados) mot[x.motivo.split(":")[0]] = (mot[x.motivo.split(":")[0]] ?? 0) + 1;
    const tipos: Record<string, number> = {};
    for (const x of el.elementos) tipos[x.elemento.modelo] = (tipos[x.elemento.modelo] ?? 0) + 1;
    console.log(`${v.slug.slice(0, 28).padEnd(29)} ${alt.insercoes.length} imagens + ${el.elementos.length} elementos = ${((alt.insercoes.length + el.elementos.length) / min).toFixed(1)}/min ${JSON.stringify(tipos)} descartados ${JSON.stringify(mot)}`);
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
/** Verificação automática do render (Bruno: texto truncado e elemento sobre a legenda): cada elemento cabe inteiro e nenhum fica sobre a banda da legenda no tempo dela. */
function verificarElementos() {
  const linhas: unknown[] = [];
  for (const v of videos()) {
    const d = dadosDe(v.slug);
    const b = ler<{ elementos?: { ini_ms: number; fim_ms: number; rect: { x: number; y: number; w: number; h: number }; elemento: { modelo: string; texto?: string; itens?: string[] }; sobre_imagem?: boolean }[] }>(path.join(dir(v.slug), "broll.json"));
    const els = b.elementos ?? [];
    const bandas = posicoesDaLegenda(d.e, d.t, d.rostos, els).map((x) => ({ ini_ms: x.ini_ms, fim_ms: x.fim_ms, ...bandaDaLegenda(x.pos) }));
    const naoCabe = els.map((e, i) => ({ i, e })).filter(({ e }) => !ajusteDoTexto(e.elemento as Parameters<typeof ajusteDoTexto>[0]).cabe).map(({ i, e }) => ({ indice: i, modelo: e.elemento.modelo, texto: e.elemento.texto ?? e.elemento.itens?.join(" / ") }));
    const sobre = sobreposicoesComALegenda(els, bandas);
    linhas.push({ video: v.slug, elementos: els.length, texto_nao_cabe: naoCabe, sobre_a_legenda: sobre });
    console.log(`${v.slug.slice(0, 28).padEnd(29)} elementos ${els.length} | texto que não cabe: ${naoCabe.length} | sobre a legenda: ${sobre.length}`);
  }
  gravar(path.join(SAIDA, "auditoria", "verificacao-elementos.json"), linhas);
}

function auditar() {
  verificarElementos();
  const r = spawnSync("npx", ["tsx", "--tsconfig", "tsconfig.json", "scripts/r22-auditoria-banca5.ts"], { stdio: "inherit", env: { ...process.env, R22_DADOS: DADOS, R22_AUD_SAIDA: SAIDA, R22_AUD_BRACOS: "V" } });
  if (r.status !== 0) throw new Error(`auditoria falhou (código ${r.status}).`);
}

// ---------------------------------------------------------------- 6) página e medidas
const PERGUNTAS: [string, string][] = [
  ["imagens", "As imagens mostram o substantivo exato do que a pessoa fala (nada genérico), com cara de vídeo (movimento)?"],
  ["alternar", "Elemento e imagem se alternam (a imagem entra depois do elemento, nunca empilhados)?"],
  ["enumeracao", "Quando a pessoa enumera, aparecem itens numerados animados (01, 02, 03)?"],
  ["elementos", "Os elementos combinam com a fala e variam (palavra, lista, antes e depois, número, digitando)?"],
  ["animacao", "Os elementos se mexem de verdade (entram, se movem, saem)?"],
  ["gancho", "O gancho ficou acima do cabelo (ou abaixo do queixo), sem tapar o rosto, legível e bonito?"],
  ["preenchimento", "Onde não coube elemento, a imagem ou o elemento sobre a imagem ficou bom (nada desconexo)?"],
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
  return `banca-imagens-10/checagem/${slug}.jpg`;
}

/** Os virais do índice (referencias/indice-virais.json) que serviram de base para a marca: por nicho do vídeo, com a receita e o que copiar. */
function viraisDeBase(slug: string): { id: string; perfil: string; copiar: string[]; momentos: number; entidades: string }[] {
  const arq = path.join(DADOS, "data/qualidade/r22/referencias/indice-virais.json");
  if (!existsSync(arq)) return [];
  const ind = ler<{ por_nicho: Record<string, string[]>; reels: { id: string; perfil: string; copiar?: string[]; momentos?: number; entidades?: string }[] }>(arq);
  const nichos = slug.startsWith("bruno-") ? ["tecnologia/IA", "marca pessoal/criador", "negócios/finanças"] : ["pequeno negócio/profissional liberal", "marca pessoal/criador"];
  const ids = [...new Set(nichos.flatMap((n) => ind.por_nicho[n] ?? []))];
  return ids.map((id) => ind.reels.find((r) => r.id === id)).filter((r): r is NonNullable<typeof r> => !!r).slice(0, 6).map((r) => ({ id: r.id, perfil: r.perfil, copiar: (r.copiar ?? []).slice(0, 2), momentos: r.momentos ?? 0, entidades: (r.entidades ?? "").slice(0, 120) }));
}

function logosDoVideo(slug: string): string {
  const f = path.join(dir(slug), "logos.json");
  if (!existsSync(f)) return "nenhuma entidade com logo resolvida neste vídeo";
  const l = ler<{ nome: string; fonte: string | null }[]>(f);
  return l.length ? l.map((x) => `${x.nome}: ${x.fonte ?? "só o nome escrito"}`).join("; ") : "nenhuma entidade citada";
}

/** Quais momentos dos virais (analise-momentos-virais.md / referencias/momentos/*.json) servem de receita para os tipos de elemento DESTE vídeo: até 2 por tipo, com id, tempo e texto exato. */
const TIPO_DE_MOMENTO: Record<string, RegExp> = { palavra_chave: /palavra de ênfase|palavra/i, item: /item numerado/i, entidade: /logo|print de (site|software)|recorte/i, riscado: /riscado/i, busca: /UI digitada/i, numero_sobe: /contador|número|gráfico/i, antes_depois: /rótulo|cartão/i, icone: /ilustrad|logo animado/i, lista: /item numerado|rótulo/i };
function momentosCitados(slug: string): string {
  const pasta = path.join(DADOS, "data/qualidade/r22/referencias/momentos");
  if (!existsSync(pasta)) return "—";
  const b = existsSync(path.join(dir(slug), "broll.json")) ? ler<{ elementos?: { elemento: { modelo: string } }[] }>(path.join(dir(slug), "broll.json")) : { elementos: [] };
  const usados = [...new Set((b.elementos ?? []).map((e) => e.elemento.modelo))];
  const todos = readdirSync(pasta).filter((f) => f.endsWith(".json")).map((f) => ler<{ id: string; momentos: { t: number; tipo: string; texto?: string; anim?: string; atraso?: number }[] }>(path.join(pasta, f)));
  const out: string[] = [];
  for (const m of usados) {
    const re = TIPO_DE_MOMENTO[m];
    if (!re) continue;
    const achados = todos.flatMap((r) => r.momentos.filter((x) => re.test(x.tipo)).map((x) => `${r.id}@${x.t}s "${(x.texto ?? "").slice(0, 28)}"${x.anim ? ` (${x.anim.slice(0, 40)})` : ""}`)).slice(0, 2);
    if (achados.length) out.push(`${m} ← ${achados.join("; ")}`);
  }
  return out.join(" | ") || "—";
}

function auditoriaDoVideo(slug: string): string {
  const f = path.join(dir(slug), "auditoria-imagens.json");
  if (!existsSync(f)) return "";
  const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
  const a = ler<{ auditoria: { literal: string; via: string; aprovada: boolean; motivo: string; o_que_ve: string }[] }>(f).auditoria;
  const recusadas = a.filter((x) => !x.aprovada);
  const linhas = a.map((x) => `<tr style="${x.aprovada ? "" : "color:#b3261e"}"><td>${esc(x.literal)}</td><td>${esc(x.via)}</td><td>${x.aprovada ? "aprovada pela visão" : "RECUSADA"}</td><td>${esc(x.motivo)}${x.o_que_ve ? ` — viu: ${esc(x.o_que_ve)}` : ""}</td></tr>`).join("");
  return `<details><summary>Auditoria de imagens genéricas: ${a.length} julgadas, ${recusadas.length} recusadas (a visão não aprova sozinha: a aprovação é sua)</summary><table style="font-size:13px;border-collapse:collapse;width:100%"><tr><th>palavra</th><th>origem</th><th>veredito</th><th>motivo</th></tr>${linhas}</table></details>`;
}

function pagina() {
  const secoes = videos().map((v, n) => {
    const p = ler<{ texto: string }>(path.join(dir(v.slug), "perfil.json"));
    const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
    const campos = PERGUNTAS.map(([k, q]) => `<fieldset><legend>${q}</legend>${["sim", "mais ou menos", "não"].map((o) => `<label><input type="radio" name="${n + 1}-${k}" value="${o}">${o}</label>`).join("")}</fieldset>`).join("");
    return `<section class="par" data-par="${n + 1}" data-slug="${v.slug}"><h2>Vídeo ${n + 1}</h2><p class="perfil"><b>Perfil de edição escolhido para este vídeo:</b> ${esc(p.texto)}</p>
${auditoriaDoVideo(v.slug)}
<p class="perfil"><b>Momentos dos virais usados como receita (tipo de trecho → Reel@segundo "texto"):</b> ${esc(momentosCitados(v.slug))}</p>
<p class="perfil"><b>Logos achadas pelo motor (Simple Icons, Wikidata/Commons, favicon; conferidas pela visão):</b> ${esc(logosDoVideo(v.slug))}</p>
<p class="perfil"><b>Virais do nicho que serviram de base (radar catalogo/modelos.json + referências da Prisma/Ocre):</b> ${viraisDeBase(v.slug).map((r) => esc(`${r.id} (${r.perfil}; ${r.momentos} momentos lidos em analise-momentos-virais.md; entidades: ${r.entidades}): ${r.copiar.join("; ")}`)).join(" | ")}</p>
<video controls playsinline preload="metadata" src="banca-imagens-10/V/${v.slug}/F.mp4"></video>
<details open><summary>Quadro de checagem das zonas (vermelho: caixa ampliada do rosto; azul: interface do Reels, topo 220 px, base 420 px, direita 120 px; verde: faixa da legenda)</summary><img src="${checagem(v.slug)}" alt="zonas" style="max-width:260px;border-radius:8px"></details>
${campos}<textarea placeholder="Comentário (o que faltou, o que mudaria)"></textarea></section>`;
  }).join("\n");
  const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Banca do vídeo 10</title>
<style>:root{--bg:#f7f5f1;--card:#fff;--tx:#1d1b18;--mut:#6b655c;--li:#e4dfd6;--ac:#1f7a5a}
@media (prefers-color-scheme:dark){:root:not([data-theme="light"]){--bg:#151412;--card:#1f1d1a;--tx:#ece8e1;--mut:#a39d93;--li:#34312c;--ac:#4cc79a}}
:root[data-theme="dark"]{--bg:#151412;--card:#1f1d1a;--tx:#ece8e1;--mut:#a39d93;--li:#34312c;--ac:#4cc79a}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--tx);font:16px/1.5 -apple-system,system-ui,sans-serif}main{max-width:760px;margin:0 auto;padding:24px 16px 100px}
.sub,.perfil{color:var(--mut)}.par{background:var(--card);border:1px solid var(--li);border-radius:14px;padding:16px;margin:16px 0}
video{width:100%;max-height:75vh;background:#000;border-radius:10px;margin:8px 0}
fieldset{border:0;padding:4px 0;margin:0}legend{font-weight:600}label{margin-right:16px}textarea{width:100%;min-height:60px;margin-top:8px;border:1px solid var(--li);border-radius:8px;background:transparent;color:var(--tx);padding:8px}
.barra{position:fixed;left:0;right:0;bottom:0;background:var(--card);border-top:1px solid var(--li);padding:10px;text-align:center}button{background:var(--ac);color:#fff;border:0;border-radius:10px;padding:10px 16px;font-size:15px}</style></head><body><main>
<h1>Banca do vídeo 10</h1><p class="sub">Uma versão só por vídeo, sem música e com a legenda de sempre. <b>Limites honestos desta banca (banca 10):</b> não há logos lícitos (a pasta catalogo/logos está vazia, então a entidade aparece só como NOME em destaque); não há acervo do founder (as imagens vêm da Pixabay e da IA); o gancho de estética continua sem espaço acima do cabelo; as logos vêm da web (uso editorial, direitos a decidir) e a do Globoplay é um favicon pequeno; o timing depende da transcrição (±0,1 a 0,2 s). O motor montou um perfil de edição para cada vídeo a partir da marca e dos virais do nicho (o texto de cada um está abaixo do título).</p>
${secoes}
</main><div class="barra"><button id="b">Baixar respostas</button></div>
<script>document.getElementById('b').onclick=()=>{const out={gerado_em:new Date().toISOString(),videos:{}};document.querySelectorAll('.par').forEach(p=>{const r={slug:p.dataset.slug};p.querySelectorAll('input:checked').forEach(i=>r[i.name.split('-')[1]]=i.value);r.comentario=p.querySelector('textarea').value;out.videos[p.dataset.par]=r});const b=new Blob([JSON.stringify(out,null,2)],{type:'application/json'});const a=document.createElement('a');a.href=URL.createObjectURL(b);a.download='banca-video-10-respostas.json';a.click()};</script></body></html>`;
  const arq = path.join(DADOS, "data/qualidade/r22/banca-video-10.html");
  writeFileSync(arq, html);
  console.log(`Página em ${arq}`);
}

function medir() {
  const gastoDe = (slug: string) => Math.round(1e4 * ler<{ tarefa: string; dolares: number }[]>(path.join(DADOS, "data/qualidade/r22/gasto.json")).filter((g) => g.tarefa.startsWith("lente:r22:banca10") && g.tarefa.endsWith(slug)).reduce((s, g) => s + g.dolares, 0)) / 1e4;
  const linhas: unknown[] = [];
  for (const v of videos()) {
    const m = ler<{ duracao_s: number; imagens: number; elementos: number; pct_imagem_ou_elemento: number; rosto_coberto: unknown; trocas_por_min: number; maior_ausencia_ms?: number; pct_pessoa?: number }>(path.join(dir(v.slug), "medidas-F.json"));
    const t = existsSync(path.join(dir(v.slug), "tempos.json")) ? ler<Record<string, unknown>>(path.join(dir(v.slug), "tempos.json")) : {};
    const min = m.duracao_s / 60;
    linhas.push({ video: v.slug, duracao_s: m.duracao_s, apoios: m.imagens, apoios_por_min: Math.round((m.imagens / min) * 10) / 10, combinados_por_min: Math.round(((m.imagens + m.elementos) / min) * 10) / 10, elementos: m.elementos, elementos_por_min: Math.round((m.elementos / min) * 10) / 10, pct_pessoa_na_tela: m.pct_pessoa ?? null, rosto_coberto: m.rosto_coberto, tempos: t, gasto_do_video_usd: gastoDe(v.slug) });
  }
  gravar(path.join(SAIDA, "medidas-banca10.json"), linhas);
  for (const l of linhas as { video: string; apoios_por_min: number; elementos_por_min: number; pct_pessoa_na_tela: number | null; rosto_coberto: unknown; gasto_do_video_usd: number }[]) console.log(`${l.video.slice(0, 26).padEnd(27)} apoios ${String(l.apoios_por_min).padStart(5)}/min  elementos ${String(l.elementos_por_min).padStart(5)}/min  combinados ${String((l as unknown as { combinados_por_min: number }).combinados_por_min).padStart(5)}/min  pessoa na tela ${l.pct_pessoa_na_tela}%  rosto coberto ${JSON.stringify(l.rosto_coberto)}  US$ ${l.gasto_do_video_usd}`);
  console.log(`Gasto acumulado: US$ ${gastoTotal().toFixed(4)}.`);
}

const mapa: Record<string, () => unknown> = { perfil, ancoras, montar, elementos, rodar, auditar, pagina, medir };
const cmd = process.argv[2];
if (cmd === "tudo") void (async () => { await perfil(); await ancoras(); await montar(); rodar(); auditar(); pagina(); medir(); })().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
else if (!mapa[cmd]) console.log("Use: perfil | ancoras | montar | rodar | auditar | pagina | medir | tudo  [--so slug,slug]");
else void Promise.resolve(mapa[cmd]()).catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
