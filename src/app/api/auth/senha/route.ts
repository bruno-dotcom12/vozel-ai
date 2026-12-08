import { z } from "zod";
import { appOrigin } from "@/lib/assinatura/config";
import { identidadeLigada } from "@/lib/auth/conta";
import { privateBody, privateError, privateJson, requireAppOrigin, PrivateHttpError } from "@/lib/auth/http";
import { linkDeConfirmar } from "@/lib/auth/retorno";
import { emailDaConta, limiteDoProvedor } from "@/lib/auth/senha";
import { createSessionClient } from "@/lib/auth/server";
import { reserveFrequency } from "@/lib/workspace/frequency";

const schema = z.object({ email: emailDaConta }).strict();

/**
 * "Esqueci a senha": manda o link de recuperação, que volta por /auth/confirmar (type=recovery) e cai em
 * /auth/nova-senha com a sessão. Resposta sempre igual, exista a conta ou não.
 */
export async function POST(request: Request): Promise<Response> {
  try {
    requireAppOrigin(request);
    if (!identidadeLigada()) throw new PrivateHttpError(503, "conta_disabled", "Entrar ainda não está disponível.");
    const parsed = schema.safeParse(await privateBody(request));
    if (!parsed.success) throw new PrivateHttpError(400, "invalid_input", "Confira seu e-mail.");
    const { email } = parsed.data;
    await reserveFrequency("otp_send", email);
    const client = await createSessionClient();
    const { error } = await client.auth.resetPasswordForEmail(email, { redirectTo: linkDeConfirmar(appOrigin(), null, "recovery") });
    limiteDoProvedor(error);
    return privateJson({ ok: true, message: "Se houver uma conta com esse e-mail, mandamos um link para criar uma senha nova." });
  } catch (error) { return privateError(error); }
}
