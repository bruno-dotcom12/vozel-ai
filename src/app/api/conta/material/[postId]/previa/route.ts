import { privateError, privateJson } from "@/lib/auth/http";
import { requireConta } from "@/lib/auth/scope";
import { postDoMaterial } from "@/lib/material";
import { linkDoContato, type ContatoMaterial } from "@/lib/material/dm";
import { pdfDoMaterial } from "@/lib/material/pdf";
import { comoDataUri } from "@/lib/render/imagens";

/** Contexto da rota com o parâmetro dinâmico (Next 16: params é uma Promise). */
type Contexto = { params: Promise<{ postId: string }> };

export const runtime = "nodejs";
export const maxDuration = 60;

// Rodada 11: a prévia do PDF do material, sob demanda e sem guardar (o que está no formulário: ?tipo=&valor=).

export async function GET(req: Request, ctx: Contexto) {
  try {
    await requireConta();
    const { postId } = await ctx.params;
    const q = new URL(req.url).searchParams;
    const tipo = q.get("tipo");
    const contato = { tipo, valor: (q.get("valor") ?? "").slice(0, 500) } as ContatoMaterial;
    try {
      if (tipo !== "whatsapp" && tipo !== "agenda" && tipo !== "site") throw new Error("tipo");
      linkDoContato(contato, { id: postId, gancho: "", slides: [] });
    } catch {
      return privateJson({ codigo: "contato_invalido", erro: "Escolha o contato para ver a prévia." }, 400);
    }
    const achado = /^[\w-]{1,100}$/.test(postId) ? await postDoMaterial(postId) : null;
    if (!achado) return privateJson({ codigo: "not_found", erro: "Post não encontrado." }, 404);
    const pdf = await pdfDoMaterial({ ...achado, contato, logo: await comoDataUri(achado.brand.logo) });
    return new Response(new Uint8Array(pdf), {
      headers: { "content-type": "application/pdf", "content-disposition": "inline; filename=\"material.pdf\"", "cache-control": "private, no-store" },
    });
  } catch (error) {
    return privateError(error);
  }
}
