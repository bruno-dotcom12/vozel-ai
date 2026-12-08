import { NextResponse, type NextRequest } from "next/server";
import { acessoLiberado } from "@/lib/auth/acesso";
import { identidadeLigada } from "@/lib/auth/conta";
import { refreshSession, sessaoDoProxy } from "@/lib/auth/proxy";
import { criacaoAberta } from "@/lib/criacao";

const ESPERA = "/lista-de-espera";

/** Redirecionamento temporário que leva junto os cookies renovados (para a sessão não se perder no caminho). */
function irPara(request: NextRequest, caminho: string, busca: Record<string, string> = {}, renovada?: NextResponse): NextResponse {
  const destino = new URL(caminho, request.url);
  for (const [k, v] of Object.entries(busca)) destino.searchParams.set(k, v);
  const res = NextResponse.redirect(destino, 307);
  if (renovada) {
    renovada.cookies.getAll().forEach((c) => res.cookies.set(c));
    res.headers.set("cache-control", "private, no-store, max-age=0");
  }
  return res;
}

/**
 * Porta do /app com a criação fechada (src/lib/criacao.ts). Antes era um redirect do next.config.ts; aqui dá para
 * deixar entrar quem tem conta. Sem sessão: lista de espera (o endereço do /app, com a busca, vai junto em `volta` para
 * o "Já tenho acesso: entrar" trazer de volta). Com sessão sem acesso liberado: lista de espera com o aviso do convite.
 * Custo: o token é conferido sem rede (getClaims) e o convite custa uma consulta ao banco só nas navegações do /app.
 * Banco fora: deixa abrir, porque a página não gasta IA e as rotas de IA conferem de novo (e lá a dúvida fecha).
 */
async function portaDoApp(request: NextRequest): Promise<NextResponse> {
  const volta = request.nextUrl.search ? { volta: `/app${request.nextUrl.search}` } : undefined;
  if (!identidadeLigada()) return irPara(request, ESPERA, volta);
  const { response, sub } = await sessaoDoProxy(request);
  if (!sub) return irPara(request, ESPERA, volta, response);
  try {
    if (!(await acessoLiberado({ id: sub }))) return irPara(request, ESPERA, { acesso: "convite" }, response);
  } catch {
    console.error("[proxy] convite sem conferência; o /app abriu e as rotas de IA conferem de novo");
  }
  return response;
}

// Com a assinatura e a conta desligadas (o padrão em produção), o proxy não faz nada nas rotas: nem Supabase, nem
// cookies, nem cache-control. Valor inválido de BILLING_MODE também não pode derrubar o /app: conta como desligado.
// A demo dos jurados chega no /app com ?banca= e passa direto, como no redirect antigo.
export async function proxy(request: NextRequest) {
  const { pathname, searchParams } = request.nextUrl;
  if ((pathname === "/app" || pathname === "/app/") && !criacaoAberta() && !searchParams.has("banca")) return portaDoApp(request);
  return identidadeLigada() ? refreshSession(request) : NextResponse.next();
}

export const config = { matcher: ["/api/auth/:path*", "/api/assinatura/:path*", "/api/conta/:path*", "/app/:path*"] };
