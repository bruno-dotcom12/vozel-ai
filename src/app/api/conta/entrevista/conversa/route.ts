import { privateBody, privateError, privateJson, requireAppOrigin } from "@/lib/auth/http";
import { requireConta } from "@/lib/auth/scope";
import { conversaLigada, responderConversa } from "@/lib/entrevista/conversa";
import { conversaPedidoSchema } from "@/lib/video/contrato";
import { reserveConversaFrequency } from "@/lib/workspace/frequency";
import { marcarCusto } from "@/lib/llm/medidor";

export const runtime = "nodejs";
// A próxima pergunta é uma chamada curta ao Haiku (~2 s); com áudio, espera a transcrição que começou no envio.
// A extração para a memória roda depois da resposta (after).
export const maxDuration = 60;

/**
 * Entrevista em conversa: { entrevista_id, pergunta: {texto, tipo?, id?}, resposta: {texto} | {gravacao_id} |
 * {pular: true} } -> { proxima: {tipo, pergunta, tema?}, medidor, material, resposta_transcrita? }.
 * O áudio sobe antes por /api/conta/gravacoes (fonte=entrevista, alimentar_memoria=false).
 * Desligada por padrão (ENTREVISTA_CONVERSA): 501, e a tela fica nas perguntas da semana.
 */
export async function POST(request: Request) {
  try {
    if (!conversaLigada()) return privateJson({ codigo: "conversa_desligada", erro: "A entrevista em conversa ainda não está disponível." }, 501);
    requireAppOrigin(request);
    const scope = await requireConta();
    marcarCusto({ workspaceId: scope.workspaceId, rota: "conta/entrevista/conversa" });
    const parsed = conversaPedidoSchema.safeParse(await privateBody(request, 20_000));
    if (!parsed.success) return privateJson({ codigo: "invalid_answer", erro: "Resposta inválida." }, 400);
    // Limite próprio (60 por hora), separado do "provider" da pauta.
    await reserveConversaFrequency(scope);
    return privateJson(await responderConversa(scope, parsed.data));
  } catch (error) { return privateError(error); }
}
