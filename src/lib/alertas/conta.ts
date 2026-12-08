// A opção do founder para cada aviso por e-mail (Rodada 8), com sessão: leitura pelo RLS, escrita pela RPC
// salvar_avisos_founder (migração 202610010085), que confere o dono.
import type { Scope } from "@/lib/assinatura/contrato";
import { validScope } from "@/lib/workspace/drafts";
import { clientFor, serviceFor, unavailable } from "@/lib/workspace/repository";
import { AVISOS_PADRAO, avisosDisponiveis, type AvisosDaConta } from "./comum";

export type RespostaAvisos = AvisosDaConta & { disponivel: boolean; motivo?: string };

export async function lerAvisos(scope: Scope): Promise<RespostaAvisos> {
  validScope(scope);
  const client = await clientFor(scope);
  const { data, error } = await client.from("avisos_founder").select("reuniao, primeira_hora, linkedin_comentarios, perfis_alvo").eq("workspace_id", scope.workspaceId).maybeSingle();
  // Migração ainda não aplicada ou sem linha: vale o padrão (tudo ligado).
  const cfg = !error && data ? { ...AVISOS_PADRAO, ...(data as Partial<AvisosDaConta>) } : AVISOS_PADRAO;
  return { ...cfg, ...avisosDisponiveis() };
}

export async function salvarAvisos(scope: Scope, a: Partial<AvisosDaConta>): Promise<RespostaAvisos> {
  validScope(scope);
  const client = await serviceFor(scope);
  const { data, error } = await client.rpc("salvar_avisos_founder", {
    p_actor_user_id: scope.userId, p_workspace_id: scope.workspaceId,
    p_reuniao: a.reuniao ?? null, p_primeira_hora: a.primeira_hora ?? null, p_linkedin_comentarios: a.linkedin_comentarios ?? null, p_perfis_alvo: a.perfis_alvo ?? null,
  });
  if (error || !data) unavailable();
  const d = data as AvisosDaConta;
  return { reuniao: d.reuniao, primeira_hora: d.primeira_hora, linkedin_comentarios: d.linkedin_comentarios, perfis_alvo: d.perfis_alvo, ...avisosDisponiveis() };
}
