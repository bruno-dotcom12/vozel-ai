// @vitest-environment jsdom
// Rodada 12: "O que melhorar" na tela de edição do vídeo gravado. No máximo 3 itens, do mais importante ao menos, cada
// um com o momento do vídeo (toque leva ao segundo), uma frase do que fazer e "Regravar só este trecho" quando fizer
// sentido; se estiver bom, "Pode publicar" sem lista. Nunca nota em número. Contrato com a Lente:
// GET /api/conta/videos/[id]/revisao -> RevisaoVideo (src/lib/video/revisao.ts).
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { OQueMelhorar } from "@/components/estudio/video/OQueMelhorar";
import type { AchadoVideo } from "@/lib/client/revisao-video";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const achado = (x: Partial<AchadoVideo>): AchadoVideo => ({ id: "a", inicio_s: 0, fim_s: 3, trecho: null, gravidade: "alta", o_que_fazer: "Comece direto pela frase do gancho, sem cumprimentar.", regravar_trecho: true, origem: "codigo", ...x });
const ACHADOS = [
  achado({ id: "1", inicio_s: 0, fim_s: 3, trecho: "Oi gente, tudo bem?", o_que_fazer: "Comece direto pela frase do gancho, sem cumprimentar." }),
  achado({ id: "2", inicio_s: 14.4, fim_s: null, gravidade: "media", o_que_fazer: "Fale um pouco mais perto do celular: aqui o som cai.", regravar_trecho: false, origem: "gemini" }),
  achado({ id: "3", inicio_s: 65, fim_s: 70, gravidade: "baixa", o_que_fazer: "Termine com o convite para comentar a palavra.", regravar_trecho: false }),
  achado({ id: "4", inicio_s: 80, gravidade: "baixa", o_que_fazer: "Quarto item que não aparece.", regravar_trecho: false }),
];

function servidor(respostas: (Record<string, unknown> | { status: number })[]) {
  let i = 0;
  const f = vi.fn(async () => {
    const r = respostas[Math.min(i++, respostas.length - 1)];
    return "status" in r ? { ok: false, status: r.status, json: async () => ({}) } : { ok: true, status: 200, json: async () => ({ revisao: r }) };
  });
  vi.stubGlobal("fetch", f);
  return f;
}

describe("O que melhorar", () => {
  it("mostra no máximo 3, na ordem, com o momento e o que fazer; tocar leva ao segundo", async () => {
    servidor([{ estado: "pronta", pode_publicar: false, achados: ACHADOS }]);
    const onIr = vi.fn();
    render(<OQueMelhorar videoId="v1" onIr={onIr} onRegravar={() => {}} />);
    const lista = await screen.findByRole("list", { name: "O que melhorar" });
    const itens = within(lista).getAllByRole("listitem");
    expect(itens).toHaveLength(3);
    expect(itens[0].textContent).toContain("Comece direto pela frase do gancho");
    expect(itens[1].textContent).toContain("Fale um pouco mais perto do celular");
    expect(screen.queryByText(/Quarto item/)).toBeNull();
    fireEvent.click(within(itens[1]).getByRole("button", { name: /0:14/ }));
    expect(onIr).toHaveBeenCalledWith(14400);
    expect(within(itens[0]).getByText(/Oi gente, tudo bem/)).toBeTruthy();
  });

  it("'Regravar só este trecho' só onde dá, e leva ao envio com o aviso do que regravar", async () => {
    servidor([{ estado: "pronta", pode_publicar: false, achados: ACHADOS }]);
    const onRegravar = vi.fn();
    render(<OQueMelhorar videoId="v1" onIr={() => {}} onRegravar={onRegravar} />);
    const itens = within(await screen.findByRole("list", { name: "O que melhorar" })).getAllByRole("listitem");
    expect(within(itens[1]).queryByRole("button", { name: "Regravar só este trecho" })).toBeNull();
    fireEvent.click(within(itens[0]).getByRole("button", { name: "Regravar só este trecho" }));
    expect(onRegravar).toHaveBeenCalledWith(expect.stringContaining("Comece direto pela frase do gancho"));
  });

  it("bom para publicar: 'Pode publicar', sem lista e sem nota", async () => {
    servidor([{ estado: "pronta", pode_publicar: true, achados: [achado({ gravidade: "baixa" })] }]);
    const { container } = render(<OQueMelhorar videoId="v1" onIr={() => {}} onRegravar={() => {}} />);
    expect(await screen.findByText("Pode publicar")).toBeTruthy();
    expect(screen.queryByRole("list", { name: "O que melhorar" })).toBeNull();
    expect(container.textContent).not.toMatch(/nota|\d+\s*\/\s*10|pontos/i);
  });

  it("enquanto analisa, avisa e consulta de novo até ficar pronta", async () => {
    vi.useFakeTimers();
    const f = servidor([{ estado: "analisando", pode_publicar: false, achados: [] }, { estado: "pronta", pode_publicar: true, achados: [] }]);
    render(<OQueMelhorar videoId="v1" onIr={() => {}} onRegravar={() => {}} intervaloMs={1000} />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10);
    });
    expect(screen.getByRole("status").textContent).toMatch(/Assistindo ao seu vídeo/);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1100);
    });
    expect(f).toHaveBeenCalledTimes(2);
    expect(screen.getByText("Pode publicar")).toBeTruthy();
  });

  it("sem a revisão no servidor (vídeo desligado ou rota ausente), nada aparece", async () => {
    servidor([{ status: 404 }]);
    const { container } = render(<OQueMelhorar videoId="v1" onIr={() => {}} onRegravar={() => {}} />);
    await act(async () => {});
    expect(container.innerHTML).toBe("");
  });

  it("texto sem travessão e sem 'grátis'", async () => {
    servidor([{ estado: "pronta", pode_publicar: false, achados: ACHADOS }]);
    const { container } = render(<OQueMelhorar videoId="v1" onIr={() => {}} onRegravar={() => {}} />);
    await screen.findByRole("list", { name: "O que melhorar" });
    expect(container.textContent).not.toMatch(/—|grátis/i);
  });
});
