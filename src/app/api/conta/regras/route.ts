import { privateError, privateJson } from "@/lib/auth/http";
import { requireConta } from "@/lib/auth/scope";
import { listarRegras } from "@/lib/aprendizado";
import { marcarCusto } from "@/lib/llm/medidor";

export const runtime = "nodejs";

/** O que o vozel.ai aprendeu com as recusas e edições do founder, as mais confirmadas primeiro. */
export async function GET() {
  try {
    const scope = await requireConta();
    marcarCusto({ workspaceId: scope.workspaceId, rota: "conta/regras" });
    return privateJson({ regras: await listarRegras(scope) });
  } catch (error) { return privateError(error); }
}
