import { z } from "zod";
import { PrivateHttpError } from "./http";

// Conta com e-mail e senha: regras e mensagens que o cadastro, o login e a senha nova dividem.

/** Mínimo de 8 (decisão do Bruno). 72 é o teto do bcrypt do Supabase: acima disso o resto seria ignorado. */
export const senhaSchema = z.string().min(8).max(72);

export const emailDaConta = z.string().trim().toLowerCase().email().max(254);

export const MSG_SEM_CONVITE = "Por enquanto o vozel.ai está aberto só para convidados. Entre na lista de espera e avisamos quando abrir para você.";

export const MSG_CONFIRA_EMAIL = "Se o endereço puder receber, mandamos um e-mail com um link para confirmar a conta (ou, se você já tinha conta, para criar a sua senha). Olhe também a caixa de spam.";

export const MSG_SENHA_FRACA = "Essa senha é fácil de adivinhar. Use pelo menos 8 caracteres, misturando letras e números.";

/** Erro de limite do Supabase (429 ou os códigos de excesso) vira o 429 da casa, sem detalhe do provedor. */
export function limiteDoProvedor(error: { status?: number; code?: string } | null | undefined): void {
  if (!error) return;
  if (error.status === 429 || error.code === "over_request_rate_limit" || error.code === "over_email_send_rate_limit") {
    throw new PrivateHttpError(429, "rate_limited", "Muitas tentativas seguidas. Espere um pouco e tente de novo.");
  }
}
