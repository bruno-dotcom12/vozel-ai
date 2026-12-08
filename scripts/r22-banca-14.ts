// Rodada 22, banca 10 (notas do Bruno sobre a banca 8: auditoria de imagens genéricas, enumeração em itens numerados, alternar elemento e imagem, imagem com cara de vídeo; mantém da 9: IA 9/min, logos da web, coerência; antes, na 8: imagem ou elemento onde não cabe elemento livre, gancho pela análise do rosto, acervo/provas antes de IA): um braço só, os mesmos 5 vídeos, sem juiz. O motor se adapta à marca: perfil de edição por vídeo (contexto + virais do nicho), âncoras v2 (mais imagens,
// cena em inglês), imagens de IA sem rosto conferidas pela visão, elementos com conteúdo derivado da fala, caixa ampliada do rosto, área útil de 270 a 1440, formatação conferida, sem tela cheia de cor.
//   perfil | ancoras | montar | rodar | auditar | pagina | medir   (ou "tudo")   [--so slug,slug]
//   R22_DADOS=<repo principal> R22_FREIO=11.9 R22_MAX_IA=14 npx tsx --env-file=<repo principal>/.env.local --tsconfig tsconfig.json scripts/r22-banca-6.ts <comando>
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";

import { anotar, DADOS, gastoTotal, listaDeVideos } from "./r22-banca-cortes";
import { caixaDoRosto, caixaJusta, partesSagradas } from "../src/lib/video/layout-rosto";
import { duracaoFinalMs, MAX_GANCHO_MS, trechosFinais, type EdicaoVideo, type Transcricao } from "../src/lib/video/contrato";
import { palavrasFinais, posicaoDoGanchoDaEdicao, posicoesDaLegenda } from "../src/lib/video/legenda";
import { bandaDaLegenda } from "../src/lib/video/legenda-posicao";
import { filtrarFilmaveis, auditarImagem, type AuditoriaDeImagem, conferirSemRosto, acharTrecho, consultasDasAncoras, elementoDaAncora, limpaCena, pedirAncoras, pedirImagensParaElementos, resolverImagens, type Ancora, type ItemDeAcervo } from "../src/lib/video/broll/ancoras";
import { BancoPixabay, buscarComOrcamento, type ClipeDeBanco, type FotoDeBanco } from "../src/lib/video/broll/banco-videos";
import { itensPorOrdinais, pedirConteudo, pedidosDoConteudo, semImagemParaEntidades } from "../src/lib/video/broll/conteudo";
import { alternarElementosEImagens, tempoEmpilhadoMs } from "../src/lib/video/broll/alternar";
import { elementoDeReserva } from "../src/lib/video/broll/ancoras";
import { comLogos } from "../src/lib/video/broll/entidades";
import { resolverLogos, type DependenciasDeLogo } from "../src/lib/video/broll/logos";
import { ajusteDoTexto, ICONES, iconeComoImagem, type Icone } from "../src/lib/video/broll/elementos";
import { abrirRostos } from "../src/lib/video/enquadre";
import { resolverPessoa } from "../src/lib/video/broll/pessoas";
import { exigirGateLiberado } from "./r22-gate-roteiro";
import { ENTRADA_DA_LEGENDA, POSICAO_DA_RECEITA } from "../src/lib/video/legenda-entrada";
import { cotaDeImagens } from "../src/lib/video/broll/delta-imagens";
import { conferirFormatacao, sobreposicoesComALegenda } from "../src/lib/video/broll/formatacao";
import { tamanhoDoElemento } from "../src/lib/video/broll/elementos";
import { montarPerfil, resumirViraisDoNicho, textoDoPerfil, type ContextoDaMarca, type PerfilDeEdicao } from "../src/lib/video/broll/perfil-edicao";
import { DURACAO_DO_ELEMENTO, planejarElementos, type PedidoDeElemento } from "../src/lib/video/broll/planejador-elementos";
import { pedidoDeCenaSeguro, planoDeBroll } from "../src/lib/video/broll/plano";
import type { RostosNoFinal } from "../src/lib/video/rosto-quadros";
import { caminhoFfmpeg } from "../src/lib/video/transcricao";
import { provedorConfigurado } from "../src/lib/llm";
import { extrairJson } from "../src/lib/engine/schema";
import { lerContextoDaLegenda, promptDoContextoDaLegenda } from "../src/lib/video/legenda-contexto";
import { camposDaReceita, escolherReceitaDeLegenda, receitaDeLegenda, visualDaReceita, type EscolhaDeLegenda } from "../src/lib/video/legenda-catalogo";
import { promptDoMapaDeItens, lerMapaDeItens, instantesDeCapa, completarComCapas, corrigirPelaCapa, soConfirmadosPelaCapa, type CapaLida } from "../src/lib/video/broll/lista-falada";
import { elementoVazio } from "../src/lib/video/broll/elementos";
import { ligadoAoFalante, setaDoCartaoAoRosto } from "../src/lib/video/broll/seta-ligada";
import { vagasDeCobertura } from "../src/lib/video/cobertura-alvo";
import { FRASE_DO_CARTAO, notaDaVaga, pedidoDeCartaoDaVaga } from "../src/lib/video/vagas-cheias";
import { escalasPorForca, rmsDasPalavras } from "../src/lib/video/forca-palavra";
import { ehLigacao } from "../src/lib/video/legenda-catalogo";
import { rostosNoIntervalo } from "../src/lib/video/rosto-quadros";
import { decidirTextoEmbutido, lerQuadro, PROMPT_TEXTO_EMBUTIDO, type LeituraDoQuadro, type TextoEmbutido } from "../src/lib/video/texto-embutido";
import { funilDasImagens } from "../src/lib/video/broll/funil-imagens";
import { simboloEhLiteral } from "../src/lib/video/broll/simbolo-literal";
import { planoDeJumpCuts, zoomDosRostos } from "../src/lib/video/jump-cuts";
import { avisarSemOcr, lerPastaComOcr, motorDeOcr } from "../src/lib/video/broll/ocr-local";
import { temMarcaDagua, type CaixaDeTexto } from "../src/lib/video/broll/marca-dagua";
import { fotosDoCommons, creditoDaFoto } from "../src/lib/video/broll/commons-fotos";
import { corrigirEnumeracao, type ItemDaEnumeracao } from "../src/lib/video/broll/enumeracao";
import { iconeDaPalavra, escolherReceita, NOME_DA_RECEITA, type ItemDaLista, type NumeroDaReceita } from "../src/lib/video/broll/receitas-lista";
import { medirCusto } from "../src/lib/llm/medidor";

const ONDA1 = path.join(DADOS, "data/qualidade/r22/banca-cortes");
const BASE = path.join(DADOS, "data/qualidade/r22/banca-imagens-4"); // edicao-C (gancho), marca, rostos e gancho.json dos mesmos 5 vídeos
const SAIDA = path.join(DADOS, "data/qualidade/r22/banca-imagens-14");
const VIRAIS = path.join(DADOS, ".worktrees/r21-validacao/data/qualidade/r21/virais-haiku-v2");
const FREIO = Number(process.env.R22_FREIO ?? 19.9);
const AVISO_DA_BANCA = Number(process.env.R22_AVISO ?? 4.0); // Maestro: avisar antes de passar de ~1,6 de gasto da banca
const MAX_IA_POR_MIN = Number(process.env.R22_MAX_IA_POR_MIN ?? 9); // banca 9 (decisão do Bruno): 9 imagens de IA por minuto, mantendo coerência geográfica e visão 'específica'
const ACERVO = path.join(DADOS, "data/qualidade/r22/acervo"); // <slug>/*.jpg|png (e legenda.json opcional {arquivo: descrição}): fotos do próprio founder
const BANCA7 = path.join(DADOS, "data/qualidade/r22/banca-imagens-8/V");
 // banca 10: o conteúdo ganha o tipo "item" e as receitas dos virais, e as âncoras exigem o substantivo exato: pede de novo ao modelo // (o nome fica: é a banca anterior, de onde vêm perfil, âncoras, conteúdo e imagens já feitas)
process.env.R22_LOGOS ??= "1"; // banca 9: logos ligadas (teste de 6 marcas passou: 6 de 6)
/** O vídeo INÉDITO (prova de generalização): nenhum ajuste, nenhuma regra por caso; o mesmo pipeline dos outros. */
const INEDITO = "ia-dev-gabcodes-18115345174800580";
const INEDITO_CRU = "bruno-img2708"; // talking head CRU (IMG_2708.MOV, 16 s), o inédito mais representativo: nenhum ajuste
const SLUGS = process.env.R22_SLUGS ? process.env.R22_SLUGS.split(",") : ["estetica-draerickamarinho-18112319633013873", "bruno-img2613", "bruno-8b50", "pets-dantedogworks-18117429812013598", "bruno-img2614", INEDITO, INEDITO_CRU];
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
    anotar(`lente:r22:banca14:perfil:${v.slug}`, llm?.nome ?? "regras", dolares);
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
    anotar(`lente:r22:banca14:ancoras:${v.slug}`, llm.nome, a.dolares);
    const c = await medirCusto(() => pedirConteudo({ palavras: d.palavras, duracaoFinalMs: d.dur, fimGanchoMs: MAX_GANCHO_MS, perfil: p.texto, llm }));
    anotar(`lente:r22:banca14:conteudo:${v.slug}`, llm.nome, c.dolares);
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


/** Banca 14 (Bruno): marca d'água, @ ou crédito escrito na imagem de origem derruba a imagem (OCR local do macOS, em cache ao lado do JPEG). Sem o binário, passa. */
function imagemComTexto(jpg: string): { tem: boolean; texto: string } {
  const cache = jpg.replace(/\.jpg$/, ".ocr.json");
  if (existsSync(cache)) return ler<{ tem: boolean; texto: string }>(cache);
  const bin = path.join(DADOS, "scripts/r22/analisador-virais/ocr");
  if (!motorDeOcr(bin)) { avisarSemOcr("detecção de marca d'água/crédito nas imagens"); return { tem: false, texto: "" }; }
  const tmp = path.join(path.dirname(jpg), `_ocr_${path.basename(jpg, ".jpg")}`);
  try {
    mkdirSync(tmp, { recursive: true });
    execFileSync(caminhoFfmpeg(), ["-y", "-loglevel", "error", "-i", jpg, "-vf", "scale=1080:-2", "-q:v", "3", path.join(tmp, "q.jpg")]);
    const out = lerPastaComOcr(tmp, bin) ?? {};
    const r = temMarcaDagua(Object.values(out).flat());
    gravar(cache, r);
    return r;
  } catch { return { tem: false, texto: "" }; } finally { try { rmSync(tmp, { recursive: true, force: true }); } catch { /* */ } }
}

