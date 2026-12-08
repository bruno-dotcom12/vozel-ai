import { z } from "zod";
import { privateBody, privateError, privateJson, requireAppOrigin } from "@/lib/auth/http";
import { requireConta } from "@/lib/auth/scope";
import { cenaSchema } from "@/lib/editor/cena";
import { apagarCena, carregarCena, idPostSchema, salvarCena } from "@/lib/editor/cenas";
import { problemaNasFontes } from "@/lib/editor/desenhar";
import { marcarCusto } from "@/lib/llm/medidor";

export const runtime = "nodejs";

const putSchema = z.object({ cena: cenaSchema, versao: z.number().int().nonnegative().optional() }).strict();

type CenaRouteContext = { params: Promise<{ postId: string }> };

function analiseDe(request: Request): string | null {
  const a = new URL(request.url).searchParams.get("analise_id");
  return a && idPostSchema.safeParse(a).success ? a : null;
}

/** A cena salva do post: { cena, versao, atualizado_em } ou { cena: null, versao: 0 } quando ainda não há. */
export async function GET(request: Request, ctx: CenaRouteContext) {
  try {
    const scope = await requireConta();
    marcarCusto({ workspaceId: scope.workspaceId, rota: "conta/cenas/[postId]" });
    const { postId } = await ctx.params;
    const analise = analiseDe(request);
    if (!analise) return privateJson({ codigo: "invalid_scene", erro: "Informe analise_id." }, 400);
    return privateJson((await carregarCena(scope, analise, postId)) ?? { cena: null, versao: 0 });
  } catch (error) { return privateError(error); }
}

/**
 * Grava a cena (validada pelo contrato) e sobe a versão: { cena, versao? } -> { versao, atualizado_em }. Com `versao`
 * (a que o editor leu), outra aba que gravou antes dá 409 scene_conflict.
 */
export async function PUT(request: Request, ctx: CenaRouteContext) {
  try {
    requireAppOrigin(request);
    const scope = await requireConta();
    marcarCusto({ workspaceId: scope.workspaceId, rota: "conta/cenas/[postId]" });
    const { postId } = await ctx.params;
    const analise = analiseDe(request);
    if (!analise) return privateJson({ codigo: "invalid_scene", erro: "Informe analise_id." }, 400);
    const parsed = putSchema.safeParse(await privateBody(request, 400_000));
    if (!parsed.success) return privateJson({ codigo: "invalid_scene", erro: "Arte inválida." }, 400);
    // Fonte só da lista (a da marca, titulo, corpo ou as do editor): o PNG não busca nome qualquer no Google Fonts.
    const fontes = problemaNasFontes(parsed.data.cena);
    if (fontes) return privateJson({ codigo: "invalid_scene", erro: fontes }, 400);
    return privateJson(await salvarCena(scope, analise, postId, parsed.data.cena, parsed.data.versao ?? null));
  } catch (error) { return privateError(error); }
}

/** Apaga a cena: o post volta a desenhar pelo modelo. */
export async function DELETE(request: Request, ctx: CenaRouteContext) {
  try {
    requireAppOrigin(request);
    const scope = await requireConta();
    marcarCusto({ workspaceId: scope.workspaceId, rota: "conta/cenas/[postId]" });
    const { postId } = await ctx.params;
    const analise = analiseDe(request);
    if (!analise) return privateJson({ codigo: "invalid_scene", erro: "Informe analise_id." }, 400);
    await apagarCena(scope, analise, postId);
    return privateJson({ ok: true });
  } catch (error) { return privateError(error); }
}
