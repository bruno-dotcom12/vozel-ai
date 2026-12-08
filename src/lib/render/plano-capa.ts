import { apoioDaCapa, citacaoComFonte, ganchoDaCapa, tituloDaCapa } from "./gancho-capa";
// Rodada 13: o plano da capa que segue o viral de origem. Um plano só, em pixels do tamanho real, que a arte (Satori,
// templates.tsx) e a cena do editor (do-modelo.ts) desenham do mesmo jeito: fundo (cor ou foto com véu), foto, e
// grupos de itens (texto, bloco, filete) ancorados no topo, no centro ou na base de uma faixa da lâmina. A arte põe os
// grupos em flexbox; a cena calcula a posição de cada item pela mesma conta de altura (alturaDoItem).
// Puro (sem Node, sem React em tempo de execução).
import { primariaNaArte, primariaLegivel } from "./primaria";
import type { CSSProperties } from "react";
import { contrastRatio, ensureContrast, mix, withAlpha } from "@/lib/color";
import type { PostGerado, TemplateId } from "@/lib/types";
import { contarLinhas, textoDaArte } from "./caixas";
import { coresDoDestaque, desenhoDaCapa, semRepetirDestaque, subDaCapa, type DesenhoCapa, type EstiloDestaque, type MoldeCapa } from "./capa-viral";
import type { Tema } from "./tema";
import { numeroEmDestaque } from "./visual";

export type Vinculo = "gancho" | `slides.${number}.${"titulo" | "texto"}`;

export interface DestaquePlano {
  trecho: string;
  estilo: Exclude<EstiloDestaque, "nenhum">;
  cor: string;
  naCor: string;
}

export interface ItemTexto {
  tipo: "texto";
  /** Espaço antes do item (o primeiro do grupo não usa). */
  antes: number;
  texto: string;
  fonte: "titulo" | "corpo";
  peso: 400 | 700 | 800;
  fs: number;
  lh: number;
  /** Largura média do caractere (fração da fonte), a mesma da conta de linhas. */
  lc: number;
  w: number;
  /** Altura estimada (a mesma conta do caber, com o vão entre linhas do desenho). */
  h: number;
  cor: string;
  caixaAlta: boolean;
  espacamento: number;
  alinhamento: "esquerda" | "centro";
  destaque: DestaquePlano | null;
  /** Fundo atrás de cada linha, como legenda de vídeo (pessoa falando). */
  legenda: string | null;
  vinculo: Vinculo | null;
}

export interface ItemBloco {
  tipo: "bloco";
  antes: number;
  bloco: "autor" | "progresso" | "cabecalho-print";
  w: number;
  h: number;
  /** Autor: nome; progresso: texto e trilho; cabeçalho: nome. */
  cor: string;
  /** Autor: @; progresso: barra; cabeçalho: avatar sem logo. */
  corSecundaria: string;
  /** Autor sobre a cor da marca (avatar claro com a inicial na cor da marca). */
  naPrimaria: boolean;
  tamanho: number;
}

export interface ItemFilete {
  tipo: "filete";
  antes: number;
  w: number;
  h: number;
  cor: string;
}

export type ItemPlano = ItemTexto | ItemBloco | ItemFilete;

export interface GrupoPlano {
  x: number;
  w: number;
  /** Faixa vertical do grupo. */
  topo: number;
  base: number;
  ancora: "topo" | "centro" | "base";
  itens: ItemPlano[];
  /** Itens mais estreitos que o grupo ficam no meio (texto centrado). */
  centrado?: boolean;
  /** Cartão atrás dos itens (o print sobre cor ou foto). */
  cartao?: { cor: string; raio: number; pad: number };
}

export interface VeuPlano {
  cor: string;
  alfa: number;
  /** De onde o véu sobe: da base, do topo, ou a foto inteira. */
  lado: "base" | "topo" | "inteiro";
  /** Até onde o véu fica cheio (fração da altura, a partir do lado). */
  parada: number;
}

export interface PlanoCapa {
  molde: MoldeCapa;
  desenho: DesenhoCapa;
  /** Cor de fundo (com foto, a cor do véu). */
  cor: string;
  /** Foto na lâmina: a capa inteira ou a metade. */
  foto: { x: number; y: number; w: number; h: number } | null;
  veu: VeuPlano | null;
  /** Faixa de cor da marca no topo (foto metade), com a largura dela. */
  faixaTopo: number | null;
  grupos: GrupoPlano[];
}

export interface EntradaPlano {
  post: Pick<PostGerado, "gancho" | "slides" | "destaque" | "viral_origem">;
  template: TemplateId;
  tema: Tema;
  w: number;
  h: number;
  /** Há foto para a capa. */
  foto: boolean;
  /** A foto é real e tem rosto (pessoa falando). */
  rosto: boolean;
  /** Nome da marca (a citação esconde o autor quando ele é a própria marca). */
  nome: string;
  fontesCitacao?: readonly string[];
  /** Site visível da marca ("" sem site): vai embaixo do print. */
  dominio: string;
}

