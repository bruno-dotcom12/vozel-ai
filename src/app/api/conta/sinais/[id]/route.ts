import { z } from "zod";
import { privateError, privateJson, requireAppOrigin } from "@/lib/auth/http";
import { requireConta } from "@/lib/auth/scope";
import { apagarSinal } from "@/lib/resultados/sinais";
import { marcarCusto } from "@/lib/llm/medidor";

export const runtime = "nodejs";

type Contexto = { params: Promise<{ id: string }> };

/** Apaga um sinal registrado por engano: { ok: true }, ou 404 se não é da conta. */
export async function DELETE(request: Request, ctx: Contexto) {
  try {
    requireAppOrigin(request);
    const scope = await requireConta();
    marcarCusto({ workspaceId: scope.workspaceId, rota: "conta/sinais/[id]" });
    const id = z.uuid().safeParse((await ctx.params).id);
    if (!id.success) return privateJson({ codigo: "not_found", erro: "Registro não encontrado." }, 404);
    if (!(await apagarSinal(scope, id.data))) return privateJson({ codigo: "not_found", erro: "Registro não encontrado." }, 404);
    return privateJson({ ok: true });
  } catch (error) { return privateError(error); }
}
