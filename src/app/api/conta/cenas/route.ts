import { privateError, privateJson } from "@/lib/auth/http";
import { requireConta } from "@/lib/auth/scope";
import { idPostSchema, listarCenas } from "@/lib/editor/cenas";
import { marcarCusto } from "@/lib/llm/medidor";

export const runtime = "nodejs";

/** Cenas salvas de uma análise: { cenas: [{ post_id, versao, laminas }] } (o ZIP e o cartão usam). */
export async function GET(request: Request) {
  try {
    const scope = await requireConta();
    marcarCusto({ workspaceId: scope.workspaceId, rota: "conta/cenas" });
    const analise = new URL(request.url).searchParams.get("analise_id");
    if (!analise || !idPostSchema.safeParse(analise).success) return privateJson({ codigo: "invalid_scene", erro: "Informe analise_id." }, 400);
    return privateJson({ cenas: await listarCenas(scope, analise) });
  } catch (error) { return privateError(error); }
}
