import type { Scope } from "@/lib/assinatura/contrato";
import { z } from "zod";
import { PrivateHttpError } from "./http";
import { assinaturaLigada, contaLigada } from "./conta";
import { createSessionClient } from "./server";

/** Usuário verificado no servidor (getUser) e workspace da RPC. Quem chama decide a flag antes. */
async function escopoDaSessao(): Promise<Scope> {
  let client: Awaited<ReturnType<typeof createSessionClient>>;
  try { client = await createSessionClient(); }
  catch { throw new PrivateHttpError(503, "dependency_unavailable", "Identidade temporariamente indisponível."); }

  let userId: string | undefined;
  try {
    const { data, error } = await client.auth.getUser();
    if (error || !data.user?.id) throw new PrivateHttpError(401, "unauthorized", "Sessão inválida ou expirada.");
    userId = data.user.id;
  } catch (error) {
    if (error instanceof PrivateHttpError) throw error;
    throw new PrivateHttpError(503, "dependency_unavailable", "Identidade temporariamente indisponível.");
  }

  try {
    const { data, error } = await client.rpc("ensure_workspace");
    if (error || !z.uuid().safeParse(data).success) throw new Error("workspace unavailable");
    return { userId, workspaceId: data };
  } catch {
    throw new PrivateHttpError(503, "dependency_unavailable", "Workspace temporariamente indisponível.");
  }
}

export async function requireScope(): Promise<Scope> {
  // Assinatura desligada: rascunhos, status e portal ficam indisponíveis antes de tocar no Supabase.
  if (!assinaturaLigada()) throw new PrivateHttpError(503, "billing_disabled", "Assinatura indisponível.");
  return escopoDaSessao();
}

/** Mesmo escopo de requireScope, mas liberado pela conta (CONTA_ENABLED), sem depender da assinatura. */
export async function requireConta(): Promise<Scope> {
  // Conta desligada: nada de Supabase, e a mensagem diz o motivo.
  if (!contaLigada()) throw new PrivateHttpError(503, "conta_disabled", "Salvar na conta ainda não está disponível.");
  return escopoDaSessao();
}
