// R18 (Vitral, combinado com a Lente): pedir ao founder uma foto séria e uma de perfil quando as fotos "Sou eu" da biblioteca
// só têm um tipo, para o rosto não aparecer sempre com o mesmo sorriso e a mesma pose nos posts (a banca da R17 achou as
// capas seguidas iguais). A regra é a que já libera os estilos sérios e de perfil das fotos por IA (coberturaDasReferencias),
// para a tela e o produto não discordarem: séria = nenhuma foto neutra; perfil = nenhuma de lado. Só conta foto marcada
// "Sou eu" (nunca criada por IA) com a leitura do rosto feita (leitura_rosto 1); sem nenhuma lida, não pede nada (a análise
// antiga ainda vai ser relida, e quem não tem foto já recebe o pedido de sempre). Aparece em Suas fotos e no topo da entrevista
// da semana, com ou sem o aceite das fotos por IA; com o aceite, o pedido do rosto (pedidoRosto.ts) já diz o mesmo e este cala.
import { useEffect, useSyncExternalStore } from "react";
import type { AnaliseMidia } from "@/lib/midias/contrato";
import type { PedidoKit } from "@/lib/motor/contrato";
import { coberturaDasReferencias } from "@/lib/rosto/expressao";

const FIM = "Do celular, sem captura de tela.";
export const TEXTO_SERIA_E_PERFIL = `Mande também uma foto sua séria e uma de perfil. Assim o seu rosto não aparece sempre com o mesmo sorriso nos posts. ${FIM}`;
export const TEXTO_SO_SERIA = `Mande também uma foto sua séria, sem sorrir. Assim o seu rosto não aparece sempre com o mesmo sorriso nos posts. ${FIM}`;
export const TEXTO_SO_PERFIL = `Mande também uma foto sua de perfil, de lado. Assim o seu rosto não aparece sempre com a mesma pose nos posts. ${FIM}`;

/** O que o pedido lê de cada foto: serve a mídia do cliente (Suas fotos) e a do servidor. */
export interface FotoParaPedido {
  id: string;
  origem: string;
  marcacao: string | null;
  analise: { leitura_rosto?: 1; expressao?: AnaliseMidia["expressao"]; angulo?: AnaliseMidia["angulo"] } | null;
}

/** O pedido de fotos variadas para estas fotos, ou null quando não falta nada (ou ainda não dá para saber). */
export function pedidoDeFotosVariadas(midias: readonly FotoParaPedido[]): PedidoKit | null {
  const lidas = midias.filter((m) => m.marcacao === "founder" && m.origem !== "gerada_ia" && m.analise?.leitura_rosto === 1);
  if (!lidas.length) return null;
  // coberturaDasReferencias só lê a expressão e o ângulo de cada foto.
  const c = coberturaDasReferencias(lidas.map((m) => ({ id: m.id, marcacao: "founder" as const, analise: m.analise as AnaliseMidia })));
  const semSeria = c.neutra < 1;
  const semPerfil = c.perfil < 1;
  if (!semSeria && !semPerfil) return null;
  if (semSeria && semPerfil) return { fotos: 2, numero: false, para: "variar o seu rosto nos posts", texto: TEXTO_SERIA_E_PERFIL };
  return { fotos: 1, numero: false, para: "variar o seu rosto nos posts", texto: semSeria ? TEXTO_SO_SERIA : TEXTO_SO_PERFIL };
}

// Uma loja pequena (como pedidoRosto.ts): Suas fotos, que tem as fotos carregadas, alimenta; o topo da entrevista lê.
let atual: PedidoKit | null = null;
const ouvintes = new Set<() => void>();
const assinar = (f: () => void) => {
  ouvintes.add(f);
  return () => {
    ouvintes.delete(f);
  };
};
export const lerPedidoVariedade = () => atual;

/** Recalcula o pedido a partir das fotos de agora e avisa quem lê (só se mudou). */
export function atualizarPedidoVariedade(midias: readonly FotoParaPedido[]): void {
  const novo = pedidoDeFotosVariadas(midias);
  if (novo?.texto === atual?.texto) return;
  atual = novo;
  ouvintes.forEach((f) => f());
}

/** O pedido de fotos variadas, para o topo da entrevista. */
export function usePedidoVariedade(): PedidoKit | null {
  return useSyncExternalStore(assinar, lerPedidoVariedade, () => null);
}

/** Suas fotos: mantém o pedido em dia com as fotos da tela e o limpa ao sair (outra conta no mesmo navegador não herda). */
export function useAlimentarPedidoVariedade(midias: readonly FotoParaPedido[]): void {
  useEffect(() => {
    atualizarPedidoVariedade(midias);
  }, [midias]);
  useEffect(() => () => atualizarPedidoVariedade([]), []);
}
