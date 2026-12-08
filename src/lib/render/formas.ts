// Rodada 15C, Fase 3 (mudança do Bruno, 05/10 à noite): a quinta camada da cadeia são as formas dos posts que ele elogiou
// (data/referencias-bruno/formas-aprovadas.json). O motor grava `post.forma` com o id da forma; a arte desenha a forma com
// os tokens da identidade de cada marca (fonte, cores, grifo, assinatura). Puro (sem Node).

/** Os ids das 7 formas aprovadas (os mesmos de formas-aprovadas.json). */
export const FORMAS_APROVADAS = [
  "cena_do_grupo_meme",
  "frase_sobre_foto",
  "serie_de_tweets_com_foto",
  "passo_a_passo_com_imagem",
  "lista_de_identificacao",
  "curiosidade_com_dado",
  "emocao_em_serie",
] as const;
export type FormaAprovada = (typeof FORMAS_APROVADAS)[number];

/**
 * Como a lâmina com foto se desenha em cada forma:
 * - "meme": texto curto em cima, numa faixa lisa, e a foto embaixo (cena do grupo em meme);
 * - "foto_atras": a foto inteira atrás do texto, véu só na base (frase de impacto sobre foto);
 * - "foto_centro": a foto inteira e a frase no meio dela (emoção em série, uma frase por lâmina);
 * - null: a composição da identidade da marca (lista, curiosidade com dado, passo a passo).
 * `passoGrande`: o número do passo em destaque, grande (passo a passo com imagem por passo).
 * A série de tweets com foto é o fio (template print-x com a cena anexada a cada tweet), desenhada pela planta do fio.
 */
export interface DesenhoDaForma {
  composicao: "meme" | "foto_atras" | "foto_centro" | null;
  passoGrande: boolean;
}

const DESENHOS: Record<FormaAprovada, DesenhoDaForma> = {
  cena_do_grupo_meme: { composicao: "meme", passoGrande: false },
  frase_sobre_foto: { composicao: "foto_atras", passoGrande: false },
  serie_de_tweets_com_foto: { composicao: null, passoGrande: false },
  passo_a_passo_com_imagem: { composicao: null, passoGrande: true },
  lista_de_identificacao: { composicao: null, passoGrande: false },
  curiosidade_com_dado: { composicao: null, passoGrande: false },
  emocao_em_serie: { composicao: "foto_centro", passoGrande: false },
};

/** A forma aprovada que o post segue (`post.forma`), ou null. */
export function formaDoPost(post: { forma?: unknown }): FormaAprovada | null {
  return typeof post.forma === "string" && (FORMAS_APROVADAS as readonly string[]).includes(post.forma) ? (post.forma as FormaAprovada) : null;
}

/** O desenho da forma do post; sem forma, a identidade da marca decide tudo. */
export function desenhoDaForma(post: { forma?: unknown }): DesenhoDaForma {
  const f = formaDoPost(post);
  return f ? DESENHOS[f] : { composicao: null, passoGrande: false };
}
