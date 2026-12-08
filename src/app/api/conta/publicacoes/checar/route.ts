import { z } from "zod";
import { privateJson } from "@/lib/auth/http";
import { requireConta } from "@/lib/auth/scope";
import { idPostSchema } from "@/lib/editor/cenas";
import { checarPublicacaoDoPost, redeSchema } from "@/lib/publicacao";
import { erroDePublicacao } from "@/lib/publicacao/http";
import { marcarCusto } from "@/lib/llm/medidor";

export const runtime = "nodejs";

/**
 * O que falta para publicar o post na rede: { problemas: [{ codigo, mensagem, bloqueia }], sugestao_horario, conta,
 * peca: { legenda, laminas } }. peca é o que vai para a rede: a legenda dela (com a edição do founder) e as imagens.
 * conta (Rodada 8, opcional): o id da conta em Suas redes para onde a peça vai; sem ela, a padrão da rede.
 */
export async function GET(request: Request) {
  try {
    const scope = await requireConta();
    marcarCusto({ workspaceId: scope.workspaceId, rota: "conta/publicacoes/checar" });
    const q = new URL(request.url).searchParams;
    const analise = idPostSchema.safeParse(q.get("analise_id"));
    const post = idPostSchema.safeParse(q.get("post_id"));
    const rede = redeSchema.safeParse(q.get("rede"));
    if (!analise.success || !post.success || !rede.success) return privateJson({ codigo: "invalid_publication", erro: "Informe analise_id, post_id e rede." }, 400);
    const conta = q.get("conta") ? z.uuid().safeParse(q.get("conta")) : null;
    if (conta && !conta.success) return privateJson({ codigo: "conta_invalida", erro: "Essa conta não está conectada. Escolha outra em Suas redes." }, 404);
    return privateJson(await checarPublicacaoDoPost(scope, analise.data, post.data, rede.data, q.get("revisado") === "1", conta?.data ?? null));
  } catch (error) { return erroDePublicacao(error); }
}
