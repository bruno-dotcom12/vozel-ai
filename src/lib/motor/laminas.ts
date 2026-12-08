// Rodada 13: quantas lâminas o post segue da receita do viral de origem. Uma régua só para o pedido (blocoDaOrigem), o
// portão (esqueleto-diferente) e a auditoria (scripts/r13-medidas.ts): antes, o pedido dizia "de 9 a 8 lâminas" para
// uma receita de 10, o portão aceitava ±2 e a auditoria media ±1.

/**
 * Lâminas que o carrossel aguenta. Rodada 14 (decisão do Bruno: "nº de lâminas: seguir o viral, até 10"): 10, como o
 * Instagram. O render precisa aceitar o mesmo teto (src/lib/render/payload.ts, frente de arte).
 */
export const TETO_LAMINAS_CARROSSEL = 10;
/** Momentos que o roteiro de Reels segue da receita. */
export const TETO_MOMENTOS_ROTEIRO = 6;

export interface FaixaLaminas {
  /** As lâminas da receita, até o teto. */
  alvo: number;
  min: number;
  max: number;
  /** Lâminas da receita acima do teto: o post junta vizinhas de função parecida até caber. */
  juntar: number;
}

/** Fração das lâminas do viral abaixo da qual o post já não segue o esqueleto (Rodada 14: menos, nunca esticado). */
const FRACAO_MINIMA = 0.6;

/**
 * A faixa-alvo: no máximo as lâminas da receita (até o teto) e no mínimo 60% delas (carrossel nunca com 1 lâmina).
 * Rodada 14: nunca esticar uma ideia para igualar o viral; se o material da empresa não sustenta o número de lâminas
 * dele, o post usa menos e repete o padrão do miolo. Receita de 10: de 6 a 10; de 12 com teto 10: de 6 a 10, juntando 2.
 */
export function faixaDeLaminas(receita: number, teto = TETO_LAMINAS_CARROSSEL): FaixaLaminas {
  const n = Math.max(1, Math.floor(receita) || 1);
  const alvo = Math.min(n, teto);
  return { alvo, min: Math.min(alvo, Math.max(alvo > 1 ? 2 : 1, Math.ceil(alvo * FRACAO_MINIMA))), max: alvo, juntar: Math.max(0, n - teto) };
}

/** O número de lâminas do post está dentro da faixa-alvo da receita. */
export const dentroDaFaixa = (tem: number, f: FaixaLaminas) => tem >= f.min && tem <= f.max;

/**
 * Revisão da R13 (36 de 51 Reels com 1 momento só na receita): abaixo disso a receita é curta, e o pedido, o portão e
 * a auditoria não cobram a sequência dela. O post ou o roteiro segue o mecanismo e a abertura do viral, e o resto vai
 * na estrutura normal do formato (carrossel de 5 a 7 lâminas, roteiro de 3 a 6 cenas).
 */
export const MIN_LAMINAS_RECEITA = 3;
/** Fase 3 (Maestro: o bastidor da agência saiu com 10 lâminas num desenho de uma imagem): bastidor de founder é imagem única ou carrossel curto. */
export const MAX_LAMINAS_BASTIDOR = 5;
/** O post é bastidor de founder (pelo template, pelo formato do app ou pelo do motor). */
export const ehBastidor = (p: { template?: string; formato?: string; formato_motor?: string }) => p.template === "bastidor" || p.formato === "bastidor-founder" || p.formato_motor === "bastidor";
export const receitaCurta = (laminas: number) => laminas < MIN_LAMINAS_RECEITA;
/** A estrutura normal de cada formato quando a receita é curta (a mesma da seção 7 e 12 do sistema). */
export const FAIXA_NORMAL_CARROSSEL = { min: 5, max: 7 } as const;
export const FAIXA_NORMAL_ROTEIRO = { min: 3, max: 6 } as const;
