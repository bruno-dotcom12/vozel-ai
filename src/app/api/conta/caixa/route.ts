import { z } from "zod";
import { privateJson } from "@/lib/auth/http";
import { requireConta } from "@/lib/auth/scope";
import { listarCaixa } from "@/lib/caixa";
import { mensagemParaTela } from "@/lib/caixa/tela";
import { listarRedes } from "@/lib/publicacao";
import { erroDePublicacao } from "@/lib/publicacao/http";
import { marcarCusto } from "@/lib/llm/medidor";

export const runtime = "nodejs";

const filtroSchema = z.object({
  abertas: z.enum(["0", "1"]).optional(),
  limite: z.coerce.number().int().min(1).max(100).optional(),
  antes: z.iso.datetime({ offset: true }).optional(),
});

/**
 * Caixa de entrada (Rodada 8): { disponivel, motivo?, mensagens: [{ id, rede, tipo, texto, autor, recebida_em, estado,
 * classe, confianca, rascunho, modo, avisos, post, conta, resposta }] }. ?abertas=1 (padrão: só nova e classificada),
 * ?limite= (até 100), ?antes=<ISO> para a página seguinte. classe null: ainda classificando.
 */
export async function GET(request: Request) {
  try {
    const scope = await requireConta();
    marcarCusto({ workspaceId: scope.workspaceId, rota: "conta/caixa" });
    const f = filtroSchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
    if (!f.success) return privateJson({ codigo: "filtro_invalido", erro: "Filtro inválido." }, 400);
    const [redes, lista] = await Promise.all([
      listarRedes(scope),
      listarCaixa(scope, { abertas: f.data.abertas !== "0", limite: f.data.limite, antesDe: f.data.antes ?? null }),
    ]);
    return privateJson({ disponivel: redes.disponivel, ...(redes.motivo ? { motivo: redes.motivo } : {}), mensagens: lista.map((l) => mensagemParaTela(l, redes.contas)) });
  } catch (error) { return erroDePublicacao(error); }
}
