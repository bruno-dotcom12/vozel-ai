// Rodada 14: uma peça de desenho para cada composição do DNA (src/lib/radar/dna-contrato.ts, COMPOSICOES). Cada peça
// recebe a lâmina da planta e devolve os elementos dela em pixels; a moldura (cabeçalho, rodapé, numeração, seta,
// borda) e o cartão são do diagramaDaLamina, só quando o viral tem. A planta já confere se a lâmina tem o que a
// composição pede (composicaoQueCabe) e troca para a de texto mais próxima quando falta; aqui, a lâmina de texto ENCHE
// a área (a letra cresce até o texto ocupar ~70% dela, sem passar do teto de cada papel), e o lugar de uma imagem que
// não veio só recebe o número do post. Nunca a tela vazia nem o ícone genérico no lugar de uma imagem.
// Puro (sem Node, sem React).
import { bestTextOn, colorDistance, contrastRatio, ensureContrast, luminance, mix, withAlpha } from "@/lib/color";
import type { Composicao } from "@/lib/radar/dna-contrato";
import type { CoresLamina, Planta, PlantaLamina } from "../planta";
import { coresComPrimaria, inquebravel, itensDaLista, linhasDoTexto, numeroDoBloco, numerosDoGrafico } from "../planta";
import { numeroEmDestaque, passoDoTitulo } from "../visual";
import { marcaNoFecho } from "../fecho-marca";
import { semRepetirDestaque } from "../capa-viral";
import { decisoesArteLigadas, VEU_FOTO_R20, gradienteFotoR20 } from "../decisoes-arte";
import {
  areaDoTexto,
  linhasDoDesenho,
  lcEfetivo,
  pilha,
  texto,
  TRACO_ASPAS,
  TRACO_SELO,
  TRACO_SILHUETA,
  TRACO_TIQUES,
  TRACO_VOLTAR,
  type Elemento,
  type GrifoDesenho,
  type ImagensDisponiveis,
  type Ret,
  type TextoDesenho,
} from "./diagrama";

export interface Ctx {
  pl: Planta;
  lam: PlantaLamina;
  w: number;
  h: number;
  u: number;
  pad: number;
  paisagem: boolean;
  img: ImagensDisponiveis;
  /** Onde a composição desenha imagem sangrando (a lâmina sem a moldura, ou o miolo do cartão). */
  quadro: Ret;
  /** Onde o texto pode ficar (quadro sem as margens). */
  area: Ret;
  /** Cores da superfície (no cartão, as do cartão). */
  cores: CoresLamina;
  emCartao: boolean;
}

export type Peca = (c: Ctx) => Elemento[];

// ---------------------------------------------------------------- medidas comuns

/**
 * Tamanho do texto grande por tamanho_titulo do viral: maior e menor fonte (px em 1080) e a fatia da área. O título
 * "pequeno" fica sempre acima do corpo (a hierarquia não some).
 */
export const TAMANHO_TITULO = {
  enorme: { max: 150, min: 76, fr: 0.66 },
  grande: { max: 112, min: 62, fr: 0.56 },
  medio: { max: 88, min: 54, fr: 0.46 },
  pequeno: { max: 64, min: 48, fr: 0.36 },
} as const;
/**
 * Corpo: nunca abaixo de 38 px em 1080 (no celular, a lâmina de 1080 vira ~390 pt de largura: 38 px dão ~13,7 pt, a letra
 * de leitura do app) e nunca acima de 48 px fora da lâmina de texto (R15: o corpo grande demais virava parede).
 */
export const CORPO = { max: 56, min: 44 };
/**
 * R19 (Bruno, fintech no B1: "aumentaria um pouco a letra", "tiraria um pouco de texto"): o piso da letra única do fio de prints. Um tweet de 36 palavras
 * derrubava a letra dos oito a 44 px (e a ele a 42). Com 52 px de piso, o tweet que não cabe estoura na medição (o portão devolve à Forja, que o
 * encurta) em vez de a letra de todos descer; até uns 24 palavras por tweet a letra sai em 52 px ou mais.
 */
export const FIO_CORPO_MIN = 52;
/**
 * Volta final (Bruno: "nada de título gigante com corpo minúsculo"; "as pessoas não querem dar zoom"): o título nunca
 * passa de RAZAO_TITULO_CORPO vezes a letra do corpo da mesma lâmina. O número gigante é cartaz e fica de fora.
 */
export const RAZAO_TITULO_CORPO = 2.6;
/**
 * Hierarquia (R15, régua de gosto): o corpo fica em no máximo 55% da letra do título. Nos virais da régua, o título é 2
 * a 3 vezes o corpo; com o corpo quase do tamanho do título, a lâmina vira uma parede só.
 */
export const CORPO_SOBRE_TITULO = 0.55;
/**
 * R19 (Bruno, notas do B1: "a fonte vai mudando entre as frases", "simples demais"): com o corpo único do carrossel a letra do corpo é a mesma em
 * toda lâmina, mas nunca passa de 80% da letra do título da lâmina onde há título (antes o corpo único ignorava o teto e saía em 80 px sob um
 * título de 58). O piso do corpo (CORPO.min) continua valendo: o corpo único é a maior letra que cabe respeitando esse teto em toda lâmina.
 */
export const CORPO_SOBRE_TITULO_UNICO = 0.8;
/**
 * Lâmina de texto (só texto, ou a que perdeu a imagem): o texto ocupa a área. Fração da área que o texto deve
 * ocupar (no máximo ~30% vazio) e o teto da letra quando é preciso crescer (px em 1080): o título pelo tamanho do
 * viral (a palavra mais longa limita pela largura: título de uma palavra vira cartaz), o corpo até 112 e nunca mais
 * que 70% do título (a hierarquia não some).
 */
export const ALVO_ENCHER = 0.7;
export const TETO_ENCHER = { enorme: 420, grande: 400, medio: 360, pequeno: 320 } as const;
/**
 * R15: quem enche a lâmina é o TÍTULO (cartaz, como na régua); o corpo cresce pouco (até CORPO_ENCHER) e fica em
 * CORPO_SOBRE_TITULO do título. Só quando o título está preso pela palavra mais longa (não cresce mais sem sair da
 * lâmina) o corpo pode chegar a CORPO_ENCHER_PRESO e a 70% do título, para a lâmina não ficar vazia.
 */
export const CORPO_ENCHER = 64;
export const CORPO_ENCHER_PRESO = 124;
/** Na lâmina de texto que enche, a linha do corpo leva ao menos ~13 caracteres (a letra pode passar do teto comum). */
const CARACTERES_POR_LINHA_ENCHER = 13;
/** Letra mínima da moldura (aba, rodapé, numeração, nome no cabeçalho) em 1080. */
export const MOLDURA_MIN = 28;
/** Caracteres mínimos por linha do corpo: a letra não cresce a ponto de ficar uma ou duas palavras por linha (A8). */
const CARACTERES_POR_LINHA = 20;
const ORDEM_TAMANHO = ["pequeno", "medio", "grande", "enorme"] as const;
/** O maior dos dois tamanhos. */
export const noMinimo = (t: PlantaLamina["texto"]["tamanho"], piso: PlantaLamina["texto"]["tamanho"]) => (ORDEM_TAMANHO.indexOf(t) >= ORDEM_TAMANHO.indexOf(piso) ? t : piso);

const ancoraDe = (p: PlantaLamina["texto"]["posicao"]): "topo" | "centro" | "base" => (p === "topo" ? "topo" : p === "base" ? "base" : "centro");
// Volta final (Bruno: "diminuiria a imagem e aumentaria a frase"): quando a imagem divide a lâmina, ela fica menor que o
// texto (no máximo metade).
const FR_OCUPA = { cheia: 0.5, metade: 0.42, terco: 0.34, pequena: 0.28 } as const;
const FR_LADO = { cheia: 0.46, metade: 0.42, terco: 0.36, pequena: 0.32 } as const;

/** Cores do grifo na superfície, pelo estilo do viral. */
export function grifoDesenho(lam: PlantaLamina, cores: CoresLamina, tinta = cores.tinta): GrifoDesenho | null {
  const g = lam.texto.grifo;
  if (!g) return null;
  switch (g.estilo) {
    case "marca-texto":
      return { ...g, cor: cores.marcaTexto, naCor: contrastRatio(tinta, cores.marcaTexto) >= 4.5 ? tinta : bestTextOn(cores.marcaTexto, ["#ffffff", "#121212"]) };
    case "cor":
      return { ...g, cor: cores.destaque, naCor: cores.destaque };
    case "caixa":
      return contrastRatio(cores.naDestaque, cores.destaque) >= 4.5 ? { ...g, cor: cores.destaque, naCor: cores.naDestaque } : { ...g, cor: tinta, naCor: cores.fundo };
    case "sublinhado":
    case "circulo":
      return { ...g, cor: cores.destaque, naCor: tinta };
    case "negrito":
      return { ...g, cor: tinta, naCor: tinta };
  }
}

const temTexto = (s: string) => linhasDoTexto(s).some(Boolean);

interface OpcoesBloco {
  tinta?: string;
  apoio?: string;
  sombra?: boolean;
  ancora?: "topo" | "centro" | "base";
  alinhamento?: "esquerda" | "centro";
  tamanho?: PlantaLamina["texto"]["tamanho"];
  titulo?: string;
  corpo?: string;
  /** Fatia máxima do título quando há corpo. */
  fr?: number;
  /** Teto da letra do corpo (px em 1080), no lugar do padrão (a lâmina tipográfica deixa o corpo crescer). */
  corpoMax?: number;
  /** Lâmina de texto: a letra cresce (até TETO_ENCHER) até o texto ocupar ALVO_ENCHER da área. */
  encher?: boolean;
  /** Teto da letra do título (px), acima de qualquer outro (o título embaixo do número gigante nunca passa dele). */
  tetoTitulo?: number;
  /** Teto da letra do corpo (px) quando a lâmina tem outro texto que manda (os itens da lista). */
  tetoCorpo?: number;
}

