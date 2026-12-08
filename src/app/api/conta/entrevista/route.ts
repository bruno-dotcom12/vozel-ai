import { z } from "zod";
import { privateBody, privateError, privateJson, requireAppOrigin } from "@/lib/auth/http";
import { requireConta } from "@/lib/auth/scope";
import { entrevistaDaSemana, responderEntrevista } from "@/lib/entrevista";
import { marcarCusto } from "@/lib/llm/medidor";

export const runtime = "nodejs";
// Gerar as perguntas é uma chamada curta ao Haiku; a extração da memória de uma resposta em texto roda depois (after).
export const maxDuration = 60;

const base = { entrevista_id: z.uuid(), pergunta_id: z.string().regex(/^[a-z0-9-]{1,40}$/) };
const postSchema = z.union([
  z.object({ ...base, texto: z.string().trim().min(3).max(6000) }).strict(),
  z.object({ ...base, gravacao_id: z.uuid() }).strict(),
]);

/** Entrevista da semana atual. Na primeira visita da semana, as perguntas são geradas e gravadas. */
export async function GET() {
  try {
    const scope = await requireConta();
    marcarCusto({ workspaceId: scope.workspaceId, rota: "conta/entrevista" });
    return privateJson({ entrevista: await entrevistaDaSemana(scope) });
  } catch (error) { return privateError(error); }
}

/**
 * Responde uma pergunta: { entrevista_id, pergunta_id, gravacao_id } (áudio já transcrito por /api/conta/gravacoes)
 * ou { entrevista_id, pergunta_id, texto }. Com todas respondidas, a entrevista fica "respondida".
 */
export async function POST(request: Request) {
  try {
    requireAppOrigin(request);
    const scope = await requireConta();
    marcarCusto({ workspaceId: scope.workspaceId, rota: "conta/entrevista" });
    const parsed = postSchema.safeParse(await privateBody(request, 20_000));
    if (!parsed.success) return privateJson({ codigo: "invalid_answer", erro: "Resposta inválida." }, 400);
    const b = parsed.data;
    const entrevista = await responderEntrevista(scope, "texto" in b
      ? { entrevista_id: b.entrevista_id, pergunta_id: b.pergunta_id, tipo: "texto", texto: b.texto }
      : { entrevista_id: b.entrevista_id, pergunta_id: b.pergunta_id, tipo: "gravacao", gravacao_id: b.gravacao_id });
    return privateJson({ entrevista });
  } catch (error) { return privateError(error); }
}
