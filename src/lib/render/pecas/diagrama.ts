// Rodada 14: o DIAGRAMA de uma lâmina pela planta. Cada composição do DNA vira uma lista de elementos em pixels do
// tamanho real (caixa, imagem, texto já medido, traço SVG). O desenho no Satori (Desenho.tsx) só pinta essa lista, e a
// medição do portão (mede.ts) lê os mesmos textos: o que estoura no desenho estoura na medição.
// Puro (sem Node, sem React).
import type { IconeSlide } from "@/lib/types";
import { textoDaArte } from "../caixas";
import type { EstiloGrifo, FontePlanta, Peso, Planta, PlantaLamina } from "../planta";
import { linhasDoTexto } from "../planta";
import { LARGURAS_FONTES, LETRAS_MEDIDAS, type LargurasFonte } from "../larguras-fontes";

export interface Ret {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type Traco =
  | { el: "path"; d: string; fill?: string; stroke?: string; sw?: number }
  | { el: "circle"; cx: number; cy: number; r: number; fill?: string; stroke?: string; sw?: number }
  | { el: "rect"; x: number; y: number; width: number; height: number; rx?: number; fill?: string; stroke?: string; sw?: number };

export interface GrifoDesenho {
  estilo: EstiloGrifo;
  trecho: string;
  cor: string;
  naCor: string;
}

export type CampoDesenho = "titulo" | "texto" | "item" | "marca" | "arroba";

export interface TextoDesenho extends Ret {
  tipo: "texto";
  /** Linhas de quem escreveu (vazia = respiro), já em caixa alta quando a lâmina pede. */
  paragrafos: string[];
  familia: string;
  peso: Peso;
  pesoForte: Peso;
  fs: number;
  lh: number;
  /** Largura média efetiva do caractere (fração da fonte) com que o texto foi medido. */
  lc: number;
  /** Vão entre palavras (fração da fonte). */
  vao: number;
  cor: string;
  alinhamento: "esquerda" | "centro" | "direita";
  ancora: "topo" | "centro" | "base";
  espacamento: number;
  grifo: GrifoDesenho | null;
  sombra: boolean;
  campo: CampoDesenho;
  /** A caixa pedida (a medição confere contra ela). */
  caixa: Ret;
  /** O texto como veio (sem a caixa alta), para o editor editar e ligar ao campo do post. */
  original: string;
  caixaAlta: boolean;
  /** Campo do post que esta caixa mostra ("slides.0.titulo", "gancho"), ou null. */
  vinculo: string | null;
  cabe: boolean;
  palavras: number;
}

export type Elemento =
  | TextoDesenho
  | ({ tipo: "caixa"; cor?: string; degrade?: string; raio?: number; borda?: { cor: string; largura: number }; sombra?: boolean } & Ret)
  | ({ tipo: "imagem"; chave: string; ajuste: "cover" | "contain"; raio?: number; foco?: string } & Ret)
  | ({ tipo: "svg"; viewBox: string; tracos: Traco[]; nome: NomeSvg; cor: string } & Ret);

/** O que o traço desenha (o editor troca pelo arquivo equivalente em public/). */
export type NomeSvg = "x" | "menu" | "selo" | "silhueta" | "tiques" | "seta" | "voltar" | "aspas" | `icone:${IconeSlide}`;

export interface Diagrama {
  w: number;
  h: number;
  fundo: string;
  elementos: Elemento[];
  /** Área útil da lâmina (sem a moldura e as margens): onde a medida de área vazia confere. */
  util?: Ret;
  /** O vazio é do desenho do viral (print: o app sobre o fundo puro; foto cheia sem texto). */
  vazioIntencional?: boolean;
}

/** O que a peça sabe das imagens na hora de desenhar. */
export interface ImagensDisponiveis {
  /** Chaves com imagem ("lamina:<i>", "autor", "logo"). */
  tem: (chave: string) => boolean;
}

// ---------------------------------------------------------------- medida do texto

const espacos = (s: string) => s.replace(/\s+/g, " ").trim();
export const contarPalavrasDe = (paragrafos: string[]) => paragrafos.join(" ").split(/ +/).filter(Boolean).length;

/**
 * Largura de cada letra em "caracteres médios" (a média da família é o lc). Medido nas fontes embutidas (assets/fonts,
 * avanço real de cada glifo num texto em português): letras estreitas (i, l, j, pontuação) ~metade; t, f, r ~0,7; m e w
 * ~1,45; maiúscula no meio de minúsculas ~1,2; o espaço ~0,45. Contar toda letra e o espaço como uma letra média errava
 * a quebra em até 16% (o título de 3 linhas medido com 4 deixava um vão entre o título e o corpo); por classe, o erro
 * médio cai para ~2% e o pior caso para ~6%, que a folga de 5% do lc cobre.
 */
const ESPACO = 0.45;
const PESO_MEDIO = 0.931;
function pesoDaLetra(c: string, tudoMaiusculo: boolean): number {
  if (/[ilj.,:;!'|I]/.test(c)) return 0.5;
  if (/[tfr]/.test(c)) return 0.7;
  if (/[mwMW]/.test(c)) return tudoMaiusculo ? 1.25 : 1.45;
  if (!tudoMaiusculo && c !== c.toLocaleLowerCase("pt-BR")) return 1.2;
  return 1;
}
/** Largura de uma palavra em caracteres médios (a caixa alta já vem no lc). */
function larguraDaPalavra(p: string, tudoMaiusculo: boolean): number {
  let w = 0;
  for (const c of p) w += pesoDaLetra(c, tudoMaiusculo);
  return w / (tudoMaiusculo ? 0.99 : PESO_MEDIO);
}
const emMaiusculas = (t: string) => /\p{Lu}/u.test(t) && t === t.toLocaleUpperCase("pt-BR");

// ---------------------------------------------------------------- larguras reais (R14, volta 1 do juiz)

/**
 * Como medir a largura de uma palavra e do vão entre palavras, em frações do tamanho da letra (em). Nas fontes embutidas,
 * a largura de avanço REAL de cada letra (larguras-fontes.ts, lida dos .ttf) mais o espaçamento entre letras do desenho;
 * fora delas, a média por família (lc) com o peso por classe de letra. `fator` > 1 mede o pior caso.
 */
export interface Medida {
  palavra: (p: string, caps: boolean) => number;
  espaco: number;
}

const INDICE_LETRA = new Map([...LETRAS_MEDIDAS].map((ch, k) => [ch, k]));

/** As larguras reais da família no peso mais próximo do pedido (o Satori desenha o peso carregado mais próximo). */
export function largurasDe(familia: string, peso: number): LargurasFonte | null {
  const chave = Object.keys(LARGURAS_FONTES).find((k) => k.toLowerCase() === familia.toLowerCase());
  if (!chave) return null;
  const pesos = Object.keys(LARGURAS_FONTES[chave]).map(Number);
  if (!pesos.length) return null;
  const perto = pesos.sort((a, b) => Math.abs(a - peso) - Math.abs(b - peso) || b - a)[0];
  return LARGURAS_FONTES[chave][perto];
}

export interface OpcoesMedida {
  familia: string;
  peso: number;
  /** Largura média efetiva (lcEfetivo), para a família sem tabela. */
  lc: number;
  /** Espaçamento entre letras (fração da letra). */
  tracking?: number;
  /** Vão entre palavras do desenho (fração da letra), quando as palavras são caixas lado a lado (flex-wrap). */
  vao?: number | null;
  fator?: number;
}

export function medidaDe(o: OpcoesMedida): Medida {
  const fator = o.fator ?? 1;
  const tab = largurasDe(o.familia, o.peso);
  if (!tab) {
    const espaco = (o.vao != null ? Math.max(o.vao, ESPACO * o.lc) : ESPACO * o.lc) * fator;
    return { palavra: (p, caps) => larguraDaPalavra(p, caps) * o.lc * fator, espaco };
  }
  const tracking = o.tracking ?? 0;
  const validas = tab.w.filter((x) => x > 0);
  const media = validas.reduce((a, x) => a + x, 0) / Math.max(1, validas.length);
  const espaco = ((o.vao != null ? o.vao : tab.espaco) + tracking) * fator;
  return {
    palavra: (p) => {
      let w = 0;
      for (const ch of p) {
        if (ch === "\u00a0") w += tab.espaco + tracking;
        else {
          const k = INDICE_LETRA.get(ch);
          const x = k === undefined ? -1 : tab.w[k];
          w += (x > 0 ? x : media) + tracking;
        }
      }
      return w * fator;
    },
    espaco,
  };
}

/** Medida de um texto já desenhado (o vão: o espaço da fonte no título corrido; o vão das caixas de palavra no resto). */
export function medidaDoDesenho(t: Pick<TextoDesenho, "familia" | "peso" | "lc" | "fs" | "espacamento" | "vao" | "campo" | "grifo">, fator = 1): Medida {
  return medidaDe({ familia: t.familia, peso: t.peso, lc: t.lc, tracking: t.fs ? t.espacamento / t.fs : 0, vao: t.campo === "titulo" && !t.grifo ? null : t.vao, fator });
}

/** Linhas de um parágrafo pela quebra gulosa (como o desenho quebra): palavras e largura (px) de cada linha. */
function quebraComLarguras(texto: string, largura: number, fs: number, m: Medida): { n: number; w: number }[] {
  const porLinha = Math.max(1e-6, largura / fs);
  const caps = emMaiusculas(texto);
  const out: { n: number; w: number }[] = [];
  let atual = 0;
  let n = 0;
  for (const p of textoDaArte(texto).split(" ").filter(Boolean)) {
    const lp = m.palavra(p, caps);
    const k = lp + (n ? m.espaco : 0);
    if (n && atual + k > porLinha) {
      out.push({ n, w: atual * fs });
      atual = lp;
      n = 1;
    } else {
      atual += k;
      n++;
    }
  }
  if (n) out.push({ n, w: atual * fs });
  return out.length ? out : [{ n: 0, w: 0 }];
}

/** Palavras de cada linha de um parágrafo pela quebra gulosa (como o desenho quebra). */
function quebraGulosa(texto: string, largura: number, fs: number, m: Medida): number[] {
  return quebraComLarguras(texto, largura, fs, m).map((l) => l.n);
}

/** Medida pela média da família (a de antes das tabelas): para quem só tem o lc. */
const medidaDoLc = (lc: number): Medida => ({ palavra: (p, caps) => larguraDaPalavra(p, caps) * lc, espaco: ESPACO * lc });
const comoMedida = (m: Medida | number): Medida => (typeof m === "number" ? medidaDoLc(m) : m);

/**
 * Folga da quebra (R14, volta 1 do juiz): a largura estimada erra até ~10% numa palavra de letras largas em caixa alta
 * (o "COMO FOI A" da Anton, estimado em 912 px, sai com 926 px no desenho). Uma letra em que a quebra muda com 7% a
 * mais de largura está no fio: o texto quebraria uma linha a mais no desenho e invadiria o texto de baixo. A busca da
 * letra pula esses tamanhos (a quebra tem de ser a mesma com e sem a folga), e, sem tamanho estável, a caixa reserva a
 * altura do pior caso. Nunca duas caixas de texto se sobrepõem no desenho.
 */
export const FOLGA_QUEBRA = 1.07;
/** Com a largura real da fonte (tabela), o erro que sobra é o do desenho (kerning, arredondamento): folga de 3%. */
export const FOLGA_QUEBRA_REAL = 1.03;

/**
 * As linhas que o texto desenha (largura e altura de cada uma, em px, a partir do canto da caixa): a área que a letra
 * cobre de verdade. A medida de vazio e o "encher" usam esta área, não a caixa inteira (o título curto numa caixa larga
 * deixava meia lâmina vazia contada como cheia).
 */
type TextoMedido = Pick<TextoDesenho, "paragrafos" | "w" | "fs" | "lh" | "lc" | "alinhamento" | "familia" | "peso" | "espacamento" | "vao" | "campo" | "grifo">;

export function linhasDoDesenho(t: TextoMedido): Ret[] {
  const m = medidaDoDesenho(t);
  const out: Ret[] = [];
  const passo = t.fs * t.lh;
  let y = 0;
  for (const p of t.paragrafos) {
    if (!p.trim()) {
      y += passo * 0.5;
      continue;
    }
    for (const l of quebraComLarguras(p, t.w, t.fs, m)) {
      const w = Math.min(t.w, l.w);
      const x = t.alinhamento === "centro" ? (t.w - w) / 2 : t.alinhamento === "direita" ? t.w - w : 0;
      out.push({ x, y, w, h: passo });
      y += passo;
    }
  }
  return out;
}

/**
 * A mancha do texto como o olho vê: cada parágrafo é um bloco da largura da linha mais longa dele (o fim irregular das
 * linhas do meio é textura, não vazio), e a última linha conta só a largura dela. A sobra da caixa à direita e embaixo
 * do texto fica vazia.
 */
export function manchaDoTexto(t: TextoMedido): Ret[] {
  const m = medidaDoDesenho(t);
  const out: Ret[] = [];
  const passo = t.fs * t.lh;
  let y = 0;
  for (const p of t.paragrafos) {
    if (!p.trim()) {
      y += passo * 0.5;
      continue;
    }
    const ls = quebraComLarguras(p, t.w, t.fs, m);
    const bloco = Math.min(t.w, Math.max(...ls.map((l) => l.w)));
    ls.forEach((l, k) => {
      const w = bloco;
      const x = t.alinhamento === "centro" ? (t.w - w) / 2 : t.alinhamento === "direita" ? t.w - w : 0;
      out.push({ x, y, w, h: passo });
      y += passo;
    });
  }
  return out;
}

/** Área da mancha do texto (manchaDoTexto). */
export function areaDoTexto(t: TextoMedido): number {
  return manchaDoTexto(t).reduce((a, r) => a + r.w * r.h, 0);
}

/** Altura de parágrafos numa largura e fonte (linha vazia conta meia linha). */
export function alturaDosParagrafos(paragrafos: string[], largura: number, fs: number, medida: Medida | number, lh: number): number {
  const m = comoMedida(medida);
  let linhas = 0;
  for (const p of paragrafos) linhas += p.trim() ? quebraGulosa(p, largura, fs, m).length : 0.5;
  return linhas * fs * lh;
}

export interface PedidoTexto {
  texto: string;
  x?: number;
  y?: number;
  w: number;
  h: number;
  fonte: FontePlanta;
  peso?: Peso;
  max: number;
  min: number;
  caixaAlta?: boolean;
  cor: string;
  alinhamento?: "esquerda" | "centro" | "direita";
  ancora?: "topo" | "centro" | "base";
  grifo?: GrifoDesenho | null;
  sombra?: boolean;
  campo: CampoDesenho;
  lh?: number;
  /** Mantém as linhas vazias (print: a cadência de quem escreve). */
  respiros?: boolean;
  /** Passo da busca da fonte (px). */
  passo?: number;
  espacamento?: number;
  vinculo?: string | null;
}

/** Palavras de cada linha de um parágrafo, pela mesma quebra da altura. */
const palavrasPorLinha = quebraGulosa;

/**
 * Largura sem viúva (M8): se algum parágrafo termina com uma palavra sozinha na última linha ("COMENTA / AQUI", "só /
 * seus?"), estreita a caixa aos poucos (até 72%) enquanto o número de linhas não cresce, até a última linha ter duas
 * palavras ou mais. Sem jeito, fica a largura pedida.
 */
export function semViuva(paragrafos: string[], largura: number, fs: number, medida: Medida | number): number {
  const m = comoMedida(medida);
  const linhas = (l: number) => paragrafos.map((p) => (p.trim() ? palavrasPorLinha(p, l, fs, m) : []));
  const viuvas = (ls: number[][]) => ls.filter((x) => x.length >= 2 && x[x.length - 1] === 1).length;
  const base = linhas(largura);
  const v0 = viuvas(base);
  if (!v0) return largura;
  const total0 = base.reduce((a, x) => a + x.length, 0);
  for (let f = 0.96; f >= 0.72; f -= 0.03) {
    const ls = linhas(largura * f);
    if (ls.reduce((a, x) => a + x.length, 0) > total0) break;
    if (viuvas(ls) < v0) return Math.round(largura * f);
  }
  return largura;
}

/** As duas últimas palavras unidas pelo espaço que não quebra, quando juntas cabem folgadas numa linha. */
export function juntarUltimas(paragrafo: string, largura: number, fs: number, lc: number): string {
  const m = paragrafo.match(/^(.*\S) +(\S+) *$/);
  if (!m || m[1].split(/ +/).length < 2) return paragrafo;
  const penultima = m[1].split(/ +/).pop()!;
  if ((penultima.length + 1 + m[2].length) * fs * lc > largura * 0.7) return paragrafo;
  return `${m[1]}\u00a0${m[2]}`;
}

/** Algum parágrafo termina com uma palavra sozinha na última linha? */
export function temViuva(paragrafos: string[], largura: number, fs: number, medida: Medida | number): boolean {
  const m = comoMedida(medida);
  return paragrafos.some((p) => {
    const x = p.trim() ? palavrasPorLinha(p, largura, fs, m) : [];
    return x.length >= 2 && x[x.length - 1] === 1;
  });
}

/** Largura média efetiva do caractere: caixa alta mais larga, peso forte um pouco mais, e 5% de folga. */
export function lcEfetivo(fonte: FontePlanta, caixaAlta: boolean, peso: number) {
  const forte = peso >= 700 && fonte.estilo !== "sans-condensada" && fonte.estilo !== "manuscrita" ? 1.04 : 1;
  return fonte.lc * (caixaAlta ? (fonte.caps ?? 1.16) : 1) * forte * 1.05;
}

/**
 * A palavra mais longa dos parágrafos, em em (com a medida) ou em caracteres médios (sem ela); o espaço que não quebra
 * junta palavras numa só.
 */
export function maiorPalavra(paragrafos: string[], medida?: Medida): number {
  let m = 0;
  for (const p of paragrafos) {
    const caps = emMaiusculas(p);
    for (const w of textoDaArte(p).split(" "))
      m = Math.max(m, medida ? medida.palavra(w, caps) : larguraDaPalavra(w.replace(/\u00a0/g, " "), caps) + (w.match(/\u00a0/g)?.length ?? 0) * (ESPACO - 1));
  }
  return m;
}

/**
 * Texto medido: a maior fonte entre max e min que cabe na caixa; a altura do elemento é a que ele ocupa. Cabe = cabe na
 * altura E a palavra mais longa cabe na largura (sem isso, "8 DIAS" em 260 px saía cortado pela borda da lâmina).
 */
export function texto(p: PedidoTexto): TextoDesenho {
  const caixaAlta = !!p.caixaAlta;
  const brutas = linhasDoTexto(p.texto);
  const linhas = (p.respiros ? brutas : brutas.filter(Boolean)).map((l) => (caixaAlta ? l.toLocaleUpperCase("pt-BR") : l));
  while (linhas.length && !linhas[linhas.length - 1].trim()) linhas.pop();
  while (linhas.length && !linhas[0].trim()) linhas.shift();
  const peso = p.peso ?? p.fonte.peso;
  // Texto que já vem todo em maiúsculas e números ("R$ 2.200", "PDF", "8 DIAS") mede com a largura da caixa alta,
  // mesmo sem a lâmina pedir caixa alta (medido com a minúscula, "R$ 2.200" saía cortado pela borda).
  const capsDoTexto = caixaAlta || (linhas.some((l) => l.trim()) && linhas.every((l) => !l.trim() || emMaiusculas(l) || !/\p{L}/u.test(l)));
  const lc = lcEfetivo(p.fonte, capsDoTexto, peso);
  const lh = p.lh ?? p.fonte.lh;
  const passo = p.passo ?? 2;
  // A medida do desenho: letra a letra pela largura real da fonte (com o espaçamento entre letras e o vão entre as
  // palavras que o Desenho usa); sem a fonte na tabela, a média da família.
  const real = !!largurasDe(p.fonte.familia, peso);
  const vaoDesenho = p.fonte.estilo === "sans-condensada" || p.fonte.estilo === "manuscrita" ? 0.22 : 0.27;
  const vaoMedida = p.campo === "titulo" && !p.grifo ? null : vaoDesenho;
  const trackingDe = (s: number) => (p.espacamento ?? (p.campo === "titulo" && p.fonte.estilo !== "manuscrita" ? s * (caixaAlta ? 0.005 : -0.018) : 0)) / s;
  const medidaEm = (s: number, fator = 1) => medidaDe({ familia: p.fonte.familia, peso, lc, tracking: trackingDe(s), vao: vaoMedida, fator });
  const folga = real ? FOLGA_QUEBRA_REAL : FOLGA_QUEBRA;
  // A palavra mais longa cabe na largura (com 4% de folga na média da família, 2% na largura real).
  const cabeLargura = (s: number) => maiorPalavra(linhas, medidaEm(s, real ? 1.02 : 1.04)) * s <= p.w;
  // Altura no pior caso (folga): é a que a caixa reserva; o tamanho estável (mesma quebra com e sem a folga) vem
  // primeiro, e só sem ele fica o primeiro que cabe no pior caso.
  const alturaPior = (ps: string[], l: number, s: number) => (ps.length ? alturaDosParagrafos(ps, l, s, medidaEm(s, folga), lh) : 0);
  const estavel = (ps: string[], l: number, s: number) => !ps.length || alturaDosParagrafos(ps, l, s, medidaEm(s), lh) === alturaDosParagrafos(ps, l, s, medidaEm(s, folga), lh);
  let fs = p.min;
  let cabeNoMin = false;
  let instavel: number | null = null;
  for (let s = p.max; s >= p.min; s -= passo) {
    if (cabeLargura(s) && alturaPior(linhas, p.w, s) <= p.h) {
      if (instavel === null) instavel = s;
      if (!estavel(linhas, p.w, s)) continue;
      fs = s;
      cabeNoMin = true;
      break;
    }
  }
  if (!cabeNoMin && instavel !== null) {
    fs = instavel;
    cabeNoMin = true;
  }
  // Não coube nem na letra mínima: desce até 80% dela para o texto não sair da caixa (e da tela); a medição do portão
  // continua acusando o estouro (cabe = false), e o motor encurta o texto.
  if (!cabeNoMin) {
    const piso = Math.max(p.min * 0.8, 20);
    for (let s = p.min - passo; s >= piso; s -= passo) {
      fs = s;
      if (cabeLargura(s) && alturaPior(linhas, p.w, s) <= p.h) break;
    }
  }
  const usada = alturaPior(linhas, p.w, fs);
  const grifo = p.grifo && linhas.some((l) => normal(l).includes(normal(p.grifo!.trecho))) ? p.grifo : null;
  // Sem viúva (M8): no título e no texto, as duas últimas palavras de cada parágrafo andam juntas (espaço que não
  // quebra), como na tipografia de revista; a quebra estimada nem sempre é a do desenho, e assim a última linha nunca
  // fica com uma palavra só. Parágrafo com o grifo fica como está (o grifo casa palavra por palavra). A caixa mais
  // estreita e a junção só valem se o texto continuar cabendo na altura medida (letra grande + caixa estreita
  // empurrava o corpo para baixo do título).
  const junta = (l: number) => ((p.campo === "titulo" || p.campo === "texto") && !p.respiros ? linhas.map((x) => (grifo && normal(x).includes(normal(grifo.trecho)) ? x : juntarUltimas(x, l, fs, lc))) : linhas);
  const teto = Math.max(usada, Math.min(p.h, usada + 0.5));
  const alturaDe = (ps: string[], l: number) => alturaPior(ps, l, fs);
  // A caixa mais estreita (sem viúva) só fica se a quebra continuar estável nela (senão o desenho quebra diferente).
  const ok = (ps: string[], l: number) => alturaDe(ps, l) <= teto && (estavel(ps, l, fs) || !estavel(linhas, p.w, fs));
  let largura = semViuva(linhas, p.w, fs, medidaEm(fs));
  let finais = junta(largura);
  if (!ok(finais, largura)) {
    largura = p.w;
    finais = junta(largura);
    if (!ok(finais, largura)) finais = linhas;
  }
  return {
    tipo: "texto",
    x: p.x ?? 0,
    y: p.y ?? 0,
    w: largura,
    h: Math.max(usada, alturaDe(finais, largura)),
    paragrafos: finais,
    familia: p.fonte.familia,
    peso,
    pesoForte: p.fonte.pesoForte,
    fs,
    lh,
    lc,
    vao: p.fonte.estilo === "sans-condensada" || p.fonte.estilo === "manuscrita" ? 0.22 : 0.27,
    cor: p.cor,
    alinhamento: p.alinhamento ?? "esquerda",
    ancora: p.ancora ?? "topo",
    espacamento: p.espacamento ?? (p.campo === "titulo" && p.fonte.estilo !== "manuscrita" ? fs * (caixaAlta ? 0.005 : -0.018) : 0),
    grifo,
    sombra: !!p.sombra,
    campo: p.campo,
    caixa: { x: p.x ?? 0, y: p.y ?? 0, w: p.w, h: p.h },
    original: brutas.filter((l) => p.respiros || l).join("\n").trim(),
    caixaAlta,
    vinculo: p.vinculo ?? null,
    cabe: cabeNoMin || (cabeLargura(p.min) && alturaPior(linhas, p.w, p.min) <= p.h * 1.02 + 0.5),
    palavras: contarPalavrasDe(linhas),
  };
}

const normal = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^\p{L}\p{N}$ ]/gu, " ").replace(/\s+/g, " ").trim();

/** Empilha textos numa área pela âncora; devolve os textos com x e y. */
export function pilha(area: Ret, ancora: "topo" | "centro" | "base", itens: (TextoDesenho | { vazio: number })[], gap: number): TextoDesenho[] {
  const reais = itens.filter((t): t is TextoDesenho => "tipo" in t && t.paragrafos.length > 0);
  const total = reais.reduce((a, t) => a + t.h, 0) + gap * Math.max(0, reais.length - 1);
  let y = ancora === "topo" ? area.y : ancora === "base" ? area.y + area.h - total : area.y + (area.h - total) / 2;
  // Texto maior que a área (o portão já acusa o estouro): começa no topo dela, nunca acima.
  if (total > area.h) y = area.y;
  return reais.map((t) => {
    const x = t.alinhamento === "centro" ? area.x + (area.w - t.w) / 2 : t.alinhamento === "direita" ? area.x + area.w - t.w : area.x;
    const out = { ...t, x, y, caixa: { ...t.caixa, x, y } };
    y += t.h + gap;
    return out;
  });
}

/** Retângulo que envolve textos (com folga). */
export function envoltorio(ts: TextoDesenho[], folga: number): Ret | null {
  if (!ts.length) return null;
  const x0 = Math.min(...ts.map((t) => t.x)) - folga;
  const y0 = Math.min(...ts.map((t) => t.y)) - folga;
  const x1 = Math.max(...ts.map((t) => t.x + t.w)) + folga;
  const y1 = Math.max(...ts.map((t) => t.y + t.h)) + folga;
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

// ---------------------------------------------------------------- traços prontos

/** Logo do X (2023). */
export const TRACO_X: Traco[] = [{ el: "path", d: "M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" }];
/** Selo de verificado do X. */
export const TRACO_SELO = (cor = "#1d9bf0"): Traco[] => [
  {
    el: "path",
    fill: cor,
    d: "M20.396 11c-.018-.646-.215-1.275-.57-1.816-.354-.54-.852-.972-1.438-1.246.223-.607.27-1.264.14-1.897-.131-.634-.437-1.218-.882-1.687-.47-.445-1.053-.75-1.687-.882-.633-.13-1.29-.083-1.897.14-.273-.587-.704-1.086-1.245-1.44S11.647 1.62 11 1.604c-.646.017-1.273.213-1.813.568s-.969.854-1.24 1.44c-.608-.223-1.267-.272-1.902-.14-.635.13-1.22.436-1.69.882-.445.47-.749 1.055-.878 1.688-.13.633-.08 1.29.144 1.896-.587.274-1.087.705-1.443 1.245-.356.54-.555 1.17-.574 1.817.02.647.218 1.276.574 1.817.356.54.856.972 1.443 1.245-.224.606-.274 1.263-.144 1.896.13.634.433 1.218.877 1.688.47.443 1.054.747 1.687.878.633.132 1.29.084 1.897-.136.274.586.705 1.084 1.246 1.439.54.354 1.17.551 1.816.569.647-.016 1.276-.213 1.817-.567s.972-.854 1.245-1.44c.604.239 1.266.296 1.903.164.636-.132 1.22-.447 1.68-.907.46-.46.776-1.044.908-1.681s.075-1.299-.165-1.903c.586-.274 1.084-.705 1.439-1.246.354-.54.551-1.17.569-1.816z",
  },
  { el: "path", fill: "#ffffff", d: "M9.662 14.85l-3.429-3.428 1.293-1.302 2.072 2.072 4.4-4.794 1.347 1.246z" },
];
/** Avatar padrão da rede (silhueta), para quem não tem foto nem logo. Nunca a inicial. */
export const TRACO_SILHUETA = (fundo = "#cfd9de", figura = "#ffffff"): Traco[] => [
  { el: "circle", cx: 12, cy: 12, r: 12, fill: fundo },
  { el: "circle", cx: 12, cy: 9.6, r: 4.3, fill: figura },
  { el: "path", fill: figura, d: "M4.3 20.6c1.1-3.7 4.2-5.9 7.7-5.9s6.6 2.2 7.7 5.9A11.95 11.95 0 0 1 12 24a11.95 11.95 0 0 1-7.7-3.4Z" },
];
export const TRACO_SETA = (cor: string): Traco[] => [{ el: "path", d: "M4 12h16M14 6l6 6-6 6", stroke: cor, sw: 2.2 }];
export const TRACO_TIQUES = (cor: string): Traco[] => [{ el: "path", d: "M1.5 12.5l3.5 3.5 7.5-8.5M9 16l1 0.8 7.5-8.8", stroke: cor, sw: 1.8 }];
export const TRACO_VOLTAR = (cor: string): Traco[] => [{ el: "path", d: "M15 5l-7 7 7 7", stroke: cor, sw: 2.4 }];
export const TRACO_ASPAS = (cor: string): Traco[] => [
  { el: "path", fill: cor, d: "M3 21v-6.6C3 8.6 5.6 5 10.4 3.8l1 2C8.6 6.9 7.4 8.8 7.3 11.5H11V21H3Zm11 0v-6.6c0-5.8 2.6-9.4 7.4-10.6l1 2c-2.8 1.1-4 3-4.1 5.7H22V21h-8Z" },
];

/** Ícone do traço único da casa (icones.ts) num quadrado, na cor pedida. */
export function tracoDoIcone(tracos: { el: string; [k: string]: unknown }[], cor: string): Traco[] {
  return tracos.map((t) => ({ ...(t as unknown as Traco), stroke: cor, sw: 2, fill: "none" }) as Traco);
}

export type { IconeSlide, Planta, PlantaLamina };
export { espacos };
