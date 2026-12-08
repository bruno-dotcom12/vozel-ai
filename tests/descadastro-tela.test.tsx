// @vitest-environment jsdom
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ConfirmarDescadastro } from "@/app/descadastro/ConfirmarDescadastro";

function servidor(respostas: { status: number; corpo: unknown }[]) {
  const chamadas: unknown[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init?: RequestInit) => {
      chamadas.push(JSON.parse(String(init?.body)));
      const r = respostas.shift() ?? { status: 200, corpo: { ok: true } };
      return { ok: r.status < 400, status: r.status, json: async () => r.corpo };
    }),
  );
  return chamadas;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Parar de receber (link do e-mail)", () => {
  it("descadastra ao abrir e diz o e-mail que saiu", async () => {
    const chamadas = servidor([{ status: 200, corpo: { ok: true, email: "b***@gmail.com" } }]);
    render(<ConfirmarDescadastro token="tok" />);
    expect(await screen.findByRole("heading", { name: "Pronto. Você não vai mais receber a pauta de domingo." })).toBeTruthy();
    expect(screen.getByText(/Tiramos b\*\*\*@gmail.com da lista/)).toBeTruthy();
    expect(chamadas[0]).toEqual({ t: "tok" });
  });

  it("link inválido explica; falha passageira deixa tentar de novo", async () => {
    servidor([{ status: 400, corpo: { erro: "x" } }]);
    render(<ConfirmarDescadastro token="ruim" />);
    expect((await screen.findByRole("alert")).textContent).toMatch(/Este link não é válido/);
    cleanup();

    servidor([{ status: 500, corpo: {} }, { status: 200, corpo: { ok: true } }]);
    render(<ConfirmarDescadastro token="tok" />);
    expect((await screen.findByRole("alert")).textContent).toMatch(/Tente de novo em alguns segundos/);
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(await screen.findByRole("heading", { name: /Pronto/ })).toBeTruthy();
  });

  it("sem código no link, não chama o servidor", async () => {
    const chamadas = servidor([]);
    render(<ConfirmarDescadastro token="" />);
    expect(screen.getByRole("heading", { name: "Falta o código do link" })).toBeTruthy();
    expect(chamadas).toHaveLength(0);
  });
});
