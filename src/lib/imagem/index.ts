import { regraPessoasR21, politicaPessoasR21 } from "./pessoas-r21";
import { planoComFotosR21 } from "./plano-r21";
import { decisoesBrunoR21Ligada, comDecisoesR21 } from "@/lib/motor/decisoes-bruno-r21";
import { createHash } from "node:crypto";
import sharp from "sharp";
import type { LLM } from "@/lib/llm";
import { armazenamentoSupabase, lerDoRadar, type Armazenamento } from "./armazenamento";
import { conferidorDaCapa, conferirImagem, pedidoDaSegundaChance, type LaminaConferida, type VereditoImagem } from "./conferir";
import { escreverDirecao, genteDaCapa, laminaComBicho, montarPromptImagem, problemasDaCena, provedorDaDirecao, type Direcao, type EntradaImagem } from "./direcao";
import {
  caminhoConfirmado,
  escreverCenasDna,
  maxInternas,
  montarPromptDna,
  planejarImagens,
  planoSemDna,
  qualidadeDaFoto,
  tamanhoSemDna,
  type GenteDaConta,
  type ItemPlano,
  type PlanoImagens,
  type PostDoPlano,
  type Tamanho,
} from "./dna";
import { MODELO_GEMINI_IMAGEM, falhaQuePedeReserva, gerarImagemGemini, reservaGemini } from "./gemini";
import { ErroImagem, TAMANHO_IMAGEM, configImagem, editarImagemOpenAI, gerarImagemOpenAI, type ImagemGerada } from "./openai";
import { chavesDasLaminas } from "./chave-lamina";
import type { EstiloVisual } from "./estilo";
import { dnaDoServidor } from "./viral";
import type { DnaDoViral } from "@/lib/radar/dna-banco";
import { fotosSiteLigadas, urlFotoDoSite } from "@/lib/brand/fotos-site";

export { QUEM_APARECE, ehQuemAparece, planejarImagens, type GenteDaConta, type PlanoImagens, type QuemAparece } from "./dna";
export { estiloPlanejado, tipografiaPermitida, type EstiloVisual } from "./estilo";

// Imagem do post com IA, "o melhor de cada IA": o Claude (Sonnet) escreve a direção de arte, a OpenAI desenha a imagem
// (sem texto nenhum) e os templates do Satori põem o texto do post por cima, com a fonte e as cores da marca.
// Reserva (IMAGEM_RESERVA=gemini): se o gpt-image-2 falhar (sem crédito, fora do ar, tempo esgotado), o Gemini
// desenha a mesma direção. Capa pior que a da OpenAI, mas melhor que nenhuma (docs/pesquisa/teste-capa-gemini.md).

export { ErroImagem } from "./openai";
export type { Direcao, EntradaImagem } from "./direcao";

export interface ImagemDoPost {
  url: string;
  direcao: Direcao;
  modelo: string;
  /** true quando a imagem já estava no bucket e nada foi gerado. */
  cache: boolean;
}

export interface Dependencias {
  /** undefined: o provedor configurado. null: direção por regra. */
  llm?: LLM | null;
  armazenamento?: Armazenamento | null;
  chaveOpenAI?: string | null;
  /**
   * Chamado só antes de gastar com a OpenAI (imagem em cache não conta). false: passou do limite. Pelo DNA, uma vez por
   * post: a capa e as internas são uma ação só (limite por IP, limite do dia da conta e saldo).
   */
  /** Reserva a ação antes de gastar: `imagens` é quantas imagens novas o post vai gerar (o limite e a faixa de preço contam imagens). */
  reservar?: (imagens?: number) => boolean | Promise<boolean>;
  /** Pasta dentro de ia/. Padrão: o domínio da marca. */
  pasta?: string;
  /** Quem confere a capa pronta com visão. undefined: o provedor configurado. null: sem conferência. */
  conferidor?: LLM | null;
  /** Reserva da capa quando a OpenAI falha. undefined: IMAGEM_RESERVA e GEMINI_API_KEY do ambiente. null: sem reserva. */
  reserva?: { modelo: string; chave: string } | null;
  /** Troca os geradores (testes). */
  geradores?: { openai?: typeof gerarImagemOpenAI; gemini?: typeof gerarImagemGemini };
  /** R20: o tamanho da imagem. Padrão: pelo uso da capa na arte (tamanhoSemDna). */
  tamanho?: Tamanho;
}

/** R16 (item 2): o que a lâmina diz, como o leitor vê (título e texto), para a conferência saber o que a foto mostra. */
export function laminaParaConferir(slide: { titulo?: string; texto?: string } | undefined, cena: string, reserva = ""): LaminaConferida {
  const texto = [slide?.titulo, slide?.texto].map((t) => (t ?? "").trim()).filter(Boolean).join(". ") || reserva;
  return { texto, cena };
}

// A IA não repete a mesma direção de arte, e sem a mesma direção o hash muda. Guardar a direção por entrada
// faz o mesmo post pedir a mesma imagem (e achar o cache) enquanto a instância viver.
const LIMITE_DIRECOES = 200;
const direcoes = new Map<string, Direcao>();

const sha = (s: string) => createHash("sha256").update(s).digest("hex");

function chaveEntrada(e: EntradaImagem): string {
  const { post, brand, contexto, variacao } = e;
  return sha(JSON.stringify([post.id, post.gancho, post.slides, post.formato, brand.dominio, brand.paleta, contexto ?? null, variacao ?? 0, genteDaCapa(e)]));
}

/** Nome da pasta no bucket: só letras, números, ponto e hífen. */
export function pastaDoDominio(dominio: string): string {
  const p = dominio.toLowerCase().replace(/^www\./, "").replace(/[^a-z0-9.-]+/g, "-").replace(/^[-.]+|[-.]+$/g, "").slice(0, 80);
  return p || "sem-dominio";
}

