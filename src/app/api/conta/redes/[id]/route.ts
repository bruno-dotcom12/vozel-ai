import { privateJson, requireAppOrigin } from "@/lib/auth/http";
import { requireConta } from "@/lib/auth/scope";
import { desconectarRede } from "@/lib/publicacao";
import { erroDePublicacao } from "@/lib/publicacao/http";
import { marcarCusto } from "@/lib/llm/medidor";

export const runtime = "nodejs";

type RedeRouteContext = { params: Promise<{ id: string }> };

/** Desconecta a conta da rede (aqui e na Zernio): { ok: true }. */
export async function DELETE(request: Request, ctx: RedeRouteContext) {
  try {
    requireAppOrigin(request);
    const scope = await requireConta();
    marcarCusto({ workspaceId: scope.workspaceId, rota: "conta/redes/[id]" });
    const { id } = await ctx.params;
    await desconectarRede(scope, id);
    return privateJson({ ok: true });
  } catch (error) { return erroDePublicacao(error); }
}
