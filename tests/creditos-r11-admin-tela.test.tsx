// @vitest-environment jsdom
// Rodada 11 (Forja): a tela /admin/creditos. Quem está acabando aparece primeiro e marcado; dar extra pede motivo;
// o preço de cada ação e o mensal padrão se editam ali.
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { CreditosAdmin } from "@/app/admin/creditos/CreditosAdmin";
import { ConvitesAdmin } from "@/app/admin/convites/ConvitesAdmin";

const painel = {
  contas: [
    { workspace_id: "aaaaaaaa-aaaa-4aaa-8aaa-000000000002", email: "bia@x.com", saldo: 5, mensal: 100, consumo: 95, renova_em: "2026-10-15T03:00:00Z", ciclo_desde: "2026-09-15T03:00:00Z", criado_em: "2026-09-02T00:00:00Z", acabando: true },
    { workspace_id: "aaaaaaaa-aaaa-4aaa-8aaa-000000000001", email: "ana@x.com", saldo: 80, mensal: 100, consumo: 20, renova_em: "2026-10-31T03:00:00Z", ciclo_desde: "2026-10-01T03:00:00Z", criado_em: "2026-09-01T00:00:00Z", acabando: false },
  ],
  precos: [{ acao: "pauta_nova", nome: "Pauta nova", creditos: 10 }, { acao: "capa_ia", nome: "Capa por IA", creditos: 2 }],
  mensal_padrao: 100,
};

function montarFetch() {
  const pedidos: { url: string; corpo: Record<string, unknown> | null }[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    pedidos.push({ url, corpo: init?.body ? JSON.parse(String(init.body)) : null });
    return new Response(JSON.stringify(init?.method === "POST" ? { ok: true } : painel), { status: 200 });
  }));
  return pedidos;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("/admin/creditos", () => {
  it("lista as contas com saldo, mensal e uso; quem está acabando vem marcado", async () => {
    montarFetch();
    render(<CreditosAdmin />);
    const bia = await screen.findByRole("listitem", { name: /bia@x.com/ });
    expect(within(bia).getByText(/acabando/i)).toBeTruthy();
    expect(within(bia).getByText(/5 de 100/)).toBeTruthy();
    expect(within(bia).getByText(/usou 95 neste mês/i)).toBeTruthy();
    const ana = screen.getByRole("listitem", { name: /ana@x.com/ });
    expect(within(ana).queryByText(/acabando/i)).toBeNull();
  });

  it("dar extra manda créditos, motivo e quem", async () => {
    const pedidos = montarFetch();
    render(<CreditosAdmin />);
    const bia = await screen.findByRole("listitem", { name: /bia@x.com/ });
    fireEvent.click(within(bia).getByRole("button", { name: /dar extra/i }));
    fireEvent.change(within(bia).getByLabelText(/créditos extras/i), { target: { value: "30" } });
    fireEvent.change(within(bia).getByLabelText(/motivo/i), { target: { value: "lançamento" } });
    fireEvent.click(within(bia).getByRole("button", { name: /^dar \d+|^confirmar/i }));
    await waitFor(() => expect(pedidos.some((p) => p.corpo?.acao === "extra")).toBe(true));
    expect(pedidos.find((p) => p.corpo?.acao === "extra")?.corpo).toMatchObject({ workspace_id: painel.contas[0].workspace_id, creditos: 30, motivo: "lançamento" });
  });

  it("muda o preço de uma ação e o mensal padrão", async () => {
    const pedidos = montarFetch();
    render(<CreditosAdmin />);
    const campo = await screen.findByLabelText(/pauta nova/i);
    fireEvent.change(campo, { target: { value: "12" } });
    fireEvent.click(screen.getByRole("button", { name: /salvar preços/i }));
    await waitFor(() => expect(pedidos.some((p) => p.corpo?.acao === "preco")).toBe(true));
    expect(pedidos.filter((p) => p.corpo?.acao === "preco").map((p) => p.corpo)).toEqual([expect.objectContaining({ acao_preco: "pauta_nova", creditos: 12 })]);
    fireEvent.change(screen.getByLabelText(/créditos por mês para contas novas/i), { target: { value: "120" } });
    fireEvent.click(screen.getByRole("button", { name: /salvar padrão/i }));
    await waitFor(() => expect(pedidos.some((p) => p.corpo?.acao === "padrao" && p.corpo?.mensal === 120)).toBe(true));
  });

  it("textos sem travessão e sem a palavra grátis", async () => {
    montarFetch();
    const { container } = render(<CreditosAdmin />);
    await screen.findByRole("listitem", { name: /bia@x.com/ });
    expect(container.textContent).not.toMatch(/—|grátis|free/i);
  });
});

describe("/admin/convites com créditos", () => {
  it("o campo mostra o padrão e manda os créditos mensais junto do convite", async () => {
    const pedidos: { corpo: Record<string, unknown> | null }[] = [];
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init?: RequestInit) => {
      pedidos.push({ corpo: init?.body ? JSON.parse(String(init.body)) : null });
      return new Response(JSON.stringify(init?.method === "POST" ? { ok: true, novos: 1, recebidos: 1, invalidos: [] } : { convites: [], semConvite: [], ativos: 0, mensal_padrao: 100 }), { status: 200 });
    }));
    render(<ConvitesAdmin />);
    const campo = await screen.findByLabelText(/créditos por mês/i);
    await waitFor(() => expect((campo as HTMLInputElement).placeholder).toMatch(/100/));
    fireEvent.change(screen.getByLabelText(/e-mails/i), { target: { value: "ana@x.com" } });
    fireEvent.change(campo, { target: { value: "40" } });
    fireEvent.click(screen.getByRole("button", { name: /^convidar$/i }));
    await waitFor(() => expect(pedidos.some((p) => p.corpo?.acao === "convidar")).toBe(true));
    expect(pedidos.find((p) => p.corpo?.acao === "convidar")?.corpo).toMatchObject({ texto: "ana@x.com", creditos_mensais: 40 });
  });
});