/**
 * Hash do arquivo: post, gancho, direção de arte e modelo. Mesma combinação, mesma imagem. R20: o tamanho só entra quando
 * não é o deitado de sempre (a capa deitada guardada antes segue valendo; a em pé é outro arquivo).
 */
export function hashImagem(e: EntradaImagem, d: Direcao, modelo: string, qualidade: string, tamanho: string = TAMANHO_IMAGEM): string {
  return sha([e.post.id, e.post.gancho, d.estilo, d.cena, modelo, qualidade, ...(tamanho === TAMANHO_IMAGEM ? [] : [tamanho])].join("\n")).slice(0, 32);
}

/** Prévia pequena: vai para a tela como data URL, então 480 px de largura bastam. */
function previaPequena(aoParcial: (dataUrl: string) => void): (b64: string) => void {
  return (b64) => {
    void sharp(Buffer.from(b64, "base64"))
      .resize({ width: 480 })
      .jpeg({ quality: 60 })
      .toBuffer()
      .then((b) => aoParcial(`data:image/jpeg;base64,${b.toString("base64")}`))
      .catch(() => {});
  };
}

/**
 * `aoParcial` recebe a prévia borrada da capa (E5), reduzida para caber numa data URL na tela. Só entra na
 * primeira geração: a segunda chance da conferência (E2) segue sem prévia.
 */
export async function criarImagemDoPost(e: EntradaImagem, deps: Dependencias = {}, aoParcial?: (dataUrl: string) => void): Promise<ImagemDoPost> {
  const existente = fotosSiteLigadas() && !(e.variacao ?? 0) ? e.post.fotos_laminas?.["0"] : null;
  if (existente && urlFotoDoSite(existente, existente)) return { url: existente, modelo: "imagem-disponivel", cache: true, direcao: { estilo: "fotografia", cena: "Imagem disponível selecionada para esta lâmina; origem no post.", origem: "regra" } };
  const chave = deps.chaveOpenAI === undefined ? process.env.OPENAI_API_KEY : deps.chaveOpenAI;
  if (!chave) throw new ErroImagem("A criação de imagem com IA não está ligada neste servidor: falta a chave da OpenAI (OPENAI_API_KEY).", 503);
  const arm = deps.armazenamento === undefined ? armazenamentoSupabase() : deps.armazenamento;
  if (!arm) throw new ErroImagem("A criação de imagem com IA precisa do Supabase para guardar as imagens, e ele não está configurado neste servidor.", 503);

  const k = chaveEntrada(e);
  let direcao = direcoes.get(k);
  // A direção que o Claude escreveu junto com o post vale na primeira imagem, se não citar objeto que vira texto
  // nem pessoa em close (que a conferência recusa).
  // R15B: sem direção pronta, a cena que o escritor gravou na capa (slides[0].cena).
  const cenaCapa = (e.post.slides[0] as { cena?: unknown } | undefined)?.cena;
  const pronta = e.post.direcao_capa ?? (typeof cenaCapa === "string" && cenaCapa.trim().length >= 40 ? { cena: cenaCapa.trim(), estilo: "fotografia" as const } : undefined);
  // Rodada 10: e se for do post (lugar, bicho e tema; o Pantanal não vira savana).
  if (!direcao && pronta?.cena && !(e.variacao ?? 0) && !problemasDaCena(pronta.cena, e).length) {
    direcao = { estilo: pronta.estilo, cena: pronta.cena, origem: "ia" };
  }
  if (!direcao) {
    const llm = deps.llm === undefined ? provedorDaDirecao() : deps.llm;
    direcao = await escreverDirecao(e, llm);
    // Regra por falha passageira da IA não fica guardada: o próximo pedido tenta a IA de novo.
    if (!llm || direcao.origem === "ia") {
      if (direcoes.size >= LIMITE_DIRECOES) direcoes.delete(direcoes.keys().next().value!);
      direcoes.set(k, direcao);
    }
  }

  // R20: o tamanho pelo uso da capa na arte (a foto atrás da lâmina inteira em pé; a faixa deitada); a foto cheia pode
  // subir de qualidade (IMAGEM_QUALIDADE_CHEIA).
  const tamanho = deps.tamanho ?? tamanhoSemDna(e.post, 0, e.brand.identidade);
  const config = configImagem();
  const { modelo } = config;
  const qualidade = qualidadeDaFoto(config.qualidade, tamanho);
  const pasta = `ia/${deps.pasta ?? pastaDoDominio(e.brand.dominio)}`;
  const caminho = `${pasta}/${hashImagem(e, direcao, modelo, qualidade, tamanho.openai)}.jpg`;
  if (await arm.existe(caminho)) return { url: arm.urlPublica(caminho), direcao, modelo, cache: true };
  const reserva = deps.reserva === undefined ? reservaGemini() : deps.reserva;
  const gerarOpenAI = deps.geradores?.openai ?? gerarImagemOpenAI;
  const gerarGemini = deps.geradores?.gemini ?? gerarImagemGemini;
  // A da reserva fica em outro arquivo: quando a OpenAI voltar, o mesmo post ganha a capa dela.
  const caminhoReserva = reserva ? `${pasta}/${hashImagem(e, direcao, reserva.modelo, "1k", tamanho.openai)}.jpg` : null;
  let usou = modelo;
  /**
   * Gera pela OpenAI; se ela falhar de um jeito que pede reserva, pelo Gemini (a mesma direção). null: a capa da
   * reserva deste post já está guardada (a OpenAI segue fora e não se gasta de novo).
   */
  async function gerar(prompt: string, op: { qualidade: typeof qualidade; aoParcial?: (b64: string) => void }): Promise<ImagemGerada | null> {
    try {
      return await gerarOpenAI(prompt, { chave: chave!, modelo, tamanho: tamanho.openai, ...op });
    } catch (err) {
      if (!reserva || !falhaQuePedeReserva(err)) throw err;
      if (await arm!.existe(caminhoReserva!)) return null;
      console.info(`[imagem] gpt-image-2 falhou; capa pela reserva (${reserva.modelo})`);
      const img = await gerarGemini(prompt, { chave: reserva.chave, modelo: reserva.modelo, ...(tamanho.openai === TAMANHO_IMAGEM ? {} : { aspecto: tamanho.aspecto, tamanho: { largura: tamanho.largura, altura: tamanho.altura } }) });
      usou = reserva.modelo;
      return img;
    }
  }

  if (deps.reservar && !(await deps.reservar())) {
    throw new ErroImagem("Você chegou ao limite de imagens com IA por hoje. Amanhã libera de novo.", 429);
  }
  const prompt = montarPromptImagem(e, direcao, tamanho);
  let img = await gerar(prompt, {
    qualidade,
    aoParcial: aoParcial ? previaPequena(aoParcial) : undefined,
  });
  if (!img) return { url: arm.urlPublica(caminhoReserva!), direcao, modelo: reserva!.modelo, cache: true };
  const conferidor = deps.conferidor === undefined ? conferidorDaCapa() : deps.conferidor;
  // R15C (pedido-pessoas): a capa com gente anônima é conferida como lâmina com gente (o rosto inventado não reprova).
  const comGente = genteDaCapa(e) === "generica" || genteDaCapa(e) === "personagem";
  const veredito = await conferirImagem(img.bytes, conferidor, { comGente, lamina: laminaParaConferir(e.post.slides[0], direcao.cena, e.post.gancho) });
  // Uma segunda chance só, e só se ainda couber no limite do dia.
  if (!veredito.ok && !veredito.falhou && (!deps.reservar || (await deps.reservar()))) {
    console.info(`[imagem] conferência recusou a capa (${veredito.motivo || "sem motivo"}); gerando de novo`);
    const segunda = await gerar(`${prompt}\n${pedidoDaSegundaChance(veredito)}`, { qualidade });
    if (segunda) {
      // Auditoria curta (B3): a segunda também é conferida. Com texto, logo ou criança de novo, a capa não é gravada (o
      // founder pede outra); errar só a cena ou o acabamento fica, porque é melhor que capa nenhuma.
      const v2 = await conferirImagem(segunda.bytes, conferidor, { comGente, lamina: laminaParaConferir(e.post.slides[0], direcao.cena, e.post.gancho) });
      if (!v2.ok && !v2.defeito) {
        console.info(`[imagem] conferência recusou a capa de novo (${v2.motivo || "sem motivo"}); sem capa`);
        throw new ErroImagem("A imagem saiu com letra ou logo duas vezes. Toque em Gerar outra para tentar de novo.", 502);
      }
      img = segunda;
    }
  }
  const destino = usou === modelo ? caminho : caminhoReserva!;
  try {
    await arm.subir(destino, img.bytes, img.tipo);
  } catch (err) {
    console.error("[imagem] upload", (err as Error).message);
    throw new ErroImagem("A imagem foi criada, mas não deu para guardar. Tente de novo em instantes.", 502);
  }
  return { url: arm.urlPublica(destino), direcao, modelo: usou, cache: false };
}

