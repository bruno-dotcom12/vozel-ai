// @vitest-environment jsdom
// O casco do editor: selecionar, arrastar, apagar, desfazer, duplicar, setas, texto editado no lugar e barra de contexto.
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { cenaDeExemplo } from "@/components/editor/cena-exemplo";
import { EditorArte } from "@/components/editor/EditorArte";
import type { Cena } from "@/lib/editor/cena";

const MARCA = { nome: "Clínica Sorriso", handle: "clinicasorriso", logo: null };

class ObservadorFalso {
  constructor(private cb: ResizeObserverCallback) {}
  observe(el: Element) {
    this.cb([{ contentRect: { width: 800, height: 900 } } as ResizeObserverEntry], this as unknown as ResizeObserver);
    void el;
  }
  unobserve() {}
  disconnect() {}
}

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", ObservadorFalso);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function abrir() {
  const mudancas: Cena[] = [];
  const onFechar = vi.fn();
  render(<EditorArte cenaInicial={cenaDeExemplo()} titulo="Seu paciente não some por acaso" marca={MARCA} paleta={["#16130f", "#ff4a1c", "#f7f1e6"]} onFechar={onFechar} onMudar={(c) => mudancas.push(c)} />);
  const ultima = () => mudancas[mudancas.length - 1];
  const camada = (id: string, c: Cena = ultima()) => c.laminas[0].camadas.find((x) => x.id === id);
  return { mudancas, ultima, camada, onFechar };
}

const alvo = (id: string) => document.querySelector(`[data-alvo="${id}"]`) as HTMLElement;
const palco = () => document.querySelector("[data-palco]") as HTMLElement;
const tecla = (key: string, extra: Partial<KeyboardEventInit> = {}) => act(() => void window.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, ...extra })));

