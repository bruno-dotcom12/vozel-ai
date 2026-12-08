import { z } from "zod";
import { privateBody, privateJson, requireAppOrigin } from "@/lib/auth/http";
import { requireConta } from "@/lib/auth/scope";
import { idPostSchema } from "@/lib/editor/cenas";
import { pecaDaRede, redeSchema } from "@/lib/publicacao";
import { erroDePublicacao } from "@/lib/publicacao/http";
import { marcarCusto } from "@/lib/llm/medidor";

export const runtime = "nodejs";
export const maxDuration = 60;

const corpoSchema = z.object({ analise_id: idPostSchema, post_id: idPostSchema, rede: redeSchema }).strict();

/**
 * A peça do post para a rede (a aba da rede no cartão): { analise_id, post_id, rede } -> { peca: { legenda, laminas,
 * gerada, cabe } }. Mesma cena e legenda da rede sem IA; se a legenda passar do limite da rede, a IA encurta uma vez e
 * a nova fica guardada na edição do post. cabe false: não deu para encurtar, o founder encurta à mão.
 */
export async function POST(request: Request) {
  try {
    requireAppOrigin(request);
    const scope = await requireConta();
    marcarCusto({ workspaceId: scope.workspaceId, rota: "conta/publicacoes/peca" });
    const parsed = corpoSchema.safeParse(await privateBody(request, 1_000));
    if (!parsed.success) return privateJson({ codigo: "invalid_publication", erro: "Informe analise_id, post_id e rede." }, 400);
    const d = parsed.data;
    return privateJson({ peca: await pecaDaRede(scope, d.analise_id, d.post_id, d.rede) });
  } catch (error) { return erroDePublicacao(error); }
}