/** Título e corpo empilhados numa área, com o grifo no texto que tem o trecho. */
export function bloco(c: Ctx, area: Ret, o: OpcoesBloco = {}): TextoDesenho[] {
  const { lam, pl, u } = c;
  const T = TAMANHO_TITULO[o.tamanho ?? lam.texto.tamanho];
  const tinta = o.tinta ?? c.cores.tinta;
  const alinhamento = o.alinhamento ?? lam.texto.alinhamento;
  const ancora = o.ancora ?? ancoraDe(lam.texto.posicao);
  const nomeNoFecho = lam.papel === "fecho" ? marcaNoFecho(`${o.titulo ?? lam.conteudo.titulo} ${o.corpo ?? lam.conteudo.corpo}`, pl.marca.nome) : null;
  const grifo = nomeNoFecho ? { estilo: "marca-texto" as const, trecho: nomeNoFecho, cor: c.cores.marcaTexto, naCor: bestTextOn(c.cores.marcaTexto, [tinta, "#ffffff", "#121212"]) } : grifoDesenho(lam, c.cores, tinta);
  const fechoForte = decisoesArteLigadas() && lam.papel === "fecho";
  const fonteCorpo = fechoForte ? pl.fontes.titulo : pl.fontes.corpo;
  // Negrito num título que já é pesado (ou de peso único, como a DM Serif Display) não aparece: no título, o grifo
  // "negrito" vira a palavra na cor de destaque (R15). No corpo, o negrito continua negrito.
  const grifoTitulo = grifo?.estilo === "negrito" && contrastRatio(c.cores.destaque, c.cores.fundo) >= 3 ? { ...grifo, estilo: "cor" as const, cor: c.cores.destaque, naCor: c.cores.destaque } : grifo;
  const tit = o.titulo ?? lam.conteudo.titulo;
  const cor = o.corpo ?? lam.conteudo.corpo;
  const comCorpo = temTexto(cor);
  const comTitulo = temTexto(tit);
  const gap = 26 * u;
  // O grifo vai no texto que tem o trecho INTEIRO (o começo igual no título não leva o grifo do corpo para lá).
  const noTitulo = !!grifo && normalGrifo(linhasDoTexto(tit).join(" ")).includes(normalGrifo(grifo.trecho));
  // Referência aprovada relativamente: manchete da Recallo p2 opção2, com respiro.
  // Continua medindo o texto/fonte da marca; não força uma letra gigante para todo gancho.
  const capT = Math.min(o.tetoTitulo ?? Infinity, decisoesArteLigadas() && lam.papel === "capa" ? 124 * u : Infinity);
  // O título pintado (o viral pinta o título) só vale no texto sobre o fundo da lâmina, nunca sobre foto ou cartão.
  const tintaTitulo = o.tinta ?? (c.emCartao && !c.cores.primaria ? tinta : c.cores.titulo ?? tinta);
  const fazT = (h: number, max = T.max * u) => texto({ texto: tit, w: area.w, h, fonte: pl.fontes.titulo, max: Math.min(max, capT), min: Math.min(T.min * u, capT), caixaAlta: lam.texto.caixaAlta, cor: tintaTitulo, alinhamento, grifo: noTitulo ? grifoTitulo : null, sombra: o.sombra, campo: "titulo", vinculo: o.titulo === undefined ? lam.conteudo.vTitulo : null });
  // Texto mais curto que o do viral ocupa o mesmo lugar com letra um pouco maior (até 35%), como o viral ocupa.
  const palavrasCorpo = linhasDoTexto(cor).join(" ").split(/ +/).filter(Boolean).length;
  const fator = Math.min(1.35, Math.max(1, Math.sqrt(lam.texto.palavrasCorpo / Math.max(8, palavrasCorpo))));
  // A letra do corpo cresce, mas a linha sempre leva ao menos ~20 caracteres.
  const tetoLinha = area.w / (CARACTERES_POR_LINHA * lcEfetivo(fonteCorpo, false, fechoForte ? fonteCorpo.pesoForte : fonteCorpo.peso));
  const maxCorpo = Math.max(CORPO.min * u, Math.min(o.tetoCorpo ?? Infinity, (comTitulo ? Math.max(o.corpoMax ?? 0, CORPO.max * fator) : Math.max(o.corpoMax ?? 0, CORPO.max * fator, T.max * 0.6)) * u, tetoLinha));
  // Carrossel com corpo único (R15, comCorpoUnico): toda lâmina usa a mesma letra de corpo (só desce se não couber).
  const unico = pl.corpoUnico && lam.papel !== "capa" && !fechoForte && !o.tetoCorpo ? pl.corpoUnico * u : null;
  // No corpo, o destaque é só o negrito (R15, revisão: o marca-texto e o sublinhado no corpo pequeno quase somem).
  const grifoCorpo = grifo && !noTitulo ? nomeNoFecho ? grifo : { ...grifo, estilo: "negrito" as const, cor: tinta, naCor: tinta } : null;
  const tetoDoCorpo = (max: number) => (unico ? Math.min(unico, Math.max(CORPO.min * u, max)) : Math.max(CORPO.min * u, max));
  const pisoDoCorpo = unico ? Math.min(unico, CORPO.min * u) : CORPO.min * u;
  const fazCorpo = (h: number, max = maxCorpo) =>
    texto({ texto: cor, w: area.w, h, fonte: fonteCorpo, ...(fechoForte ? { peso: fonteCorpo.pesoForte } : {}), max: tetoDoCorpo(max), min: pisoDoCorpo, cor: fechoForte ? tinta : o.apoio ?? tinta, alinhamento, grifo: grifoCorpo, sombra: o.sombra, campo: "texto", lh: fonteCorpo.lh, vinculo: o.corpo === undefined ? lam.conteudo.vCorpo : null });
  // R19 (Bruno, notas do B1: "fonte meio ruim, simples demais" na frase em que a creche acaba): a lâmina sem título é uma frase grande, não texto
  // corrido; ela sai na família e no peso do título da marca (com o grifo do título), nunca no corpo fino, e fica fora da letra única do corpo
  // (que é do texto ao lado de um título): a chamada final não encolhe junto com o corpo.
  const fazFrase = (h: number, max = maxCorpo) =>
    texto({ texto: cor, w: area.w, h, fonte: pl.fontes.titulo, ...(fechoForte ? { peso: pl.fontes.titulo.pesoForte } : {}), max: Math.max(CORPO.min * u, max), min: CORPO.min * u, cor: fechoForte ? tinta : o.apoio ?? tinta, alinhamento, grifo: grifo ? grifoTitulo : null, sombra: o.sombra, campo: "texto", lh: Math.max(pl.fontes.titulo.lh, 1.12), vinculo: o.corpo === undefined ? lam.conteudo.vCorpo : null });
  const fazC = comTitulo ? fazCorpo : fazFrase;
  if (o.encher && (comTitulo || comCorpo)) {
    const tetoLinhaEncher = area.w / (CARACTERES_POR_LINHA_ENCHER * lcEfetivo(pl.fontes.corpo, false, pl.fontes.corpo.peso));
    const ts = encher(area, comTitulo, comCorpo, gap, T, o, maxCorpo, tetoLinhaEncher, u, fazT, fazC, o.tamanho ?? lam.texto.tamanho);
    return pilha(area, ancora, comRazao(ts, fazT), gap);
  }
  if (!comTitulo) return pilha(area, ancora, [fazC(area.h)], gap);
  // O corpo nunca passa de CORPO_SOBRE_TITULO da letra do título (a hierarquia da régua).
  const sobT = (t: TextoDesenho) => Math.min(maxCorpo, Math.max(CORPO.min * u, t.fs * (unico ? CORPO_SOBRE_TITULO_UNICO : CORPO_SOBRE_TITULO)));
  let t = fazT(comCorpo ? area.h * (o.fr ?? T.fr) : area.h);
  let k = comCorpo ? fazC(area.h - t.h - gap, sobT(t)) : null;
  if (k && !k.cabe) {
    t = fazT(Math.max(t.h * 0.62, area.h * 0.18));
    k = fazC(area.h - t.h - gap, sobT(t));
  }
  return pilha(area, ancora, comRazao(k ? [t, k] : [t], fazT), gap);
}

/**
 * A lâmina de texto enche a área: tenta o desenho de sempre e, se o texto ocupa menos que ALVO_ENCHER da área, sobe o
 * teto da letra em degraus (título até TETO_ENCHER do tamanho do viral; corpo até CORPO_ENCHER e CORPO_SOBRE_TITULO do
 * título, ou até CORPO_ENCHER_PRESO e 70% com o título preso pela largura) e, no fim, dá mais altura ao título. Fica a primeira combinação que chega ao alvo com tudo cabendo; sem
 * nenhuma, a que mais ocupa. A largura da palavra mais longa limita a letra (texto() confere).
 */
function encher(
  area: Ret,
  comTitulo: boolean,
  comCorpo: boolean,
  gap: number,
  T: { max: number; min: number; fr: number },
  o: OpcoesBloco,
  maxCorpo: number,
  tetoLinha: number,
  u: number,
  fazT: (h: number, max?: number) => TextoDesenho,
  fazC: (h: number, max?: number) => TextoDesenho,
  tamanho: PlantaLamina["texto"]["tamanho"],
): TextoDesenho[] {
  // A medida é a da sonda (pecas/vazio.ts): a caixa de cada texto sobre a área.
  const alvo = area.w * area.h * ALVO_ENCHER;
  const tetoT = Math.max(T.max * u, TETO_ENCHER[tamanho] * u);
  // Só o corpo (sem título): ele é a frase da lâmina e cresce como uma (até 140 px, ~12 caracteres por linha).
  const tetoC = Math.min(o.tetoCorpo ?? Infinity, comTitulo ? Math.max(maxCorpo, Math.min(CORPO_ENCHER * u, tetoLinha)) : Math.max(maxCorpo, Math.min(140 * u, (tetoLinha * 13) / 12)));
  const tetoCPreso = Math.min(o.tetoCorpo ?? Infinity, Math.max(maxCorpo, Math.min(CORPO_ENCHER_PRESO * u, tetoLinha)));
  let melhor: { ts: TextoDesenho[]; total: number } | null = null;
  const degraus = 6;
  const frs = [o.fr ?? T.fr, 0.6, 0.68, 0.76, 0.84, 0.9].filter((f, k, a) => k === 0 || f > a[0]);
  for (const fr of frs) {
    for (let k = 0; k <= degraus; k++) {
      if (fr !== frs[0] && k < degraus) continue; // mais altura ao título só com a letra já no teto
      const mT = T.max * u + ((tetoT - T.max * u) * k) / degraus;
      const mC = maxCorpo + ((tetoC - maxCorpo) * k) / degraus;
      const mCPreso = maxCorpo + ((tetoCPreso - maxCorpo) * k) / degraus;
      let ts: TextoDesenho[];
      if (!comTitulo) ts = [fazC(area.h, mC)];
      else if (!comCorpo) ts = [fazT(area.h, mT)];
      else {
        const t = fazT(area.h * fr, mT);
        // O título preso pela palavra mais longa (não pela altura) deixa o corpo chegar mais perto dele.
        const presoNaLargura = t.h < area.h * fr * 0.8;
        // Volta final: o corpo acompanha o título (nunca menos que 1/RAZAO_TITULO_CORPO dele), para a lâmina encher
        // sem "letra gigante e letra minúscula".
        const piso = t.fs / RAZAO_TITULO_CORPO;
        const c = fazC(area.h - t.h - gap, Math.max(piso, presoNaLargura ? Math.min(mCPreso, Math.max(CORPO.min * u, t.fs * 0.7)) : Math.min(mC, Math.max(CORPO.min * u, t.fs * (t.caixaAlta ? CORPO_SOBRE_TITULO + 0.1 : CORPO_SOBRE_TITULO)))));
        ts = [t, c];
      }
      if (ts.some((t) => !t.cabe)) continue;
      const total = ts.reduce((a, t) => a + areaDoTexto(t), 0);
      if (total >= alvo) return ts;
      if (!melhor || total > melhor.total) melhor = { ts, total };
    }
  }
  // Nada coube no alto: o desenho de sempre (o portão acusa o estouro).
  if (melhor) return melhor.ts;
  if (!comTitulo) return [fazC(area.h)];
  const t = fazT(comCorpo ? area.h * T.fr : area.h);
  return comCorpo ? [t, fazC(area.h - t.h - gap)] : [t];
}

