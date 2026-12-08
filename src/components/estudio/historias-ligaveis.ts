"use client";

import { useEffect, useState } from "react";
import { carregarMemoria, type ItemMemoria } from "@/lib/client/memoria";
import type { HistoriaDaMemoria } from "./FalasReais";

/** Os itens da memória que contam uma história: uma frase de cliente pode ser ligada a um deles. */
const TIPOS_DE_HISTORIA = new Set<ItemMemoria["tipo"]>(["historia", "cliente", "prova", "bastidor"]);

export const historiasLigaveis = (itens: readonly ItemMemoria[]): HistoriaDaMemoria[] =>
  itens.filter((i) => i.ativo && TIPOS_DE_HISTORIA.has(i.tipo)).map((i) => ({ id: i.id, texto: i.texto }));

/**
 * As histórias que o founder já contou, para ligar uma frase a uma delas (onde a tela não tem a memória à mão). `ativo` falso: nada
 * é pedido. Sem conta ou sem a rota, a lista fica vazia e o campo da ligação não aparece.
 */
export function useHistoriasLigaveis(ativo: boolean): HistoriaDaMemoria[] {
  const [lista, setLista] = useState<HistoriaDaMemoria[]>([]);
  useEffect(() => {
    if (!ativo) return;
    let vivo = true;
    carregarMemoria().then(
      (m) => vivo && setLista(historiasLigaveis(m.itens)),
      () => undefined,
    );
    return () => {
      vivo = false;
    };
  }, [ativo]);
  return lista;
}
