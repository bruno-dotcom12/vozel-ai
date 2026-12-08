import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

/**
 * Renova os cookies da sessão antes de renderizar e devolve o `sub` do token conferido (null sem sessão).
 * getClaims renova o token vencido (getSession) e confere a assinatura ES256 pela chave pública, sem ida à rede quando
 * o token vale: o proxy deixou de somar uma conferência de login a cada pedido. A autorização das rotas segue no getUser.
 */
export async function sessaoDoProxy(request: NextRequest): Promise<{ response: NextResponse; sub: string | null }> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return { response: NextResponse.next(), sub: null };

  let response = NextResponse.next({ request });
  const client = createServerClient(url, key, {
    cookies: {
      getAll() { return request.cookies.getAll(); },
      setAll(items, headers) {
        items.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        items.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        Object.entries(headers).forEach(([name, value]) => response.headers.set(name, value));
      },
    },
  });
  let sub: string | null = null;
  try {
    const { data } = await client.auth.getClaims();
    const s = data?.claims?.sub;
    sub = typeof s === "string" && s ? s : null;
  } catch { /* Route authorization fails closed. */ }
  response.headers.set("cache-control", "private, no-store, max-age=0");
  return { response, sub };
}

/** Refresh cookie tokens before rendering; route authorization still calls getUser. */
export async function refreshSession(request: NextRequest): Promise<NextResponse> {
  return (await sessaoDoProxy(request)).response;
}
