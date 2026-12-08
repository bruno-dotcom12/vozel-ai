import { z } from "zod";
import { privateBody, privateJson, requireAppOrigin } from "@/lib/auth/http";
import { requireConta } from "@/lib/auth/scope";
import { responderPerguntaDaCaixa } from "@/lib/caixa";
import { mensagemParaTela, respostaParaTela } from "@/lib/caixa/tela";
import { listarRedes } from "@/lib/publicacao";
import { erroDePublicacao } from "@/lib/publicacao/http";
import { marcarCusto } from "@/lib/llm/medidor";

export const runtime = "nodejs";
export const maxDuration = 60;

type CaixaRouteContext = { params: Promise<{ id: string }> };

const corpoSchema = z.object({ resposta: z.string().max(2000), enviar: z.boolean().optional() }).strict();

/**
 * O founder responde à pergunta da Lente (mensagem em "precisa_de_voce"): { resposta, enviar? } -> { mensagem,
 * resposta, avisos }. A Lente escreve o texto e guarda o que o founder disse na memória. Sem enviar, o texto vira o
 * rascunho para aprovar com o toque de sempre (resposta: null); com enviar, sai na hora. Erros: 400
 * resposta_invalida; 404; 409 sem_pergunta e os do responder; 502 sem_texto; 503 caixa_indisponivel.
 */
export async function POST(request: Request, ctx: CaixaRouteContext) {
  try {
    requireAppOrigin(request);
    const scope = await requireConta();
    marcarCusto({ workspaceId: scope.workspaceId, rota: "conta/caixa/[id]/pergunta" });
    const parsed = corpoSchema.safeParse(await privateBody(request, 12_000));
    if (!parsed.success) return privateJson({ codigo: "resposta_invalida", erro: "Escreva a sua resposta antes de mandar." }, 400);
    const { id } = await ctx.params;
    const r = await responderPerguntaDaCaixa(scope, id, parsed.data.resposta, parsed.data.enviar === true);
    const redes = await listarRedes(scope).catch(() => ({ contas: [] }));
    return privateJson({
      mensagem: mensagemParaTela(r.mensagem, redes.contas),
      resposta: r.resposta ? respostaParaTela(r.resposta, r.resposta.tipo) : null,
      avisos: r.avisos,
    });
  } catch (error) { return erroDePublicacao(error); }
}
