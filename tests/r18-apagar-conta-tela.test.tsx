// @vitest-environment jsdom
// Rodada 18 (Vitral): o botão de apagar a conta, no fim de Sobre você. Confirmação forte: o painel diz o que se perde e que não
// volta, e só libera o botão quando a pessoa digita o e-mail da conta. Roda contra um fetch de mentira (a sessão e a rota
// DELETE /api/conta/apagar); nenhum banco, nenhuma conta de verdade.
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ApagarConta } from "@/components/estudio/ApagarConta";
import { TelaMemoria } from "@/components/estudio/Memoria";
import Privacidade from "@/app/privacidade/page";
import { navegacao } from "@/lib/client/conta";

const EMAIL = "fundadora@exemplo.com.br";

type Chamada = { url: string; metodo: string; corpo: unknown };
let chamadas: Chamada[] = [];
let sessao: { status: number; corpo: unknown };
let apagar: (() => Promise<{ status: number; corpo: unknown }>) | null;

beforeEach(() => {
  chamadas = [];
  sessao = { status: 200, corpo: { enabled: true, authenticated: true, user: { email: EMAIL } } };
  apagar = async () => ({ status: 200, corpo: { ok: true } });
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const metodo = init?.method ?? "GET";
      chamadas.push({ url, metodo, corpo: typeof init?.body === "string" ? JSON.parse(init.body) : undefined });
      const r = url.startsWith("/api/auth/session") ? sessao : await apagar!();
      return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { "content-type": "application/json" } });
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const abrir = async () => {
  render(<ApagarConta />);
  const botao = await screen.findByRole("button", { name: /apagar minha conta/i });
  await waitFor(() => expect(chamadas.some((c) => c.url.startsWith("/api/auth/session"))).toBe(true));
  fireEvent.click(botao);
  return screen.findByLabelText(/digite o e-mail da conta/i) as Promise<HTMLInputElement>;
};
const confirmar = () => screen.getByRole("button", { name: /apagar tudo/i }) as HTMLButtonElement;
const apagou = () => chamadas.filter((c) => c.metodo === "DELETE");

describe("Apagar a minha conta: fechado", () => {
  it("só mostra o título e o botão discreto; nada é pedido ao servidor para apagar", async () => {
    render(<ApagarConta />);
    expect(await screen.findByRole("heading", { name: /sua conta/i })).toBeTruthy();
    expect(screen.getByRole("button", { name: /apagar minha conta/i })).toBeTruthy();
    expect(screen.queryByLabelText(/digite o e-mail da conta/i)).toBeNull();
    expect(apagou()).toHaveLength(0);
  });
});

