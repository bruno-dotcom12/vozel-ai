// Rodada 16, Fase 2 (Vitral, item 4; decisão do Bruno, 06/10): a lâmina da causa (`papel: "causa"`, marcada pela Forja)
// pode ir até 25 palavras de corpo; as outras seguem 10 a 15. Cuidado dele: «para não ficar longo e chato de ler». Ela
// tem de caber com letra grande em cada forma: a caixa do corpo dela é mais alta (a letra é a mesma das outras lâminas)
// e, se nem assim couber com a letra grande, o divisor (motor/divisor.ts) parte a lâmina em duas antes de a arte
// encolher a letra. A arte (templates.tsx) e o divisor leem as MESMAS caixas daqui. Puro (sem Node).
import { PISO_CORPO, caixasDoMeio, geometria, linhasComQuebras } from "./caixas";
import type { PlanoSlide } from "./visual";

/** A letra grande do corpo (px numa lâmina de 1080 de largura): acima do piso de 36 e perto dos 42 a 44 das outras. */
export const LETRA_GRANDE_CORPO = 40;

export const ehLaminaDaCausa = (s: unknown): boolean => !!s && typeof s === "object" && (s as { papel?: unknown }).papel === "causa";

/**
 * A lâmina i tem o corpo da causa: é a causa ou a continuação dela (o divisor parte a causa longa em duas, e a segunda
 * parte leva só `continua`).
 */
export function corpoDaCausa(slides: readonly unknown[], i: number): boolean {
  for (let k = i; k >= 0; k--) {
    const s = slides[k] as { continua?: unknown } | undefined;
    if (ehLaminaDaCausa(s)) return true;
    if (!s || s.continua !== true) return false;
  }
  return false;
}

/** O corpo de uma composição: altura da caixa (fração da altura da lâmina), a maior letra e a entrelinha. */
export interface CorpoDaComposicao {
  altura: number;
  /** A altura da caixa na lâmina da causa (mais texto, a mesma letra). */
  causa: number;
  max: number;
  lh: number;
}

/**
 * O corpo das composições da lâmina do meio (templates.tsx): o meme (situação em cima, foto embaixo), a foto atrás do
 * texto (frase sobre foto e emoção em série), a foto na faixa de cima (identidade com foto) e o molde liso sem foto
 * (caixas.ts, caixasDoMeio: a caixa dele já leva 25 palavras com a letra grande, então a causa não muda ali).
 */
export const CORPO: Record<"meme" | "foto_atras" | "faixa" | "faixa_paisagem" | "liso", CorpoDaComposicao> = {
  meme: { altura: 0.1, causa: 0.2, max: 42, lh: 1.25 },
  foto_atras: { altura: 0.16, causa: 0.24, max: 44, lh: 1.3 },
  faixa: { altura: 0.14, causa: 0.22, max: 42, lh: 1.3 },
  faixa_paisagem: { altura: 0.3, causa: 0.4, max: 42, lh: 1.3 },
  liso: { altura: 0.3, causa: 0.3, max: 50, lh: 1.36 },
};

/** A altura da caixa do corpo na composição, pela lâmina (a da causa é mais alta). */
export const alturaDoCorpo = (c: CorpoDaComposicao, causa: boolean) => (causa ? c.causa : c.altura);

/** A maior letra (de 2 em 2, da maior até o piso) com que o texto cabe na caixa; null se nem o piso couber. */
export function letraQueCabe(texto: string, largura: number, altura: number, max: number, min: number, lh: number, lc = 0.5): number | null {
  for (let s = max; s >= min; s -= 2) if (linhasComQuebras(texto, largura, s, lc) * s * lh <= altura) return s;
  return null;
}

/** Os quadros em que um carrossel é desenhado (feed 4:5 e quadrado) e os de paisagem (LinkedIn e X), da faixa ao lado. */
const QUADROS = [
  { w: 1080, h: 1350 },
  { w: 1080, h: 1080 },
];
const PAISAGENS = [
  { w: 1200, h: 627 },
  { w: 1600, h: 900 },
];

/** Os moldes do meio sem foto gerada (caixas.ts, caixasDoMeio), medidos pela caixa da causa. */
const MOLDES_DO_MEIO: PlanoSlide[] = [
  { tipo: "liso" },
  { tipo: "grifo", trecho: "" },
  { tipo: "foto", midia_id: "" },
  { tipo: "numero", destaque: "", legenda: "" },
  { tipo: "passo", numero: 1 },
] as PlanoSlide[];

/**
 * O corpo da causa cabe com a letra grande em todas as composições e quadros? É a conta do divisor: false, ele parte a
 * lâmina em duas. Mede o pior caso (a composição sai na hora da arte, com ou sem foto), com a mesma caixa e a mesma conta
 * de linhas da arte. Auditoria curta: também os moldes do meio (foto da biblioteca, número, passo) e a faixa de paisagem.
 */
export function causaCabeComLetraGrande(texto: string): boolean {
  if (!texto.trim()) return true;
  const cabe = (largura: number, altura: number, max: number, lh: number, u: number) => {
    const fs = letraQueCabe(texto, largura, altura, max, PISO_CORPO * u, lh);
    return fs !== null && fs >= LETRA_GRANDE_CORPO * u;
  };
  const retrato = QUADROS.every(({ w, h }) => {
    const g = geometria(w, h);
    const comFoto = (["meme", "foto_atras", "faixa", "liso"] as const).every((k) => cabe(g.areaW, h * CORPO[k].causa, CORPO[k].max * g.u, CORPO[k].lh, g.u));
    const doMeio = MOLDES_DO_MEIO.every((m) => {
      const c = caixasDoMeio(g, m, { titulo: "", texto }, true).texto;
      return cabe(c.largura, c.altura, c.max, c.lh, g.u);
    });
    return comFoto && doMeio;
  });
  // A faixa de paisagem: a foto ocupa 44% da largura e o texto fica na coluna ao lado (templates.tsx, MeioComFoto).
  const paisagem = PAISAGENS.every(({ w, h }) => {
    const g = geometria(w, h);
    return cabe(w - Math.round(w * 0.44) - 120 * g.u, h * CORPO.faixa_paisagem.causa, CORPO.faixa_paisagem.max * g.u, CORPO.faixa_paisagem.lh, g.u);
  });
  return retrato && paisagem;
}
