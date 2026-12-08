import { clienteServicoAuth, ConvitesIndisponiveis } from "./convites";

/** Quem tenta entrar: o usuário do getUser (rotas) ou só o `sub` do token conferido (proxy). */
export type QuemEntra = { id?: string | null } | null | undefined;

/**
 * Portão único do app: sessão + e-mail verificado + convite ativo. Vale para o proxy (/app), as rotas de IA e a volta
 * do login (/auth/confirmar). Sem usuário, false na hora; com usuário, uma consulta ao banco (função acesso_liberado,
 * migração 202610010091), que confere o e-mail verificado e o convite pelo e-mail da conta, não pelo que veio no pedido.
 * Banco fora ou mal configurado: lança ConvitesIndisponiveis, e quem chama decide (rota de IA fecha, proxy deixa a rota
 * conferir, a volta do login não apaga ninguém).
 *
 * PAGAMENTO: quando a assinatura chegar, troque só a regra daqui (e a função acesso_liberado no banco) para
 * "assinatura ativa do workspace". Proxy, rotas de IA e /auth/confirmar já passam por este portão e não mudam.
 */
export async function acessoLiberado(user: QuemEntra): Promise<boolean> {
  const id = typeof user?.id === "string" ? user.id.trim() : "";
  if (!id || id.length > 64) return false;
  const { data, error } = await clienteServicoAuth().rpc("acesso_liberado", { p_user_id: id });
  if (error || typeof data !== "boolean") throw new ConvitesIndisponiveis();
  return data;
}

export { ConvitesIndisponiveis };
