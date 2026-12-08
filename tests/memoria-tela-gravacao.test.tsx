// @vitest-environment jsdom
// A tela "O que sabemos sobre você" ganha a entrevista da semana e a gravação por voz no "Contar algo
// novo". Os dois recarregam a lista ao terminar, com a mesma função de recarga (e as mesmas tentativas de
// polling) do "Contar algo novo" por texto. As entrevistas e o Gravador são mockados: seu comportamento
// próprio já tem cobertura em tests/gravador.test.tsx e tests/entrevista-conversa.test.tsx.
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { TelaMemoria } from "@/components/estudio/Memoria";

vi.mock("@/components/gravacao/Gravador", () => ({
  Gravador: ({ fonte, alimentarMemoria, onTranscrito }: { fonte: string; alimentarMemoria?: boolean; onTranscrito: (r: { id: string; texto: string; duracaoS: number }) => void }) => (
    <button type="button" onClick={() => onTranscrito({ id: "", texto: "Uma fala qualquer", duracaoS: 3 })} data-fonte={fonte} data-alimentar-memoria={String(alimentarMemoria)}>
      Simular gravação
    </button>
  ),
}));
vi.mock("@/components/gravacao/EntrevistaSemana", () => ({
  EntrevistaSemana: ({ onConcluida }: { onConcluida?: () => void }) => (
    <button type="button" onClick={() => onConcluida?.()}>
      Concluir entrevista simulada
    </button>
  ),
}));
vi.mock("@/components/gravacao/EntrevistaConversa", () => ({
  EntrevistaConversa: ({ onConcluida, exemplo }: { onConcluida?: () => void; exemplo?: boolean }) => (
    <button type="button" data-exemplo={String(!!exemplo)} onClick={() => onConcluida?.()}>
      Concluir conversa simulada
    </button>
  ),
}));

function servidorMemoria() {
  const chamadas: { metodo: string; caminho: string }[] = [];
  const fn = vi.fn(async (entrada: string, init?: RequestInit) => {
    const caminho = String(entrada);
    const metodo = init?.method ?? "GET";
    chamadas.push({ metodo, caminho });
    if (caminho.startsWith("/api/conta/memoria?") && metodo === "GET") return { ok: true, status: 200, json: async () => ({ itens: [], estilo: {} }) };
    return { ok: true, status: 200, json: async () => ({}) };
  });
  vi.stubGlobal("fetch", fn);
  return { chamadas, gets: () => chamadas.filter((c) => c.metodo === "GET").length };
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  window.history.replaceState(null, "", "/");
});

describe("TelaMemoria: qual entrevista aparece", () => {
  it("sem a chave, as perguntas da semana são a porta principal", async () => {
    servidorMemoria();
    render(<TelaMemoria />);
    await screen.findByRole("heading", { name: "Ainda não guardamos nada sobre você" });
    expect(screen.getByRole("button", { name: "Concluir entrevista simulada" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Concluir conversa simulada" })).toBeNull();
  });

  it("com NEXT_PUBLIC_ENTREVISTA_CONVERSA=1, a conversa; e ela também recarrega a lista ao concluir", async () => {
    vi.stubEnv("NEXT_PUBLIC_ENTREVISTA_CONVERSA", "1");
    const s = servidorMemoria();
    render(<TelaMemoria />);
    await screen.findByRole("heading", { name: "Ainda não guardamos nada sobre você" });
    expect(screen.queryByRole("button", { name: "Concluir entrevista simulada" })).toBeNull();
    const antes = s.gets();
    fireEvent.click(screen.getByRole("button", { name: "Concluir conversa simulada" }));
    await waitFor(() => expect(s.gets()).toBeGreaterThan(antes));
  });

  it("?entrevista=exemplo mostra a conversa de exemplo mesmo sem a chave", async () => {
    window.history.replaceState(null, "", "/app?aba=memoria&entrevista=exemplo");
    servidorMemoria();
    render(<TelaMemoria />);
    await screen.findByRole("heading", { name: "Ainda não guardamos nada sobre você" });
    expect(screen.getByRole("button", { name: "Concluir conversa simulada" }).dataset.exemplo).toBe("true");
  });
});

describe("TelaMemoria: recarrega ao gravar por voz", () => {
  it("a entrevista da semana recarrega a lista ao concluir", async () => {
    const s = servidorMemoria();
    render(<TelaMemoria />);
    await screen.findByRole("heading", { name: "Ainda não guardamos nada sobre você" });
    const antes = s.gets();
    fireEvent.click(screen.getByRole("button", { name: "Concluir entrevista simulada" }));
    await waitFor(() => expect(s.gets()).toBeGreaterThan(antes));
  });

  it("gravar por voz em 'Contar algo novo' recarrega a lista, tentando de novo até aparecer (sem id conhecido)", async () => {
    const s = servidorMemoria();
    render(<TelaMemoria />);
    await screen.findByRole("heading", { name: "Ainda não guardamos nada sobre você" });
    const botao = screen.getByRole("button", { name: "Simular gravação" });
    expect(botao.dataset.fonte).toBe("manual");
    expect(botao.dataset.alimentarMemoria).toBe("true");
    const antes = s.gets();
    fireEvent.click(botao);
    // Sem ids conhecidos (a extração roda à parte), a tela tenta recarregar em todas as tentativas.
    await waitFor(() => expect(s.gets()).toBe(antes + 4), { timeout: 8000 });
  }, 10000);
});
