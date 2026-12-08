// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { EntrarConta } from "@/components/onboarding/EntrarConta";
import { NovaSenha } from "@/components/onboarding/NovaSenha";
import { AvisoConvite, LinkEntrar } from "@/components/landing/AcessoConvite";
import type { ControleConta, FaseConta } from "@/components/onboarding/useConta";
import { navegacao } from "@/lib/client/conta";

type Resposta = { status?: number; corpo: unknown };
/** fetch de mentira que responde por caminho e guarda o que foi pedido. */
function rotas(mapa: Record<string, Resposta | ((init?: RequestInit) => Resposta)>) {
  const chamadas: { caminho: string; corpo: Record<string, unknown> | null }[] = [];
  const fn = vi.fn(async (entrada: string, init?: RequestInit) => {
    const caminho = String(entrada);
    chamadas.push({ caminho, corpo: typeof init?.body === "string" ? JSON.parse(init.body) : null });
    const r = mapa[caminho];
    const resp = typeof r === "function" ? r(init) : (r ?? { status: 404, corpo: { erro: "não achei" } });
    const status = resp.status ?? 200;
    return { ok: status >= 200 && status < 300, status, json: async () => resp.corpo };
  });
  vi.stubGlobal("fetch", fn);
  return { fn, chamadas };
}

function contaFalsa(fase: FaseConta = "fora"): ControleConta {
  return {
    fase,
    email: null,
    entrou: vi.fn(),
    sair: vi.fn(async () => {}),
    esperarConta: vi.fn(async () => null),
    salvar: vi.fn(),
    salvarAgora: vi.fn(async () => {}),
    salvarPerfis: vi.fn(),
  };
}

let assign: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_LOGIN_GOOGLE", "1");
  assign = vi.spyOn(navegacao, "ir").mockImplementation(() => {});
  window.history.replaceState(null, "", "/app?url=recallo.com.br");
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const preencher = (rotulo: RegExp | string, valor: string) => fireEvent.change(screen.getByLabelText(rotulo), { target: { value: valor } });