// ---------- Rodada 14: as imagens do post pelo DNA do viral ----------

export type ProvedorDna = "openai" | "gemini";

/**
 * Quem desenha as lâminas pelo DNA e se a lâmina do viral vai como referência (quando pode). Padrão decidido no teste
 * cego da R14 (docs/pesquisa/r14-imagem-cego.md); IMAGEM_DNA_PROVEDOR (openai | gemini) e IMAGEM_DNA_REFERENCIA (0 desliga)
 * trocam sem código. O Gemini usa a GEMINI_API_KEY; nunca passa pelo LLM_PROVIDER.
 */
export const PROVEDOR_DNA_PADRAO: ProvedorDna = "openai";
export const REFERENCIA_DNA_PADRAO = true;

/**
 * Qualidade da CAPA pelo DNA (IMAGEM_DNA_QUALIDADE_CAPA): medium, a do teste cego (a foto é o assunto e ocupa a lâmina).
 * As internas seguem OPENAI_IMAGE_QUALITY (low por padrão): ~US$ 0,02 cada contra ~US$ 0,065 da capa medium.
 */
export const QUALIDADE_CAPA_DNA_PADRAO = "medium";

export function configImagemDna(env: Record<string, string | undefined> = process.env): { provedor: ProvedorDna; referencia: boolean; qualidadeCapa?: ReturnType<typeof configImagem>["qualidade"] } {
  const p = (env.IMAGEM_DNA_PROVEDOR ?? "").trim().toLowerCase();
  const r = (env.IMAGEM_DNA_REFERENCIA ?? "").trim();
  const q = (env.IMAGEM_DNA_QUALIDADE_CAPA ?? "").trim().toLowerCase();
  return {
    provedor: p === "gemini" || p === "openai" ? p : PROVEDOR_DNA_PADRAO,
    referencia: r ? r !== "0" && r.toLowerCase() !== "false" : REFERENCIA_DNA_PADRAO,
    qualidadeCapa: q === "low" || q === "medium" || q === "high" ? q : QUALIDADE_CAPA_DNA_PADRAO,
  };
}

