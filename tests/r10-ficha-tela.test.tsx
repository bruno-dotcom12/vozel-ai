// @vitest-environment jsdom
// Rodada 10: "Sua história" em Sobre você (#ficha), a ficha fixa do founder; e o item do motor que pede a história
// leva até ela.
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { SuaHistoria } from "@/components/estudio/SuaHistoria";
import { RevisaoNiveis } from "@/components/estudio/RevisaoNiveis";
import { ITEM_FICHA } from "@/lib/memoria/ficha";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function servidor(ficha: Record<string, unknown> | null, opcoes: { status?: number } = {}) {
  const chamadas: { metodo: string; corpo?: unknown }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init?: RequestInit) => {
      const metodo = init?.method ?? "GET";
      const corpo = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
      chamadas.push({ metodo, corpo });
      if (opcoes.status) return { ok: false, status: opcoes.status, json: async () => ({}) };
      if (metodo === "PUT") return { ok: true, status: 200, json: async () => ({ ficha: { nome: corpo.nome ?? null, ano_inicio: corpo.ano_inicio ?? null, origem: corpo.origem ?? null, fonte: "founder" } }) };
      return { ok: true, status: 200, json: async () => ({ ficha }) };
    }),
  );
  return chamadas;
}

describe("Sua história", () => {
  it("mostra a ficha que veio da memória com o aviso para conferir", async () => {
    servidor({ nome: "Jairo", ano_inicio: 2019, origem: "Comecei consertando bicicleta na garagem.", fonte: "memoria" });
    const { container } = render(<SuaHistoria />);
    expect((await screen.findByLabelText("Seu nome")) as HTMLInputElement).toHaveProperty("value", "Jairo");
    expect(screen.getByLabelText("Ano em que começou")).toHaveProperty("value", "2019");
    expect(screen.getByLabelText("Como começou")).toHaveProperty("value", "Comecei consertando bicicleta na garagem.");
    expect(screen.getByText(/Tiramos do que você contou/)).toBeTruthy();
    expect(container.querySelector("section#ficha")).toBeTruthy();
  });

  it("escrita por você: sem o aviso", async () => {
    servidor({ nome: "Jairo", ano_inicio: 2019, origem: "Comecei na garagem.", fonte: "founder" });
    render(<SuaHistoria />);
    await screen.findByLabelText("Seu nome");
    expect(screen.queryByText(/Tiramos do que você contou/)).toBeNull();
  });

  it("salva o que o founder escreveu e confirma em português simples", async () => {
    const chamadas = servidor(null);
    render(<SuaHistoria />);
    fireEvent.change(await screen.findByLabelText("Seu nome"), { target: { value: "Daiane" } });
    fireEvent.change(screen.getByLabelText("Ano em que começou"), { target: { value: "2016" } });
    fireEvent.change(screen.getByLabelText("Como começou"), { target: { value: "Abri o ateliê na sala de casa." } });
    expect(screen.getByText("30 de 600")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(chamadas.find((c) => c.metodo === "PUT")?.corpo).toEqual({ nome: "Daiane", ano_inicio: 2016, origem: "Abri o ateliê na sala de casa." }));
    const ok = await screen.findByRole("status");
    expect(ok.textContent).toMatch(/próximos posts/);
    expect(ok.textContent).not.toMatch(/—|grátis/);
  });

  it("ano fora da faixa não vai ao servidor", async () => {
    const chamadas = servidor(null);
    render(<SuaHistoria />);
    fireEvent.change(await screen.findByLabelText("Ano em que começou"), { target: { value: "1850" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/1900/);
    expect(chamadas.some((c) => c.metodo === "PUT")).toBe(false);
  });

  it("sem a rota no servidor (sem conta), a seção some", async () => {
    servidor(null, { status: 404 });
    const { container } = render(<SuaHistoria />);
    await waitFor(() => expect(container.innerHTML).toBe(""));
  });
});

describe("item da história na revisão do post", () => {
  it("'Em que ano você começou e como foi?' ganha 'Preencher agora'", () => {
    const onPreencherFicha = vi.fn();
    render(<RevisaoNiveis itens={[{ texto: ITEM_FICHA, nivel: "sugestao" }]} onPreencherFicha={onPreencherFicha} />);
    fireEvent.click(screen.getByRole("button", { name: "Preencher agora" }));
    expect(onPreencherFicha).toHaveBeenCalled();
  });
});
