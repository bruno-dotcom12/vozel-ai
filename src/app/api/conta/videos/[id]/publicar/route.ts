import { privateBody, privateJson, requireAppOrigin } from "@/lib/auth/http";
import { requireConta } from "@/lib/auth/scope";
import type { Publicacao } from "@/lib/publicacao";
import { erroDePublicacao } from "@/lib/publicacao/http";
import { linkSeguro } from "@/lib/publicacao/regras";
import { publicarVideoSchema } from "@/lib/video/contrato";
import { checarPublicacaoDoVideo, publicarVideo } from "@/lib/video/publicar";
import { marcarCusto } from "@/lib/llm/medidor";
import { exigirVideo } from "@/lib/video/ligado";

export const runtime = "nodejs";
export const maxDuration = 60;

type VideoRouteContext = { params: Promise<{ id: string }> };

/** O que a tela recebe de cada publicação (sem ids da Zernio), igual a /api/conta/publicacoes. */
function paraTela(p: Publicacao) {
  return { id: p.id, post_id: p.post_id, rede: p.rede, estado: p.estado, agendado_para: p.agendado_para, publicado_em: p.publicado_em, link: linkSeguro(p.link), motivo: p.motivo };
}

/**
 * Checagem do Reels (mesmo formato da Rodada 5): { problemas, sugestao_horario, sugestao_fonte, calendario_horario,
 * agendar_ate, conta, peca, publicacao }. A sugestão fica sempre até agendar_ate; o calendário pode passar dele.
 * ?legenda= confere a legenda que está na tela; sem ela, a do roteiro.
 */
export async function GET(request: Request, ctx: VideoRouteContext) {
  try {
    exigirVideo();
    const scope = await requireConta();
    marcarCusto({ workspaceId: scope.workspaceId, rota: "conta/videos/[id]/publicar" });
    const { id } = await ctx.params;
    const legenda = new URL(request.url).searchParams.get("legenda");
    const c = await checarPublicacaoDoVideo(scope, id, legenda !== null ? legenda.slice(0, 2400) : null);
    return privateJson({ ...c, publicacao: c.publicacao ? paraTela(c.publicacao) : null });
  } catch (error) { return erroDePublicacao(error); }
}

/**
 * Publica como Reels agora (quando null) ou agenda: { legenda, quando?, revisado? } -> 201 { publicacao }. Erros: 409
 * sem_conta_da_rede, ja_agendado; 422 checagem { problemas }; 502 rede_falhou { motivo }; 503 publicacao_indisponivel.
 */
export async function POST(request: Request, ctx: VideoRouteContext) {
  try {
    exigirVideo();
    requireAppOrigin(request);
    const scope = await requireConta();
    marcarCusto({ workspaceId: scope.workspaceId, rota: "conta/videos/[id]/publicar" });
    const { id } = await ctx.params;
    const parsed = publicarVideoSchema.safeParse(await privateBody(request, 12_000));
    if (!parsed.success) return privateJson({ codigo: "invalid_publication", erro: parsed.error.issues[0]?.message ?? "Pedido de publicação inválido." }, 400);
    return privateJson({ publicacao: paraTela(await publicarVideo(scope, id, parsed.data)) }, 201);
  } catch (error) { return erroDePublicacao(error); }
}
