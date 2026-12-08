// Rodada 15C, Fase 2 (Vitral, itens 2 e 3): as fichas de design das referências do Bruno
// (data/referencias-bruno/design/fichas.json, completadas com visão) viram a matéria-prima da identidade de cada marca.
// A marca nasce de 2 ou 3 fichas compatíveis com o nicho e o tom (nunca de variação aleatória: a semente só desempata),
// e a fonte do título sai da ficha, levada para uma fonte embutida do mesmo estilo.
// Puro (sem Node): o JSON entra no pacote como o índice de DNA do radar.
import fichasJson from "../../../data/referencias-bruno/design/fichas.json";
import { familiaVisualDoNicho } from "@/lib/brand/paletas-nicho";
import { LARGURAS_FONTES, LETRAS_MEDIDAS } from "./larguras-fontes";

export interface FichaDesign {
  ref_id: string;
  n: number;
  usuario: string;
  nicho: string;
  arquetipo: string | null;
  fonte_titulo: { categoria?: string | null; google_font_parecida?: string | null; peso?: number | null } | null;
  grifo_estilo: string | null;
  fundo_tipo: string | null;
  foto_presenca: string | null;
  veu_sobre_foto: string | null;
  grade: { alinhamento?: string | null; posicao_titulo?: string | null } | null;
  navegacao: string | null;
  tokens: string[] | null;
  elemento_assinatura: string | null;
  pediu_para_mudar: string[];
}

export const FICHAS: FichaDesign[] = (fichasJson as unknown as FichaDesign[]).map((f) => ({ ...f, tokens: f.tokens ?? [], pediu_para_mudar: f.pediu_para_mudar ?? [] }));

/** Arquétipos que a arte não segue (um estilo por carrossel, realista: ilustração e cartoon saem; R15B e D7). */
const FORA = new Set(["ilustrado"]);

/** A ficha em que o Bruno pediu para trocar a fonte não empresta a fonte (empresta o resto). */
export const pediuOutraFonte = (f: Pick<FichaDesign, "pediu_para_mudar">) => f.pediu_para_mudar.some((p) => /fonte/i.test(p));

const TOM: Record<string, "forte" | "editorial" | "caloroso"> = {
  tech: "forte", financas: "forte", criativo: "forte", varejo: "forte", industria: "forte", fitness: "forte", servicos: "forte",
  saude: "editorial", "bem-estar": "editorial", beleza: "editorial", juridico: "editorial", casa: "editorial",
  pets: "caloroso", comida: "caloroso", educacao: "caloroso", viagem: "caloroso",
};
const tomDe = (nicho: string | null | undefined) => TOM[familiaVisualDoNicho(nicho) ?? ""] ?? "forte";

/** Hash estável (FNV-1a). */
export function hashTexto(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0;
  return h >>> 0;
}

/**
 * Quanto a ficha combina com a marca: mesmo nicho (4), mesma família visual (3), mesmo tom (2). Foto atrás do texto
 * soma 1 (é o padrão que mais se repete nas referências dele). Arquétipo que a arte não segue fica de fora.
 */
export function compatibilidade(f: FichaDesign, nicho: string | null | undefined): number {
  if (f.arquetipo && FORA.has(f.arquetipo)) return -1;
  let p = 0;
  if (nicho && f.nicho === nicho) p += 4;
  else if (familiaVisualDoNicho(nicho) && familiaVisualDoNicho(f.nicho) === familiaVisualDoNicho(nicho)) p += 3;
  else if (tomDe(f.nicho) === tomDe(nicho)) p += 2;
  if (f.tokens?.includes("foto_atras_do_texto")) p += 1;
  return p;
}

/**
 * As 2 ou 3 fichas da marca: as de maior compatibilidade; entre as empatadas, a semente da marca escolhe (duas marcas do
 * mesmo nicho podem nascer de fichas diferentes do mesmo grupo). Só fichas lidas (com arquétipo).
 */
export function fichasParaMarca(nicho: string | null | undefined, semente: string, n = 3): FichaDesign[] {
  const notas = FICHAS.filter((f) => f.arquetipo).map((f) => ({ f, p: compatibilidade(f, nicho), h: hashTexto(`${semente}|${f.ref_id}`) })).filter((x) => x.p >= 0);
  notas.sort((a, b) => b.p - a.p || a.h - b.h);
  return notas.slice(0, Math.max(2, Math.min(3, n))).map((x) => x.f);
}

