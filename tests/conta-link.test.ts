import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({ getUser: vi.fn(), signInWithOtp: vi.fn(), verifyOtp: vi.fn(), exchangeCodeForSession: vi.fn() }));
vi.mock("@/lib/auth/server", () => ({ createSessionClient: vi.fn(async () => ({ auth })) }));
vi.mock("@/lib/workspace/frequency", () => ({ reserveFrequency: vi.fn().mockResolvedValue(undefined) }));
// O portão do convite tem os próprios testes (tests/conta-acesso.test.ts); aqui a conta é de convidado.
vi.mock("@/lib/auth/acesso", () => ({ acessoLiberado: vi.fn().mockResolvedValue(true) }));

import { NextRequest } from "next/server";
import { GET as confirmar } from "@/app/auth/confirmar/route";
import { POST as requestOtp } from "@/app/api/auth/otp/route";
import { voltaComAviso, voltaSegura } from "@/lib/auth/retorno";
import { instagramDoFounder } from "@/lib/engine";
import { preferenciasSchema } from "@/lib/motor/contrato";

const abrir = (busca: string) => confirmar(new NextRequest(`https://example.test/auth/confirmar${busca}`));
const destino = (r: Response) => r.headers.get("location");

beforeEach(() => {
  vi.stubEnv("APP_ORIGIN", "https://example.test");
  vi.stubEnv("BILLING_MODE", "disabled");
  vi.stubEnv("CONTA_ENABLED", "1");
  for (const f of Object.values(auth)) f.mockReset();
  auth.getUser.mockResolvedValue({ data: { user: { id: "u1", email: "a@example.test" } }, error: null });
});
afterEach(() => vi.unstubAllEnvs());

describe("volta segura", () => {
  it("só aceita caminhos do app", () => {
    expect(voltaSegura("/app?url=recallo.com.br")).toBe("/app?url=recallo.com.br");
    expect(voltaSegura("/app")).toBe("/app");
    for (const ruim of ["https://outro.com/app", "//outro.com", "/admin", "/apple", "/app\\..", "", null, "/app x"]) expect(voltaSegura(ruim), String(ruim)).toBe("/app");
  });

  it("acrescenta o aviso sem perder a busca", () => {
    expect(voltaComAviso("/app?url=a.com", "entrar", "falhou")).toBe("/app?url=a.com&entrar=falhou");
    expect(voltaComAviso("/app", "entrar", "falhou")).toBe("/app?entrar=falhou");
  });
});

describe("pedido do código manda também o link de volta", () => {
  const post = (body: unknown) => new Request("https://example.test/api/auth/otp", { method: "POST", headers: { origin: "https://example.test" }, body: JSON.stringify(body) });

  it("usa APP_ORIGIN e guarda a página do app", async () => {
    auth.signInWithOtp.mockResolvedValue({ error: null });
    expect((await requestOtp(post({ email: "a@example.test", volta: "/app?url=recallo.com.br" }))).status).toBe(200);
    const url = new URL(auth.signInWithOtp.mock.calls[0][0].options.emailRedirectTo);
    expect(url.origin + url.pathname).toBe("https://example.test/auth/confirmar");
    expect(url.searchParams.get("volta")).toBe("/app?url=recallo.com.br");
  });

  it("volta de fora do app é ignorada", async () => {
    auth.signInWithOtp.mockResolvedValue({ error: null });
    await requestOtp(post({ email: "a@example.test", volta: "https://outro.com" }));
    expect(auth.signInWithOtp.mock.calls[0][0].options.emailRedirectTo).toBe("https://example.test/auth/confirmar");
  });
});

describe("/auth/confirmar", () => {
  it("troca o code do link por sessão e volta para o app", async () => {
    auth.exchangeCodeForSession.mockResolvedValue({ error: null });
    const r = await abrir("?code=abc&volta=%2Fapp%3Furl%3Drecallo.com.br");
    expect(r.status).toBe(303);
    expect(destino(r)).toBe("https://example.test/app?url=recallo.com.br");
    expect(auth.exchangeCodeForSession).toHaveBeenCalledWith("abc");
    expect(r.headers.get("cache-control")).toContain("no-store");
  });

  it("aceita token_hash e type (modelo de e-mail próprio)", async () => {
    auth.verifyOtp.mockResolvedValue({ error: null });
    const r = await abrir("?token_hash=h123&type=email");
    expect(destino(r)).toBe("https://example.test/app");
    expect(auth.verifyOtp).toHaveBeenCalledWith({ token_hash: "h123", type: "email" });
  });

  // Rodada 8: a falha vai para a tela de entrar (fora do /app, que com a criação fechada pede convite), com a volta.
  it("link vencido, tipo estranho ou erro do Supabase voltam para entrar com entrar=falhou", async () => {
    auth.exchangeCodeForSession.mockResolvedValue({ error: new Error("expired") });
    expect(destino(await abrir("?code=velho&volta=%2Fapp%3Furl%3Da.com"))).toBe("https://example.test/entrar?entrar=falhou&volta=%2Fapp%3Furl%3Da.com");
    expect(destino(await abrir("?token_hash=h&type=email_change"))).toBe("https://example.test/entrar?entrar=falhou");
    expect(auth.verifyOtp).not.toHaveBeenCalled();
    expect(destino(await abrir("?error=access_denied&error_code=otp_expired"))).toBe("https://example.test/entrar?entrar=falhou");
    expect(destino(await abrir(""))).toBe("https://example.test/entrar?entrar=falhou");
  });

  it("sessão que não se confirma também falha", async () => {
    auth.exchangeCodeForSession.mockResolvedValue({ error: null });
    auth.getUser.mockResolvedValue({ data: { user: null }, error: new Error("no") });
    expect(destino(await abrir("?code=abc"))).toBe("https://example.test/entrar?entrar=falhou");
  });

  it("volta para fora do app vira /app", async () => {
    auth.exchangeCodeForSession.mockResolvedValue({ error: null });
    expect(destino(await abrir("?code=abc&volta=%2F%2Foutro.com"))).toBe("https://example.test/app");
  });

  it("com login desligado, só leva de volta, sem tocar no Supabase", async () => {
    vi.stubEnv("CONTA_ENABLED", "");
    expect(destino(await abrir("?code=abc"))).toBe("https://example.test/app");
    expect(auth.exchangeCodeForSession).not.toHaveBeenCalled();
  });
});

describe("Instagram do founder no motor", () => {
  it("sem @ no onboarding, usa o do perfil da conta", () => {
    expect(instagramDoFounder(preferenciasSchema.parse({ perfis: { founder: { instagram: "@ana" } } }))).toBe("@ana");
    expect(instagramDoFounder(preferenciasSchema.parse({ founder: { instagram: "@digitado" }, perfis: { founder: { instagram: "@ana" } } }))).toBe("@digitado");
    expect(instagramDoFounder(null)).toBe("");
  });
});
