// @vitest-environment jsdom
// Auditoria da noite (Prisma, P3 e ConvitesAdmin:211): revogar convite com confirmação na própria página (a janela do
// navegador travou o portal), "Quem está convidando" sempre começa em Bruno e o menu do admin com alvos de 44 px.
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { ConvitesAdmin } from "@/app/admin/convites/ConvitesAdmin";
import { EntrevistasAdmin } from "@/app/admin/entrevistas/EntrevistasAdmin";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  localStorage.clear();
});

const DADOS = { convites: [{ email: "ana@x.com", convidado_por: "Bruno", convidado_em: "2026-10-01T10:00:00.000Z", revogado_em: null, tem_conta: true }], semConvite: [], ativos: 1 };

function servidor() {
  const posts: Record<string, unknown>[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method === "POST") posts.push(JSON.parse(String(init.body)));
      return { ok: true, status: 200, json: async () => DADOS };
    }),
  );
  return posts;
}

describe("convites do admin", () => {
  it("Revogar pede confirmação na página, sem janela do navegador; Cancelar não revoga", async () => {
    const posts = servidor();
    const confirmar = vi.spyOn(window, "confirm");
    render(<ConvitesAdmin />);
    const linha = (await screen.findByText("ana@x.com")).closest("li")!;
    fireEvent.click(within(linha).getByRole("button", { name: "Revogar" }));
    expect(confirmar).not.toHaveBeenCalled();
    expect(within(linha).getByText(/perde o acesso ao app/)).toBeTruthy();
    const cancelar = within(linha).getByRole("button", { name: "Cancelar" });
    expect(document.activeElement).toBe(cancelar);
    fireEvent.click(cancelar);
    expect(within(linha).queryByText(/perde o acesso ao app/)).toBeNull();
    expect(posts).toHaveLength(0);
    fireEvent.click(within(linha).getByRole("button", { name: "Revogar" }));
    fireEvent.click(within(linha).getByRole("button", { name: "Sim, revogar" }));
    await waitFor(() => expect(posts).toEqual([{ acao: "revogar", email: "ana@x.com", quem: "Bruno" }]));
  });

  it("'Quem está convidando' começa em Bruno, mesmo com outro nome usado antes neste navegador", async () => {
    localStorage.setItem("vozel_convites_quem", "Prisma (auditoria)");
    servidor();
    render(<ConvitesAdmin />);
    expect((await screen.findByLabelText("Quem está convidando")) as HTMLInputElement).toHaveProperty("value", "Bruno");
  });
});

describe("menu do admin", () => {
  it("cada link do menu tem 44 px de altura", async () => {
    const { AdminShell } = await import("@/components/admin/AdminShell");
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false, status: 401, json: async () => ({}) })));
    render(
      <AdminShell titulo="Convites" subtitulo="">
        <p>conteúdo</p>
      </AdminShell>,
    );
    const nav = screen.getByRole("navigation");
    for (const a of within(nav).getAllByRole("link")) expect(a.className).toMatch(/\bmin-h-11\b/);
  });
});

describe("entrevistas do admin (reauditoria)", () => {
  it("remover pede confirmação na própria linha, sem janela do navegador", async () => {
    const chamadas: string[] = [];
    const lista = { entrevistas: [{ id: "e1", founder: "Jéssica", startup: "Pata Mansa" }], numeros: null, armazenamento: "supabase" };
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        if (init?.method === "DELETE") chamadas.push(String(url));
        return { ok: true, status: 200, json: async () => (init?.method === "DELETE" ? { ...lista, entrevistas: [] } : lista) };
      }),
    );
    const confirmar = vi.spyOn(window, "confirm");
    render(<EntrevistasAdmin />);
    const linha = (await screen.findByText("Jéssica")).closest("li")!;
    fireEvent.click(within(linha).getByRole("button", { name: "remover" }));
    expect(confirmar).not.toHaveBeenCalled();
    const cancelar = within(linha).getByRole("button", { name: "Cancelar" });
    expect(document.activeElement).toBe(cancelar);
    fireEvent.click(cancelar);
    expect(chamadas).toHaveLength(0);
    fireEvent.click(within(linha).getByRole("button", { name: "remover" }));
    fireEvent.click(within(linha).getByRole("button", { name: "Sim, remover" }));
    await waitFor(() => expect(chamadas).toEqual(["/api/admin/entrevistas?id=e1"]));
  });
});
