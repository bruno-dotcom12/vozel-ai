import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Supabase simulado: a sessão (anon + cookies) e a service role (convites, apagar conta), cada uma com o seu dublê.
const auth = vi.hoisted(() => ({
  getUser: vi.fn(),
  signUp: vi.fn(),
  signInWithPassword: vi.fn(),
  signInWithOAuth: vi.fn(),
  signInWithOtp: vi.fn(),
  signOut: vi.fn(),
  exchangeCodeForSession: vi.fn(),
  verifyOtp: vi.fn(),
  resend: vi.fn(),
  resetPasswordForEmail: vi.fn(),
  updateUser: vi.fn(),
}));
const servico = vi.hoisted(() => ({
  rpc: vi.fn(),
  workspaces: vi.fn(),
  deleteUser: vi.fn(),
}));
const ssr = vi.hoisted(() => ({ getClaims: vi.fn(), createServerClient: vi.fn() }));
vi.mock("@/lib/auth/server", () => ({ createSessionClient: vi.fn(async () => ({ auth })) }));
vi.mock("@/lib/workspace/frequency", () => ({ reserveFrequency: vi.fn().mockResolvedValue(undefined) }));
vi.mock("@supabase/supabase-js", () => ({
  createClient: vi.fn(() => ({
    rpc: servico.rpc,
    from: () => ({ select: () => ({ eq: () => ({ limit: servico.workspaces }) }) }),
    auth: { admin: { deleteUser: servico.deleteUser } },
  })),
}));
vi.mock("@supabase/ssr", () => ({ createServerClient: ssr.createServerClient, createBrowserClient: vi.fn() }));

import { NextRequest } from "next/server";
import { acessoLiberado } from "@/lib/auth/acesso";
import { acessoDaSessao, criacaoLiberada } from "@/lib/auth/acesso-sessao";
import { apagarContaRecemCriada, separarEmails } from "@/lib/auth/convites";
import { reserveFrequency } from "@/lib/workspace/frequency";
import { POST as cadastro } from "@/app/api/auth/cadastro/route";
import { POST as entrar } from "@/app/api/auth/entrar/route";
import { POST as reenviar } from "@/app/api/auth/reenviar/route";
import { POST as esqueci } from "@/app/api/auth/senha/route";
import { POST as novaSenha } from "@/app/api/auth/nova-senha/route";
import { POST as google } from "@/app/api/auth/google/route";
import { POST as otp } from "@/app/api/auth/otp/route";
import { GET as confirmar } from "@/app/auth/confirmar/route";
import { GET as adminGET, POST as adminPOST } from "@/app/api/admin/convites/route";
import { proxy } from "@/proxy";
import { MSG_CRIACAO_FECHADA } from "@/lib/criacao";
import { POST as analyzePOST } from "@/app/api/analyze/route";
import { POST as concorrentesPOST } from "@/app/api/concorrentes/route";
import { POST as imagemPOST } from "@/app/api/imagem/route";
import { POST as contextoPOST } from "@/app/api/contexto/route";
import { POST as materiaisPOST } from "@/app/api/materiais/route";

const USER = { id: "11111111-1111-4111-8111-111111111111", email: "ana@empresa.com.br", created_at: "2020-01-01T00:00:00.000Z" };
const ORIGEM = "https://example.test";

/** Respostas da service role por função do banco. */
function banco(respostas: Record<string, unknown>) {
  servico.rpc.mockImplementation(async (fn: string) => {
    const r = respostas[fn];
    if (r instanceof Error) return { data: null, error: { message: r.message } };
    return { data: r ?? null, error: r === undefined ? { message: "sem resposta" } : null };
  });
}

const post = (path: string, body: unknown) =>
  new Request(`${ORIGEM}${path}`, { method: "POST", headers: { origin: ORIGEM }, body: JSON.stringify(body) });

