"use client";

// Rodada 15 (plano de chamadas): a recomendação do bloco "Como você quer que o seu público responda?" pela rota leve
// POST /api/plano-chamadas (sem IA, o acervo do Ocre). Enquanto busca: null (a tela mostra o carregando). Se a rota
// falhar ou demorar, a reserva: o padrão por objetivo (recomendacaoProvisoria), para a pessoa nunca ficar sem o bloco.
import { useEffect, useState } from "react";
import { recomendacaoProvisoria, type RecomendacaoChamadas } from "@/lib/client/plano-chamadas";
import type { ObjetivoId } from "@/lib/motor/constantes";

export interface PedidoRecomendacao {
  nicho: string;
  tipo_de_conta?: string | null;
  objetivos: readonly ObjetivoId[];
  quantidade: number;
  /** O @ do Instagram da empresa, se a pessoa deu. */
  conta?: string | null;
}

/** Espera antes de pedir (o founder muda objetivo ou quantidade em sequência) e o tempo máximo da rota. */
export const ESPERA_RECOMENDACAO_MS = 250;
export const PRAZO_RECOMENDACAO_MS = 6000;

export function useRecomendacaoChamadas(p: PedidoRecomendacao, ligado = true): RecomendacaoChamadas | null {
  const chave = JSON.stringify({ nicho: p.nicho, tipo: p.tipo_de_conta ?? null, objetivos: [...p.objetivos].sort(), quantidade: p.quantidade, conta: p.conta?.trim().replace(/^@+/, "").toLowerCase() || null });
  const [estado, setEstado] = useState<{ chave: string; plano: RecomendacaoChamadas } | null>(null);

  useEffect(() => {
    if (!ligado) return;
    const pedido = JSON.parse(chave) as { nicho: string; tipo: string | null; objetivos: ObjetivoId[]; quantidade: number; conta: string | null };
    // vivo: este pedido ainda vale (saiu da tela ou mudou o pedido, a resposta é jogada fora).
    let vivo = true;
    const ctrl = new AbortController();
    const reserva = () => vivo && setEstado({ chave, plano: recomendacaoProvisoria(pedido.objetivos, pedido.quantidade) });
    const prazo = setTimeout(() => ctrl.abort(), ESPERA_RECOMENDACAO_MS + PRAZO_RECOMENDACAO_MS);
    const espera = setTimeout(async () => {
      try {
        const r = await fetch("/api/plano-chamadas", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ nicho: pedido.nicho, ...(pedido.tipo ? { tipo_de_conta: pedido.tipo } : {}), objetivos: pedido.objetivos, quantidade: pedido.quantidade, ...(pedido.conta ? { conta: pedido.conta } : {}) }),
          signal: ctrl.signal,
        });
        const plano = r.ok ? ((await r.json()) as RecomendacaoChamadas | null) : null;
        if (plano && Array.isArray(plano.chamadas) && typeof plano.resumo === "string") {
          if (vivo) setEstado({ chave, plano });
        } else reserva();
      } catch {
        // Rota fora ou prazo estourado: a reserva (fora da tela, `vivo` já é false e nada acontece).
        reserva();
      }
    }, ESPERA_RECOMENDACAO_MS);
    return () => {
      vivo = false;
      clearTimeout(espera);
      clearTimeout(prazo);
      ctrl.abort();
    };
  }, [chave, ligado]);

  // Pedido novo (mudou objetivo, quantidade, @): volta a carregar até a resposta dele chegar.
  return estado?.chave === chave ? estado.plano : null;
}
