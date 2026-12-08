// Onda C (Rodada 11): a palavra do material aprovado de cada post. Na publicação, a legenda sai com ela (Forja,
// legendaComPalavra); o card e a edição de texto mostram igual, sem gravar por cima da legenda guardada. Uma loja pequena
// (useSyncExternalStore): o bloco "Material por DM" escreve ao carregar e ao aprovar; o card lê.
import { useSyncExternalStore } from "react";
import { legendaComPalavra } from "@/lib/motor/chamada-material";

const palavras = new Map<string, string | null>();
const ouvintes = new Set<() => void>();

function assinar(f: () => void) {
  ouvintes.add(f);
  return () => {
    ouvintes.delete(f);
  };
}

export const lerPalavraAprovada = (postId: string) => palavras.get(postId) ?? null;

export function definirPalavraAprovada(postId: string, palavra: string | null) {
  if ((palavras.get(postId) ?? null) === palavra) return;
  palavras.set(postId, palavra);
  ouvintes.forEach((f) => f());
}

export function usePalavraAprovada(postId: string): string | null {
  return useSyncExternalStore(assinar, () => lerPalavraAprovada(postId), () => null);
}

/** A legenda como vai sair: com a palavra aprovada no lugar da sugerida na chamada; sem aprovada, igual. */
export function legendaParaMostrar(legenda: string, palavra: string | null): string {
  return palavra ? legendaComPalavra(legenda, palavra) : legenda;
}
