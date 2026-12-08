// "Receber a pauta no domingo": a opção da conta (GET e PATCH /api/conta/email-semanal). O envio é do cron.
import { pedirConta } from "./conta";

export interface EmailSemanal {
  ligado: boolean;
  /** Hora do envio no domingo, horário de Brasília (0 a 23). */
  hora: number;
  /** Falso quando o envio ainda não está ligado no servidor (flag ou chave faltando). */
  disponivel: boolean;
  motivo?: string;
}

export const HORA_PADRAO = 9;

export async function lerEmailSemanal(): Promise<EmailSemanal> {
  return normalizar(await pedirConta<Partial<EmailSemanal>>("/api/conta/email-semanal"));
}

export async function gravarEmailSemanal(mudanca: { ligado?: boolean; hora?: number }): Promise<EmailSemanal> {
  return normalizar(await pedirConta<Partial<EmailSemanal>>("/api/conta/email-semanal", { method: "PATCH", body: JSON.stringify(mudanca) }));
}

function normalizar(e: Partial<EmailSemanal>): EmailSemanal {
  const hora = Number.isInteger(e.hora) && e.hora! >= 0 && e.hora! <= 23 ? e.hora! : HORA_PADRAO;
  return { ligado: !!e.ligado, hora, disponivel: e.disponivel !== false, ...(e.motivo ? { motivo: e.motivo } : {}) };
}

/** "9h", "18h". */
export const rotuloHora = (h: number) => `${h}h`;