describe("tela de entrar (dentro do /app)", () => {
  it("sem o Google ligado (NEXT_PUBLIC_LOGIN_GOOGLE), o botão e o 'ou com e-mail' somem", () => {
    vi.stubEnv("NEXT_PUBLIC_LOGIN_GOOGLE", "");
    rotas({});
    render(<EntrarConta conta={contaFalsa()} />);
    expect(screen.queryByRole("button", { name: "Entrar com Google" })).toBeNull();
    expect(screen.queryByText("ou com e-mail")).toBeNull();
    expect(screen.getByLabelText(/e-mail/i)).toBeTruthy();
  });

  it("duas abas, Google no topo das duas, e o código por e-mail saiu", () => {
    rotas({});
    render(<EntrarConta conta={contaFalsa()} />);
    expect(screen.getByRole("heading", { name: "Entre para guardar suas respostas" })).toBeTruthy();
    const abas = screen.getAllByRole("tab");
    expect(abas.map((a) => a.textContent)).toEqual(["Entrar", "Criar conta"]);
    expect(abas[0].getAttribute("aria-selected")).toBe("true");
    expect(screen.getByRole("button", { name: "Entrar com Google" })).toBeTruthy();
    fireEvent.click(abas[1]);
    expect(screen.getByRole("heading", { name: "Crie sua conta" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Entrar com Google" })).toBeTruthy();
    expect(screen.queryByText(/código/i)).toBeNull();
    // Setas do teclado trocam de aba.
    fireEvent.keyDown(screen.getByRole("tab", { name: "Criar conta" }), { key: "ArrowLeft" });
    expect(screen.getByRole("tab", { name: "Entrar" }).getAttribute("aria-selected")).toBe("true");
  });

  it("entrar com senha: senha errada mostra o erro; senha certa avisa a conta", async () => {
    let tentativas = 0;
    const { chamadas } = rotas({
      "/api/auth/entrar": () =>
        ++tentativas === 1
          ? { status: 400, corpo: { codigo: "senha_errada", erro: "E-mail ou senha não conferem." } }
          : { corpo: { ok: true, email: "ana@recallo.com.br" } },
    });
    const conta = contaFalsa();
    render(<EntrarConta conta={conta} />);
    preencher("E-mail", "ana@");
    fireEvent.click(screen.getByRole("button", { name: "Entrar" }));
    expect(screen.getByRole("alert").textContent).toMatch(/Confira o e-mail/);
    expect(chamadas).toHaveLength(0);

    preencher("E-mail", "Ana@Recallo.com.br");
    preencher("Senha", "errada-123");
    fireEvent.click(screen.getByRole("button", { name: "Entrar" }));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toMatch(/não conferem/));
    expect(chamadas[0]).toEqual({ caminho: "/api/auth/entrar", corpo: { email: "Ana@Recallo.com.br", senha: "errada-123" } });

    fireEvent.click(screen.getByRole("button", { name: "Entrar" }));
    await waitFor(() => expect(conta.entrou).toHaveBeenCalledWith("ana@recallo.com.br"));
  });

  it("e-mail não confirmado oferece reenviar e leva para 'Confira seu e-mail'", async () => {
    const { chamadas } = rotas({
      "/api/auth/entrar": { status: 403, corpo: { codigo: "email_nao_confirmado", erro: "Falta confirmar o seu e-mail." } },
      "/api/auth/reenviar": { corpo: { ok: true } },
    });
    render(<EntrarConta conta={contaFalsa()} />);
    preencher("E-mail", "ana@recallo.com.br");
    preencher("Senha", "senha-boa-1");
    fireEvent.click(screen.getByRole("button", { name: "Entrar" }));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toMatch(/Falta confirmar/));
    fireEvent.click(screen.getByRole("button", { name: "Reenviar o e-mail" }));
    await screen.findByRole("heading", { name: "Confira seu e-mail" });
    expect(chamadas.at(-1)).toEqual({ caminho: "/api/auth/reenviar", corpo: { email: "ana@recallo.com.br", volta: "/app?url=recallo.com.br" } });
    expect((screen.getByRole("button", { name: /Reenviar o e-mail em \d+s/ }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("criar conta: confere nome, senha e termos; depois mostra 'Confira seu e-mail'", async () => {
    const { chamadas } = rotas({ "/api/auth/cadastro": { corpo: { ok: true } } });
    render(<EntrarConta conta={contaFalsa()} />);
    fireEvent.click(screen.getByRole("tab", { name: "Criar conta" }));
    fireEvent.click(screen.getByRole("button", { name: "Criar conta" }));
    expect(screen.getByRole("alert").textContent).toMatch(/como você se chama/);
    preencher("Seu nome", "Ana");
    preencher("E-mail", "ana@recallo.com.br");
    preencher("Senha", "curta");
    fireEvent.click(screen.getByRole("button", { name: "Criar conta" }));
    expect(screen.getByRole("alert").textContent).toMatch(/8 caracteres/);
    preencher("Senha", "senha-boa-1");
    fireEvent.click(screen.getByRole("button", { name: "Criar conta" }));
    expect(screen.getByRole("alert").textContent).toMatch(/aceita os termos/);
    expect(chamadas).toHaveLength(0);
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: "Criar conta" }));
    await screen.findByRole("heading", { name: "Confira seu e-mail" });
    expect(screen.getByText("ana@recallo.com.br")).toBeTruthy();
    expect(chamadas[0].corpo).toEqual({ nome: "Ana", email: "ana@recallo.com.br", senha: "senha-boa-1", termos: true, volta: "/app?url=recallo.com.br" });
  });

  it("criar conta sem convite aponta para a lista de espera", async () => {
    rotas({ "/api/auth/cadastro": { status: 403, corpo: { codigo: "sem_convite", erro: "Por enquanto o vozel.ai está aberto só para convidados." } } });
    render(<EntrarConta conta={contaFalsa()} />);
    fireEvent.click(screen.getByRole("tab", { name: "Criar conta" }));
    preencher("Seu nome", "Ana");
    preencher("E-mail", "ana@recallo.com.br");
    preencher("Senha", "senha-boa-1");
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: "Criar conta" }));
    const link = await screen.findByRole("link", { name: "Entrar na lista de espera" });
    expect(link.getAttribute("href")).toBe("/lista-de-espera#inscricao");
  });

  it("Google abre o endereço que o servidor devolveu", async () => {
    const { chamadas } = rotas({ "/api/auth/google": { corpo: { ok: true, url: "https://exemplo.supabase.co/auth/v1/authorize" } } });
    render(<EntrarConta conta={contaFalsa()} />);
    fireEvent.click(screen.getByRole("button", { name: "Entrar com Google" }));
    await waitFor(() => expect(assign).toHaveBeenCalledWith("https://exemplo.supabase.co/auth/v1/authorize"));
    expect(chamadas[0].corpo).toEqual({ volta: "/app?url=recallo.com.br" });
  });

  it("esqueci a senha: manda o link e confirma sem dizer se a conta existe", async () => {
    const { chamadas } = rotas({ "/api/auth/senha": { corpo: { ok: true } } });
    render(<EntrarConta conta={contaFalsa()} />);
    fireEvent.click(screen.getByRole("button", { name: "Esqueci a senha" }));
    await screen.findByRole("heading", { name: "Criar uma senha nova" });
    preencher("E-mail", "ana@recallo.com.br");
    fireEvent.click(screen.getByRole("button", { name: "Mandar o link" }));
    await screen.findByText(/Se houver uma conta com/);
    expect(chamadas[0]).toEqual({ caminho: "/api/auth/senha", corpo: { email: "ana@recallo.com.br" } });
  });

  it("link do e-mail vencido volta com aviso e o endereço fica limpo", () => {
    window.history.replaceState(null, "", "/app?url=recallo.com.br&entrar=falhou");
    rotas({});
    render(<EntrarConta conta={contaFalsa()} />);
    expect(screen.getByRole("alert").textContent).toMatch(/link do e-mail venceu/);
    expect(window.location.search).toBe("?url=recallo.com.br");
  });
});