beforeEach(() => {
  vi.stubEnv("APP_ORIGIN", ORIGEM);
  vi.stubEnv("BILLING_MODE", "disabled");
  vi.stubEnv("CONTA_ENABLED", "1");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://exemplo.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "service");
  for (const f of Object.values(auth)) f.mockReset();
  for (const f of Object.values(servico)) f.mockReset();
  ssr.getClaims.mockReset();
  ssr.createServerClient.mockReset().mockImplementation(() => ({ auth: { getClaims: ssr.getClaims } }));
  vi.mocked(reserveFrequency).mockClear();
  auth.getUser.mockResolvedValue({ data: { user: USER }, error: null });
  auth.signOut.mockResolvedValue({ error: null });
  servico.workspaces.mockResolvedValue({ data: [], error: null });
  servico.deleteUser.mockResolvedValue({ data: {}, error: null });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("portão acessoLiberado", () => {
  it("sem usuário: false, sem ir ao banco", async () => {
    expect(await acessoLiberado(null)).toBe(false);
    expect(await acessoLiberado({ id: "" })).toBe(false);
    expect(servico.rpc).not.toHaveBeenCalled();
  });

  it("com usuário: o banco decide (e-mail verificado + convite ativo) pelo id da conta", async () => {
    banco({ acesso_liberado: true });
    expect(await acessoLiberado(USER)).toBe(true);
    expect(servico.rpc).toHaveBeenCalledWith("acesso_liberado", { p_user_id: USER.id });
    banco({ acesso_liberado: false });
    expect(await acessoLiberado(USER)).toBe(false);
  });

  it("banco fora ou sem service role: lança, para quem chama decidir", async () => {
    banco({ acesso_liberado: new Error("fora") });
    await expect(acessoLiberado(USER)).rejects.toThrow();
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
    await expect(acessoLiberado(USER)).rejects.toThrow();
  });

  it("sessão: login desligado, sem sessão ou banco fora fecham; convidado passa", async () => {
    banco({ acesso_liberado: true });
    expect(await acessoDaSessao()).toBe(true);
    auth.getUser.mockResolvedValueOnce({ data: { user: null }, error: new Error("sem sessão") });
    expect(await acessoDaSessao()).toBe(false);
    banco({ acesso_liberado: new Error("fora") });
    expect(await acessoDaSessao()).toBe(false);
    vi.stubEnv("CONTA_ENABLED", "");
    banco({ acesso_liberado: true });
    expect(await acessoDaSessao()).toBe(false);
  });

  it("criação aberta libera sem olhar a sessão", async () => {
    vi.stubEnv("NEXT_PUBLIC_CRIACAO_ABERTA", "1");
    expect(await criacaoLiberada()).toBe(true);
    expect(auth.getUser).not.toHaveBeenCalled();
  });
});

describe("cadastro com e-mail e senha", () => {
  const novo = { nome: "Ana", email: " Ana@Empresa.com.br ", senha: "senha-boa-1", termos: true };

  it("com convite: confere antes, cria a conta com o link de volta e pede para confirmar o e-mail", async () => {
    banco({ convite_ativo: true });
    auth.signUp.mockResolvedValue({ data: { user: { id: "x" }, session: null }, error: null });
    const r = await cadastro(post("/api/auth/cadastro", { ...novo, volta: "/app?url=empresa.com.br" }));
    expect(r.status).toBe(200);
    expect((await r.json()).message).toMatch(/link para confirmar/);
    expect(servico.rpc).toHaveBeenCalledWith("convite_ativo", { p_email: "ana@empresa.com.br" });
    const pedido = auth.signUp.mock.calls[0][0];
    expect(pedido.email).toBe("ana@empresa.com.br");
    expect(pedido.password).toBe("senha-boa-1");
    expect(pedido.options.data.nome).toBe("Ana");
    expect(pedido.options.data.termos_aceitos_em).toBeTruthy();
    const link = new URL(pedido.options.emailRedirectTo);
    expect(link.origin + link.pathname).toBe(`${ORIGEM}/auth/confirmar`);
    expect(link.searchParams.get("volta")).toBe("/app?url=empresa.com.br");
    expect(reserveFrequency).toHaveBeenCalledWith("otp_send", "ana@empresa.com.br");
  });

  it("sem convite: nada chega ao Auth e a resposta aponta para a lista de espera", async () => {
    banco({ convite_ativo: false });
    const r = await cadastro(post("/api/auth/cadastro", novo));
    expect(r.status).toBe(403);
    const corpo = await r.json();
    expect(corpo.codigo).toBe("sem_convite");
    expect(corpo.erro).toMatch(/lista de espera/);
    expect(auth.signUp).not.toHaveBeenCalled();
  });

  it("e-mail que já tem conta responde igual ao novo (não revela quem tem conta)", async () => {
    banco({ convite_ativo: true });
    auth.signUp.mockResolvedValueOnce({ data: { user: { id: "x", identities: [] }, session: null }, error: null });
    const existente = await (await cadastro(post("/api/auth/cadastro", novo))).json();
    auth.signUp.mockResolvedValueOnce({ data: { user: null, session: null }, error: { code: "user_already_exists", status: 422 } });
    const outro = await cadastro(post("/api/auth/cadastro", novo));
    expect(outro.status).toBe(200);
    expect(await outro.json()).toEqual(existente);
  });

  it("e-mail que já tem conta recebe o link de criar senha (o signUp não manda nada para conta confirmada)", async () => {
    banco({ convite_ativo: true });
    auth.resetPasswordForEmail.mockResolvedValue({ error: null });
    auth.signUp.mockResolvedValueOnce({ data: { user: { id: "x", identities: [] }, session: null }, error: null });
    const r = await cadastro(post("/api/auth/cadastro", novo));
    expect(r.status).toBe(200);
    expect((await r.json()).message).toMatch(/criar a sua senha/);
    expect(auth.resetPasswordForEmail).toHaveBeenCalledWith("ana@empresa.com.br", { redirectTo: `${ORIGEM}/auth/confirmar?type=recovery` });
  });

  it("conta nova não recebe o link de criar senha, só o de confirmar", async () => {
    banco({ convite_ativo: true });
    auth.signUp.mockResolvedValue({ data: { user: { id: "x", identities: [{ id: "i" }] }, session: null }, error: null });
    await cadastro(post("/api/auth/cadastro", novo));
    expect(auth.resetPasswordForEmail).not.toHaveBeenCalled();
  });

  it("signUp que devolve sessão (confirmação desligada): encerra, avisa no servidor e pede o e-mail", async () => {
    banco({ convite_ativo: true });
    const aviso = vi.spyOn(console, "warn").mockImplementation(() => {});
    auth.signUp.mockResolvedValue({ data: { user: { id: "x" }, session: { access_token: "t" } }, error: null });
    const r = await cadastro(post("/api/auth/cadastro", novo));
    expect(r.status).toBe(200);
    expect((await r.json()).message).toMatch(/confirmar a conta/);
    expect(auth.signOut).toHaveBeenCalled();
    expect(aviso.mock.calls[0][0]).toMatch(/Confirm email/);
  });

  it("senha curta, sem os termos ou sem nome: recusa antes de tudo", async () => {
    for (const [extra, codigo] of [[{ senha: "1234567" }, "senha_curta"], [{ termos: false }, "termos"], [{ nome: " " }, "nome"]] as const) {
      const r = await cadastro(post("/api/auth/cadastro", { ...novo, ...extra }));
      expect(r.status).toBe(400);
      expect((await r.json()).codigo).toBe(codigo);
    }
    expect(servico.rpc).not.toHaveBeenCalled();
    expect(auth.signUp).not.toHaveBeenCalled();
  });

  it("outra origem e login desligado não chegam ao banco", async () => {
    const r = await cadastro(new Request(`${ORIGEM}/api/auth/cadastro`, { method: "POST", headers: { origin: "https://evil.test" }, body: JSON.stringify(novo) }));
    expect(r.status).toBe(403);
    vi.stubEnv("CONTA_ENABLED", "");
    expect((await cadastro(post("/api/auth/cadastro", novo))).status).toBe(503);
    expect(servico.rpc).not.toHaveBeenCalled();
  });
});

describe("entrar com e-mail e senha", () => {
  const pedido = { email: "ana@empresa.com.br", senha: "senha-boa-1" };

  it("senha certa e convite: entra", async () => {
    auth.signInWithPassword.mockResolvedValue({ data: {}, error: null });
    banco({ acesso_liberado: true });
    const r = await entrar(post("/api/auth/entrar", pedido));
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ ok: true, email: USER.email });
    expect(auth.signInWithPassword).toHaveBeenCalledWith({ email: "ana@empresa.com.br", password: "senha-boa-1" });
    expect(auth.signOut).not.toHaveBeenCalled();
    expect(reserveFrequency).toHaveBeenCalledWith("otp_verify", "ana@empresa.com.br");
  });

  it("senha errada: mensagem clara, sem dizer se a conta existe", async () => {
    auth.signInWithPassword.mockResolvedValue({ data: {}, error: { code: "invalid_credentials", status: 400, message: "Invalid login credentials" } });
    const r = await entrar(post("/api/auth/entrar", pedido));
    expect(r.status).toBe(400);
    const corpo = await r.json();
    expect(corpo.codigo).toBe("senha_errada");
    expect(corpo.erro).toMatch(/não conferem/);
  });

  it("e-mail não confirmado: código próprio para a tela oferecer reenviar", async () => {
    auth.signInWithPassword.mockResolvedValue({ data: {}, error: { code: "email_not_confirmed", status: 400, message: "Email not confirmed" } });
    const r = await entrar(post("/api/auth/entrar", pedido));
    expect(r.status).toBe(403);
    const corpo = await r.json();
    expect(corpo.codigo).toBe("email_nao_confirmado");
    expect(corpo.erro).toMatch(/confirmar o seu e-mail/);
  });

  it("sem convite: encerra a sessão na hora", async () => {
    auth.signInWithPassword.mockResolvedValue({ data: {}, error: null });
    banco({ acesso_liberado: false });
    const r = await entrar(post("/api/auth/entrar", pedido));
    expect(r.status).toBe(403);
    expect((await r.json()).codigo).toBe("sem_convite");
    expect(auth.signOut).toHaveBeenCalled();
  });

  it("limite do provedor vira 429 sem detalhe", async () => {
    auth.signInWithPassword.mockResolvedValue({ data: {}, error: { status: 429, message: "detalhe interno" } });
    const r = await entrar(post("/api/auth/entrar", pedido));
    expect(r.status).toBe(429);
    expect(await r.text()).not.toContain("detalhe interno");
  });
});

