import { z } from "zod";
import { privateError, privateJson } from "@/lib/auth/http";
import { requireConta } from "@/lib/auth/scope";
import { metricasDoWorkspace, PERIODO_METRICAS_DIAS } from "@/lib/aprendizado";
import { store } from "@/lib/store";
import { marcarCusto } from "@/lib/llm/medidor";

export const runtime = "nodejs";

const filtroSchema = z.object({
  dias: z.coerce.number().int().min(1).max(365).optional(),
  // Pauta aberta na tela: vem também o recorte só dela (sem_edicao_pauta), na base dos posts dela.
  analise_id: z.string().trim().min(1).max(80).optional(),
}).strict();

/** Resumo para o founder: aprovados de primeira, edição e regenerações até aprovar. ?dias=N (padrão 28). */
export async function GET(request: Request) {
  try {
    const scope = await requireConta();
    marcarCusto({ workspaceId: scope.workspaceId, rota: "conta/metricas" });
    const parsed = filtroSchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
    if (!parsed.success) return privateJson({ codigo: "invalid_filter", erro: "Filtro inválido." }, 400);
    const { dias, analise_id } = parsed.data;
    const totalPosts = analise_id ? (await store.buscarAnalise(analise_id).catch(() => null))?.posts.length : undefined;
    return privateJson(await metricasDoWorkspace(scope, dias ?? PERIODO_METRICAS_DIAS, analise_id ? { analiseId: analise_id, totalPosts } : undefined));
  } catch (error) { return privateError(error); }
}
