import { z } from "zod";
import { acessoLiberado } from "@/lib/auth/acesso";
import { identidadeLigada } from "@/lib/auth/conta";
import { privateBody, privateError, privateJson, requireAppOrigin, PrivateHttpError } from "@/lib/auth/http";
import { emailDaConta, limiteDoProvedor, MSG_SEM_CONVITE } from "@/lib/auth/senha";
import { createSessionClient } from "@/lib/auth/server";
import { reserveFrequency } from "@/lib/workspace/frequency";

const schema = z.object({ email: emailDaConta, senha: z.string().min(1).max(200) }).strict();

const MSG_NAO_CONFERE = "E-mail ou senha não conferem. Confira e tente de novo, ou use \"Esqueci a senha\".";

/**
 * Entrar com e-mail e senha. E-mail ainda não confirmado vira uma mensagem clara (a tela oferece reenviar o link).
 * Depois de entrar, o portão: sem acesso liberado (sem convite), a sessão é encerrada na hora e a tela leva para a
 * lista de espera. Senha errada e conta inexistente dão a mesma resposta.
 */
export async function POST(request: Request): Promise<Response> {
  try {
    requireAppOrigin(request);
    if (!identidadeLigada()) throw new PrivateHttpError(503, "conta_disabled", "Entrar ainda não está disponível.");
    const parsed = schema.safeParse(await privateBody(request));
    if (!parsed.success) throw new PrivateHttpError(400, "invalid_input", "Confira o e-mail e a senha.");
    const { email, senha } = parsed.data;
    // Tentativas de senha: mesmo limite da conferência do código (10 por hora por endereço).
    await reserveFrequency("otp_verify", email);
    const client = await createSessionClient();
    const { error } = await client.auth.signInWithPassword({ email, password: senha });
    limiteDoProvedor(error);
    if (error?.code === "email_not_confirmed") {
      throw new PrivateHttpError(403, "email_nao_confirmado", "Falta confirmar o seu e-mail. Abra o link que mandamos na hora do cadastro ou peça outro.");
    }
    if (error?.code === "invalid_credentials" || error?.status === 400) throw new PrivateHttpError(400, "senha_errada", MSG_NAO_CONFERE);
    if (error) throw new PrivateHttpError(503, "dependency_unavailable", "O login está fora do ar agora. Tente de novo em instantes.");

    const { data, error: semUsuario } = await client.auth.getUser();
    if (semUsuario || !data.user) throw new PrivateHttpError(401, "unauthorized", "Sessão inválida ou expirada.");
    let liberado: boolean;
    try { liberado = await acessoLiberado(data.user); }
    catch { throw new PrivateHttpError(503, "dependency_unavailable", "Serviço temporariamente indisponível."); }
    if (!liberado) {
      try { await client.auth.signOut({ scope: "local" }); } catch { /* a tela leva para a lista de qualquer jeito */ }
      throw new PrivateHttpError(403, "sem_convite", MSG_SEM_CONVITE);
    }
    return privateJson({ ok: true, email: data.user.email ?? email });
  } catch (error) { return privateError(error); }
}