/**
 * Título e corpo empilhados: o título nunca passa de RAZAO_TITULO_CORPO vezes o corpo (volta final). Passou: o título é
 * refeito com esse teto, na mesma altura (fica menor e cabe).
 */
function comRazao(ts: TextoDesenho[], fazT: (h: number, max?: number) => TextoDesenho): TextoDesenho[] {
  const t = ts.find((x) => x.campo === "titulo");
  const c = ts.find((x) => x.campo === "texto");
  if (!t || !c || t.fs <= c.fs * RAZAO_TITULO_CORPO + 0.5) return ts;
  const novo = fazT(t.h, c.fs * RAZAO_TITULO_CORPO);
  return ts.map((x) => (x === t ? novo : x));
}

const normalGrifo = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^\p{L}\p{N}$]+/gu, " ").trim();

const imagem = (chave: string, r: Ret, o: { ajuste?: "cover" | "contain"; raio?: number; pessoa?: boolean } = {}): Elemento => ({
  tipo: "imagem",
  chave,
  ajuste: o.ajuste ?? "cover",
  ...r,
  raio: o.raio,
  foco: o.pessoa ? "50% 28%" : "50% 50%",
});

const ehPessoa = (lam: PlantaLamina) => lam.imagem?.tipo === "pessoa" || lam.imagem?.quem === "criador" || lam.imagem?.quem === "pessoa-generica" || lam.imagem?.quem === "cliente";
const ajusteDa = (lam: PlantaLamina): "cover" | "contain" => (lam.imagem && ["grafico", "print"].includes(lam.imagem.tipo) ? "contain" : "cover");


/** Cores dentro de uma superfície (cartão ou bloco): a superfície vira o fundo; destaque e marca-texto conferidos contra ela. */
export function coresNoCartao(c: CoresLamina): CoresLamina {
  const fundo = c.painel;
  const tinta = c.naPainel;
  const candidatos = [c.destaque, c.fundo, c.marcaTexto];
  const destaque = candidatos.find((x) => contrastRatio(x, fundo) >= 3 && colorDistance(x, fundo) > 60) ?? ensureContrast(c.destaque, fundo, 3);
  const marcaTexto = [c.destaque, c.marcaTexto, c.fundo].find((x) => contrastRatio(tinta, x) >= 4.5 && colorDistance(x, fundo) > 45) ?? mix(destaque, "#ffffff", 0.6);
  const cores = { ...c, fundo, tinta, apoio: c.apoioNoPainel, destaque, naDestaque: bestTextOn(destaque, ["#ffffff", "#121212"]), marcaTexto, painel: c.fundo, naPainel: c.tinta, apoioNoPainel: c.apoio };
  return c.primaria ? coresComPrimaria(cores, c.primaria) : cores;
}


/**
 * O lugar de uma imagem que não veio, quando o post tem um número (a planta só mantém a composição com imagem nesse
 * caso): um bloco na superfície forte da marca (a cor viva na lâmina clara, o claro na escura), no lugar e no tamanho da
 * imagem do viral, com o número grande. Sem número: null (a peça usa a lâmina inteira para o texto). Nunca um ícone.
 */
export function blocoSemFoto(c: Ctx, r: Ret, raio = 0, ancora: "topo" | "centro" | "base" = "centro"): Elemento[] | null {
  const { u, lam: l, pl } = c;
  const numero = numeroDoBloco(l.conteudo);
  if (!numero) return null;
  const sup = coresNoCartao(c.cores);
  const pad = Math.min(56 * u, r.w * 0.08);
  const dentro: Ret = { x: r.x + pad, y: r.y + pad, w: r.w - 2 * pad, h: r.h - 2 * pad };
  const t = texto({ texto: numero, w: dentro.w, h: dentro.h * 0.7, fonte: pl.fontes.titulo, peso: pl.fontes.titulo.pesoForte, max: (numero.replace(/\s/g, "").length <= 4 ? 380 : 260) * u, min: 60 * u, cor: contrastRatio(sup.destaque, sup.fundo) >= 3 ? sup.destaque : sup.tinta, alinhamento: l.texto.alinhamento, caixaAlta: l.texto.caixaAlta, campo: "titulo" });
  return [{ tipo: "caixa", ...r, cor: sup.fundo, raio }, ...pilha(dentro, ancora, [t], 0)];
}

/** Faixa curta na cor de destaque acima do texto: o acento da lâmina tipográfica que perdeu a foto. */
function filete(c: Ctx, ts: TextoDesenho[]): Elemento[] {
  const t = ts[0];
  if (!t) return [];
  const w = 96 * c.u;
  const h = 10 * c.u;
  const x = t.alinhamento === "centro" ? t.x + (t.w - w) / 2 : t.alinhamento === "direita" ? t.x + t.w - w : t.x;
  const y = t.y - h - 26 * c.u;
  return y > c.area.y - 30 * c.u && contrastRatio(c.cores.destaque, c.cores.fundo) >= 3 ? [{ tipo: "caixa", x, y, w, h, cor: c.cores.destaque, raio: h / 2 }] : [];
}

// ---------------------------------------------------------------- 1. texto sobre foto

/**
 * Sem a foto, a lâmina de tipografia: o fundo é o tom do viral traduzido (a planta já trocou o tom), o texto fica na
 * mesma posição do viral, com o grifo, e grande (sem a foto, o texto é o protagonista).
 */
function textoSemFoto(c: Ctx, tamanho?: PlantaLamina["texto"]["tamanho"]): Elemento[] {
  const { lam: l } = c;
  const a = { ...c.area };
  const pos = l.texto.posicao;
  // A chamada final (fecho) fica no centro, com o cuidado da capa (R15: a chamada no topo com a lâmina vazia embaixo
  // parecia rodapé esquecido).
  const ancora = l.papel === "fecho" ? "centro" : pos === "topo" ? "topo" : pos === "base" ? "base" : "centro";
  // Texto à direita no viral: coluna de 80% à direita (à esquerda, o alinhamento já leva o texto para lá).
  if (pos === "direita") {
    a.x += a.w * 0.2;
    a.w *= 0.8;
  }
  const folga = 36 * c.u;
  // Na capa, o gancho é a lâmina inteira: enorme.
  const piso = l.papel === "capa" ? "enorme" : "grande";
  const ts = bloco(c, { ...a, y: a.y + folga, h: a.h - folga }, { ancora, tamanho: tamanho ?? noMinimo(l.texto.tamanho, piso), corpoMax: 60, encher: true });
  return [...filete(c, ts), ...ts];
}

export const textoSobreFoto: Peca = (c) => {
  const { lam: l, w, h, u } = c;
  if (!l.imagem?.tem) return textoSemFoto(c);
  const els: Elemento[] = [imagem(l.imagem.chave, { x: 0, y: 0, w, h }, { pessoa: ehPessoa(l) })];
  const pos = l.texto.posicao;
  const a = { ...c.area };
  if (pos === "esquerda") a.w *= 0.64;
  if (pos === "direita") {
    a.x += a.w * 0.36;
    a.w *= 0.64;
  }
  if (pos === "topo") a.h *= 0.62;
  if (pos === "base") {
    a.y += a.h * 0.38;
    a.h *= 0.62;
  }
  // O visual do slide (lista, número, comparação) sobre a foto: a área de texto inteira e um véu por igual (o degradê
  // some no meio da foto e a lista passa dele).
  if (l.visualNoTexto) {
    const vs = textoDaArea(c, c.area, { tinta: "#ffffff", apoio: "#ffffff", sombra: true });
    if (!cabeTudo(vs)) return soOVisual(c);
    return [...els, { tipo: "caixa", x: 0, y: 0, w, h, cor: decisoesArteLigadas() ? VEU_FOTO_R20 : "rgba(0,0,0,0.55)" }, ...vs];
  }
  const caixa = pos === "centro";
  const dentro = caixa ? { x: a.x + 40 * u, y: a.y, w: a.w - 80 * u, h: a.h } : a;
  const ts = bloco(c, dentro, { tinta: "#ffffff", apoio: "#ffffff", sombra: true });
  if (decisoesArteLigadas()) {
    const topo = Math.min(...ts.map(t => t.y)) - 24 * u;
    const base = Math.max(...ts.map(t => t.y + t.h)) + 24 * u;
    return [...els, { tipo: "caixa", x: 0, y: 0, w, h, degrade: gradienteFotoR20(h, topo, base) }, ...ts];
  }
  if (caixa) {
    // Texto no centro da foto: a foto escurece por igual, mais no meio (R15, revisão: a caixa cinza translúcida por cima
    // da foto parecia remendo).
    els.push({ tipo: "caixa", x: 0, y: 0, w, h, degrade: "linear-gradient(to bottom, rgba(0,0,0,0.25) 0%, rgba(0,0,0,0.55) 40%, rgba(0,0,0,0.55) 60%, rgba(0,0,0,0.25) 100%)" });
  } else {
    const dir = pos === "topo" ? "to bottom" : pos === "base" ? "to top" : pos === "esquerda" ? "to right" : "to left";
    els.push({ tipo: "caixa", x: 0, y: 0, w, h, degrade: `linear-gradient(${dir}, rgba(0,0,0,0.62) 0%, rgba(0,0,0,0.38) 38%, rgba(0,0,0,0) 68%)` });
  }
  return [...els, ...ts];
};

