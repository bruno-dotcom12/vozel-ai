// @vitest-environment jsdom
// O painel abre antes do fim da geração: as abas que dependem do resto mostram "preparando", e o post da aba Hoje
// não troca sozinho quando o calendário final chega e reordena a fila.
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { Painel } from "@/components/estudio/Painel";
import { DEMOS } from "@/lib/engine/demo";
import type { Analise } from "@/lib/types";

const cora = DEMOS[0];

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})));
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("reduce"), media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
});
afterEach(() => {
  vi.useRealTimers();
  cleanup();
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe("painel aberto antes do fim da geração", () => {
  it("marca as abas afetadas e avisa dentro delas", () => {
    render(<Painel analise={cora} aba="calendario" onAba={() => {}} preparando={["calendario", "roteiros"]} />);
    const abas = screen.getAllByRole("navigation", { name: "Abas do resultado" });
    for (const nav of abas) {
      expect(within(nav).getByRole("button", { name: /Calendário.*preparando/ })).toBeTruthy();
      expect(within(nav).queryByRole("button", { name: /Resultados.*preparando/ })).toBeNull();
    }
    expect(screen.getByText(/Preparando o calendário final e os roteiros\. Os posts já estão aqui/)).toBeTruthy();
  });

  it("sem nada chegando, nenhum aviso; se o resto falhou, o aviso explica", () => {
    const { rerender } = render(<Painel analise={cora} aba="calendario" onAba={() => {}} />);
    expect(screen.queryByText(/Preparando/)).toBeNull();
    rerender(<Painel analise={cora} aba="calendario" onAba={() => {}} avisoFinal="Os posts estão prontos, mas o calendário não terminou." />);
    expect(screen.getByText("Os posts estão prontos, mas o calendário não terminou.")).toBeTruthy();
  });

  it("na aba Hoje, o post na tela fica o mesmo quando o calendário final reordena a fila", () => {
    // A fila da aba Hoje põe primeiro os posts de hoje em diante (filaDePosts usa a data de hoje). As datas abaixo são
    // fixas: o relógio fica em 30/09, para as três (30/09, 01/10 e 02/10) contarem como "de hoje em diante" e o
    // calendário final de fato pôr b na frente. Sem isso, o teste mudava de resultado conforme o dia em que rodava.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-09-30T12:00:00-03:00"));
    const [a, b] = cora.posts;
    const provisoria: Analise = {
      ...cora,
      posts: [a, b],
      calendario: [
        { data: "2026-10-01", dia_semana: "quinta", horario: "09:00", rede: a.rede_principal, post_id: a.id },
        { data: "2026-10-02", dia_semana: "sexta", horario: "09:00", rede: b.rede_principal, post_id: b.id },
      ],
    };
    const final: Analise = { ...provisoria, calendario: [{ ...provisoria.calendario[1], data: "2026-09-30" }, provisoria.calendario[0]] };
    const { rerender } = render(<Painel analise={provisoria} aba="hoje" onAba={() => {}} />);
    expect(screen.getByRole("heading", { name: a.gancho })).toBeTruthy();
    rerender(<Painel analise={final} aba="hoje" onAba={() => {}} />);
    expect(screen.getByRole("heading", { name: a.gancho })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: b.gancho })).toBeNull();
  });
});