describe("editor de arte", () => {
  it("abre com a lâmina, as lâminas embaixo e o trilho de painéis", () => {
    abrir();
    expect(screen.getByRole("dialog", { name: /Editar arte/ })).toBeTruthy();
    expect(document.querySelector('[data-palco] [data-lamina="lamina-1"]')).toBeTruthy();
    expect(within(screen.getByRole("list", { name: "Lâminas" })).getAllByRole("listitem")).toHaveLength(2);
    for (const nome of ["Modelos", "Texto", "Fotos", "Enviar", "Elementos", "Cores"]) expect(screen.getAllByRole("button", { name: new RegExp(nome) }).length).toBeGreaterThan(0);
  });

  it("clicar seleciona e mostra a barra do texto; arrastar move; desfazer volta", () => {
    const { camada, mudancas } = abrir();
    fireEvent.pointerDown(alvo("apoio"), { pointerId: 1, clientX: 100, clientY: 100 });
    expect(screen.getByRole("toolbar", { name: "Editar a camada selecionada" })).toBeTruthy();
    expect(screen.getByLabelText("Tamanho da letra")).toHaveProperty("value", "38");
    fireEvent.pointerMove(palco(), { pointerId: 1, clientX: 140, clientY: 160, metaKey: true });
    fireEvent.pointerUp(palco(), { pointerId: 1, clientX: 140, clientY: 160 });
    const antes = cenaDeExemplo().laminas[0].camadas.find((c) => c.id === "apoio")!;
    const depois = camada("apoio")!;
    expect(depois.x).toBeGreaterThan(antes.x);
    expect(depois.y).toBeGreaterThan(antes.y);
    expect(mudancas).toHaveLength(1);
    tecla("z", { metaKey: true });
    expect(camada("apoio")!.x).toBeCloseTo(antes.x);
    tecla("z", { metaKey: true, shiftKey: true });
    expect(camada("apoio")!.x).toBeCloseTo(depois.x);
  });

  it("Delete apaga, Ctrl+D duplica, setas movem 1 px e Shift 10 px, Esc tira a seleção", () => {
    const { camada, ultima } = abrir();
    fireEvent.pointerDown(alvo("faixa"), { pointerId: 1, clientX: 10, clientY: 10 });
    fireEvent.pointerUp(palco(), { pointerId: 1 });
    const x0 = cenaDeExemplo().laminas[0].camadas.find((c) => c.id === "faixa")!.x;
    tecla("ArrowRight");
    expect(camada("faixa")!.x).toBeCloseTo(x0 + 1 / 1080);
    tecla("ArrowRight", { shiftKey: true });
    expect(camada("faixa")!.x).toBeCloseTo(x0 + 11 / 1080);
    tecla("d", { ctrlKey: true });
    expect(ultima().laminas[0].camadas).toHaveLength(6);
    tecla("Delete");
    expect(ultima().laminas[0].camadas).toHaveLength(5);
    tecla("Escape");
    expect(screen.getByRole("toolbar", { name: "Editar a lâmina" })).toBeTruthy();
  });

  it("dois cliques no texto editam ali mesmo; sair do campo grava o texto", () => {
    const { camada } = abrir();
    fireEvent.pointerDown(alvo("gancho"), { pointerId: 1 });
    fireEvent.pointerUp(palco(), { pointerId: 1 });
    fireEvent.doubleClick(alvo("gancho"));
    const campo = screen.getByRole("textbox", { name: "Editar o texto" });
    // Enquanto edita, o desenho esconde a caixa original.
    expect(document.querySelector('[data-palco] [data-camada="gancho"]')).toBeNull();
    campo.innerText = "Paciente falta por um motivo";
    fireEvent.blur(campo);
    expect((camada("gancho") as { texto: string }).texto).toBe("Paciente falta por um motivo");
  });

  it("barra de contexto: tamanho, negrito, riscado e cor mudam a camada; + seguidos viram um passo do desfazer", () => {
    const { camada } = abrir();
    fireEvent.pointerDown(alvo("apoio"), { pointerId: 1 });
    fireEvent.pointerUp(palco(), { pointerId: 1 });
    fireEvent.click(screen.getByRole("button", { name: "Aumentar o tamanho" }));
    fireEvent.click(screen.getByRole("button", { name: "Aumentar o tamanho" }));
    expect((camada("apoio") as { tamanho: number }).tamanho).toBe(42);
    fireEvent.click(screen.getByRole("button", { name: "Negrito" }));
    fireEvent.click(screen.getByRole("button", { name: "Riscado" }));
    expect(camada("apoio")).toMatchObject({ peso: 800, riscado: true });
    fireEvent.click(screen.getByRole("button", { name: "Cor do texto" }));
    fireEvent.click(screen.getByRole("button", { name: "Usar #ff4a1c" }));
    expect(camada("apoio")).toMatchObject({ cor: "#ff4a1c" });
    // Desfaz cor, riscado e negrito; os dois "+" voltam juntos.
    for (let i = 0; i < 3; i++) fireEvent.click(screen.getByRole("button", { name: "Desfazer" }));
    expect((camada("apoio") as { tamanho: number }).tamanho).toBe(42);
    fireEvent.click(screen.getByRole("button", { name: "Desfazer" }));
    expect((camada("apoio") as { tamanho: number }).tamanho).toBe(38);
  });

  it("painel Texto acrescenta uma caixa e ela já sai selecionada; lâmina nova e apagar lâmina", () => {
    const { ultima } = abrir();
    fireEvent.click(screen.getAllByRole("button", { name: "Texto" })[0]);
    fireEvent.click(screen.getByRole("button", { name: "Acrescentar um título" }));
    expect(ultima().laminas[0].camadas.at(-1)).toMatchObject({ tipo: "texto", texto: "Um título que para o dedo" });
    expect(screen.getByLabelText("Tamanho da letra")).toHaveProperty("value", "88");
    fireEvent.click(screen.getByRole("button", { name: "Lâmina" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Lâmina em branco" }));
    expect(ultima().laminas).toHaveLength(3);
    fireEvent.click(screen.getByRole("button", { name: "Apagar a lâmina 2" }));
    expect(ultima().laminas).toHaveLength(2);
  });

  it("Voltar fecha e devolve a cena", () => {
    const { onFechar } = abrir();
    fireEvent.click(screen.getByRole("button", { name: "Voltar" }));
    expect(onFechar).toHaveBeenCalledWith(expect.objectContaining({ versao: 1 }));
  });
});

describe("recortar a foto", () => {
  function comFoto(): Cena {
    const base = cenaDeExemplo();
    const foto = { id: "foto", tipo: "imagem" as const, src: "/exemplos/cora-p1.png", x: 0.1, y: 0.1, w: 0.5, h: 0.4, rotacao: 0, opacidade: 1, travada: false, recorte: "cobrir" as const, foco: { x: 0.5, y: 0.5 }, raio: 0, logo: false };
    return {
      ...base,
      laminas: [
        { ...base.laminas[0], camadas: [...base.laminas[0].camadas, foto] },
        { ...base.laminas[1], fundo: { tipo: "imagem" as const, src: "/exemplos/cora-p2.png", foco: { x: 0.5, y: 0.5 }, veu: 0.2, corVeu: "#000000" } },
      ],
    };
  }

  it("dois cliques na imagem entram no Recortar; aproximar muda o zoom, arrastar muda o foco, Esc sai", () => {
    const mudancas: Cena[] = [];
    render(<EditorArte cenaInicial={comFoto()} titulo="t" marca={MARCA} paleta={["#16130f"]} onFechar={() => {}} onMudar={(c) => mudancas.push(c)} />);
    const foto = () => mudancas.at(-1)!.laminas[0].camadas.find((c) => c.id === "foto") as { zoom?: number; foco: { x: number; y: number } };
    fireEvent.pointerDown(alvo("foto"), { pointerId: 1 });
    fireEvent.pointerUp(palco(), { pointerId: 1 });
    fireEvent.doubleClick(alvo("foto"));
    const barra = screen.getByRole("toolbar", { name: "Recortar a foto" });
    const aproximar = within(barra).getByRole("slider", { name: /^Aproximar/ });
    expect(aproximar.className).toMatch(/h-11/);
    fireEvent.change(aproximar, { target: { value: "2" } });
    expect(foto().zoom).toBe(2);
    expect(aproximar.getAttribute("aria-valuetext")).toBe("2×");
    expect(within(barra).getByText("Aproximar")).toBeTruthy();
    const area = screen.getByRole("application", { name: /Arraste a foto/ });
    fireEvent.pointerDown(area, { pointerId: 2, clientX: 100, clientY: 100 });
    fireEvent.pointerMove(area, { pointerId: 2, clientX: 80, clientY: 90 });
    fireEvent.pointerUp(area, { pointerId: 2 });
    expect(foto().foco.x).toBeGreaterThan(0.5);
    expect(foto().foco.y).toBeGreaterThan(0.5);
    tecla("Escape");
    expect(screen.queryByRole("toolbar", { name: "Recortar a foto" })).toBeNull();
    // Esc só saiu do recorte: a imagem continua selecionada.
    expect(screen.getByRole("toolbar", { name: "Editar a camada selecionada" })).toBeTruthy();
  });

  it("fundo com foto: Recortar na barra da lâmina, Pronto sai", () => {
    const mudancas: Cena[] = [];
    render(<EditorArte cenaInicial={comFoto()} titulo="t" marca={MARCA} paleta={["#16130f"]} onFechar={() => {}} onMudar={(c) => mudancas.push(c)} />);
    fireEvent.click(screen.getByRole("button", { name: "Lâmina 2" }));
    fireEvent.click(within(screen.getByRole("toolbar", { name: "Editar a lâmina" })).getByRole("button", { name: "Recortar" }));
    fireEvent.change(within(screen.getByRole("toolbar", { name: "Recortar a foto" })).getByRole("slider"), { target: { value: "1.5" } });
    const fundo = mudancas.at(-1)!.laminas[1].fundo as { zoom?: number };
    expect(fundo.zoom).toBe(1.5);
    fireEvent.click(screen.getByRole("button", { name: "Pronto" }));
    expect(screen.getByRole("toolbar", { name: "Editar a lâmina" })).toBeTruthy();
  });
});
