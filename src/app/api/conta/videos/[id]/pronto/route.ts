import { privateError, privateJson, requireAppOrigin } from "@/lib/auth/http";
import { requireConta } from "@/lib/auth/scope";
import { videoPronto } from "@/lib/video";
import { comCreditos } from "@/lib/creditos";
import { marcarCusto } from "@/lib/llm/medidor";
import { exigirVideo } from "@/lib/video/ligado";

export const runtime = "nodejs";
// A resposta sai logo; o áudio, a transcrição (até 10 min de vídeo) e a edição automática rodam depois (after).
export const maxDuration = 300;

type VideoRouteContext = { params: Promise<{ id: string }> };

/** As partes chegaram: junta o arquivo no R2 e começa o preparo. -> { video } com estado "transcrevendo". */
export async function POST(request: Request, ctx: VideoRouteContext) {
  try {
    exigirVideo();
    requireAppOrigin(request);
    const scope = await requireConta();
    marcarCusto({ workspaceId: scope.workspaceId, rota: "conta/videos/[id]/pronto" });
    const { id } = await ctx.params;
    // Créditos do piloto (Rodada 11): o vídeo debita uma vez (referência do vídeo; chamar de novo não cobra de novo).
    // Falha aqui estorna; falha no preparo em segundo plano estorna no serviço (falhar).
    return privateJson({ video: await comCreditos(scope, "video", () => videoPronto(scope, id), { referencia: `video:${id}` }) });
  } catch (error) { return privateError(error); }
}
