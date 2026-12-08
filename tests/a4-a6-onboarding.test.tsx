// @vitest-environment jsdom
// Auditoria da noite (A4, A6b, A11): nas três perguntas, o botão grande leva à próxima pergunta e quem quer seguir sem
// responder vê quantas faltam; sem site, os materiais são pedidos só uma vez (no formulário da empresa).
import React, { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { PassoSaber, SABER_VAZIO, type Saber } from "@/components/onboarding/PassoSaber";
import { TelaAjustes } from "@/components/onboarding/TelaAjustes";
import { URL_SEM_SITE } from "@/lib/client/parametros";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }) }));

function Perguntas({ onContinuar = vi.fn(), onVoltar }: { onContinuar?: (usar: boolean) => void; onVoltar?: () => void }) {
  const [saber, setSaber] = useState<Saber>(SABER_VAZIO);
  return <PassoSaber saber={saber} onChange={setSaber} onContinuar={onContinuar} onVoltar={onVoltar} />;
}

const responder = (rotulo: RegExp, texto: string) => fireEvent.change(screen.getByLabelText(rotulo), { target: { value: texto } });
const proxima = () => screen.getByRole("button", { name: /Próxima pergunta/ }) as HTMLButtonElement;

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("reduce"), media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("A4: as três perguntas não se pulam sem aviso", () => {
  it("pergunta 1 vazia: o botão grande é 'Próxima pergunta' (espera a resposta) e não há 'Continuar assim'", () => {
    render(<Perguntas />);
    expect(proxima().disabled).toBe(true);
    expect(screen.queryByRole("button", { name: /Continuar assim/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Continuar sem responder/ })).toBeNull();
    expect(screen.getByRole("button", { name: "Pular por agora" })).toBeTruthy();
  });

  it("respondida a 1: 'Próxima pergunta' é um só botão; seguir sem responder é link pequeno que diz quantas faltam", () => {
    const onContinuar = vi.fn();
    render(<Perguntas onContinuar={onContinuar} />);
    responder(/Qual problema você resolve/, "Paciente esquece consulta");
    expect(screen.getAllByRole("button", { name: /Próxima pergunta/ })).toHaveLength(1);
    expect(proxima().disabled).toBe(false);
    const link = screen.getByRole("button", { name: "Continuar sem responder (faltam 2)" });
    expect(link.className).toMatch(/\btext-sm\b/);
    expect(link.className).not.toMatch(/rounded-full/);
    fireEvent.click(link);
    expect(onContinuar).toHaveBeenCalledWith(true);
  });

  it("'Próxima pergunta' abre a 2 e depois a 3; na 3, o botão grande é 'Continuar'", () => {
    const onContinuar = vi.fn();
    render(<Perguntas onContinuar={onContinuar} />);
    responder(/Qual problema você resolve/, "Paciente esquece consulta");
    fireEvent.click(proxima());
    expect(screen.getByLabelText(/Qual dúvida mais aparece/)).toBeTruthy();
    expect(proxima().disabled).toBe(true);
    responder(/Qual dúvida mais aparece/, "Se precisa trocar de sistema");
    expect(screen.getByRole("button", { name: "Continuar sem responder (falta 1)" })).toBeTruthy();
    fireEvent.click(proxima());
    expect(screen.getByLabelText(/Por que o cliente escolhe/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Próxima pergunta/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Continuar sem responder/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
    expect(onContinuar).toHaveBeenCalledWith(true);
  });

  it("A11: 'Pular por agora', o link de seguir e o voltar têm alvo de 44 px", () => {
    render(<Perguntas onVoltar={vi.fn()} />);
    responder(/Qual problema você resolve/, "Paciente esquece consulta");
    for (const nome of ["Pular por agora", "Continuar sem responder (faltam 2)", /Voltar para a empresa/]) {
      expect(screen.getByRole("button", { name: nome }).className).toMatch(/\bmin-h-11\b/);
    }
  });
});

describe("A6b: sem site, os materiais são pedidos uma vez só", () => {
  it("o formulário da empresa pede os materiais e o passo a passo não tem a etapa Materiais", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ erro: "não achei" }), { status: 404 })));
    render(<TelaAjustes dados={{ url: URL_SEM_SITE, semSite: true, instagram: "", linkedin: "", x: "", facebook: "", quantidade: 6, paletaInstagram: [] }} onGerar={vi.fn()} />);
    fireEvent.change(screen.getByLabelText(/Nome da empresa/i), { target: { value: "Pata Mansa" } });
    fireEvent.change(document.getElementById("empresa-descricao")!, { target: { value: "Creche e banho para cachorros em Campinas." } });
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
    fireEvent.click(await screen.findByRole("button", { name: "Pular por agora" }));
    expect(await screen.findByText("Etapa 1 de 5: Para quem")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /^Continuar/ }));
    expect(await screen.findByText("Etapa 2 de 5: Tom")).toBeTruthy();
  });
});