// ---------------------------------------------------------------- 3) montar: busca, visão, imagens de IA conferidas, plano e elementos
async function quadroDoClipe(c: ClipeDeBanco, pasta: string): Promise<Buffer | null> {
  const id = c.id.replace(/[^a-z0-9]/gi, "_");
  const jpg = path.join(pasta, `${id}.jpg`);
  if (existsSync(jpg)) return imagemComTexto(jpg).tem ? null : readFileSync(jpg);
  if (!/^https:\/\/cdn\.pixabay\.com\//.test(c.url_arquivo)) return null;
  const mp4 = path.join(pasta, `${id}.mp4`);
  if (!existsSync(mp4)) {
    const r = await fetch(c.url_arquivo, { signal: AbortSignal.timeout(25_000) });
    if (!r.ok) return null;
    mkdirSync(pasta, { recursive: true });
    writeFileSync(mp4, Buffer.from(await r.arrayBuffer()));
  }
  execFileSync(caminhoFfmpeg(), ["-y", "-loglevel", "error", "-ss", String(Math.max(0.2, c.duracao_s * 0.4)), "-i", mp4, "-frames:v", "1", "-vf", "scale=512:-2", "-q:v", "4", jpg]);
  return imagemComTexto(jpg).tem ? null : readFileSync(jpg);
}

/** A foto do repositório (CDN da Pixabay), em JPEG pequeno para a visão; guarda o original ao lado. */
async function quadroDaFoto(f: FotoDeBanco, pasta: string): Promise<Buffer | null> {
  const id = f.id.replace(/[^a-z0-9]/gi, "_");
  const orig = path.join(pasta, `${id}.orig.jpg`);
  if (!existsSync(orig)) {
    if (!/^https:\/\/((cdn\.)?pixabay\.com|upload\.wikimedia\.org)\//.test(f.url)) return null;
    const r = await fetch(f.url, { signal: AbortSignal.timeout(25_000), headers: { "user-agent": "vozel-ai-banca/1.0 (https://vozel.ai)" } });
    if (!r.ok) return null;
    mkdirSync(pasta, { recursive: true });
    writeFileSync(orig, Buffer.from(await r.arrayBuffer()));
  }
  const peq = path.join(pasta, `${id}.jpg`);
  if (!existsSync(peq)) writeFileSync(peq, await sharp(readFileSync(orig)).resize(1080, null, { withoutEnlargement: true }).jpeg({ quality: 85 }).toBuffer());
  if (imagemComTexto(peq).tem) return null; // marca d'água / crédito / @ na foto: descartada (decisão do Bruno)
  return sharp(readFileSync(orig)).resize(512).jpeg({ quality: 80 }).toBuffer();
}

/** A imagem de IA do pedido, conferida pela visão (mostra o literal, sem rosto); uma segunda tentativa se não passar. Guarda no cache que a etapa de fontes lê. */
async function imagemDeIaConferida(slug: string, a: Ancora, visao: ReturnType<typeof provedorConfigurado>, frase: string): Promise<{ ok: boolean; motivo: string; auditoria?: AuditoriaDeImagem }> {
  const { gerarImagemOpenAI } = await import("../src/lib/imagem/openai");
  const { custoDoUso } = await import("../src/lib/rosto/provedor");
  const chave = process.env.OPENAI_API_KEY;
  if (!chave) return { ok: false, motivo: "sem OPENAI_API_KEY" };
  let descricao = limpaCena(a.cena ?? a.consulta!);
  // banca 14: cena que pede pessoa de frente não é recusada: o modelo a reescreve com objetos, mãos, costas ou o lugar (regra geral, a mesma da banca 12)
  if (!pedidoDeCenaSeguro(descricao)) {
    const nova = await reescreverSemPessoa(provedorConfigurado("rapido"), descricao, a.literal, slug);
    if (nova && pedidoDeCenaSeguro(nova)) descricao = nova;
  }
  // banca 14: até 3 tentativas, e a nova cena corrige o MOTIVO da recusa anterior (regra geral; o juiz não afrouxa): texto/símbolo -> telas apagadas e superfícies lisas; rosto -> só objetos; genérica -> o objeto exato em close
  let correcao = "";
  for (let tentativa = 0; tentativa < 3; tentativa++) {
    const pedido = pedidoDeCenaSeguro(tentativa === 0 ? descricao : `${descricao}, ${correcao}`);
    if (!pedido) return { ok: false, motivo: "pedido com pessoa" };
    const cache = path.join(dir(slug), "ia-cache", `${createHash("sha256").update(pedido).digest("hex").slice(0, 16)}.jpg`);
    freio(`imagem de IA de ${slug}`);
    let bytes: Buffer;
    if (existsSync(cache)) bytes = readFileSync(cache);
    else {
      const img = await gerarImagemOpenAI(pedido, { chave, modelo: "gpt-image-2.5-flare", qualidade: "medium", tamanho: "1024x1536", timeoutMs: 120_000 });
      anotar(`lente:r22:banca14:cena:${slug}`, "gpt-image-2.5-flare", custoDoUso("gpt-image-2.5-flare", { input_tokens_details: { text_tokens: img.uso.entrada }, output_tokens: img.uso.saida }));
      mkdirSync(path.dirname(cache), { recursive: true });
      writeFileSync(cache, img.bytes);
      bytes = img.bytes;
    }
    const pequeno = await sharp(bytes).resize(512).jpeg({ quality: 80 }).toBuffer();
    const { valor, dolares } = await medirCusto(() => conferirSemRosto({ llm: visao, quadro: pequeno }));
    anotar(`lente:r22:banca14:visao-ia:${slug}`, visao?.nome ?? "haiku", dolares);
    if (valor.ok) {
      // banca 10: a auditoria de imagem genérica (a visão julga contra o substantivo exato da fala; nunca aprova sozinha)
      const aud = await medirCusto(() => auditarImagem({ llm: visao, quadro: pequeno, literal: a.literal, frase }));
      anotar(`lente:r22:banca14:auditoria-ia:${slug}`, visao?.nome ?? "haiku", aud.dolares);
      if (aud.valor.aprovada) return { ok: true, motivo: aud.valor.motivo, auditoria: aud.valor };
      // decisão do Bruno (banca 12): no degrau da IA LITERAL o juiz de "genérica" não recusa mais; basta MOSTRAR o substantivo (e passar rosto/texto/símbolo nacional, já conferidos acima). Pixabay e prints seguem estritos.
      if (aud.valor.mostra) return { ok: true, motivo: `IA literal aceita (juiz de genérica relaxado pelo Bruno): ${aud.valor.o_que_ve}`.slice(0, 220), auditoria: { ...aud.valor, aprovada: true } };
      if (tentativa === 2) return { ok: false, motivo: `genérica: ${aud.valor.motivo}`, auditoria: aud.valor };
      correcao = `tight close-up of the exact object named "${a.literal}" filling the frame, shallow depth of field, no surrounding scene`;
      continue;
    }
    if (tentativa === 2) return { ok: false, motivo: `a visão viu rosto, texto ou símbolo nacional: ${valor.o_que_ve}` };
    correcao = /pessoa|rosto|face|person|people|mão|hand/i.test(valor.o_que_ve ?? "")
      ? "inanimate objects only, tight close-up, no face visible"
      : "every screen switched off or blank, no readable text, no logos, no flags, no banknotes, plain backgrounds, tight close-up of the object only";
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
  if (process.env.R22_LOGOS === "0") return comLogos(pedidos, [path.join(process.cwd(), "catalogo/logos"), path.join(ACERVO, slug, "logos")]);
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

/** Banca 12: reescreve a cena SEM pessoa de frente (mãos, costas, objeto, lugar) quando a guarda de rosto recusou. */
async function reescreverSemPessoa(llm: ReturnType<typeof provedorConfigurado>, cena: string, literal: string, slug: string): Promise<string | null> {
  if (!llm) return null;
  const m = await medirCusto(() => llm.gerar("Você reescreve cenas fotográficas para um gerador de imagens. Responde só com a cena, em inglês, uma frase.", `Reescreva a cena abaixo SEM nenhuma pessoa de frente nem rosto (mostre só mãos, costas, o objeto ou o lugar), mantendo o substantivo "${literal}" como assunto, fotográfica, 8 a 25 palavras, sem texto, sem logo, sem símbolo de outro país.\nCena: ${cena}`));
  anotar(`lente:r22:banca14:cena-sem-pessoa:${slug}`, llm.nome, m.dolares);
  const t = m.valor.replace(/^["'\s]+|["'\s]+$/g, "").split("\n")[0].trim();
  return t.length >= 12 && t.length <= 300 ? t : null;
}
/** Banca 12: uma 2ª consulta de banco (outro ângulo do mesmo substantivo), em inglês, 2 a 4 palavras. */
async function outraConsultaDeBanco(llm: ReturnType<typeof provedorConfigurado>, literal: string, tentadas: readonly string[], slug: string): Promise<string | null> {
  if (!llm) return null;
  const m = await medirCusto(() => llm.gerar("Você escreve buscas curtas para um banco de vídeos. Responde só com a busca.", `Já tentei a busca ${tentadas.map((x) => `"${x}"`).join(", ")} para o substantivo "${literal}" e o banco devolveu imagens que não mostram o substantivo. Escreva OUTRA busca em inglês, 2 a 4 palavras, de outro ângulo do MESMO objeto, lugar ou ação (sem pessoa, sem rosto).`));
  anotar(`lente:r22:banca14:consulta2:${slug}`, llm.nome, m.dolares);
  const q = m.valor.replace(/["'.\n]/g, " ").replace(/\s+/g, " ").trim().toLowerCase().split(" ").slice(0, 4).join(" ");
  return q.length >= 4 ? q : null;
}

/** Resolve as âncoras (acervo → clipes e fotos do repositório → IA conferida) e guarda cada foto no cache que a etapa de fontes lê. */
async function resolverEGuardar(v: { slug: string }, lista: Ancora[], ctx: { banco: BancoPixabay | null; visao: ReturnType<typeof provedorConfigurado>; pastaFrames: string; iaMax: number; clipes: ItemBusca[]; fala: string; palavrasDaFala: { indice: number; texto: string }[]; consultas2: Map<number, string>; texto: ReturnType<typeof provedorConfigurado> }, rotulo: string): Promise<Estado> {
  const acervo = acervoDe(v.slug);
  const { valor: resolvidas, dolares } = await medirCusto(() =>
    resolverImagens(lista, {
      candidatos: (a) => ctx.clipes.filter((x) => x.frases.includes(a.palavra_indice)).map((x) => x.clipe), quadro: (c) => quadroDoClipe(c, ctx.pastaFrames), visao: ctx.visao, maxPorAncora: 5, exigirEspecifica: true, contextoDaFala: ctx.fala,
      // banca 12 (Bruno): cena sem pessoa quando a guarda recusa; 2ª consulta de banco; IA literal conferida como degrau final
      reescreverSemPessoa: async (cena, a) => reescreverSemPessoa(ctx.texto, cena, a.literal, v.slug),
      outraConsulta: async (a, tentadas) => ctx.consultas2.get(a.palavra_indice) ?? (await outraConsultaDeBanco(ctx.texto, a.literal, tentadas, v.slug)),
      clipesDeConsulta: async (_a, consulta) => (ctx.banco ? ctx.banco.buscar(consulta, { max: 6 }) : []),
      fotos: async (a) => {
        // banca 13: mix Pixabay + web aberta (Wikimedia Commons, só licença livre, com crédito); intercala para as duas fontes serem vistas
        const px = ctx.banco && a.consulta ? await ctx.banco.buscarFotos(a.consulta, { max: 8 }) : [];
        const cm = a.consulta ? await fotosDoCommons(a.consulta, async (u) => { const r = await fetch(u, { signal: AbortSignal.timeout(15_000), headers: { "user-agent": "vozel-ai-banca/1.0 (https://vozel.ai)" } }); return { status: r.status, json: () => r.json() }; }, 6).catch(() => []) : [];
        const mix: typeof px = [];
        for (let k = 0; k < Math.max(px.length, cm.length); k++) { if (px[k]) mix.push(px[k]); if (cm[k]) mix.push(cm[k]); }
        return mix;
      }, quadroDaFoto: (f) => quadroDaFoto(f, ctx.pastaFrames), maxFotos: 5,
      ...(acervo.length ? { acervo: async () => acervo, quadroDoAcervo: async (f: ItemDeAcervo) => sharp(readFileSync(acervo.find((x) => x.id === f.id)!.arquivo)).resize(512).jpeg({ quality: 80 }).toBuffer(), maxAcervo: 6 } : {}),
    }, { iaMax: ctx.iaMax }),
  );
  anotar(`lente:r22:banca14:visao-banco:${rotulo}:${v.slug}`, ctx.visao?.nome ?? "haiku", dolares);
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

// ---------------------------------------------------------------- 1) montar (banca 12): do ROTEIRO aprovado para os insumos do render
interface MomentoR { consulta2?: string; metafora?: boolean; itens?: string[]; icones?: string[]; palavra_indice: number; tipo: string; beat?: string; texto?: string; simbolo?: string; numero?: number; imagem?: { fonte: string; consulta?: string; cena?: string } | null; duracao_s?: number; movimento?: string; porque?: string }
interface RoteiroSalvo { slug: string; gancho_grifo?: string; semFaixa?: boolean; gancho_texto: string; enquadre: { escolhido: { escala: number; y_pct: number } }; momentos: MomentoR[]; impactos?: { indice: number; escala: number }[]; legenda: { plano: { contexto: string; contextoUsado?: string; palavras_de_destaque?: { palavra_indice: number }[]; receita: { escala: { nome: string }; entrada: string; destaque: string; fundo: string; posicao: string }; acento: { texto: string; marca: string; mudou: boolean }; frases_de_impacto: { texto: string }[] } | null }; pessoas: { nome: string; veredito: string }[]; serie: { serie: string } }
/**
 * Auditoria da 13: a lista falada vem do TEXTO (Haiku, ~US$ 0,003, conferido pelo código: o trecho existe na fala, na ordem, sem repetir) e, nos vídeos de livros (o roteiro leu capas), a capa é lida SÓ nos
 * instantes de cada item (~4 quadros por item, ~US$ 0,06 por vídeo de lista) para completar o título. Tudo em cache por vídeo; sem chave ou sem lista, devolve [] e vale a detecção por repetição.
 */
async function mapaDosItensDitos(slug: string, d: ReturnType<typeof dadosDe>, livros: boolean): Promise<ItemDaEnumeracao[]> {
  const arq = path.join(dir(slug), "mapa-itens.json");
  if (existsSync(arq)) return ler<{ itens: ItemDaEnumeracao[] }>(arq).itens;
  const llm = provedorConfigurado("rapido", "mapa-de-itens");
  if (!llm) return [];
  mkdirSync(dir(slug), { recursive: true });
  const m = await medirCusto(() => llm.gerar("Você lê transcrições de vídeo. Responde só com JSON.", promptDoMapaDeItens(d.palavras)));
  anotar(`lente:r22:banca14:mapa-itens:${slug}`, llm.nome ?? "haiku", m.dolares);
  const lido = lerMapaDeItens(m.valor, d.palavras);
  let itens = lido.itens;
  const capasLidas: CapaLida[] = [];
  let indicesBarrados: number[] = [];
  let completar: ReturnType<typeof completarComCapas> | null = null;
  const visao = provedorConfigurado("rapido", "ler-capa");
  if (livros && itens.length >= 3 && visao?.gerarComAnexos) {
    const arqOrigem = listaDeVideos().find((x) => x.slug === slug)?.arquivo;
    const pasta = path.join(SAIDA, "comum", slug, "capas");
    mkdirSync(pasta, { recursive: true });
    const msOriginal = (tFinal: number) => { let acc = 0; for (const t of trechosFinais(d.e)) { const dd = t.fim_ms - t.ini_ms; if (tFinal < acc + dd) return t.ini_ms + (tFinal - acc); acc += dd; } return trechosFinais(d.e).slice(-1)[0]?.fim_ms ?? 0; };
    for (const inst of instantesDeCapa(itens, d.palavras, d.dur)) for (const t of inst.t_ms) {
      if (!arqOrigem) break;
      const jpg = path.join(pasta, `m${Math.round(t)}.jpg`);
      if (!existsSync(jpg)) execFileSync(caminhoFfmpeg(), ["-y", "-loglevel", "error", "-ss", String(msOriginal(t) / 1000), "-i", arqOrigem, "-frames:v", "1", "-vf", "scale=900:-2", "-q:v", "2", jpg]);
      const quadro = await sharp(readFileSync(jpg)).jpeg({ quality: 82 }).toBuffer();
      const r = await medirCusto(async () => {
        try { return extrairJson(await visao.gerarComAnexos!("Você lê capas de livros para um editor de vídeo. Responde só com JSON.", 'A pessoa mostra um LIVRO na câmera neste quadro? Se sim, leia na capa o título e o autor EXATAMENTE como estão escritos (não adivinhe). Responda só com JSON: {"mostra_livro":true|false,"titulo":"","autor":"","legivel":true|false}', [{ mime: "image/jpeg", dadosBase64: quadro.toString("base64") }], { temperatura: 0 })) as { mostra_livro?: boolean; titulo?: string; autor?: string; legivel?: boolean }; } catch { return {} as { mostra_livro?: boolean; titulo?: string; autor?: string; legivel?: boolean }; }
      });
      anotar(`lente:r22:banca14:capa:${slug}`, visao.nome ?? "haiku", r.dolares);
      const x = r.valor;
      if (x.mostra_livro && x.legivel && x.titulo && x.titulo.trim().length >= 3) capasLidas.push({ t_ms: t, titulo: x.titulo.trim(), autor: (x.autor ?? "").trim() });
    }
    completar = completarComCapas(itens, capasLidas);
    itens = completar.itens;
    const instantes = instantesDeCapa(itens, d.palavras, d.dur);
    const troca = corrigirPelaCapa(itens, instantes, capasLidas);
    itens = troca.itens;
    const conf = soConfirmadosPelaCapa(itens, [...(completar?.confirmados ?? []), ...troca.confirmados], capasLidas.length);
    if (conf.barrados.length) console.log(`   item sem capa lida barrado: ${conf.barrados.join(" | ")}`);
    itens = conf.itens;
    indicesBarrados = conf.indicesBarrados;
    for (const x of troca.trocados) console.log(`   item pelo que está na capa (o ASR ouviu outra coisa): “${x.falado}” → “${x.capa}”`);
  }
  gravar(arq, { itens, indices_barrados: indicesBarrados, recusados: lido.recusados, capasLidas, ...(completar ? { usadas: completar.usadas, descartadas: completar.descartadas } : {}) });
  return itens;
}


/** O volume (RMS) de cada palavra falada, do áudio do vídeo ORIGINAL, em escala por palavra (forca-palavra.ts). Sem ffmpeg ou sem áudio: vazio. */
function forcasDaFala(arquivo: string, d: ReturnType<typeof dadosDe>): Map<number, number> {
  try {
    const bruto = execFileSync(caminhoFfmpeg(), ["-v", "error", "-i", arquivo, "-vn", "-ac", "1", "-ar", "8000", "-f", "s16le", "-"], { maxBuffer: 1 << 29 });
    const pcm = new Int16Array(bruto.buffer, bruto.byteOffset, Math.floor(bruto.byteLength / 2));
    const originais = d.palavras.map((p) => d.t.palavras[p.indice]);
    const rms = rmsDasPalavras(pcm, 8000, originais.map((o) => ({ ini_ms: o?.ini_ms ?? 0, fim_ms: o?.fim_ms ?? 0 })));
    return escalasPorForca(d.palavras, rms, ehLigacao);
  } catch { return new Map(); }
}

/** v3.3: a faixa EXATA da legenda queimada na origem por OCR (Vision do macOS, o mesmo `ocr` do medir.py), 1 quadro por segundo; a visão errava a altura (82-98% quando era ~66-72%). Sem o binário, null (fica a estimativa da visão). */
function faixaDaLegendaPorOcr(arquivo: string, slug: string): { y0: number; y1: number } | null {
  const bin = path.join(DADOS, "scripts/r22/analisador-virais/ocr");
  if (!motorDeOcr(bin)) return null;
  const pasta = path.join(SAIDA, "comum", slug, "ocr");
  mkdirSync(pasta, { recursive: true });
  try {
    if (!readdirSync(pasta).some((f) => f.endsWith(".jpg"))) execFileSync(caminhoFfmpeg(), ["-y", "-loglevel", "error", "-i", arquivo, "-vf", "fps=1,scale=720:-2", "-q:v", "4", path.join(pasta, "q%03d.jpg")]);
    const quadros = Object.values(lerPastaComOcr(pasta, bin) ?? {});
    // caixas pequenas fora do topo (o topo é o título); agrupa pela altura do centro em passos de 0,06 e fica com o grupo que aparece em mais quadros
    const grupos = new Map<number, { y0: number; y1: number; n: number }>();
    for (const q of quadros) {
      const vistos = new Set<number>();
      for (const c of q) {
        if (c.h > 0.06 || c.y < 0.2 || c.t.trim().length < 2) continue;
        const k = Math.round((c.y + c.h / 2) / 0.06);
        const g = grupos.get(k) ?? { y0: 1, y1: 0, n: 0 };
        g.y0 = Math.min(g.y0, c.y); g.y1 = Math.max(g.y1, c.y + c.h);
        if (!vistos.has(k)) { g.n++; vistos.add(k); }
        grupos.set(k, g);
      }
    }
    const melhor = [...grupos.values()].sort((a, b) => b.n - a.n)[0];
    if (!melhor || melhor.n < 4) return null;
    return { y0: Math.max(0, Math.floor((melhor.y0 - 0.008) * 1000) / 10), y1: Math.min(100, Math.ceil((melhor.y1 + 0.008) * 1000) / 10) };
  } catch { return null; }
}

/** Auditoria da 14: legenda ou título já QUEIMADOS no vídeo de origem (visão em 6 quadros, ~US$ 0,012, em cache): o nosso não entra por cima. */
async function textoEmbutidoDoVideo(slug: string, d: ReturnType<typeof dadosDe>): Promise<TextoEmbutido> {
  const arq = path.join(dir(slug), "texto-embutido.json");
  if (existsSync(arq) && ler<TextoEmbutido>(arq).quadros.length >= 8 && (!ler<TextoEmbutido>(arq).legenda_embutida || !!ler<TextoEmbutido>(arq).faixa_a_borrar)) { const dec0 = decidirTextoEmbutido(ler<TextoEmbutido>(arq).quadros); gravar(arq, dec0); return dec0; } // a decisão é recalculada e regravada (o render lê o arquivo)
  const origem = listaDeVideos().find((x) => x.slug === slug)?.arquivo;
  const visao = provedorConfigurado("rapido", "texto-embutido");
  if (!origem || !visao?.gerarComAnexos) return { legenda_embutida: false, titulo_embutido: false, quadros: [] };
  const fim = (d.t.palavras[d.t.palavras.length - 1]?.fim_ms ?? 10_000) / 1000;
  const tempos = [1.0, 2.0, fim * 0.2, fim * 0.35, fim * 0.5, fim * 0.65, fim * 0.8, fim * 0.92];
  const pasta = path.join(SAIDA, "comum", slug, "texto8");
  mkdirSync(pasta, { recursive: true });
  const quadros: LeituraDoQuadro[] = [];
  for (const [k, ts] of tempos.entries()) {
    const jpg = path.join(pasta, `q${k}.jpg`);
    if (!existsSync(jpg)) execFileSync(caminhoFfmpeg(), ["-y", "-loglevel", "error", "-ss", String(ts), "-i", origem, "-frames:v", "1", "-vf", "scale=540:-2", "-q:v", "4", jpg]);
    const img = await sharp(readFileSync(jpg)).jpeg({ quality: 80 }).toBuffer();
    const r = await medirCusto(async () => { try { return await visao.gerarComAnexos!("Você olha quadros de vídeo. Responde só com JSON.", PROMPT_TEXTO_EMBUTIDO, [{ mime: "image/jpeg", dadosBase64: img.toString("base64") }], { temperatura: 0 }); } catch { return ""; } });
    anotar(`lente:r22:banca14:texto-embutido:${slug}`, visao.nome ?? "haiku", r.dolares);
    quadros.push(lerQuadro(r.valor));
  }
  const dec = decidirTextoEmbutido(quadros);
  if (dec.legenda_embutida) { const ocr = faixaDaLegendaPorOcr(origem, slug); if (ocr) dec.faixa_a_borrar = ocr; else if (!motorDeOcr(path.join(DADOS, "scripts/r22/analisador-virais/ocr"))) { avisarSemOcr("borrão da legenda queimada na origem"); delete dec.faixa_a_borrar; } }
  gravar(arq, dec);
  return dec;
}

/** Banca 13: o gancho APROVADO pelo Bruno (roteiro-14/_ganchos.json: aprovado + escolhidos[slug] = índice do candidato); sem aprovação a geração não passa. */
function ganchoAprovado(slug: string): { texto: string; grifo: string } {
  const f = path.join(DADOS, "data/qualidade/r22/roteiro-14/_ganchos.json");
  if (!existsSync(f)) throw new Error("GERAÇÃO BLOQUEADA: sem ganchos aprovados (rode scripts/r22-ganchos-13.ts e espere o OK do Bruno).");
  const j = ler<{ aprovado: boolean; ganchos: Record<string, { ganchos: { texto: string; grifo: string }[] }>; escolhidos?: Record<string, number> }>(f);
  if (!j.aprovado) throw new Error("GERAÇÃO BLOQUEADA: os ganchos ainda não foram aprovados (aprovado:false em roteiro-14/_ganchos.json).");
  const g = j.ganchos[slug]?.ganchos?.[j.escolhidos?.[slug] ?? 0];
  if (!g) throw new Error(`GERAÇÃO BLOQUEADA: sem gancho aprovado para ${slug}.`);
  return g;
}
const roteiroDe = (slug: string) => { const r = ler<RoteiroSalvo>(path.join(DADOS, "data/qualidade/r22/roteiro-14", `${slug}.json`)); const g = ganchoAprovado(slug); return { ...r, gancho_texto: g.texto, gancho_grifo: g.grifo }; };

/** receita da legenda → os estilos que o motor já tem (legenda reaberta: a escala, o destaque e a cor de acento mudam por vídeo; posição segue o rosto). */
// Banca 12 (Bruno, após a 11): a legenda é SEMPRE o estilo "destaque" da banca 10 (a palavra falada grifada, palavra a palavra); a receita manda em tamanho, posição, entrada e impacto, nunca no estilo
const ESTILO_DA_RECEITA: Record<string, EstiloLegendaR> = new Proxy({}, { get: () => "destaque" });
type EstiloLegendaR = "destaque" | "frase" | "caixa" | "salta" | "discreta";
const TAMANHO_DA_ESCALA: Record<string, "menor" | "normal" | "maior"> = { discreta: "menor", normal: "normal", grande: "maior" };

/** O que o render ganha de cada momento do roteiro: pedidos de elemento, imagens a resolver, zooms dos “nada” e o que não foi possível (limites honestos). */
function traduzir(slug: string, r: RoteiroSalvo, d: ReturnType<typeof dadosDe>, retrato?: { texto: string; logo: string; credito: string }) {
  const por = new Map(d.palavras.map((p) => [p.indice, p]));
  const pedidos: PedidoDeElemento[] = [];
  const entidadesIdx = new Set<number>();
  const imagens: { palavra_indice: number; momento: MomentoR }[] = [];
  const zooms: { ini_ms: number; fim_ms: number; escala: number }[] = [];
  const limites: string[] = [];
  const acento = r.legenda.plano?.acento.texto ?? "#FFFFFF";
  const dig = (t: string) => /(\d[\d.]*)\s*(.*)/.exec(t);
  for (const m of r.momentos) {
    const w = por.get(m.palavra_indice);
    if (!w) continue;
    const t = (m.texto ?? "").trim();
    switch (m.tipo) {
      case "gancho": case "prova": break; // o gancho é o texto da tela (edicao-C); prova = o rosto e a ação
      case "nada": {
        const esc = m.movimento === "punch_in_110" ? 1.1 : m.movimento === "punch_in_105" ? 1.05 : m.movimento?.startsWith("zoom_sutil") ? 1.04 : null;
        void esc; // banca 13: os punch-ins com rampa dos "nada" foram trocados pelos jump cuts de enquadre (jump-cuts.ts)
        break;
      }
      case "cta": {
        const simb = m.simbolo && (ICONES as readonly string[]).includes(m.simbolo) ? (m.simbolo as Icone) : /link|bio/i.test(t) ? "telefone" : /pergunta|coment|d[uú]vida/i.test(t) ? "balao" : /segu[ei]|clique|acesse|entre|baixe|compre|salve|v[aá] /i.test(t) ? "seta_descendo" : null;
        // banca 13: o CTA leva o @ da conta (do marca.json: "feed do perfil @x") sob o texto; o verbo continua só o da fala
        const arqMarca = path.join(BASE, slug, "marca.json");
        const handle = existsSync(arqMarca) ? /@[\w.]{2,30}/.exec(String(JSON.parse(readFileSync(arqMarca, "utf8")).origem ?? ""))?.[0] : undefined;
        pedidos.push({ palavra_indice: m.palavra_indice, modelo: "entidade", texto: t.slice(0, 30), ...(simb ? { logo: iconeComoImagem(simb, acento) } : {}), cta: true });
        break;
      }
      case "entidade": {
        if (retrato && t.toLowerCase().includes(retrato.texto.toLowerCase())) pedidos.push({ palavra_indice: m.palavra_indice, modelo: "entidade", texto: retrato.texto, logo: retrato.logo, retrato: true, credito: retrato.credito });
        else { pedidos.push({ palavra_indice: m.palavra_indice, modelo: "entidade", texto: t.slice(0, 30) }); entidadesIdx.add(m.palavra_indice); }
        break;
      }
      case "data_hora": {
        const simb = m.simbolo && (ICONES as readonly string[]).includes(m.simbolo) ? (m.simbolo as Icone) : "calendario";
        // banca 14 (Bruno + Prisma E5): data/hora é NÚMERO GIGANTE, sem ícone de calendário e sem a palavra à frente ("ESTREIA 8/10 · 9H45" -> "8/10 · 9H45")
        void simb;
        pedidos.push({ palavra_indice: m.palavra_indice, modelo: "entidade", texto: (t.replace(/^[^\d]*/, "") || t).slice(0, 12) });
        break;
      }
      case "item": {
        if (/^\+/.test(t)) pedidos.push({ palavra_indice: m.palavra_indice, modelo: "palavra_chave", texto: "E MAIS" }); // “+N” sem número (decisão do Bruno)
        else if (/^\d+\s+\p{L}/u.test(t)) pedidos.push({ palavra_indice: m.palavra_indice, modelo: "palavra_chave", texto: t.slice(0, 24) });
        else pedidos.push({ palavra_indice: m.palavra_indice, modelo: "item", texto: t.slice(0, 48), valor: String(m.numero ?? 1) });
        break;
      }
      case "numero": { const x = dig(t); if (x && /^\d{1,9}$/.test(x[1].replace(/\./g, ""))) pedidos.push({ palavra_indice: m.palavra_indice, modelo: "numero_sobe", valor: x[1].replace(/\./g, ""), unidade: x[2].toLowerCase().slice(0, 20) || undefined }); break; }
      // banca 14 (Bruno): palavra de ênfase NÃO vira texto grande em outra camada repetindo a legenda; o destaque é a palavra maior/grifada DENTRO da legenda (forças + impacto)
      case "enfase": limites.push(`ênfase "${t.slice(0, 24)}" fica na legenda (maior e grifada), sem cartão`); break;
      case "abstrato": {
        // banca 13 (Bruno: "escudo com check sem sentido sai; só elemento que torna a ideia mais clara"): símbolo abstrato só se for o OBJETO que a palavra nomeia (dinheiro, relógio, lugar, telefone, calendário) ou a interrogação para "dúvida/pergunta"
        const falada = (w.texto ?? "").toLowerCase();
        if (m.simbolo === "interrogacao" && /d[uú]vida|pergunta/.test(falada)) pedidos.push({ palavra_indice: m.palavra_indice, modelo: "interrogacao" });
        else if (simboloEhLiteral(m.simbolo, falada)) pedidos.push({ palavra_indice: m.palavra_indice, modelo: "icone", icone: m.simbolo as Icone });
        else if (m.simbolo) limites.push(`símbolo “${m.simbolo}” cortado: não torna a ideia mais clara (só a legenda; ${(w.ini_ms / 1000).toFixed(1)} s)`);
        break;
      }
      case "imagem": {
        const f = m.imagem?.fonte;
        if (f === "recorte_do_proprio_video") zooms.push({ ini_ms: w.ini_ms, fim_ms: w.ini_ms + (m.duracao_s ?? 2) * 1000, escala: 1.18 }); // frame/zoom do próprio vídeo (capa ou objeto que a pessoa segura)
        // banca 12: toda fonte entra na cadeia (print_real e founder sem material caem para Pixabay e, por fim, IA literal sem rosto)
        else if (f && f !== "nenhuma") imagens.push({ palavra_indice: m.palavra_indice, momento: m });
        break;
      }
      case "trilha": {
        const itens = (m.itens ?? []).slice(0, 3);
        const icones = (m.icones ?? []).filter((x): x is Icone => (ICONES as readonly string[]).includes(x));
        if (itens.length !== 3 || icones.length !== 3) { limites.push(`trilha sem 3 itens e 3 ícones (${(w.ini_ms / 1000).toFixed(1)} s)`); break; }
        const pos = itens.map((it) => acharTrecho(it, d.palavras, d.palavras.findIndex((p) => p.indice === m.palavra_indice), d.palavras.length));
        const t0 = w.ini_ms;
        pedidos.push({ palavra_indice: m.palavra_indice, modelo: "trilha", itens, icones, entradas_ms: pos.map((p, k) => (p === null ? 150 + k * 450 : Math.max(0, d.palavras[p].ini_ms - t0 + 150))) });
        break;
      }
    }
  }
  return { pedidos, imagens, zooms, limites, entidadesIdx };
}

async function montar() {
  exigirGateLiberado("14"); // o gate do roteiro BLOQUEIA a geração
  const banco = bancoPixabay();
  const visao = provedorConfigurado("rapido", "conferir-imagem");
  const inicio = gastoTotal();
  const receitasUsadas = new Set<NumeroDaReceita>();
  const legendasUsadas = new Set<string>();
  for (const v of videos()) {
    freio(`montagem de ${v.slug}`);
    if (gastoTotal() - inicio > AVISO_DA_BANCA) throw new Error(`Gasto da banca 13 passou de US$ ${AVISO_DA_BANCA}: AVISAR O MAESTRO antes de continuar (gasto ${(gastoTotal() - inicio).toFixed(2)}).`);
    const d = dadosDe(v.slug);
    const r0 = roteiroDe(v.slug);
    // Banca 12 (auditoria): enumeração um a um, na palavra; título com número que a fala não diz nunca existe
    const embutido = await textoEmbutidoDoVideo(v.slug, d);
    if (embutido.legenda_embutida || embutido.titulo_embutido) console.log(`   texto já embutido no vídeo de origem: ${embutido.legenda_embutida ? "legenda " : ""}${embutido.titulo_embutido ? "título/gancho" : ""} → a nossa camada correspondente sai`);
    const itensDitos = await mapaDosItensDitos(v.slug, d, !!(r0 as { capas?: unknown }).capas);
    const enumeracao = corrigirEnumeracao(r0.momentos, d.palavras, itensDitos);
    const r = { ...r0, momentos: enumeracao.momentos };
    mkdirSync(dir(v.slug), { recursive: true });
    if (enumeracao.removidos.length || enumeracao.itens.length) gravar(path.join(dir(v.slug), "enumeracao.json"), { ...enumeracao });
    // o CTA e a foto da Sabrina não cabiam com o enquadre de 74% (a legenda grande ocupa 245 px abaixo do queixo): abre até o limite (66%) neste vídeo
    // Banca 12 (Bruno): QUADRO CHEIO sempre, sem encolher nem fundo desfocado; o espaço dos elementos vem da exclusão justa do rosto (quadroCheio)
    const esc = { escala: 1, y_pct: 0.5 };
    // 1) enquadre aberto: o vídeo da pessoa menor; o rosto muda de lugar e tudo (gancho, legenda, elementos) segue o rosto novo
    // banca 13: jump cuts com zoom 1,0/1,15 alternado entre frases (troca no silêncio, nunca no meio de palavra); o rosto segue o enquadre
    // auditoria da 13: o zoom empurrou o rosto para baixo e tirou o lugar dos itens da estética; os elementos são planejados ANTES, com o rosto sem zoom, e os saltos só entram FORA das janelas deles
    const rostosBase = abrirRostos(d.rostos, esc);
    let rostos = rostosBase;
    let saltos: ReturnType<typeof planoDeJumpCuts> = [];
    if (esc.escala < 0.999) gravar(path.join(dir(v.slug), "enquadre.json"), esc); else if (existsSync(path.join(dir(v.slug), "enquadre.json"))) writeFileSync(path.join(dir(v.slug), "enquadre.json"), "null");
    // 2) edição: gancho do roteiro, acento corrigido, estilo e escala da legenda pela receita
    const e0 = ler<EdicaoVideo>(path.join(BASE, v.slug, "edicao-C.json"));
    const L = r.legenda.plano;
    // legenda: a receita do CATÁLOGO dos virais (Prisma), por contexto, com semente da pauta, veto das últimas 5 e das receitas já usadas nesta banca
    let escolhaLeg: EscolhaDeLegenda | null = null;
    let camposLeg: ReturnType<typeof camposDaReceita> | null = null;
    if (L) {
      // contexto pelo CONTEÚDO real (Haiku, ~US$ 0,003); a receita é uma RECOMENDAÇÃO que o produto pode sobrescrever (legenda-receita.json: "sobrescrita")
      const arqLeg = path.join(dir(v.slug), "legenda-receita.json");
      const anterior = existsSync(arqLeg) ? ler<{ sobrescrita?: string; tamanho_pct?: number; contexto_pelo_conteudo?: { contexto: string; motivo: string; origem: string } }>(arqLeg) : null;
      let contexto = anterior?.contexto_pelo_conteudo?.contexto;
      let motivoCtx = anterior?.contexto_pelo_conteudo?.motivo ?? "";
      let origemCtx = anterior?.contexto_pelo_conteudo?.origem ?? "";
      if (!contexto) {
        const llmCtx = provedorConfigurado("rapido");
        if (llmCtx) {
          const mc = await medirCusto(() => llmCtx.gerar("Você classifica conteúdo de vídeo. Responde só com JSON.", promptDoContextoDaLegenda(d.palavras.map((p) => p.texto).join(" "), r.gancho_texto)));
          anotar(`lente:r22:banca14:contexto-legenda:${v.slug}`, llmCtx.nome, mc.dolares);
          const lc = lerContextoDaLegenda(mc.valor);
          if (lc.contexto) { contexto = lc.contexto; motivoCtx = lc.motivo; origemCtx = "conteúdo da fala (Haiku)"; }
        }
        if (!contexto) { contexto = L.contextoUsado ?? L.contexto; motivoCtx = "o modelo não respondeu; vale o contexto do roteiro 11"; origemCtx = "roteiro 11 (fallback)"; }
      }
      escolhaLeg = escolherReceitaDeLegenda({ contexto, semente: v.slug, acento: L.acento.texto, ultimas: [], usadasNaBanca: legendasUsadas });
      const sobre = anterior?.sobrescrita ? receitaDeLegenda(anterior.sobrescrita) : undefined;
      if (sobre) escolhaLeg = { ...escolhaLeg, receita: sobre, trocouDeContexto: false, candidatas: [sobre.id] };
      legendasUsadas.add(escolhaLeg.receita.id);
      const vr = visualDaReceita(escolhaLeg.receita, L.acento.texto);
      const tamanhoPct = Math.min(160, Math.max(70, anterior?.tamanho_pct && anterior.tamanho_pct !== 100 ? anterior.tamanho_pct : embutido.legenda_embutida ? 125 : 100)); // v3.1: legenda queimada na origem (pequena): a nossa fica maior para dominar
      camposLeg = camposDaReceita(escolhaLeg.receita, { acento: L.acento.texto, ...(r.impactos?.length ? { impactos: r.impactos } : {}), conceitos: (L.palavras_de_destaque ?? []).map((x) => x.palavra_indice) });
      if (tamanhoPct !== 100) camposLeg.legenda = { ...camposLeg.legenda, tamanho_pct: tamanhoPct } as typeof camposLeg.legenda;
      gravar(arqLeg, { receita: escolhaLeg.receita.id, recomendada_pelo_motor: true, tamanho_pct: tamanhoPct, opcoes_do_produto: "o founder troca a receita (sobrescrita: id de uma das 11) e o tamanho (tamanho_pct: 70 a 160; P≈85, M=100, G≈125, GG≈150) e o vídeo muda sozinho", ...(sobre ? { sobrescrita: sobre.id } : {}), contexto_pelo_conteudo: { contexto, motivo: motivoCtx, origem: origemCtx }, escolha: { ...escolhaLeg, receita: escolhaLeg.receita.id }, visual: vr, fonte: escolhaLeg.receita.fonte, aproximacoes: escolhaLeg.receita.aproximacoes });
      console.log(`   legenda: ${escolhaLeg.receita.id}${sobre ? " (sobrescrita)" : ""} | contexto pelo conteúdo: ${contexto}${escolhaLeg.trocouDeContexto ? ` → ${escolhaLeg.contextoUsado}` : ""} | acento ${vr.acento} ${vr.contraste}:1`);
    }
    const e1: EdicaoVideo = { ...e0, gancho_tela: { ...e0.gancho_tela, texto: r.gancho_texto, ...(r.gancho_grifo ? { grifo: r.gancho_grifo } : {}) },
      legenda: { ...e0.legenda, ...(camposLeg ? camposLeg.legenda : {}) },
      ...(e0.estilo_edicao && L ? { estilo_edicao: { ...e0.estilo_edicao, gancho: { ...e0.estilo_edicao.gancho, posicao: "topo" as const, fundo: "contorno" as const, grifo: "cor" as const },  legenda_tamanho: "normal" as const, ...(camposLeg ? { legenda_janela_ms: camposLeg.legenda_janela_ms } : {}) } } : {}) };
    gravar(path.join(dir(v.slug), "edicao-C.json"), e1);
    for (const f of ["marca.json", "gancho.json"]) copyFileSync(path.join(BASE, v.slug, f), path.join(dir(v.slug), f));
    // 3) pessoa pública com foto (política única): refaz a resolução pelo metadado (rede + 1 classificação)
    let retrato: { texto: string; logo: string; credito: string } | undefined;
    const sabrina = r.pessoas.find((p) => p.veredito === "foto");
    const cacheRetrato = path.join(dir(v.slug), "retrato.json");
    if (sabrina && existsSync(cacheRetrato)) { const c = JSON.parse(readFileSync(cacheRetrato, "utf8")) as { credito?: string }; if (/CC BY/i.test(c.credito ?? "")) { rmSync(cacheRetrato); rmSync(path.join(dir(v.slug), "pessoa.json"), { force: true }); } else retrato = c as typeof retrato; } // banca 14: retrato que exige crédito (CC BY) não vale mais
    else if (sabrina) {
      const llm = provedorConfigurado("editor");
      const frase = d.palavras.map((p) => p.texto).join(" ");
      const pe = await resolverPessoa(sabrina.nome, frase.slice(Math.max(0, frase.toLowerCase().indexOf(sabrina.nome.toLowerCase()) - 60), frase.toLowerCase().indexOf(sabrina.nome.toLowerCase()) + 90), {
        llm,
        buscar: async (url) => { for (let t = 0; t < 6; t++) { await new Promise((ok) => setTimeout(ok, 350 + t * 2500)); const x = await fetch(url, { signal: AbortSignal.timeout(9000), headers: { "user-agent": "vozel-ai-banca/1.0" } }); if (x.status === 429 || x.status === 503) continue; return { status: x.status, contentType: x.headers.get("content-type") ?? "", bytes: Buffer.from(await x.arrayBuffer()) }; } return { status: 429, contentType: "", bytes: Buffer.from("") }; },
        reduzir: async (b) => sharp(b).resize(360, 360, { fit: "cover" }).jpeg({ quality: 72 }).toBuffer(),
      });
      const cred = `Foto: ${pe.autor ?? ""} / ${pe.licenca ?? ""}`;
      if (pe.veredito === "foto" && pe.foto && cred.length <= 48) { retrato = { texto: sabrina.nome, logo: pe.foto.dataUri, credito: cred }; writeFileSync(cacheRetrato, JSON.stringify(retrato)); gravar(path.join(dir(v.slug), "pessoa.json"), { nome: sabrina.nome, wikidata: pe.wikidata, arquivo: pe.arquivo, licenca: pe.licenca, autor: pe.autor, pagina: pe.paginaDoArquivo, credito: cred }); }
      else gravar(path.join(dir(v.slug), "pessoa.json"), { nome: sabrina.nome, veredito: "nome_selo", motivo: pe.motivo });
    }
    // 4) tradução do roteiro
    const t = traduzir(v.slug, r, d, retrato);
    // v3.3: em vídeo de livros, imagem que nasce de uma palavra de item BARRADO (sem capa lida, só o ASR) não entra (o closet de "vestidor" para o livro do Warren Buffett)
    const arqMapa = path.join(dir(v.slug), "mapa-itens.json");
    const barrados = existsSync(arqMapa) ? (ler<{ indices_barrados?: number[] }>(arqMapa).indices_barrados ?? []) : [];
    if (barrados.length) {
      const antes = t.imagens.length;
      t.imagens = t.imagens.filter((x) => !barrados.some((b) => x.palavra_indice >= b && x.palavra_indice <= b + 5));
      if (t.imagens.length < antes) console.log(`   ${antes - t.imagens.length} imagem(ns) de palavra de item barrado (sem capa lida) não entra(m)`);
    }
    // logos: cache e web (conferida pela visão) para as entidades sem foto
    const comLogo = await comLogosDaWeb(v.slug, t.pedidos.filter((p) => p.modelo === "entidade" && !p.logo && t.entidadesIdx.has(p.palavra_indice)), visao);
    const porIndice = new Map(comLogo.map((p) => [`${p.palavra_indice}`, p])); // a marca separada muda o texto ("+ GLOBOPLAY"): a chave é só o índice da palavra
    let pedidos = t.pedidos.map((p) => (p.modelo === "entidade" && !p.logo ? (porIndice.get(`${p.palavra_indice}`) ?? p) : p));
    // 4b) receita de lista (auditoria dos virais §A): itens ditos = itens na tela; a receita muda de vídeo para vídeo e é a que CABE (quadro cheio, letra 72 px, rosto livre)
    const itensDoVideo: ItemDaLista[] = pedidos.filter((p) => p.modelo === "item").map((p) => ({ palavra_indice: p.palavra_indice, texto: p.texto ?? "", numero: Number(p.valor) || 1, encurtavel: enumeracao.itens.some((i) => i.palavra_indice === p.palavra_indice) }));
    if (itensDoVideo.length >= 2) {
      const semItens = pedidos.filter((p) => p.modelo !== "item");
      const escolha = await escolherReceita({ itens: itensDoVideo, palavras: d.palavras, indiceDoVideo: videos().findIndex((x) => x.slug === v.slug), usadas: receitasUsadas, tentar: async (ped) => {
        const rr = await planejarElementos({ palavras: d.palavras, duracaoFinalMs: d.dur, fimGanchoMs: MAX_GANCHO_MS, insercoes: [], rostos, marca: { cor: d.marca.cor, fonte: d.marca.fonte }, estilo: "vidro", llm: null, soAncoras: true, semNumerosAutomaticos: true, quadroCheio: true, ancoras: [...semItens, ...ped] });
        const modelos = new Set(ped.map((x) => x.modelo));
        return { entraram: rr.elementos.filter((x) => modelos.has(x.elemento.modelo)).length, esperados: ped.length };
      } });
      if (escolha.receita) { receitasUsadas.add(escolha.receita); pedidos = [...semItens, ...escolha.pedidos]; }
      gravar(path.join(dir(v.slug), "receita-lista.json"), { escolhida: escolha.receita, nome: escolha.receita ? NOME_DA_RECEITA[escolha.receita] : "nenhuma coube: os itens seguem como a receita 1 e os que não cabem saem", tentativas: escolha.tentativas });
      console.log(`   lista de ${itensDoVideo.length} itens: receita ${escolha.receita ?? "nenhuma"} ${escolha.receita ? `(${NOME_DA_RECEITA[escolha.receita]})` : ""}`);
    }
    // 5) imagens (poucas): Pixabay vídeo > foto > IA conferida (as âncoras vêm do roteiro)
    const min = d.dur / 60_000;
    const consultas2 = new Map<number, string>(t.imagens.filter((x) => x.momento.consulta2).map((x) => [x.palavra_indice, (x.momento.consulta2 as string).toLowerCase().split(/\s+/).slice(0, 4).join(" ")]));
    const ancoras: Ancora[] = t.imagens.map(({ palavra_indice, momento }) => ({ palavra_indice, ini_ms: d.palavras.find((p) => p.indice === palavra_indice)!.ini_ms, tipo: "objeto" as const, literal: (momento.texto || d.palavras.find((p) => p.indice === palavra_indice)!.texto).replace(/[.,!?]/g, ""), consulta: (momento.imagem?.consulta ?? "").toLowerCase().split(/\s+/).slice(0, 4).join(" ") || (momento.texto ?? "").toLowerCase(), cena: momento.imagem?.cena }));
    const duracaoDe = new Map(t.imagens.map((x) => [x.palavra_indice, Math.round((x.momento.duracao_s ?? 1.6) * 1000)]));
    const busca = banco && ancoras.length ? await buscarComOrcamento(banco, consultasDasAncoras(ancoras), {}) : null;
    const pastaFrames = path.join(SAIDA, "comum", v.slug, "quadros");
    const ctx = { banco, visao, pastaFrames, iaMax: Math.max(cotaDeImagens(d.dur).max, Math.ceil(min * MAX_IA_POR_MIN)), clipes: busca?.itens ?? [], fala: d.palavras.map((p) => p.texto).join(" "), palavrasDaFala: d.palavras, consultas2, texto: provedorConfigurado("rapido") };
    const est = ancoras.length ? await resolverEGuardar(v, ancoras, ctx, "1") : ({ escolhas: [], resolvidas: [], recusadasIa: [], fotosWeb: [], acervoUsado: [], auditoria: [], reservas: [] } as Estado);
    // creditos.json: gravado na etapa de render (autor, licença, URL das imagens de banco; para a legenda do post)
    const planoBruto = await planoDeBroll({ palavras: d.palavras, estilo: "mesclado", duracaoFinalMs: d.dur, fimGanchoMs: MAX_GANCHO_MS, biblioteca: (busca?.itens ?? []).map((x) => x.item), cartoes: est.escolhas.filter((x): x is NonNullable<typeof x> => !!x).map((x) => ({ ...x, ...(duracaoDe.get(x.palavra_indice) ? { duracao_ms: duracaoDe.get(x.palavra_indice) } : {}) })), rostos }, null);
    // 6) elementos (com prioridade; a legenda cede lugar) e alternância com as imagens
    // banca 14 (refação, auditoria da Prisma): as vagas de 1 a 3 s viram CARTÃO de frase-chave (45-60% da largura, no lugar livre, sobe de baixo), nunca tela cheia de cor e nunca em cima do rosto
    const destaques = new Set<number>(((r.legenda.plano as { palavras_de_destaque?: { palavra_indice: number }[] } | undefined)?.palavras_de_destaque ?? []).map((x) => x.palavra_indice));
    const iniDe = (i: number) => d.palavras.find((w) => w.indice === i)?.ini_ms ?? 0;
    const protegidas = pedidos.map((p) => ({ ini_ms: iniDe(p.palavra_indice) - 300, fim_ms: iniDe(p.palavra_indice) + (DURACAO_DO_ELEMENTO[p.modelo] ?? 2000) + 300 }));
    const cheias = planoBruto.insercoes.map((i) => ({ ini_ms: i.ini_ms, fim_ms: i.fim_ms }));
    const vagas = vagasDeCobertura({ palavras: d.palavras, duracaoMs: d.dur, fimGanchoMs: MAX_GANCHO_MS, cheias, protegidas, alvoMax: 0, maximoDeVagas: Math.ceil((d.dur / 60_000) * 8), nota: (x) => notaDaVaga(x, d.palavras, destaques, FRASE_DO_CARTAO) });
    const cartoes = vagas.map((x) => pedidoDeCartaoDaVaga(x, d.palavras, destaques)).filter((x): x is NonNullable<typeof x> => !!x);
    const el = await planejarElementos({ palavras: d.palavras, duracaoFinalMs: d.dur, fimGanchoMs: MAX_GANCHO_MS, insercoes: [], rostos, marca: { cor: d.marca.cor, fonte: d.marca.fonte }, estilo: "vidro", llm: null, soAncoras: true, semNumerosAutomaticos: true, quadroCheio: true, ancoras: [...pedidos, ...cartoes] });
    gravar(path.join(dir(v.slug), "vagas.json"), { pedidos_de_cartao: cartoes.map((x) => x.texto), colocados: el.elementos.filter((x) => cartoes.some((c) => c.texto === x.elemento.texto && x.elemento.modelo === "entidade")).length, vagas: vagas.length });
    saltos = planoDeJumpCuts(d.palavras, { duracaoMs: d.dur, fimGanchoMs: MAX_GANCHO_MS, evitar: el.elementos.map((x) => ({ ini_ms: x.ini_ms, fim_ms: x.fim_ms })) });
    rostos = zoomDosRostos(rostosBase, saltos);
    gravar(path.join(dir(v.slug), "jump-cuts.json"), saltos);
    gravar(path.join(dir(v.slug), "rostos-final.json"), rostos);
    const silencioDaLegenda: { ini_ms: number; fim_ms: number }[] = [];
    // a legenda cede o lugar ao elemento; se ela NÃO tem para onde ceder (sem_espaco) ou ficaria por baixo dele, quem sai é o elemento (nunca elemento sobre a legenda)
    const peso: Record<string, number> = { entidade: 0, item: 1, numero_sobe: 2, icone: 3, interrogacao: 3, palavra_chave: 4 };
    for (let volta = 0; volta < 6; volta++) {
      const pos = posicoesDaLegenda(e1, d.t, rostos, el.elementos.map((x) => ({ ini_ms: x.ini_ms, fim_ms: x.fim_ms, rect: x.rect })));
      const cruza = (x: (typeof el.elementos)[number]) => pos.some((b) => b.ini_ms < x.fim_ms && b.fim_ms > x.ini_ms && ((() => { const f = bandaDaLegenda(b.pos); return x.rect.x < f.x + f.w && x.rect.x + x.rect.w > f.x && x.rect.y < f.y + f.h + 12 && x.rect.y + x.rect.h > f.y - 12; })()));
      const ruins = el.elementos.filter(cruza).sort((a, b) => (peso[b.elemento.modelo] ?? 5) - (peso[a.elemento.modelo] ?? 5));
      if (!ruins.length) break;
      const sai = ruins[0];
      if (process.env.R22_DEBUG) console.log("  [volta]", volta, "sai", sai.elemento.modelo, sai.elemento.texto, sai.ini_ms, JSON.stringify(sai.rect), "bandas", JSON.stringify(pos.filter((b) => b.ini_ms < sai.fim_ms && b.fim_ms > sai.ini_ms).map((b) => bandaDaLegenda(b.pos))));
      // antes de tirar o elemento, tenta o TOPO (acima da cabeça, longe da legenda): CTA, entidade e item não saem por falta de lugar embaixo
      const nat = tamanhoDoElemento(sai.elemento as Parameters<typeof tamanhoDoElemento>[0]);
      const rs = rostosNoIntervalo(rostos, sai.ini_ms, sai.fim_ms);
      const proibidos = rs.flatMap((r) => [caixaJusta(r), ...partesSagradas(r)]); // quadro cheio: rosto + cabelo/testa + olhos e boca (a caixa ampliada é só alerta)
      let movido = false;
      if (process.env.R22_DEBUG) console.log("   nat", JSON.stringify(nat), "proibidos", JSON.stringify(proibidos), "rs", rs.length);
      for (const k of [1]) for (const y of [260, 280, 330, 390, 450, 520]) {
        const w = Math.min(Math.round(nat.w * k), 880), h = Math.round(nat.h * k);
        const c = { x: Math.round((1080 - w) / 2), y, w, h };
        if (proibidos.some((q) => c.x < q.x + q.w && c.x + c.w > q.x && c.y < q.y + q.h && c.y + c.h > q.y) || movido) continue;
        const teste = el.elementos.map((x) => (x === sai ? { ...x, rect: c } : x));
        const p2 = posicoesDaLegenda(e1, d.t, rostos, teste.map((x) => ({ ini_ms: x.ini_ms, fim_ms: x.fim_ms, rect: x.rect })));
        const bate = p2.some((b) => b.ini_ms < sai.fim_ms && b.fim_ms > sai.ini_ms && ((() => { const f = bandaDaLegenda(b.pos); return c.x < f.x + f.w && c.x + c.w > f.x && c.y < f.y + f.h + 12 && c.y + c.h > f.y - 12; })()));
        if (process.env.R22_DEBUG) console.log("   tenta", k, y, JSON.stringify(c), "bate", bate, "fmt", conferirFormatacao(sai.elemento, c, sai.estilo, { cor: d.marca.cor, fonte: d.marca.fonte }).ok);
        if (!bate && ["entidade", "item", "numero_sobe", "icone", "palavra_chave", "interrogacao"].includes(sai.elemento.modelo) && conferirFormatacao(sai.elemento, c, sai.estilo, { cor: d.marca.cor, fonte: d.marca.fonte }, { minimos: true }).ok) { sai.rect = c; movido = true; el.descartados.push({ palavra_indice: 0, motivo: `movido_para_o_topo: ${sai.elemento.modelo} ${sai.elemento.texto ?? ""} (${(sai.ini_ms / 1000).toFixed(1)} s)` }); }
      }
      if (movido) continue;
      // auditoria da 14: o LOGO de uma marca citada (GNT, Globoplay) não some por falta de lugar: vai para o terço de baixo (abaixo do queixo, fora do rosto) e a legenda se cala durante o cartão (1 a 2 s)
      if (sai.elemento.logo && sai.elemento.modelo === "entidade") {
        for (const y of [1120, 1180, 1240, 1300]) {
          const c = { x: Math.round((1080 - nat.w) / 2), y, w: nat.w, h: nat.h };
          if (c.y + c.h > 1500 || proibidos.some((q) => c.x < q.x + q.w && c.x + c.w > q.x && c.y < q.y + q.h && c.y + c.h > q.y)) continue;
          if (!conferirFormatacao(sai.elemento, c, sai.estilo, { cor: d.marca.cor, fonte: d.marca.fonte }, { minimos: true }).ok) continue;
          sai.rect = c; movido = true; silencioDaLegenda.push({ ini_ms: sai.ini_ms, fim_ms: sai.fim_ms });
          el.descartados.push({ palavra_indice: 0, motivo: `logo_no_terco_de_baixo: ${sai.elemento.texto ?? ""} (${(sai.ini_ms / 1000).toFixed(1)} s, legenda calada)` });
          break;
        }
        if (movido) continue;
      }
      el.elementos = el.elementos.filter((x) => x !== sai);
      el.descartados.push({ palavra_indice: 0, motivo: `legenda_sem_lugar: ${sai.elemento.modelo} ${sai.elemento.texto ?? ""} (${(sai.ini_ms / 1000).toFixed(1)} s)` });
    }
    // banca 14 (1): a SETA LIGADA à pessoa nas entidades que o falante diz serem dele ("meu", "minha", "eu"); nunca cobre o rosto e só entra onde cabe
    const setas: typeof el.elementos = [];
    let cartoesVistos = 0;
    let silenciosDeSeta = 0;
    for (const x of el.elementos) {
      if (x.elemento.modelo !== "entidade" || x.fundo_cheio || x.elemento.retrato) continue;
      const ped = pedidos.find((q) => q.modelo === "entidade" && q.texto === x.elemento.texto);
      // a seta liga ao falante (a) a entidade que ele diz ser dele ("meu", "minha") e (b) o cartão de frase-chave, que é o que ELE disse (balão com ponteiro), de dois em dois e no máximo 3 por vídeo
      const cartaoDeFrase = !ped && cartoes.some((c) => c.texto === x.elemento.texto) && setas.length < 3 && (cartoesVistos++ % 2 === 0);
      if (!cartaoDeFrase && !(ped && ligadoAoFalante(d.palavras, ped.palavra_indice))) continue;
      // o cartão cai logo abaixo do queixo, perto demais para uma seta: desce o cartão (até o limite da área segura e sem encostar na legenda) até sobrar espaço para ela
      let sl = null as ReturnType<typeof setaDoCartaoAoRosto>;
      let calar = false;
      const rsX = rostosNoIntervalo(rostos, x.ini_ms, x.fim_ms);
      const rect0 = { ...x.rect };
      for (const dy of [0, 40, 80, 120, 160, 200, 240]) {
        const cand = { ...rect0, y: rect0.y + dy };
        if (cand.y + cand.h > 1500) break;
        if (dy > 0) {
          const teste = el.elementos.map((o) => (o === x ? { ...o, rect: cand } : o));
          const p2 = posicoesDaLegenda(e1, d.t, rostos, teste.map((o) => ({ ini_ms: o.ini_ms, fim_ms: o.fim_ms, rect: o.rect })));
          const bate = p2.some((b) => b.ini_ms < x.fim_ms && b.fim_ms > x.ini_ms && (() => { const f = bandaDaLegenda(b.pos); return cand.x < f.x + f.w && cand.x + cand.w > f.x && cand.y < f.y + f.h + 12 && cand.y + cand.h > f.y - 12; })());
          if (process.env.R22_DEBUG) console.log(`   [seta] dy ${dy} bate ${bate}`);
          if (bate) { if (silenciosDeSeta >= 2) continue; calar = true; } else calar = false; // a seta vale a pena: no máximo 2 por vídeo a legenda se cala durante o cartão (como no logo)
        }
        const tent = setaDoCartaoAoRosto(cand, rsX);
        if (tent) { sl = tent; if (dy > 0) x.rect = cand; if (calar) { silenciosDeSeta++; silencioDaLegenda.push({ ini_ms: x.ini_ms, fim_ms: x.fim_ms }); } break; }
      }
      if (process.env.R22_DEBUG) console.log(`   [seta] ${x.elemento.texto} ${(x.ini_ms / 1000).toFixed(1)} s rect ${JSON.stringify(rect0)} rostos ${rsX.length} caixa ${JSON.stringify(rsX[0] ? caixaJusta(rsX[0]) : null)} -> ${sl ? "ok" : "sem seta"}`);
      if (!sl) continue;
      const choca = el.elementos.some((o) => o !== x && o.ini_ms < x.fim_ms && o.fim_ms > x.ini_ms + 300 && !(o.rect.x + o.rect.w <= sl.rect.x || sl.rect.x + sl.rect.w <= o.rect.x || o.rect.y + o.rect.h <= sl.rect.y || sl.rect.y + sl.rect.h <= o.rect.y));
      if (!choca) setas.push({ ini_ms: x.ini_ms + 250, fim_ms: x.fim_ms, estilo: x.estilo, elemento: sl.elemento, rect: sl.rect });
    }
    el.elementos.push(...setas);
    // banca 14 (3): a escala da legenda pela força da palavra (RMS da fala; só da própria voz)
    const arqOrigem14 = listaDeVideos().find((x) => x.slug === v.slug)?.arquivo;
    const forcas = arqOrigem14 ? forcasDaFala(arqOrigem14, d) : new Map<number, number>();
    gravar(path.join(dir(v.slug), "forcas.json"), Object.fromEntries(forcas));
    // auditoria da 14: nenhum cartão sem texto nem imagem vai ao render
    const vazios = el.elementos.filter((x) => elementoVazio(x.elemento));
    if (vazios.length) { el.elementos = el.elementos.filter((x) => !elementoVazio(x.elemento)); for (const x of vazios) el.descartados.push({ palavra_indice: 0, motivo: `cartao_vazio_bloqueado: ${x.elemento.modelo} (${(x.ini_ms / 1000).toFixed(1)} s)` }); }
    const alt = alternarElementosEImagens(planoBruto.insercoes, el.elementos, { duracaoFinalMs: d.dur, contadorSobreImagem: true });
    gravar(path.join(dir(v.slug), "legenda-silencio.json"), silencioDaLegenda);
    gravar(path.join(dir(v.slug), "plano.json"), { ...planoBruto, insercoes: alt.insercoes });
    // auditoria da 13: o destino de TODA imagem planejada (nada some sem registro)
    const funil = funilDasImagens({
      planejadas: r.momentos.filter((m) => m.tipo === "imagem").map((m) => ({ palavra_indice: m.palavra_indice, literal: (m.texto ?? d.palavras.find((p) => p.indice === m.palavra_indice)?.texto ?? "").replace(/[.,!?]/g, ""), fonte: m.imagem?.fonte ?? "nenhuma" })),
      ancoras: ancoras.map((a) => ({ palavra_indice: a.palavra_indice, literal: a.literal })),
      resolvidas: est.resolvidas.map((x) => ({ palavra_indice: x.ancora.palavra_indice, literal: x.ancora.literal, via: x.via })),
      recusadas: est.recusadasIa,
      noPlano: planoBruto.insercoes.map((i) => i.palavra_indice),
      final: alt.insercoes.map((i) => i.palavra_indice),
      descartadasNaAlternancia: alt.descartadas,
    });
    gravar(path.join(dir(v.slug), "imagens-funil.json"), funil);
    for (const l of funil.filter((x) => x.destino !== "no_video")) console.log(`   [imagem some] ${l.literal} (${l.fonte_planejada}) → ${l.destino}: ${l.motivo.slice(0, 120)}`);
    gravar(path.join(dir(v.slug), "elementos.json"), el);
    gravar(path.join(dir(v.slug), "zooms-extra.json"), [...t.zooms, ...saltos]);
    gravar(path.join(dir(v.slug), "pixabay.json"), (busca?.itens ?? []).map((x) => x.clipe));
    gravar(path.join(dir(v.slug), "montagem.json"), { pedidos: pedidos.map((p) => ({ ...p, logo: p.logo ? "(data URI)" : undefined })), limites: t.limites, descartados: el.descartados, alternar: alt, resolvidas: est.resolvidas.map((x) => ({ literal: x.ancora.literal, via: x.via, ...(x.reescrita ? { reescrita: x.reescrita } : {}), ...(x.consulta2 ? { consulta2: x.consulta2 } : {}), vistos: x.vistos.length })), recusadasIa: est.recusadasIa, auditoria: est.auditoria, retrato: retrato ? { nome: retrato.texto, credito: retrato.credito } : null });
    const mot: Record<string, number> = {};
    for (const x of el.descartados) mot[x.motivo.split(":")[0]] = (mot[x.motivo.split(":")[0]] ?? 0) + 1;
    console.log(`${v.slug.slice(0, 28).padEnd(29)} ${pedidos.length} pedidos de elemento → ${el.elementos.length} colocados; ${alt.insercoes.length} imagens; ${t.zooms.length} zooms; enquadre ${Math.round(esc.escala * 100)}%; descartados ${JSON.stringify(mot)}; limites ${t.limites.length}`);
  }
  console.log(`Gasto da banca até aqui: US$ ${(gastoTotal() - inicio).toFixed(3)} (ledger ${gastoTotal().toFixed(2)}).`);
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
/** Banca 14 (Prisma): poster de cada vídeo (1 quadro, JPEG pequeno) para o Safari não mostrar caixa preta antes do play. */
function poster(slug: string): string {
  const saida = path.join(SAIDA, "poster", `${slug}.jpg`);
  const F = path.join(dir(slug), "F.mp4");
  if (existsSync(F)) { mkdirSync(path.dirname(saida), { recursive: true }); try { execFileSync(caminhoFfmpeg(), ["-y", "-loglevel", "error", "-ss", "1.5", "-i", F, "-frames:v", "1", "-vf", "scale=360:-2", "-q:v", "5", saida]); } catch { /* sem poster */ } }
  return `banca-imagens-14/poster/${slug}.jpg`;
}
const playerDe = (slug: string, arq: string, rotulo: string, largura = 270): string => existsSync(path.join(dir(slug), arq)) ? `<figure style="display:inline-block;margin:0 14px 8px 0;vertical-align:top"><figcaption><b>${rotulo}</b></figcaption><video controls playsinline preload="metadata" poster="${poster(slug)}" style="width:${largura}px;background:#000" src="banca-imagens-14/V/${slug}/${arq}"></video><br><a href="banca-imagens-14/V/${slug}/${arq}">abrir o arquivo</a></figure>` : "";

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
  return `banca-imagens-14/checagem/${slug}.jpg`;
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

/** O que os elementos realmente cobrem: o retângulo do rosto, olhos e boca (o que NÃO pode ser coberto) e a caixa ampliada (cabelo, pescoço, peito logo abaixo do queixo), a 5 quadros por segundo. */
function coberturaReal(slug: string): { rosto: number; olhosBoca: number; ampliada: number; quadros: number } {
  const b = ler<{ elementos?: { ini_ms: number; fim_ms: number; rect: { x: number; y: number; w: number; h: number } }[]; insercoes?: { ini_ms: number; fim_ms: number; cobertura: string }[] }>(path.join(dir(slug), "broll.json"));
  const rs = rostosDoVideo(slug);
  const hit = (a: { x: number; y: number; w: number; h: number }, c: { x: number; y: number; w: number; h: number } | null | undefined) => !!c && a.x < c.x + c.w && a.x + a.w > c.x && a.y < c.y + c.h && a.y + a.h > c.y;
  let rosto = 0, olhosBoca = 0, ampliada = 0, quadros = 0;
  for (const e of (b.elementos ?? []).filter((x) => !(x.rect.w >= 1080 && x.rect.h >= 1920))) for (let t = e.ini_ms; t < e.fim_ms; t += 200) {
    if ((b.insercoes ?? []).some((i) => i.cobertura === "tela_cheia" && t >= i.ini_ms && t < i.fim_ms)) continue;
    const a = [...rs].reverse().find((x) => x.t_ms <= t) ?? rs[0];
    if (!a?.rostos.length) continue;
    quadros++;
    if (a.rostos.some((r) => hit(e.rect, r.rosto))) rosto++;
    if (a.rostos.some((r) => hit(e.rect, r.olhos) || hit(e.rect, r.boca))) olhosBoca++;
    if (a.rostos.some((r) => hit(e.rect, caixaDoRosto(r)))) ampliada++;
  }
  return { rosto, olhosBoca, ampliada, quadros };
}

const rostosDoVideo = (slug: string): RostosNoFinal[] => ler<RostosNoFinal[]>(path.join(dir(slug), "rostos-final.json"));

function pagina() {
  const esc = (t: unknown) => String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
  const NUM = (() => { try { const f = path.join(DADOS, "data/qualidade/r22/referencias/momentos-v3"); const R = readdirSync(f).filter((x) => x.endsWith(".json")).map((x) => ler<{ numeros?: { elementos_min: number; imagens_min: number; pct_tempo_codigo: { rosto: number } } }>(path.join(f, x))).filter((x) => x.numeros); const med = (v: number[]) => [...v].sort((a, b) => a - b)[Math.floor((v.length - 1) / 2)]; return { n: R.length, comb: med(R.map((r) => r.numeros!.elementos_min + r.numeros!.imagens_min)), rosto: med(R.map((r) => r.numeros!.pct_tempo_codigo.rosto)) }; } catch { return null; } })();
  const linhasResumo: string[] = [];
  const linhasFunil: string[] = [];
  const secoes = videos().map((v, n) => {
    const r = roteiroDe(v.slug);
    const d = dadosDe(v.slug);
    const m = ler<{ duracao_s: number; imagens: number; elementos: number; rosto_coberto: { quadros: number; cobertos: number }; trocas_por_min: number; pct_pessoa?: number }>(path.join(dir(v.slug), "medidas-F.json"));
    const mont = ler<{ pedidos: { modelo: string; texto?: string; cta?: boolean }[]; limites: string[]; descartados: { palavra_indice: number; motivo: string }[]; retrato: { nome: string; credito: string } | null; resolvidas: { literal: string; via: string }[] }>(path.join(dir(v.slug), "montagem.json"));
    const b = ler<{ elementos?: { ini_ms: number; fim_ms: number; rect: { x: number; y: number; w: number; h: number }; elemento: { modelo: string; texto?: string } }[]; insercoes?: { ini_ms: number; fim_ms: number }[] }>(path.join(dir(v.slug), "broll.json"));
    const els = b.elementos ?? [];
    const min = m.duracao_s / 60;
    const ctaTextos = mont.pedidos.filter((p) => p.cta).map((p) => p.texto ?? "");
    const ctasNaTela = els.filter((e) => ctaTextos.includes(e.elemento.texto ?? "")).length;
    const sobrepostos = els.filter((e, i) => els.some((o, j) => j > i && o.ini_ms < e.fim_ms - 150 && o.fim_ms > e.ini_ms)).length;
    const empilhado = tempoEmpilhadoMs(b.insercoes ?? [], els);
    const textos = els.map((e) => (e.elemento.texto ?? "").toLowerCase()).filter(Boolean);
    const repetidos = textos.filter((t, i) => textos.indexOf(t) !== i).length;
    const ver = existsSync(path.join(SAIDA, "auditoria", "verificacao-elementos.json")) ? ler<{ video: string; texto_nao_cabe: unknown[]; sobre_a_legenda: unknown[] }[]>(path.join(SAIDA, "auditoria", "verificacao-elementos.json")).find((x) => x.video === v.slug) : null;
    const L = r.legenda.plano;
    const gp = posicaoDoGanchoDaEdicao(ler<EdicaoVideo>(path.join(dir(v.slug), "edicao-C.json")), rostosDoVideo(v.slug));
    const nada = r.momentos.filter((x) => x.tipo === "nada").length;
    const zooms = existsSync(path.join(dir(v.slug), "zooms-extra.json")) ? ler<unknown[]>(path.join(dir(v.slug), "zooms-extra.json")).length : 0;
    const combinados = Math.round(((m.imagens + m.elementos) / min) * 10) / 10;
    linhasResumo.push(`<tr><td>${esc(v.slug.slice(0, 22))}</td><td>${combinados}</td><td>${m.elementos} (${(m.elementos / min).toFixed(1)}/min)</td><td>${m.imagens}</td><td>${esc(r.gancho_texto)} (0–2 s ✓)</td><td>${ctasNaTela}/${ctaTextos.length}</td><td>${m.rosto_coberto.cobertos}/${m.rosto_coberto.quadros}</td><td>${(() => { const f = path.join(dir(v.slug), "legenda-receita.json"); return existsSync(f) ? esc(ler<{ escolha: { receita: string } }>(f).escolha.receita) : "—"; })()}</td></tr>`);
    {
      const rz = r as unknown as { cota?: { imagens: number; metaforas: number }; delta?: { trilhas?: unknown[] }; impactos?: unknown[] };
      const mz = mont as unknown as { resolvidas?: { literal: string; via: string; reescrita?: string; consulta2?: string }[]; recusadasIa?: { literal: string; motivo: string }[]; limites: string[] };
      const por = (via: string) => (mz.resolvidas ?? []).filter((x) => x.via === via).length;
      linhasFunil.push(`<tr><td>${esc(v.slug.slice(0, 22))}</td><td>${rz.cota?.imagens ?? 0} (${rz.cota?.metaforas ?? 0} metáfora)</td><td>${(mz.resolvidas ?? []).length}</td><td>banco ${por("banco")} · foto ${por("foto_web")} · acervo ${por("acervo")} · IA ${por("ia")} · só elemento/rosto ${por("elemento") + por("rosto")}</td><td>${(mz.resolvidas ?? []).filter((x) => x.reescrita).length} / ${(mz.resolvidas ?? []).filter((x) => x.consulta2).length}</td><td>${(mz.recusadasIa ?? []).map((x) => esc(x.literal + ": " + x.motivo)).join("; ") || "—"}</td><td>${m.imagens}</td><td>${rz.delta?.trilhas?.length ?? 0} trilha(s), ${rz.impactos?.length ?? 0} impacto(s)</td></tr>`);
    }
    const checks = [
      ["1. CTA protegido", ctaTextos.length ? `${ctasNaTela} de ${ctaTextos.length} CTA(s) do roteiro na tela (${ctaTextos.map(esc).join(", ")})` : "a fala não tem CTA", ctasNaTela === ctaTextos.length],
      ["2. Gancho em 0–2 s", `“${esc(r.gancho_texto)}” desde 0 s${gp ? ` (posição: ${gp.onde.replace(/_/g, " ")}, letra ${Math.round(gp.escala * 100)}%)` : ""}`, true],
      ["3. Um elemento principal por beat", `${sobrepostos} elementos sobrepostos entre si; ${Math.round(empilhado)} ms de elemento sobre imagem`, sobrepostos === 0 && empilhado === 0],
      ["4. Sem redundância", `${repetidos} texto(s) repetido(s) entre os elementos`, repetidos === 0],
      ["5. Pessoas e livros", mont.retrato ? `Sabrina Sato com foto e crédito “${esc(mont.retrato.credito)}”` : r.pessoas.length ? "pessoa pública em nome + selo" : "sem pessoa pública; livros só os confirmados + “E MAIS”", true],
      ["6. Material real antes de Pixabay", `${m.imagens} imagem(ns); ${mont.limites.length ? esc(mont.limites.join("; ")) : "nenhum material indisponível"}; capas por zoom/recorte do próprio vídeo`, true],
      ["7. Série por founder", `série ${esc((r.serie?.serie ?? "—"))}: ${L ? `receita ${esc(L.receita.posicao.replace(/_/g, " "))} · ${esc(L.receita.entrada.replace(/_/g, " "))}` : "—"}`, true],
      ["8. Movimento nos “nada”", `${nada} momentos “nada”; ${zooms} punch-ins/zooms aplicados (${(zooms / min).toFixed(1)}/min)`, zooms > 0],
    ];
    return `<section class="par" data-slug="${v.slug}"><h2>Vídeo ${n + 1} · ${esc(v.slug)} <small>${Math.round(m.duracao_s)} s</small></h2>
${playerDe(v.slug, "F.mp4", "SEM música (só a fala)")}${playerDe(v.slug, "F-musica.mp4", "COM música (ouça este)")}
<table><tr><th>medida</th><th>valor</th></tr>
<tr><td>elementos + imagens por minuto</td><td><b>${combinados}</b> (${m.elementos} elementos, ${m.imagens} imagens)${NUM ? ` <span class="mut">· referência dos virais: mediana ${NUM.comb.toFixed(1)}; não é meta</span>` : ""}</td></tr>
<tr><td>rosto coberto por elemento</td><td>${(() => { const c = coberturaReal(v.slug); return `retângulo do rosto: <b>${c.rosto}</b>; olhos ou boca: <b>${c.olhosBoca}</b>; caixa ampliada (pescoço e peito abaixo do queixo): ${c.ampliada} de ${c.quadros} quadros com elemento`; })()} <span class="mut">(medidor do render: ${m.rosto_coberto.cobertos}/${m.rosto_coberto.quadros})</span></td></tr>
<tr><td>enquadre</td><td>${(() => { const ef = existsSync(path.join(dir(v.slug), "enquadre.json")) && readFileSync(path.join(dir(v.slug), "enquadre.json"), "utf8").trim() !== "null" ? ler<{ escala: number }>(path.join(dir(v.slug), "enquadre.json")).escala : 1; return ef < 0.999 ? `aberto a ${Math.round(ef * 100)}% (o vídeo menor sobre o próprio desfocado)${Math.abs(ef - r.enquadre.escolhido.escala) > 0.01 ? ` — o roteiro previa ${Math.round(r.enquadre.escolhido.escala * 100)}%, abri mais porque o CTA e a foto não cabiam` : ""}` : "o de sempre"; })()}</td></tr>
<tr><td>texto que não cabe / elemento sobre a legenda</td><td>${ver ? `${ver.texto_nao_cabe.length} / ${ver.sobre_a_legenda.length}` : "—"}</td></tr>
<tr><td>elementos pedidos pelo roteiro que não couberam</td><td>${mont.descartados.length ? mont.descartados.map((x) => esc(x.motivo)).join("; ") : "nenhum"}</td></tr></table>
<h3>Legenda deste vídeo (os 6 botões)</h3>${L ? `<p>Contexto <b>${esc(L.contexto.replace(/_/g, " "))}</b> · posição ${esc(L.receita.posicao.replace(/_/g, " "))} <span class="mut">(na prática a posição segue o rosto)</span> · escala <b>${esc(L.receita.escala.nome)}</b> · entrada ${esc(L.receita.entrada.replace(/_/g, " "))} <span class="mut">(não aplicada: a entrada segue a do motor)</span> · destaque <b>${esc(L.receita.destaque.replace(/_/g, " "))}</b> · fundo ${esc(L.receita.fundo.replace(/_/g, " "))}. Cor de acento ${L.acento.marca}${L.acento.mudou ? ` → <b>${L.acento.texto}</b> (contraste ≥ 4,5:1)` : " (já passa)"}.</p>` : "<p>—</p>"}
<h3>O que cumpriu das 8 correções</h3><ul>${checks.map(([t, x, ok]) => `<li>${ok ? "✓" : "<b style=\"color:#b3261e\">✗</b>"} <b>${t}</b>: ${x}</li>`).join("")}</ul>
<p class="mut"><b>Virais usados como receita:</b> ${esc(momentosCitados(v.slug))}</p>
${mont.limites.length ? `<p style="color:#b3261e"><b>Limites neste vídeo:</b> ${mont.limites.map(esc).join("; ")}</p>` : ""}
<details><summary>Quadro de checagem das zonas</summary><img src="${checagem(v.slug)}" alt="zonas" style="max-width:260px;border-radius:8px"></details></section>`;
  }).join("\n");
  // receita de legenda por vídeo (catálogo da Prisma) e porta de qualidade (medir.py nos F.mp4)
  const linhasReceita = videos().map((v) => {
    const f = path.join(dir(v.slug), "legenda-receita.json");
    if (!existsSync(f)) return `<tr><td>${esc(v.slug.slice(0, 22))}</td><td colspan="5">sem receita</td></tr>`;
    const x = ler<{ receita: string; sobrescrita?: string; contexto_pelo_conteudo: { contexto: string; motivo: string; origem: string }; escolha: { contextoUsado: string; trocouDeContexto: boolean; vetadas: { id: string; motivo: string }[] }; visual: { acento: string; contraste: number; alertas: string[] }; fonte: { pedida: string; substituicao?: string }; aproximacoes: string[] }>(f);
    const rc = receitaDeLegenda(x.receita);
    return `<tr><td>${esc(v.slug.slice(0, 22))}</td><td><b>${esc(x.receita)}</b>${x.sobrescrita ? " (sobrescrita pelo produto)" : ""}<br><small class="mut">${rc ? esc(rc.nome) : ""}</small></td><td>${esc(x.contexto_pelo_conteudo.contexto)}${x.escolha.trocouDeContexto ? ` → ${esc(x.escolha.contextoUsado)}` : ""}<br><small class="mut">${esc(x.contexto_pelo_conteudo.motivo)} (${esc(x.contexto_pelo_conteudo.origem)})</small></td><td>${esc(x.fonte.pedida)}${x.fonte.substituicao ? `<br><small class="mut">${esc(x.fonte.substituicao)}</small>` : ""}<br>grifo: ${esc(rc?.grifo.mecanismo ?? "")} ${esc(x.visual.acento)} (${x.visual.contraste}:1)</td><td>${x.escolha.vetadas.map((q) => `${esc(q.id)}: ${esc(q.motivo)}`).join("<br>") || "—"}</td><td><small>${x.aproximacoes.map(esc).join("; ") || "—"}</small></td></tr>`;
  });
  /** A cobertura do grifo no .ass: das janelas de palavra falada, quantas têm o grifo (cor, peso, escala, luz ou a pílula da camada 1). */
  const grifoDoAss = (slug: string): string => {
    const f = path.join(dir(slug), "trabalho-F", "legenda.ass");
    if (!existsSync(f)) return "—";
    const linhas = readFileSync(f, "utf8").split("\n");
    const base = linhas.filter((l) => /^Dialogue: 0,.*,Legenda,/.test(l));
    const pil = new Set(linhas.filter((l) => /^Dialogue: 1,.*,Pilula,/.test(l)).map((l) => l.split(",")[1]));
    const com = base.filter((l) => /\\(1c&H|fn|fscx|alpha&H(?!00))/.test(l) || pil.has(l.split(",")[1])).length;
    return `${com}/${base.length} janelas (${base.length ? Math.round((100 * com) / base.length) : 0}%)`;
  };
  const mediana = (a: number[]) => { const o = [...a].sort((x, y) => x - y); return o.length ? o[Math.floor(o.length / 2)] : 0; };
  const linhasMedidas = videos().map((v) => {
    const f = path.join(SAIDA, "medir-py", `${v.slug}.json`);
    if (!existsSync(f)) return `<tr><td>${esc(v.slug.slice(0, 22))}</td><td colspan="7">medir.py não rodado</td></tr>`;
    const j = ler<{ duracao_s: number; cortes_min: number; imagens_min: number; imagens: unknown[]; elementos: { h: number; area_pct: number; dur: number; texto: string }[]; pct_tempo: { rosto: number; elemento: number; imagem: number } }>(f);
    const m = ler<{ elementos: number; imagens: number; rosto_coberto: { cobertos: number; quadros: number } }>(path.join(dir(v.slug), "medidas-F.json"));
    const min = j.duracao_s / 60;
    const grandes = j.elementos.filter((e) => e.area_pct >= 1 && e.h >= 0.03);
    const hs = grandes.map((e) => e.h * 100);
    const zoomsN = existsSync(path.join(dir(v.slug), "zooms-extra.json")) ? ler<unknown[]>(path.join(dir(v.slug), "zooms-extra.json")).length : 0;
    const c = coberturaReal(v.slug);
    const bom = (ok: boolean) => (ok ? "✓" : "✗");
    return `<tr><td>${esc(v.slug.slice(0, 22))}</td><td>${(m.elementos / min).toFixed(1)} ${bom(m.elementos / min >= 10)}</td><td>${(m.imagens / min).toFixed(1)} ${bom(m.imagens / min >= 3.5)}</td><td>${j.cortes_min} ${bom(j.cortes_min >= 4.6)}<br><small class="mut">+ ${zoomsN} zooms/punch-ins</small></td><td>${hs.length ? `${mediana(hs).toFixed(1)}% (≥3,5% ${bom(Math.min(...hs) >= 3.5)})` : "—"}</td><td>${j.pct_tempo.rosto}% rosto · ${j.pct_tempo.elemento}% elemento · ${j.pct_tempo.imagem}% imagem</td><td>rosto ${c.rosto} · olhos/boca ${c.olhosBoca} · ampliada ${c.ampliada}/${c.quadros}</td><td>${grifoDoAss(v.slug)}</td></tr>`;
  });
  const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Banca do vídeo 13</title>
<style>:root{--bg:#f7f5f1;--card:#fff;--tx:#1d1b18;--mut:#6b655c;--li:#e4dfd6}@media (prefers-color-scheme:dark){:root:not([data-theme="light"]){--bg:#151412;--card:#1f1d1a;--tx:#ece8e1;--mut:#a39d93;--li:#34312c}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--tx);font:15px/1.5 -apple-system,system-ui,sans-serif}main{max-width:900px;margin:0 auto;padding:24px 16px 80px}
.par{background:var(--card);border:1px solid var(--li);border-radius:14px;padding:16px;margin:16px 0;overflow-x:auto}video{width:100%;max-width:420px;max-height:75vh;background:#000;border-radius:10px;margin:8px 0}table{border-collapse:collapse;width:100%;font-size:13px}th,td{border-bottom:1px solid var(--li);padding:5px 6px;text-align:left;vertical-align:top}.mut{color:var(--mut)}h2 small{color:var(--mut);font-weight:400}</style></head><body><main>
<h1>Banca do vídeo 14 · v3.5 (roteiro 14: rosto 60-70%, elementos que sobem, música por tom)</h1>
<p class="mut" style="background:#fff8e1;border:1px solid #e0c060;border-radius:8px;padding:8px 12px"><b>Como ver e ouvir:</b> cada vídeo tem dois players, <b>SEM música</b> (só a fala) e <b>COM música</b> (ouça este). Se algum não tocar no Safari, abra pelo servidor local: no terminal, <code>python3 scripts/servir-banca.py</code> (na pasta do projeto) e acesse <code>http://localhost:8765/banca-video-14.html</code>; também funciona direto pelo arquivo (file://). A v3.4 continua em <code>banca-video-14-v3-4.html</code>.</p>
<p class="mut">Cinco vídeos, uma versão por vídeo, sem música e sem juiz. Gerada do roteiro 12 (roteiro 11 + delta de imagens, metáforas, trilha e impactos), com o gate liberado. Quadro cheio (sem encolher o vídeo), legenda por receita do catálogo, mínimos de tamanho (letra ≥ 72 px, ícone ≥ 240 px, cartão 45–60% da largura), enumeração um a um. Imagens: Pixabay estrito; IA literal com o juiz de “genérica” relaxado por decisão do Bruno (basta mostrar o substantivo).</p>
<h2>Resumo</h2><table><tr><th>vídeo</th><th>elementos+imagens/min</th><th>elementos</th><th>imagens</th><th>gancho</th><th>CTA na tela</th><th>rosto coberto</th><th>legenda</th></tr>${linhasResumo.join("")}</table>
<h2>Receita de legenda por vídeo (catálogo dos virais; o motor RECOMENDA, o produto pode sobrescrever em legenda-receita.json)</h2><table><tr><th>vídeo</th><th>receita</th><th>contexto pelo conteúdo</th><th>fonte e grifo</th><th>receitas vetadas</th><th>o que não é como o viral</th></tr>${linhasReceita.join("")}</table>
<h2>Medidas contra os virais (medir.py nos F.mp4; viral: elementos 10/min, imagens 3,5/min, cortes 4,6/min, letra do elemento ≥ 3,5% da altura)</h2><table><tr><th>vídeo</th><th>elementos/min</th><th>imagens/min</th><th>cortes/min (medir.py)</th><th>altura do texto dos elementos (mediana, OCR)</th><th>tempo na tela</th><th>cobertura do rosto (olhos/boca devem ser 0)</th><th>grifo da legenda</th></tr>${linhasMedidas.join("")}</table>
<p class="mut">O OCR do medir.py também lê linhas de legenda como elemento; os números de elementos/min acima são os do planejador (elementos colocados), e as imagens/min são as inseridas no vídeo. Cortes: só corte seco medido; zoom e punch-in aparecem à parte.</p>
<h2>Fontes das imagens (vão na legenda do post, nunca no quadro)</h2><ul>${videos().flatMap((v) => { const f = path.join(dir(v.slug), "creditos.json"); return existsSync(f) ? ler<{ fonte: string; autor: string; licenca: string; pagina: string }[]>(f).map((c) => `<li>${esc(v.slug.slice(0, 18))} · ${esc(c.fonte)}: ${esc(c.autor)}, ${esc(c.licenca)} (<a href="${esc(c.pagina)}">fonte</a>)</li>`) : []; }).join("") || "<li>nenhuma imagem de banco entrou neste lote; só imagens sem crédito (CC0, Pixabay) ou IA literal</li>"}</ul>
<h2>Funil de imagens por vídeo</h2><table><tr><th>vídeo</th><th>no roteiro</th><th>âncoras resolvidas</th><th>de onde veio</th><th>cena sem pessoa / 2ª consulta</th><th>IA recusada (motivo)</th><th>na tela</th><th>trilha e impactos</th></tr>${linhasFunil.join("")}</table>
<h2>Limites honestos</h2><ul>
<li><b>Imagens:</b> acervo e prints dos founders continuam inexistentes (img2614: o “print de venda” cai para banco e, se preciso, IA literal sem rosto); a imagem que a visão recusar nas duas consultas de banco vira IA conferida; o que a visão recusar na IA volta a elemento ou rosto. A aprovação é do Bruno.</li>
<li><b>Legenda:</b> a receita vem do catálogo dos virais (Prisma), escolhida pelo CONTEÚDO da fala e nunca repetida entre os 5 vídeos; o grifo é constante (a palavra falada, nunca artigo ou conector). Fica de fora: pop de 0,1 s da pílula, caixa que cresce palavra a palavra, contador de número na legenda, a receita 10 (gigante em tela de cor, pergunta ao Bruno) e Inter Tight / Inter 900 / Plus Jakarta 700 (usei os pesos mais próximos que existem em assets/fonts; o itálico serifado é sintetizado). 4 dos 5 vídeos caíram no mesmo contexto do roteiro 11, e a reclassificação pelo conteúdo ainda deixou 3 em “relato/saúde”: por isso 1 troca para o contexto vizinho “marca premium”. A aprovação visual é do Bruno.</li>
<li><b>Imagens:</b> o juiz de “genérica” foi relaxado só no degrau da IA literal; mesmo assim substantivos abstratos (país, clima, tempo, candidato, partido) são recusados porque a imagem não MOSTRA o substantivo, e o “partido” traz bandeira (símbolo nacional). O resultado está na coluna “IA recusada” do funil. A meta de 3,5/min dos virais só se alcança com acervo do founder ou com substantivos concretos (uma 3ª rodada do delta pediria só objetos).</li>
<li><b>Quadro cheio:</b> o vídeo nunca encolhe; olhos, boca e rosto ficam em 0 cobertos, mas a caixa ampliada (pescoço, peito logo abaixo do queixo) é tocada por alguns elementos (coluna de cobertura). No pets o rosto ocupa o quadro e não há faixa para legenda e elemento ao mesmo tempo: poucas entidades entram (“se não cabe, não entra”).</li>
<li><b>Cortes e elementos por minuto:</b> abaixo dos virais (ver a tabela de medidas); o motor não aumenta a densidade sem melhorar a ideia (princípio do Bruno).</li>
<li><b>Trilha de 3 ícones e contador junto da imagem:</b> a trilha só entra onde a fala lista 3 itens e substitui 2 ou mais elementos; o contador (número que sobe) convive com a imagem da mesma ideia.</li>
<li><b>Gancho em tela cheia na cor da marca</b> (Reel DdKae1xzRao, 1 palavra a cada 0,65 s): NÃO feito; o Bruno já reprovou cartão roxo e tela de cor; fica como pergunta.</li>
<li><b>Símbolos:</b> só os desenhados (gráfico caindo, urna, calendário, escudo, balão, seta); a metáfora concreta (imagem de 0,7–2 s) substitui o símbolo abstrato quando o roteiro a propõe.</li>
<li><b>Entidades:</b> logos só do cache/web conferidas pela visão (GNT e Globoplay, Dog House Brasil, China e Menopausa Leve ficaram só com o nome em serifa); “GNT · GLOBOPLAY” fundido vai só como nome.</li>
<li><b>CTA:</b> “NO GLOBOPLAY E GNT” no pets sem o verbo “assista” (a fala não o diz); “+N” dos livros aparece como “E MAIS” (sem número).</li>
<li><b>Cor de acento:</b> derivada; a da estética e a dos pets são provisórias.</li>
<li>O tempo vem do Whisper (±0,1–0,2 s); não ouvi o áudio.</li></ul>
<h2>Reel novo DeK988mxoYq (Nathan Nazareth, horizontal)</h2><p>Lido (Parte 3b da análise): 4ª família, ensaio de tipografia cinética sobre B-roll cinematográfico. <b>Usado agora:</b> nada além da regra “palavra abstrata = símbolo/metáfora concreta, nunca caixa repetindo a palavra”, que o roteiro já seguia. <b>Aplicado na banca 12:</b> metáfora concreta de 0,7–2 s por abstrata, lista de 3 itens = 3 ícones com seta desenhada, hierarquia de escala na legenda (1 palavra 3–5× maior), uma batida de legenda dentro da cena, contador que muda junto da imagem. <b>Não copiado</b> (regra nossa): 34 cortes/min, sumiço do rosto por ~25 s, enquadre horizontal.</p>
${secoes}
</main></body></html>`;
  const arq = path.join(DADOS, "data/qualidade/r22/banca-video-14.html");
  writeFileSync(arq, html);
  console.log(`Página em ${arq}`);
}

function medir() {
  const gastoDe = (slug: string) => Math.round(1e4 * ler<{ tarefa: string; dolares: number }[]>(path.join(DADOS, "data/qualidade/r22/gasto.json")).filter((g) => g.tarefa.startsWith("lente:r22:banca14") && g.tarefa.endsWith(slug)).reduce((s, g) => s + g.dolares, 0)) / 1e4;
  const linhas: unknown[] = [];
  for (const v of videos()) {
    const m = ler<{ duracao_s: number; imagens: number; elementos: number; pct_imagem_ou_elemento: number; rosto_coberto: unknown; trocas_por_min: number; maior_ausencia_ms?: number; pct_pessoa?: number }>(path.join(dir(v.slug), "medidas-F.json"));
    const t = existsSync(path.join(dir(v.slug), "tempos.json")) ? ler<Record<string, unknown>>(path.join(dir(v.slug), "tempos.json")) : {};
    const min = m.duracao_s / 60;
    linhas.push({ video: v.slug, duracao_s: m.duracao_s, apoios: m.imagens, apoios_por_min: Math.round((m.imagens / min) * 10) / 10, combinados_por_min: Math.round(((m.imagens + m.elementos) / min) * 10) / 10, elementos: m.elementos, elementos_por_min: Math.round((m.elementos / min) * 10) / 10, pct_pessoa_na_tela: m.pct_pessoa ?? null, rosto_coberto: m.rosto_coberto, tempos: t, gasto_do_video_usd: gastoDe(v.slug) });
  }
  gravar(path.join(SAIDA, "medidas-banca14.json"), linhas);
  for (const l of linhas as { video: string; apoios_por_min: number; elementos_por_min: number; pct_pessoa_na_tela: number | null; rosto_coberto: unknown; gasto_do_video_usd: number }[]) console.log(`${l.video.slice(0, 26).padEnd(27)} apoios ${String(l.apoios_por_min).padStart(5)}/min  elementos ${String(l.elementos_por_min).padStart(5)}/min  combinados ${String((l as unknown as { combinados_por_min: number }).combinados_por_min).padStart(5)}/min  pessoa na tela ${l.pct_pessoa_na_tela}%  rosto coberto ${JSON.stringify(l.rosto_coberto)}  US$ ${l.gasto_do_video_usd}`);
  console.log(`Gasto acumulado: US$ ${gastoTotal().toFixed(4)}.`);
}


/** Banca 14: seções que a página 13 não tinha: comparação com a 12 nas crises financeiras, funil de imagens, música e tique por vídeo, medir.py e a marca de INÉDITO. Roda DEPOIS de `pagina` e `medir`. */
function extras14() {
  const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const arq = path.join(DADOS, "data/qualidade/r22/banca-video-14.html");
  let html = readFileSync(arq, "utf8");
  const pastaC = path.join(SAIDA, "comparacao");
  mkdirSync(pastaC, { recursive: true });
  const ffm = (entrada: string, t: number, saida: string) => execFileSync(caminhoFfmpeg(), ["-y", "-loglevel", "error", "-ss", String(t), "-i", entrada, "-frames:v", "1", "-vf", "scale=300:-2", "-q:v", "3", saida]);
  // 1) comparação 12 x 14 nas crises financeiras (estética, 30 a 37 s): os bullets 01-04 TÊM de voltar
  const slugE = "estetica-draerickamarinho-18112319633013873";
  const F12 = path.join(DADOS, "data/qualidade/r22/banca-imagens-12/V", slugE, "F.mp4");
  const F14 = path.join(dir(slugE), "F.mp4");
  const itensDe = (arqEl: string) => (existsSync(arqEl) ? ler<{ elementos: { ini_ms: number; fim_ms: number; elemento: { modelo: string; texto?: string; valor?: string } }[] }>(arqEl).elementos.filter((x) => x.elemento.modelo === "item" && x.ini_ms >= 29_000 && x.ini_ms <= 38_000) : []);
  const i12 = itensDe(path.join(DADOS, "data/qualidade/r22/banca-imagens-12/V", slugE, "elementos.json"));
  const i14 = itensDe(path.join(dir(slugE), "elementos.json"));
  const tempos = [30.9, 32.0, 33.1, 34.6];
  let cmp = "";
  if (existsSync(F12) && existsSync(F14)) {
    tempos.forEach((t, k) => { ffm(F12, t, path.join(pastaC, `12-${k}.jpg`)); ffm(F14, t, path.join(pastaC, `14-${k}.jpg`)); });
    const linha = (n: string) => `<tr><th>${n}</th>${tempos.map((_, k) => `<td><img src="banca-imagens-14/comparacao/${n}-${k}.jpg" style="width:100%;border-radius:8px"></td>`).join("")}</tr>`;
    cmp = `<section class="par"><h2>Comparação com a banca 12 nas crises financeiras (estética, ~31 a 35 s)</h2>
<p>${i14.length >= 4 ? "<b style=\"color:#1b7f3a\">✓ os bullets 01-04 voltaram</b>" : `<b style="color:#b3261e">✗ só ${i14.length} de 4 itens na banca 14</b>`}: banca 12 tinha ${i12.length} itens (${i12.map((x) => `${x.elemento.valor} ${esc(x.elemento.texto ?? "")}`).join(", ") || "—"}); banca 14 tem ${i14.length} (${i14.map((x) => `${x.elemento.valor} ${esc(x.elemento.texto ?? "")} em ${(x.ini_ms / 1000).toFixed(1)} s`).join(", ") || "—"}).</p>
<table style="width:100%;table-layout:fixed">${linha("12")}${linha("14")}</table></section>`;
  }
  gravar(path.join(SAIDA, "comparacao-crises.json"), { itens_banca12: i12.length, itens_banca14: i14.length, voltaram: i14.length >= 4 });
  // 2) funil de imagens, música e tique, medir.py e rosto na tela, por vídeo
  const linhasFunil: string[] = [];
  const linhasMed: string[] = [];
  const blocosSom: string[] = [];
  for (const v of videos()) {
    const funil = existsSync(path.join(dir(v.slug), "imagens-funil.json")) ? ler<{ literal: string; fonte_planejada: string; destino: string; motivo: string }[]>(path.join(dir(v.slug), "imagens-funil.json")) : [];
    for (const f of funil) linhasFunil.push(`<tr><td>${esc(v.slug.slice(0, 18))}</td><td>${esc(f.literal || "—")}</td><td>${esc(f.fonte_planejada)}</td><td><b>${esc(f.destino)}</b></td><td>${esc(f.motivo.slice(0, 200))}</td></tr>`);
    const mp = path.join(SAIDA, "medir-py", `${v.slug}.json`);
    const mf = path.join(dir(v.slug), "medidas-F.json");
    if (existsSync(mp) && existsSync(mf)) {
      const a = ler<{ duracao_s: number; cortes_min: number; elementos_min: number; imagens_min: number; legenda_altura: number; pct_tempo: { rosto: number; elemento: number; imagem: number } }>(mp);
      const b = ler<{ pct_pessoa?: number; imagens: number; elementos: number; rosto_coberto: { cobertos: number; quadros: number } }>(mf);
      const jc = existsSync(path.join(dir(v.slug), "jump-cuts.json")) ? ler<unknown[]>(path.join(dir(v.slug), "jump-cuts.json")).length : 0;
      linhasMed.push(`<tr><td>${esc(v.slug.slice(0, 22))}${v.slug === INEDITO || v.slug === INEDITO_CRU ? " <b style=\"color:#6a1b9a\">INÉDITO</b>" : ""}</td><td>${a.duracao_s.toFixed(0)} s</td><td>${a.cortes_min}</td><td>${(jc * 2 * 60 / a.duracao_s).toFixed(1)}</td><td>${a.elementos_min}</td><td>${(b.imagens / (a.duracao_s / 60)).toFixed(1)}</td><td><b>${b.pct_pessoa ?? "—"}%</b></td><td>${a.pct_tempo.rosto}%</td></tr>`);
    }
    const mu = path.join(dir(v.slug), "musica.json");
    if (existsSync(mu)) {
      const m = ler<{ tom: string; escolhida: string; candidatas: { id: string; titulo: string; clima: string; energia: string; porque: string }[] }>(mu);
      blocosSom.push(`<div style="margin:8px 0"><b>${esc(v.slug.slice(0, 22))}</b>: tom <b>${esc(m.tom)}</b>; 3 candidatas: ${m.candidatas.map((c) => `${c.id === m.escolhida ? "<b>" : ""}${esc(c.titulo)} (${esc(c.clima)}/${esc(c.energia)})${c.id === m.escolhida ? " ✔</b>" : ""}`).join(" · ")}<br><span class="mut">${esc(m.candidatas[0]?.porque ?? "")}</span><br>${playerDe(v.slug, "F.mp4", "SEM música", 240)}${playerDe(v.slug, "F-musica.mp4", "COM música", 240)}${playerDe(v.slug, "F-tique.mp4", "COM tique de teclado (voz + música + tique)", 240)}}</div>`);
    }
  }
  const secoes = `${cmp}
<section class="par"><h2>Medidas (medir.py nos F.mp4) e rosto na tela</h2>
<table><tr><th>vídeo</th><th>duração</th><th>cortes/min (medir.py)</th><th>mudanças de enquadre/min (zoom)</th><th>elementos/min</th><th>imagens/min</th><th>pessoa na tela (render)</th><th>rosto % (medir.py)</th></tr>${linhasMed.join("")}</table>
<p class="mut">Metas combinadas: elementos 15-25/min onde a fala permitir, cortes 8-12/min, imagens ~3/min, rosto 60-70%. Os virais que o Bruno gostou: mediana 14 cortes, 27 elementos, 2 imagens por minuto, rosto 16%. O medir.py não conta o degrau de zoom como corte (mesmo plano): a coluna "mudanças de enquadre" é a contagem dos saltos (2 por trecho).</p></section>
<section class="par"><h2>Funil de TODA imagem planejada (nada some sem motivo)</h2><table><tr><th>vídeo</th><th>substantivo</th><th>fonte planejada</th><th>destino</th><th>motivo</th></tr>${linhasFunil.join("")}</table></section>
<section class="par"><h2>Música por tom (3 candidatas) e tique de legenda (camadas opcionais; o F.mp4 fica sem som extra)</h2>${blocosSom.join("")}<p class="mut">A trilha só entra se o site declarar o recurso "musica". Banco: 15 MP3 (Pixabay, aprovados). Tique: OpenGameArt Keyboard Soundpack #1, CC0.</p></section>`;
  html = html.replace("</main></body></html>", `${secoes}</main></body></html>`);
  for (const ined of [INEDITO, INEDITO_CRU]) html = html.replace(new RegExp(`(Vídeo \\d+ · ${ined})`), "$1 <b style=\"color:#6a1b9a;border:1px solid #6a1b9a;border-radius:6px;padding:0 6px\">INÉDITO (prova de generalização: mesmo pipeline, nenhum ajuste)</b>");
  writeFileSync(arq, html);
  console.log(`Extras na página: ${arq}`);
}

function medirPy() {
  mkdirSync(path.join(SAIDA, "medir-py"), { recursive: true });
  for (const v of videos()) {
    try { execFileSync("python3", [path.join(DADOS, "scripts/r22/analisador-virais/medir.py"), path.join(dir(v.slug), "F.mp4"), path.join(SAIDA, "medir-py", `${v.slug}.json`)], { stdio: "pipe", maxBuffer: 1 << 26 }); console.log(`medir.py ${v.slug}: ok`); } catch (e) { console.log(`medir.py ${v.slug}: falhou ${e instanceof Error ? e.message.slice(0, 120) : e}`); }
  }
}

const mapa: Record<string, () => unknown> = { montar, rodar, auditar, pagina, medir, medirPy, extras: extras14 };
const cmd = process.argv[2];
if (cmd === "tudo") void (async () => { await montar(); rodar(); auditar(); pagina(); medir(); })().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
else if (!mapa[cmd]) console.log("Use: perfil | ancoras | montar | rodar | auditar | pagina | medir | tudo  [--so slug,slug]");
else void Promise.resolve(mapa[cmd]()).catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
