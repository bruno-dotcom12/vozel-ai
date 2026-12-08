import { z } from "zod";
import { privateBody, privateJson, requireAppOrigin } from "@/lib/auth/http";
import { requireConta } from "@/lib/auth/scope";
import { decidirNaCaixa } from "@/lib/caixa";
import { mensagemParaTela } from "@/lib/caixa/tela";
import { listarRedes } from "@/lib/publicacao";
import { erroDePublicacao } from "@/lib/publicacao/http";
import { marcarCusto } from "@/lib/llm/medidor";

export const runtime = "nodejs";

type CaixaRouteContext = { params: Promise<{ id: string }> };

const corpoSchema = z.object({
  acao: z.enum(["ignorar", "reabrir", "rascunho"]),
  rascunho: z.string().max(2200).nullable().optional(),
}).strict();

/** Dispensa a mensagem, traz de volta ou guarda o rascunho editado: { acao, rascunho? } -> { mensagem }. */
export async function PATCH(request: Request, ctx: CaixaRouteContext) {
  try {
    requireAppOrigin(request);
    const scope = await requireConta();
    marcarCusto({ workspaceId: scope.workspaceId, rota: "conta/caixa/[id]" });
    const parsed = corpoSchema.safeParse(await privateBody(request, 12_000));
    if (!parsed.success) return privateJson({ codigo: "pedido_invalido", erro: "Pedido inválido." }, 400);
    const { id } = await ctx.params;
    const [l, redes] = await Promise.all([decidirNaCaixa(scope, id, parsed.data.acao, parsed.data.rascunho ?? null), listarRedes(scope)]);
    return privateJson({ mensagem: mensagemParaTela(l, redes.contas) });
  } catch (error) { return erroDePublicacao(error); }
}
