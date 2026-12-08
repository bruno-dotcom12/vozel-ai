import { privateBody, privateError, privateJson, requireAppOrigin } from "@/lib/auth/http";
import { requireConta } from "@/lib/auth/scope";
import { z } from "zod";
import { apagarDecisao, corpoDecisaoSchema, registrarDecisao } from "@/lib/aprendizado";
import { marcarCusto } from "@/lib/llm/medidor";

export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * Grava a decisão do founder sobre um post (aprovado, recusado com motivos, editado com antes e depois) ou, com
 * tipo "roteiro", sobre um roteiro de vídeo.
 * A última decisão do post vale. A regra que a recusa ou edição ensina é tirada depois da resposta.
 */
export async function POST(request: Request) {
  try {
    requireAppOrigin(request);
    const scope = await requireConta();
    marcarCusto({ workspaceId: scope.workspaceId, rota: "conta/decisoes" });
    const parsed = corpoDecisaoSchema.safeParse(await privateBody(request, 100_000));
    if (!parsed.success) return privateJson({ codigo: "invalid_decision", erro: "Decisão inválida." }, 400);
    const { id } = await registrarDecisao(scope, parsed.data);
    return privateJson({ ok: true, id }, 201);
  } catch (error) { return privateError(error); }
}

const apagarSchema = z.object({
  tipo: z.enum(["post", "roteiro"]).default("post"),
  analise_id: z.string().trim().min(1).max(80),
  post_id: z.string().trim().min(1).max(80),
}).strict();

/**
 * Desfaz a decisão do post ou do roteiro: { tipo?, analise_id, post_id } -> { ok: true, apagada }. A decisão some da
 * conta (e a evidência que deu às regras sai junto); sem decisão gravada, apagada é false e nada muda.
 */
export async function DELETE(request: Request) {
  try {
    requireAppOrigin(request);
    const scope = await requireConta();
    marcarCusto({ workspaceId: scope.workspaceId, rota: "conta/decisoes" });
    const parsed = apagarSchema.safeParse(await privateBody(request, 2_000));
    if (!parsed.success) return privateJson({ codigo: "invalid_decision", erro: "Decisão inválida." }, 400);
    return privateJson({ ok: true, apagada: await apagarDecisao(scope, parsed.data) });
  } catch (error) { return privateError(error); }
}
