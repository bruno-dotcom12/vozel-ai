// @vitest-environment jsdom
// Fotos do founder por IA (regra da Lente, 30250bc): estilos sérios e de perfil só com 1 foto 'Sou eu' sem sorrir e 1 de
// lado. Com o consentimento ativo e falta_para_liberar, o pedido aparece onde a pessoa já está: no topo da entrevista
// da semana (junto do kit) e em Suas fotos, com o botão de mandar fotos. Some quando liberar.
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { atualizarPedidoRosto, lerPedidoRosto } from "@/components/estudio/pedidoRosto";
import { PedidoNaEntrevista } from "@/components/estudio/PedidoNaEntrevista";
import { SuasFotos } from "@/components/estudio/SuasFotos";
import { lerPedidoKit, limparPedidoKit } from "@/components/estudio/kit";
import type { PedidoKit } from "@/lib/motor/contrato";

const FALTA = "Para fotos sérias e de perfil, mande 1 foto sua sem sorrir e 1 de lado.";
const KIT: PedidoKit = { fotos: 2, numero: false, para: "o antes e depois desta semana", texto: "Para o antes e depois desta semana: mande 2 fotos, a de antes e a de depois." };

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  limparPedidoKit();
});

function servidor(rosto: Record<string, unknown> | { status: number }) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      if (String(url).startsWith("/api/conta/rosto")) {
        return "status" in rosto ? { ok: false, status: rosto.status, json: async () => ({}) } : { ok: true, status: 200, json: async () => rosto };
      }
      return { ok: true, status: 200, json: async () => ({ midias: [] }) };
    }),
  );
}
const estado = (x: Record<string, unknown>) => ({ consentimento: { dado: true, em: "2026-10-01T10:00:00.000Z", versao: "v" }, referencias: 2, limites: { por_hora: 8, por_mes: 40, usados_mes: 0 }, geradas: [], ...x });

describe("pedido das fotos sérias e de perfil", () => {
  it("só com consentimento ativo e algo faltando", async () => {
    servidor(estado({ falta_para_liberar: FALTA }));
    await atualizarPedidoRosto();
    expect(lerPedidoRosto()).toMatchObject({ texto: FALTA, fotos: 2 });
    servidor(estado({ falta_para_liberar: null }));
    await atualizarPedidoRosto();
    expect(lerPedidoRosto()).toBeNull();
    servidor(estado({ consentimento: { dado: false, em: null, versao: null }, falta_para_liberar: FALTA }));
    await atualizarPedidoRosto();
    expect(lerPedidoRosto()).toBeNull();
    servidor({ status: 404 });
    await atualizarPedidoRosto();
    expect(lerPedidoRosto()).toBeNull();
  });

  it("na entrevista da semana, junto do kit, cada um com o seu botão", () => {
    render(<PedidoNaEntrevista pedidos={[KIT]} extra={{ fotos: 2, numero: false, para: "liberar fotos sérias e de perfil", texto: FALTA }} />);
    expect(screen.getByText(KIT.texto)).toBeTruthy();
    expect(screen.getByText(FALTA)).toBeTruthy();
    const botoes = screen.getAllByRole("button", { name: "Mandar fotos" });
    expect(botoes).toHaveLength(2);
    fireEvent.click(botoes[1]);
    expect(lerPedidoKit()?.texto).toBe(FALTA);
  });

  it("na entrevista, só o pedido das fotos quando não há kit", () => {
    render(<PedidoNaEntrevista pedidos={[]} extra={{ fotos: 1, numero: false, para: "liberar fotos sérias", texto: "Para fotos sérias, mande 1 foto sua sem sorrir." }} />);
    expect(screen.getByText(/mande 1 foto sua sem sorrir/)).toBeTruthy();
  });

  it("em Suas fotos: a linha com o botão que abre a escolha de fotos; some quando liberar", async () => {
    servidor(estado({ falta_para_liberar: FALTA }));
    const { container } = render(<SuasFotos />);
    // A frase também aparece no bloco recolhido das fotos por IA, junto dos estilos: a linha nova é a do botão.
    expect((await screen.findAllByText(FALTA)).length).toBeGreaterThan(0);
    const campo = container.querySelector('input[type="file"]') as HTMLInputElement;
    const abrir = vi.spyOn(campo, "click").mockImplementation(() => {});
    fireEvent.click(screen.getByRole("button", { name: "Mandar fotos" }));
    expect(abrir).toHaveBeenCalled();
    servidor(estado({ falta_para_liberar: null }));
    await act(async () => {
      await atualizarPedidoRosto();
    });
    await waitFor(() => expect(screen.queryByRole("button", { name: "Mandar fotos" })).toBeNull());
  });
});
