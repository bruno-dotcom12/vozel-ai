import { privateError } from "@/lib/auth/http";
import { requireConta } from "@/lib/auth/scope";
import { linkDoArquivoMidia } from "@/lib/midias";
import { marcarCusto } from "@/lib/llm/medidor";

export const runtime = "nodejs";

type ArquivoRouteContext = { params: Promise<{ id: string }> };

/** Redireciona para o link assinado (10 min) do arquivo de uma mídia do dono: o editor usa como src da foto. */
export async function GET(_request: Request, ctx: ArquivoRouteContext) {
  try {
    const scope = await requireConta();
    marcarCusto({ workspaceId: scope.workspaceId, rota: "conta/midias/[id]/arquivo" });
    const { id } = await ctx.params;
    const url = await linkDoArquivoMidia(scope, id);
    return new Response(null, { status: 302, headers: { location: url, "cache-control": "private, max-age=300" } });
  } catch (error) { return privateError(error); }
}
