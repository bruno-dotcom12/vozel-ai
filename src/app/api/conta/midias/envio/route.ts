import { z } from "zod";
import { privateBody, privateError, privateJson, requireAppOrigin } from "@/lib/auth/http";
import { requireConta } from "@/lib/auth/scope";
import { MAX_BYTES_CRU, prepararEnvioMidia } from "@/lib/midias";
import { reserveMidiaEnvioFrequency } from "@/lib/workspace/frequency";
import { marcarCusto } from "@/lib/llm/medidor";

export const runtime = "nodejs";

const corpoSchema = z.object({
  nome: z.string().trim().min(1).max(200),
  tipo: z.string().trim().toLowerCase().max(40),
  bytes: z.number().int().min(1).max(MAX_BYTES_CRU),
}).strict();

/**
 * Foto crua maior que o corpo da Vercel (até 15 MB): devolve { id, url_envio }. A tela faz PUT do arquivo em url_envio
 * (content-type do arquivo) e depois POST /api/conta/midias com { envios: [id] }. Até 40 links por hora por conta; os crus
 * com mais de 1 h que ninguém converteu são apagados a cada pedido.
 */
export async function POST(request: Request) {
  try {
    requireAppOrigin(request);
    const scope = await requireConta();
    marcarCusto({ workspaceId: scope.workspaceId, rota: "conta/midias/envio" });
    const parsed = corpoSchema.safeParse(await privateBody(request, 1_000));
    if (!parsed.success) return privateJson({ codigo: "invalid_body", erro: "Dados do arquivo inválidos." }, 400);
    return privateJson(await prepararEnvioMidia(scope, parsed.data, () => reserveMidiaEnvioFrequency(scope)));
  } catch (error) { return privateError(error); }
}
