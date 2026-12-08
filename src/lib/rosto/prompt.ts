// Prompt das fotos novas do founder. A cena vem do estilo (src/lib/rosto/estilos.ts: enquadramento, expressão, cenário
// e luz próprios) ou da variação de uma foto dele, com a roupa escolhida pela variante; as guardas da Rodada 5 entram
// sempre por nossa conta no fim: só o rosto dele, nada que invente fato (palco, evento, cliente, outra pessoa, logo,
// antes e depois, jaleco ou ambiente clínico), roupa e cenário neutros.
// Rodada 10 (teste cego, docs/pesquisa/r10-rosto-provedores.md): as 6 fotos saíam com a mesma camisa clara, o mesmo
// sorriso e pele retocada, e um provedor pôs a maçã no notebook. Daí a roupa por variante, a naturalidade e as guardas
// de joia e de objeto sem marca.
import { estiloPorId, ROUPAS_ROSTO } from "./estilos";

/** Estilo das variações de uma foto ("Criar variação desta"). */
export const ESTILO_VARIACAO = "variacao";

export const GUARDAS_ROSTO = [
  "Keep the exact facial identity of the person in the reference photos: same face shape, eyes, eyebrows, nose, lips, skin tone, hair color, hair texture and hairline. Do not beautify, do not slim the face and do not change age.",
  "Do not copy jewelry, pendants, watches or clothing from the reference photos; keep prescription glasses only if the person wears them in every reference.",
  "Only this one person in the image: no other people, no crowd, no audience.",
  "Neutral plain clothing with no logos, no brand names and no text.",
  "Every object is plain and unbranded: laptop lids, phones, mugs, notebooks and bags show no logo, no fruit or symbol, no brand mark and no text.",
  "No stage, no event, no conference, no award, no microphone, no badge, no signage, no screen with content.",
  "No medical coat, scrubs or clinical setting. No before-and-after, no split screen.",
  "No text, letters, numbers, logos or watermarks anywhere in the image.",
  "A real photograph, vertical 2:3 framing.",
].join(" ");

/**
 * Foto de celular de verdade, não retrato de banco de imagem. Rodada 17 (banca cega do rosto, 06/10): os votos de "humano"
 * caíram na pele lisa, no fundo desfocado perfeito e na luz de retrato. O Bruno (07/10) pediu ultrarrealista: foto de
 * celular, textura de pele, luz comum, sem retoque, fundo do dia a dia. Só descreve o que a foto É (luz do ambiente, grão,
 * defeitos pequenos); palavras de estúdio ficam de fora até quando negadas, porque o gerador se ancora nelas.
 */
export const NATURALIDADE_ROSTO = [
  "An unposed, unretouched photo taken by a colleague on a recent smartphone, handheld, exactly as it came out of the phone, true-to-life slightly flat colors.",
  "Ordinary available light only, the light that is simply in the room or outdoors at that hour; a little grain in the shadows, slightly uneven white balance, the frame not perfectly straight.",
  "Wide phone-camera depth of field: the whole background is in focus enough to recognise the place and its everyday details.",
  "Real skin texture with visible pores, uneven skin tone, small blemishes, fine facial hair, flyaway hairs and natural shine on the forehead and nose; no retouching, no beauty filter, no airbrushing, no skin smoothing, no plastic look.",
  // Banca 2 (R10): "fine lines" e "under-eye shadows" envelheciam a pessoa (parece a pessoa 3,2 x 3,7).
  "Keep the same apparent age, face shape and facial proportions as in the reference photos.",
  "Natural, unposed body language, caught between two moments rather than posing for a portrait; hands anatomically correct.",
].join(" ");

/**
 * Estilo sério: com as referências todas de sorriso o gerador sorri mesmo quando o estilo pede calma. Diz o que a boca faz (não
 * fala de linhas de expressão nem de idade, que envelheciam a pessoa).
 */
export const SEM_SORRISO_ROSTO = "Not smiling: lips closed or barely parted, no teeth visible, the face relaxed at rest.";

/** A roupa de uma variante (cada foto do mesmo pedido usa uma diferente). */
export function roupaDaVariante(variante: number): string {
  const n = ROUPAS_ROSTO.length;
  return ROUPAS_ROSTO[((Math.floor(variante) % n) + n) % n];
}

/** Prompt de um estilo pronto, ou da variação de uma foto base (que vai como primeira referência). */
export function promptDoRosto(estilo: string, variante = 0): string | null {
  const roupa = roupaDaVariante(variante);
  if (estilo === ESTILO_VARIACAO) {
    return `Create a new candid photograph of the same person shown in the FIRST reference image, in a similar neutral setting, with a different camera angle and a different natural expression, wearing ${roupa}. ${NATURALIDADE_ROSTO} ${GUARDAS_ROSTO}`;
  }
  const e = estiloPorId(estilo);
  if (!e) return null;
  return `Create a new candid photograph of the same person shown in the reference images. Framing: ${e.enquadramento}. Expression: ${e.expressao}.${e.sem_sorriso ? ` ${SEM_SORRISO_ROSTO}` : ""} Wearing ${roupa}. Setting: ${e.cenario}. Light: ${e.luz}. ${NATURALIDADE_ROSTO} ${GUARDAS_ROSTO}`;
}