// ---------------------------------------------------------------- 2 e 3. foto em cima / embaixo

function fotoETexto(c: Ctx, fotoEmCima: boolean, fr0: number = FR_OCUPA[c.lam.imagem?.ocupa ?? "metade"]): Elemento[] {
  // A capa é o gancho: a foto deixa ao menos metade da lâmina para o título (R15: o gancho miúdo sob a foto não para
  // ninguém no feed).
  const fr = c.lam.papel === "capa" ? Math.min(fr0, 0.5) : fr0;
  const { lam: l, u, quadro: q } = c;
  const ih = Math.round(q.h * fr);
  const ir: Ret = fotoEmCima ? { x: q.x, y: q.y, w: q.w, h: ih } : { x: q.x, y: q.y + q.h - ih, w: q.w, h: ih };
  const vao = 44 * u;
  const ta: Ret = fotoEmCima
    ? { x: c.area.x, y: ir.y + ir.h + vao, w: c.area.w, h: c.area.y + c.area.h - (ir.y + ir.h + vao) }
    : { x: c.area.x, y: c.area.y, w: c.area.w, h: ir.y - vao - c.area.y };
  const raio = c.emCartao ? 10 * u : 0;
  const ancora = l.texto.posicao === "centro" ? "centro" : fotoEmCima ? (l.texto.posicao === "base" ? "base" : "topo") : l.texto.posicao === "base" ? "base" : "topo";
  if (l.imagem?.tem) {
    // A área de texto ao lado da imagem também enche (o texto curto não fica pequeno num canto da área dele).
    const ts = textoDaArea(c, ta, { ancora, encher: true });
    // O visual do slide não coube ao lado da foto do tamanho do viral: a foto encolhe (até ~1/4) e, sem jeito, sai.
    if (l.visualNoTexto && !cabeTudo(ts)) {
      if (fr > 0.26) return fotoETexto(c, fotoEmCima, fr > 0.4 ? fr * 0.75 : Math.max(0.25, fr * 0.7));
      return soOVisual(c);
    }
    return [imagem(l.imagem.chave, ir, { ajuste: ajusteDa(l), raio, pessoa: ehPessoa(l) }), ...ts];
  }
  // Sem a foto: o número do post no lugar dela e o texto, que enche o lugar dele; sem número, a lâmina de texto.
  const sf = blocoSemFoto(c, ir, raio, fotoEmCima ? "base" : "topo");
  if (!sf) return textoSemFoto(c);
  return [...sf, ...bloco(c, ta, { ancora, encher: true })];
}
export const fotoTopoTextoBase: Peca = (c) => fotoETexto(c, true);
export const textoTopoFotoBase: Peca = (c) => fotoETexto(c, false);

// ---------------------------------------------------------------- 4. foto ao lado

/**
 * Foto de um lado, texto do outro. A coluna de texto tem largura mínima (o corpo na letra mínima com ~20 caracteres
 * por linha) e o texto tem de caber nela; se não, a lâmina empilha (foto em cima, texto embaixo), como o viral faz no
 * celular (auditoria A8).
 */
export const fotoLadoTexto: Peca = (c) => fotoLadoTextoEm(c, FR_LADO[c.lam.imagem?.ocupa ?? "metade"]);

/**
 * A foto ao lado numa fração da largura. Com a foto, se o texto mal ocupa a coluna dele (preso pela palavra mais longa,
 * como "cancelamento" numa coluna de 412 px), a foto cede largura (até ~1/3) e fica a versão em que o texto ocupa mais.
 */
function fotoLadoTextoEm(c: Ctx, fr: number): Elemento[] {
  const { lam: l, u, quadro: q, pl } = c;
  const fotoNaEsquerda = l.texto.posicao === "direita";
  const iw = Math.round(q.w * fr);
  const ir: Ret = fotoNaEsquerda ? { x: q.x, y: q.y, w: iw, h: q.h } : { x: q.x + q.w - iw, y: q.y, w: iw, h: q.h };
  const vao = 44 * u;
  const ta: Ret = fotoNaEsquerda ? { x: ir.x + iw + vao, y: c.area.y, w: c.area.x + c.area.w - (ir.x + iw + vao), h: c.area.h } : { x: c.area.x, y: c.area.y, w: ir.x - vao - c.area.x, h: c.area.h };
  const tamanho = l.texto.tamanho === "enorme" ? "grande" : l.texto.tamanho;
  const ancora = l.texto.posicao === "base" ? "base" : l.texto.posicao === "centro" ? "centro" : "topo";
  const raio = c.emCartao ? 10 * u : 0;
  const larguraMin = CARACTERES_POR_LINHA * CORPO.min * u * lcEfetivo(pl.fontes.corpo, false, pl.fontes.corpo.peso);
  const empilha = (): Elemento[] => fotoETexto(c, l.texto.posicao !== "topo");
  if (ta.w < larguraMin) return empilha();
  if (l.imagem?.tem) {
    const ts = textoDaArea(c, ta, { ancora, tamanho, encher: true });
    if (!cabeTudo(ts)) return empilha();
    // Quanto o texto ocupa da coluna dele; a versão com a foto mais estreita é comparada pela mancha absoluta.
    const mancha = (els: Elemento[]) => textosDe(els).filter((t) => t.campo === "titulo" || t.campo === "texto").reduce((a, t) => a + areaDoTexto(t), 0);
    if (mancha(ts) / (ta.w * ta.h) < 0.5 && fr > 0.36) {
      const menor = fotoLadoTextoEm(c, Math.max(0.34, fr - 0.08));
      if (menor.some((e) => e.tipo === "imagem") && mancha(menor) > mancha(ts) * 1.15) return menor;
    }
    return [imagem(l.imagem.chave, ir, { ajuste: ajusteDa(l), pessoa: ehPessoa(l), raio }), ...ts];
  }
  const sf = blocoSemFoto(c, ir, raio, "centro");
  if (!sf) return textoSemFoto(c);
  const ts = bloco(c, ta, { ancora, tamanho, encher: true });
  if (ts.some((t) => !t.cabe)) return empilha();
  return [...sf, ...ts];
}

// ---------------------------------------------------------------- 5. só texto

/** Só texto: o texto ocupa a lâmina (a letra cresce até o alvo), na posição e no alinhamento do viral. */
export const soTexto: Peca = (c) => bloco(c, c.area, { encher: true, ...(c.lam.papel === "fecho" ? { ancora: "centro" as const } : {}) });

// ---------------------------------------------------------------- 6. cartão (o cartão é desenhado pelo diagrama)

export const cartao: Peca = (c) => {
  const l = c.lam;
  if (!l.imagem) return soTexto(c);
  // Texto de um lado, imagem do outro; texto embaixo ou no centro, imagem em cima; texto em cima, imagem embaixo.
  if (l.texto.posicao === "esquerda") return fotoLadoTexto(c);
  if (l.texto.posicao === "direita") return fotoLadoTexto(c);
  return l.texto.posicao === "topo" ? textoTopoFotoBase(c) : fotoTopoTextoBase(c);
};

// ---------------------------------------------------------------- 7, 8 e 9: o visual do slide (número, lista, comparação)

/**
 * Opções do visual desenhado numa área (a lâmina inteira, ou a área de texto de uma composição com imagem, onde o
 * visual entra no lugar do texto corrido e a imagem fica).
 */
interface OpcoesVisual {
  /** Cor do texto (sobre a foto, branco). */
  tinta?: string;
  sombra?: boolean;
  /** A área é a lâmina inteira: o texto cresce para ocupá-la (ALVO_ENCHER). */
  encher?: boolean;
}

const cabeTudo = (els: Elemento[]) => els.every((e) => e.tipo !== "texto" || e.cabe);
const textosDe = (els: Elemento[]) => els.filter((e): e is TextoDesenho => e.tipo === "texto");
const menorTitulo = (t: PlantaLamina["texto"]["tamanho"]) => (t === "enorme" || t === "grande" ? "medio" : t);

/**
 * O número em destaque numa área: o número grande (na cor de destaque; na foto, na cor do texto), embaixo dele o
 * resto do título, e o corpo (sem corpo, a legenda do número que o post trouxe). O título nunca passa do número.
 */