describe("reenviar, esqueci a senha, senha nova e Google", () => {
  it("reenviar só manda e-mail com convite, e a resposta é sempre a mesma", async () => {
    banco({ convite_ativo: true });
    auth.resend.mockResolvedValue({ error: null });
    const com = await reenviar(post("/api/auth/reenviar", { email: "ana@empresa.com.br" }));
    expect(auth.resend).toHaveBeenCalledWith({ type: "signup", email: "ana@empresa.com.br", options: { emailRedirectTo: `${ORIGEM}/auth/confirmar` } });
    banco({ convite_ativo: false });
    const sem = await reenviar(post("/api/auth/reenviar", { email: "outro@empresa.com.br" }));
    expect(auth.resend).toHaveBeenCalledTimes(1);
    expect(await sem.json()).toEqual(await com.json());
  });

  it("esqueci a senha manda o link de volta com type=recovery", async () => {
    auth.resetPasswordForEmail.mockResolvedValue({ error: null });
    const r = await esqueci(post("/api/auth/senha", { email: "Ana@Empresa.com.br" }));
    expect(r.status).toBe(200);
    expect(auth.resetPasswordForEmail).toHaveBeenCalledWith("ana@empresa.com.br", { redirectTo: `${ORIGEM}/auth/confirmar?type=recovery` });
  });

  it("senha nova exige sessão e 8 caracteres", async () => {
    expect((await novaSenha(post("/api/auth/nova-senha", { senha: "curta" }))).status).toBe(400);
    auth.updateUser.mockResolvedValue({ data: {}, error: null });
    expect((await novaSenha(post("/api/auth/nova-senha", { senha: "senha-nova-1" }))).status).toBe(200);
    expect(auth.updateUser).toHaveBeenCalledWith({ password: "senha-nova-1" });
    auth.getUser.mockResolvedValue({ data: { user: null }, error: new Error("sem sessão") });
    expect((await novaSenha(post("/api/auth/nova-senha", { senha: "senha-nova-1" }))).status).toBe(401);
  });

  it("Google desligado (sem NEXT_PUBLIC_LOGIN_GOOGLE): a rota recusa sem chamar o Supabase", async () => {
    const r = await google(post("/api/auth/google", { volta: "/app" }));
    expect(r.status).toBe(503);
    expect(auth.signInWithOAuth).not.toHaveBeenCalled();
  });

  it("Google começa o PKCE no servidor e volta por /auth/confirmar", async () => {
    vi.stubEnv("NEXT_PUBLIC_LOGIN_GOOGLE", "1");
    auth.signInWithOAuth.mockResolvedValue({ data: { url: "https://exemplo.supabase.co/auth/v1/authorize?provider=google" }, error: null });
    const r = await google(post("/api/auth/google", { volta: "/app?pauta=abc" }));
    expect(r.status).toBe(200);
    expect((await r.json()).url).toMatch(/^https:\/\/exemplo\.supabase\.co/);
    const pedido = auth.signInWithOAuth.mock.calls[0][0];
    expect(pedido.provider).toBe("google");
    expect(pedido.options.skipBrowserRedirect).toBe(true);
    expect(pedido.options.redirectTo).toBe(`${ORIGEM}/auth/confirmar?volta=%2Fapp%3Fpauta%3Dabc`);
  });

  it("o código por e-mail não cria mais conta", async () => {
    auth.signInWithOtp.mockResolvedValue({ error: null });
    await otp(post("/api/auth/otp", { email: "ana@empresa.com.br" }));
    expect(auth.signInWithOtp.mock.calls[0][0].options.shouldCreateUser).toBe(false);
  });
});

