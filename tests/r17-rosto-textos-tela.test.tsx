// @vitest-environment jsdom
// Rodada 17, Fase 2 (Vitral), Frente C: os textos de tela do rosto do founder nos posts (decisões do Bruno em
// docs/rodada-17/decisoes-rosto-bruno.md). Sem selo na arte e nada para o público: só o que o founder lê, na conta dele.
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QuemApareceNasImagens } from "@/components/estudio/QuemApareceNasImagens";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function contexto(quem?: string) {
  let atual = { dados: quem ? { quem_aparece: quem } : {}, versao: 1 };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method === "PUT") {
        const corpo = JSON.parse(String(init.body));
        atual = { dados: corpo.dados, versao: atual.versao + 1 };
      }
      return { ok: true, status: 200, json: async () => atual };
    }),
  );
}

describe("Quem aparece nas imagens", () => {
  it("Automático: o rosto vale na capa dos posts que são seus, com foto de verdade ou criada com IA que ele aprovou", async () => {
    contexto();
    const { container } = render(<QuemApareceNasImagens />);
    await screen.findByRole("radiogroup");
    expect(screen.getByText("Você aparece na capa dos posts que são seus, com uma foto sua de verdade ou uma criada com IA que você aprovou. Nos posts da empresa, pessoas criadas por IA.")).toBeTruthy();
    expect(container.textContent).not.toMatch(/—|selo|metadado/i);
  });

  it("Eu: nas capas e onde o post pede alguém; sem foto marcada como Sou eu, a imagem sai sem rosto", async () => {
    contexto();
    render(<QuemApareceNasImagens />);
    await screen.findByRole("radiogroup");
    fireEvent.click(screen.getByRole("radio", { name: "Eu" }));
    expect(await screen.findByText("Você aparece nas capas e onde o post pede alguém, com uma foto sua de verdade ou uma criada com IA que você aprovou. Sem foto sua marcada como Sou eu, a imagem sai sem rosto.")).toBeTruthy();
  });

  it("a nota de baixo não promete o que a foto de IA aprovada desmente", async () => {
    contexto();
    const { container } = render(<QuemApareceNasImagens />);
    await screen.findByRole("radiogroup");
    await waitFor(() => expect(container.textContent).toContain("O seu rosto entra pelas fotos que você marcou como Sou eu e pelas criadas com IA que você aprovou."));
    expect(container.textContent).not.toContain("A IA nunca cria o rosto de uma pessoa real");
    expect(container.textContent).toContain("A IA não cria o rosto de outra pessoa nem uma foto de cliente ou de resultado.");
  });
});
