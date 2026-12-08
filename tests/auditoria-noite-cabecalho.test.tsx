// @vitest-environment jsdom
// Auditoria da noite (Prisma, B3 e A2): no celular o cabeçalho transbordava (428 px em 390): "Chegou algo?" cobria o
// logo e "Recomeçar" saía cortado. No celular: saldo, Recomeçar e Sair num menu; "Chegou algo?" só com o ícone.
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { AcoesDoCabecalho } from "@/components/app/AcoesDoCabecalho";
import { BotaoChegouAlgo } from "@/components/estudio/ChegouAlgo";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function semCreditos() {
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false, status: 404, json: async () => ({}) })));
}

describe("ações do cabeçalho", () => {
  it("do sm para cima, tudo na linha; no celular, um botão de menu", () => {
    semCreditos();
    const { container } = render(<AcoesDoCabecalho dentro email="ana@x.com" onSair={() => {}} outro={{ href: "/app?outro=1", rotulo: "Recomeçar" }} />);
    const linha = container.querySelector("[data-acoes-linha]")!;
    expect(linha.className).toMatch(/\bhidden\b/);
    expect(linha.className).toMatch(/sm:flex/);
    const menu = screen.getByRole("button", { name: "Menu" });
    expect(menu.className).toMatch(/sm:hidden/);
    expect(menu.className).toMatch(/min-h-11|h-11/);
  });

  it("o menu do celular abre com Recomeçar e Sair, e fecha com Esc devolvendo o foco", () => {
    semCreditos();
    const onSair = vi.fn();
    render(<AcoesDoCabecalho dentro email="ana@x.com" onSair={onSair} outro={{ href: "/app?outro=1", rotulo: "Recomeçar" }} />);
    const menu = screen.getByRole("button", { name: "Menu" });
    expect(menu.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(menu);
    expect(menu.getAttribute("aria-expanded")).toBe("true");
    const painel = document.getElementById(menu.getAttribute("aria-controls")!)!;
    expect(within(painel).getByRole("link", { name: "Recomeçar" }).getAttribute("href")).toBe("/app?outro=1");
    fireEvent.click(within(painel).getByRole("button", { name: /Sair/ }));
    expect(onSair).toHaveBeenCalled();
    fireEvent.click(menu);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(menu.getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(menu);
  });

  it("sem conta e sem pauta, não há menu", () => {
    semCreditos();
    const { container } = render(<AcoesDoCabecalho dentro={false} onSair={() => {}} outro={null} />);
    expect(container.innerHTML).toBe("");
  });

  it("só com Outro site (sem conta), o menu do celular tem só ele", () => {
    semCreditos();
    render(<AcoesDoCabecalho dentro={false} onSair={() => {}} outro={{ href: "/app?outro=1", rotulo: "Outro site" }} />);
    fireEvent.click(screen.getByRole("button", { name: "Menu" }));
    expect(screen.getAllByRole("link", { name: "Outro site" }).length).toBeGreaterThan(0);
    expect(screen.queryByRole("button", { name: /Sair/ })).toBeNull();
  });
});

describe("Chegou algo? no celular", () => {
  it("só o ícone no celular, com o nome acessível inteiro e 44 px", () => {
    render(<BotaoChegouAlgo />);
    const b = screen.getByRole("button", { name: "Chegou algo?" });
    expect(b.querySelector("svg")!.getAttribute("class") ?? "").not.toMatch(/\bhidden\b/);
    const texto = within(b).getByText("Chegou algo?");
    expect(texto.className).toMatch(/sr-only/);
    expect(texto.className).toMatch(/sm:not-sr-only/);
    expect(b.className).toMatch(/h-11/);
    expect(b.className).toMatch(/min-w-11|w-11/);
  });
});

describe("cabeçalho do painel no computador (reauditoria: 1280 px apertado)", () => {
  it("compacto: o saldo fica na linha, e Sair e Recomeçar vão para o menu em qualquer largura", () => {
    semCreditos();
    const { container } = render(<AcoesDoCabecalho compacto dentro email="ana@x.com" onSair={() => {}} outro={{ href: "/app?outro=1", rotulo: "Recomeçar" }} />);
    const linha = container.querySelector("[data-acoes-linha]")!;
    expect(linha.className).toMatch(/sm:flex/);
    const extras = linha.querySelector("[data-acoes-extras]")!;
    // O cabeçalho mora num max-w-6xl: com as abas, nem a tela larga dá espaço para Sair e Recomeçar na linha.
    expect(extras.className).toMatch(/^hidden$/);
    expect(within(extras as HTMLElement).getByRole("link", { name: "Recomeçar" })).toBeTruthy();
    const menu = screen.getByRole("button", { name: "Menu" });
    expect(menu.className).not.toMatch(/sm:hidden|2xl:hidden/);
  });

  it("compacto: 'Chegou algo?' só com o ícone até xl", () => {
    render(<BotaoChegouAlgo compacto />);
    const texto = within(screen.getByRole("button", { name: "Chegou algo?" })).getByText("Chegou algo?");
    expect(texto.className).toMatch(/xl:not-sr-only/);
    expect(texto.className).not.toMatch(/(^|\s)sm:not-sr-only/);
  });

  it("as abas do topo só a partir de lg; abaixo, a barra de baixo", async () => {
    const { AbasTopo, AbasBaixo, abasDoPainel } = await import("@/components/estudio/abas");
    const { container } = render(
      <>
        <AbasTopo aba="hoje" onAba={() => {}} pendentes={0} abas={abasDoPainel(true, true)} />
        <AbasBaixo aba="hoje" onAba={() => {}} pendentes={0} abas={abasDoPainel(true, true)} />
      </>,
    );
    const [topo, baixo] = [...container.querySelectorAll("nav")];
    expect(topo.className).toMatch(/lg:block/);
    expect(topo.className).not.toMatch(/md:block/);
    expect(baixo.className).toMatch(/lg:hidden/);
    for (const b of topo.querySelectorAll("button")) expect(b.className).toMatch(/whitespace-nowrap/);
  });
});
