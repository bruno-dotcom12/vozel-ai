import { z } from "zod";
import { privateBody, privateError, privateJson, requireAppOrigin } from "@/lib/auth/http";
import { requireConta } from "@/lib/auth/scope";
import { apagarRosto, decidirRosto } from "@/lib/rosto";
import { marcarCusto } from "@/lib/llm/medidor";

export const runtime = "nodejs";
// Aprovar dispara a análise da foto (visão) em segundo plano, para ela entrar na biblioteca.
export const maxDuration = 60;

type GeradaRouteContext = { params: Promise<{ id: string }> };

const decisaoSchema = z.object({ decisao: z.enum(["aprovada", "recusada"]) }).strict();

/** O founder decide: { decisao: "aprovada" | "recusada" } → { gerada }. Aprovada vira foto da biblioteca. */
export async function PATCH(request: Request, ctx: GeradaRouteContext) {
  try {
    requireAppOrigin(request);
    const scope = await requireConta();
    marcarCusto({ workspaceId: scope.workspaceId, rota: "conta/rosto/geradas/[id]" });
    const { id } = await ctx.params;
    const parsed = decisaoSchema.safeParse(await privateBody(request, 500));
    if (!parsed.success) return privateJson({ codigo: "invalid_body", erro: "Decisão inválida." }, 400);
    return privateJson({ gerada: await decidirRosto(scope, id, parsed.data.decisao) });
  } catch (error) { return privateError(error); }
}

/** Apaga a foto criada (e da biblioteca, se estava aprovada). */
export async function DELETE(request: Request, ctx: GeradaRouteContext) {
  try {
    requireAppOrigin(request);
    const scope = await requireConta();
    marcarCusto({ workspaceId: scope.workspaceId, rota: "conta/rosto/geradas/[id]" });
    const { id } = await ctx.params;
    await apagarRosto(scope, id);
    return privateJson({ ok: true });
  } catch (error) { return privateError(error); }
}