describe("página /entrar (sem a conta do app)", () => {
  it("quem já tem sessão vai direto para a volta", async () => {
    window.history.replaceState(null, "", "/entrar?volta=%2Fapp%3Fpauta%3D1");
    rotas({ "/api/auth/session": { corpo: { enabled: true, authenticated: true, user: { email: "ana@recallo.com.br" } } } });
    render(<EntrarConta />);
    await waitFor(() => expect(assign).toHaveBeenCalledWith("/app?pauta=1"));
  });

  it("depois de entrar, vai para o /app; volta de fora do app é ignorada", async () => {
    window.history.replaceState(null, "", "/entrar?volta=https%3A%2F%2Foutro.com");
    rotas({ "/api/auth/session": { corpo: { enabled: true, authenticated: false } }, "/api/auth/entrar": { corpo: { ok: true, email: "ana@recallo.com.br" } } });
    render(<EntrarConta />);
    await screen.findByRole("heading", { name: "Entre no vozel.ai" });
    preencher("E-mail", "ana@recallo.com.br");
    preencher("Senha", "senha-boa-1");
    fireEvent.click(screen.getByRole("button", { name: "Entrar" }));
    await waitFor(() => expect(assign).toHaveBeenCalledWith("/app"));
  });

  it("login desligado no servidor: aviso no lugar do formulário", async () => {
    window.history.replaceState(null, "", "/entrar");
    rotas({ "/api/auth/session": { corpo: { enabled: false, authenticated: false } } });
    render(<EntrarConta />);
    await screen.findByRole("heading", { name: "Entrar ainda não está disponível" });
  });
});

describe("senha nova e lista de espera", () => {
  it("senha nova confere o tamanho e a repetição, e segue para o app", async () => {
    const { chamadas } = rotas({ "/api/auth/nova-senha": { corpo: { ok: true } } });
    render(<NovaSenha />);
    preencher("Senha nova", "senha-nova-1");
    preencher("Repita a senha", "outra-coisa");
    fireEvent.click(screen.getByRole("button", { name: "Salvar e entrar" }));
    expect(screen.getByRole("alert").textContent).toMatch(/não estão iguais/);
    preencher("Repita a senha", "senha-nova-1");
    fireEvent.click(screen.getByRole("button", { name: "Salvar e entrar" }));
    await waitFor(() => expect(assign).toHaveBeenCalledWith("/app"));
    expect(chamadas[0].corpo).toEqual({ senha: "senha-nova-1" });
  });

  it("link vencido na senha nova oferece pedir outro", async () => {
    rotas({ "/api/auth/nova-senha": { status: 401, corpo: { codigo: "unauthorized", erro: "O link venceu." } } });
    render(<NovaSenha />);
    preencher("Senha nova", "senha-nova-1");
    preencher("Repita a senha", "senha-nova-1");
    fireEvent.click(screen.getByRole("button", { name: "Salvar e entrar" }));
    const link = await screen.findByRole("link", { name: "Pedir outro link" });
    expect(link.getAttribute("href")).toBe("/entrar?aba=esqueci");
  });

  it("lista de espera: aviso do convite só com ?acesso=convite, e o link de entrar leva a volta", async () => {
    window.history.replaceState(null, "", "/lista-de-espera");
    const { unmount } = render(<AvisoConvite />);
    expect(screen.queryByText(/só para convidados/)).toBeNull();
    unmount();
    window.history.replaceState(null, "", "/lista-de-espera?acesso=convite");
    render(<AvisoConvite />);
    await screen.findByText(/liberado só para convidados/);
    window.history.replaceState(null, "", "/lista-de-espera?volta=%2Fapp%3Fpauta%3D1");
    render(<LinkEntrar />);
    await waitFor(() => expect(screen.getByRole("link", { name: "Já tenho acesso: entrar" }).getAttribute("href")).toBe("/entrar?volta=%2Fapp%3Fpauta%3D1"));
  });
});
