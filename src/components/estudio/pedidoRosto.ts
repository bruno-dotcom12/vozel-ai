// O pedido das fotos que deixam os estilos sérios e de perfil das fotos por IA mais parecidos com a pessoa (regra da Lente:
// 1 foto "Sou eu" sem sorrir e 1 de lado; até a R17 liberavam os estilos, na R18 a trava virou aviso de idade). Com o consentimento ativo e algo faltando, aparece onde a pessoa já está: no topo da entrevista
// da semana e em Suas fotos. Uma loja pequena (useSyncExternalStore): as duas telas leem o mesmo estado, e Suas fotos
// relê depois de enviar ou marcar foto, para o pedido sumir quando liberar.
import { useEffect, useSyncExternalStore } from "react";
import { clienteRosto } from "@/lib/client/rosto";
import type { PedidoKit } from "@/lib/motor/contrato";

let atual: PedidoKit | null = null;
const ouvintes = new Set<() => void>();

function assinar(f: () => void) {
  ouvintes.add(f);
  return () => {
    ouvintes.delete(f);
  };
}
export const lerPedidoRosto = () => atual;

/** Relê o estado das fotos por IA e atualiza o pedido (sem consentimento, sem rota ou nada faltando: sem pedido). */
export async function atualizarPedidoRosto(): Promise<void> {
  let novo: PedidoKit | null = null;
  try {
    const e = await clienteRosto().estado();
    const falta = e.consentimento?.dado ? e.falta_para_liberar?.trim() : null;
    if (falta) novo = { fotos: /sorrir/.test(falta) && /lado/.test(falta) ? 2 : 1, numero: false, para: "deixar as fotos sérias e de perfil mais parecidas com você", texto: falta };
  } catch {
    novo = null;
  }
  if (novo?.texto === atual?.texto) return;
  atual = novo;
  ouvintes.forEach((f) => f());
}

/** O pedido das fotos por IA, lido uma vez ao montar. */
export function usePedidoRosto(): PedidoKit | null {
  const p = useSyncExternalStore(assinar, lerPedidoRosto, () => null);
  useEffect(() => {
    void atualizarPedidoRosto();
  }, []);
  return p;
}
