import { z } from "zod";
import { privateBody, privateError, privateJson, requireAppOrigin } from "@/lib/auth/http";
import { requireConta } from "@/lib/auth/scope";
import { alimentarDoContexto, emSegundoPlano, extracaoDisponivel } from "@/lib/memoria";
import { sugerirAdmirados } from "@/lib/resultados/admirados";
import { carregarContexto, LIMITE_CONTEXTO_BYTES, salvarContexto } from "@/lib/workspace/contexto";
import { marcarCusto } from "@/lib/llm/medidor";

export const runtime = "nodejs";
// A extração da memória roda depois da resposta (after) e usa o tempo que sobrar desta função.
export const maxDuration = 120;
// trocarMarca: a conta passa a ser de outra empresa (só quando a tela pede isso de propósito).
const putSchema = z.object({ versaoEsperada: z.number().int().nonnegative(), dados: z.unknown(), trocarMarca: z.boolean().optional() }).strict();

/** Contexto do onboarding salvo na conta. Sem nada salvo: { dados: null, versao: 0 }. */
export async function GET() {
  try {
    const scope = await requireConta();
    marcarCusto({ workspaceId: scope.workspaceId, rota: "conta/contexto" });
    return privateJson(await carregarContexto(scope));
  } catch (error) { return privateError(error); }
}

/**
 * Grava o contexto inteiro. versaoEsperada é a versão lida no GET (0 na primeira vez); diferente da atual dá 409.
 * Depois da resposta, o que o contexto tem de novo (respostas, fala, brand book, fatos dos materiais) vai para a memória,
 * e os perfis que o founder admira vão para o radar do nicho como sugeridos.
 */
export async function PUT(request: Request) {
  try {
    requireAppOrigin(request);
    const scope = await requireConta();
    marcarCusto({ workspaceId: scope.workspaceId, rota: "conta/contexto" });
    const parsed = putSchema.safeParse(await privateBody(request, LIMITE_CONTEXTO_BYTES + 10_000));
    if (!parsed.success) return privateJson({ codigo: "invalid_context", erro: "Contexto inválido." }, 400);
    // Perfis admirados: o radar recebe só os que entraram agora, então vale saber o que havia antes.
    const admirados = (parsed.data.dados as { perfis_admirados?: unknown } | null)?.perfis_admirados;
    const temAdmirados = Array.isArray(admirados) && admirados.length > 0;
    const antes = temAdmirados ? await carregarContexto(scope).then((c) => c.dados, () => null) : null;
    const salvo = await salvarContexto(scope, parsed.data);
    if (extracaoDisponivel()) emSegundoPlano("contexto", () => alimentarDoContexto(scope, salvo.dados));
    if (salvo.dados?.perfis_admirados?.length) emSegundoPlano("admirados", () => sugerirAdmirados(scope, salvo.dados, antes));
    return privateJson(salvo);
  } catch (error) { return privateError(error); }
}
