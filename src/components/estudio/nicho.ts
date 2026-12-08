// Rodada 10 (decisão do Maestro): empresa "outro" sem nicho vizinho vem com analise.sem_nicho. O campo `nicho` só
// existe porque o tipo exige um da lista: nenhuma tela mostra o nome dele nem busca virais, radar ou referência por ele.
import type { Analise, Nicho } from "@/lib/types";

/** O nicho da análise para mostrar e buscar, ou null quando ela não tem nicho de verdade. */
export function nichoDaAnalise(a: Pick<Analise, "nicho"> & { sem_nicho?: true }): Nicho | null {
  return a.sem_nicho ? null : a.nicho;
}
