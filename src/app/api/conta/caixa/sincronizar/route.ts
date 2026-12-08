import { after } from "next/server";
import { privateJson, requireAppOrigin } from "@/lib/auth/http";
import { requireConta } from "@/lib/auth/scope";
import { classificarDaCaixa, sincronizarCaixa } from "@/lib/caixa";
import { erroDePublicacao } from "@/lib/publicacao/http";
import { marcarCusto } from "@/lib/llm/medidor";
import { comoServidor } from "@/lib/workspace/servidor";

export const runtime = "nodejs";
export const maxDuration = 120;

/** Uma leitura por workspace a cada 60 s nesta instância (a Zernio guarda a caixa por 10 min de qualquer jeito). */
const ULTIMA = new Map<string, number>();
const INTERVALO_MS = 60_000;
/** Classificadas logo depois da leitura; o resto o cron classifica (limite de custo por pedido). */
const CLASSIFICAR_AGORA = 10;

/**
 * Lê a caixa na Zernio (histórico e o que o webhook perdeu): { lidas, novas }. As novas são classificadas depois de
 * responder. Chamada de novo antes de 60 s: { lidas: 0, novas: 0, espera: true }.
 */
export async function POST(request: Request) {
  try {
    requireAppOrigin(request);
    const scope = await requireConta();
    marcarCusto({ workspaceId: scope.workspaceId, rota: "conta/caixa/sincronizar" });
    const antes = ULTIMA.get(scope.workspaceId) ?? 0;
    if (Date.now() - antes < INTERVALO_MS) return privateJson({ lidas: 0, novas: 0, espera: true });
    ULTIMA.set(scope.workspaceId, Date.now());
    const r = await sincronizarCaixa(scope);
    const novas = r.novas.slice(0, CLASSIFICAR_AGORA);
    if (novas.length) {
      after(() => comoServidor(scope, async () => {
        for (const id of novas) await classificarDaCaixa(scope, id);
      }));
    }
    return privateJson({ lidas: r.lidas, novas: r.novas.length });
  } catch (error) { return erroDePublicacao(error); }
}
