import { z } from "zod";
import { privateBody, privateError, privateJson, requireAppOrigin } from "@/lib/auth/http";
import { requireConta } from "@/lib/auth/scope";
import { gerarRosto } from "@/lib/rosto";
import { marcarCusto } from "@/lib/llm/medidor";

export const runtime = "nodejs";
// Responde na hora com as fotos "gerando"; cada foto leva ~30 s no provedor e a fila espera vaga do minuto (5 por
// minuto na conta OpenAI): até 4 fotos terminam em segundo plano (after) dentro deste prazo.
export const maxDuration = 300;

const pedidoSchema = z.object({
  estilos: z.array(z.string().trim().min(1).max(60)).max(8).default([]),
  base_midia_id: z.uuid().optional(),
}).strict();

/**
 * Pede fotos novas: { estilos: string[] } (até 4) ou { estilos: [], base_midia_id } (variações de uma foto sua).
 * 202 { geradas } com estado "gerando". 403 sem consentimento, 409 sem foto "Sou eu" de referência, 429 no limite.
 */
export async function POST(request: Request) {
  try {
    requireAppOrigin(request);
    const scope = await requireConta();
    marcarCusto({ workspaceId: scope.workspaceId, rota: "conta/rosto/gerar" });
    const parsed = pedidoSchema.safeParse(await privateBody(request, 2_000));
    if (!parsed.success) return privateJson({ codigo: "invalid_body", erro: "Pedido inválido." }, 400);
    return privateJson({ geradas: await gerarRosto(scope, parsed.data) }, 202);
  } catch (error) { return privateError(error); }
}
