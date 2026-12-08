import { privateError, privateJson, requireAppOrigin } from "@/lib/auth/http";
import { requireConta } from "@/lib/auth/scope";
import { pedirAmostraDoVideo } from "@/lib/video";
import { reserveVideoRenderFrequency } from "@/lib/workspace/frequency";
import { marcarCusto } from "@/lib/llm/medidor";
import { exigirVideo } from "@/lib/video/ligado";

export const runtime = "nodejs";
// A resposta sai logo; no modo local o ffmpeg (10 s em 720x1280) roda depois (after). No VPS, a tarefa vai para a fila.
export const maxDuration = 300;

type VideoRouteContext = { params: Promise<{ id: string }> };

/**
 * Amostra de 10 s (Rodada 14B/15): os primeiros segundos com o estilo de edição (gancho, ritmo, zoom, tamanho da
 * legenda), para o founder ver antes do vídeo inteiro. -> { amostra } (pendente, pronta com url, ou erro); a tela
 * acompanha pelo GET. A mesma versão da edição não gera de novo nem gasta o limite. Divide o limite do render (15 por
 * hora), contado só quando uma amostra nova vai ao servidor: sem ação nova no livro de frequência, sem migração. VPS
 * que não sabe fazer amostra: 503 amostra_indisponivel.
 */
export async function POST(request: Request, ctx: VideoRouteContext) {
  try {
    exigirVideo();
    requireAppOrigin(request);
    const scope = await requireConta();
    marcarCusto({ workspaceId: scope.workspaceId, rota: "conta/videos/[id]/amostra" });
    const { id } = await ctx.params;
    return privateJson({ amostra: await pedirAmostraDoVideo(scope, id, { reservar: () => reserveVideoRenderFrequency(scope) }) });
  } catch (error) { return privateError(error); }
}