/** A referência vai pequena (lado maior 1024, JPEG): o suficiente para composição e luz, com menos tokens de entrada. */
export async function prepararReferencia(bytes: Buffer): Promise<Buffer> {
  return sharp(bytes).rotate().resize(1024, 1024, { fit: "inside", withoutEnlargement: true }).jpeg({ quality: 82 }).toBuffer();
}

type ItemGerar = Extract<ItemPlano, { fonte: "gerar" }>;

// Orçamento de tempo das imagens pelo DNA (conserto R14, achado 6). A rota tem 300 s (maxDuration): pior caso de uma
// lâmina era cenas 8 s + OpenAI até 150 s + reserva até 100 s + a segunda chance, mais que 300 s. Agora cada chamada leva
// como limite o tempo que sobra, a reserva e a segunda chance só começam se couber uma geração inteira, e a conferência
// só roda com folga. O que já saiu fica; a resposta sai antes do teto.
/** Hora-limite padrão: 270 s depois do início (30 s de folga para débito e resposta dentro dos 300 s). */
export const ORCAMENTO_DNA_MS = 270_000;
/** Folga do fim: upload (até 20 s) e a resposta. Nenhuma geração passa dela. */
export const FOLGA_FINAL_MS = 30_000;
/** Tempo mínimo para valer começar uma geração (a imagem leva de 15 a 60 s). */
export const MIN_GERACAO_MS = 40_000;
/** Conferência (Gemini Flash ou Haiku, uns 5 s): com menos que isto, a imagem passa sem conferir. */
export const MIN_CONFERENCIA_MS = 20_000;
const TIMEOUT_PADRAO = { openai: 100_000, editar: 150_000, gemini: 100_000 };
export const MSG_SEM_TEMPO = "A imagem demorou mais que o normal. Tente de novo em instantes.";

/** A promessa ou, passado `ms`, a reserva (a promessa segue sozinha; o resultado dela é ignorado). */
async function comPrazo<T>(p: Promise<T>, ms: number, reserva: T): Promise<T> {
  let t: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([p, new Promise<T>((r) => (t = setTimeout(() => r(reserva), Math.max(0, ms))))]);
  } finally {
    clearTimeout(t);
  }
}

/**
 * Gera uma lâmina pelo provedor pedido, com a referência quando vier; se ele falhar de um jeito que pede reserva
 * (ocupado, sem crédito, fora do ar), tenta o outro. Devolve a imagem e o modelo que desenhou. Com `prazo`, cada chamada
 * leva o tempo que sobra (menos a folga do fim) como limite, e o outro provedor só entra se couber uma geração inteira.
 * `aoParcial` (prévia) só na geração sem referência pela OpenAI, o único caminho com prévia testado.
 */
export async function gerarLaminaDna(
  prompt: string,
  it: Pick<ItemGerar, "tamanho">,
  referencia: Buffer | null,
  op: {
    provedor: ProvedorDna;
    chaveOpenAI?: string | null;
    gemini?: { modelo: string; chave: string } | null;
    qualidade: ReturnType<typeof configImagem>["qualidade"];
    modeloOpenAI: string;
    geradores?: Dependencias["geradores"] & { editar?: typeof editarImagemOpenAI };
    /** Hora-limite (ms desde a época). */
    prazo?: number;
    aoParcial?: (b64: string) => void;
  },
): Promise<{ img: ImagemGerada; modelo: string }> {
  const refs = referencia ? [referencia] : [];
  const limite = (padrao: number) => {
    if (op.prazo === undefined) return padrao;
    const sobra = op.prazo - Date.now() - FOLGA_FINAL_MS;
    if (sobra < 5_000) throw new ErroImagem(MSG_SEM_TEMPO, 504);
    return Math.min(padrao, sobra);
  };
  const pelaOpenAI = async () => {
    if (!op.chaveOpenAI) throw new ErroImagem("Sem a chave da OpenAI.", 503);
    const o = { chave: op.chaveOpenAI, modelo: op.modeloOpenAI, qualidade: op.qualidade, tamanho: it.tamanho.openai };
    const img = refs.length
      ? await (op.geradores?.editar ?? editarImagemOpenAI)(prompt, refs, { ...o, timeoutMs: limite(TIMEOUT_PADRAO.editar) })
      : await (op.geradores?.openai ?? gerarImagemOpenAI)(prompt, { ...o, timeoutMs: limite(TIMEOUT_PADRAO.openai), ...(op.aoParcial ? { aoParcial: op.aoParcial } : {}) });
    return { img, modelo: op.modeloOpenAI };
  };
  const peloGemini = async () => {
    if (!op.gemini) throw new ErroImagem("Sem a chave do Gemini.", 503);
    const img = await (op.geradores?.gemini ?? gerarImagemGemini)(prompt, {
      chave: op.gemini.chave,
      modelo: op.gemini.modelo,
      referencias: refs,
      aspecto: it.tamanho.aspecto,
      tamanho: { largura: it.tamanho.largura, altura: it.tamanho.altura },
      timeoutMs: limite(TIMEOUT_PADRAO.gemini),
    });
    return { img, modelo: op.gemini.modelo };
  };
  const [primeiro, segundo] = op.provedor === "gemini" ? [peloGemini, pelaOpenAI] : [pelaOpenAI, peloGemini];
  try {
    return await primeiro();
  } catch (err) {
    if (!falhaQuePedeReserva(err)) throw err;
    // Sem tempo para uma geração inteira, a reserva nem começa: o erro do primeiro sobe.
    if (op.prazo !== undefined && op.prazo - Date.now() - FOLGA_FINAL_MS < MIN_GERACAO_MS) throw err;
    console.info(`[imagem] lâmina pelo DNA: ${op.provedor} falhou; tentando o outro provedor`);
    return segundo();
  }
}

