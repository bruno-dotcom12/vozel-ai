import { privateError, privateJson, requireAppOrigin } from "@/lib/auth/http";
import { requireConta } from "@/lib/auth/scope";
import { apagarVideo, detalheDoVideo } from "@/lib/video";
import { marcarCusto } from "@/lib/llm/medidor";
import { exigirVideo } from "@/lib/video/ligado";

export const runtime = "nodejs";

type VideoRouteContext = { params: Promise<{ id: string }> };

/** Vídeo com links assinados (prévia e MP4), edição e transcrição. A tela acompanha o estado por aqui. */
export async function GET(_request: Request, ctx: VideoRouteContext) {
  try {
    exigirVideo();
    const scope = await requireConta();
    marcarCusto({ workspaceId: scope.workspaceId, rota: "conta/videos/[id]" });
    const { id } = await ctx.params;
    return privateJson(await detalheDoVideo(scope, id));
  } catch (error) { return privateError(error); }
}

/** Cancela o envio ou apaga o vídeo, com os arquivos. */
export async function DELETE(request: Request, ctx: VideoRouteContext) {
  try {
    exigirVideo();
    requireAppOrigin(request);
    const scope = await requireConta();
    marcarCusto({ workspaceId: scope.workspaceId, rota: "conta/videos/[id]" });
    const { id } = await ctx.params;
    await apagarVideo(scope, id);
    return privateJson({ ok: true });
  } catch (error) { return privateError(error); }
}
