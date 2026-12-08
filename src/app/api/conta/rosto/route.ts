import { z } from "zod";
import { privateBody, privateError, privateJson, requireAppOrigin } from "@/lib/auth/http";
import { requireConta } from "@/lib/auth/scope";
import { consentirRosto, estadoDoRosto, revogarRosto } from "@/lib/rosto";
import { marcarCusto } from "@/lib/llm/medidor";

export const runtime = "nodejs";

const consentimentoSchema = z.object({ versao: z.string().trim().min(1).max(40) }).strict();

/** Fotos novas do founder com IA: consentimento, referências, limites e as fotos criadas (a tela consulta enquanto gera). */
export async function GET() {
  try {
    const scope = await requireConta();
    marcarCusto({ workspaceId: scope.workspaceId, rota: "conta/rosto" });
    return privateJson(await estadoDoRosto(scope));
  } catch (error) { return privateError(error); }
}

/** Dá o consentimento: { versao } do texto que a tela mostrou (VERSAO_CONSENTIMENTO) → { consentimento }. */
export async function POST(request: Request) {
  try {
    requireAppOrigin(request);
    const scope = await requireConta();
    marcarCusto({ workspaceId: scope.workspaceId, rota: "conta/rosto" });
    const parsed = consentimentoSchema.safeParse(await privateBody(request, 500));
    if (!parsed.success) return privateJson({ codigo: "invalid_body", erro: "Dados inválidos." }, 400);
    return privateJson({ consentimento: await consentirRosto(scope, parsed.data.versao) });
  } catch (error) { return privateError(error); }
}

/** Revoga: para de gerar, apaga as fotos criadas não aprovadas e limpa as referências guardadas → { ok, apagadas }. */
export async function DELETE(request: Request) {
  try {
    requireAppOrigin(request);
    const scope = await requireConta();
    marcarCusto({ workspaceId: scope.workspaceId, rota: "conta/rosto" });
    return privateJson(await revogarRosto(scope));
  } catch (error) { return privateError(error); }
}
