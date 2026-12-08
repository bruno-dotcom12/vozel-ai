import { z } from "zod";
import { appOrigin } from "@/lib/assinatura/config";
import { identidadeLigada } from "@/lib/auth/conta";
import { conviteAtivo } from "@/lib/auth/convites";
import { privateBody, privateError, privateJson, requireAppOrigin, PrivateHttpError } from "@/lib/auth/http";
import { linkDeConfirmar } from "@/lib/auth/retorno";
import { emailDaConta, limiteDoProvedor, MSG_CONFIRA_EMAIL, MSG_SEM_CONVITE, MSG_SENHA_FRACA, senhaSchema } from "@/lib/auth/senha";
import { createSessionClient } from "@/lib/auth/server";
import { TERMOS_VERSAO } from "@/lib/legal";
import { reserveFrequency } from "@/lib/workspace/frequency";

const schema = z.object({
  nome: z.string().trim().min(1).max(80),
  email: emailDaConta,
  senha: senhaSchema,
  termos: z.literal(true),
  /** Página do app para onde o link de confirmação leva de volta (só caminhos de /app). */
  volta: z.string().max(1000).optional(),
}).strict();

/**
 * Cadastro por e-mail e senha. Só convidados até o pagamento: o convite é conferido ANTES do signUp, e sem convite nada
 * chega ao Supabase Auth. A conta só fica pronta depois do link de confirmação ("Confirm email" ligado no painel).
 * Com convite, a resposta é a mesma exista a conta ou não (o Supabase devolve um usuário falso quando o e-mail já
 * existe), para não revelar quem tem conta. Conta que já existe e já foi confirmada não recebe nada do signUp: nesse
 * caso mandamos o link de criar senha (quem entrava só pelo código não tem senha), e a mensagem cobre os dois e-mails.
 */
export async function POST(request: Request): Promise<Response> {
  try {
    requireAppOrigin(request);
    if (!identidadeLigada()) throw new PrivateHttpError(503, "conta_disabled", "Criar conta ainda não está disponível.");
    const parsed = schema.safeParse(await privateBody(request, 4096));
    if (!parsed.success) {
      const campo = parsed.error.issues[0]?.path[0];
      if (campo === "senha") throw new PrivateHttpError(400, "senha_curta", "A senha precisa ter pelo menos 8 caracteres.");
      if (campo === "termos") throw new PrivateHttpError(400, "termos", "Para criar a conta, marque que você aceita os termos.");
      if (campo === "nome") throw new PrivateHttpError(400, "nome", "Conte como você se chama.");
      throw new PrivateHttpError(400, "invalid_input", "Confira seu e-mail.");
    }
    const { nome, email, senha, volta } = parsed.data;
    // Cada cadastro manda um e-mail: mesmo limite do pedido de código (5 por hora por endereço).
    await reserveFrequency("otp_send", email);

    let convidado: boolean;
    try { convidado = await conviteAtivo(email); }
    catch { throw new PrivateHttpError(503, "dependency_unavailable", "Serviço temporariamente indisponível."); }
    if (!convidado) throw new PrivateHttpError(403, "sem_convite", MSG_SEM_CONVITE);

    const client = await createSessionClient();
    const { data, error } = await client.auth.signUp({
      email,
      password: senha,
      options: {
        emailRedirectTo: linkDeConfirmar(appOrigin(), volta),
        data: { nome, termos_aceitos_em: new Date().toISOString(), termos_versao: TERMOS_VERSAO },
      },
    });
    limiteDoProvedor(error);
    if (error?.code === "weak_password") throw new PrivateHttpError(400, "senha_fraca", MSG_SENHA_FRACA);
    if (error && error.code !== "user_already_exists" && error.code !== "email_exists") {
      throw new PrivateHttpError(503, "dependency_unavailable", "Não deu para criar a conta agora. Tente de novo em instantes.");
    }
    const jaExiste = error?.code === "user_already_exists" || error?.code === "email_exists"
      || (Array.isArray(data?.user?.identities) && data.user.identities.length === 0);
    if (jaExiste) {
      // Falhar aqui não muda a resposta: ela tem de ser igual à da conta nova.
      try {
        const envio = await client.auth.resetPasswordForEmail(email, { redirectTo: linkDeConfirmar(appOrigin(), null, "recovery") });
        if (envio?.error) console.warn("[cadastro] conta existente: o link de criar senha não saiu", envio.error.status ?? "");
      } catch {
        console.warn("[cadastro] conta existente: o link de criar senha não saiu");
      }
    }
    if (data?.session) {
      // Sessão na hora = "Confirm email" desligado no Supabase. Ninguém entra sem confirmar: encerra e pede o e-mail.
      console.warn("[cadastro] o Supabase devolveu sessão no signUp: ligue \"Confirm email\" em Authentication > Sign In / Providers > Email");
      try { await client.auth.signOut({ scope: "local" }); } catch { /* segue: a tela pede para confirmar */ }
    }
    return privateJson({ ok: true, message: MSG_CONFIRA_EMAIL });
  } catch (error) { return privateError(error); }
}
