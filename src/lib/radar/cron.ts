// Uma execução do radar (cron de hora em hora): coleta os perfis atrasados pela fonte de coleta e, logo depois de cada
// nicho, analisa os virais novos (a análise precisa dos links da Meta, que expiram). Sem fonte, não faz nada.
import type { Nicho } from "@/lib/types";
import { analisarViraisPendentes } from "./analise";
import { repositorioRadar } from "./banco";
import { coletarRadar, type ResumoColeta } from "./coleta";
import { fonteDeColeta, motivoRadarDesligado } from "./fontes";
import { configuracaoMidiaComparativaPronta, guardarMidiaComparativaCron, idsParaReaproveitar, midiaComparativaLigada } from "./midia-comparativa-cron";

/** Prazo total da execução (a função tem 300 s): a coleta para antes e a análise usa o resto. */
const PRAZO_TOTAL_MS = 270_000;

export async function rodarRadar(op: { nicho?: Nicho } = {}): Promise<ResumoColeta | { desligado: string }> {
  const fonte = fonteDeColeta();
  if (!fonte) return { desligado: motivoRadarDesligado() ?? "Radar desligado." };
  const fim = Date.now() + PRAZO_TOTAL_MS;
  const comMidiaComparativa = midiaComparativaLigada() && configuracaoMidiaComparativaPronta();
  if (midiaComparativaLigada() && !comMidiaComparativa) console.warn("[radar] mídia comparativa sem R2/tetos válidos: coleta mantém caminho anterior");
  return coletarRadar({
    fonte,
    repositorio: repositorioRadar(),
    nicho: op.nicho,
    prazoMs: 150_000,
    ...(comMidiaComparativa ? { midiaComparativa: { reaproveitarIds: idsParaReaproveitar(), guardar: guardarMidiaComparativaCron } } : {}),
    depoisDoNicho: async (nicho) => {
      const r = await analisarViraisPendentes({ nicho: (nicho as Nicho | null) ?? null, limite: 30, prazo: fim - 20_000 });
      return { analisados: r.analisados, custo_usd: r.custo_usd };
    },
  });
}