// ---------------------------------------------------------------- fonte do título

/**
 * A fonte que a ficha mostra, levada para uma fonte embutida do mesmo estilo (a arte desenha sem internet). As do Google
 * que não estão no repositório viram a irmã mais próxima; as genéricas (Inter) viram a grotesca pesada de cor chapada do
 * 04 (Archivo Black).
 */
const PARECIDAS: Record<string, string> = {
  oswald: "Oswald",
  "bebas neue": "Bebas Neue",
  anton: "Anton",
  impact: "Anton",
  "caveat brush": "Caveat Brush",
  caveat: "Caveat Brush",
  poppins: "Poppins",
  montserrat: "Montserrat",
  inter: "Archivo Black",
  roboto: "Archivo Black",
  "playfair display": "Playfair Display",
  "cooper black": "Fraunces",
  "eb garamond": "Instrument Serif",
  garamond: "Instrument Serif",
  "dm serif display": "DM Serif Display",
  fraunces: "Fraunces",
  "space grotesk": "Space Grotesk",
  sora: "Sora",
  "bricolage grotesque": "Bricolage Grotesque",
};
const POR_CATEGORIA: Record<string, string> = {
  condensada: "Oswald",
  manuscrita: "Caveat Brush",
  geometrica: "Sora",
  grotesca: "Archivo Black",
  serifa_display: "Fraunces",
  serifa_texto: "Instrument Serif",
  mono: "Space Grotesk",
};

/** A fonte embutida para o título que a ficha mostra, ou null quando a ficha não diz. */
export function fonteDaFicha(f: Pick<FichaDesign, "fonte_titulo">): string | null {
  const t = f.fonte_titulo;
  if (!t) return null;
  const nome = (t.google_font_parecida ?? "").trim().toLowerCase();
  return PARECIDAS[nome] ?? (t.categoria ? POR_CATEGORIA[t.categoria] ?? null : null);
}

/**
 * R15C, Fase 3 (decisão do Bruno, 05/10): a fonte de caneta (Caveat Brush e afins) só em marca de tom leve: pets, comida,
 * educação infantil e lifestyle. Nunca em imobiliário, advocacia, saúde, finanças nem B2B (e nicho desconhecido também
 * não). Lista fechada: nicho fora dela não recebe letra à mão.
 */
export const NICHOS_DE_CANETA: readonly string[] = ["pets", "alimentacao", "escolas", "maternidade-infantil", "moda", "turismo", "hotelaria", "artesanato", "eventos", "musica", "fotografia"];
export const canetaPermitida = (nicho: string | null | undefined) => !!nicho && NICHOS_DE_CANETA.includes(nicho);

/** A categoria de uma fonte embutida (para a distância entre marcas). */
export function categoriaDaFonte(familia: string): string {
  const f = familia.toLowerCase();
  if (/oswald|bebas|anton|barlow condensed/.test(f)) return "condensada";
  if (/caveat/.test(f)) return "manuscrita";
  if (/serif|fraunces|playfair|newsreader|garamond/.test(f)) return /instrument serif|source serif|newsreader/.test(f) ? "serifa_texto" : "serifa_display";
  if (/poppins|montserrat|sora|jakarta|manrope|syne|unbounded/.test(f)) return "geometrica";
  return "grotesca";
}

// ---------------------------------------------------------------- largura do título

const AMOSTRA = "Ele mordeu no terceiro dia Hoje é o mascote da creche Sua planilha funcionava até você ter vinte clientes";
const BASE = 0.496; // Schibsted Grotesk 800, a fonte em que o caber() foi calibrado (0,54 por letra).

/**
 * Quanto a fonte do título é mais larga ou mais estreita que a da calibração do caber(): 1 = igual; 0,75 = um quarto
 * mais estreita (a condensada cabe maior); 1,1 = mais larga (encolhe para não estourar).
 */
export function escalaDeLargura(familia: string): number {
  const pesos = LARGURAS_FONTES[familia];
  if (!pesos) return 1;
  const L = pesos[Math.max(...Object.keys(pesos).map(Number))];
  let s = 0;
  for (const c of AMOSTRA) s += c === " " ? L.espaco : Math.max(0, L.w[LETRAS_MEDIDAS.indexOf(c)] ?? 0.55);
  return Math.round((s / AMOSTRA.length / BASE) * 100) / 100;
}
