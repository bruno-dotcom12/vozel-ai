import { z } from "zod";
import { privateBody, privateJson, requireAppOrigin } from "@/lib/auth/http";
import { requireConta } from "@/lib/auth/scope";
import { responderNaCaixa } from "@/lib/caixa";
import { respostaParaTela } from "@/lib/caixa/tela";
import { erroDePublicacao } from "@/lib/publicacao/http";
import { marcarCusto } from "@/lib/llm/medidor";

export const runtime = "nodejs";
export const maxDuration = 30;

type CaixaRouteContext = { params: Promise<{ id: string }> };

const corpoSchema = z.object({ texto: z.string().max(2400) }).strict();

/**
 * Aprova a resposta (o texto que o founder deixou) e manda na hora: { texto } -> 201 { resposta } com estado
 * "enviada" (ou "falhou", com o motivo). Comentário enviado se desfaz com DELETE em /api/conta/caixa/respostas/{id};
 * DM não tem desfazer. Erros: 400 resposta_invalida; 404; 409 repetido, ja_respondida, ignorada, rede_sem_resposta;
 * 429 limite_hora, limite_dia; 503 caixa_indisponivel.
 */
export async function POST(request: Request, ctx: CaixaRouteContext) {
  try {
    requireAppOrigin(request);
    const scope = await requireConta();
    marcarCusto({ workspaceId: scope.workspaceId, rota: "conta/caixa/[id]/responder" });
    const parsed = corpoSchema.safeParse(await privateBody(request, 12_000));
    if (!parsed.success) return privateJson({ codigo: "resposta_invalida", erro: "Escreva a resposta antes de mandar." }, 400);
    const { id } = await ctx.params;
    const r = await responderNaCaixa(scope, id, parsed.data.texto);
    return privateJson({ resposta: respostaParaTela(r, r.tipo) }, 201);
  } catch (error) { return erroDePublicacao(error); }
}
