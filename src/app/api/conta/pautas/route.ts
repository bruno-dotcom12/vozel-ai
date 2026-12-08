import { privateError, privateJson } from "@/lib/auth/http";
import { requireConta } from "@/lib/auth/scope";
import { listarPautas } from "@/lib/pautas";
import { marcarCusto } from "@/lib/llm/medidor";

export const runtime = "nodejs";

/**
 * Últimas pautas da conta, mais novas primeiro: { pautas: [{ id, site, nome, criado_em, posts, capa, aprovados,
 * recusados, editados }] }. ?site=<dominio> fica só com as daquele site; ?limite= vai de 1 a 50 (padrão 20).
 */
export async function GET(request: Request) {
  try {
    const scope = await requireConta();
    marcarCusto({ workspaceId: scope.workspaceId, rota: "conta/pautas" });
    const q = new URL(request.url).searchParams;
    const limite = Number(q.get("limite") ?? 20);
    return privateJson({ pautas: await listarPautas(scope, { limite: Number.isFinite(limite) ? limite : 20, site: q.get("site") }) });
  } catch (error) { return privateError(error); }
}
