import { z } from "zod";
import { privateBody, privateJson, requireAppOrigin } from "@/lib/auth/http";
import { requireConta } from "@/lib/auth/scope";
import { idPostSchema } from "@/lib/editor/cenas";
import { listarPublicacoes, listarRedes, publicarPost, redeSchema, type Publicacao, type RedeConectada } from "@/lib/publicacao";
import { erroDePublicacao } from "@/lib/publicacao/http";
import { linkSeguro } from "@/lib/publicacao/regras";
import { marcarCusto } from "@/lib/llm/medidor";

export const runtime = "nodejs";
// Desenha as lâminas, sobe as imagens e cria o post na Zernio.
export const maxDuration = 60;

const corpoSchema = z.object({
  analise_id: idPostSchema,
  post_id: idPostSchema,
  rede: redeSchema,
  /** null: publicar agora. */
  quando: z.iso.datetime({ offset: true }).nullable(),
  /** O founder marcou "Revisei estes pontos": libera o que o post pedia para revisar (e fica guardado no post). */
  revisado: z.boolean().optional(),
  /** Rodada 8: o id da conta em Suas redes (empresa ou pessoal); sem ela, a padrão da rede. */
  conta: z.uuid().nullable().optional(),
}).strict();

/**
 * O que a tela recebe de cada publicação (sem ids da Zernio). conta (Rodada 8): o id em Suas redes e o papel da conta
 * para onde foi; null quando a conta já foi desconectada.
 */
function paraTela(p: Publicacao, contas: RedeConectada[] = []) {
  const c = contas.find((x) => x.conta_id === p.conta_id && x.rede === p.rede);
  return {
    id: p.id, post_id: p.post_id, rede: p.rede, estado: p.estado, agendado_para: p.agendado_para, publicado_em: p.publicado_em, link: linkSeguro(p.link), motivo: p.motivo,
    conta: c ? { id: c.id, papel: c.papel } : null,
  };
}

/**
 * Publica agora (quando null) ou agenda: { analise_id, post_id, rede, quando, conta? } -> 201 { publicacao }. Erros:
 * 404 conta_invalida; 409 nao_aprovado, sem_conta_da_rede, reconectar_conta, ja_agendado; 422 checagem { problemas }; 502 rede_falhou { motivo }; 503
 * publicacao_indisponivel.
 */
export async function POST(request: Request) {
  try {
    requireAppOrigin(request);
    const scope = await requireConta();
    marcarCusto({ workspaceId: scope.workspaceId, rota: "conta/publicacoes" });
    const parsed = corpoSchema.safeParse(await privateBody(request, 2_000));
    if (!parsed.success) return privateJson({ codigo: "invalid_publication", erro: "Pedido de publicação inválido." }, 400);
    const d = parsed.data;
    const p = await publicarPost(scope, { analiseId: d.analise_id, postId: d.post_id, rede: d.rede, quando: d.quando ? new Date(d.quando).toISOString() : null, revisado: d.revisado, conta: d.conta ?? null });
    return privateJson({ publicacao: paraTela(p, (await listarRedes(scope).catch(() => ({ contas: [] as RedeConectada[] }))).contas) }, 201);
  } catch (error) { return erroDePublicacao(error); }
}

/** Publicações da pauta: { publicacoes: [{ id, post_id, rede, estado, agendado_para, publicado_em, link, motivo, conta }] }. */
export async function GET(request: Request) {
  try {
    const scope = await requireConta();
    marcarCusto({ workspaceId: scope.workspaceId, rota: "conta/publicacoes" });
    const analise = idPostSchema.safeParse(new URL(request.url).searchParams.get("analise_id"));
    if (!analise.success) return privateJson({ codigo: "invalid_publication", erro: "Informe analise_id." }, 400);
    const [pubs, redes] = await Promise.all([listarPublicacoes(scope, analise.data), listarRedes(scope).catch(() => ({ contas: [] as RedeConectada[] }))]);
    return privateJson({ publicacoes: pubs.map((p) => paraTela(p, redes.contas)) });
  } catch (error) { return erroDePublicacao(error); }
}