export interface EntradaImagens extends EntradaImagem {
  post: EntradaImagem["post"] & PostDoPlano;
  gente?: GenteDaConta;
}

export interface ImagensDoPost {
  /** A capa (null quando a capa do viral não tem imagem, fica sem foto ou foi recusada pela conferência). */
  capa: ImagemDoPost | null;
  /** Índice da lâmina (0 = capa) → URL pública ou "midia:<uuid>". Vai para `post.fotos_laminas` da arte. */
  fotos_laminas: Record<string, string>;
  plano: PlanoImagens | null;
  /** A conta não tem foto do founder e o viral pedia ele. */
  pedirFoto: boolean;
  /** Quantas imagens foram geradas agora (cache e foto da biblioteca não contam). Mais que 0: a ação do post é cobrada. */
  novas: number;
  /** A capa gerada não passou na conferência (nem na segunda chance) e ficou de fora. */
  capaRecusada?: boolean;
  /** R15B: o estilo único do post (`post.estilo_visual`): foto real, foto realista da IA ou só tipografia. */
  estilo?: EstiloVisual;
  /** R15C: a chave do texto de cada lâmina com imagem (chave-lamina.ts): a imagem fica presa ao texto, não à posição. */
  chaves_laminas?: Record<string, string>;
}

export interface DependenciasDna extends Dependencias {
  /** Lê a lâmina do viral (bucket radar). Padrão: lerDoRadar. null: nunca manda referência. */
  lerReferencia?: ((caminho: string) => Promise<Buffer | null>) | null;
  /** Resolver autenticado: verifica consentimento vigente e devolve retrato isolado só do founder. */
  lerPessoaConsentida?: (conta: import("./pessoas-r21").PessoasContaR21) => Promise<Buffer | null>;
  /**
   * O DNA e a mídia do viral pelo id, do servidor (padrão: dnaDoServidor, o radar). O DNA do pedido nunca decide a
   * referência. null: não busca (o plano usa o DNA do pedido e nada vai como referência).
   */
  buscarDna?: ((id: string) => Promise<DnaDoViral | null>) | null;
  /** Teto de internas (padrão IMAGEM_INTERNAS_MAX ou 3). */
  maxInternas?: number;
  /** Provedor e referência (padrão configImagemDna()). */
  config?: ReturnType<typeof configImagemDna>;
  geradores?: Dependencias["geradores"] & { editar?: typeof editarImagemOpenAI };
  /** Hora-limite (ms desde a época) para devolver a resposta. Padrão: agora + ORCAMENTO_DNA_MS. */
  prazo?: number;
  /** Cada lâmina gerada e guardada (a tela ao vivo recebe uma linha de progresso, e o proxy vê bytes andando). */
  aoLamina?: (i: number) => void;
}

/**
 * Chave da lâmina sem a cena: o mesmo post pede o mesmo arquivo sem precisar escrever a cena de novo (nem pagar). A
 * "variação" ("Gerar outra") só muda a capa: as internas já pintadas ficam.
 */
export function hashLaminaDna(e: EntradaImagem, it: ItemGerar, modelo: string, qualidade: string, comReferencia: boolean): string {
  const s = e.post.slides[it.i];
  // R20: o tamanho trocado pelo uso na arte é outro arquivo; o tamanho da lâmina de sempre mantém o hash (e o cache).
  const tamanho = it.tamanho.pelaArte ? [it.tamanho.openai] : [];
  return sha(JSON.stringify([decisoesBrunoR21Ligada() ? "dna-r21-sem-rosto-v2" : "dna1", ...(decisoesBrunoR21Ligada() ? [e.gente?.pessoasConta ?? null] : []), e.post.id, e.post.gancho, s?.titulo ?? "", s?.texto ?? "", it.i, it.lamina.n, it.lamina.imagem, it.gente, modelo, qualidade, comReferencia, it.i === 0 ? (e.variacao ?? 0) : 0, ...tamanho])).slice(0, 32);
}

/**
 * As imagens do post pelo DNA do viral: o plano (planejarImagens), a foto real do founder onde cabe, e a capa mais até
 * o teto de internas geradas (uma chamada para as cenas, as imagens em paralelo). Sem DNA (ou template sem DNA), cai
 * na capa de sempre (criarImagemDoPost).
 *
 * Conserto da auditoria (R14): o DNA e a mídia do viral vêm do servidor pelo id (o do pedido só serve de reserva para o
 * plano, nunca para a referência); capa e internas são UMA ação (uma reserva: limite por IP, limite do dia da conta e
 * saldo); a prévia da capa volta no modo ao vivo; tudo dentro do orçamento de tempo.
 */
