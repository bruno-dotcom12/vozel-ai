import { z } from "zod";
import { privateBody, privateError, privateJson, requireAppOrigin } from "@/lib/auth/http";
import { requireConta } from "@/lib/auth/scope";
import { lerEmailSemanal, salvarEmailSemanal } from "@/lib/semanal";
import { marcarCusto } from "@/lib/llm/medidor";

export const runtime = "nodejs";

const patchSchema = z.object({ ligado: z.boolean().optional(), hora: z.number().int().min(0).max(23).optional() }).strict()
  .refine((d) => d.ligado !== undefined || d.hora !== undefined);

/** Receber a pauta no domingo: { ligado, hora (0-23, Brasília), disponivel, motivo? }. Sem escolha: ligado às 9h. */
export async function GET() {
  try {
    return privateJson(await lerEmailSemanal(await requireConta()));
  } catch (error) { return privateError(error); }
}

/** { ligado?, hora? } -> o mesmo formato do GET. Ligar de novo tira o descadastro. */
export async function PATCH(request: Request) {
  try {
    requireAppOrigin(request);
    const scope = await requireConta();
    marcarCusto({ workspaceId: scope.workspaceId, rota: "conta/email-semanal" });
    const parsed = patchSchema.safeParse(await privateBody(request, 200));
    if (!parsed.success) return privateJson({ codigo: "invalid_setting", erro: "Escolha ligado ou desligado e uma hora de 0 a 23." }, 400);
    return privateJson(await salvarEmailSemanal(scope, parsed.data));
  } catch (error) { return privateError(error); }
}
