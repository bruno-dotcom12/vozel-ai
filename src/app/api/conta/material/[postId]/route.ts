import { z } from "zod";
import { privateBody, privateError, privateJson, requireAppOrigin } from "@/lib/auth/http";
import { requireConta } from "@/lib/auth/scope";
import { aprovarMaterial, estadoDoMaterial, salvarMaterial } from "@/lib/material";

/** Contexto da rota com o parâmetro dinâmico (Next 16: params é uma Promise). */
type Contexto = { params: Promise<{ postId: string }> };

export const runtime = "nodejs";
// Aprovar desenha os slides do carrossel no PDF (sem IA): alguns segundos.
export const maxDuration = 60;

// Rodada 11, Onda C: o material por DM de um post. GET: o material salvo (ou a sugestão); PUT: rascunho; POST: aprovar
// (gera o PDF, guarda no R2 e devolve o link público /m/<token>). Sem aprovação nada sai sozinho.

const entradaSchema = z
  .object({
    palavra: z.string().max(60),
    texto_dm: z.string().max(1200),
    contato: z.object({ tipo: z.enum(["whatsapp", "agenda", "site"]), valor: z.string().max(500) }).strict(),
  })
  .strict();

const postIdSchema = z.string().regex(/^[\w-]{1,100}$/);

async function lerPostId(ctx: Contexto) {
  const { postId } = await ctx.params;
  return postIdSchema.safeParse(postId).success ? postId : null;
}

export async function GET(_req: Request, ctx: Contexto) {
  try {
    const scope = await requireConta();
    const postId = await lerPostId(ctx);
    if (!postId) return privateJson({ codigo: "not_found", erro: "Post não encontrado." }, 404);
    return privateJson({ material: await estadoDoMaterial(scope, postId) });
  } catch (error) {
    return privateError(error);
  }
}

async function gravar(req: Request, ctx: Contexto, aprovar: boolean) {
  try {
    requireAppOrigin(req);
    const scope = await requireConta();
    const postId = await lerPostId(ctx);
    if (!postId) return privateJson({ codigo: "not_found", erro: "Post não encontrado." }, 404);
    const parsed = entradaSchema.safeParse(await privateBody(req, 4000));
    if (!parsed.success) return privateJson({ codigo: "invalid_material", erro: "Confira a palavra, o texto e o contato." }, 400);
    const material = aprovar ? await aprovarMaterial(scope, postId, parsed.data) : await salvarMaterial(scope, postId, parsed.data);
    return privateJson({ material });
  } catch (error) {
    return privateError(error);
  }
}

export const PUT = (req: Request, ctx: Contexto) => gravar(req, ctx, false);
export const POST = (req: Request, ctx: Contexto) => gravar(req, ctx, true);