// ---------------------------------------------------------------- medidas comuns

const HPROG = 48.8;
/** Tamanho do texto grande por tamanho_texto da receita: maior fonte, menor e a fatia da altura que ele pode ocupar. */
const TAMANHO = { enorme: { max: 168, min: 60, fr: 0.5 }, grande: { max: 124, min: 52, fr: 0.4 }, medio: { max: 88, min: 44, fr: 0.28 } } as const;
/** Pessoa falando: o texto vai em legenda, menor. */
const LEGENDA = { enorme: 84, grande: 70, medio: 58 } as const;

/** Linhas visuais do texto: a conta do caber mais o vão entre linhas que o desenho põe. */
export function alturaDoTexto(t: Pick<ItemTexto, "texto" | "w" | "fs" | "lh" | "lc" | "legenda">): number {
  if (!t.texto) return 0;
  const linhas = contarLinhas(t.texto, t.w, t.fs, t.lc);
  return linhas * t.fs * (t.lh + vaoDeLinha(t)) - t.fs * vaoDeLinha(t);
}

/** Vão entre linhas (fração da fonte): o rowGap do desenho. */
export function vaoDeLinha(t: Pick<ItemTexto, "legenda">): number {
  return t.legenda ? 0.14 : 0.06;
}

/** Altura total de um grupo (itens, vãos e o padding do cartão). */
export function alturaDoGrupo(g: GrupoPlano): number {
  const soma = g.itens.reduce((a, it, k) => a + it.h + (k ? it.antes : 0), 0);
  return soma + (g.cartao ? 2 * g.cartao.pad : 0);
}

/** Onde cada item do grupo começa (y), pela âncora; e onde fica o cartão. A cena usa; a arte faz o mesmo em flexbox. */
export function posicoesDoGrupo(g: GrupoPlano): { ys: number[]; yGrupo: number; hGrupo: number } {
  const hGrupo = alturaDoGrupo(g);
  const yGrupo = g.ancora === "topo" ? g.topo : g.ancora === "base" ? g.base - hGrupo : (g.topo + g.base - hGrupo) / 2;
  const ys: number[] = [];
  let y = yGrupo + (g.cartao?.pad ?? 0);
  g.itens.forEach((it, k) => {
    if (k) y += it.antes;
    ys.push(y);
    y += it.h;
  });
  return { ys, yGrupo, hGrupo };
}

/**
 * Opacidade mínima do véu para cada texto ter contraste com qualquer foto por baixo. Confere o pior caso
 * (foto branca sob o véu), do mesmo jeito que o tema confere cada par de cores. Nunca abaixo de 0,7: menos que isso
 * deixa a foto com cara de lavada, nem clara nem escura.
 */
export function veuLegivel(veu: string, textos: [cor: string, minimo: number][]): number {
  for (let a = 0.7; a < 0.97; a += 0.02) {
    const pior = mix("#ffffff", veu, a);
    if (textos.every(([cor, min]) => contrastRatio(cor, pior) >= min)) return Math.round(a * 100) / 100;
  }
  return 0.97;
}

/** O véu como CSS: degradê do lado do texto (cheio até a parada, some 28% depois) ou a foto inteira. */
export function cssDoVeu(v: VeuPlano): CSSProperties {
  if (v.lado === "inteiro") return { background: withAlpha(v.cor, v.alfa) };
  const p = Math.round(v.parada * 1000) / 10;
  const fim = Math.min(100, Math.round((v.parada + 0.28) * 1000) / 10);
  return { backgroundImage: `linear-gradient(to ${v.lado === "base" ? "top" : "bottom"}, ${withAlpha(v.cor, v.alfa)} 0%, ${withAlpha(v.cor, v.alfa)} ${p}%, ${withAlpha(v.cor, 0)} ${fim}%)` };
}

/**
 * Estilo de cada palavra do texto: o destaque no estilo do viral (marca-texto, cor, sublinhado, caixa) e a legenda
 * (fundo por linha). A arte e o editor (LaminaCena) usam a mesma função, então desenham igual.
 */
