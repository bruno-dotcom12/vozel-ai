// @vitest-environment jsdom
// "Precisa revisar" no topo do roteiro (cada lacuna presa à parte, o que a IA fez numa linha) e o Aprovar que pede
// confirmação sem travar (decisão do Maestro, 30/09: quem trava é a publicação).
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { RoteiroCard, revisaoDoRoteiro } from "@/components/estudio/RoteiroCard";
import type { RoteiroVideo } from "@/lib/motor/contrato";

afterEach(cleanup);

const ROTEIRO: RoteiroVideo = {
  id: "r1",
  titulo: "Por que clínica perde paciente",
  rede: "instagram",
  duracao_seg: 40,
  gancho: "Seu paciente não some por acaso.",
  cenas: [{ fala: "Na minha clínica [PREENCHER: quantos pacientes voltavam] voltavam." }, { fala: "Criamos uma regra simples." }],
  chamada_final: "Comenta RETORNO",
  legenda: "Legenda",
  precisa_revisao: [
    "Tirei uma frase que prometia resultado de saúde.",
    "Complete essa fala com as suas palavras.",
    "Confira se o nome da clínica está certo.",
  ],
};

describe("precisa revisar", () => {
  it("lacuna vira 'Cena N: ...', o pedido genérico sai e o que a IA fez fica à parte", () => {
    expect(revisaoDoRoteiro(ROTEIRO)).toEqual({
      pendentes: ["Cena 1: quantos pacientes voltavam", "Confira se o nome da clínica está certo."],
      feitos: ["Tirei uma frase que prometia resultado de saúde."],
    });
    expect(revisaoDoRoteiro({ ...ROTEIRO, cenas: [{ fala: "sem lacuna" }] }).pendentes).toContain("Complete essa fala com as suas palavras.");
  });

  it("a caixa fica no topo, antes do título", () => {
    render(<RoteiroCard roteiro={ROTEIRO} indice={0} />);
    const caixa = screen.getByText("Revise antes de gravar").parentElement!;
    const titulo = screen.getByRole("heading", { name: ROTEIRO.titulo });
    expect(caixa.compareDocumentPosition(titulo) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(caixa).getByText("Ajustamos 1 trecho sozinhos")).toBeTruthy();
  });

  it("Aprovar com revisão aberta pergunta; 'Aprovar mesmo assim' aprova e 'Revisar antes' não", () => {
    const onDecidir = vi.fn();
    render(<RoteiroCard roteiro={ROTEIRO} indice={0} onDecidir={onDecidir} />);
    fireEvent.click(screen.getByRole("button", { name: "Aprovar" }));
    expect(onDecidir).not.toHaveBeenCalled();
    const confirmar = screen.getByRole("group", { name: "Confirmar aprovação" });
    expect(within(confirmar).getByText(/Ainda faltam revisar 2 pontos\. Aprovar mesmo assim\?/)).toBeTruthy();

    fireEvent.click(within(confirmar).getByRole("button", { name: "Revisar antes" }));
    expect(onDecidir).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Aprovar" }));
    fireEvent.click(screen.getByRole("button", { name: "Aprovar mesmo assim" }));
    expect(onDecidir).toHaveBeenCalledWith("aprovado");
  });

  it("sem nada para revisar, aprova direto", () => {
    const onDecidir = vi.fn();
    render(<RoteiroCard roteiro={{ ...ROTEIRO, cenas: [{ fala: "ok" }], precisa_revisao: [] }} indice={0} onDecidir={onDecidir} />);
    fireEvent.click(screen.getByRole("button", { name: "Aprovar" }));
    expect(onDecidir).toHaveBeenCalledWith("aprovado");
  });
});