export function numeroEm(c: Ctx, area: Ret, o: OpcoesVisual = {}): Elemento[] {
  const { lam: l, pl, u } = c;
  const numero = l.conteudo.numero ?? numeroEmDestaque(l.conteudo.titulo, l.conteudo.corpo);
  if (!numero) return bloco(c, area, { tinta: o.tinta, apoio: o.tinta, sombra: o.sombra, encher: o.encher });
  const alinhamento = l.texto.alinhamento;
  const corN = o.tinta ?? (contrastRatio(c.cores.destaque, c.cores.fundo) >= 3 ? c.cores.destaque : c.cores.tinta);
  // O título que é parte do número ("7,5 dias" sob "7,5 dias úteis") não se repete embaixo dele.
  const tituloLimpo = linhasDoTexto(l.conteudo.titulo).filter(Boolean).join(" ");
  // R20/P1-D: rótulo é um elemento separado; não retirar só o número da frase.
  const passo = decisoesArteLigadas() && /^passo\s/i.test(tituloLimpo) ? passoDoTitulo(tituloLimpo) : null;
  if (passo && passo.resto && String(passo.numero) === numero) {
    const rotulo = texto({ texto: `Passo ${passo.numero}`, w: area.w, h: 72 * u, fonte: pl.fontes.corpo, peso: pl.fontes.corpo.pesoForte, max: 44 * u, min: 44 * u, cor: o.tinta ?? c.cores.tinta, alinhamento, caixaAlta: false, campo: "item", sombra: o.sombra });
    const ts = bloco(c, { ...area, h: area.h - rotulo.h - 26 * u }, { titulo: passo.resto, ancora: "topo", tinta: o.tinta, apoio: o.tinta, sombra: o.sombra, encher: o.encher });
    return pilha(area, ancoraDe(l.texto.posicao), [rotulo, ...ts], 26 * u);
  }
  const resto = normalGrifo(tituloLimpo) && normalGrifo(inquebravel(numero)).includes(normalGrifo(tituloLimpo)) ? "" : semRepetirDestaque(tituloLimpo, numero);
  const legenda = !temTexto(l.conteudo.corpo) && l.conteudo.legenda ? l.conteudo.legenda : undefined;
  // Número curto ("80", "75°", "60%") pode ser cartaz; com pouco texto embaixo, o número longo ("7,5 dias úteis") também
  // cresce (a lâmina é o número).
  const curto = numero.replace(/\s/g, "").length <= 4;
  const poucoTexto = `${resto} ${legenda ?? linhasDoTexto(l.conteudo.corpo).join(" ")}`.split(/\s+/).filter(Boolean).length <= 10;
  // Volta final ("60%, uma frase embaixo e um espaço grande sem nada"): o número é menor e a frase embaixo dele cresce.
  const fatia = curto ? 0.36 : poucoTexto ? 0.38 : 0.3;
  const n = texto({ texto: inquebravel(numero), w: area.w, h: area.h * fatia, fonte: pl.fontes.titulo, peso: pl.fontes.titulo.pesoForte, max: (curto ? 320 : poucoTexto ? 280 : 240) * u, min: Math.min(96 * u, area.h * 0.2), cor: corN, alinhamento, caixaAlta: l.texto.caixaAlta, campo: "titulo", sombra: o.sombra });
  const sobra: Ret = { ...area, h: area.h - n.h - 26 * u };
  const ts = bloco(c, sobra, { titulo: resto, corpo: legenda, tamanho: menorTitulo(l.texto.tamanho), ancora: "topo", tinta: o.tinta, apoio: o.tinta, sombra: o.sombra, encher: o.encher, tetoTitulo: n.fs * 0.62 });
  const total = n.h + 26 * u + (ts.length ? ts[ts.length - 1].y + ts[ts.length - 1].h - sobra.y : 0);
  const a = ancoraDe(l.texto.posicao);
  const y0 = total > area.h || a === "topo" ? area.y : a === "base" ? area.y + area.h - total : area.y + (area.h - total) / 2;
  const nx = alinhamento === "centro" ? area.x + (area.w - n.w) / 2 : area.x;
  const desloca = y0 + n.h + 26 * u - sobra.y;
  return [{ ...n, x: nx, y: y0, caixa: { ...n.caixa, x: nx, y: y0 } }, ...ts.map((t) => ({ ...t, y: t.y + desloca }))];
}

export const numeroGigante: Peca = (c) => numeroEm(c, c.area, { encher: true });

/**
 * A lista numa área: o título (e o corpo, quando cabe) em cima e os itens embaixo, um por linha, com o marcador
 * numerado na cor de destaque. Poucos itens enchem a área com letra maior. Sem lugar para o corpo, os itens ficam (o
 * visual do texto nunca some; o corpo é o que cede).
 */
export function listaEm(c: Ctx, area: Ret, o: OpcoesVisual = {}): Elemento[] {
  const { lam: l, pl, u } = c;
  const todos = itensDaLista(l.conteudo);
  if (todos.length < 2) return bloco(c, area, { tinta: o.tinta, apoio: o.tinta, sombra: o.sombra, encher: o.encher });
  const itens = todos.slice(0, 6);
  const n = itens.length;
  const tinta = o.tinta ?? c.cores.tinta;
  const vao = 20 * u;
  const vaoTopo = 44 * u;
  // Cada item numa faixa da largura da área (a lista do viral é um bloco, não frases soltas): o marcador e o texto
  // dentro dela, na superfície neutra da lâmina (sobre a foto, um véu claro).
  const px = 26 * u;
  const py = 18 * u;
  const faixa = o.tinta ? "rgba(255,255,255,0.16)" : mix(c.cores.fundo, c.cores.tinta, 0.07);
  const comTopo = temTexto(l.conteudo.titulo) || temTexto(l.conteudo.corpo);
  const medir = (tw: number, max: number, min: number, hItem: number) => itens.map((it) => texto({ texto: it, w: tw, h: hItem, fonte: pl.fontes.corpo, peso: pl.fontes.corpo.pesoForte, max, min, cor: tinta, campo: "item", sombra: o.sombra }));
  /**
   * Itens numa altura: a mesma letra em todos, a MAIOR para a pilha inteira caber, cada item com a altura que o texto dele
   * ocupa. R18 (nota do Bruno no pets, lâmina 7: "sobrou um espaço em branco que não precisava; aumente os bullets"): antes
   * cada item ganhava a mesma caixa, e um item de duas linhas encolhia a letra dos três (32 px, abaixo do mínimo, com a base
   * vazia). O item curto agora sobra em altura, e o longo ocupa duas linhas.
   */
  const itensEm = (alturaItens: number) => {
    // Poucos itens: letra maior (até 124 px em 1080); o marcador acompanha a letra.
    const maxItem = Math.max(60, Math.min(124, 34 + 300 / n)) * u;
    const larguraTexto = (lado: number) => area.w - 2 * px - lado - 24 * u;
    const empilhar = (fs: number) => {
      const lado = Math.max(56 * u, fs * 1.05);
      const ts = medir(larguraTexto(lado), fs, fs, 1e6);
      const alturas = ts.map((t) => Math.max(t.h, lado) + 2 * py);
      return { ts, lado, fs, alturas, total: alturas.reduce((a, x) => a + x, 0) + vao * (n - 1) };
    };
    for (let fs = maxItem; fs > CORPO.min * u; fs -= 2 * u) {
      const e = empilhar(fs);
      if (e.total <= alturaItens) return e;
    }
    return empilhar(CORPO.min * u);
  };
  // Os itens primeiro (no máximo ~60% da área quando há título), depois o título e o corpo enchem o que sobra, com o
  // título nunca muito maior que os itens. Sem lugar para o corpo, os itens ficam (o corpo é o que cede).
  const montar = (comCorpo: boolean, fracao = comTopo ? (comCorpo ? 0.6 : 0.72) : 1) => {
    const it = itensEm(area.h * fracao);
    const hTopo = area.h - it.total - vaoTopo;
    const topo = comTopo
      ? bloco(c, { ...area, h: hTopo }, { corpo: comCorpo ? undefined : "", ancora: "topo", tamanho: l.texto.tamanho === "enorme" ? "grande" : l.texto.tamanho, fr: comCorpo ? 0.6 : 1, encher: true, tetoTitulo: Math.max(TAMANHO_TITULO.medio.max * u, it.fs * 2.2), tetoCorpo: Math.max(CORPO.min * u, it.fs * 0.9), tinta: o.tinta, apoio: o.tinta, sombra: o.sombra })
      : [];
    return { it, topo };
  };
  const comCorpo = temTexto(l.conteudo.corpo);
  let m = montar(comCorpo);
  // R18: os itens crescem, mas o corpo não encolhe abaixo do mínimo de leitura por causa deles: se encolheu, os itens cedem um
  // pouco de altura (de 60% para 55%, 50% e 46% da área) até o corpo caber na letra mínima.
  if (comCorpo && comTopo) {
    for (const fracao of [0.55, 0.5, 0.46]) {
      if (m.topo.every((t) => t.tipo !== "texto" || t.campo !== "texto" || t.fs + 0.5 >= CORPO.min * u)) break;
      m = montar(comCorpo, fracao);
    }
  }
  if (comCorpo && temTexto(l.conteudo.titulo) && !cabeTudo([...m.topo, ...m.it.ts])) m = montar(false);
  const { it, topo } = m;
  // O grupo (título, corpo e itens) na posição do viral; a sobra vira respiro entre os itens (até 3 vezes o vão).
  const hTopoUsado = topo.length ? topo[topo.length - 1].y + topo[topo.length - 1].h - area.y : 0;
  const sobra = area.h - hTopoUsado - (topo.length ? vaoTopo : 0) - it.total;
  const extra = n > 1 && sobra > 0 ? Math.min(vao * 2, sobra / (n - 1)) : 0;
  const total = hTopoUsado + (topo.length ? vaoTopo : 0) + it.total + extra * (n - 1);
  const a = ancoraDe(l.texto.posicao);
  const y0 = total >= area.h || a === "topo" ? area.y : a === "base" ? area.y + area.h - total : area.y + (area.h - total) / 2;
  const dy = y0 - area.y;
  const els: Elemento[] = topo.map((t) => ({ ...t, y: t.y + dy, caixa: { ...t.caixa, y: t.caixa.y + dy } }));
  let y = y0 + hTopoUsado + (topo.length ? vaoTopo : 0);
  it.ts.forEach((t, k) => {
    const hl = it.alturas[k];
    els.push({ tipo: "caixa", x: area.x, y, w: area.w, h: hl, cor: faixa, raio: 18 * u });
    // O marcador acompanha a primeira linha do item.
    const dentro = hl - 2 * py;
    const yt = y + py + (dentro - t.h) / 2;
    const ym = yt + Math.max(0, (t.fs * t.lh - it.lado) / 2);
    els.push({ tipo: "caixa", x: area.x + px, y: ym, w: it.lado, h: it.lado, cor: c.cores.destaque, raio: it.lado / 2 });
    const num = texto({ texto: String(k + 1), w: it.lado, h: it.lado, fonte: pl.fontes.titulo, peso: pl.fontes.titulo.pesoForte, max: it.lado * 0.53, min: 24 * u, cor: c.cores.naDestaque, alinhamento: "centro", campo: "item" });
    els.push({ ...num, x: area.x + px, y: ym + (it.lado - num.h) / 2 });
    els.push({ ...t, x: area.x + px + it.lado + 24 * u, y: yt });
    y += hl + vao + extra;
  });
  return els;
}

export const lista: Peca = (c) => listaEm(c, c.area, { encher: true });

const forteDe = (c: Ctx) => c.cores.destaque;

/**
 * A comparação numa área: título (e corpo) em cima e os dois lados em caixas, "antes" na superfície neutra e "depois"
 * na cor forte da marca, cada um com o rótulo pequeno.
 */
