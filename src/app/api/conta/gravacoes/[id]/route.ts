import { privateError, privateJson } from "@/lib/auth/http";
import { requireConta } from "@/lib/auth/scope";
import { situacaoDaGravacao } from "@/lib/gravacoes";
import { marcarCusto } from "@/lib/llm/medidor";

export const runtime = "nodejs";

type GravacaoRouteContext = { params: Promise<{ id: string }> };

/**
 * Situação de uma gravação do dono ("pendente", "transcrita" ou "erro" com código), para a tela acompanhar
 * enquanto o servidor transcreve. Consultada a cada 1 a 2 s; sem caminho do áudio.
 */
export async function GET(_request: Request, ctx: GravacaoRouteContext) {
  try {
    const scope = await requireConta();
    marcarCusto({ workspaceId: scope.workspaceId, rota: "conta/gravacoes/[id]" });
    const { id } = await ctx.params;
    return privateJson({ gravacao: await situacaoDaGravacao(scope, id) });
  } catch (error) { return privateError(error); }
}
