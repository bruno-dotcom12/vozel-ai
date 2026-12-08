// Execução do servidor em nome de uma conta, sem sessão (o cron da pauta de domingo; depois, o WhatsApp). Nada de
// token, cookie ou sessão criados em nome do cliente: dentro de comoServidor, clientFor devolve o cliente de service
// role (as leituras filtram workspace_id no código, porque não passam pelo RLS) e serviceFor não confere sessão; as
// RPCs recebem p_actor_user_id = o dono do workspace e revalidam o dono como sempre. Só rotas protegidas (CRON_SECRET)
// podem abrir esse contexto.
import { AsyncLocalStorage } from "node:async_hooks";
import type { Scope } from "@/lib/assinatura/contrato";
import { comContaDoCusto } from "@/lib/llm/medidor";

const execucoes = new AsyncLocalStorage<{ userId: string; workspaceId: string }>();

/** A execução atual é do servidor para este escopo (mesma conta e mesmo dono)? */
export function execucaoDoServidor(scope: Pick<Scope, "userId" | "workspaceId">): boolean {
  const e = execucoes.getStore();
  return !!e && e.userId === scope.userId && e.workspaceId === scope.workspaceId;
}

/** Roda `fn` como o servidor para a conta (scope.userId é o dono do workspace, lido do banco por quem chama). */
export function comoServidor<T>(scope: Pick<Scope, "userId" | "workspaceId">, fn: () => Promise<T>): Promise<T> {
  // O livro de custos grava as chamadas de IA desta execução na conta (o cron e o retorno do VPS não têm sessão).
  return execucoes.run({ userId: scope.userId, workspaceId: scope.workspaceId }, () => comContaDoCusto({ workspaceId: scope.workspaceId }, fn));
}