describe("Apagar a minha conta: confirmação forte", () => {
  it("o painel diz o que se perde, que não volta e o que fica de fora", async () => {
    await abrir();
    const texto = document.body.textContent ?? "";
    expect(texto).toMatch(/não tem como desfazer/i);
    expect(texto).toMatch(/fotos, vídeos e áudios/i);
    expect(texto).toMatch(/pautas/i);
    expect(texto).toMatch(/posts que já saíram nas suas redes continuam lá/i);
    expect(texto).toMatch(/30 dias/);
    expect(texto).toContain(EMAIL);
  });

  it("o botão só libera com o e-mail da conta (sem diferenciar maiúsculas nem espaços nas pontas)", async () => {
    const campo = await abrir();
    expect(confirmar().disabled).toBe(true);
    fireEvent.change(campo, { target: { value: "outra@exemplo.com.br" } });
    expect(confirmar().disabled).toBe(true);
    fireEvent.change(campo, { target: { value: `  ${EMAIL.toUpperCase()} ` } });
    expect(confirmar().disabled).toBe(false);
    fireEvent.change(campo, { target: { value: "fundadora@exemplo" } });
    expect(confirmar().disabled).toBe(true);
  });

  it("sem o e-mail certo, clicar não manda nada", async () => {
    const campo = await abrir();
    fireEvent.change(campo, { target: { value: "errado" } });
    fireEvent.click(confirmar());
    await new Promise((r) => setTimeout(r, 20));
    expect(apagou()).toHaveLength(0);
  });

  it("Cancelar fecha o painel e limpa o que foi digitado", async () => {
    const campo = await abrir();
    fireEvent.change(campo, { target: { value: EMAIL } });
    fireEvent.click(screen.getByRole("button", { name: /cancelar/i }));
    expect(screen.queryByLabelText(/digite o e-mail da conta/i)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /apagar minha conta/i }));
    expect(((await screen.findByLabelText(/digite o e-mail da conta/i)) as HTMLInputElement).value).toBe("");
  });

  it("Esc também cancela e devolve o foco ao botão que abriu (teclado), mas não enquanto está apagando", async () => {
    const campo = await abrir();
    fireEvent.keyDown(campo, { key: "Escape" });
    expect(screen.queryByLabelText(/digite o e-mail da conta/i)).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name: /apagar minha conta/i })));
    apagar = () => new Promise(() => {});
    const campo2 = (await (async () => { fireEvent.click(screen.getByRole("button", { name: /apagar minha conta/i })); return screen.findByLabelText(/digite o e-mail da conta/i); })()) as HTMLInputElement;
    fireEvent.change(campo2, { target: { value: EMAIL } });
    fireEvent.click(confirmar());
    await waitFor(() => expect(apagou()).toHaveLength(1));
    fireEvent.keyDown(campo2, { key: "Escape" });
    expect(screen.queryByLabelText(/digite o e-mail da conta/i)).not.toBeNull();
  });

  it("sem saber o e-mail da conta (sessão não respondeu), não deixa apagar e diz o que fazer", async () => {
    sessao = { status: 503, corpo: { erro: "fora do ar", codigo: "dependency_unavailable" } };
    render(<ApagarConta />);
    fireEvent.click(await screen.findByRole("button", { name: /apagar minha conta/i }));
    await waitFor(() => expect(document.body.textContent).toMatch(/não conseguimos confirmar o e-mail/i));
    expect(screen.queryByRole("button", { name: /apagar tudo/i })?.hasAttribute("disabled") ?? true).toBe(true);
  });
});

describe("Apagar a minha conta: apagando", () => {
  it("manda DELETE /api/conta/apagar só com o e-mail, mostra o andamento e termina com o botão para o início", async () => {
    let soltar: (v: { status: number; corpo: unknown }) => void = () => {};
    apagar = () => new Promise((r) => (soltar = r));
    const ir = vi.spyOn(navegacao, "ir").mockImplementation(() => {});
    const campo = await abrir();
    fireEvent.change(campo, { target: { value: EMAIL } });
    fireEvent.click(confirmar());
    await waitFor(() => expect(apagou()).toHaveLength(1));
    expect(apagou()[0]).toMatchObject({ url: "/api/conta/apagar", corpo: { email: EMAIL } });
    expect(await screen.findByText(/apagando/i)).toBeTruthy();
    expect(screen.getByRole("status").textContent).toMatch(/apagando/i);
    soltar({ status: 200, corpo: { ok: true } });
    expect(await screen.findByText(/a sua conta foi apagada/i)).toBeTruthy();
    expect(screen.queryByLabelText(/digite o e-mail da conta/i)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /ir para o início/i }));
    expect(ir).toHaveBeenCalledWith("/");
  });

  it("clique duplo: só um pedido sai", async () => {
    apagar = () => new Promise(() => {});
    const campo = await abrir();
    fireEvent.change(campo, { target: { value: EMAIL } });
    fireEvent.click(confirmar());
    fireEvent.click(confirmar());
    await new Promise((r) => setTimeout(r, 20));
    expect(apagou()).toHaveLength(1);
  });

  it("o servidor recusa (e-mail não confere): mostra a frase dele, mantém o painel e deixa tentar de novo", async () => {
    apagar = async () => ({ status: 400, corpo: { erro: "O e-mail digitado não é o da conta.", codigo: "confirmacao_invalida" } });
    const campo = await abrir();
    fireEvent.change(campo, { target: { value: EMAIL } });
    fireEvent.click(confirmar());
    expect((await screen.findByRole("alert")).textContent).toMatch(/o e-mail digitado não é o da conta/i);
    expect(screen.queryByText(/a sua conta foi apagada/i)).toBeNull();
    expect(confirmar().disabled).toBe(false);
  });

  it("parou no meio (502): mostra a frase de tentar de novo, e não diz que apagou", async () => {
    apagar = async () => ({ status: 502, corpo: { erro: "Não deu para apagar a conta inteira agora. Tente de novo em instantes.", codigo: "apagar_incompleto" } });
    const campo = await abrir();
    fireEvent.change(campo, { target: { value: EMAIL } });
    fireEvent.click(confirmar());
    expect((await screen.findByRole("alert")).textContent).toMatch(/tente de novo em instantes/i);
    expect(screen.queryByText(/a sua conta foi apagada/i)).toBeNull();
    expect(confirmar().disabled).toBe(false);
  });

  it("a conferência recusou antes de começar (502 apagar_nao_comecou): mostra a frase do servidor", async () => {
    apagar = async () => ({ status: 502, corpo: { erro: "Não deu para apagar a sua conta agora e nada foi apagado. Tente de novo em instantes.", codigo: "apagar_nao_comecou" } });
    const campo = await abrir();
    fireEvent.change(campo, { target: { value: EMAIL } });
    fireEvent.click(confirmar());
    expect((await screen.findByRole("alert")).textContent).toMatch(/nada foi apagado/i);
  });

  it("sem internet: frase em português, sem texto técnico", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      chamadas.push({ url, metodo: init?.method ?? "GET", corpo: undefined });
      if (String(url).startsWith("/api/auth/session")) return new Response(JSON.stringify(sessao.corpo), { status: 200 });
      throw new TypeError("Failed to fetch");
    }));
    const campo = await abrir();
    fireEvent.change(campo, { target: { value: EMAIL } });
    fireEvent.click(confirmar());
    const alerta = (await screen.findByRole("alert")).textContent ?? "";
    expect(alerta).toMatch(/sem conexão/i);
    expect(alerta).not.toMatch(/failed to fetch|typeerror/i);
  });
});

