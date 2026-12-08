// Envio de e-mail pelo Resend (https://resend.com/docs/api-reference/emails/send-email). Só no servidor: a chave
// (RESEND_API_KEY, "re_...") vai no Authorization e nunca aparece em log. O fetch é injetável para os testes.

export const RESEND_URL = "https://api.resend.com/emails";

type Fetch = typeof fetch;
let fetchResend: Fetch = (...a) => fetch(...a);
/** Troca o fetch (testes). */
export function definirFetchResend(f: Fetch | null): void {
  fetchResend = f ?? ((...a) => fetch(...a));
}

export class ErroResend extends Error {
  constructor(readonly status: number, mensagem: string) {
    super(mensagem);
    this.name = "ErroResend";
  }
}

export interface EmailParaEnviar {
  para: string;
  assunto: string;
  html: string;
  texto: string;
  /** Cabeçalhos extras (List-Unsubscribe e List-Unsubscribe-Post). */
  cabecalhos?: Record<string, string>;
  /** O mesmo envio repetido (rede caiu no meio) não chega duas vezes: vale por 24 h no Resend. */
  idempotencia: string;
}

/** Remetente ("vozel.ai <nome@dominio>"), no domínio já verificado do SMTP do login: EMAIL_SEMANAL_REMETENTE. */
export function remetente(): string | null {
  return process.env.EMAIL_SEMANAL_REMETENTE?.trim() || null;
}

/** Envia e devolve o id do e-mail no Resend. */
export async function enviarEmail(e: EmailParaEnviar): Promise<string> {
  const chave = process.env.RESEND_API_KEY?.trim();
  const de = remetente();
  if (!chave || !de) throw new ErroResend(503, "Resend sem chave ou remetente.");
  const r = await fetchResend(RESEND_URL, {
    method: "POST",
    headers: { Authorization: `Bearer ${chave}`, "Content-Type": "application/json", "Idempotency-Key": e.idempotencia.slice(0, 256) },
    body: JSON.stringify({ from: de, to: [e.para], subject: e.assunto, html: e.html, text: e.texto, ...(e.cabecalhos ? { headers: e.cabecalhos } : {}) }),
    signal: AbortSignal.timeout(20_000),
  });
  const dados = (await r.json().catch(() => null)) as { id?: unknown; message?: unknown } | null;
  if (!r.ok || typeof dados?.id !== "string") throw new ErroResend(r.status, typeof dados?.message === "string" ? dados.message.slice(0, 200) : `HTTP ${r.status}`);
  return dados.id;
}
