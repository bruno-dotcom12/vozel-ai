import { z } from "zod";
import { privateBody, privateError, privateJson, requireAppOrigin } from "@/lib/auth/http";
import { requireConta } from "@/lib/auth/scope";
import { importarMidias } from "@/lib/midias";
import { marcarCusto } from "@/lib/llm/medidor";

export const runtime = "nodejs";
// Lê a página, baixa até 17 imagens e responde; a análise termina depois (after).
export const maxDuration = 120;

const corpoSchema = z.object({
  site: z.string().trim().url().max(500).optional(),
  instagram: z.string().trim().max(200).optional(),
}).strict().refine((b) => b.site || b.instagram, { message: "Nada para importar." });

/** Importa as fotos do site e dos posts públicos do Instagram: { site?, instagram? } → { midias, recusadas }. */
export async function POST(request: Request) {
  try {
    requireAppOrigin(request);
    const scope = await requireConta();
    marcarCusto({ workspaceId: scope.workspaceId, rota: "conta/midias/importar" });
    const parsed = corpoSchema.safeParse(await privateBody(request, 2_000));
    if (!parsed.success) return privateJson({ codigo: "invalid_body", erro: "Informe o site ou o Instagram." }, 400);
    return privateJson(await importarMidias(scope, parsed.data), 201);
  } catch (error) { return privateError(error); }
}
