// @vitest-environment jsdom
// Banca 14: o founder liga ou desliga a música do vídeo e escolhe a faixa entre as licenciadas.
import React from "react";
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { TrilhaDoVideo } from "@/components/estudio/video/TrilhaDoVideo";
import { VIDEO_EXEMPLO } from "@/components/estudio/video/exemplo";
import { edicaoVideoSchema, type EdicaoVideo } from "@/lib/video/contrato";
import { FAIXAS_DA_TELA, faixaPorId, opcoesDeMusica } from "@/lib/video/musica-escolha";

afterEach(cleanup);
const BASE = (VIDEO_EXEMPLO as unknown as { edicao: EdicaoVideo }).edicao;

describe("faixas", () => {
  it("a lista da tela é a do banco licenciado (catalogo/sons/manifesto.json), sem desvio", () => {
    const m = JSON.parse(readFileSync("catalogo/sons/manifesto.json", "utf8")) as { faixas: { id: string; titulo: string; pagina: string; clima: string; energia: string; ia_gerada: boolean }[] };
    expect(FAIXAS_DA_TELA.map((f) => [f.id, f.titulo, f.pagina, f.clima, f.energia, f.ia_gerada])).toEqual(m.faixas.map((f) => [f.id, f.titulo, f.pagina, f.clima, f.energia, f.ia_gerada]));
  });
  it("só entram faixas licenciadas, sem IA e sem energia alta; a primeira é a recomendada e a escolha é estável", () => {
    const o = opcoesDeMusica({ semente: "v1", tom: "calmo" });
    expect(o.length).toBeGreaterThan(3);
    expect(o.every((x) => !x.ia_gerada && x.energia !== "alta")).toBe(true);
    expect(o.filter((x) => x.recomendada)).toHaveLength(1);
    expect(o[0].recomendada).toBe(true);
    expect(opcoesDeMusica({ semente: "v1", tom: "calmo" })[0].id).toBe(o[0].id);
    expect(new Set(o.map((x) => `${x.titulo}|${x.clima}`)).size).toBe(o.length);
  });
  it("faixaPorId recusa IA, energia alta e id desconhecido", () => {
    expect(faixaPorId("180403")?.id).toBe("180403");
    expect(faixaPorId("576562")).toBeUndefined();
    expect(faixaPorId("164589")).toBeUndefined();
    expect(faixaPorId("x")).toBeUndefined();
    expect(faixaPorId(null)).toBeUndefined();
  });
  it("a edição aceita musica ligada, desligada, com ou sem faixa; sem o campo é a de hoje", () => {
    for (const musica of [undefined, { ativa: true, faixa: null }, { ativa: false, faixa: null }, { ativa: true, faixa: "180403" }])
      expect(edicaoVideoSchema.safeParse({ ...BASE, ...(musica ? { musica } : {}) }).success).toBe(true);
    expect(edicaoVideoSchema.safeParse({ ...BASE, musica: { ativa: "sim", faixa: null } }).success).toBe(false);
  });
});

describe("tela da música", () => {
  it("vem ligada, mostra as faixas com a recomendada marcada e links oficiais, sem texto proibido", () => {
    const { container } = render(<TrilhaDoVideo edicao={BASE} semente="v1" onMusica={vi.fn()} />);
    expect((screen.getByRole("switch") as HTMLInputElement).checked).toBe(true);
    const grupo = screen.getByRole("radiogroup", { name: "Faixa da música" });
    expect(within(grupo).getAllByRole("radio").length).toBeGreaterThan(3);
    expect(screen.getAllByText("Recomendada")).toHaveLength(1);
    const link = screen.getAllByRole("link", { name: /Ouvir/ })[0] as HTMLAnchorElement;
    expect(link.href).toMatch(/^https:\/\/pixabay\.com\//);
    expect(container.textContent).not.toMatch(/—|grátis|free/i);
  });
  it("desligar mostra o aviso e esconde as faixas; avisa com ativa:false", () => {
    const onMusica = vi.fn();
    const { rerender } = render(<TrilhaDoVideo edicao={BASE} semente="v1" onMusica={onMusica} />);
    fireEvent.click(screen.getByRole("switch"));
    expect(onMusica).toHaveBeenCalledWith({ ativa: false, faixa: null });
    rerender(<TrilhaDoVideo edicao={{ ...BASE, musica: { ativa: false, faixa: null } }} semente="v1" onMusica={onMusica} />);
    expect(screen.queryByRole("radiogroup")).toBeNull();
    expect(screen.getByText("O vídeo sai só com a sua voz.")).toBeTruthy();
  });
  it("escolher outra faixa grava o id; escolher a recomendada volta a null", () => {
    const onMusica = vi.fn();
    render(<TrilhaDoVideo edicao={BASE} semente="v1" onMusica={onMusica} />);
    const radios = screen.getAllByRole("radio");
    fireEvent.click(radios[1]);
    const id = opcoesDeMusica({ semente: "v1", tom: "calmo" })[1].id;
    expect(onMusica).toHaveBeenLastCalledWith({ ativa: true, faixa: id });
    cleanup();
    render(<TrilhaDoVideo edicao={{ ...BASE, musica: { ativa: true, faixa: id } }} semente="v1" onMusica={onMusica} />);
    fireEvent.click(screen.getAllByRole("radio")[0]);
    expect(onMusica).toHaveBeenLastCalledWith({ ativa: true, faixa: null });
  });
  it("som de teclado: vem ligado, desliga e liga; a edição aceita o campo", () => {
    const onTique = vi.fn();
    const { rerender } = render(<TrilhaDoVideo edicao={BASE} semente="v1" onMusica={vi.fn()} onTique={onTique} />);
    const sw = screen.getByRole("switch", { name: /Som de teclado/ }) as HTMLInputElement;
    expect(sw.checked).toBe(true);
    fireEvent.click(sw);
    expect(onTique).toHaveBeenCalledWith(false);
    rerender(<TrilhaDoVideo edicao={{ ...BASE, tique_teclado: false }} semente="v1" onMusica={vi.fn()} onTique={onTique} />);
    expect((screen.getByRole("switch", { name: /Som de teclado/ }) as HTMLInputElement).checked).toBe(false);
    expect(edicaoVideoSchema.safeParse({ ...BASE, tique_teclado: false }).success).toBe(true);
    expect(edicaoVideoSchema.safeParse({ ...BASE, tique_teclado: "nao" }).success).toBe(false);
  });
});
