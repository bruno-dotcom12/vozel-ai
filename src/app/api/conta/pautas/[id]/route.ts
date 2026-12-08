import { privateError, privateJson } from "@/lib/auth/http";
import { requireConta } from "@/lib/auth/scope";
import { abrirPauta } from "@/lib/pautas";
import { marcarCusto } from "@/lib/llm/medidor";

export const runtime = "nodejs";

type PautaRouteContext = { params: Promise<{ id: string }> };

/**
 * A pauta inteira para reabrir o painel: { analise, decisoes, cenas, personalizacoes }. A análise é a mesma do evento
 * final. Pauta de outra conta, ou que não terminou de gerar: 404 pauta_nao_encontrada.
 */
export async function GET(_request: Request, ctx: PautaRouteContext) {
  try {
    const scope = await requireConta();
    marcarCusto({ workspaceId: scope.workspaceId, rota: "conta/pautas/[id]" });
    const { id } = await ctx.params;
    return privateJson(await abrirPauta(scope, id));
  } catch (error) { return privateError(error); }
}
