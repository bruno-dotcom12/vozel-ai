import { privateBody, privateError, privateJson, requireAppOrigin } from "@/lib/auth/http";
import { requireConta } from "@/lib/auth/scope";
import { renderizarVideoDaConta, renderPedidoSchema } from "@/lib/video";
import { reserveVideoRenderFrequency } from "@/lib/workspace/frequency";
import { marcarCusto } from "@/lib/llm/medidor";
import { exigirVideo } from "@/lib/video/ligado";

export const runtime = "nodejs";
// A resposta sai logo; o ffmpeg (até 90 s de vídeo final em 1080x1920) roda depois (after).
export const maxDuration = 300;

type VideoRouteContext = { params: Promise<{ id: string }> };

/**
 * Gera o MP4 final e a capa com a edição atual. -> { video } em "renderizando"; a tela acompanha pelo GET.
 * Corpo opcional { sem_trilha?: boolean }: true = o founder prefere pôr a música no Instagram ou no TikTok (fica guardado).
 */
export async function POST(request: Request, ctx: VideoRouteContext) {
  try {
    exigirVideo();
    requireAppOrigin(request);
    const scope = await requireConta();
    marcarCusto({ workspaceId: scope.workspaceId, rota: "conta/videos/[id]/render" });
    const { id } = await ctx.params;
    const corpo = (await request.clone().text()).trim() ? await privateBody(request, 200) : {};
    const pedido = renderPedidoSchema.safeParse(corpo);
    if (!pedido.success) return privateJson({ codigo: "invalid_body", erro: "Dados inválidos." }, 400);
    await reserveVideoRenderFrequency(scope);
    return privateJson({ video: await renderizarVideoDaConta(scope, id, pedido.data) });
  } catch (error) { return privateError(error); }
}
