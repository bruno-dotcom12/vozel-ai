import { privateBody, privateError, privateJson, requireAppOrigin } from "@/lib/auth/http";
import { requireConta } from "@/lib/auth/scope";
import { edicaoVideoSchema, lerEdicaoVideo, salvarEdicaoVideo } from "@/lib/video";
import { marcarCusto } from "@/lib/llm/medidor";
import { exigirVideo } from "@/lib/video/ligado";

export const runtime = "nodejs";

type VideoRouteContext = { params: Promise<{ id: string }> };

/** Edição atual, transcrição, duração final e aviso de duração. */
export async function GET(_request: Request, ctx: VideoRouteContext) {
  try {
    exigirVideo();
    const scope = await requireConta();
    marcarCusto({ workspaceId: scope.workspaceId, rota: "conta/videos/[id]/edicao" });
    const { id } = await ctx.params;
    return privateJson(await lerEdicaoVideo(scope, id));
  } catch (error) { return privateError(error); }
}

/** Grava a edição do founder (EdicaoVideo inteira, com a versao que ele abriu). Versão antiga: 409 versao_antiga. */
export async function PUT(request: Request, ctx: VideoRouteContext) {
  try {
    exigirVideo();
    requireAppOrigin(request);
    const scope = await requireConta();
    marcarCusto({ workspaceId: scope.workspaceId, rota: "conta/videos/[id]/edicao" });
    const { id } = await ctx.params;
    const parsed = edicaoVideoSchema.safeParse(await privateBody(request, 200_000));
    if (!parsed.success) return privateJson({ codigo: "edicao_invalida", erro: parsed.error.issues[0]?.message ?? "Edição inválida." }, 400);
    return privateJson(await salvarEdicaoVideo(scope, id, parsed.data));
  } catch (error) { return privateError(error); }
}
