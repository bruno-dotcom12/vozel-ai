// Rodada 19, Onda 5 (decisão do Bruno, 07/10): o interruptor das mudanças que as notas dele da R18 e da R19 pediram (texto do motor, conserto
// por lâmina, a nota que deixa de decidir e o juiz). Sem NOTAS_R19=1 o motor sai byte a byte como era. Mesmo molde de alternancia.ts.
// Mudanças de arte não passam por aqui (vão direto, com teste).
export const notasR19Ligada = (env: Record<string, string | undefined> = process.env): boolean => env.NOTAS_R19 === "1";
