// Rodada 15B, G (prompt do Bruno, "Imagem"): um estilo visual por carrossel. Dois tipos de imagem só: a foto real do
// negócio (enviada pelo cliente) e a foto realista gerada por IA; ilustração e desenho saíram (a ilustração cartoon no meio
// de um post com foto, no pets da amostra). R15C: imagem sempre, pelo menos na capa (o carrossel só de tipografia saiu).
// Puro: o plano das imagens (dna.ts), o motor (quando escolhe o viral) e o avaliador usam as mesmas regras.
import type { EstiloVisual } from "@/lib/qualidade/avaliador/tipos";

export type { EstiloVisual };

/** De onde veio cada imagem do post (por lâmina), para decidir o estilo. */
export type FonteDaImagem = "real" | "ia";

/**
 * O estilo do post pelas imagens que ele tem: alguma foto real, "foto_real" (a IA pode completar, sempre como foto
 * realista, sem mudar o estilo); só geradas, "foto_ia_realista"; nenhuma, "tipografia".
 */
export function estiloDasImagens(fontes: FonteDaImagem[]): EstiloVisual {
  if (fontes.includes("real")) return "foto_real";
  if (fontes.includes("ia")) return "foto_ia_realista";
  return "tipografia";
}

/** Quantos posts seguidos a regra antiga olhava (R15B: tipografia no máximo 1 em cada 3). */
export const JANELA_TIPOGRAFIA = 3;

/**
 * R15B: o próximo post da marca podia sair só de tipografia quando nenhum dos dois últimos foi (1 em 3). Fora de uso no
 * Vitral desde a R15C (decisão do Bruno, 05/10: imagem sempre, pelo menos na capa); fica para o motor, que a usa ao
 * casar o viral só de texto, até a Forja tirar a cota (plano da Fase 2).
 */
export function tipografiaPermitida(recentes: readonly (EstiloVisual | null | undefined)[]): boolean {
  return !recentes.slice(0, JANELA_TIPOGRAFIA - 1).includes("tipografia");
}

/**
 * O estilo que o post vai ter, decidido antes das imagens: com foto real do negócio que serve, ela (na capa ou na prova);
 * sem ela, a foto realista da IA. Só tipografia nunca é planejado (R15C).
 */
export function estiloPlanejado(op: { temFotoReal: boolean; pedeImagem?: boolean; recentes?: readonly (EstiloVisual | null | undefined)[] }): EstiloVisual {
  return op.temFotoReal ? "foto_real" : "foto_ia_realista";
}

/** Os estilos de uma lista de posts (o mais novo primeiro), só os que têm `estilo_visual` gravado. */
export function estilosRecentes(posts: readonly { estilo_visual?: EstiloVisual | null }[]): EstiloVisual[] {
  return posts.map((p) => p.estilo_visual).filter((e): e is EstiloVisual => !!e);
}
