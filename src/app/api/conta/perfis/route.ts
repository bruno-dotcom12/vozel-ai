import { z } from "zod";
import { privateBody, privateError, privateJson, requireAppOrigin } from "@/lib/auth/http";
import { requireConta } from "@/lib/auth/scope";
import { listarPerfis, salvarPerfil, TIPOS_PERFIL } from "@/lib/workspace/perfis";
import { marcarCusto } from "@/lib/llm/medidor";

export const runtime = "nodejs";
const putSchema = z.object({ tipo: z.enum(TIPOS_PERFIL), perfil: z.unknown() }).strict();

/** Perfis de publicação da conta (founder e empresa, o que existir). */
export async function GET() {
  try {
    const scope = await requireConta();
    marcarCusto({ workspaceId: scope.workspaceId, rota: "conta/perfis" });
    return privateJson({ perfis: await listarPerfis(scope) });
  } catch (error) { return privateError(error); }
}

/** Cria ou atualiza o perfil do tipo informado. */
export async function PUT(request: Request) {
  try {
    requireAppOrigin(request);
    const scope = await requireConta();
    marcarCusto({ workspaceId: scope.workspaceId, rota: "conta/perfis" });
    const parsed = putSchema.safeParse(await privateBody(request, 20_000));
    if (!parsed.success) return privateJson({ codigo: "invalid_profile", erro: "Perfil inválido." }, 400);
    return privateJson(await salvarPerfil(scope, parsed.data));
  } catch (error) { return privateError(error); }
}