describe("/auth/confirmar com o portão", () => {
  const abrir = (busca: string) => confirmar(new NextRequest(`${ORIGEM}/auth/confirmar${busca}`));
  const destino = (r: Response) => r.headers.get("location");

  it("convidado: troca o code e volta para o app", async () => {
    auth.exchangeCodeForSession.mockResolvedValue({ error: null });
    banco({ acesso_liberado: true });
    expect(destino(await abrir("?code=abc&volta=%2Fapp%3Fpauta%3D1"))).toBe(`${ORIGEM}/app?pauta=1`);
    expect(auth.signOut).not.toHaveBeenCalled();
  });

  it("Google sem convite: sai, apaga a conta que acabou de nascer e leva para a lista de espera", async () => {
    auth.exchangeCodeForSession.mockResolvedValue({ error: null });
    auth.getUser.mockResolvedValue({ data: { user: { ...USER, created_at: new Date().toISOString(), app_metadata: { provider: "google" } } }, error: null });
    banco({ acesso_liberado: false });
    const r = await abrir("?code=abc");
    expect(destino(r)).toBe(`${ORIGEM}/lista-de-espera?acesso=convite`);
    expect(auth.signOut).toHaveBeenCalledWith({ scope: "local" });
    expect(servico.deleteUser).toHaveBeenCalledWith(USER.id);
  });

  it("conta antiga ou com workspace nunca é apagada", async () => {
    auth.exchangeCodeForSession.mockResolvedValue({ error: null });
    banco({ acesso_liberado: false });
    expect(destino(await abrir("?code=abc"))).toBe(`${ORIGEM}/lista-de-espera?acesso=convite`);
    expect(servico.deleteUser).not.toHaveBeenCalled();
    servico.workspaces.mockResolvedValue({ data: [{ id: "w" }], error: null });
    expect(await apagarContaRecemCriada({ id: USER.id, created_at: new Date().toISOString() })).toBe(false);
    expect(servico.deleteUser).not.toHaveBeenCalled();
  });

  it("banco fora na volta: não apaga nem derruba, segue para o app (o proxy confere de novo)", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    auth.exchangeCodeForSession.mockResolvedValue({ error: null });
    auth.getUser.mockResolvedValue({ data: { user: { ...USER, created_at: new Date().toISOString() } }, error: null });
    banco({ acesso_liberado: new Error("fora") });
    expect(destino(await abrir("?code=abc"))).toBe(`${ORIGEM}/app`);
    expect(auth.signOut).not.toHaveBeenCalled();
    expect(servico.deleteUser).not.toHaveBeenCalled();
  });

  it("recuperação de senha vai para a página da senha nova, pelo code e pelo token_hash", async () => {
    auth.exchangeCodeForSession.mockResolvedValue({ error: null });
    expect(destino(await abrir("?code=abc&type=recovery"))).toBe(`${ORIGEM}/auth/nova-senha`);
    auth.verifyOtp.mockResolvedValue({ error: null });
    expect(destino(await abrir("?token_hash=h1&type=recovery"))).toBe(`${ORIGEM}/auth/nova-senha`);
    expect(auth.verifyOtp).toHaveBeenCalledWith({ token_hash: "h1", type: "recovery" });
    expect(servico.rpc).not.toHaveBeenCalled();
  });

  it("link de recuperação vencido volta para o 'Esqueci a senha'", async () => {
    auth.exchangeCodeForSession.mockResolvedValue({ error: new Error("expired") });
    expect(destino(await abrir("?code=velho&type=recovery"))).toBe(`${ORIGEM}/entrar?aba=esqueci&entrar=falhou`);
  });
});

