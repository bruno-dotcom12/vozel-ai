// Rodada 22, fechamento (decisão do Bruno, 13/10): cartão de PALAVRA que só repete, no mesmo instante, a palavra que a legenda já mostra (PERSUASÃO, REMOTO) não entra.
// Regra geral e automática: todas as palavras de conteúdo do cartão têm a mesma raiz de uma palavra falada na janela da legenda daquele instante. Cartão que ACRESCENTA algo
// (número, logo/retrato da entidade, CTA, ícone, imagem, lista, item numerado) continua. Função pura.
import { tipoDaEntidade, type ElementoDeTela } from "./elementos";

const norm = (t: string): string => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");

/** Mesma palavra ou mesma raiz (plural, gênero, flexão): prefixo comum de pelo menos 4 letras e de no mínimo (menor - 2). */
export function mesmaRaiz(a: string, b: string): boolean {
  const x = norm(a), y = norm(b);
  if (!x || !y) return false;
  if (x === y) return true;
  const menor = Math.min(x.length, y.length);
  if (menor < 4) return false;
  let i = 0;
  while (i < menor && x[i] === y[i]) i++;
  return i >= Math.max(4, menor - 2);
}

/** Só estes cartões são "a palavra escrita": palavra-chave, riscado e entidade SEM logo, retrato, CTA nem número. */
const soPalavra = (e: Pick<ElementoDeTela, "modelo"> & Partial<ElementoDeTela>): boolean =>
  e.modelo === "palavra_chave" || e.modelo === "riscado" || (e.modelo === "entidade" && tipoDaEntidade(e) === "palavra");

/** `falados`: as palavras que a legenda exibe naquele instante (janela em volta da entrada do cartão). */
export function cartaoRepeteALegenda(e: Pick<ElementoDeTela, "modelo"> & Partial<ElementoDeTela>, falados: readonly string[]): boolean {
  if (!soPalavra(e)) return false;
  const texto = e.texto ?? "";
  if (/\d/.test(texto)) return false; // número acrescenta
  const conteudo = texto.split(/[^\p{L}]+/u).filter((w) => norm(w).length >= 3);
  if (!conteudo.length) return false;
  return conteudo.every((w) => falados.some((f) => mesmaRaiz(w, f)));
}

/** A janela da legenda no instante do cartão: a palavra dele, as duas anteriores (o bloco de 3) e um instante depois. */
export const JANELA_DA_LEGENDA_MS = { antes: 900, depois: 300 } as const;
