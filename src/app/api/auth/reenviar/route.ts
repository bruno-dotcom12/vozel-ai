import { z } from "zod";
import { appOrigin } from "@/lib/assinatura/config";
import { identidadeLigada } from "@/lib/auth/conta";
import { conviteAtivo } from "@/lib/auth/convites";
import { privateBody, privateError, privateJson, requireAppOrigin, PrivateHttpError } from "@/lib/auth/http";
import { linkDeConfirmar } from "@/lib/auth/retorno";
import { emailDaConta, limiteDoProvedor, MSG_CONFIRA_EMAIL } from "@/lib/auth/senha";
import { createSessionClient } from "@/lib/auth/server";
import { reserveFrequency } from "@/lib/workspace/frequency";

const schema = z.object({ email: emailDaConta, volta: z.string().max(1000).optional() }).strict();

/**
 * Reenvia o link de confirmação do cadastro. Resposta sempre igual (não diz se a conta existe nem se tem convite);
 * sem convite, nenhum e-mail sai.
 */
export async function POST(request: Request): Promise<Response> {
  try {
    requireAppOrigin(request);
    if (!identidadeLigada()) throw new PrivateHttpError(503, "conta_disabled", "Criar conta ainda não está disponível.");
    const parsed = schema.safeParse(await privateBody(request));
    if (!parsed.success) throw new PrivateHttpError(400, "invalid_input", "Confira seu e-mail.");
    const { email, volta } = parsed.data;
    await reserveFrequency("otp_send", email);
    let convidado = false;
    try { convidado = await conviteAtivo(email); } catch { /* sem conferência, não manda */ }
    if (convidado) {
      const client = await createSessionClient();
      const { error } = await client.auth.resend({ type: "signup", email, options: { emailRedirectTo: linkDeConfirmar(appOrigin(), volta) } });
      limiteDoProvedor(error);
    }
    return privateJson({ ok: true, message: MSG_CONFIRA_EMAIL });
  } catch (error) { return privateError(error); }
}
