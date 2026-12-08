import { z } from "zod";
import { privateBody, privateError, privateJson, requireAppOrigin } from "@/lib/auth/http";
import { requireConta } from "@/lib/auth/scope";
import { apagarMidia, buscarMidia, MARCACOES_MIDIA, marcarMidia, responderSeEVoceDaMidia, usarMarcaDaMidia, usarMidiaMesmoAssim } from "@/lib/midias";
import { reserveProviderFrequency } from "@/lib/workspace/frequency";
import { marcarCusto } from "@/lib/llm/medidor";

export const runtime = "nodejs";
// A primeira foto marcada como "sou eu" reanalisa as outras em segundo plano (after).
export const maxDuration = 120;

type MidiaRouteContext = { params: Promise<{ id: string }> };

const patchSchema = z.union([
  z.object({ marcacao: z.enum(MARCACOES_MIDIA).nullable() }).strict(),
  // Foto com marca de outra empresa: true libera para o motor pôr sozinho na capa, false volta a evitar.
  z.object({ usar_marca: z.boolean() }).strict(),
  // Foto do site ou do Instagram que não combina com o negócio: true ("Usar mesmo assim") libera, false volta a evitar.
  z.object({ usar_mesmo_assim: z.boolean() }).strict(),
  // R17: foto do Instagram que parece ser do founder (Midia.pergunta_founder): true confirma "são você?" (vira "Sou eu"), false fecha a pergunta.
  z.object({ sou_eu: z.boolean() }).strict(),
]);

/** Uma mídia do dono, para a tela acompanhar a análise ("pendente" → "analisada" ou "erro"). */
export async function GET(_request: Request, ctx: MidiaRouteContext) {
  try {
    const scope = await requireConta();
    marcarCusto({ workspaceId: scope.workspaceId, rota: "conta/midias/[id]" });
    const { id } = await ctx.params;
    return privateJson({ midia: await buscarMidia(scope, id) });
  } catch (error) { return privateError(error); }
}

/**
 * A pessoa corrige: { marcacao: "founder" | "equipe" | "nao_usar" | null } ou decide sobre a marca de outra empresa
 * na foto: { usar_marca: boolean }, ou libera a foto importada fora do negócio: { usar_mesmo_assim: boolean }, ou responde
 * "são você?" numa foto do Instagram parecida com ele: { sou_eu: boolean }. Quando
 * a marcação dispara a reanálise por
 * visão, ela passa pelo mesmo limite das outras rotas de IA; sem limite sobrando, a marcação vale e a reanálise espera.
 */
export async function PATCH(request: Request, ctx: MidiaRouteContext) {
  try {
    requireAppOrigin(request);
    const scope = await requireConta();
    marcarCusto({ workspaceId: scope.workspaceId, rota: "conta/midias/[id]" });
    const { id } = await ctx.params;
    const parsed = patchSchema.safeParse(await privateBody(request, 1_000));
    if (!parsed.success) return privateJson({ codigo: "invalid_body", erro: "Marcação inválida." }, 400);
    if ("usar_marca" in parsed.data) return privateJson({ midia: await usarMarcaDaMidia(scope, id, parsed.data.usar_marca) });
    if ("usar_mesmo_assim" in parsed.data) return privateJson({ midia: await usarMidiaMesmoAssim(scope, id, parsed.data.usar_mesmo_assim) });
    if ("sou_eu" in parsed.data) return privateJson({ midia: await responderSeEVoceDaMidia(scope, id, parsed.data.sou_eu, () => reserveProviderFrequency(scope)) });
    return privateJson({ midia: await marcarMidia(scope, id, parsed.data.marcacao, () => reserveProviderFrequency(scope)) });
  } catch (error) { return privateError(error); }
}

/** Apaga a mídia e o arquivo. */
export async function DELETE(request: Request, ctx: MidiaRouteContext) {
  try {
    requireAppOrigin(request);
    const scope = await requireConta();
    marcarCusto({ workspaceId: scope.workspaceId, rota: "conta/midias/[id]" });
    const { id } = await ctx.params;
    await apagarMidia(scope, id);
    return privateJson({ ok: true });
  } catch (error) { return privateError(error); }
}
