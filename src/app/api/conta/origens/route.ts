import { z } from "zod";
import { privateBody, privateError, privateJson, requireAppOrigin } from "@/lib/auth/http";
import { requireConta } from "@/lib/auth/scope";
import { origensDosPosts } from "@/lib/origens";
import { ORIGENS_TEMA } from "@/lib/motor/contrato";
import { marcarCusto } from "@/lib/llm/medidor";

export const runtime = "nodejs";

const corpoSchema = z.object({
  posts: z.array(z.object({
    id: z.string().trim().min(1).max(80),
    memoria_usada: z.array(z.string().max(60)).max(20).optional(),
    origem_tema: z.enum(ORIGENS_TEMA).optional(),
    midia_id: z.string().max(60).optional(),
    // R20: o viral de origem, só o que o rótulo usa (sem o @).
    viral_origem: z.object({
      numero: z.string().max(80).nullable().optional(),
      emprestado: z.boolean().optional(),
      so_forma: z.literal(true).optional(),
    }).optional(),
  })).min(1).max(60),
}).strict();

/**
 * "Veio de:" dos posts que já existiam antes do motor preencher veio_de: { posts: [{ id, memoria_usada?, origem_tema?,
 * midia_id? }] } → { origens: { [postId]: VeioDe[] } }, com as datas reais da memória da conta. Só leitura.
 */
export async function POST(request: Request) {
  try {
    requireAppOrigin(request);
    const scope = await requireConta();
    marcarCusto({ workspaceId: scope.workspaceId, rota: "conta/origens" });
    const parsed = corpoSchema.safeParse(await privateBody(request, 40_000));
    if (!parsed.success) return privateJson({ codigo: "invalid_body", erro: "Posts inválidos." }, 400);
    return privateJson({ origens: await origensDosPosts(scope, parsed.data.posts) });
  } catch (error) { return privateError(error); }
}
