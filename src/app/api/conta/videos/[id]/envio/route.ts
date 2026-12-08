import { privateError, privateJson } from "@/lib/auth/http";
import { requireConta } from "@/lib/auth/scope";
import { retomarEnvioVideo } from "@/lib/video";
import { marcarCusto } from "@/lib/llm/medidor";
import { exigirVideo } from "@/lib/video/ligado";

export const runtime = "nodejs";

type VideoRouteContext = { params: Promise<{ id: string }> };

/** Retomar o envio: links novos só das partes que o R2 ainda não recebeu. */
export async function GET(_request: Request, ctx: VideoRouteContext) {
  try {
    exigirVideo();
    const scope = await requireConta();
    marcarCusto({ workspaceId: scope.workspaceId, rota: "conta/videos/[id]/envio" });
    const { id } = await ctx.params;
    return privateJson(await retomarEnvioVideo(scope, id));
  } catch (error) { return privateError(error); }
}