describe("proxy na porta do /app com a criação fechada", () => {
  const abrir = (caminho: string) => proxy(new NextRequest(`${ORIGEM}${caminho}`));
  const destino = (r: Response) => r.headers.get("location");
  beforeEach(() => vi.stubEnv("NEXT_PUBLIC_CRIACAO_ABERTA", "0"));

  it("sem sessão: lista de espera (com a volta quando o /app tinha busca), sem ir ao banco", async () => {
    ssr.getClaims.mockResolvedValue({ data: null, error: null });
    expect(destino(await abrir("/app"))).toBe(`${ORIGEM}/lista-de-espera`);
    expect(destino(await abrir("/app?pauta=abc"))).toBe(`${ORIGEM}/lista-de-espera?volta=%2Fapp%3Fpauta%3Dabc`);
    expect(servico.rpc).not.toHaveBeenCalled();
  });

  it("com sessão sem convite: lista de espera com o aviso do convite", async () => {
    ssr.getClaims.mockResolvedValue({ data: { claims: { sub: USER.id } }, error: null });
    banco({ acesso_liberado: false });
    const r = await abrir("/app");
    expect(destino(r)).toBe(`${ORIGEM}/lista-de-espera?acesso=convite`);
    expect(servico.rpc).toHaveBeenCalledWith("acesso_liberado", { p_user_id: USER.id });
  });

  it("com convite: abre o /app, com os cookies renovados e sem cache", async () => {
    ssr.getClaims.mockResolvedValue({ data: { claims: { sub: USER.id } }, error: null });
    banco({ acesso_liberado: true });
    const r = await abrir("/app?url=empresa.com.br");
    expect(destino(r)).toBeNull();
    expect(r.headers.get("x-middleware-next")).toBe("1");
    expect(r.headers.get("cache-control")).toContain("no-store");
  });

  it("banco fora: deixa abrir (as rotas de IA conferem de novo)", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    ssr.getClaims.mockResolvedValue({ data: { claims: { sub: USER.id } }, error: null });
    banco({ acesso_liberado: new Error("fora") });
    expect(destino(await abrir("/app"))).toBeNull();
  });

  it("?banca= dos jurados passa direto, sem conferir convite", async () => {
    vi.stubEnv("CONTA_ENABLED", "");
    const r = await abrir("/app?url=recallo.com.br&banca=ana");
    expect(destino(r)).toBeNull();
    expect(ssr.createServerClient).not.toHaveBeenCalled();
  });

  it("login desligado: o /app leva para a lista de espera como no redirect antigo", async () => {
    vi.stubEnv("CONTA_ENABLED", "");
    expect(destino(await abrir("/app"))).toBe(`${ORIGEM}/lista-de-espera`);
    expect(ssr.createServerClient).not.toHaveBeenCalled();
  });

  it("criação aberta: o /app abre para todo mundo", async () => {
    vi.stubEnv("NEXT_PUBLIC_CRIACAO_ABERTA", "1");
    ssr.getClaims.mockResolvedValue({ data: null, error: null });
    expect(destino(await abrir("/app"))).toBeNull();
    expect(servico.rpc).not.toHaveBeenCalled();
  });
});

