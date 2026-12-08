// @vitest-environment jsdom
// Rodada 10, B2: o pedido curto do kit de prova. O motor põe pedido_kit no post (e o mesmo texto na revisão, como
// sugestão); a revisão do post ganha "Mandar fotos", que leva a Suas fotos já com o pedido; Suas fotos mostra o aviso
// da semana somando o que o motor pediu.
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ehItemDeKit, lerPedidoKit, limparPedidoKit, pedidosDaPauta, pedirFotosDoKit, resumoDoKit } from "@/components/estudio/kit";
import { RevisaoNiveis } from "@/components/estudio/RevisaoNiveis";
import { SuasFotos } from "@/components/estudio/SuasFotos";
import type { PedidoKit } from "@/lib/motor/contrato";

const LOTE: PedidoKit = { fotos: 3, numero: true, para: "a próxima pauta", texto: "Mande 3 fotos e 1 número desta semana: com eles, a próxima pauta traz caso real e antes e depois." };
const AD: PedidoKit = { fotos: 2, numero: false, para: "o antes e depois desta semana", texto: "Para o antes e depois desta semana: mande 2 fotos, a de antes e a de depois." };

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  limparPedidoKit();
});

function semFotos() {
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ midias: [] }) })));
}

describe("kit: regras puras", () => {
  it("resumo da semana soma as fotos e diz se falta número", () => {
    expect(resumoDoKit([LOTE, AD])).toEqual({ titulo: "Esta semana ajuda: 5 fotos e 1 número", linhas: ["3 fotos e 1 número para a próxima pauta", "2 fotos para o antes e depois desta semana"] });
    expect(resumoDoKit([AD])?.titulo).toBe("Esta semana ajuda: 2 fotos");
    expect(resumoDoKit([{ ...AD, fotos: 1 }])?.titulo).toBe("Esta semana ajuda: 1 foto");
    expect(resumoDoKit([])).toBeNull();
  });

  it("texto da tela sem travessão e sem 'grátis'", () => {
    const r = resumoDoKit([LOTE, AD])!;
    for (const t of [r.titulo, ...r.linhas]) expect(t).not.toMatch(/—|grátis|gratis|free/i);
  });

  it("pedidos da pauta: um por texto, na ordem dos posts", () => {
    expect(pedidosDaPauta([{ pedido_kit: LOTE }, {}, { pedido_kit: AD }, { pedido_kit: LOTE }])).toEqual([LOTE, AD]);
  });

  it("reconhece o item do kit pelo pedido do post e o texto antigo do motor", () => {
    expect(ehItemDeKit(AD.texto, AD)).toBe(true);
    expect(ehItemDeKit(LOTE.texto)).toBe(true);
    expect(ehItemDeKit("Você não contou quanto tempo o atendimento leva.")).toBe(false);
  });

  it("pedir fotos guarda o pedido até as fotos chegarem e leva até o envio", () => {
    const irPara = vi.fn();
    pedirFotosDoKit(AD, irPara);
    expect(irPara).toHaveBeenCalledWith("fotos-envio");
    expect(lerPedidoKit()).toEqual(AD);
    limparPedidoKit();
    expect(lerPedidoKit()).toBeNull();
  });
});

describe("revisão do post", () => {
  it("o item do kit ganha 'Mandar fotos' e o clique leva o pedido", () => {
    const onMandarFotos = vi.fn();
    render(<RevisaoNiveis itens={[{ texto: AD.texto, nivel: "sugestao" }, { texto: "Confira o horário.", nivel: "sugestao" }]} pedidoKit={AD} onMandarFotos={onMandarFotos} />);
    const botoes = screen.getAllByRole("button", { name: "Mandar fotos" });
    expect(botoes).toHaveLength(1);
    fireEvent.click(botoes[0]);
    expect(onMandarFotos).toHaveBeenCalledWith(AD);
  });

  it("sem como enviar (sem conta), o item aparece sem botão", () => {
    render(<RevisaoNiveis itens={[{ texto: AD.texto, nivel: "sugestao" }]} pedidoKit={AD} />);
    expect(screen.getByText(AD.texto)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Mandar fotos" })).toBeNull();
  });
});

describe("Suas fotos", () => {
  it("mostra o aviso da semana com o que o motor pediu", async () => {
    semFotos();
    render(<SuasFotos pedidos={[LOTE, AD]} />);
    expect(await screen.findByText("Esta semana ajuda: 5 fotos e 1 número")).toBeTruthy();
    expect(screen.getByText("2 fotos para o antes e depois desta semana")).toBeTruthy();
  });

  it("pedido do post que já está no aviso da semana fica marcado na lista, sem repetir embaixo", async () => {
    semFotos();
    pedirFotosDoKit(AD, () => undefined);
    render(<SuasFotos pedidos={[LOTE, AD]} />);
    const linha = await screen.findByText("2 fotos para o antes e depois desta semana");
    expect(linha.className).toMatch(/font-semibold/);
    expect(screen.queryByText(AD.texto)).toBeNull();
  });

  it("sem pedido, nada de aviso", async () => {
    semFotos();
    render(<SuasFotos />);
    await screen.findByText(/Nenhuma foto ainda/);
    expect(screen.queryByText(/Esta semana ajuda/)).toBeNull();
  });

  it("pedido feito antes da tela montar aparece quando ela abre", async () => {
    semFotos();
    pedirFotosDoKit(LOTE, () => undefined);
    render(<SuasFotos />);
    expect(await screen.findByText(LOTE.texto)).toBeTruthy();
  });

  it("vindo do 'Mandar fotos', mostra o pedido do post junto do envio", async () => {
    semFotos();
    const { container } = render(<SuasFotos />);
    await screen.findByText(/Nenhuma foto ainda/);
    act(() => pedirFotosDoKit(AD, () => undefined));
    expect(screen.getByText(AD.texto)).toBeTruthy();
    expect(container.querySelector("#fotos-envio")).toBeTruthy();
  });
});

describe("entrevista da semana", () => {
  it("mostra no topo o pedido curto com 'Mandar fotos', que rola até o envio com o pedido guardado", async () => {
    const { PedidoNaEntrevista } = await import("@/components/estudio/PedidoNaEntrevista");
    const alvo = document.createElement("label");
    alvo.id = "fotos-envio";
    const campo = document.createElement("input");
    alvo.appendChild(campo);
    alvo.scrollIntoView = vi.fn();
    document.body.appendChild(alvo);
    render(<PedidoNaEntrevista pedidos={[AD]} />);
    expect(screen.getByText(AD.texto)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Mandar fotos" }));
    expect(lerPedidoKit()).toEqual(AD);
    expect(alvo.scrollIntoView).toHaveBeenCalled();
    expect(document.activeElement).toBe(campo);
    alvo.remove();
  });

  it("com mais de um pedido, mostra o resumo da semana", async () => {
    const { PedidoNaEntrevista } = await import("@/components/estudio/PedidoNaEntrevista");
    render(<PedidoNaEntrevista pedidos={[LOTE, AD]} />);
    expect(screen.getByText("Esta semana ajuda: 5 fotos e 1 número")).toBeTruthy();
  });

  it("sem pedido, nada aparece", async () => {
    const { PedidoNaEntrevista } = await import("@/components/estudio/PedidoNaEntrevista");
    const { container } = render(<PedidoNaEntrevista pedidos={[]} />);
    expect(container.innerHTML).toBe("");
  });
});