export function estiloDaPalavra(o: { marcada: boolean; proxMarcada: boolean; destaque: { estilo: DestaquePlano["estilo"] | "negrito" | "circulo"; cor: string; naCor: string } | null; legenda: string | null; fs: number; gap: number; tinta: string }): CSSProperties {
  const { fs, gap } = o;
  const d = o.marcada ? o.destaque : null;
  if (o.legenda) {
    // Legenda: cada palavra com fundo e meio vão de cada lado; palavras vizinhas formam a faixa da linha.
    const fundo = d ? d.cor : o.legenda;
    return { display: "flex", background: fundo, padding: `${fs * 0.07}px ${gap / 2}px`, ...(d ? { color: d.naCor } : {}) };
  }
  if (!d) return { display: "flex" };
  const pad = fs * 0.05;
  const direita = pad + (o.proxMarcada ? gap : 0);
  const faixa = (de: number, ate: number): CSSProperties => ({
    display: "flex",
    backgroundImage: `linear-gradient(to bottom, rgba(0,0,0,0) ${de}%, ${d.cor} ${de}%, ${d.cor} ${ate}%, rgba(0,0,0,0) ${ate}%)`,
    padding: `0 ${direita}px 0 ${pad}px`,
    margin: `0 ${-direita}px 0 ${-pad}px`,
  });
  switch (d.estilo) {
    // Rodada 14 (arte pelo DNA): o trecho no peso forte, ou circulado na cor.
    case "negrito":
      return { display: "flex", fontWeight: 800 };
    case "circulo":
      return { display: "flex", border: `${Math.max(3, fs * 0.07)}px solid ${d.cor}`, borderRadius: 9999, padding: `0 ${fs * 0.16}px`, margin: `${-fs * 0.04}px ${-fs * 0.16}px` };
    case "cor":
      return { display: "flex", color: d.cor };
    case "sublinhado":
      return faixa(88, 97);
    case "caixa":
      return { ...faixa(2, 100), color: d.naCor };
    default:
      // Texto trocado de cor (faixa viva no fundo escuro): a faixa cobre a letra inteira, como a caixa.
      return d.naCor.toLowerCase() === o.tinta.toLowerCase() ? faixa(50, 94) : { ...faixa(4, 100), color: d.naCor };
  }
}

/** Palavras do texto com as que formam o trecho marcadas (sem diferença de acento, caixa e pontuação). */
export function palavrasMarcadas(texto: string, trecho: string | null | undefined): { palavra: string; marcada: boolean; quebra?: boolean }[] {
  const normal = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
  // R15B: a quebra de linha do motor (gancho em duas batidas) marca a palavra que abre a linha nova (`quebra`).
  const out = texto
    .split(/ *\r?\n */)
    .flatMap((linha, k) => linha.split(/ +/).filter(Boolean).map((palavra, j) => ({ palavra, marcada: false, ...(k > 0 && j === 0 ? { quebra: true } : {}) })));
  const palavras = out.map((w) => w.palavra);
  // O trecho se divide como o texto (só no espaço comum): "R$ 312" com espaço que não quebra é uma palavra só nos dois.
  const alvo = (trecho ?? "").split(/[ \t\r\n]+/).map(normal).filter(Boolean);
  if (!alvo.length) return out;
  const norm = palavras.map(normal);
  // Trecho numérico dentro de uma palavra unida pelo espaço que não quebra ("312" em "R$ 312", "6" em "6 mil"): casa
  // pelo começo ou pelo fim da palavra (auditoria M4).
  const casa = (palavra: string, a: string) =>
    palavra === a ||
    (/^\d/.test(a) && alvo.length === 1 && ((palavra.endsWith(a) && !/\d/.test(palavra[palavra.length - a.length - 1] ?? "")) || (palavra.startsWith(a) && !/\d/.test(palavra[a.length] ?? ""))));
  for (let i = 0; i + alvo.length <= norm.length; i++) {
    if (alvo.every((a, k) => casa(norm[i + k], a))) {
      for (let k = 0; k < alvo.length; k++) out[i + k].marcada = true;
      break;
    }
  }
  return out;
}

// ---------------------------------------------------------------- superfícies

interface Superficie {
  titulo?: string;
  /** Cor de referência para contraste (com foto, o pior caso sob o véu). */
  fundo: string;
  tinta: string;
  muted: string;
  naPrimaria: boolean;
}

function superficieLegada(tipo: "foto" | DesenhoCapa["fundo"] | "papel", tema: Tema, alfa = 0.8): Superficie {
  switch (tipo) {
    case "foto": {
      const fundo = mix("#ffffff", tema.escuro, alfa);
      return { fundo, tinta: "#ffffff", muted: ensureContrast(mix("#ffffff", tema.escuro, 0.2), fundo, 4.5), naPrimaria: false };
    }
    case "escuro":
      return { fundo: tema.escuro, tinta: tema.naEscuro, muted: ensureContrast(mix(tema.naEscuro, tema.escuro, 0.28), tema.escuro, 4.5), naPrimaria: false };
    case "cor-viva":
      return { fundo: tema.primaria, tinta: tema.naPrimaria, muted: tema.mutedNaPrimaria, naPrimaria: true };
    default:
      return { fundo: tema.papel, tinta: tema.tintaNoPapel, muted: tema.mutedNoPapel, naPrimaria: false };
  }
}

