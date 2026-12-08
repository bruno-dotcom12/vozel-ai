"use client";

import { useCallback, useEffect, useState } from "react";
import { ErroConta } from "@/lib/client/conta";
import { descartarHistoria, listarHistorias, type HistoriaGuardada } from "@/lib/client/historias";

/**
 * As histórias guardadas da conta (Próximas histórias). `ativo` falso: nada é pedido. Sem a rota no ar ou sem sessão, a
 * lista fica vazia e a seção não aparece. Descartar tira da lista na hora e desfaz se o servidor não guardou (404, a
 * história já saiu da lista: fica fora; 503, sem onde guardar: desfaz e diz que ainda não dá).
 */
export function useHistorias(ativo: boolean) {
  const [lista, setLista] = useState<HistoriaGuardada[]>([]);
  const [erro, setErro] = useState("");

  useEffect(() => {
    if (!ativo) return;
    let vivo = true;
    listarHistorias().then(
      (l) => vivo && setLista(l),
      () => undefined,
    );
    return () => {
      vivo = false;
    };
  }, [ativo]);

  const descartar = useCallback(
    async (id: string) => {
      const antes = lista;
      setErro("");
      setLista(antes.filter((h) => h.id !== id));
      try {
        await descartarHistoria(id);
      } catch (e) {
        // 404: a história já não está na lista do servidor (virou pauta, por exemplo): fica fora da tela, sem alarme.
        if (e instanceof ErroConta && e.status === 404) return;
        setLista(antes);
        // 503: o banco ainda não tem onde guardar o descarte (antes da migração); "tente de novo" não ajudaria.
        setErro(e instanceof ErroConta && e.status === 503 ? "Ainda não dá para descartar histórias aqui. Tente mais tarde." : "Não deu para descartar agora. Tente de novo.");
      }
    },
    [lista],
  );

  return { lista, erro, descartar };
}
