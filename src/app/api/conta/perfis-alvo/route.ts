import { z } from "zod";
import { privateBody, privateError, privateJson, requireAppOrigin } from "@/lib/auth/http";
import { requireConta } from "@/lib/auth/scope";
import { apagarPerfilAlvo, listarPerfisAlvo, salvarPerfilAlvo } from "@/lib/alertas/perfis-alvo";
import { marcarCusto } from "@/lib/llm/medidor";

export const runtime = "nodejs";

const salvarSchema = z.object({
  nome: z.string().trim().min(1).max(120),
  url: z.string().trim().min(1).max(300),
  motivo: z.string().trim().max(200).optional(),
  ativo: z.boolean().optional(),
}).strict();
const apagarSchema = z.object({ id: z.uuid() }).strict();

/** Perfis-alvo do LinkedIn: { perfis, rascunhos_hoje, limite_dia }. */
export async function GET() {
  try {
    return privateJson(await listarPerfisAlvo(await requireConta()));
  } catch (error) { return privateError(error); }
}

/** { nome, url, motivo?, ativo? } -> o perfil (o mesmo link atualiza). Até 15 por conta. */
export async function POST(request: Request) {
  try {
    requireAppOrigin(request);
    const scope = await requireConta();
    marcarCusto({ workspaceId: scope.workspaceId, rota: "conta/perfis-alvo" });
    const parsed = salvarSchema.safeParse(await privateBody(request, 1_000));
    if (!parsed.success) return privateJson({ codigo: "invalid_profile", erro: "Diga o nome e o link do perfil no LinkedIn." }, 400);
    return privateJson(await salvarPerfilAlvo(scope, parsed.data));
  } catch (error) { return privateError(error); }
}

/** { id } -> { ok }. */
export async function DELETE(request: Request) {
  try {
    requireAppOrigin(request);
    const scope = await requireConta();
    const parsed = apagarSchema.safeParse(await privateBody(request, 200));
    if (!parsed.success) return privateJson({ codigo: "invalid_profile", erro: "Perfil não encontrado." }, 400);
    return privateJson(await apagarPerfilAlvo(scope, parsed.data.id));
  } catch (error) { return privateError(error); }
}
