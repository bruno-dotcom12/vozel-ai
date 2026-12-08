import { z } from "zod";
import { privateBody, privateError, privateJson, requireAppOrigin } from "@/lib/auth/http";
import { requireConta } from "@/lib/auth/scope";
import { apagarRegra, editarRegra } from "@/lib/aprendizado";
import { marcarCusto } from "@/lib/llm/medidor";

export const runtime = "nodejs";

const patchSchema = z.object({ ativa: z.boolean() }).strict();

type RegraRouteContext = { params: Promise<{ id: string }> };

/** Liga ou desliga uma regra (desligada não entra no motor). */
export async function PATCH(request: Request, ctx: RegraRouteContext) {
  try {
    requireAppOrigin(request);
    const scope = await requireConta();
    marcarCusto({ workspaceId: scope.workspaceId, rota: "conta/regras/[id]" });
    const { id } = await ctx.params;
    const parsed = patchSchema.safeParse(await privateBody(request, 1_000));
    if (!parsed.success) return privateJson({ codigo: "invalid_rule", erro: "Alteração inválida." }, 400);
    return privateJson({ regra: await editarRegra(scope, id, parsed.data.ativa) });
  } catch (error) { return privateError(error); }
}

/** Apaga de vez uma regra. */
export async function DELETE(request: Request, ctx: RegraRouteContext) {
  try {
    requireAppOrigin(request);
    const scope = await requireConta();
    marcarCusto({ workspaceId: scope.workspaceId, rota: "conta/regras/[id]" });
    const { id } = await ctx.params;
    await apagarRegra(scope, id);
    return privateJson({ ok: true });
  } catch (error) { return privateError(error); }
}