function superficie(tipo: "foto" | DesenhoCapa["fundo"] | "papel", tema: Tema, alfa = 0.8): Superficie {
  const s = superficieLegada(tipo, tema, alfa);
  return primariaNaArte() && tipo !== "foto" ? { ...s, titulo: primariaLegivel(tema.primaria, s.fundo, s.tinta) } : s;
}

// ---------------------------------------------------------------- textos da capa

interface TextosCapa {
  /** Texto grande. */
  titulo: string;
  vTitulo: Vinculo | null;
  /** Texto de apoio (curto). */
  sub: string;
  vSub: Vinculo | null;
  /** Número gigante (dado de impacto, ou o número do título). */
  numero: string | null;
  vNumero: Vinculo | null;
  /** Rótulo pequeno acima do texto grande (BASTIDORES). */
  rotulo: string | null;
  /** Citação: aspas e o nome de quem disse. */
  aspas: boolean;
  quem: string | null;
  /** Texto do print. */
  print: string;
  vPrint: Vinculo | null;
}

function textosDaCapa(e: EntradaPlano): TextosCapa {
  const s = e.post.slides[0] ?? { titulo: e.post.gancho, texto: "" };
  const escolhido = ganchoDaCapa(e.post);
  const titulo = textoDaArte(tituloDaCapa(e.post, s.titulo));
  const vTitulo: Vinculo = escolhido ? "gancho" : s.titulo ? "slides.0.titulo" : "gancho";
  const vazio = { sub: "", vSub: null, numero: null, vNumero: null, rotulo: null, aspas: false, quem: null };
  if (escolhido) return { ...vazio, titulo, vTitulo: "gancho", print: titulo, vPrint: "gancho" };
  switch (e.template) {
    case "citacao": {
      const frase = textoDaArte(s.texto || e.post.gancho);
      const quem = !s.titulo || textoDaArte(s.titulo).toLowerCase() === textoDaArte(e.nome).toLowerCase() ? null : textoDaArte(s.titulo);
      const v: Vinculo = s.texto ? "slides.0.texto" : "gancho";
      return { ...vazio, titulo: escolhido ?? frase, vTitulo: escolhido ? "gancho" : v, ...(escolhido ? { sub: apoioDaCapa(e.post, frase), vSub: v } : {}), aspas: citacaoComFonte(e.post, e.fontesCitacao), quem: citacaoComFonte(e.post, e.fontesCitacao) ? quem : null, print: frase, vPrint: v };
    }
    case "dado-impacto": {
      const numero = textoDaArte(s.titulo || "");
      const texto = textoDaArte(s.texto || e.post.gancho);
      const v: Vinculo = s.texto ? "slides.0.texto" : "gancho";
      return { ...vazio, titulo: escolhido ?? texto, vTitulo: escolhido ? "gancho" : v, ...(escolhido ? { sub: texto, vSub: v } : {}), numero: numero || null, vNumero: numero ? "slides.0.titulo" : null, print: [numero, texto].filter(Boolean).join(" "), vPrint: null };
    }
    case "bastidor":
      return { ...vazio, titulo, vTitulo, sub: subDaCapa(textoDaArte(s.texto)), vSub: "slides.0.texto", rotulo: "BASTIDORES", print: titulo, vPrint: vTitulo };
    case "print-x": {
      const texto = textoDaArte(s.texto || e.post.gancho);
      const v: Vinculo = s.texto ? "slides.0.texto" : "gancho";
      return { ...vazio, titulo: escolhido ?? texto, vTitulo: escolhido ? "gancho" : v, print: escolhido ? [escolhido, texto].filter((t,i,ts) => t && ts.indexOf(t) === i).join("\n\n") : texto, vPrint: escolhido ? null : v };
    }
    default:
      return { ...vazio, titulo, vTitulo, sub: subDaCapa(textoDaArte(s.texto)), vSub: "slides.0.texto", print: titulo, vPrint: vTitulo };
  }
}

// ---------------------------------------------------------------- o plano

/**
 * O plano da capa pelo desenho do viral de origem. Sem `viral_origem` (ou template sem capa): null, e a arte e o editor
 * desenham a capa de sempre.
 */
