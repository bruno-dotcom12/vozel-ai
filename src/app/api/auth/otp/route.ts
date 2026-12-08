import { z } from "zod";
import { appOrigin } from "@/lib/assinatura/config";
import { privateBody, privateError, privateJson, requireAppOrigin, PrivateHttpError } from "@/lib/auth/http";
import { identidadeLigada } from "@/lib/auth/conta";
import { CAMINHO_CONFIRMAR, voltaSegura } from "@/lib/auth/retorno";
import { createSessionClient } from "@/lib/auth/server";
import { reserveFrequency } from "@/lib/workspace/frequency";

const schema = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  captchaToken: z.string().min(1).max(4096).optional(),
  /** Página do app para onde o link do e-mail leva de volta (só caminhos de /app). */
  volta: z.string().max(1000).optional(),
}).strict();

export async function POST(request: Request): Promise<Response> {
  try {
    requireAppOrigin(request);
    // Login vale com a assinatura (sandbox) ou com a conta ligada.
    if (!identidadeLigada()) throw new PrivateHttpError(503, "billing_disabled", "Assinatura indisponível.");
    const parsed = schema.safeParse(await privateBody(request));
    if (!parsed.success) throw new PrivateHttpError(400, "invalid_input", "Confira seu e-mail.");
    await reserveFrequency("otp_send", parsed.data.email);
    const client = await createSessionClient();
    // O e-mail pode trazer o código de 6 dígitos ou só o link (modelo padrão do Supabase). O link volta para
    // /auth/confirmar, que troca o código do link por sessão e leva de volta ao app.
    const retorno = new URL(CAMINHO_CONFIRMAR, appOrigin());
    const volta = voltaSegura(parsed.data.volta);
    if (volta !== "/app") retorno.searchParams.set("volta", volta);
    // O código não cria mais conta (Rodada 8): conta nova só pelo cadastro com convite. Quem já tem conta segue
    // recebendo o link; o portão do convite vale na volta, no /app e nas rotas de IA.
    const { error } = await client.auth.signInWithOtp({ email: parsed.data.email, options: {
      shouldCreateUser: false, emailRedirectTo: retorno.toString(),
      ...(parsed.data.captchaToken ? { captchaToken: parsed.data.captchaToken } : {}),
    } });
    if (error?.status === 429) throw new PrivateHttpError(429, "rate_limited", "Tente novamente mais tarde.");
    // Supabase may distinguish a missing account from an accepted address.
    // Return the same public result for either case; keep explicit rate limiting.
    return privateJson({ ok: true, message: "Se o endereço puder receber códigos, enviaremos um e-mail." });
  } catch (error) { return privateError(error); }
}
