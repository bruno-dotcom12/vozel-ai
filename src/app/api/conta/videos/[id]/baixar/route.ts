import { privateError } from "@/lib/auth/http";
import { requireConta } from "@/lib/auth/scope";
import { linkParaBaixarVideo } from "@/lib/video";
import { marcarCusto } from "@/lib/llm/medidor";
import { exigirVideo } from "@/lib/video/ligado";

export const runtime = "nodejs";

type VideoRouteContext = { params: Promise<{ id: string }> };

/** Baixar MP4: 302 para o link assinado (10 min) com o nome "<arquivo>-vozel.mp4". 404 antes do render. */
export async function GET(_request: Request, ctx: VideoRouteContext) {
  try {
    exigirVideo();
    const scope = await requireConta();
    marcarCusto({ workspaceId: scope.workspaceId, rota: "conta/videos/[id]/baixar" });
    const { id } = await ctx.params;
    const url = await linkParaBaixarVideo(scope, id);
    return new Response(null, { status: 302, headers: { location: url, "cache-control": "private, no-store, max-age=0" } });
  } catch (error) { return privateError(error); }
}
