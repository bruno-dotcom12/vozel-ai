// A tabela única dos 5 estilos de legenda e do gancho na tela (Rodada 7): a prévia da tela (Previa.tsx, em cqw) e o
// render (legenda.ts, .ass em px de 1080x1920) leem daqui, para o que o founder vê ser o que sai no MP4.
// Unidades: `cqw` = % da largura do quadro (1 cqw = 10,8 px no render). Posições pela area_segura do contrato.
// Sem dependência de servidor. Limites do render que a prévia segue: caixa sem canto arredondado (o libass só
// desenha caixa reta) e a palavra falada na caixa muda de cor, não ganha caixa própria.
import { RENDER, type EstiloLegenda } from "./contrato";

export const PX_POR_CQW = RENDER.largura / 100;

/** Cor do texto escuro da marca vozel (contorno, texto na caixa branca). */
export const TINTA = "#16130F";
export const BRANCO = "#FFFFFF";
/** Destaque quando a marca não tem cor (preto, cinza). */
export const COR_DESTAQUE_PADRAO = "#FFD43B";

export interface VisualLegenda {
  /** Tamanho da fonte, em cqw. */
  tamanho: number;
  /** Negrito (o render usa o arquivo da fonte da marca; peso único por família). */
  negrito: boolean;
  cor: string;
  /** Contorno das letras (cqw) na cor TINTA; 0 = sem contorno. */
  contorno: number;
  /** Sombra suave atrás do texto (a prévia usa text-shadow; o render, sombra com desfoque). */
  sombra: boolean;
  /** Caixa atrás do bloco: cor, opacidade 0..1 e folga em cqw. null = sem caixa. */
  caixa: { cor: string; opacidade: number; folga: number } | null;
  /** Como a palavra falada aparece: na cor da marca (legível sobre o fundo do estilo) ou sem destaque. */
  destaque: "cor" | null;
  /** Escala da palavra falada (salta) e opacidade das palavras que ainda não foram ditas. */
  escala_falada: number;
  opacidade_futuras: number;
  /** Distância da base do texto até o pé do quadro, em % da altura, acima da área segura. */
  acima_da_base: number;
  /** Máximo de palavras por bloco (frase e discreta mostram a frase; salta, poucas palavras). */
  max_palavras: (porBloco: number) => number;
  /** Linhas que o bloco pode ocupar na largura segura (o salta pula palavra por palavra: uma linha só). */
  max_linhas: 1 | 2;
}

/** Tamanho da legenda: 8,5% da largura (decisão do Bruno de 30/09, depois do vídeo real; 6,6 ficava pequeno). */
export const TAMANHO_LEGENDA = 8.5;

export const VISUAL_LEGENDA: Record<EstiloLegenda, VisualLegenda> = {
  destaque: {
    tamanho: TAMANHO_LEGENDA, negrito: true, cor: BRANCO, contorno: 0.55, sombra: true, caixa: null, destaque: "cor",
    escala_falada: 1, opacidade_futuras: 1, acima_da_base: 9, max_palavras: (n) => n, max_linhas: 2,
  },
  // Contorno fino: só a sombra some em parede clara (vídeo real de 30/09).
  frase: {
    tamanho: TAMANHO_LEGENDA, negrito: true, cor: BRANCO, contorno: 0.3, sombra: true, caixa: null, destaque: null,
    escala_falada: 1, opacidade_futuras: 1, acima_da_base: 9, max_palavras: (n) => Math.max(n, 6), max_linhas: 2,
  },
  caixa: {
    tamanho: TAMANHO_LEGENDA, negrito: true, cor: TINTA, contorno: 0, sombra: false, caixa: { cor: BRANCO, opacidade: 1, folga: 1.4 }, destaque: "cor",
    escala_falada: 1, opacidade_futuras: 1, acima_da_base: 9, max_palavras: (n) => n, max_linhas: 2,
  },
  salta: {
    tamanho: TAMANHO_LEGENDA, negrito: true, cor: BRANCO, contorno: 0.55, sombra: true, caixa: null, destaque: "cor",
    escala_falada: 1.22, opacidade_futuras: 0.55, acima_da_base: 9, max_palavras: (n) => Math.min(n, 3), max_linhas: 1,
  },
  // A discreta é pequena por definição (legenda de filme no rodapé): fica fora dos 8,5%.
  discreta: {
    tamanho: 4.1, negrito: false, cor: BRANCO, contorno: 0, sombra: false, caixa: { cor: TINTA, opacidade: 0.62, folga: 1.2 }, destaque: null,
    escala_falada: 1, opacidade_futuras: 1, acima_da_base: 1.5, max_palavras: (n) => Math.max(n, 8), max_linhas: 2,
  },
};

