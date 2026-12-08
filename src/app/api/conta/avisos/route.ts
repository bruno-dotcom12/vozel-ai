import { z } from "zod";
import { privateBody, privateError, privateJson, requireAppOrigin } from "@/lib/auth/http";
import { requireConta } from "@/lib/auth/scope";
import { lerAvisos, salvarAvisos } from "@/lib/alertas/conta";
import { marcarCusto } from "@/lib/llm/medidor";

export const runtime = "nodejs";

const patchSchema = z.object({
  reuniao: z.boolean().optional(),
  primeira_hora: z.boolean().optional(),
  linkedin_comentarios: z.boolean().optional(),
  perfis_alvo: z.boolean().optional(),
}).strict().refine((d) => Object.values(d).some((v) => v !== undefined));

/** Os avisos por e-mail da conta: { reuniao, primeira_hora, linkedin_comentarios, perfis_alvo, disponivel, motivo? }. Sem escolha: todos ligados. */
export async function GET() {
  try {
    return privateJson(await lerAvisos(await requireConta()));
  } catch (error) { return privateError(error); }
}

/** Liga ou desliga um ou mais avisos -> o mesmo formato do GET. */
export async function PATCH(request: Request) {
  try {
    requireAppOrigin(request);
    const scope = await requireConta();
    marcarCusto({ workspaceId: scope.workspaceId, rota: "conta/avisos" });
    const parsed = patchSchema.safeParse(await privateBody(request, 300));
    if (!parsed.success) return privateJson({ codigo: "invalid_setting", erro: "Escolha ligado ou desligado para cada aviso." }, 400);
    return privateJson(await salvarAvisos(scope, parsed.data));
  } catch (error) { return privateError(error); }
}
