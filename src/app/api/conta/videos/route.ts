import { privateError, privateJson } from "@/lib/auth/http";
import { requireConta } from "@/lib/auth/scope";
import { listarClipesDoNegocio, listarVideos } from "@/lib/video";
import { marcarCusto } from "@/lib/llm/medidor";
import { exigirVideo } from "@/lib/video/ligado";

export const runtime = "nodejs";

/**
 * Vídeos da conta, mais novos primeiro (até 50), sem transcrição nem edição. Os clipes do negócio ficam de fora;
 * `?finalidade=clipe` lista só eles (até 8).
 */
export async function GET(request?: Request) {
  try {
    exigirVideo();
    const scope = await requireConta();
    marcarCusto({ workspaceId: scope.workspaceId, rota: "conta/videos" });
    const clipes = new URL(request?.url ?? "https://app.invalid/").searchParams.get("finalidade") === "clipe";
    return privateJson({ videos: clipes ? await listarClipesDoNegocio(scope) : await listarVideos(scope) });
  } catch (error) { return privateError(error); }
}
