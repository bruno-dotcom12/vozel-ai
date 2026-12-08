// @vitest-environment jsdom
// Rodada 10 (decisão do Maestro): empresa "outro" sem nicho vizinho vem com analise.sem_nicho. O campo nicho só existe
// pelo tipo: nenhuma tela mostra o nome do nicho nem busca virais, radar ou referência por ele.
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { DEMOS } from "@/lib/engine/demo";
import type { Analise } from "@/lib/types";

vi.mock("@/components/estudio/NichoAgora", () => ({ NichoAgora: () => <div data-testid="nicho-agora" /> }));

import { nichoDaAnalise } from "@/components/estudio/nicho";
import { PorQueEste } from "@/components/estudio/PorQueEste";
import { IdeiasEMetricas } from "@/components/estudio/IdeiasEMetricas";
import { Concorrentes } from "@/components/estudio/Concorrentes";
import { SeusResultados } from "@/components/estudio/SeusResultados";
import { useFeedback } from "@/components/estudio/useFeedback";

const base = DEMOS[0] as Analise;
const semNicho = { ...base, sem_nicho: true as const, benchmark_concorrentes: [] } as Analise;

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function espiarFetch() {
  const f = vi.fn(async (url: string) => (void url, { ok: true, status: 200, json: async () => ({}) }));
  vi.stubGlobal("fetch", f);
  return f;
}
const chamouNicho = (f: ReturnType<typeof espiarFetch>) => f.mock.calls.some(([u]) => /nicho=|\/api\/radar|virais/.test(String(u)));

describe("sem nicho", () => {
  it("nichoDaAnalise: o nicho só quando a análise tem nicho de verdade", () => {
    expect(nichoDaAnalise(base)).toBe(base.nicho);
    expect(nichoDaAnalise(semNicho)).toBeNull();
  });

  it("Por que este: mostra a frase do motor, sem 'virais parecidos' do nicho", async () => {
    const f = espiarFetch();
    const post = { ...base.posts[0], por_que: "Conta um caso seu com um número." };
    render(<PorQueEste post={post} nicho={null} />);
    expect(screen.queryByRole("button", { name: /virais parecidos/i })).toBeNull();
    await act(async () => {});
    expect(chamouNicho(f)).toBe(false);
  });

  it("Ideias e métricas não busca o radar do nicho", async () => {
    const f = espiarFetch();
    render(<IdeiasEMetricas analise={semNicho} />);
    await act(async () => {});
    expect(chamouNicho(f)).toBe(false);
  });

  it("Concorrentes: sem concorrente e sem nicho, não há o que mostrar nem buscar", async () => {
    const f = espiarFetch();
    const { container } = render(<Concorrentes analise={semNicho} />);
    expect(container.innerHTML).toBe("");
    await act(async () => {});
    expect(chamouNicho(f)).toBe(false);
  });

  it("Concorrentes com concorrente lido: abre sem a seção do nicho e sem buscar o radar", async () => {
    const f = espiarFetch();
    render(<Concorrentes analise={{ ...semNicho, benchmark_concorrentes: [{ nome: "Rival", url: "https://rival.com.br" }] } as Analise} />);
    fireEvent.click(screen.getByRole("button", { name: /concorrentes/i }));
    await act(async () => {});
    expect(screen.queryByText(/Posts do seu mercado que foram bem/)).toBeNull();
    expect(screen.queryByText(/nicho/i)).toBeNull();
    expect(chamouNicho(f)).toBe(false);
  });

  it("Seus resultados: sem o bloco do nicho", async () => {
    espiarFetch();
    function Tela({ analise }: { analise: Analise }) {
      const fb = useFeedback(analise);
      return <SeusResultados analise={analise} fb={fb} />;
    }
    const { rerender } = render(<Tela analise={base} />);
    expect(screen.getByTestId("nicho-agora")).toBeTruthy();
    rerender(<Tela analise={semNicho} />);
    expect(screen.queryByTestId("nicho-agora")).toBeNull();
  });
});
