import { privateError, privateJson } from "@/lib/auth/http";
import { requireConta } from "@/lib/auth/scope";
import { lerMetricasPublicadas } from "@/lib/publicacao/metricas";
import { marcarCusto } from "@/lib/llm/medidor";

export const runtime = "nodejs";

/**
 * Números de cada publicação publicada pela Zernio, na leitura mais madura (Rodada 8, para o placar): { metricas:
 * MetricaPublicada[] } com skip_rate, tempo_assistido_s, tempo_total_assistido_s, reposts, retencao_aprox e parcial
 * (leitura de 24 h do Instagram, que ainda pode mudar).
 */
export async function GET() {
  try {
    const scope = await requireConta();
    marcarCusto({ workspaceId: scope.workspaceId, rota: "conta/publicacoes/metricas" });
    return privateJson({ metricas: await lerMetricasPublicadas(scope) });
  } catch (error) { return privateError(error); }
}
