import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { appOrigin } from "@/lib/assinatura/config";
import { acessoLiberado } from "@/lib/auth/acesso";
import { identidadeLigada } from "@/lib/auth/conta";
import { apagarContaRecemCriada } from "@/lib/auth/convites";
import { CAMINHO_NOVA_SENHA, entrarCom, voltaSegura } from "@/lib/auth/retorno";
import { createSessionClient } from "@/lib/auth/server";

export const runtime = "nodejs";

/** Tipos de link aceitos aqui: login, confirmação do cadastro e recuperação de senha. Troca de e-mail não passa. */
const TIPOS: readonly EmailOtpType[] = ["email", "magiclink", "signup", "recovery"];

function irPara(caminho: string, origem: string): NextResponse {
  const res = NextResponse.redirect(new URL(caminho, origem), 303);
  res.headers.set("cache-control", "private, no-store, max-age=0");
  return res;
}

/**
 * Volta do link do e-mail (confirmação do cadastro, login, "Esqueci a senha") e do "Entrar com Google".
 * Com `code` (fluxo PKCE, o verificador está no cookie deste navegador) troca por sessão; com `token_hash` e `type`
 * (modelo de e-mail próprio, funciona em outro aparelho) confere o token.
 * - Recuperação de senha (type=recovery): vai para a página da senha nova, já com a sessão.
 * - O resto passa pelo portão (acessoLiberado). Sem convite: encerra a sessão, apaga a conta se ela acabou de nascer
 *   sem workspace (o Google cria a conta na primeira entrada) e leva para a lista de espera com o aviso do convite.
 * Link vencido, usado ou aberto em outro navegador volta para a tela de entrar com `entrar=falhou`.
 */
export async function GET(request: NextRequest) {
  let origem: string;
  try { origem = appOrigin(); } catch { origem = request.nextUrl.origin; }
  const busca = request.nextUrl.searchParams;
  const volta = voltaSegura(busca.get("volta"));
  if (!identidadeLigada()) return irPara(volta, origem);

  const tipo = busca.get("type") as EmailOtpType | null;
  const recuperacao = tipo === "recovery";
  const falhou = () => irPara(recuperacao ? entrarCom({ aba: "esqueci", entrar: "falhou" }) : entrarCom({ entrar: "falhou" }, volta), origem);
  if (busca.get("error") || busca.get("error_code")) return falhou();

  const code = busca.get("code");
  const tokenHash = busca.get("token_hash");
  let client: Awaited<ReturnType<typeof createSessionClient>>;
  let user: { id: string; created_at?: string | null };
  try {
    client = await createSessionClient();
    if (code && code.length <= 500) {
      const { error } = await client.auth.exchangeCodeForSession(code);
      if (error) return falhou();
    } else if (tokenHash && tokenHash.length <= 500 && tipo && TIPOS.includes(tipo)) {
      const { error } = await client.auth.verifyOtp({ token_hash: tokenHash, type: tipo });
      if (error) return falhou();
    } else {
      return falhou();
    }
    const { data, error } = await client.auth.getUser();
    if (error || !data.user) return falhou();
    user = data.user;
  } catch {
    return falhou();
  }

  if (recuperacao) return irPara(CAMINHO_NOVA_SENHA, origem);

  let liberado: boolean;
  try {
    liberado = await acessoLiberado(user);
  } catch {
    // Banco fora: não apaga ninguém nem derruba a sessão. O proxy e as rotas de IA conferem de novo.
    console.error("[confirmar] convite sem conferência; seguiu para o app");
    return irPara(volta, origem);
  }
  if (!liberado) {
    try { await client.auth.signOut({ scope: "local" }); } catch { /* sessão já caiu */ }
    await apagarContaRecemCriada(user);
    return irPara("/lista-de-espera?acesso=convite", origem);
  }
  return irPara(volta, origem);
}
