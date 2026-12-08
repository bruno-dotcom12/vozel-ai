import { z } from "zod";
import { privateBody, privateJson, requireAppOrigin } from "@/lib/auth/http";
import { requireConta } from "@/lib/auth/scope";
import { cancelarPublicacao, reagendarPublicacao, type Publicacao } from "@/lib/publicacao";
import { erroDePublicacao } from "@/lib/publicacao/http";
import { linkSeguro } from "@/lib/publicacao/regras";
import { marcarCusto } from "@/lib/llm/medidor";

export const runtime = "nodejs";

type PubRouteContext = { params: Promise<{ id: string }> };

const naTela = (p: Publicacao) => ({ id: p.id, post_id: p.post_id, rede: p.rede, estado: p.estado, agendado_para: p.agendado_para, publicado_em: p.publicado_em, link: linkSeguro(p.link), motivo: p.motivo });

/** Cancela uma publicação agendada: { publicacao }. 409 nao_agendado se já saiu ou não estava agendada. */
export async function DELETE(request: Request, ctx: PubRouteContext) {
  try {
    requireAppOrigin(request);
    const scope = await requireConta();
    marcarCusto({ workspaceId: scope.workspaceId, rota: "conta/publicacoes/[id]" });
    const { id } = await ctx.params;
    const p = await cancelarPublicacao(scope, id);
    return privateJson({ publicacao: naTela(p) });
  } catch (error) { return erroDePublicacao(error); }
}

const reagendarSchema = z.object({ quando: z.iso.datetime({ offset: true }) }).strict();

/**
 * Muda o horário de uma publicação agendada (post ou Reels): { quando: ISO } -> { publicacao }. 400 horario_invalido
 * (menos de 5 minutos, ou depois do limite do vídeo, com agendar_ate), 409 nao_agendado, 502 rede_falhou.
 */
export async function PATCH(request: Request, ctx: PubRouteContext) {
  try {
    requireAppOrigin(request);
    const scope = await requireConta();
    marcarCusto({ workspaceId: scope.workspaceId, rota: "conta/publicacoes/[id]" });
    const { id } = await ctx.params;
    const parsed = reagendarSchema.safeParse(await privateBody(request, 2_000));
    if (!parsed.success) return privateJson({ codigo: "horario_invalido", erro: "Envie { quando } com a data e a hora." }, 400);
    return privateJson({ publicacao: naTela(await reagendarPublicacao(scope, id, parsed.data.quando)) });
  } catch (error) { return erroDePublicacao(error); }
}
