// R21, nota 11 do Bruno na revisão 8 (11/10): a letra do post é uma só e texto longo NUNCA encolhe a letra. Se uma lâmina não cabe na
// letra de título que as outras usam, o texto é encurtado (reescrita), não reduzido. Ligado só com DECISOES_BRUNO_R21=1 (e R20).
//
// Por que a escala única da primeira volta não pegou (Ateliê p1, lâmina 2): título + apoio juntos passavam de 28 palavras, e a
// arte (`fraseInteira`, caixas.ts) joga a frase inteira para o corpo, na letra mínima do corpo (40 px), enquanto as outras
// lâminas saem como título (76 px). A régua "a menor letra de todas" só olhava as lâminas que viram título; essa nem entrava nela.
import type { BrandProfile, PostGerado } from "@/lib/types";
import { decisoesBrunoR21Ligada } from "@/lib/motor/decisoes-bruno-r21";
import { contarPalavras, laminaParaDesenho } from "./caixas";

/** A lâmina cuja letra natural fica abaixo desta parte da mediana das outras força o post inteiro a encolher: é longa demais. */
export const PARTE_DA_MEDIANA = 0.85;
/**
 * Princípio 12 (nota do Bruno na prova inédita): pouco texto por lâmina. Medido em data/acervo/laminas-lidas.json (41 carrosséis
 * virais lidos, 162 lâminas com texto, fora a capa): mediana de 24 palavras por lâmina (média 35, 3º quartil 49); nos 6 carrosséis
 * modelo (nota 7 ou mais) só 1 tem o texto lido: mediana 16,5. O Bruno fixou o teto em 20 palavras: vale o menor entre a mediana
 * viral e 20.
 */
export const MEDIANA_VIRAL_DE_PALAVRAS_POR_LAMINA = 24;
/** Teto de palavras de uma lâmina (título e apoio juntos), fora a capa. */
export const MAX_PALAVRAS_DA_LAMINA = Math.min(20, MEDIANA_VIRAL_DE_PALAVRAS_POR_LAMINA);

export interface LaminaForaDaEscala { i: number; palavras: number; motivo: "frase-no-corpo" | "letra-menor" | "palavras"; }

const mediana = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor((xs.length - 1) / 2)];

/**
 * As lâminas de texto (nem a capa nem a última, que tem a hierarquia própria da chamada) que não cabem na mesma letra do post:
 * (1) a frase inteira caiu no corpo (título vazio depois de `laminaParaDesenho`); (2) a letra natural de título dela é menor que
 * 85% da mediana das outras; (3) título e apoio passam de 30 palavras. Mede com a mesma conta do render.
 */
export async function laminasForaDaEscala(post: PostGerado, brand: BrandProfile): Promise<LaminaForaDaEscala[]> {
  if (!decisoesBrunoR21Ligada() || post.slides.length < 3) return [];
  const { medidasFotoAtras } = await import("./templates");
  const { planoDoCarrossel } = await import("./visual");
  const { temaDaMarca } = await import("./tema");
  const { comEnfaseR21 } = await import("./enfase-r21");
  const fotos: Record<string, string> = {};
  post.slides.forEach((_, j) => { fotos[`lamina:${j}`] = "x"; });
  const plano = planoDoCarrossel(post);
  const base = { post, template: post.template, brand, tema: temaDaMarca(brand), w: 1080, h: 1350, logo: null, foto: null, fotos } as never;
  const naturais: { i: number; fs: number; palavras: number; noCorpo: boolean }[] = [];
  for (let j = 1; j < post.slides.length - 1; j++) {
    const s = post.slides[j];
    if (!(s.titulo ?? "").trim() && !(s.texto ?? "").trim()) continue;
    const projetado = comEnfaseR21(post, j);
    const d = laminaParaDesenho(projetado.slides[j]);
    const noCorpo = !d.titulo.trim() && !!(projetado.slides[j].titulo ?? "").trim();
    const palavras = contarPalavras(d.titulo) + contarPalavras(d.texto);
    const fs = noCorpo ? 0 : medidasFotoAtras({ ...(base as object), post: projetado, slide: j } as never, j, plano[j] as never).fs;
    naturais.push({ i: j, fs, palavras, noCorpo });
  }
  // A última lâmina (a chamada) tem a hierarquia própria na letra, mas vale o mesmo teto de palavras.
  const ultima = post.slides.length - 1;
  const dUltima = laminaParaDesenho(comEnfaseR21(post, ultima).slides[ultima]);
  const palavrasUltima = contarPalavras(dUltima.titulo) + contarPalavras(dUltima.texto);
  const m = mediana(naturais.filter((n) => !n.noCorpo).map((n) => n.fs));
  const fora = palavrasUltima > MAX_PALAVRAS_DA_LAMINA ? [{ i: ultima, palavras: palavrasUltima, motivo: "palavras" as const }] : [];
  return [...naturais.flatMap((n): LaminaForaDaEscala[] => {
    if (n.noCorpo) return [{ i: n.i, palavras: n.palavras, motivo: "frase-no-corpo" }];
    if (n.palavras > MAX_PALAVRAS_DA_LAMINA) return [{ i: n.i, palavras: n.palavras, motivo: "palavras" }];
    if (m && n.fs < PARTE_DA_MEDIANA * m) return [{ i: n.i, palavras: n.palavras, motivo: "letra-menor" }];
    return [];
  }), ...fora];
}

export const regraDaLaminaLonga = (l: LaminaForaDaEscala) => `Esta lâmina tem texto demais (${l.palavras} palavras; o teto é ${MAX_PALAVRAS_DA_LAMINA}, medido nos carrosséis virais; ${l.motivo === "frase-no-corpo" ? "a frase inteira caía no corpo pequeno" : "ela obrigaria todas as outras a encolher"}). Texto longo nunca encolhe a letra: reescreva com no máximo ${MAX_PALAVRAS_DA_LAMINA} palavras no total (título e apoio juntos), mantendo o dado e o sentido; se o título e o apoio se completam, vire uma frase só; o apoio só fica se acrescentar algo. O título termina em ponto e o apoio é outra frase, começando com maiúscula: nunca uma continuação da frase do título. Sem inventar fato e sem tirar número que as FONTES trazem.`;
