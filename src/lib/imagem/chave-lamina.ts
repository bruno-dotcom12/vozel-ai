// Rodada 15C, consertos da auditoria da Fase 2 (item 3 da auditoria, 4 do pedido do Vitral): a imagem de cada lâmina
// fica presa ao TEXTO da lâmina, não à posição. As imagens nascem da prévia ao vivo, antes do portão, do ciclo e do divisor
// (que pode inserir lâminas); guardadas pela posição, caíam na lâmina errada. Cada imagem guarda a chave do texto para o
// qual foi gerada: na arte, ela vai para a lâmina com o mesmo texto; lâmina cujo texto mudou fica sem a imagem velha
// (e o painel pede de novo, do texto final). Puro: o servidor calcula, o navegador guarda e reencaixa.

const normal = (s: string) =>
  (s ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "");

/** A chave do texto da lâmina (título e corpo, sem acento, caixa, pontuação nem espaço): 8 letras hexadecimais. */
export function chaveDaLamina(s: { titulo?: string | null; texto?: string | null } | null | undefined): string {
  const t = `${normal(s?.titulo ?? "")}|${normal(s?.texto ?? "")}`;
  let h = 0x811c9dc5;
  for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 0x01000193) >>> 0;
  return h.toString(16).padStart(8, "0");
}

/** As chaves de um mapa de imagens (índice → chave do texto daquela lâmina no post de agora). */
export function chavesDasLaminas(slides: readonly { titulo?: string | null; texto?: string | null }[], fotos: Record<string, string>): Record<string, string> {
  return Object.fromEntries(Object.keys(fotos).filter((k) => slides[Number(k)]).map((k) => [k, chaveDaLamina(slides[Number(k)])]));
}

/**
 * As imagens guardadas, reencaixadas no post de agora: cada uma vai para a lâmina com o mesmo texto (a da posição antiga
 * primeiro, se o texto bate); a que não acha a lâmina dela fica de fora e conta em `perdidas` (o painel pede de novo). A
 * capa (índice 0) acompanha o post. Imagem guardada sem chave (de antes deste conserto) fica pela posição.
 */
export function reencaixarFotos(
  slides: readonly { titulo?: string | null; texto?: string | null }[],
  fotos: Record<string, string> | null | undefined,
  chaves: Record<string, string> | null | undefined,
): { fotos: Record<string, string>; perdidas: number } {
  const out: Record<string, string> = {};
  let perdidas = 0;
  if (!fotos) return { fotos: out, perdidas };
  const atuais = slides.map(chaveDaLamina);
  const usadas = new Set<number>();
  for (const [k, src] of Object.entries(fotos)) {
    const i = Number(k);
    const chave = chaves?.[k];
    if (i === 0 || !chave) {
      if (slides[i]) {
        out[k] = src;
        usadas.add(i);
      }
      continue;
    }
    const j = atuais[i] === chave && !usadas.has(i) ? i : atuais.findIndex((c, x) => c === chave && x !== 0 && !usadas.has(x));
    if (j < 0) {
      perdidas++;
      continue;
    }
    out[String(j)] = src;
    usadas.add(j);
  }
  return { fotos: out, perdidas };
}

/**
 * R18: o post com as fotos de todas as lâminas que a personalização guardou, cada uma na lâmina do texto para o qual foi gerada
 * (reencaixarFotos). O editor e a publicação montam a cena pelo post, e a cena já lê `fotos_laminas`; antes, só a foto da
 * capa chegava lá. A foto da personalização vale mais que a que o post já trouxesse na mesma posição. Sem fotos, o próprio post.
 */
export function comFotosDasLaminas<T extends { slides: readonly { titulo?: string | null; texto?: string | null }[]; fotos_laminas?: Record<string, string> | Record<number, string> }>(
  post: T,
  pers: { fotos_laminas?: Record<string, string> | null; chaves_laminas?: Record<string, string> | null } | null | undefined,
): T {
  if (!pers?.fotos_laminas) return post;
  const { fotos } = reencaixarFotos(post.slides, pers.fotos_laminas, pers.chaves_laminas);
  if (!Object.keys(fotos).length) return post;
  return { ...post, fotos_laminas: { ...(post.fotos_laminas as Record<string, string> | undefined), ...fotos } };
}
