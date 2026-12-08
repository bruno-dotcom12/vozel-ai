import { privateError, privateJson } from "@/lib/auth/http";
import { requireConta } from "@/lib/auth/scope";
import { carregarCena, idPostSchema, marcaDoPost } from "@/lib/editor/cenas";
import { pngDaLamina } from "@/lib/editor/desenhar";
import { dataUriDaMidia } from "@/lib/midias";
import { pngComMetadadoIA } from "@/lib/rosto/provedor";
import { marcarCusto } from "@/lib/llm/medidor";

export const runtime = "nodejs";
export const maxDuration = 30;

type PngRouteContext = { params: Promise<{ postId: string }> };

/**
 * PNG de uma lâmina da cena salva: ?analise_id=&lamina=&v=&largura=. Com `v` igual à versão salva, o navegador guarda
 * para sempre (a versão muda a cada gravação); sem ele, não guarda. `largura` menor serve à miniatura do cartão.
 */
export async function GET(request: Request, ctx: PngRouteContext) {
  try {
    const scope = await requireConta();
    marcarCusto({ workspaceId: scope.workspaceId, rota: "conta/cenas/[postId]/png" });
    const { postId } = await ctx.params;
    const q = new URL(request.url).searchParams;
    const analise = q.get("analise_id");
    if (!analise || !idPostSchema.safeParse(analise).success) return privateJson({ codigo: "invalid_scene", erro: "Informe analise_id." }, 400);
    const salva = await carregarCena(scope, analise, postId);
    if (!salva) return privateJson({ codigo: "not_found", erro: "Arte não encontrada." }, 404);
    const lamina = Math.max(0, Math.min(salva.cena.laminas.length - 1, Math.floor(Number(q.get("lamina") ?? 0)) || 0));
    const largura = q.get("largura") ? Number(q.get("largura")) : undefined;
    let comFotoIA = false;
    const desenho = await pngDaLamina(salva.cena, lamina, await marcaDoPost(analise, postId), {
      largura: largura && Number.isFinite(largura) ? largura : undefined,
      // Mídia da biblioteca só do dono: a função da Lente confere pela sessão.
      midia: async (id) => {
        const d = await dataUriDaMidia(scope, id);
        if (d?.gerada_ia) comFotoIA = true;
        return d?.uri ?? null;
      },
    });
    // Foto do founder criada com IA na lâmina: o PNG baixado só leva o metadado de IA com ROTULAR_ARQUIVO_COMO_IA (hoje desligada, decisão do Bruno).
    const png = comFotoIA ? new Uint8Array(await pngComMetadadoIA(desenho)) : desenho;
    const fixa = q.get("v") === String(salva.versao);
    return new Response(png, {
      headers: {
        "content-type": "image/png",
        "cache-control": fixa ? "private, max-age=31536000, immutable" : "private, no-store",
        etag: `"${salva.versao}-${lamina}-${largura ?? "c"}"`,
        "x-content-type-options": "nosniff",
      },
    });
  } catch (error) {
    if (!(error instanceof Error && "status" in error)) console.error("[cena] png", error instanceof Error ? error.message : error);
    return privateError(error);
  }
}
