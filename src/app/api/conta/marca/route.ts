import { z } from "zod";
import { privateBody, privateError, privateJson, requireAppOrigin } from "@/lib/auth/http";
import { requireConta } from "@/lib/auth/scope";
import { clientFor, unavailable } from "@/lib/workspace/repository";
import { carregarContexto, salvarContexto } from "@/lib/workspace/contexto";
import { createMarcaService } from "@/lib/workspace/marca";
import { store } from "@/lib/store";
import { marcarCusto } from "@/lib/llm/medidor";

export const runtime = "nodejs";

const corpoSchema = z.object({ analise_id: z.string().trim().min(1).max(80) }).strict();

const service = createMarcaService({
  async temPauta(scope, analiseId) {
    const client = await clientFor(scope);
    const { data, error } = await client.from("lotes_gerados").select("analise_id").eq("workspace_id", scope.workspaceId).eq("analise_id", analiseId).maybeSingle();
    if (error) unavailable();
    return !!data;
  },
  analise: (id) => store.buscarAnalise(id),
  carregar: carregarContexto,
  salvar: salvarContexto,
});

/**
 * "Esta é a minha empresa": a conta passa a ser da empresa da pauta { analise_id } (uma pauta desta conta). Devolve
 * { ok, empresa }. Só a tela de Sobre você chama, depois de confirmar com o founder.
 */
export async function POST(request: Request) {
  try {
    requireAppOrigin(request);
    const scope = await requireConta();
    marcarCusto({ workspaceId: scope.workspaceId, rota: "conta/marca" });
    const parsed = corpoSchema.safeParse(await privateBody(request, 2_000));
    if (!parsed.success) return privateJson({ codigo: "invalid_request", erro: "Pauta inválida." }, 400);
    return privateJson(await service.tornarMinhaEmpresa(scope, parsed.data.analise_id));
  } catch (error) { return privateError(error); }
}
