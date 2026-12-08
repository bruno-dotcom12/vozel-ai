import { privateError, privateJson } from "@/lib/auth/http";
import { requireConta } from "@/lib/auth/scope";
import { marcarCusto } from "@/lib/llm/medidor";
import { exigirVideo } from "@/lib/video/ligado";
import { revisaoDoVideo } from "@/lib/video/revisao-servico";
import { WorkspaceError } from "@/lib/workspace/drafts";

export const runtime = "nodejs";

type RevisaoRouteContext = { params: Promise<{ id: string }> };

/**
 * Revisão do vídeo gravado (tela "O que melhorar"): o que medir no código e o que regravar pela IA. A primeira consulta
 * depois da transcrição começa a análise; enquanto "analisando", a tela consulta de novo. 404 = sem revisão.
 */
export async function GET(_request: Request, ctx: RevisaoRouteContext) {
  try {
    exigirVideo();
    const scope = await requireConta();
    marcarCusto({ workspaceId: scope.workspaceId, rota: "conta/videos/[id]/revisao" });
    const { id } = await ctx.params;
    const revisao = await revisaoDoVideo(scope, id);
    if (!revisao) throw new WorkspaceError(404, "not_found", "Sem revisão para este vídeo.");
    return privateJson({ revisao });
  } catch (error) { return privateError(error); }
}
