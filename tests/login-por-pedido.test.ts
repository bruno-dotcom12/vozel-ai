import { beforeEach, describe, expect, it, vi } from "vitest";

// Conta quantas vezes cada pedido confere o login na Supabase (auth.getUser é uma ida à rede).
// Cada pedido tem o próprio objeto de cookies (como no Next); dois pedidos nunca dividem a conferência.
const WORKSPACE = "11111111-1111-4111-8111-111111111111";
const USER = "22222222-2222-4222-8222-222222222222";
const m = vi.hoisted(() => ({ getUser: 0, cookies: {} as object, user: "" }));

function cadeia(): unknown {
  const resposta = { data: [], error: null, count: 0 };
  const alvo = () => cadeia();
  return new Proxy(alvo, {
    get(_, p) {
      if (p === "then") return (ok: (v: unknown) => unknown) => Promise.resolve(resposta).then(ok);
      return () => cadeia();
    },
    apply: () => cadeia(),
  });
}

vi.mock("next/headers", () => ({ cookies: async () => m.cookies }));
vi.mock("@supabase/ssr", () => ({
  createBrowserClient: vi.fn(),
  createServerClient: (_u: string, _k: string, o: { cookies: { setAll: (i: unknown[]) => void } }) => ({
    auth: {
      getUser: async () => { m.getUser++; return { data: { user: { id: m.user } }, error: null }; },
      _renovar: () => o.cookies.setAll([]),
    },
    rpc: async (nome: string) => (nome === "ensure_workspace" ? { data: WORKSPACE, error: null } : { data: [], error: null }),
    from: () => cadeia(),
  }),
}));
vi.mock("@supabase/supabase-js", () => ({ createClient: () => ({ rpc: async () => ({ data: [], error: null }), from: () => cadeia(), storage: { from: () => cadeia() } }) }));

import { createSessionClient } from "@/lib/auth/server";
import { GET as pautas } from "@/app/api/conta/pautas/route";

function novoPedido() { m.cookies = { getAll: () => [], set: () => {} }; m.getUser = 0; m.user = USER; }

beforeEach(() => {
  vi.stubEnv("CONTA_ENABLED", "1");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://exemplo.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "service");
  novoPedido();
});

describe("conferência de login por pedido", () => {
  it("GET /api/conta/pautas confere o login uma vez só", async () => {
    await pautas(new Request("https://example.test/api/conta/pautas"));
    expect(m.getUser).toBe(1);
  });

  it("pedidos diferentes conferem de novo, cada um com o seu usuário", async () => {
    const a = await (await createSessionClient()).auth.getUser();
    novoPedido();
    m.user = "33333333-3333-4333-8333-333333333333";
    const b = await (await createSessionClient()).auth.getUser();
    expect(m.getUser).toBe(1);
    expect(a.data.user?.id).toBe(USER);
    expect(b.data.user?.id).toBe("33333333-3333-4333-8333-333333333333");
  });

  it("cookie novo no mesmo pedido (login, saída, renovação) apaga a memória", async () => {
    const c = await createSessionClient();
    await c.auth.getUser();
    (c.auth as unknown as { _renovar: () => void })._renovar();
    await c.auth.getUser();
    expect(m.getUser).toBe(2);
  });
});
