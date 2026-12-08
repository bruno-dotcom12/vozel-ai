// Rodada 13 (motor automático, não roteiro por empresa): a semelhança entre o texto de uma empresa e o de cada viral,
// sem IA e sem custo. TF-IDF simples com cosseno: termos normalizados (sem acento, minúsculos, sem palavra vazia, com um
// radical curto que junta plural e derivadas), cada campo com o seu peso. Determinístico: o mesmo texto dá sempre a
// mesma nota. Módulo puro (sem Node, sem banco).

/** Um pedaço de texto e quanto ele pesa na conta. */
export interface Campo {
  texto: string | null | undefined;
  peso: number;
}

/** Palavras que não dizem assunto (gramática e o vocabulário de post que todo viral tem). */
const VAZIAS = new Set(
  `a o as os um uma uns umas de do da dos das no na nos nas em ao aos à às por pelo pela pelos pelas para pra pro com sem
  sob sobre entre ate e ou mas nem que se como quando onde porque pois ja nao sim mais menos muito muita muitos muitas
  pouco pouca tao tambem so ainda depois antes agora sempre nunca cada todo toda todos todas outro outra outros outras
  mesmo mesma este esta esse essa isso isto aquele aquela aquilo ele ela eles elas eu voce voces nos seu sua seus suas
  meu minha meus minhas nosso nossa nossos nossas lhe lhes me te ser sao era foi esta estao tem ter tinha fazer faz
  feito vai vao pode podem deve devem qual quais quem quanto quanta ha the and for you your
  post posts lamina laminas capa legenda carrossel video videos reels viral virais perfil conteudo conteudos publico
  pessoa pessoas gente coisa coisas forma jeito vez vezes dia dias mostra mostrar mostrando entrega entregar usa usar
  usando traz trazer leitor leitora quem le seguidor seguidores frase texto imagem foto fotos
  hora horas tempo ano anos mes meses semana semanas vida trabalho trabalhos trabalhar fora dentro diario diaria
  rotina caso casos real reais momento comum comuns grande pequeno pequena simples bom boa melhor maior menor primeiro
  primeira ultimo ultima novo nova certo certa errado errada verdade parte lado nivel tipo`
    .split(/\s+/)
    .filter(Boolean),
);

const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Radical curto: as 6 primeiras letras nas palavras longas; nas curtas, sem o plural. */
export const radical = (w: string) => (w.length > 6 ? w.slice(0, 6) : w.length > 3 ? w.replace(/s$/, "") : w);

/** O radical das palavras vazias longas: "trabalham" sai como "trabalho". */
const VAZIAS_LONGAS = new Set([...VAZIAS].filter((w) => w.length > 6).map(radical));

/** Os termos de um texto, na ordem, normalizados. */
export function termosDe(texto: string | null | undefined): string[] {
  if (!texto) return [];
  return semAcento(texto)
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 3 && !/^\d+$/.test(w) && !VAZIAS.has(w) && !(w.length > 6 && VAZIAS_LONGAS.has(radical(w))))
    .map(radical);
}

/** Frequência ponderada dos termos dos campos. */
function frequencias(campos: Campo[]): Map<string, number> {
  const tf = new Map<string, number>();
  for (const c of campos) for (const t of termosDe(c.texto)) tf.set(t, (tf.get(t) ?? 0) + c.peso);
  return tf;
}

/**
 * A semelhança (0 a 1) da consulta com cada documento: cosseno dos vetores TF-IDF, com o IDF calculado sobre os
 * próprios documentos (termo que aparece em todos pesa pouco). Consulta sem termo: tudo 0.
 */
export function semelhancas(consulta: Campo[], docs: Campo[][]): number[] {
  const tfs = docs.map(frequencias);
  const df = new Map<string, number>();
  for (const tf of tfs) for (const t of tf.keys()) df.set(t, (df.get(t) ?? 0) + 1);
  const n = docs.length;
  const idf = (t: string) => Math.log((n + 1) / ((df.get(t) ?? 0) + 1)) + 1;
  const vetor = (tf: Map<string, number>) => new Map([...tf].map(([t, f]) => [t, f * idf(t)] as const));
  const norma = (v: Map<string, number>) => Math.sqrt([...v.values()].reduce((s, x) => s + x * x, 0));
  const q = vetor(frequencias(consulta));
  const nq = norma(q);
  if (!nq) return docs.map(() => 0);
  return tfs.map((tf) => {
    const d = vetor(tf);
    const nd = norma(d);
    if (!nd) return 0;
    let dot = 0;
    for (const [t, x] of q) dot += x * (d.get(t) ?? 0);
    return Math.round((dot / (nq * nd)) * 1e6) / 1e6;
  });
}