export async function criarImagensDoPost(e: EntradaImagens, deps: DependenciasDna = {}, aoParcial?: (dataUrl: string) => void): Promise<ImagensDoPost> {
  const prazo = deps.prazo ?? Date.now() + (decisoesBrunoR21Ligada() ? 900_000 : ORCAMENTO_DNA_MS);
  const resta = () => prazo - Date.now();
  const viral = e.post.viral_origem as { id?: string; nicho?: string } | undefined;
  const doServidor = viral?.id && e.post.viral_origem?.dna && deps.buscarDna !== null ? await (deps.buscarDna ?? dnaDoServidor)(viral.id).catch(() => null) : null;
  const postPlano: PostDoPlano = doServidor?.dna && e.post.viral_origem ? { ...e.post, viral_origem: { ...e.post.viral_origem, dna: doServidor.dna } } : e.post;
  // R15B: a foto real do negócio que o motor escolheu para o post vai para o plano (prioridade na capa ou na prova).
  const midia = typeof e.post.midia_id === "string" && e.post.midia_id ? `midia:${e.post.midia_id}` : undefined;
  const genteDoPlano = { ...e.gente, fotoDoPost: e.gente?.fotoDoPost ?? midia };
  // R15C: o carrossel sem DNA também ganha a capa e as lâminas do meio pela cena (imagem sempre na capa, alta chance em todas).
  const planoOriginal = planejarImagens(postPlano, genteDoPlano, deps.maxInternas ?? maxInternas()) ?? planoSemDna(postPlano as PostDoPlano & { template: string }, genteDoPlano, deps.maxInternas ?? maxInternas(), e.brand.identidade);
  const planoBase = planoComFotosR21(e.post, planoOriginal);
  const plano = planoBase && fotosSiteLigadas() ? { ...planoBase, itens: planoBase.itens.map(it => {
    const src = e.post.fotos_laminas?.[String(it.i)];
    if (!src || (it.i === 0 && (e.variacao ?? 0)) || !urlFotoDoSite(src, src) || it.fonte === "founder" || it.fonte === "real" || ["print", "documento", "grafico"].includes(it.lamina.imagem.tipo)) return it;
    return { i: it.i, lamina: it.lamina, fonte: "real" as const, src, motivo: "Imagem disponível do assunto desta lâmina; conferir a fonte registrada no post." };
  }) } : planoBase;
  if (!plano) {
    const capa = await criarImagemDoPost(e, deps, aoParcial);
    return { capa, fotos_laminas: {}, plano: null, pedirFoto: false, novas: capa.cache ? 0 : 1, estilo: "foto_ia_realista" };
  }
  // Fotos existentes não exigem chave, armazenamento nem reserva de geração.
  if (fotosSiteLigadas() && !plano.itens.some(it => it.fonte === "gerar")) {
    const fotos = Object.fromEntries(plano.itens.filter(it => it.fonte === "real" || it.fonte === "founder").map(it => [String(it.i), "src" in it ? it.src : ""]));
    const src = fotos["0"];
    return { capa: src ? { url: src, modelo: "imagem-disponivel", cache: true, direcao: { estilo: "fotografia", cena: "Imagem disponível; sem geração.", origem: "regra" } } : null, fotos_laminas: fotos, chaves_laminas: chavesDasLaminas(e.post.slides, fotos), plano, pedirFoto: plano.pedirFoto, novas: 0, estilo: plano.estilo };
  }
  const chave = deps.chaveOpenAI === undefined ? process.env.OPENAI_API_KEY : deps.chaveOpenAI;
  const gemini = deps.reserva === undefined ? (process.env.GEMINI_API_KEY?.trim() ? { modelo: process.env.GEMINI_IMAGE_MODEL?.trim() || MODELO_GEMINI_IMAGEM, chave: process.env.GEMINI_API_KEY.trim() } : null) : deps.reserva;
  const cfg = deps.config ?? configImagemDna();
  const provedor: ProvedorDna = cfg.provedor === "gemini" && !gemini ? "openai" : cfg.provedor;
  if (provedor === "openai" && !chave) throw new ErroImagem("A criação de imagem com IA não está ligada neste servidor: falta a chave da OpenAI (OPENAI_API_KEY).", 503);
  const arm = deps.armazenamento === undefined ? armazenamentoSupabase() : deps.armazenamento;
  if (!arm) throw new ErroImagem("A criação de imagem com IA precisa do Supabase para guardar as imagens, e ele não está configurado neste servidor.", 503);
  const { modelo: modeloOpenAI, qualidade } = configImagem();
  const modelo = provedor === "gemini" ? gemini!.modelo : modeloOpenAI;
  const pasta = `ia/${deps.pasta ?? pastaDoDominio(e.brand.dominio)}`;

  const fotos: Record<string, string> = {};
  let capa: ImagemDoPost | null = null;
  for (const it of plano.itens) {
    if (it.fonte !== "founder" && it.fonte !== "real") continue;
    fotos[String(it.i)] = it.src;
    const cena = it.fonte === "founder" ? "foto real do founder (biblioteca)" : "foto real do negócio (biblioteca)";
    if (it.i === 0) capa = { url: it.src, direcao: { estilo: "fotografia", cena, origem: "regra" }, modelo: "biblioteca", cache: true };
  }

  // O que já está guardado não chama IA nenhuma; só o que falta escreve cena e gera.
  const gerar = plano.itens.filter((x): x is ItemGerar => x.fonte === "gerar");
  // A referência só com o caminho da mídia que o servidor guardou deste viral (id e nicho batendo); nunca o do pedido.
  // Sem o DNA do servidor, o plano saiu do DNA do pedido: aí nada vai como referência.
  const caminhoRef = (it: ItemGerar) => (cfg.referencia && it.referencia && doServidor?.dna && deps.lerReferencia !== null ? caminhoConfirmado(doServidor.midia, it.lamina.n, viral) : null);
  // R16 (decisão do Bruno, 06/10): a lâmina que mostra bicho sai pelo menos em qualidade média (só ela; ~US$ 0,05 a mais).
  // R20: a foto cheia (atrás da lâmina inteira) pode subir de qualidade (IMAGEM_QUALIDADE_CHEIA; sem ela, a de sempre).
  const qualidadeDe = (it: ItemGerar) => {
    const q = qualidadeDaFoto(it.i === 0 ? (cfg.qualidadeCapa ?? qualidade) : qualidade, it.tamanho);
    return q === "low" && laminaComBicho(e, it.i, it.cena) ? "medium" : q;
  };
  const pessoa = e.gente?.pessoasConta;
  const politicaPessoa = politicaPessoasR21(pessoa);
  const refPessoa = decisoesBrunoR21Ligada() && pessoa && politicaPessoa.modo === "semelhanca_consentida" && deps.lerPessoaConsentida ? await deps.lerPessoaConsentida(pessoa).catch(() => null) : null;
  if (refPessoa) for (const item of gerar) item.gente = "generica";
  const caminhos = new Map(gerar.map((it) => [it.i, `${pasta}/${hashLaminaDna(e, it, modelo, qualidadeDe(it), !!caminhoRef(it))}${refPessoa ? "-consentida-" + sha(refPessoa.toString("base64")).slice(0,16) : ""}.jpg`]));
  const existe = await Promise.all(gerar.map((it) => arm.existe(caminhos.get(it.i)!)));
  const faltam: ItemGerar[] = [];
  gerar.forEach((it, k) => {
    if (!existe[k]) return void faltam.push(it);
    fotos[String(it.i)] = arm.urlPublica(caminhos.get(it.i)!);
    if (it.i === 0) capa = { url: fotos["0"], direcao: { estilo: "fotografia", cena: "", origem: "ia" }, modelo, cache: true };
  });
  const pronto = (novas: number, extra: Partial<ImagensDoPost> = {}): ImagensDoPost => ({ capa, fotos_laminas: { ...fotos }, chaves_laminas: chavesDasLaminas(e.post.slides, fotos), plano, pedirFoto: plano.pedirFoto, novas, estilo: plano.estilo, ...extra });
  if (!faltam.length) return pronto(0);

  // Capa e internas de UM post são UMA ação (decisão do maestro, R14): uma reserva só, antes de gastar qualquer imagem,
  // com o limite por IP, o limite do dia da conta e o saldo. Sem vaga: com a capa a gerar, o erro sobe; só com internas (a
  // capa veio da biblioteca ou do cache), elas ficam sem foto, nunca de graça.
  const capaNova = faltam.some((it) => it.i === 0);
  let vaga = true;
  let erroDaVaga: unknown = null;
  if (deps.reservar) {
    try {
      vaga = await deps.reservar(faltam.length);
    } catch (err) {
      erroDaVaga = err;
      if (!capaNova) console.info("[imagem] internas sem vaga:", (err as Error).message);
      vaga = false;
    }
  }
  // R15C (auditoria da Fase 2, item 10): a capa tem prioridade sobre as internas no limite do dia. Sem vaga para todas,
  // tenta só a capa (uma imagem); as internas ficam para depois. Nunca sai post sem capa por causa das internas.
  if (!vaga && capaNova && faltam.length > 1 && deps.reservar) {
    try {
      vaga = await deps.reservar(1);
    } catch (err) {
      erroDaVaga = err;
      vaga = false;
    }
    if (vaga) {
      console.info(`[imagem] só a capa coube no limite; ${faltam.length - 1} interna(s) ficam para depois`);
      faltam.splice(0, faltam.length, ...faltam.filter((it) => it.i === 0));
    }
  }
  if (!vaga) {
    if (capaNova) throw erroDaVaga ?? new ErroImagem("Você chegou ao limite de imagens com IA por hoje. Amanhã libera de novo.", 429);
    return pronto(0);
  }

  const llm = deps.llm === undefined ? provedorDaDirecao() : deps.llm;
  // A cena que o escritor já deu (fio, R15) vai direto; só as outras pedem a direção à IA.
  const semCena = faltam.filter((it) => !it.cena);
  const cenas = semCena.length ? await escreverCenasDna(e, semCena, llm) : new Map<number, Direcao>();
  for (const it of faltam) if (it.cena) cenas.set(it.i, { estilo: "fotografia", cena: it.cena, origem: "ia" });
  const conferidor = deps.conferidor === undefined ? conferidorDaCapa() : deps.conferidor;
  const ler = deps.lerReferencia === undefined ? lerDoRadar : deps.lerReferencia;
  let novas = 0;
  let capaRecusada = false;

  /** Confere com o tempo que sobra; null: sem tempo, a imagem passa como saiu. */
  const conferir = (bytes: Buffer, comGente: boolean, lamina: LaminaConferida): Promise<VereditoImagem | null> =>
    resta() < MIN_CONFERENCIA_MS ? Promise.resolve(decisoesBrunoR21Ligada() ? { ok: false, motivo: "Sem prazo para conferir regra de rosto", falhou: true as const } : null) : comPrazo(conferirImagem(bytes, conferidor, { comGente, lamina, pessoaConsentida: refPessoa ?? undefined }), Math.min(decisoesBrunoR21Ligada() ? 90_000 : 30_000, resta() - MIN_CONFERENCIA_MS / 2), decisoesBrunoR21Ligada() ? { ok: false, motivo: "Conferência sem terminar", falhou: true as const } : null);
  const descartar = (it: ItemGerar, motivo: string) => {
    console.info(`[imagem] lâmina ${it.i} sem foto (${motivo || "recusada"})`);
    if (it.i === 0) capaRecusada = true;
  };

  const uma = async (it: ItemGerar): Promise<void> => {
    const direcao = cenas.get(it.i)!;
    let ref: Buffer | null = refPessoa;
    const caminho = caminhoRef(it);
    if (!refPessoa && caminho && ler && resta() - FOLGA_FINAL_MS > MIN_GERACAO_MS) {
      const bruto = await ler(caminho).catch(() => null);
      ref = bruto ? await prepararReferencia(bruto).catch(() => null) : null;
    }
    const prompt = montarPromptDna(e, it, direcao, !!ref, !!refPessoa) + (decisoesBrunoR21Ligada() ? "\nMandatory, overrides conflicting earlier identity instructions: " + regraPessoasR21(e.gente?.pessoasConta, !!refPessoa) : "");
    // A prévia borrada da capa (modo ao vivo) volta: só a geração sem referência pela OpenAI manda prévia.
    const parcial = it.i === 0 && aoParcial && !ref ? previaPequena(aoParcial) : undefined;
    const op = { provedor, chaveOpenAI: chave, gemini, qualidade: qualidadeDe(it), modeloOpenAI, geradores: deps.geradores, prazo };
    let { img, modelo: usou } = await gerarLaminaDna(prompt, it, ref, { ...op, ...(parcial ? { aoParcial: parcial } : {}) });
    // Só a lâmina com gente de verdade (genérica ou personagem) aceita rosto; a "sem rosto" é conferida como sem gente
    // (mãos e pessoa de costas o critério já aprova; rosto inventado reprova). Auditoria R15, item 1.
    const comGente = it.gente === "generica" || it.gente === "personagem";
    // R16 (item 2): a conferência sabe o que a lâmina diz e a cena pedida; recusa a foto que mostra outra coisa.
    const lamina = laminaParaConferir(e.post.slides[it.i], direcao.cena, it.i === 0 ? e.post.gancho : "");
    const v1 = await conferir(img.bytes, comGente, lamina);
    // R21: conferência que falhou (e já tentou de novo) não é recusa da imagem: não gasta outra geração; a lâmina fica para a próxima volta.
    if (v1?.falhou) return descartar(it, "conferência visual indisponível; imagem não regenerada");
    if (v1 && !v1.ok) {
      // Uma segunda chance só se couber uma geração inteira, e ela também é conferida (se der tempo). Reprovada de novo,
      // ou sem tempo para tentar, a lâmina fica sem foto: imagem recusada não vai para a arte.
      if (resta() - FOLGA_FINAL_MS < MIN_GERACAO_MS) return descartar(it, `recusada (${v1.motivo}) e sem tempo para outra`);
      console.info(`[imagem] conferência recusou a lâmina ${it.i} (${v1.motivo || "sem motivo"}); gerando de novo`);
      try {
        ({ img, modelo: usou } = await gerarLaminaDna(`${prompt}\n${pedidoDaSegundaChance(v1)}`, it, ref, op));
      } catch (err) {
        return descartar(it, `segunda chance falhou: ${(err as Error).message}`);
      }
      const v2 = await conferir(img.bytes, comGente, lamina);
      if (v2?.falhou) return descartar(it, "conferência visual indisponível; imagem não regenerada");
      if (v2 && !v2.ok) return descartar(it, `recusada de novo (${v2.motivo})`);
    }
    // A reserva desenha com outro modelo: guarda em outro arquivo, para o provedor principal ganhar a vaga quando voltar.
    const destino = usou === modelo ? caminhos.get(it.i)! : `${pasta}/${hashLaminaDna(e, it, usou, qualidadeDe(it), !!ref)}.jpg`;
    await arm.subir(destino, img.bytes, img.tipo);
    fotos[String(it.i)] = arm.urlPublica(destino);
    novas++;
    if (it.i === 0) capa = { url: fotos["0"], direcao, modelo: usou, cache: false };
    deps.aoLamina?.(it.i);
  };

  // A capa primeiro (o erro dela sobe para a tela); as internas em paralelo, e a que falhar (ou passar do prazo) só fica
  // sem foto.
  const capaItem = faltam.find((it) => it.i === 0);
  const internas = faltam.filter((it) => it.i !== 0);
  const [rCapa] = await Promise.allSettled([
    capaItem ? uma(capaItem) : Promise.resolve(),
    ...internas.map((it) => comPrazo(uma(it).catch((err) => console.error(`[imagem] lâmina ${it.i}`, (err as Error).message)), resta() - 5_000, undefined)),
  ]);
  if (rCapa.status === "rejected") {
    const err = rCapa.reason as Error;
    if (err instanceof ErroImagem) throw err;
    console.error("[imagem] capa pelo DNA", err.message);
    throw new ErroImagem("Não deu para criar a imagem agora. Tente de novo.", 502);
  }
  if (capaRecusada) capa = null;
  return pronto(novas, capaRecusada ? { capaRecusada: true } : {});
}

