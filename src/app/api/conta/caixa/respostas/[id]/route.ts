import { privateJson, requireAppOrigin } from "@/lib/auth/http";
import { requireConta } from "@/lib/auth/scope";
import { desfazerResposta } from "@/lib/caixa";
import { erroDePublicacao } from "@/lib/publicacao/http";
import { marcarCusto } from "@/lib/llm/medidor";

export const runtime = "nodejs";

type RespostaRouteContext = { params: Promise<{ id: string }> };

/**
 * Desfaz a resposta: agendada vira cancelada (nada saiu); comentário enviado é apagado na rede (desfeita). 409
 * dm_nao_apaga (o Instagram não apaga DM pela API), enviando, nao_enviada. -> { resposta }.
 */
export async function DELETE(request: Request, ctx: RespostaRouteContext) {
  try {
    requireAppOrigin(request);
    const scope = await requireConta();
    marcarCusto({ workspaceId: scope.workspaceId, rota: "conta/caixa/respostas/[id]" });
    const { id } = await ctx.params;
    const r = await desfazerResposta(scope, id);
    return privateJson({ resposta: { id: r.id, estado: r.estado, desfeita_em: r.desfeita_em } });
  } catch (error) { return erroDePublicacao(error); }
}
