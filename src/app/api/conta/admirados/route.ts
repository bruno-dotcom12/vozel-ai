import { privateError, privateJson } from "@/lib/auth/http";
import { requireConta } from "@/lib/auth/scope";
import { estadoDosAdmirados } from "@/lib/radar/perfis";
import { nichoDasPreferencias } from "@/lib/resultados/admirados";
import { carregarContexto } from "@/lib/workspace/contexto";
import { marcarCusto } from "@/lib/llm/medidor";

export const runtime = "nodejs";

/**
 * Estado de cada perfil que o founder admira: { estados: [{ usuario, estado: 'acompanhando' | 'a_conferir' |
 * 'nao_encontrado' }] }. Só lê. Sem nicho conhecido ainda, todos estão "a conferir".
 */
export async function GET() {
  try {
    const scope = await requireConta();
    marcarCusto({ workspaceId: scope.workspaceId, rota: "conta/admirados" });
    const { dados } = await carregarContexto(scope);
    const usuarios = dados?.perfis_admirados ?? [];
    if (!usuarios.length) return privateJson({ estados: [] });
    const nicho = nichoDasPreferencias(dados);
    const estados = nicho ? await estadoDosAdmirados({ nicho, usuarios }) : usuarios.map((usuario) => ({ usuario, estado: "a_conferir" as const }));
    return privateJson({ estados });
  } catch (error) { return privateError(error); }
}
