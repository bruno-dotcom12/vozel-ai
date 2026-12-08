import { z } from "zod";
import { privateBody, privateError, privateJson, requireAppOrigin } from "@/lib/auth/http";
import { requireConta } from "@/lib/auth/scope";
import { apagarItemMemoria, editarItemMemoria, LIMITE_TEXTO_NARRADO, limiteDoTexto, TIPOS_MEMORIA } from "@/lib/memoria";
import { marcarCusto } from "@/lib/llm/medidor";

export const runtime = "nodejs";

const patchSchema = z.object({
  // Sem o tipo, o teto é o maior (história e cliente); o banco confere o texto contra o tipo do item.
  texto: z.string().trim().min(1).max(LIMITE_TEXTO_NARRADO).optional(),
  tipo: z.enum(TIPOS_MEMORIA).optional(),
  ativo: z.boolean().optional(),
}).strict()
  .refine((b) => b.texto !== undefined || b.tipo !== undefined || b.ativo !== undefined, { message: "Nada para mudar." })
  .refine((b) => !b.texto || !b.tipo || b.texto.length <= limiteDoTexto(b.tipo), { message: "Texto longo demais para o tipo." });

type MemoriaRouteContext = { params: Promise<{ id: string }> };

/** Corrige o texto, troca o tipo ou desativa (ativo: false) um item da memória. */
export async function PATCH(request: Request, ctx: MemoriaRouteContext) {
  try {
    requireAppOrigin(request);
    const scope = await requireConta();
    marcarCusto({ workspaceId: scope.workspaceId, rota: "conta/memoria/[id]" });
    const { id } = await ctx.params;
    const parsed = patchSchema.safeParse(await privateBody(request, 4_000));
    if (!parsed.success) return privateJson({ codigo: "invalid_memory", erro: "Alteração inválida." }, 400);
    return privateJson({ item: await editarItemMemoria(scope, id, parsed.data) });
  } catch (error) { return privateError(error); }
}

/** Apaga de vez um item da memória. */
export async function DELETE(request: Request, ctx: MemoriaRouteContext) {
  try {
    requireAppOrigin(request);
    const scope = await requireConta();
    marcarCusto({ workspaceId: scope.workspaceId, rota: "conta/memoria/[id]" });
    const { id } = await ctx.params;
    await apagarItemMemoria(scope, id);
    return privateJson({ ok: true });
  } catch (error) { return privateError(error); }
}
