import { criacaoAberta } from "@/lib/criacao";
import { acessoLiberado } from "./acesso";
import { identidadeLigada } from "./conta";
import { createSessionClient } from "./server";

/**
 * Portão aplicado à sessão do pedido: login conferido no servidor (getUser) e acessoLiberado. Qualquer falha
 * (login desligado, sem sessão, banco fora) responde false: nas rotas que gastam IA, a dúvida fecha.
 */
export async function acessoDaSessao(): Promise<boolean> {
  if (!identidadeLigada()) return false;
  try {
    const client = await createSessionClient();
    const { data, error } = await client.auth.getUser();
    if (error || !data.user) return false;
    return await acessoLiberado(data.user);
  } catch {
    return false;
  }
}

/** Rotas de IA: criação aberta para todo mundo, ou fechada com a sessão de um convidado. */
export async function criacaoLiberada(): Promise<boolean> {
  return criacaoAberta() || acessoDaSessao();
}
