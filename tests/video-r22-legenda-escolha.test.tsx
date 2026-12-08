// @vitest-environment jsdom
// Banca 14: o founder escolhe o jeito (11 receitas) e o tamanho (P, M, G, GG) da legenda; o que grava é o que o render já lê.
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { EscolherReceita } from "@/components/estudio/video/EscolherReceita";
import { LegendaDaReceitaNaTela } from "@/components/estudio/video/LegendaDaReceitaNaTela";
import { VIDEO_EXEMPLO } from "@/components/estudio/video/exemplo";
import { edicaoVideoSchema, type EdicaoVideo } from "@/lib/video/contrato";
import { escalaDaReceita } from "@/lib/video/legenda";
import { IDS_DE_RECEITA_DE_LEGENDA, RECEITAS_RECOMENDADAS } from "@/lib/video/legenda-catalogo";
import { TAMANHOS_DA_TELA, TEXTOS_DA_RECEITA, opcoesDeLegenda, tamanhoDaEdicao, trocarReceita, trocarTamanho } from "@/lib/video/legenda-escolha";

afterEach(cleanup);
const BASE = (VIDEO_EXEMPLO as unknown as { edicao: EdicaoVideo }).edicao;

describe("lista de receitas", () => {
  it("mostra as 11, todas disponíveis, com texto em português e sem travessão", () => {
    const o = opcoesDeLegenda(BASE);
    expect(o.map((x) => x.id).sort()).toEqual([...IDS_DE_RECEITA_DE_LEGENDA].sort());
    expect(o.some((x) => x.id === "editorial-serifa-em-caixa")).toBe(true);
    for (const t of Object.values(TEXTOS_DA_RECEITA)) expect(`${t.nome} ${t.bomPara}`).not.toMatch(/—|grátis|free/i);
  });
  it("a recomendada vem primeiro: a do motor, ou as preferidas do catálogo quando não há", () => {
    expect(opcoesDeLegenda(BASE).slice(0, RECEITAS_RECOMENDADAS.length).every((x) => x.recomendada)).toBe(true);
    const com = { ...BASE, legenda: { ...BASE.legenda, receita_recomendada: "caixa-cinematografica-lenta" as const } };
    const o = opcoesDeLegenda(com);
    expect(o[0]).toMatchObject({ id: "caixa-cinematografica-lenta", recomendada: true });
    expect(o.filter((x) => x.recomendada)).toHaveLength(1);
  });
  it("a de tela cheia (virada) vai por último e avisa que cobre o rosto", () => {
    const o = opcoesDeLegenda(BASE);
    expect(o[o.length - 1]).toMatchObject({ id: "gigante-cinetica-uma-palavra", soImpacto: true });
  });
});

describe("trocar receita e tamanho", () => {
  it("a receita fixa palavras por bloco e posição, e a edição continua válida no contrato", () => {
    const e = trocarReceita({ ...BASE, legenda: { ...BASE.legenda, correcoes: [{ indice: 1, texto: "oi" }] } }, "acumula-relato-intimo");
    expect(e.legenda.receita).toBe("acumula-relato-intimo");
    expect(e.legenda.correcoes).toEqual([{ indice: 1, texto: "oi" }]);
    expect(edicaoVideoSchema.safeParse(e).success).toBe(true);
  });
  it("trocar de receita mantém o tamanho; voltar ao estilo simples tira a receita", () => {
    const g = trocarTamanho(BASE, "G");
    const e = trocarReceita(g, "base-branca-sombra");
    expect(e.legenda.tamanho_pct).toBe(125);
    expect(trocarReceita(e, null).legenda.receita).toBeUndefined();
  });
  it("P, M, G, GG gravam o tamanho_pct e o corpo da letra cresce igual no render", () => {
    const pcts = TAMANHOS_DA_TELA.map((t) => trocarTamanho(BASE, t.id).legenda.tamanho_pct!);
    expect(pcts).toEqual([85, 100, 125, 150]);
    expect(tamanhoDaEdicao(trocarTamanho(BASE, "GG"))).toBe("GG");
    expect(tamanhoDaEdicao(BASE)).toBe("M");
  });
});

describe("tela", () => {
  it("toca na receita e no tamanho, e avisa o que mudou", () => {
    const onReceita = vi.fn();
    const onTamanho = vi.fn();
    render(<EscolherReceita edicao={BASE} onReceita={onReceita} onTamanho={onTamanho} />);
    const grupo = screen.getByRole("radiogroup", { name: "Jeito da legenda" });
    expect(within(grupo).getAllByRole("radio")).toHaveLength(11);
    expect(screen.getAllByText("Recomendada").length).toBeGreaterThan(0);
    fireEvent.click(within(grupo).getByRole("radio", { name: /Editorial com fundo/ }));
    expect(onReceita).toHaveBeenCalledWith("editorial-serifa-em-caixa");
    fireEvent.click(screen.getByRole("radio", { name: "Enorme (GG)" }));
    expect(onTamanho).toHaveBeenCalledWith("GG");
    expect((screen.getByRole("radio", { name: "Média (M)" }) as HTMLInputElement).checked).toBe(true);
  });
  it("tocar na receita já escolhida volta ao estilo simples", () => {
    const onReceita = vi.fn();
    render(<EscolherReceita edicao={trocarReceita(BASE, "discreta-miuda")} onReceita={onReceita} onTamanho={vi.fn()} />);
    fireEvent.click(screen.getByRole("radio", { name: /Discreta/ }));
    expect(onReceita).toHaveBeenCalledWith(null);
  });
  it("a prévia da receita usa o corpo do render vezes o tamanho", () => {
    const palavras = [{ indice: 0, texto: "oi" }, { indice: 1, texto: "mundo" }];
    const { rerender } = render(<LegendaDaReceitaNaTela receita="base-branca-sombra" palavras={palavras} falada={0} acento="#E4071C" />);
    const tam = () => parseFloat((screen.getByTestId("legenda-da-receita") as HTMLElement).style.fontSize);
    const m = tam();
    rerender(<LegendaDaReceitaNaTela receita="base-branca-sombra" palavras={palavras} falada={0} acento="#E4071C" tamanhoPct={150} />);
    expect(tam() / m).toBeCloseTo(1.5, 1);
    expect(escalaDaReceita({ linhaPx: 80 } as never, 150) / escalaDaReceita({ linhaPx: 80 } as never, 100)).toBeCloseTo(1.5, 1);
  });
});
