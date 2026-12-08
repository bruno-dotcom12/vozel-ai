import { z } from "zod";
import { privateBody, privateError, privateJson, PrivateHttpError, requireAppOrigin } from "@/lib/auth/http";
import { requireConta } from "@/lib/auth/scope";
import { descartarHistoria, listarHistorias } from "@/lib/aprendizado";
import { marcarCusto } from "@/lib/llm/medidor";

export const runtime = "nodejs";

/**
 * "Próximas histórias": as segundas causas que ficaram fora dos posts das últimas pautas, até 6, a mais nova primeiro.
 * É a mesma lista que o motor lê, então o que o founder descarta o motor também esquece. O id é o sha1 curto do texto.
 * Para virar pauta, a tela pede a pauta pelo caminho de sempre (/api/analyze) com preferencias.historia_pedida.
 */
export async function GET() {
  try {
    const scope = await requireConta();
    marcarCusto({ workspaceId: scope.workspaceId, rota: "conta/historias" });
    return privateJson({ historias: await listarHistorias(scope) });
  } catch (error) { return privateError(error); }
}

const corpoSchema = z.object({ id: z.string().trim().min(1).max(40), acao: z.literal("descartar") }).strict();

/** Descarta a história da lista: { id, acao: "descartar" } -> { ok: true }. Já descartada também é ok; id fora da lista, 404. */
export async function POST(request: Request) {
  try {
    requireAppOrigin(request);
    const scope = await requireConta();
    marcarCusto({ workspaceId: scope.workspaceId, rota: "conta/historias" });
    const parsed = corpoSchema.safeParse(await privateBody(request, 2_000));
    if (!parsed.success) return privateJson({ codigo: "invalid_story", erro: "Pedido inválido." }, 400);
    if ((await descartarHistoria(scope, parsed.data.id)) === "nao_encontrada") throw new PrivateHttpError(404, "not_found", "Essa história não está mais na lista.");
    return privateJson({ ok: true });
  } catch (error) { return privateError(error); }
}