export function planoDaCapaViral(e: EntradaPlano): PlanoCapa | null {
  const t = textosDaCapa(e);
  // Número gigante do título: "R$ [valor]", "[N]%", "[N] mil"; em "[N] [unidade]", só o número (o resto lê melhor embaixo).
  const achado = e.template === "capa-gancho" ? numeroEmDestaque(t.titulo) : null;
  const numeroTitulo = achado && /^\d{1,4}\s+\p{L}+$/u.test(achado) && !/^\d+\s+(mil|milh[õo]es|bilh[õo]es)$/iu.test(achado) ? achado.split(" ")[0] : achado;
  const d = desenhoDaCapa(e.post.viral_origem?.capa, {
    template: e.template,
    foto: e.foto,
    rosto: e.rosto,
    numero: e.template === "dado-impacto" ? !!t.numero : !!numeroTitulo,
  });
  if (!d) return null;
  const { w, h, tema } = e;
  const u = Math.min(w, h) / 1080;
  const paisagem = w / h > 1.3;
  const pad = (paisagem ? 60 : 84) * u;
  const W = w - 2 * pad;
  const carrossel = e.template === "capa-gancho";
  const trechoDestaque = e.post.destaque?.trim() || "";

  /** Item de texto já medido. */
  const texto = (o: Omit<ItemTexto, "tipo" | "h" | "fs" | "espacamento" | "alinhamento" | "caixaAlta" | "destaque" | "legenda" | "antes"> & { antes?: number; altura: number; max: number; min: number; caixaAlta?: boolean; destaque?: DestaquePlano | null; legenda?: string | null; alinhamento?: "esquerda" | "centro"; espacamento?: (fs: number) => number }): ItemTexto => {
    const caixaAlta = o.caixaAlta ?? false;
    const lc = caixaAlta ? o.lc * 1.18 : o.lc;
    const legenda = o.legenda ?? null;
    const base = { texto: o.texto, w: o.w, lh: o.lh, lc, legenda };
    // A maior fonte cuja altura (com o vão entre linhas) cabe na fatia.
    let fs = o.min;
    for (let s = o.max; s > o.min; s -= 2 * u) {
      if (alturaDoTexto({ ...base, fs: s }) <= o.altura) {
        fs = s;
        break;
      }
    }
    return {
      tipo: "texto",
      antes: o.antes ?? 0,
      texto: o.texto,
      fonte: o.fonte,
      peso: o.peso,
      fs,
      lh: o.lh,
      lc,
      w: o.w,
      h: alturaDoTexto({ ...base, fs }),
      cor: o.cor,
      caixaAlta,
      espacamento: o.espacamento ? o.espacamento(fs) : 0,
      alinhamento: o.alinhamento ?? "esquerda",
      destaque: o.destaque ?? null,
      legenda,
      vinculo: o.vinculo,
    };
  };
  /** Encolhe o texto grande até o grupo caber na faixa (a fonte nunca abaixo da mínima). */
  const caberGrupo = (g: GrupoPlano, grande: ItemTexto | undefined, min: number) => {
    if (!grande) return;
    while (alturaDoGrupo(g) > g.base - g.topo && grande.fs > min) {
      grande.fs = Math.max(min, grande.fs - 4 * u);
      grande.h = alturaDoTexto(grande);
      if (grande.espacamento) grande.espacamento = -grande.fs * (grande.caixaAlta ? 0.01 : 0.035);
    }
  };
  const destaqueEm = (sup: Superficie, estilo: EstiloDestaque = d.destaque): DestaquePlano | null => {
    if (!trechoDestaque || estilo === "nenhum") return null;
    const c = coresDoDestaque(estilo, sup.fundo, sup.tinta, tema);
    return c ? { trecho: trechoDestaque, estilo, cor: c.cor, naCor: c.naCor } : null;
  };
  const autor = (sup: Superficie, tamanho: number, antes = 0): ItemBloco => ({ tipo: "bloco", antes, bloco: "autor", w: W, h: 76 * u * tamanho, cor: sup.tinta, corSecundaria: sup.muted, naPrimaria: sup.naPrimaria, tamanho });
  const progresso = (sup: Superficie, x = pad): GrupoPlano => ({
    x,
    w: w - x - pad,
    topo: h - pad - HPROG * u,
    base: h - pad,
    ancora: "base",
    itens: [{ tipo: "bloco", antes: 0, bloco: "progresso", w: w - x - pad, h: HPROG * u, cor: sup.tinta, corSecundaria: sup.naPrimaria ? sup.tinta : sup.tinta === "#ffffff" ? "#ffffff" : tema.primaria, naPrimaria: sup.naPrimaria, tamanho: 1 }],
  });
  const espTitulo = (caixaAlta: boolean) => (fs: number) => -fs * (caixaAlta ? 0.01 : 0.035);
  const tam = TAMANHO[d.tamanho];

  /** O corpo (texto grande, número, rótulo, apoio) numa largura, nas cores de uma superfície. */
  const corpo = (sup: Superficie, largura: number, alturaGrande: number, o: { legenda?: boolean; centro?: boolean; maxGrande?: number } = {}): { itens: ItemPlano[]; grande?: ItemTexto; min: number } => {
    const itens: ItemPlano[] = [];
    const alinhamento = o.centro ? "centro" : "esquerda";
    const caixaAlta = d.caixaAlta;
    if (t.rotulo) itens.push(texto({ texto: t.rotulo, fonte: "corpo", peso: 700, lh: 1.2, lc: 0.62, w: largura, altura: 40 * u, max: 24 * u, min: 24 * u, cor: coresDoDestaque("cor", sup.fundo, sup.tinta, tema)!.cor, vinculo: null, espacamento: () => 5 * u, alinhamento }));
    if (t.aspas) itens.push({ ...texto({ texto: "“", fonte: "titulo", peso: 800, lh: 0.7, lc: 0.6, w: 160 * u, altura: 200 * u, max: 180 * u, min: 120 * u, cor: coresDoDestaque("cor", sup.fundo, sup.tinta, tema)!.cor, vinculo: null }), h: 76 * u, antes: 0 });
    let grande: ItemTexto | undefined;
    let min = tam.min * u;
    const numero = d.molde === "numero-gigante" ? (t.numero ?? numeroTitulo) : t.numero;
    if (numero) {
      const corNumero = coresDoDestaque("cor", sup.fundo, sup.tinta, tema)!.cor;
      const fr = d.molde === "numero-gigante" ? 0.34 : 0.22;
      itens.push(texto({ antes: itens.length ? 24 * u : 0, texto: numero, fonte: "titulo", peso: 800, lh: 0.92, lc: 0.58, w: largura, altura: h * fr, max: 340 * u, min: 96 * u, cor: corNumero, vinculo: t.vNumero, espacamento: (fs) => -fs * 0.04, alinhamento }));
    }
    // Texto grande: o título (no número gigante do carrossel, o que sobra do título sem o número).
    const resto = numero && !t.numero ? semRepetirDestaque(t.titulo, numero) : t.titulo;
    if (resto) {
      if (o.legenda) {
        const max = LEGENDA[d.tamanho] * u;
        grande = texto({ antes: itens.length ? 26 * u : 0, texto: resto, fonte: "corpo", peso: 700, lh: 1.16, lc: 0.56, w: largura, altura: alturaGrande, max, min: 38 * u, cor: "#121212", vinculo: t.vTitulo, legenda: "#ffffff", destaque: trechoDestaque && d.destaque !== "nenhum" ? { trecho: trechoDestaque, estilo: "caixa", ...coresDoDestaque("caixa", "#ffffff", "#121212", tema)! } : null, caixaAlta, alinhamento });
        min = 38 * u;
      } else if (numero) {
        // Ao lado de um número gigante, o texto é apoio forte, não outro título enorme.
        grande = texto({ antes: 22 * u, texto: resto, fonte: t.numero ? "corpo" : "titulo", peso: t.numero ? 400 : 800, lh: t.numero ? 1.3 : 1.02, lc: t.numero ? 0.5 : 0.54, w: largura, altura: h * 0.18, max: (t.numero ? 52 : 72) * u, min: 28 * u, cor: t.numero ? sup.tinta : sup.titulo ?? sup.tinta, vinculo: t.vTitulo, destaque: destaqueEm(sup), caixaAlta: t.numero ? false : caixaAlta, alinhamento, espacamento: t.numero ? undefined : espTitulo(caixaAlta) });
        min = 28 * u;
      } else {
        const citacao = t.aspas;
        grande = texto({ antes: itens.length ? (citacao ? 10 : 22) * u : 0, texto: resto, fonte: "titulo", peso: 800, lh: citacao ? 1.08 : 0.98, lc: 0.54, w: largura, altura: alturaGrande, max: o.maxGrande ?? (citacao ? tam.max * 0.72 : tam.max) * u, min: tam.min * u * (citacao ? 0.7 : 1), cor: sup.titulo ?? sup.tinta, vinculo: t.vTitulo, destaque: destaqueEm(sup), caixaAlta, alinhamento, espacamento: espTitulo(caixaAlta) });
        min = tam.min * u * (citacao ? 0.7 : 1);
      }
      itens.push(grande);
    }
    if (t.quem) {
      itens.push({ tipo: "filete", antes: 26 * u, w: 60 * u, h: 6 * u, cor: tema.primaria === sup.fundo ? sup.tinta : coresDoDestaque("sublinhado", sup.fundo, sup.tinta, tema)!.cor });
      itens.push(texto({ antes: 14 * u, texto: t.quem, fonte: "corpo", peso: 700, lh: 1.2, lc: 0.52, w: largura, altura: 80 * u, max: 30 * u, min: 26 * u, cor: sup.tinta, vinculo: "slides.0.titulo", alinhamento }));
    }
    if (t.sub && !o.legenda) itens.push(texto({ antes: 22 * u, texto: t.sub, fonte: "corpo", peso: 400, lh: 1.3, lc: 0.5, w: largura * 0.92, altura: h * 0.1, max: 40 * u, min: 26 * u, cor: sup.muted, vinculo: t.vSub, alinhamento }));
    return { itens, grande, min };
  };

  // ------------------------------------------------ print: o card parece um print de verdade
  if (d.molde === "print") {
    const cartao = d.fundo === "cor-viva" || (e.foto && e.post.viral_origem?.capa.fundo === "foto");
    const escuro = !cartao && d.fundo === "escuro";
    const comFoto = cartao && e.foto && e.post.viral_origem?.capa.fundo === "foto";
    const fundoPrint = escuro ? "#000000" : "#ffffff";
    const tinta = escuro ? "#e7e9ea" : "#0f1419";
    const sup: Superficie = { fundo: fundoPrint, tinta, muted: escuro ? "#71767b" : "#536471", naPrimaria: false };
    const e2 = paisagem ? u * 1.35 : u;
    const largura = cartao ? w * 0.86 : W;
    const dentro = largura - (cartao ? 2 * 56 * e2 : 0);
    const lado = 104 * e2;
    const itens: ItemPlano[] = [
      { tipo: "bloco", antes: 0, bloco: "cabecalho-print", w: dentro, h: lado, cor: tinta, corSecundaria: tema.primaria, naPrimaria: false, tamanho: 1 },
      texto({ antes: 34 * e2, texto: t.print, fonte: "corpo", peso: 400, lh: 1.3, lc: 0.5, w: dentro, altura: h * (paisagem ? 0.5 : 0.42), max: 68 * e2, min: 36 * e2, cor: tinta, vinculo: t.vPrint, destaque: destaqueEm(sup) }),
    ];
    if (e.dominio) itens.push(texto({ antes: 30 * e2, texto: e.dominio, fonte: "corpo", peso: 400, lh: 1.2, lc: 0.5, w: dentro, altura: 40 * e2, max: 28 * e2, min: 24 * e2, cor: sup.muted, vinculo: null }));
    const baseCorpo = carrossel ? h - pad - HPROG * u - 30 * u : h - pad;
    const grupos: GrupoPlano[] = [{ x: (w - largura) / 2, w: largura, topo: pad, base: baseCorpo, ancora: "centro", itens, ...(cartao ? { cartao: { cor: "#ffffff", raio: 36 * e2, pad: 56 * e2 } } : {}) }];
    caberGrupo(grupos[0], itens[1] as ItemTexto, 36 * e2);
    const fundoLamina = comFoto ? tema.escuro : cartao ? tema.primaria : fundoPrint;
    if (carrossel) {
      const supBase = comFoto ? superficie("foto", tema, 0.6) : cartao ? superficie("cor-viva", tema) : { ...sup, tinta: sup.muted };
      grupos.push(progresso(supBase));
    }
    return {
      molde: d.molde,
      desenho: d,
      cor: fundoLamina,
      foto: comFoto ? { x: 0, y: 0, w, h } : null,
      veu: comFoto ? { cor: tema.escuro, alfa: 0.6, lado: "inteiro", parada: 1 } : null,
      faixaTopo: null,
      grupos,
    };
  }

  // ------------------------------------------------ foto cheia e pessoa falando: a foto sangra a capa toda
  if (d.molde === "foto-cheia" || d.molde === "pessoa-falando") {
    const legenda = d.molde === "pessoa-falando";
    const realce = coresDoDestaque(d.destaque === "nenhum" ? "cor" : d.destaque, mix("#ffffff", tema.escuro, 0.8), "#ffffff", tema);
    const alfa = veuLegivel(tema.escuro, [["#ffffff", 4.5], ...(realce && (d.destaque === "cor" || d.destaque === "sublinhado") ? [[realce.cor, 3] as [string, number]] : [])]);
    const sup = superficie("foto", tema, alfa);
    const largura = legenda ? W * 0.94 : W;
    const temProgresso = carrossel && d.posicao !== "topo";
    const baseZona = temProgresso ? h - pad - HPROG * u - 30 * u : h - pad;
    const c = corpo(sup, largura, h * (legenda ? 0.3 : tam.fr), { legenda });
    const grupos: GrupoPlano[] = [];
    let corpoGrupo: GrupoPlano;
    if (d.posicao === "centro") {
      grupos.push({ x: pad, w: W, topo: pad, base: pad + 76 * u * 0.85, ancora: "topo", itens: [autor(sup, 0.85)] });
      corpoGrupo = { x: pad, w: W, topo: pad + 76 * u + 40 * u, base: baseZona - 10 * u, ancora: "centro", itens: c.itens };
    } else if (d.posicao === "topo") {
      corpoGrupo = { x: pad, w: W, topo: pad, base: baseZona, ancora: "topo", itens: [...c.itens, autor(sup, 0.8, 30 * u)] };
    } else {
      corpoGrupo = { x: pad, w: W, topo: pad, base: baseZona, ancora: "base", itens: [autor(sup, 0.8), ...c.itens.map((it, k) => (k ? it : { ...it, antes: 26 * u }))] };
    }
    caberGrupo(corpoGrupo, c.grande, c.min);
    grupos.push(corpoGrupo);
    if (temProgresso) grupos.push(progresso(sup));
    const pos = posicoesDoGrupo(corpoGrupo);
    const margem = 70 * u;
    const parada = d.posicao === "topo" ? (pos.yGrupo + pos.hGrupo + margem) / h : (h - pos.yGrupo + margem) / h;
    return {
      molde: d.molde,
      desenho: d,
      cor: tema.escuro,
      foto: { x: 0, y: 0, w, h },
      veu: { cor: tema.escuro, alfa, lado: d.posicao === "centro" ? "inteiro" : d.posicao === "topo" ? "topo" : "base", parada: Math.round(Math.min(0.85, Math.max(0.3, parada)) * 1000) / 1000 },
      faixaTopo: null,
      grupos,
    };
  }

  // ------------------------------------------------ foto metade: a foto numa metade, o texto na outra
  if (d.molde === "foto-metade") {
    const sup = superficie("papel", tema);
    const embaixo = !paisagem && d.posicao === "topo"; // texto em cima, foto embaixo
    const fotoW = paisagem ? Math.round(w * 0.44) : w;
    const fotoH = paisagem ? h : Math.round(h * 0.5);
    const foto = { x: 0, y: embaixo ? h - fotoH : 0, w: fotoW, h: fotoH };
    const x = paisagem ? fotoW + 60 * u : pad;
    const largura = paisagem ? w - fotoW - 120 * u : W;
    const topo = paisagem ? pad : embaixo ? pad + 14 * u : fotoH + 44 * u;
    const base = paisagem ? h - pad : embaixo ? h - fotoH - 44 * u : h - pad;
    const c = corpo(sup, largura, paisagem ? h * 0.42 : h * 0.26, { maxGrande: Math.min(tam.max, 116) * u });
    const grupos: GrupoPlano[] = [];
    const comProgresso = carrossel && !embaixo;
    const baseCorpo = comProgresso ? base - HPROG * u - 30 * u : base;
    if (carrossel) {
      grupos.push({ x, w: largura, topo, base: topo + 76 * u * 0.8, ancora: "topo", itens: [autor(sup, 0.8)] });
      const g: GrupoPlano = { x, w: largura, topo: topo + 76 * u * 0.8 + 26 * u, base: baseCorpo, ancora: embaixo ? "topo" : "centro", itens: c.itens };
      caberGrupo(g, c.grande, c.min);
      grupos.push(g);
      if (comProgresso) grupos.push({ ...progresso(sup, x), w: largura, itens: [{ ...(progresso(sup, x).itens[0] as ItemBloco), w: largura }] });
    } else {
      const g: GrupoPlano = { x, w: largura, topo, base: base - 76 * u * 0.8 - 26 * u, ancora: embaixo ? "topo" : "centro", itens: c.itens };
      caberGrupo(g, c.grande, c.min);
      grupos.push(g, { x, w: largura, topo: base - 76 * u * 0.8, base, ancora: "base", itens: [autor(sup, 0.8)] });
    }
    return { molde: d.molde, desenho: d, cor: tema.papel, foto, veu: null, faixaTopo: embaixo ? w : fotoW, grupos };
  }

  // ------------------------------------------------ só tipografia e número gigante: o texto nas cores da marca
  const sup = superficie(d.fundo, tema);
  const centro = d.posicao === "centro";
  const autorEmCima = carrossel && d.posicao !== "topo";
  const hAutor = 76 * u * 0.85;
  const baseProg = carrossel ? h - pad - HPROG * u - 48 * u : h - pad;
  const topoZona = autorEmCima ? pad + hAutor + 40 * u : pad;
  const baseZona = autorEmCima ? baseProg : baseProg - hAutor - 34 * u;
  const c = corpo(sup, W, h * tam.fr * (d.molde === "numero-gigante" ? 0.6 : 1), { centro });
  const corpoGrupo: GrupoPlano = { x: pad, w: W, topo: topoZona, base: baseZona, ancora: d.posicao, itens: c.itens, ...(centro ? { centrado: true } : {}) };
  caberGrupo(corpoGrupo, c.grande, c.min);
  const grupos: GrupoPlano[] = [corpoGrupo];
  grupos.push(autorEmCima ? { x: pad, w: W, topo: pad, base: pad + hAutor, ancora: "topo", itens: [autor(sup, 0.85)] } : { x: pad, w: W, topo: baseZona + 34 * u, base: baseZona + 34 * u + hAutor, ancora: "topo", itens: [autor(sup, 0.85)] });
  if (carrossel) grupos.push(progresso(sup));
  return { molde: d.molde, desenho: d, cor: sup.fundo, foto: null, veu: null, faixaTopo: null, grupos };
}