describe("Apagar a minha conta: texto da tela", () => {
  it("sem travessão, sem 'grátis', 'free' ou 'gratuito', e sem a construção 'não é X, é Y'", async () => {
    await abrir();
    const texto = document.body.textContent ?? "";
    expect(texto).not.toContain("—");
    expect(texto).not.toMatch(/gr[aá]tis|\bfree\b|gratuit/i);
    expect(texto).not.toMatch(/não é [^.,;]{1,40}, é /i);
  });
});

describe("Apagar a minha conta: onde fica", () => {
  it("no fim da aba Sobre você, depois de tudo, com o botão discreto", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      if (String(url).startsWith("/api/auth/session")) return new Response(JSON.stringify(sessao.corpo), { status: 200 });
      if (String(url).startsWith("/api/conta/memoria?")) return new Response(JSON.stringify({ itens: [], estilo: {} }), { status: 200 });
      return new Response("{}", { status: 200 });
    }));
    const { container } = render(<TelaMemoria />);
    const titulo = await screen.findByRole("heading", { name: /sua conta/i });
    expect(screen.getByRole("button", { name: /apagar minha conta/i })).toBeTruthy();
    // É a última seção da página: nada vem depois dela.
    const raiz = titulo.closest("section")!;
    expect(raiz.parentElement?.lastElementChild).toBe(raiz);
    expect(container.contains(raiz)).toBe(true);
  });
});

describe("Política de Privacidade alinhada com o botão (LGPD, direito de apagar)", () => {
  const limpo = (t: string | null | undefined) => (t ?? "").replace(/\s+/g, " ").trim();
  const secao = (container: HTMLElement, n: number) => {
    const h2 = [...container.querySelectorAll("h2")].find((h) => h.textContent?.startsWith(`${n}. `))!;
    return limpo(h2.closest("section")?.textContent);
  };

  it("a seção 6 diz que a pessoa apaga a conta sozinha, em Sobre você, e o que fica depois", () => {
    const s = secao(render(<Privacidade />).container, 6);
    expect(s).toContain("Apagar minha conta");
    expect(s).toContain("em Sobre você");
    expect(s).toMatch(/registros de cobrança/);
    expect(s).toMatch(/cópias de segurança/i);
  });

  it("a seção 7 lista o botão entre o que se faz sozinho no app, e o e-mail para pedir segue valendo", () => {
    const s = secao(render(<Privacidade />).container, 7);
    expect(s).toContain("apagar a conta inteira");
    expect(s).toContain("Apagar minha conta");
    expect(s).toContain("Escreva para");
  });
});