describe("rotas de IA com a criação fechada", () => {
  const pedir = (rota: string, body: object) =>
    new Request(`${ORIGEM}/api/${rota}`, { method: "POST", headers: { "content-type": "application/json", origin: ORIGEM }, body: JSON.stringify(body) });
  const rotas = [
    ["concorrentes", concorrentesPOST],
    ["imagem", imagemPOST],
    ["contexto", contextoPOST],
    ["materiais", materiaisPOST],
  ] as const;
  beforeEach(() => vi.stubEnv("NEXT_PUBLIC_CRIACAO_ABERTA", "0"));

  it("sem acesso liberado: 503 com a mensagem da criação fechada", async () => {
    banco({ acesso_liberado: false });
    for (const [rota, post] of rotas) {
      const r = await post(pedir(rota, {}));
      expect(r.status, rota).toBe(503);
      expect((await r.json()).erro, rota).toBe(MSG_CRIACAO_FECHADA);
    }
    expect((await analyzePOST(pedir("analyze", { url: "empresa-qualquer.com.br" }))).status).toBe(503);
  });

  it("com acesso liberado: passam do portão (e caem na validação de cada uma)", async () => {
    banco({ acesso_liberado: true });
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("sem rede no teste"); }));
    for (const [rota, post] of rotas) {
      const r = await post(pedir(rota, {}));
      expect(r.status, rota).not.toBe(503);
    }
    const a = await analyzePOST(pedir("analyze", { url: "empresa-qualquer.com.br" }));
    expect(a.status).not.toBe(503);
  });
});

