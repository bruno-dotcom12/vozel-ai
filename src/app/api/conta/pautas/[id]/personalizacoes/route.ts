import { privateBody, privateError, privateJson, requireAppOrigin } from "@/lib/auth/http";
import { requireConta } from "@/lib/auth/scope";
import { corpoPersonalizacaoSchema, salvarPersonalizacao } from "@/lib/pautas";
import { marcarCusto } from "@/lib/llm/medidor";

export const runtime = "nodejs";

type PautaRouteContext = { params: Promise<{ id: string }> };

/**
 * Guarda na conta a cor, o modelo, a foto e o texto editado de um post: { post_id, personalizacao } -> { ok: true }.
 * personalizacao null apaga (volta ao original). Pauta de outra conta: 404 pauta_nao_encontrada.
 */
export async function PUT(request: Request, ctx: PautaRouteContext) {
  try {
    requireAppOrigin(request);
    const scope = await requireConta();
    marcarCusto({ workspaceId: scope.workspaceId, rota: "conta/pautas/[id]/personalizacoes" });
    const { id } = await ctx.params;
    const parsed = corpoPersonalizacaoSchema.safeParse(await privateBody(request, 60_000));
    if (!parsed.success) return privateJson({ codigo: "invalid_personalization", erro: "Personalização inválida." }, 400);
    const guardada = await salvarPersonalizacao(scope, id, parsed.data.post_id, parsed.data.personalizacao);
    return privateJson({ ok: true, ...(guardada?.fidelidade_publicacao ? { fidelidade_publicacao: guardada.fidelidade_publicacao } : {}) });
  } catch (error) { return privateError(error); }
}
