import { z } from "zod";
import { appOrigin } from "@/lib/assinatura/config";
import { identidadeLigada } from "@/lib/auth/conta";
import { privateBody, privateError, privateJson, requireAppOrigin, PrivateHttpError } from "@/lib/auth/http";
import { linkDeConfirmar } from "@/lib/auth/retorno";
import { createSessionClient } from "@/lib/auth/server";

const schema = z.object({ volta: z.string().max(1000).optional() }).strict();

/**
 * "Entrar com Google": começa o fluxo PKCE no servidor (o verificador fica no cookie deste navegador) e devolve o
 * endereço do Google para a tela abrir. A volta é por /auth/confirmar, que troca o code por sessão e confere o convite.
 */
export async function POST(request: Request): Promise<Response> {
  try {
    requireAppOrigin(request);
    if (!identidadeLigada()) throw new PrivateHttpError(503, "conta_disabled", "Entrar ainda não está disponível.");
    // Provedor desligado no Supabase: o Google mostraria um erro em inglês. Mesmo interruptor do botão na tela.
    if (process.env.NEXT_PUBLIC_LOGIN_GOOGLE?.trim() !== "1") throw new PrivateHttpError(503, "google_disabled", "Entrar com Google ainda não está disponível. Use e-mail e senha.");
    const parsed = schema.safeParse(await privateBody(request));
    if (!parsed.success) throw new PrivateHttpError(400, "invalid_input", "Dados inválidos.");
    const client = await createSessionClient();
    const { data, error } = await client.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: linkDeConfirmar(appOrigin(), parsed.data.volta), skipBrowserRedirect: true },
    });
    if (error || !data?.url || !data.url.startsWith("https://")) {
      throw new PrivateHttpError(503, "dependency_unavailable", "O login com Google está fora do ar agora. Tente com e-mail e senha.");
    }
    return privateJson({ ok: true, url: data.url });
  } catch (error) { return privateError(error); }
}
