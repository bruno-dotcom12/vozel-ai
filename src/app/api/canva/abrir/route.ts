import { privateBody, privateError, privateJson, requireAppOrigin } from "@/lib/auth/http";
import { requireConta } from "@/lib/auth/scope";
import { abrirNoCanva, canvaLigado, pedidoCanvaSchema } from "@/lib/canva";

export const runtime = "nodejs";
// Baixar as lâminas, montar o PDF, importar no Canva e esperar o design (até 30 s).
export const maxDuration = 60;

/**
 * Abre o post no Canva: { analise_id, post_id, artes, titulo? } -> { status: "ok", edit_url } ou, sem conexão com o
 * Canva, { status: "login", auth_url } (o retorno do login faz o import e cai direto no design).
 */
export async function POST(request: Request) {
  if (!canvaLigado()) return privateJson({ codigo: "canva_disabled", erro: "Editar no Canva não está disponível agora." }, 404);
  try {
    requireAppOrigin(request);
    const scope = await requireConta();
    const parsed = pedidoCanvaSchema.safeParse(await privateBody(request, 70_000));
    if (!parsed.success) return privateJson({ codigo: "invalid_canva", erro: "Pedido inválido." }, 400);
    return privateJson(await abrirNoCanva(scope, parsed.data));
  } catch (error) { return privateError(error); }
}
