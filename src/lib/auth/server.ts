import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

function publicConfig() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) throw new Error("Supabase Auth não configurado.");
  return { url, key };
}

type Cliente = ReturnType<typeof createServerClient>;
type Conferencia = ReturnType<Cliente["auth"]["getUser"]>;

// Uma conferência de login (auth.getUser, ida à rede) por pedido. A chave é o objeto de cookies do pedido, que o Next
// cria a cada pedido: dois pedidos nunca dividem a resposta. Cookie novo (login, saída, renovação) apaga a memória,
// e resposta com erro não fica guardada.
const conferencias = new WeakMap<object, Conferencia>();

/** Per-request anon client. The service-role store is never used for identity. */
export async function createSessionClient() {
  const { url, key } = publicConfig();
  const cookieStore = await cookies();
  const client = createServerClient(url, key, {
    cookies: {
      getAll() { return cookieStore.getAll(); },
      setAll(items) {
        conferencias.delete(cookieStore);
        items.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
      },
    },
  });
  const conferir = client.auth.getUser.bind(client.auth);
  client.auth.getUser = ((jwt?: string) => {
    if (jwt) return conferir(jwt);
    const guardada = conferencias.get(cookieStore);
    if (guardada) return guardada;
    const nova = conferir().then(
      (r) => { if (r.error || !r.data.user) conferencias.delete(cookieStore); return r; },
      (e) => { conferencias.delete(cookieStore); throw e; },
    ) as Conferencia;
    conferencias.set(cookieStore, nova);
    return nova;
  }) as Cliente["auth"]["getUser"];
  return client;
}
