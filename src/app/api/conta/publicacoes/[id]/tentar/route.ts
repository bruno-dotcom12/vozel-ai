import { privateJson, requireAppOrigin } from "@/lib/auth/http";
import { requireConta } from "@/lib/auth/scope";
import { tentarPublicacao } from "@/lib/publicacao";
import { erroDePublicacao } from "@/lib/publicacao/http";
import { linkSeguro } from "@/lib/publicacao/regras";
import { marcarCusto } from "@/lib/llm/medidor";

export const runtime = "nodejs";
export const maxDuration = 60;

type PubRouteContext = { params: Promise<{ id: string }> };

/** Tenta de novo uma publicação que falhou: { publicacao }. 409 nao_falhou; 502 rede_falhou { motivo }. */
export async function POST(request: Request, ctx: PubRouteContext) {
  try {
    requireAppOrigin(request);
    const scope = await requireConta();
    marcarCusto({ workspaceId: scope.workspaceId, rota: "conta/publicacoes/[id]/tentar" });
    const { id } = await ctx.params;
    const p = await tentarPublicacao(scope, id);
    return privateJson({ publicacao: { id: p.id, post_id: p.post_id, rede: p.rede, estado: p.estado, agendado_para: p.agendado_para, publicado_em: p.publicado_em, link: linkSeguro(p.link), motivo: p.motivo } });
  } catch (error) { return erroDePublicacao(error); }
}
