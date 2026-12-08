import { billingMode } from "@/lib/assinatura/config";

/**
 * Conta (login por e-mail + contexto salvo no workspace), separada da assinatura.
 * Só no servidor: CONTA_ENABLED=1 (ou "true") liga. Qualquer outro valor, ou ausente, deixa desligada.
 */
export function contaLigada(): boolean {
  const valor = process.env.CONTA_ENABLED?.trim().toLowerCase();
  return valor === "1" || valor === "true";
}

/** Assinatura em sandbox. Modo inválido conta como desligado, sem derrubar quem pergunta. */
export function assinaturaLigada(): boolean {
  try { return billingMode() === "test"; } catch { return false; }
}

/** Login e sessão valem quando a assinatura (sandbox) ou a conta estiver ligada. */
export function identidadeLigada(): boolean {
  return assinaturaLigada() || contaLigada();
}