describe("admin de convites", () => {
  const admin = (init: RequestInit = {}, senha = "segredo") =>
    new Request(`${ORIGEM}/api/admin/convites`, { ...init, headers: { "content-type": "application/json", "x-admin-password": senha } });
  beforeEach(() => vi.stubEnv("ADMIN_PASSWORD", "segredo"));

  it("só com a senha do admin", async () => {
    expect((await adminGET(admin({}, "errada"))).status).toBe(401);
    expect((await adminPOST(admin({ method: "POST", body: JSON.stringify({ acao: "convidar", texto: "a@b.com" }) }, ""))).status).toBe(401);
    expect(servico.rpc).not.toHaveBeenCalled();
  });

  it("lista convites e contas sem convite", async () => {
    banco({
      listar_convites: [{ email: "ana@empresa.com.br", convidado_por: "Bruno", convidado_em: "2026-10-01T10:00:00Z", revogado_em: null, tem_conta: true }],
      contas_sem_convite: [{ user_id: "u2", email: "velho@empresa.com.br", criado_em: "2026-09-01T10:00:00Z", ultimo_acesso: null, confirmado: true }],
    });
    const r = await adminGET(admin());
    expect(r.status).toBe(200);
    const d = await r.json();
    expect(d.ativos).toBe(1);
    expect(d.semConvite[0].email).toBe("velho@empresa.com.br");
  });

  it("convida os e-mails colados (minúsculos, sem repetir) e separa os inválidos", async () => {
    banco({ convidar_emails: 2 });
    const r = await adminPOST(admin({ method: "POST", body: JSON.stringify({ acao: "convidar", texto: "Ana@Empresa.com.br\nana@empresa.com.br\njoao@outra.com, nao-e-email", quem: "Bruno" }) }));
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ recebidos: 2, novos: 2, invalidos: ["nao-e-email"] });
    expect(servico.rpc).toHaveBeenCalledWith("convidar_emails", { p_emails: ["ana@empresa.com.br", "joao@outra.com"], p_quem: "Bruno" });
  });

  it("revoga um convite", async () => {
    banco({ revogar_convite: true });
    const r = await adminPOST(admin({ method: "POST", body: JSON.stringify({ acao: "revogar", email: "ana@empresa.com.br" }) }));
    expect(await r.json()).toEqual({ ok: true, revogado: true });
    expect(servico.rpc).toHaveBeenCalledWith("revogar_convite", { p_email: "ana@empresa.com.br", p_quem: "Bruno" });
  });

  it("banco sem a migração: 503 com o número da migração", async () => {
    banco({});
    const r = await adminGET(admin());
    expect(r.status).toBe(503);
    expect((await r.json()).erro).toMatch(/202610010091/);
  });

  it("separarEmails", () => {
    expect(separarEmails(" a@b.com;C@D.com.br\n\n<e@f.io> x ")).toEqual({ validos: ["a@b.com", "c@d.com.br", "e@f.io"], invalidos: ["x"] });
  });
});
