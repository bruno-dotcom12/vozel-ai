// Rodada 22, banca 12 (a legenda reaberta pelo Bruno): a receita escolhe a ENTRADA e a POSIÇÃO; aqui elas viram o que o motor entende (palavras por bloco, janela do bloco e preferência de posição).
// A posição é só preferência: o rosto (olhos, boca) e os elementos continuam mandando (legenda-posicao.ts). Puro (sem Node).
import type { Entrada, Posicao } from "./legenda-receita";

/** Quantas palavras por bloco (2 a 4, o limite do contrato) e a janela máxima do bloco em ms (null = a do estilo de edição). */
export const ENTRADA_DA_LEGENDA: Record<Entrada, { palavras: 2 | 3 | 4; janelaMs: number | null }> = {
  bloco_de_2_a_3: { palavras: 3, janelaMs: 1000 },
  bloco_de_3: { palavras: 3, janelaMs: 1100 },
  bloco_de_3_a_4: { palavras: 4, janelaMs: 1300 },
  acumula_a_frase: { palavras: 4, janelaMs: 1500 },
  palavra_acende: { palavras: 2, janelaMs: 800 },
  lenta_4_a_5: { palavras: 4, janelaMs: 1500 },
};

export const POSICAO_DA_RECEITA: Record<Posicao, "peito" | "terco_inferior"> = {
  segue_o_rosto_ou_peito: "peito",
  peito: "peito",
  terco_inferior: "terco_inferior",
  terco_inferior_ou_lateral: "terco_inferior",
};

/**
 * A última palavra do vídeo é a maior (Reel DdKae1xzRao: fecho em escala máxima) e as palavras de impacto que o roteiro marcou (3 a 5x, raras: 1 a cada ~10 s no máximo, até 4 por vídeo, sempre grifadas na cor de acento, nunca no gancho).
 * `palavras`: o relógio final com o índice da transcrição; `impactos`: o que o roteiro pediu (índice) com a escala.
 */
export function impactosDaLegenda(palavras: readonly { indice: number; texto: string; ini_ms: number }[], pedidos: readonly { indice: number; escala?: number }[], op: { fimGanchoMs: number; fecho?: boolean; espacoMinMs?: number }): { indice: number; escala: number }[] {
  const por = new Map(palavras.map((p) => [p.indice, p]));
  const espaco = op.espacoMinMs ?? 10_000;
  const out: { indice: number; escala: number }[] = [];
  const lista = [...pedidos.map((p) => ({ indice: p.indice, escala: Math.min(5, Math.max(2, p.escala ?? 2.4)) }))];
  if (op.fecho && palavras.length) {
    const ultima = palavras[palavras.length - 1];
    if (!lista.some((x) => x.indice === ultima.indice)) lista.push({ indice: ultima.indice, escala: 4 });
  }
  for (const x of lista.sort((a, b) => (por.get(a.indice)?.ini_ms ?? 0) - (por.get(b.indice)?.ini_ms ?? 0))) {
    const w = por.get(x.indice);
    if (!w || w.ini_ms < op.fimGanchoMs) continue;
    if (w.texto.replace(/[.,;:!?…]/g, "").length < 3) continue; // "e", "de": palavra de ligação não vira impacto
    const ant = out[out.length - 1];
    const ehFecho = !!op.fecho && x.indice === palavras[palavras.length - 1].indice;
    if (ant && w.ini_ms - (por.get(ant.indice)?.ini_ms ?? 0) < espaco) {
      if (!ehFecho) continue;
      out.pop(); // o fecho em escala máxima vale mais que o impacto colado nele
    }
    out.push(x);
  }
  return out.slice(0, 4);
}
