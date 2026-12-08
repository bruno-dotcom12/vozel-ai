import type { Analise } from "@/lib/types";
import { DEMOS_BANCA } from "@/lib/banca/demos-gerados";
import cora from "../../../data/demo/cora.json";
import pipefy from "../../../data/demo/pipefy.json";
import sallve from "../../../data/demo/sallve.json";

// Análises pré-processadas: o palco funciona sem internet, sem chave e sem crédito.
/** Os exemplos do "ver exemplo" da página inicial e do /app. */
export const DEMOS: Analise[] = [cora, pipefy, sallve] as unknown as Analise[];

/** Exemplos mais as demos dos jurados (src/lib/banca), que não aparecem na lista de exemplos. */
const TODAS: Analise[] = [...DEMOS, ...Object.values(DEMOS_BANCA)];

export function demoPorDominio(dominio: string): Analise | null {
  const d = dominio.replace(/^www\./, "").toLowerCase();
  return TODAS.find((a) => a.brand.dominio === d) ?? null;
}

export function demoPorId(id: string): Analise | null {
  const slug = id.replace(/^demo-/, "");
  return TODAS.find((a) => a.id === slug) ?? null;
}
