// @vitest-environment jsdom
// Rodada 11, Onda C: a aba Clientes da caixa (leads: nome, de qual post veio, o que pediu, quando, responder) e o
// número "posts que trouxeram cliente" no placar. A rota GET /api/conta/clientes é do Ocre (contrato-onda-c.ts); aqui,
// com servidor de mentira.
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { Clientes } from "@/components/estudio/Clientes";
import { Conversas } from "@/components/estudio/Conversas";
import { QuadroDoPlacar } from "@/components/estudio/PlacarDaSemana";
import type { LeadCliente } from "@/lib/caixa/contrato-onda-c";
import { placarSemanal } from "@/lib/reuniao/placar";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const lead = (x: Partial<LeadCliente>): LeadCliente => ({
  id: "l1", nome: "Ana Souza", perfil: "@anasouza", rede: "instagram", post_id: "a1-p2", analise_id: "a1", post_titulo: "3 passos para fechar o caixa",
  pedido: "Quanto custa para fazer isso na minha loja?", origem: "comentario", palavra: "PASSOS", conversa_id: "c1", mensagem_id: "m1",
  criado_em: new Date(Date.now() - 2 * 3600_000).toISOString(), estado: "novo", ...x,
});

function servidor(resposta: { status?: number; leads?: LeadCliente[]; posts_com_cliente?: number }) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      if (String(url).startsWith("/api/conta/clientes")) {
        return resposta.status ? { ok: false, status: resposta.status, json: async () => ({}) } : { ok: true, status: 200, json: async () => ({ leads: resposta.leads ?? [], posts_com_cliente: resposta.posts_com_cliente ?? 0 }) };
      }
      return { ok: true, status: 200, json: async () => ({ novas: 0, mensagens: [] }) };
    }),
  );
}

describe("aba Clientes", () => {
  it("lista quem pediu: nome, de qual post veio, o que pediu, quando e por onde chegou", async () => {
    servidor({ leads: [lead({}), lead({ id: "l2", nome: null, perfil: "@joao", origem: "dm", palavra: null, pedido: "Tem horário sábado?", mensagem_id: "m2" })], posts_com_cliente: 1 });
    render(<Clientes onResponder={() => {}} />);
    const lista = await screen.findByRole("list", { name: "Clientes" });
    const [a, b] = within(lista).getAllByRole("listitem");
    expect(within(a).getByText("Ana Souza")).toBeTruthy();
    expect(within(a).getByText(/3 passos para fechar o caixa/)).toBeTruthy();
    expect(within(a).getByText(/Quanto custa para fazer isso na minha loja/)).toBeTruthy();
    expect(within(a).getByText(/Comentou PASSOS/)).toBeTruthy();
    expect(within(a).getByText(/há 2 h/)).toBeTruthy();
    expect(within(b).getByText("@joao")).toBeTruthy();
    expect(within(b).getByText(/Mandou mensagem/)).toBeTruthy();
    expect(screen.getByText(/1 post trouxe cliente/)).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/—|grátis/i);
  });

  it("Responder leva para a conversa com o rascunho; lead do WhatsApp diz para responder por lá", async () => {
    const onResponder = vi.fn();
    servidor({ leads: [lead({}), lead({ id: "l3", origem: "whatsapp", mensagem_id: null, conversa_id: null, palavra: null })] });
    render(<Clientes onResponder={onResponder} />);
    const lista = await screen.findByRole("list", { name: "Clientes" });
    const [a, b] = within(lista).getAllByRole("listitem");
    fireEvent.click(within(a).getByRole("button", { name: "Responder" }));
    expect(onResponder).toHaveBeenCalledWith("m1");
    expect(within(b).queryByRole("button", { name: "Responder" })).toBeNull();
    expect(within(b).getByText(/responda por lá/)).toBeTruthy();
  });

  it("sem clientes (ou a rota ainda não existe), mostra o que vai aparecer aqui", async () => {
    for (const r of [{ leads: [] }, { status: 404 }]) {
      servidor(r);
      const { unmount } = render(<Clientes onResponder={() => {}} />);
      expect(await screen.findByText(/Quando alguém pedir preço, horário ou orçamento/)).toBeTruthy();
      unmount();
    }
  });
});

describe("Conversas com a aba Clientes", () => {
  it("as duas abas lado a lado; Clientes mostra os leads", async () => {
    servidor({ leads: [lead({})], posts_com_cliente: 1 });
    const estado = { caixa: { disponivel: true, mensagens: [] }, reler: vi.fn(), trocar: vi.fn(), disponivel: true, carregar: vi.fn() } as never;
    render(<Conversas estado={estado} />);
    const abas = screen.getByRole("tablist", { name: "Caixa" });
    const clientes = within(abas).getByRole("tab", { name: /Clientes/ });
    expect(within(abas).getByRole("tab", { name: "Conversas" }).getAttribute("aria-selected")).toBe("true");
    fireEvent.click(clientes);
    expect(clientes.getAttribute("aria-selected")).toBe("true");
    expect(await screen.findByText("Ana Souza")).toBeTruthy();
  });
});

describe("placar", () => {
  it("mostra quantos posts trouxeram cliente", () => {
    const placar = placarSemanal([], { sinais: [], dms: null });
    render(<QuadroDoPlacar placar={placar} postsComCliente={2} />);
    expect(screen.getByText(/2 posts trouxeram cliente/)).toBeTruthy();
  });
});
