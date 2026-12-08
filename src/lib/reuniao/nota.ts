// A nota de leitura parcial da reunião de sexta, sem dependência nenhuma: a tela importa daqui sem levar o motor para o
// navegador (sexta.ts reexporta). A mesma frase no e-mail e na tela (Rodada 8.2).

export const NOTA_PARCIAL = "Parte dos números é das primeiras 24 horas e ainda sobe.";

/**
 * A nota só aparece numa reunião com número medido: sem nenhum, a reunião diz que os números ainda não chegaram, e a
 * nota contradiz (a auditoria da Rodada 8.1 viu as duas juntas na tela, numa reunião guardada antes da correção).
 */
export function notaParcial(r: { tipo?: string; parcial?: boolean; numeros?: { medidos?: number } | null }): string | null {
  return r.tipo !== "empurrao" && r.parcial === true && (r.numeros?.medidos ?? 0) > 0 ? NOTA_PARCIAL : null;
}