// ---------- Limite de uso ----------

// Contagem em memória, por instância, como em concorrentes.ts: cada imagem custa uns US$ 0,04.
const uso = { dia: "", global: 0, porIp: new Map<string, number>() };

/** Teto global contra script: a imagem com conta (paga em créditos) só para nele, com este motivo. */
export const MSG_TETO_IMAGENS = "Muita gente criando imagens agora. Tente de novo em alguns minutos.";

/**
 * Reserva uma imagem: até LIMITE_IMAGENS_POR_IP (padrão 30) por IP e LIMITE_IMAGENS_DIA (padrão 150) no total,
 * por dia. false quando passou. Rodada 20: ip null é a conta, que paga em créditos: só o teto global (contra script).
 */
export function reservarUsoImagem(ip: string | null, agora = new Date(), imagens = 1): boolean {
  const hoje = agora.toISOString().slice(0, 10);
  if (uso.dia !== hoje) Object.assign(uso, { dia: hoje, global: 0, porIp: new Map() });
  const porIp = Number(process.env.LIMITE_IMAGENS_POR_IP || 30);
  const global = Number(process.env.LIMITE_IMAGENS_DIA || 150);
  // O limite conta IMAGENS (auditoria R15, item 8): o post com capa e 4 internas gasta 5 da cota, não 1.
  const k = Math.max(1, Math.floor(imagens));
  const n = ip === null ? 0 : uso.porIp.get(ip) ?? 0;
  if ((ip !== null && n + k > porIp) || uso.global + k > global) return false;
  if (ip !== null) uso.porIp.set(ip, n + k);
  uso.global += k;
  return true;
}
