import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({ getUser: vi.fn(), rpc: vi.fn(), signInWithOtp: vi.fn(), verifyOtp: vi.fn() }));
const ssr = vi.hoisted(() => ({ createServerClient: vi.fn() }));
vi.mock("@/lib/auth/server", () => ({ createSessionClient: vi.fn(async () => ({ auth, rpc: auth.rpc })) }));
vi.mock("@/lib/workspace/frequency", () => ({ reserveFrequency: vi.fn().mockResolvedValue(undefined) }));
vi.mock("@supabase/ssr", () => ({ createServerClient: ssr.createServerClient, createBrowserClient: vi.fn() }));

import { NextRequest } from "next/server";
import { contaLigada, identidadeLigada } from "@/lib/auth/conta";
import { requireConta, requireScope } from "@/lib/auth/scope";
import { createSessionClient } from "@/lib/auth/server";
import { POST as requestOtp } from "@/app/api/auth/otp/route";
import { POST as verifyOtp } from "@/app/api/auth/verify/route";
import { GET as getSession } from "@/app/api/auth/session/route";
import { proxy } from "@/proxy";

const WORKSPACE = "11111111-1111-4111-8111-111111111111";

beforeEach(() => {
  vi.stubEnv("APP_ORIGIN", "https://example.test");
  vi.stubEnv("BILLING_MODE", "disabled");
  vi.stubEnv("CONTA_ENABLED", "");
  for (const f of Object.values(auth)) f.mockReset();
  ssr.createServerClient.mockReset();
  vi.mocked(createSessionClient).mockClear();
});
afterEach(() => vi.unstubAllEnvs());

describe("flag da conta", () => {
  it("só liga com 1 ou true", () => {
    for (const v of ["", "0", "false", "sim", "yes"]) {
      vi.stubEnv("CONTA_ENABLED", v);
      expect(contaLigada(), v).toBe(false);
    }
    for (const v of ["1", "true", " TRUE "]) {
      vi.stubEnv("CONTA_ENABLED", v);
      expect(contaLigada(), v).toBe(true);
    }
  });

  it("identidade liga com assinatura sandbox ou conta, e modo de cobrança inválido não derruba", () => {
    expect(identidadeLigada()).toBe(false);
    vi.stubEnv("BILLING_MODE", "live");
    expect(identidadeLigada()).toBe(false);
    vi.stubEnv("CONTA_ENABLED", "1");
    expect(identidadeLigada()).toBe(true);
    vi.stubEnv("CONTA_ENABLED", "");
    vi.stubEnv("BILLING_MODE", "test");
    expect(identidadeLigada()).toBe(true);
  });
});

describe("requireConta e requireScope", () => {
  it("conta desligada: 503 claro, sem tocar no Supabase", async () => {
    vi.stubEnv("BILLING_MODE", "test");
    await expect(requireConta()).rejects.toMatchObject({ status: 503, code: "conta_disabled" });
    expect(createSessionClient).not.toHaveBeenCalled();
  });

  it("conta ligada não libera requireScope sem a assinatura", async () => {
    vi.stubEnv("CONTA_ENABLED", "1");
    await expect(requireScope()).rejects.toMatchObject({ status: 503, code: "billing_disabled" });
    expect(createSessionClient).not.toHaveBeenCalled();
  });

  it("conta ligada resolve usuário verificado e workspace sem BILLING_MODE=test", async () => {
    vi.stubEnv("CONTA_ENABLED", "1");
    auth.getUser.mockResolvedValue({ data: { user: { id: "user-1" } }, error: null });
    auth.rpc.mockResolvedValue({ data: WORKSPACE, error: null });
    await expect(requireConta()).resolves.toEqual({ userId: "user-1", workspaceId: WORKSPACE });
    expect(auth.rpc).toHaveBeenCalledWith("ensure_workspace");
  });

  it("conta ligada sem sessão válida: 401", async () => {
    vi.stubEnv("CONTA_ENABLED", "1");
    auth.getUser.mockResolvedValue({ data: { user: null }, error: new Error("invalid JWT") });
    await expect(requireConta()).rejects.toMatchObject({ status: 401 });
    expect(auth.rpc).not.toHaveBeenCalled();
  });
});

describe("rotas de login com a conta ligada", () => {
  const post = (path: string, body: unknown) => new Request(`https://example.test${path}`, {
    method: "POST", headers: { origin: "https://example.test" }, body: JSON.stringify(body),
  });

  it("com tudo desligado, OTP e verificação respondem 503 e a sessão diz desligada", async () => {
    expect((await requestOtp(post("/api/auth/otp", { email: "a@example.test" }))).status).toBe(503);
    expect((await verifyOtp(post("/api/auth/verify", { email: "a@example.test", code: "123456" }))).status).toBe(503);
    expect(await (await getSession()).json()).toEqual({ enabled: false, authenticated: false });
    expect(auth.signInWithOtp).not.toHaveBeenCalled();
  });

  it("com só a conta ligada, OTP, verificação e sessão funcionam", async () => {
    vi.stubEnv("CONTA_ENABLED", "1");
    auth.signInWithOtp.mockResolvedValue({ error: null });
    auth.verifyOtp.mockResolvedValue({ error: null });
    auth.getUser.mockResolvedValue({ data: { user: { id: "user-1", email: "a@example.test" } }, error: null });
    expect((await requestOtp(post("/api/auth/otp", { email: "a@example.test" }))).status).toBe(200);
    expect((await verifyOtp(post("/api/auth/verify", { email: "a@example.test", code: "123456" }))).status).toBe(200);
    expect(await (await getSession()).json()).toEqual({ enabled: true, authenticated: true, user: { id: "user-1", email: "a@example.test" } });
  });
});

describe("proxy", () => {
  it("renova a sessão em /api/conta quando só a conta está ligada", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://exemplo.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon");
    ssr.createServerClient.mockReturnValue({ auth: { getClaims: vi.fn().mockResolvedValue({ data: null, error: null }) } });
    const desligado = await proxy(new NextRequest("https://example.test/api/conta/contexto"));
    expect(desligado.headers.get("cache-control")).toBeNull();
    expect(ssr.createServerClient).not.toHaveBeenCalled();
    vi.stubEnv("CONTA_ENABLED", "1");
    const ligado = await proxy(new NextRequest("https://example.test/api/conta/contexto"));
    expect(ligado.headers.get("cache-control")).toContain("no-store");
    expect(ssr.createServerClient).toHaveBeenCalledTimes(1);
  });
});
