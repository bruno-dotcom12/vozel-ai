import { privateJson } from "@/lib/auth/http";
import { requireConta } from "@/lib/auth/scope";
import { listarRedes } from "@/lib/publicacao";
import { erroDePublicacao } from "@/lib/publicacao/http";
import { marcarCusto } from "@/lib/llm/medidor";

export const runtime = "nodejs";

/**
 * Suas redes: { disponivel, motivo?, contas: [{ id, rede, papel, situacao, situacao_motivo, nome, usuario, foto, conectado_em }] }. Sem a flag ou a
 * chave da Zernio, disponivel é false e motivo explica; as contas já conectadas continuam listadas.
 */
export async function GET() {
  try {
    const scope = await requireConta();
    marcarCusto({ workspaceId: scope.workspaceId, rota: "conta/redes" });
    const r = await listarRedes(scope);
    return privateJson({ ...r, contas: r.contas.map(({ conta_id: _c, ...c }) => { void _c; return c; }) });
  } catch (error) { return erroDePublicacao(error); }
}
