import { dnaVisualSchema, type DnaVisual, type LaminaDna } from "@/lib/radar/dna-contrato";

export const decisoesArteLigadas = () => process.env.DECISOES_BRUNO_R20 === "1";

/** Preto a 64% sobre o pixel branco resulta em #5c5c5c: branco lê acima de 4,5:1. */
export const VEU_FOTO_R20 = "rgba(0,0,0,0.64)";
export const GRADIENTE_FOTO_R20 = `linear-gradient(to bottom, ${VEU_FOTO_R20} 0%, ${VEU_FOTO_R20} 100%)`;

/** Patamar escuro sob texto e assinaturas; a faixa livre preserva a fotografia. */
export function gradienteFotoR20(h: number, topoTexto: number, baseTexto: number): string {
  const baixo = Math.max(0, Math.min(1, topoTexto / h));
  const alto = Math.max(baixo, Math.min(1, baseTexto / h));
  const intervalos = [[0, .10], [baixo, alto], [.92, 1]].sort((a, b) => a[0] - b[0]);
  const unidos: number[][] = [];
  for (const [inicio, fim] of intervalos) {
    const ultimo = unidos.at(-1);
    if (ultimo && inicio <= ultimo[1] + .08) ultimo[1] = Math.max(ultimo[1], fim);
    else unidos.push([inicio, fim]);
  }
  const paradas: string[] = [];
  const ponto = (alfa: number, pos: number) => `rgba(0,0,0,${alfa}) ${Math.round(pos * 10000) / 100}%`;
  for (const [inicio, fim] of unidos) {
    if (inicio > 0) paradas.push(ponto(.18, inicio - .04));
    paradas.push(ponto(.64, inicio), ponto(.64, fim));
    if (fim < 1) paradas.push(ponto(.18, fim + .04));
  }
  return `linear-gradient(to bottom, ${paradas.join(", ")})`;
}

/** Descreve a referência original; não prova uma escolha de composição do founder.
 * Na decisão atual R20 a foto de cena ocupa o fundo mesmo quando o viral a dividia. */
export function fotoDivididaNaOrigem(l: LaminaDna, dna: DnaVisual): boolean {
  return dna.laminas.includes(l) && ["foto-topo-texto-base", "texto-topo-foto-base", "foto-lado-texto"].includes(l.composicao)
    && l.imagem.tipo !== "nenhuma" && (l.imagem.ocupa === "terco" || l.imagem.ocupa === "metade");
}

export function fotoDivididaDoPost(post: { viral_origem?: { dna?: unknown } }): boolean {
  const r = dnaVisualSchema.safeParse(post.viral_origem?.dna);
  return r.success && !!r.data.laminas[0] && fotoDivididaNaOrigem(r.data.laminas[0], r.data);
}

/** Prints, gráficos, ilustrações e documentos continuam no formato que transmite a informação. */
export function fotoPodeVirarFundo(l: LaminaDna): boolean {
  return !l.composicao.startsWith("print") && !["grafico", "colagem", "comparacao", "ilustracao-com-texto"].includes(l.composicao)
    && !["print", "grafico", "documento", "ilustracao"].includes(l.imagem.tipo);
}