export function comparacaoEm(c: Ctx, area: Ret, o: OpcoesVisual = {}): Elemento[] {
  const { lam: l, pl, u, paisagem } = c;
  // Dois lados de verdade (o visual de comparação ou "antes:/depois:"); duas frases quaisquer não são uma comparação.
  const lados = l.conteudo.lados;
  if (!lados) return bloco(c, area, { tinta: o.tinta, apoio: o.tinta, sombra: o.sombra, encher: o.encher });
  const fazTopo = (fr: number) => bloco(c, { ...area, h: area.h * fr }, { ancora: "topo", tamanho: l.texto.tamanho === "enorme" ? "grande" : l.texto.tamanho, fr: 0.6, tinta: o.tinta, apoio: o.tinta, sombra: o.sombra, encher: o.encher, tetoTitulo: TAMANHO_TITULO.grande.max * u });
  // Volta final: o corpo não desce do mínimo legível; quando ele não cabe na faixa de cima, a faixa cresce e os lados encolhem.
  const primeiro = fazTopo(0.34);
  const topo = primeiro.every((t) => t.cabe) ? primeiro : fazTopo(0.5);
  const y0 = topo.length ? topo[topo.length - 1].y + topo[topo.length - 1].h + 40 * u : area.y;
  const vao = 28 * u;
  const lado = (k: number): Ret => (paisagem ? { x: area.x + k * ((area.w + vao) / 2), y: y0, w: (area.w - vao) / 2, h: area.y + area.h - y0 } : { x: area.x, y: y0 + k * ((area.y + area.h - y0 + vao) / 2), w: area.w, h: (area.y + area.h - y0 - vao) / 2 });
  const neutro = colorDistance(c.cores.painel, c.cores.fundo) > 60 && c.cores.painel !== forteDe(c) ? c.cores.painel : mix(c.cores.fundo, c.cores.tinta, 0.1);
  const forte = c.cores.destaque;
  const naForte = bestTextOn(forte, ["#ffffff", "#121212"]);
  const els: Elemento[] = [...topo];
  lados.forEach((t, k) => {
    const r = lado(k);
    const bg = k ? forte : neutro;
    const cor = k ? naForte : ensureContrast(c.cores.tinta, neutro, 4.5);
    els.push({ tipo: "caixa", ...r, cor: bg, raio: 24 * u });
    const dentro: Ret = { x: r.x + 48 * u, y: r.y + 28 * u, w: r.w - 96 * u, h: r.h - 56 * u };
    const rotulo = texto({ texto: k ? "Depois" : "Antes", w: dentro.w, h: 44 * u, fonte: pl.fontes.corpo, peso: pl.fontes.corpo.pesoForte, max: 34 * u, min: 26 * u, cor, campo: "item", caixaAlta: true, espacamento: 2 * u, lh: 1.1 });
    // O lado ocupa a caixa dele (até 110 px em 1080; a letra para antes de virar uma palavra por linha).
    const tx = texto({ texto: t, w: dentro.w, h: dentro.h - rotulo.h - 10 * u, fonte: pl.fontes.titulo, max: Math.min(110 * u, dentro.w / (12 * lcEfetivo(pl.fontes.titulo, l.texto.caixaAlta, pl.fontes.titulo.peso))), min: 30 * u, cor, campo: "texto", caixaAlta: l.texto.caixaAlta });
    els.push(...pilha(dentro, "centro", [rotulo, tx], 10 * u));
  });
  return els;
}

export const comparacao: Peca = (c) => comparacaoEm(c, c.area, { encher: true });

/**
 * O texto da área de texto de uma composição com imagem: o visual que o slide pede (planta: `visualNoTexto`) no lugar
 * do texto corrido, ou o bloco de título e corpo.
 */
function textoDaArea(c: Ctx, area: Ret, o: OpcoesBloco = {}): Elemento[] {
  const v = c.lam.visualNoTexto;
  const ov: OpcoesVisual = { tinta: o.tinta, sombra: o.sombra };
  if (v === "lista") return listaEm(c, area, ov);
  if (v === "numero") return numeroEm(c, area, ov);
  if (v === "comparacao") return comparacaoEm(c, area, ov);
  return bloco(c, area, o);
}

/** Sem lugar para o visual nem com a imagem menor: a composição que mostra o visual, sem a imagem. */
function soOVisual(c: Ctx): Elemento[] {
  const v = c.lam.visualNoTexto;
  if (v === "lista") return listaEm(c, c.area, { encher: true });
  if (v === "numero") return numeroEm(c, c.area, { encher: true });
  if (v === "comparacao") return comparacaoEm(c, c.area, { encher: true });
  return soTexto(c);
}

// ---------------------------------------------------------------- 10. print de post (X)