/** Largura segura para o texto, em cqw (área segura do Reels, sem as laterais). */
export const LARGURA_SEGURA_CQW = ((RENDER.largura - RENDER.area_segura.esquerda - RENDER.area_segura.direita) / RENDER.largura) * 100;

/**
 * Largura estimada de um texto numa fonte sans em negrito (em cqw), por classe de letra. Conservadora (fontes largas
 * como Montserrat): a prévia e o render usam a mesma conta para decidir onde quebrar o bloco.
 */
export function larguraEstimada(texto: string, tamanhoCqw: number): number {
  let em = 0;
  for (const c of texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "")) {
    if (c === " ") em += 0.28;
    else if (/[il.,;:!'|]/.test(c)) em += 0.3;
    else if (/[jftrI]/.test(c)) em += 0.42;
    else if (/[mw]/.test(c)) em += 0.9;
    else if (/[MW]/.test(c)) em += 1.0;
    else if (/[A-Z]/.test(c)) em += 0.74;
    else if (/[0-9]/.test(c)) em += 0.64;
    else em += 0.6;
  }
  return em * tamanhoCqw;
}

/**
 * O bloco cabe no estilo? Largura estimada contra a largura segura (menos a folga da caixa) vezes as linhas do estilo,
 * com 8% de sobra para a quebra de linha não ser perfeita. No salta, a palavra falada cresce: conta a maior crescida.
 */
export function blocoCabe(palavras: string[], estilo: EstiloLegenda, escala = 1): boolean {
  const v = VISUAL_LEGENDA[estilo];
  const util = LARGURA_SEGURA_CQW - 2 * (v.caixa?.folga ?? 0) - 2 * v.contorno;
  const larguras = palavras.map((p) => larguraEstimada(p, v.tamanho * escala));
  const espaco = larguraEstimada(" ", v.tamanho * escala);
  const total = larguras.reduce((s, l) => s + l, 0) + espaco * Math.max(0, palavras.length - 1) + Math.max(0, ...larguras) * (v.escala_falada - 1);
  if (v.max_linhas === 1) return total <= util;
  // Duas linhas: nenhuma palavra sozinha passa da linha e o todo cabe em duas, com sobra.
  return Math.max(0, ...larguras) <= util && total <= util * v.max_linhas * 0.92;
}

/** Gancho escrito na tela (e texto da capa): caixa branca, texto escuro, no alto da área segura. */
export const VISUAL_GANCHO = {
  tamanho: 6.8,
  negrito: true,
  cor: TINTA,
  caixa: { cor: BRANCO, opacidade: 1, folga: 2 },
  /** Distância do topo do quadro até o topo da caixa, em % da altura, abaixo da área segura. */
  abaixo_do_topo: 5,
  /**
   * O gancho no estilo do viral (R14B) é maior (2 a 3 linhas de letra de título): sobe para encostar na área segura,
   * senão a última linha cai na testa e na sobrancelha de quem fala (auditoria: a ~20% da altura com o punch-in).
   */
  abaixo_do_topo_viral: 1.5,
} as const;

/**
 * O gancho na tela como o estilo de edição pede (Rodada 14B): letra, fundo, tom, posição, caixa alta e grifo do viral
 * de origem, com a cor da marca. Sem estilo (edição antiga): o VISUAL_GANCHO de sempre (caixa branca no topo).
 * A prévia e o render leem daqui.
 */
export interface VisualDoGancho {
  fonte: string | null;
  /** Em cqw. */
  tamanho: number;
  cor: string;
  caixa: { cor: string; opacidade: number; folga: number } | null;
  /** Contorno das letras em cqw, na cor TINTA. */
  contorno: number;
  sombra: boolean;
  /** Topo da caixa em % da altura (topo) ou centro do texto em % (centro). */
  posicao: "topo" | "centro";
  /** No topo: distância do topo da área segura até o topo do gancho, em % da altura. */
  abaixo_do_topo: number;
  caixa_alta: boolean;
  /** A palavra grifada: cor do texto dela e, no marca-texto, a caixa só atrás dela. */
  grifo: { modo: "cor" | "marca-texto"; cor: string; caixa: string | null } | null;
}

/** Tamanho do gancho por família: letra condensada cabe maior, manuscrita é miúda no mesmo tamanho. */
const TAMANHO_GANCHO_DA_FONTE: Record<string, number> = { "Barlow Condensed": 10.4, Oswald: 10, Anton: 10.4, Caveat: 11, "Caveat Brush": 10.6, "DM Serif Display": 9, Fraunces: 8.6, "Fraunces ExtraBold": 8.6, "Playfair Display": 8.8 };
/** O gancho no estilo do viral é maior que o de antes (6,8): no Reels ele é o título, lido em 1 s no celular. */
const TAMANHO_GANCHO_VIRAL = 8.2;
/** Banca 6: sem caixa o texto fica maior (o Bruno pediu "texto maior") e com contorno escuro mais grosso para ler sobre qualquer fundo. */
const FATOR_SEM_CAIXA = 1.1;
const CONTORNO_SEM_CAIXA = 0.75;
/** Letras de traço fino (serifas de título) somem sem a caixa: trocam por uma de traço grosso da mesma família de estilo. */
const FONTE_LEGIVEL_SEM_CAIXA: Record<string, string> = { "DM Serif Display": "Barlow Condensed", "Instrument Serif": "Barlow Condensed", Newsreader: "Barlow Condensed", "Playfair Display": "Barlow Condensed" };

export function visualDoGancho(
  estilo: { gancho: { fonte: string; posicao: "topo" | "centro"; fundo: "caixa" | "contorno" | "sombra"; tom: "claro" | "escuro" | "marca"; caixa_alta: boolean; grifo: "cor" | "marca-texto" | "nenhum" } } | null | undefined,
  corMarca: string,
): VisualDoGancho {
  const marca = /^#[0-9a-fA-F]{6}$/.test(corMarca) ? corMarca.toUpperCase() : COR_DESTAQUE_PADRAO;
  if (!estilo) {
    return { fonte: null, tamanho: VISUAL_GANCHO.tamanho * FATOR_SEM_CAIXA, cor: BRANCO, caixa: null, contorno: CONTORNO_SEM_CAIXA, sombra: true, posicao: "topo", abaixo_do_topo: VISUAL_GANCHO.abaixo_do_topo, caixa_alta: false, grifo: null };
  }
  const g = estilo.gancho;
  // Banca 6 (Bruno, 12/10): "não quero fundo/quadro de cor ou branco atrás da frase, só o texto maior ou com fonte mais legal". Gancho nunca tem caixa: texto claro (ou da cor da marca,
  // se ela lê sobre o vídeo) com contorno escuro e sombra suaves, maior e numa letra de traço grosso.
  const fonte = FONTE_LEGIVEL_SEM_CAIXA[g.fonte] ?? g.fonte;
  const tamanho = (TAMANHO_GANCHO_DA_FONTE[fonte] ?? TAMANHO_GANCHO_VIRAL) * FATOR_SEM_CAIXA;
  const cor: string = BRANCO;
  let grifo: VisualDoGancho["grifo"] = null;
  if (g.grifo !== "nenhum") {
    // Sem caixa não há marca-texto: a palavra grifada vai na cor de destaque (a da marca, ajustada para ler sobre o contorno escuro).
    // Banca 13: a cor tem de se DISTINGUIR do branco do resto do gancho; marca de tom neutro (cinza, bege) clareada vira um cinza que não se vê grifado: vai o amarelo padrão.
    const c = corDaFalada(marca, "destaque");
    grifo = { modo: "cor", cor: hsl(rgb(c))[1] < 0.35 ? COR_DESTAQUE_PADRAO : c, caixa: null };
  }
  return {
    fonte, tamanho, cor, caixa: null,
    contorno: CONTORNO_SEM_CAIXA,
    sombra: true,
    posicao: g.posicao, abaixo_do_topo: VISUAL_GANCHO.abaixo_do_topo_viral, caixa_alta: g.caixa_alta, grifo,
  };
}

/**
 * A palavra do gancho que leva o grifo: o número; senão a palavra mais longa que não é ligação (4+ letras). -1 sem
 * nenhuma. Determinística (a prévia e o render grifam a mesma).
 */
export function indiceDoGrifo(palavras: string[]): number {
  const limpa = (p: string) => p.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
  const num = palavras.findIndex((p) => /\d/.test(p));
  if (num >= 0) return num;
  const LIGACAO = /^(para|pela|pelo|como|quando|porque|voce|vocês|voces|isso|esse|essa|este|esta|mais|menos|muito|sobre|entre|depois|antes|ainda|sempre|nunca|tudo|nada|cada|onde|qual|quem|that|this|with|your|what|when|from|have|they|their|about|just|into)$/;
  let melhor = -1;
  let tam = 3;
  palavras.forEach((p, i) => {
    const l = limpa(p);
    if (l.length > tam && !LIGACAO.test(l)) {
      melhor = i;
      tam = l.length;
    }
  });
  return melhor;
}

/** Pausa (no vídeo final) que fecha o bloco da legenda. */
export const PAUSA_FECHA_BLOCO_MS = 650;
/** Quanto o bloco fica na tela depois da última palavra, se o próximo não vier antes. */
export const SEGURA_BLOCO_MS = 400;

// ---------- Cores (as duas pontas usam as mesmas contas) ----------

function rgb(hex: string): [number, number, number] {
  const n = parseInt(hex.replace("#", ""), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
const hexDe = (c: number[]) => `#${c.map((x) => Math.round(x).toString(16).padStart(2, "0")).join("")}`.toUpperCase();

/** Luminância relativa (WCAG), 0 a 1. */
export function luminancia(hex: string): number {
  const [r, g, b] = rgb(hex).map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contraste(a: string, b: string): number {
  const [x, y] = [luminancia(a), luminancia(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
}

/** Texto escuro ou claro sobre um fundo. */
export function textoSobre(fundo: string): string {
  return luminancia(fundo) > 0.4 ? TINTA : BRANCO;
}

function hsl([r, g, b]: [number, number, number]): [number, number, number] {
  const [R, G, B] = [r / 255, g / 255, b / 255];
  const max = Math.max(R, G, B);
  const min = Math.min(R, G, B);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === R ? (G - B) / d + (G < B ? 6 : 0) : max === G ? (B - R) / d + 2 : (R - G) / d + 4;
  return [h / 6, s, l];
}

function deHsl([h, s, l]: [number, number, number]): [number, number, number] {
  if (s === 0) return [l * 255, l * 255, l * 255];
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const canal = (t: number) => {
    const u = t < 0 ? t + 1 : t > 1 ? t - 1 : t;
    return 255 * (u < 1 / 6 ? p + (q - p) * 6 * u : u < 1 / 2 ? q : u < 2 / 3 ? p + (q - p) * (2 / 3 - u) * 6 : p);
  };
  return [canal(h + 1 / 3), canal(h), canal(h - 1 / 3)];
}

/** Luminância mínima da palavra falada sobre o contorno escuro (contraste ~4:1 com TINTA, e ainda longe do branco). */
export const LUMINANCIA_MIN_FALADA = 0.2;

/**
 * A cor da palavra falada, legível sobre o fundo do estilo, sem trocar a tonalidade da marca. Mexe só na
 * luminosidade (HSL) com a saturação no alto: misturar com branco lavava a cor (roxo virava lilás quase branco, no
 * vídeo real de 30/09). Sobre contorno escuro, clareia até LUMINANCIA_MIN_FALADA; sobre a caixa branca, escurece até
 * contraste 3:1.
 */
export function corDaFalada(corMarca: string, estilo: EstiloLegenda): string {
  const base = rgb(/^#[0-9a-fA-F]{6}$/.test(corMarca) ? corMarca : COR_DESTAQUE_PADRAO);
  const sobreBranco = VISUAL_LEGENDA[estilo].caixa?.cor === BRANCO;
  const ok = (h: string) => (sobreBranco ? contraste(h, BRANCO) >= 3 : luminancia(h) >= LUMINANCIA_MIN_FALADA);
  if (ok(hexDe(base))) return hexDe(base);
  const [h, s0, l0] = hsl(base);
  // Marca sem cor (preto, grafite) clarearia para cinza, que não se distingue do branco: vai o amarelo padrão.
  if (s0 < 0.08 && !sobreBranco) return COR_DESTAQUE_PADRAO;
  const s = s0 < 0.08 ? s0 : Math.max(s0, 0.85);
  for (let i = 1; i <= 50; i++) {
    const l = sobreBranco ? l0 * (1 - i / 50) : l0 + (1 - l0) * (i / 50);
    const c = hexDe(deHsl([h, s, l]));
    if (ok(c)) return c;
  }
  return sobreBranco ? TINTA : BRANCO;
}

/** Posições em px do quadro 1080x1920 (o render; a prévia usa as mesmas em %). */
export function posicoesPx() {
  const { altura, area_segura: a } = RENDER;
  return {
    legendaBase: (estilo: EstiloLegenda) => Math.round(a.base + (VISUAL_LEGENDA[estilo].acima_da_base / 100) * altura),
    ganchoTopo: Math.round(a.topo + (VISUAL_GANCHO.abaixo_do_topo / 100) * altura),
    /** Topo do gancho a `abaixoPct` % da altura abaixo da área segura (visualDoGancho.abaixo_do_topo). */
    ganchoTopoEm: (abaixoPct: number) => Math.round(a.topo + (abaixoPct / 100) * altura),
    esquerda: a.esquerda,
    direita: a.direita,
  };
}

// ---------- Capa (P2, decisão do Bruno depois da banca de vídeos 2) ----------

/**
 * A capa: título grande em faixa na cor da marca, acima da cabeça, e o quadro 15% mais fechado pelo topo com um pouco
 * mais de contraste, cor e vinheta. Vale só para a capa (o vídeo não muda). O render (capaAss em legenda.ts e o
 * filtro filtroDaCapa no VPS) e a prévia leem daqui.
 */
export const VISUAL_CAPA = {
  fonte: "Montserrat",
  peso: 900,
  /** Tamanho da letra no render (Fontsize do .ass), em cqw. */
  tamanho: 10.5,
  /** Se o título não cabe em max_linhas, a letra diminui até este tamanho. */
  tamanho_min: 8,
  max_linhas: 3,
  /** Distância entre os centros das linhas, em tamanhos da letra. */
  entrelinha: 1.32,
  /** Faixa atrás de cada linha: folga em volta do texto, em cqw. A cor é a da marca (corDaFaixa). */
  faixa: { folga: 2 },
  /** Centro do bloco do título, em % da altura: acima da cabeça, abaixo da faixa do topo do Reels, dentro do 3:4 da grade. */
  centro_pct: 24,
  /** Recorte: amplia `zoom` vezes em torno deste ponto (em % do quadro); o topo quase não se move, o rosto cresce. */
  recorte: { zoom: 1.15, origem_x_pct: 50, origem_y_pct: 13.9 },
  /** Tratamento de cor (ffmpeg eq e vignette; a prévia imita com filter e um gradiente radial). */
  ajuste: { contraste: 1.08, saturacao: 1.2, brilho: 0.01, vinheta_angulo: Math.PI / 5 },
} as const;

/** O título da capa pode ter até isto (o campo da tela avisa): 3 linhas de ~18 caracteres. */
export const MAX_CARACTERES_CAPA = 54;

/**
 * Largura real do Montserrat 900 no libass, medida (30/09): cerca de 0,65 da larguraEstimada no mesmo tamanho (a
 * estimativa é conservadora e o libass faz a altura da linha, não o em, igual ao Fontsize). 0,68 deixa folga.
 */
export const LARGURA_REAL_CAPA = 0.68;

/**
 * As linhas do título da capa: quebra por palavra na largura segura (menos a folga da faixa); se passar de
 * max_linhas, diminui a letra de 0,5 em 0,5 até tamanho_min. `cabe` false: nem no menor tamanho (o campo avisa).
 */
/** As linhas do título num tamanho fixo (a quebra equilibrada de linhasDaCapa). */
export function linhasDaCapaNoTamanho(texto: string, tamanho: number): { linhas: string[] } {
  return { linhas: quebrarCapa(texto, tamanho, true) };
}

export function linhasDaCapa(texto: string): { linhas: string[]; tamanho: number; cabe: boolean } {
  for (let tam: number = VISUAL_CAPA.tamanho; tam >= VISUAL_CAPA.tamanho_min; tam -= 0.5) {
    const gulosa = quebrarCapa(texto, tam, false);
    if (!gulosa.length) return { linhas: [], tamanho: VISUAL_CAPA.tamanho, cabe: true };
    if (gulosa.length <= VISUAL_CAPA.max_linhas) return { linhas: quebrarCapa(texto, tam, true), tamanho: tam, cabe: true };
  }
  return { linhas: quebrarCapa(texto, VISUAL_CAPA.tamanho_min, false), tamanho: VISUAL_CAPA.tamanho_min, cabe: false };
}

function quebrarCapa(texto: string, tamanhoCapa: number, equilibrada: boolean): string[] {
  const palavras = texto.replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
  const util = LARGURA_SEGURA_CQW - 2 * VISUAL_CAPA.faixa.folga;
  const quebrar = (tam: number) => {
    const linhas: string[] = [];
    for (const p of palavras) {
      const atual = linhas[linhas.length - 1];
      if (atual !== undefined && larguraEstimada(`${atual} ${p}`, tam) * LARGURA_REAL_CAPA <= util) linhas[linhas.length - 1] = `${atual} ${p}`;
      else linhas.push(p);
    }
    return linhas;
  };
  // Com o número de linhas da quebra gulosa, a divisão mais equilibrada: a menor linha mais larga; no empate, a de
  // baixo maior ("Funciona / de verdade?", "Tá frio e você / deixou pra depois?").
  const equilibrar = (n: number, tam: number): string[] => {
    const larg = (de: number, ate: number) => larguraEstimada(palavras.slice(de, ate).join(" "), tam) * LARGURA_REAL_CAPA;
    let melhor: { cortes: number[]; pior: number; ultima: number } | null = null;
    const tentar = (cortes: number[]) => {
      const lim = [0, ...cortes, palavras.length];
      const ls = lim.slice(1).map((ate, i) => larg(lim[i], ate));
      const pior = Math.max(...ls);
      if (pior > util) return;
      const ultima = ls[ls.length - 1];
      if (!melhor || pior < melhor.pior - 0.01 || (Math.abs(pior - melhor.pior) <= 0.01 && ultima > melhor.ultima)) melhor = { cortes, pior, ultima };
    };
    if (n === 1) return [palavras.join(" ")];
    for (let a = 1; a < palavras.length; a++) {
      if (n === 2) tentar([a]);
      else for (let b = a + 1; b < palavras.length; b++) tentar([a, b]);
    }
    const escolhido = melhor as { cortes: number[] } | null;
    if (!escolhido) return quebrar(tam);
    const lim = [0, ...escolhido.cortes, palavras.length];
    return lim.slice(1).map((ate, i) => palavras.slice(lim[i], ate).join(" "));
  };
  if (!palavras.length) return [];
  const gulosa = quebrar(tamanhoCapa);
  return equilibrada && gulosa.length <= 3 ? equilibrar(gulosa.length, tamanhoCapa) : gulosa;
}

/** Cor da faixa (a da marca; sem cor válida, o amarelo padrão) e do texto em cima dela (escuro ou claro). */
export function corDaFaixa(corMarca: string | null | undefined): { faixa: string; texto: string } {
  const faixa = corMarca && /^#[0-9a-fA-F]{6}$/.test(corMarca) ? corMarca.toUpperCase() : COR_DESTAQUE_PADRAO;
  return { faixa, texto: textoSobre(faixa) };
}

/** O filtro do ffmpeg para o quadro da capa, depois do scale+crop para 1080x1920: o recorte e o tratamento. */
export function filtroDaCapa(): string {
  const { zoom, origem_x_pct, origem_y_pct } = VISUAL_CAPA.recorte;
  const { contraste: c, saturacao: s, brilho: b, vinheta_angulo: v } = VISUAL_CAPA.ajuste;
  const W = Math.round(RENDER.largura * zoom);
  const H = Math.round(RENDER.altura * zoom);
  const x = Math.round((origem_x_pct / 100) * RENDER.largura * (zoom - 1));
  const y = Math.round((origem_y_pct / 100) * RENDER.altura * (zoom - 1));
  return `scale=${W}:${H},crop=${RENDER.largura}:${RENDER.altura}:${x}:${y},eq=contrast=${c}:saturation=${s}:brightness=${b},vignette=${v.toFixed(4)}`;
}

/** Onde está o rosto no quadro da capa, em % da altura do quadro SEM o recorte da capa (medirRostoNaCapa). */
export interface RostoNaCapa {
  topo_cabeca: number;
  olhos: number;
  queixo: number;
}

/** Altura em % no quadro recortado da capa (o recorte amplia em torno de origem_y_pct). */
export function noQuadroDaCapa(pct: number): number {
  const { zoom, origem_y_pct } = VISUAL_CAPA.recorte;
  return pct * zoom - origem_y_pct * (zoom - 1);
}

/**
 * Linhas, tamanho e centro (em % da altura) do título da capa, sem cobrir os olhos. Em ordem: acima da cabeça (a
 * decisão do Bruno); sobre a testa, acima dos olhos (no tamanho cheio e depois no menor); embaixo do queixo; e, sem
 * lugar livre, no topo da área segura. Sem medida do rosto: a posição padrão (centro_pct).
 */
export function layoutDaCapa(texto: string, rosto?: RostoNaCapa | null): { linhas: string[]; tamanho: number; centro_pct: number; lugar: "padrao" | "acima" | "testa" | "abaixo" | "topo" } {
  const base = linhasDaCapa(texto);
  if (!rosto || !base.linhas.length) return { ...base, centro_pct: VISUAL_CAPA.centro_pct, lugar: "padrao" };
  const topoSeguro = (RENDER.area_segura.topo / RENDER.altura) * 100;
  const baseSegura = 100 - (RENDER.area_segura.base / RENDER.altura) * 100;
  const margem = 2;
  // Sobre a testa, a faixa fica bem acima dos olhos: sobrancelha e óculos (banca da capa: 2% encostava nos óculos).
  const margemOlhos = 6;
  const alturaPct = (n: number, tam: number) => ((n * tam * VISUAL_CAPA.entrelinha + 2 * VISUAL_CAPA.faixa.folga) * PX_POR_CQW / RENDER.altura) * 100;
  const cabeca = noQuadroDaCapa(rosto.topo_cabeca);
  const olhos = noQuadroDaCapa(rosto.olhos);
  const queixo = noQuadroDaCapa(rosto.queixo);
  const h = alturaPct(base.linhas.length, base.tamanho);
  if (cabeca - margem - h >= topoSeguro) return { ...base, centro_pct: Math.max(topoSeguro + h / 2, Math.min(VISUAL_CAPA.centro_pct, cabeca - margem - h / 2)), lugar: "acima" };
  for (const tam of [base.tamanho, VISUAL_CAPA.tamanho_min]) {
    const l = tam === base.tamanho ? base : { ...linhasDaCapaNoTamanho(texto, tam) };
    const hh = alturaPct(l.linhas.length, tam);
    if (l.linhas.length <= VISUAL_CAPA.max_linhas && olhos - margemOlhos - hh >= topoSeguro) return { linhas: l.linhas, tamanho: tam, cabe: base.cabe, centro_pct: topoSeguro + hh / 2, lugar: "testa" } as ReturnType<typeof layoutDaCapa>;
  }
  if (queixo + margem + h <= baseSegura) return { ...base, centro_pct: queixo + margem + h / 2, lugar: "abaixo" };
  return { ...base, centro_pct: topoSeguro + h / 2, lugar: "topo" };
}
