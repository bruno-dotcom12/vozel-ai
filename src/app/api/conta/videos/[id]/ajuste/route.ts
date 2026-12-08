import { privateBody, privateError, privateJson, requireAppOrigin } from "@/lib/auth/http";
import { requireConta } from "@/lib/auth/scope";
import { marcarCusto } from "@/lib/llm/medidor";
import { ajustarVideo, ajustePedidoSchema } from "@/lib/video";
import { reserveVideoAjusteFrequency } from "@/lib/workspace/frequency";
import { exigirVideo } from "@/lib/video/ligado";

export const runtime = "nodejs";
// Uma chamada curta ao Haiku (e, por voz, a espera da transcrição do pedido).
export const maxDuration = 60;

type VideoRouteContext = { params: Promise<{ id: string }> };

/**
 * "Pedir ajuste" do vídeo por voz ou texto: { texto } ou { gravacao_id }, com { versao? , edicao? } ->
 * { operacoes, resumo, edicao (proposta, NÃO salva), pergunta?, nao_da?, pedido_transcrito?, aviso? }. A tela aplica
 * na prévia, mostra o resumo com Desfazer e salva pelo PUT /edicao. Limite próprio: 60 pedidos por hora por conta.
 */
export async function POST(request: Request, ctx: VideoRouteContext) {
  try {
    exigirVideo();
    requireAppOrigin(request);
    const scope = await requireConta();
    marcarCusto({ workspaceId: scope.workspaceId, rota: "conta/videos/[id]/ajuste", tarefa: "video_ajuste" });
    const { id } = await ctx.params;
    const parsed = ajustePedidoSchema.safeParse(await privateBody(request, 250_000));
    if (!parsed.success) return privateJson({ codigo: "invalid_body", erro: parsed.error.issues[0]?.message ?? "Pedido inválido." }, 400);
    await reserveVideoAjusteFrequency(scope);
    return privateJson(await ajustarVideo(scope, id, parsed.data));
  } catch (error) { return privateError(error); }
}
