import { z } from "zod";
import { privateBody, privateError, privateJson, requireAppOrigin } from "@/lib/auth/http";
import { requireConta } from "@/lib/auth/scope";
import { maisPerguntasEntrevista } from "@/lib/entrevista";
import { marcarCusto } from "@/lib/llm/medidor";

export const runtime = "nodejs";
// Uma chamada curta ao Haiku para as perguntas novas.
export const maxDuration = 60;

const postSchema = z.object({ entrevista_id: z.uuid() }).strict();

/**
 * Mais 3 perguntas na entrevista da semana, sem repetir as que já foram feitas; a entrevista volta a "aberta".
 * Até 3 pedidos por dia (429 com codigo "limite_perguntas"). Resposta no formato do GET: { entrevista }.
 */
export async function POST(request: Request) {
  try {
    requireAppOrigin(request);
    const scope = await requireConta();
    marcarCusto({ workspaceId: scope.workspaceId, rota: "conta/entrevista/mais" });
    const parsed = postSchema.safeParse(await privateBody(request, 1_000));
    if (!parsed.success) return privateJson({ codigo: "invalid_interview", erro: "Entrevista inválida." }, 400);
    return privateJson({ entrevista: await maisPerguntasEntrevista(scope, parsed.data.entrevista_id) });
  } catch (error) { return privateError(error); }
}