/** Texto do print: título e corpo como quem escreve no celular (quebras preservadas), sem hashtag. */
function textoDoPrint(l: PlantaLamina): string {
  const t = [l.conteudo.titulo, l.conteudo.corpo].filter((x) => temTexto(x)).join("\n");
  return t
    .split(/\r?\n/)
    .map((x) => x.replace(/(^|\s)#[\p{L}\p{N}_]+/gu, "").replace(/[ \t]+$/g, ""))
    .join("\n")
    .trim();
}

/** Avatar redondo: foto de quem fala, senão o logo da marca, senão a silhueta padrão da rede. */
function avatar(c: Ctx, r: Ret, escuro: boolean): Elemento[] {
  if (c.img.tem("autor")) return [imagem("autor", r, { raio: r.w / 2, pessoa: true })];
  if (c.img.tem("logo")) return [{ tipo: "caixa", ...r, cor: "#ffffff", raio: r.w / 2, borda: { cor: escuro ? "#2f3336" : "#e7e7e7", largura: 2 * c.u } }, imagem("logo", { x: r.x + r.w * 0.16, y: r.y + r.h * 0.16, w: r.w * 0.68, h: r.h * 0.68 }, { ajuste: "contain" })];
  return [{ tipo: "svg", ...r, viewBox: "0 0 24 24", tracos: TRACO_SILHUETA(escuro ? "#3e4144" : "#cfd9de", escuro ? "#8b8f93" : "#ffffff"), nome: "silhueta", cor: escuro ? "#3e4144" : "#cfd9de" }];
}

/**
 * R15 (Bruno, 04/10: "o template do X tá bom, mas achei um pouco pequeno"): o print ocupa a largura da lâmina com letra
 * de leitura grande, como os prints da régua de gosto (o texto do tweet com 56 a 72 px em 1080, ~30% da altura no tweet
 * curto). Antes o print copiava o tamanho do viral (o tweet pequeno no meio do fundo ficava pequeno) e descia a 32 px.
 */
const ESCALA_PRINT = 1.12;
export const PRINT_TEXTO = { max: 76, min: 50 } as const;
/** Altura do cabeçalho do print (avatar e o respiro até o texto), para centrar o bloco do fio na lâmina. */
export const cabecalhoDoPrint = (cu: number) => Math.round(118 * cu * ESCALA_PRINT) + 58 * cu * ESCALA_PRINT;

export const printPost: Peca = (c) => {
  const { lam: l, pl, w, h } = c;
  const esc = ESCALA_PRINT;
  const u = c.u * esc;
  const escuro = luminance(l.cores.fundo) < 0.2;
  const tinta = l.cores.tinta;
  const cinza = l.cores.apoio;
  const mx = Math.round(72 * c.u);
  const largura = w - 2 * mx;
  const lado = Math.round(118 * u);
  const nomeFs = 40 * u;
  const marcaW = 190 * u;
  const nome = texto({ texto: c.pl.autor.nome, w: largura - lado - 26 * u - marcaW - (c.pl.autor.selo ? 50 * u : 0), h: nomeFs * 1.2, fonte: pl.fontes.rede, peso: 700, max: c.pl.autor.arroba ? nomeFs : 44 * u, min: 28 * u, cor: tinta, campo: "marca", lh: 1.18 });
  // Sem o @ de quem fala (o código nunca inventa o @ de uma pessoa), o cabeçalho é só o nome, centrado no avatar.
  const temArroba = !!c.pl.autor.arroba;
  const arroba = temArroba ? texto({ texto: c.pl.autor.arroba, w: largura - lado - 26 * u - marcaW, h: 38 * u * 1.2, fonte: pl.fontes.rede, max: 37 * u, min: 28 * u, cor: cinza, campo: "arroba", lh: 1.18 }) : null;
  const corpoTexto = textoDoPrint(l);
  // Fio (R15): a letra varia pelo tweet, como num fio real. A lâmina 1 (uma linha que abre o mistério) e o tweet curto
  // ficam grandes; o tweet longo e o com imagem, na letra de leitura; a imagem anexada vai embaixo do texto.
  const fio = c.pl.fio;
  const comImagem = fio && !!l.imagem?.tem;
  // Volta final (Bruno: "essa fonte que vai mudando ao longo dos posts... algo mais parecido com o X"): no fio, a mesma
  // letra em todas as lâminas (comCorpoUnico acha a maior que cabe no tweet mais longo); o tweet curto não vira cartaz.
  const unicoFio = fio && c.pl.corpoUnico ? c.pl.corpoUnico : null;
  const faixa = unicoFio ? { max: unicoFio, min: unicoFio } : !fio ? PRINT_TEXTO : { max: 64, min: 44 };
  const alturaImagem = comImagem ? Math.round(h * 0.42) : 0;
  // O texto do print é o protagonista: letra de leitura grande (PRINT_TEXTO), sempre maior que o nome.
  const corpo = texto({ texto: corpoTexto, w: largura, h: h - 2 * 90 * u - lado - 60 * u - (comImagem ? alturaImagem + 40 * u : 0), fonte: pl.fontes.rede, max: faixa.max * c.u, min: faixa.min * c.u, cor: tinta, campo: "texto", respiros: true, lh: 1.3, grifo: grifoDesenho(l, l.cores) });
  const blocoH = lado + 58 * u + corpo.h + (comImagem ? 40 * u + alturaImagem : 0);
  // R15C (Bruno, 06/10: "colocaria a foto e texto central na tela e não lá em cima"): no fio, o bloco (cabeçalho, texto
  // e imagem) fica no centro da lâmina. Os tweets só de texto começam na mesma altura (fioTopo, a do mais longo deles),
  // para o cabeçalho não pular entre eles; o tweet com imagem se centra sozinho.
  const a = fio ? "fio" : comImagem ? "topo" : l.texto.posicao === "topo" ? "topo" : l.texto.posicao === "base" ? "base" : "centro";
  // No centro, o cabeçalho fica na mesma altura em todas as lâminas (a ~28% da lâmina) quando o tweet cabe dali para
  // baixo: no carrossel de prints, o avatar não pula de lugar de uma lâmina para a outra.
  const yFixo = h * 0.28;
  const centroFio = Math.max(130 * c.u, (h - blocoH) / 2);
  const y0 =
    a === "fio" ? (!comImagem && c.pl.fioTopo !== undefined ? Math.min(c.pl.fioTopo, Math.max(130 * c.u, h - 90 * u - blocoH)) : centroFio)
    : a === "topo" ? 110 * u : a === "base" ? h - 110 * u - blocoH : yFixo + blocoH <= h - 110 * u ? yFixo : (h - blocoH) / 2;
  const tx = mx + lado + 26 * u;
  const cabH = nome.h + (arroba ? 4 * u + arroba.h : 0);
  const yNome = y0 + (lado - cabH) / 2;
  const els: Elemento[] = [...avatar(c, { x: mx, y: y0, w: lado, h: lado }, escuro), { ...nome, x: tx, y: yNome }];
  if (arroba) els.push({ ...arroba, x: tx, y: yNome + nome.h + 4 * u });
  if (c.pl.autor.selo) {
    const larguraNome = Math.min(nome.w, c.pl.autor.nome.length * nome.fs * 0.6);
    els.push({ tipo: "svg", x: tx + larguraNome + 10 * u, y: yNome + nome.fs * 0.12, w: nome.fs * 1.02, h: nome.fs * 1.02, viewBox: "0 0 22 22", tracos: TRACO_SELO(), nome: "selo", cor: "#1d9bf0" });
  }
  // No canto, o menu de três pontos de qualquer rede social. Volta final (Bruno): nada do logo do X nem do ".com",
  // porque nem todo founder usa o X; o desenho continua o de um post de rede.
  const pontoR = 5.5 * u;
  const pontosW = 46 * u;
  const pontosY = y0 + lado / 2 - pontoR;
  els.push({
    tipo: "svg",
    x: w - mx - pontosW,
    y: pontosY,
    w: pontosW,
    h: pontoR * 2,
    viewBox: "0 0 46 11",
    tracos: [5.5, 23, 40.5].map((cx) => ({ el: "circle" as const, cx, cy: 5.5, r: 5.5, fill: cinza })),
    nome: "menu",
    cor: cinza,
  });
  els.push({ ...corpo, x: mx, y: y0 + lado + 58 * u });
  if (comImagem && l.imagem) {
    const yi = y0 + lado + 58 * u + corpo.h + 40 * u;
    els.push(imagem(l.imagem.chave, { x: mx, y: yi, w: largura, h: Math.min(alturaImagem, h - 90 * u - yi) }, { raio: 28 * c.u }));
  }
  // Fio: "1/7" no canto, como os fios que viralizam numeram o tweet.
  if (fio && c.pl.total > 1) {
    const n = texto({ texto: `${l.i + 1}/${c.pl.total}`, w: 160 * c.u, h: 50 * c.u, fonte: pl.fontes.rede, max: 34 * c.u, min: 34 * c.u, cor: cinza, campo: "marca", lh: 1, alinhamento: "direita" });
    els.push({ ...n, x: w - mx - n.w, y: 56 * c.u });
  }
  return els;
};

// ---------------------------------------------------------------- 11. print de conversa (WhatsApp)

interface Fala {
  quem: string | null;
  texto: string;
  minha: boolean;
}

/** "Nome: mensagem" vira fala; quem é a marca, o autor ou "eu" fala do lado de cá (verde). Sem nomes, tudo é recebido. */
export function falasDoTexto(t: string, autor: string, marca: string): Fala[] {
  const eu = new RegExp(`^(eu|voc[eê]|${escapar(autor.split(" ")[0])}|${escapar(marca.split(" ")[0])})$`, "i");
  const out: Fala[] = [];
  for (const linha of t.split(/\r?\n/).map((x) => x.trim()).filter(Boolean)) {
    const m = linha.match(/^([\p{L}][\p{L} .]{0,22}):\s*(.+)$/u);
    if (m) out.push({ quem: m[1].trim(), texto: m[2].trim(), minha: eu.test(m[1].trim()) });
    else if (out.length && out[out.length - 1].quem) out.push({ ...out[out.length - 1], texto: linha });
    else out.push({ quem: null, texto: linha, minha: false });
  }
  return out;
}
const escapar = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") || "\u0000";

export const printConversa: Peca = (c) => {
  const { lam: l, pl, u, w, h } = c;
  const escuro = luminance(l.cores.fundo) < 0.2;
  const P = escuro
    ? { fundo: "#0b141a", barra: "#202c33", tinta: "#e9edef", cinza: "#8696a0", dele: "#202c33", minha: "#005c4b", tique: "#53bdeb" }
    : { fundo: "#efeae2", barra: "#f0f2f5", tinta: "#111b21", cinza: "#667781", dele: "#ffffff", minha: "#d9fdd3", tique: "#53bdeb" };
  const t = [l.conteudo.titulo, l.conteudo.corpo].filter((x) => temTexto(x)).join("\n");
  const falas = falasDoTexto(t, c.pl.autor.nome, c.pl.marca.nome).slice(0, 9);
  const contato = falas.find((f) => !f.minha && f.quem)?.quem ?? "Cliente";
  const barraH = 150 * u;
  const els: Elemento[] = [
    { tipo: "caixa", x: 0, y: 0, w, h, cor: P.fundo },
    { tipo: "caixa", x: 0, y: 0, w, h: barraH, cor: P.barra },
    { tipo: "svg", x: 26 * u, y: barraH / 2 - 22 * u, w: 44 * u, h: 44 * u, viewBox: "0 0 24 24", tracos: TRACO_VOLTAR(P.tinta), nome: "voltar", cor: P.tinta },
    { tipo: "svg", x: 82 * u, y: barraH / 2 - 42 * u, w: 84 * u, h: 84 * u, viewBox: "0 0 24 24", tracos: TRACO_SILHUETA(escuro ? "#3e4144" : "#dfe5e7", escuro ? "#8b8f93" : "#ffffff"), nome: "silhueta", cor: escuro ? "#3e4144" : "#dfe5e7" },
    { ...texto({ texto: contato, w: w - 300 * u, h: 50 * u, fonte: pl.fontes.rede, peso: 700, max: 38 * u, min: 30 * u, cor: P.tinta, campo: "marca", lh: 1.15 }), x: 190 * u, y: barraH / 2 - 40 * u },
    { ...texto({ texto: "online", w: 300 * u, h: 36 * u, fonte: pl.fontes.rede, max: 28 * u, min: 24 * u, cor: P.cinza, campo: "marca", lh: 1.15 }), x: 190 * u, y: barraH / 2 + 6 * u },
  ];
  const maxW = w * 0.74;
  const padX = 28 * u;
  const padY = 18 * u;
  const disp = h - barraH - 80 * u;
  // Volta final: a bolha começa grande e só desce até o corpo mínimo; abaixo disso (conversa longa demais), a auditoria
  // de legibilidade acusa e o portão pede menos texto.
  let fs = 52 * u;
  let medidas: TextoDesenho[] = [];
  for (; fs >= 34 * u; fs -= 2 * u) {
    medidas = falas.map((f) => texto({ texto: f.texto, w: maxW - 2 * padX - 90 * u, h: 9999, fonte: pl.fontes.rede, max: fs, min: fs, cor: P.tinta, campo: "texto", lh: 1.3, grifo: grifoDesenho(l, { ...l.cores, fundo: f.minha ? P.minha : P.dele, tinta: P.tinta }, P.tinta) }));
    const total = medidas.reduce((a, m) => a + m.h + 2 * padY + 18 * u, 0);
    if (total <= disp) break;
  }
  let y = barraH + 40 * u;
  falas.forEach((f, k) => {
    const m0 = medidas[k];
    // A hora vai no fim da última linha, como no app; sem lugar ao lado dela, numa linha própria embaixo (nunca por
    // cima do texto). A bolha tem a largura do texto de verdade.
    const ls = linhasDoDesenho(m0);
    const larg = Math.min(m0.w, Math.ceil(Math.max(...ls.map((r) => r.w))) + 4 * u);
    const horaW = (f.minha ? 108 : 70) * u + 14 * u;
    const ultima = ls[ls.length - 1]?.w ?? 0;
    const mesmaLinha = ultima + horaW <= m0.w + 90 * u;
    const m = { ...m0, w: larg, caixa: { ...m0.caixa, w: larg } };
    const bw = Math.min(maxW, Math.max(larg, mesmaLinha ? ultima + horaW : larg) + 2 * padX);
    const bh = m.h + 2 * padY + (mesmaLinha ? 0 : 30 * u);
    const x = f.minha ? w - 32 * u - bw : 32 * u;
    els.push({ tipo: "caixa", x, y, w: bw, h: bh, cor: f.minha ? P.minha : P.dele, raio: 18 * u, sombra: !escuro });
    els.push({ ...m, x: x + padX, y: y + padY });
    const hora = `10:${String(41 + k).padStart(2, "0")}`;
    els.push({ ...texto({ texto: hora, w: 80 * u, h: 30 * u, fonte: pl.fontes.rede, max: 22 * u, min: 22 * u, cor: P.cinza, campo: "marca", lh: 1 }), x: x + bw - padX - (f.minha ? 108 * u : 70 * u), y: y + bh - padY - 22 * u });
    if (f.minha) els.push({ tipo: "svg", x: x + bw - padX - 30 * u, y: y + bh - padY - 24 * u, w: 30 * u, h: 26 * u, viewBox: "0 0 20 20", tracos: TRACO_TIQUES(P.tique), nome: "tiques", cor: P.tique });
    y += bh + 18 * u;
  });
  return els;
};

// ---------------------------------------------------------------- 12. ilustração com texto

export const ilustracaoComTexto: Peca = (c) => {
  const { lam: l } = c;
  // Sem a ilustração: a lâmina de texto (nunca um ícone genérico no lugar dela).
  if (!l.imagem?.tem) return textoSemFoto(c);
  const fr = FR_OCUPA[l.imagem?.ocupa ?? "metade"];
  const els = ilustracaoNaFatia(c, fr);
  // O texto não coube com a ilustração no tamanho do viral: ela encolhe até o texto caber (nunca o texto por cima dela).
  for (const menor of [fr * 0.75, fr * 0.55, 0.22]) {
    if (els.every((e) => e.tipo !== "texto" || e.cabe)) break;
    els.splice(0, els.length, ...ilustracaoNaFatia(c, menor));
  }
  if (l.visualNoTexto && !cabeTudo(els)) return soOVisual(c);
  return els;
};

function ilustracaoNaFatia(c: Ctx, fr: number): Elemento[] {
  const { lam: l, u, quadro: q } = c;
  const textoEmBaixo = l.texto.posicao !== "topo";
  const ih = q.h * fr;
  const ir: Ret = textoEmBaixo ? { x: c.area.x, y: q.y + 20 * u, w: c.area.w, h: ih } : { x: c.area.x, y: q.y + q.h - ih - 20 * u, w: c.area.w, h: ih };
  const vao = 36 * u;
  const ta: Ret = textoEmBaixo ? { x: c.area.x, y: ir.y + ir.h + vao, w: c.area.w, h: c.area.y + c.area.h - (ir.y + ir.h + vao) } : { x: c.area.x, y: c.area.y, w: c.area.w, h: ir.y - vao - c.area.y };
  const els: Elemento[] = [imagem(l.imagem!.chave, ir, { ajuste: ajusteDa(l), raio: 10 * u })];
  return [...els, ...textoDaArea(c, ta, { ancora: textoEmBaixo ? (l.texto.posicao === "base" ? "base" : "topo") : "topo" })];
}

// ---------------------------------------------------------------- 13. gráfico

export const grafico: Peca = (c) => {
  const { lam: l, pl, u, area } = c;
  const nums = numerosDoGrafico(l.conteudo);
  if (nums.length < 2) return numeroGigante(c);
  const barras = nums.slice(0, 5);
  const topo = bloco(c, { ...area, h: area.h * 0.34 }, { ancora: "topo", tamanho: "medio", fr: 0.55 });
  const y0 = topo.length ? topo[topo.length - 1].y + topo[topo.length - 1].h + 50 * u : area.y;
  const ch = area.y + area.h - y0 - 60 * u;
  const max = Math.max(...barras.map((b) => b.v));
  const vao = 30 * u;
  const bw = (area.w - vao * (barras.length - 1)) / barras.length;
  const els: Elemento[] = [...topo, { tipo: "caixa", x: area.x, y: y0 + ch + 4 * u, w: area.w, h: 3 * u, cor: withAlpha(c.cores.tinta, 0.3) }];
  barras.forEach((b, k) => {
    const bh = Math.max(16 * u, (ch - 70 * u) * (b.v / max));
    const x = area.x + k * (bw + vao);
    const forte = k === barras.length - 1;
    // Só a barra que importa na cor da marca; as outras neutras (a mistura de duas cores da marca saía barrenta).
    els.push({ tipo: "caixa", x, y: y0 + ch - bh, w: bw, h: bh, cor: forte ? c.cores.destaque : withAlpha(c.cores.tinta, 0.22), raio: 8 * u });
    els.push({ ...texto({ texto: b.rotulo, w: bw + vao, h: 60 * u, fonte: pl.fontes.titulo, peso: pl.fontes.titulo.pesoForte, max: 44 * u, min: 24 * u, cor: c.cores.tinta, alinhamento: "centro", campo: "titulo" }), x: x - vao / 2, y: y0 + ch - bh - 58 * u });
  });
  return els;
};

// ---------------------------------------------------------------- 14. colagem

export const colagem: Peca = (c) => {
  const { lam: l, u, quadro: q } = c;
  // Sem a imagem desta lâmina, a lâmina de texto (as das outras lâminas repetidas em toda colagem cansam).
  if (!l.imagem?.tem) return textoSemFoto(c);
  // R15: só as imagens DESTA lâmina. Pegar as das outras lâminas repetia as mesmas fotos em todo o carrossel (na
  // amostra r14, a mesma ilustração aparecia duas vezes em cada lâmina de pets).
  const chaves = [l.imagem.chave].filter((k) => c.img.tem(k));
  if (!chaves.length) return textoSemFoto(c);
  const textoEmCima = l.texto.posicao === "topo";
  // Com o visual do slide (lista, número, comparação), a faixa de texto cresce para ele caber.
  // Na capa, a faixa de texto é maior (o gancho lê no feed, R15).
  const bandaH = q.h * (l.visualNoTexto ? 0.5 : temTexto(l.conteudo.titulo) || temTexto(l.conteudo.corpo) ? (l.papel === "capa" ? 0.5 : 0.46) : 0);
  const g: Ret = textoEmCima ? { x: q.x, y: q.y + bandaH, w: q.w, h: q.h - bandaH } : { x: q.x, y: q.y, w: q.w, h: q.h - bandaH };
  const vao = 12 * u;
  const n = Math.min(4, chaves.length);
  const celulas: Ret[] =
    n === 1
      ? [g]
      : n === 2
      ? [{ ...g, h: (g.h - vao) / 2 }, { ...g, y: g.y + (g.h + vao) / 2, h: (g.h - vao) / 2 }]
      : n === 3
        ? [{ ...g, w: (g.w - vao) * 0.6 }, { x: g.x + (g.w - vao) * 0.6 + vao, y: g.y, w: (g.w - vao) * 0.4, h: (g.h - vao) / 2 }, { x: g.x + (g.w - vao) * 0.6 + vao, y: g.y + (g.h + vao) / 2, w: (g.w - vao) * 0.4, h: (g.h - vao) / 2 }]
        : [0, 1, 2, 3].map((k) => ({ x: g.x + (k % 2) * ((g.w + vao) / 2), y: g.y + Math.floor(k / 2) * ((g.h + vao) / 2), w: (g.w - vao) / 2, h: (g.h - vao) / 2 }));
  const tons = [c.cores.painel, c.cores.destaque, mix(c.cores.destaque, c.cores.fundo, 0.5), mix(c.cores.painel, c.cores.fundo, 0.5)];
  const els: Elemento[] = celulas.flatMap((r, k): Elemento[] => {
    const chave = chaves[k];
    if (chave) return [imagem(chave, r)];
    return [{ tipo: "caixa", ...r, cor: tons[k % tons.length] }];
  });
  if (!bandaH) return els;
  const ta: Ret = textoEmCima ? { x: c.area.x, y: c.area.y, w: c.area.w, h: g.y - 36 * u - c.area.y } : { x: c.area.x, y: g.y + g.h + 36 * u, w: c.area.w, h: c.area.y + c.area.h - (g.y + g.h + 36 * u) };
  // Na capa, o gancho enche a faixa dele (grande até enorme); no miolo, o tamanho do viral.
  const ts = textoDaArea(c, ta, l.papel === "capa" ? { ancora: "centro", tamanho: noMinimo(l.texto.tamanho, "grande"), encher: true } : { ancora: "centro", tamanho: l.texto.tamanho === "enorme" ? "grande" : l.texto.tamanho });
  if (l.visualNoTexto && !cabeTudo(ts)) return soOVisual(c);
  return [...els, ...ts];
};

// ---------------------------------------------------------------- 15. foto sem texto

export const fotoSemTexto: Peca = (c) => {
  const l = c.lam;
  // Sem a foto: a lâmina de tipografia, com o texto no centro e grande.
  if (!l.imagem?.tem) return textoSemFoto({ ...c, lam: { ...l, texto: { ...l.texto, posicao: "centro" } } }, noMinimo(l.texto.tamanho, "grande"));
  const temAlgum = temTexto(l.conteudo.titulo) || temTexto(l.conteudo.corpo);
  if (!temAlgum) return [imagem(l.imagem.chave, { x: 0, y: 0, w: c.w, h: c.h }, { pessoa: ehPessoa(l) })];
  // O post trouxe texto para uma lâmina que no viral é só foto: texto na base, a foto continua a estrela. Na capa, o
  // gancho "grande" (lê na grade do perfil); no miolo, "medio" (o título acima do corpo, a hierarquia não some).
  return textoSobreFoto({ ...c, lam: { ...l, texto: { ...l.texto, posicao: "base", tamanho: l.papel === "capa" ? noMinimo(l.texto.tamanho, "grande") : noMinimo(l.texto.tamanho, "medio") } } });
};

// ---------------------------------------------------------------- 16. citação

export const citacao: Peca = (c) => {
  const { lam: l, pl, u, area } = c;
  const lado = 110 * u;
  const quem = l.conteudo.quem;
  const ts = bloco(c, { ...area, y: area.y + lado + 20 * u, h: area.h - lado - 20 * u - (quem ? 90 * u : 0) }, { fr: 0.6, encher: true });
  const extras: Elemento[] = [];
  const ultimo = ts[ts.length - 1];
  const yFim = ultimo ? ultimo.y + ultimo.h : area.y + lado;
  if (quem) {
    const q = texto({ texto: quem, w: area.w, h: 60 * u, fonte: pl.fontes.corpo, peso: pl.fontes.corpo.pesoForte, max: 32 * u, min: 26 * u, cor: c.cores.tinta, campo: "texto", alinhamento: l.texto.alinhamento });
    extras.push({ tipo: "caixa", x: l.texto.alinhamento === "centro" ? area.x + area.w / 2 - 30 * u : area.x, y: yFim + 30 * u, w: 60 * u, h: 6 * u, cor: c.cores.destaque });
    extras.push({ ...q, x: area.x, y: yFim + 50 * u });
  }
  const yAspas = (ts[0]?.y ?? area.y + lado) - lado - 10 * u;
  const xAspas = l.texto.alinhamento === "centro" ? area.x + area.w / 2 - lado / 2 : area.x;
  return [{ tipo: "svg", x: xAspas, y: yAspas, w: lado, h: lado, viewBox: "0 0 24 24", tracos: TRACO_ASPAS(c.cores.destaque), nome: "aspas", cor: c.cores.destaque }, ...ts, ...extras];
};

/** A peça de cada composição do contrato. */
export const PECAS: Record<Composicao, Peca> = {
  "texto-sobre-foto": textoSobreFoto,
  "foto-topo-texto-base": fotoTopoTextoBase,
  "texto-topo-foto-base": textoTopoFotoBase,
  "foto-lado-texto": fotoLadoTexto,
  "so-texto": soTexto,
  cartao,
  "numero-gigante": numeroGigante,
  lista,
  comparacao,
  "print-post": printPost,
  "print-conversa": printConversa,
  "ilustracao-com-texto": ilustracaoComTexto,
  grafico,
  colagem,
  "foto-sem-texto": fotoSemTexto,
  citacao,
};

