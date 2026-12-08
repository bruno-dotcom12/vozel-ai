// @vitest-environment jsdom
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { PautaDomingo } from "@/components/estudio/PautaDomingo";

type Estado = { ligado: boolean; hora: number; disponivel: boolean };
/** Servidor de mentira de /api/conta/email-semanal. `falhar` faz o próximo PATCH dar erro. */
function servidor(inicial: Estado | { status: number }, opcoes: { falhar?: boolean } = {}) {
  let estado = "status" in inicial ? null : { ...inicial };
  const chamadas: { metodo: string; corpo?: unknown }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init?: RequestInit) => {
      const metodo = init?.method ?? "GET";
      const corpo = init?.body ? JSON.parse(String(init.body)) : undefined;
      chamadas.push({ metodo, corpo });
      if (!estado) return { ok: false, status: (inicial as { status: number }).status, json: async () => ({}) };
      if (metodo === "PATCH") {
        if (opcoes.falhar) return { ok: false, status: 500, json: async () => ({ erro: "x" }) };
        estado = { ...estado, ...corpo };
      }
      return { ok: true, status: 200, json: async () => estado };
    }),
  );
  return { chamadas };
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Receber a pauta no domingo", () => {
  it("liga, escolhe o horário e diz quando chega", async () => {
    const s = servidor({ ligado: false, hora: 9, disponivel: true });
    render(<PautaDomingo />);
    const chave = await screen.findByRole("switch", { name: "Receber a pauta no domingo" });
    expect(chave.getAttribute("aria-checked")).toBe("false");
    expect(screen.queryByLabelText("Horário (de Brasília)")).toBeNull();

    fireEvent.click(chave);
    expect(await screen.findByText("Pronto. A pauta chega no domingo às 9h.")).toBeTruthy();
    expect(chave.getAttribute("aria-checked")).toBe("true");

    fireEvent.change(screen.getByLabelText("Horário (de Brasília)"), { target: { value: "18" } });
    expect(await screen.findByText("Pronto. A pauta chega no domingo às 18h.")).toBeTruthy();
    expect(s.chamadas.filter((c) => c.metodo === "PATCH").map((c) => c.corpo)).toEqual([{ ligado: true }, { hora: 18 }]);
    expect(document.getElementById("pauta-domingo")).toBeTruthy();
  });

  it("erro ao salvar volta ao que era e avisa", async () => {
    servidor({ ligado: true, hora: 9, disponivel: true }, { falhar: true });
    render(<PautaDomingo />);
    const chave = await screen.findByRole("switch", { name: "Receber a pauta no domingo" });
    fireEvent.click(chave);
    expect((await screen.findByRole("alert")).textContent).toBe("Não deu para salvar agora. Tente de novo.");
    expect(chave.getAttribute("aria-checked")).toBe("true");
  });

  it("envio desligado no servidor: explica e não deixa mexer", async () => {
    servidor({ ligado: false, hora: 9, disponivel: false });
    render(<PautaDomingo />);
    expect(await screen.findByText(/O envio por e-mail ainda não está ligado/)).toBeTruthy();
    expect(screen.queryByRole("switch")).toBeNull();
  });

  it("sem a rota ou sem sessão, o bloco não aparece", async () => {
    servidor({ status: 404 });
    const { container } = render(<PautaDomingo />);
    await waitFor(() => expect(container.innerHTML).toBe(""));
  });
});
