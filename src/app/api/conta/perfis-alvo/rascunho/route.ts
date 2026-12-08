import { z } from "zod";
import { privateBody, privateError, privateJson, requireAppOrigin } from "@/lib/auth/http";
import { requireConta } from "@/lib/auth/scope";
import { rascunharComentario } from "@/lib/alertas/perfis-alvo";
import { marcarCusto } from "@/lib/llm/medidor";

export const runtime = "nodejs";
export const maxDuration = 60;

const schema = z.object({
  perfil_id: z.uuid().optional(),
  link: z.string().trim().min(1).max(500),
  texto: z.string().trim().min(1).max(3000),
  autor: z.string().trim().max(120).optional(),
}).strict();

/**
 * Rascunho de comentário para um post de perfil-alvo: { link, texto (o texto do post, colado), perfil_id?, autor? } ->
 * { comentario, rascunhos_hoje, limite_dia }. O founder publica à mão. 10 por conta por dia (429 depois).
 */
export async function POST(request: Request) {
  try {
    requireAppOrigin(request);
    const scope = await requireConta();
    marcarCusto({ workspaceId: scope.workspaceId, rota: "conta/perfis-alvo/rascunho" });
    const parsed = schema.safeParse(await privateBody(request, 8_000));
    if (!parsed.success) return privateJson({ codigo: "invalid_post", erro: "Cole o link e o texto do post do LinkedIn." }, 400);
    return privateJson(await rascunharComentario(scope, parsed.data));
  } catch (error) { return privateError(error); }
}
