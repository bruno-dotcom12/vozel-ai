"use client";

import { useEffect, useState } from "react";
import { lerSessao } from "@/lib/client/conta";
import { emVoo } from "@/lib/client/em-voo";

/**
 * A pessoa está dentro da conta? Na landing, quem já tem conta não vê "Começar agora": vê "Abrir meu painel", que leva
 * a /app e abre a última pauta. Começa falso (o HTML do servidor é o de visitante) e muda depois de ler a sessão.
 */
export function useDentro(): boolean {
  const [dentro, setDentro] = useState(false);
  useEffect(() => {
    let vivo = true;
    emVoo("sessao", lerSessao).then(
      (s) => vivo && setDentro(s.ligada && s.dentro),
      () => undefined,
    );
    return () => {
      vivo = false;
    };
  }, []);
  return dentro;
}
