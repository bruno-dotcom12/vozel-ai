import { privateBody, privateError, privateJson, requireAppOrigin } from "@/lib/auth/http";
import { requireConta } from "@/lib/auth/scope";
import { envioPedidoSchema, iniciarEnvioVideo } from "@/lib/video";
import { marcarCusto } from "@/lib/llm/medidor";
import { exigirVideo } from "@/lib/video/ligado";

export const runtime = "nodejs";

/**
 * Começa o envio de um vídeo da galeria: { nome, bytes, tipo, duracao_s?, largura?, altura?, roteiro_id?, post_id? }
 * -> { video, envio }. A tela faz PUT de cada parte de 10 MB direto no R2 (envio.partes[].url) e depois chama
 * POST /api/conta/videos/{id}/pronto. O arquivo não passa pela Vercel.
 */
export async function POST(request: Request) {
  try {
    exigirVideo();
    requireAppOrigin(request);
    const scope = await requireConta();
    marcarCusto({ workspaceId: scope.workspaceId, rota: "conta/videos/envio" });
    const parsed = envioPedidoSchema.safeParse(await privateBody(request, 2_000));
    if (!parsed.success) return privateJson({ codigo: "invalid_body", erro: parsed.error.issues[0]?.message ?? "Dados do vídeo inválidos." }, 400);
    return privateJson(await iniciarEnvioVideo(scope, parsed.data));
  } catch (error) { return privateError(error); }
}
