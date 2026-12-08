// @vitest-environment jsdom
import React from "react";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import Termos from "@/app/termos/page";
import Privacidade from "@/app/privacidade/page";
import { CONTATO, RESPONSAVEL, TERMOS_VERSAO, VIGENCIA } from "@/lib/legal";

afterEach(cleanup);

describe("páginas de Termos e Privacidade", () => {
  it("Termos: título, vigência e link para a Privacidade", () => {
    render(<Termos />);
    expect(screen.getByRole("heading", { level: 1, name: "Termos de Uso" })).toBeTruthy();
    expect(screen.getByText(`Em vigor desde ${VIGENCIA}.`)).toBeTruthy();
    expect(screen.getAllByRole("link", { name: "Política de Privacidade" })[0].getAttribute("href")).toBe("/privacidade");
  });

  it("Privacidade: direitos da LGPD e os serviços que recebem dados", () => {
    render(<Privacidade />);
    expect(screen.getByRole("heading", { level: 1, name: "Política de Privacidade" })).toBeTruthy();
    for (const servico of ["Supabase:", "Anthropic (Claude):", "Zernio:", "Resend:"]) expect(screen.getByText(servico)).toBeTruthy();
    expect(screen.getByText(/Autoridade Nacional de Proteção de Dados/)).toBeTruthy();
  });

  it("sem responsável e contato preenchidos, mostra 'a definir' (preencher em src/lib/legal.ts antes de abrir ao público)", () => {
    render(<Privacidade />);
    if (!RESPONSAVEL) expect(screen.getAllByText("a definir").length).toBeGreaterThan(0);
    if (CONTATO) expect(screen.getAllByRole("link", { name: CONTATO })[0].getAttribute("href")).toBe(`mailto:${CONTATO}`);
  });

  it("nenhum travessão nem 'grátis' no texto", () => {
    const { container } = render(<><Termos /><Privacidade /></>);
    const texto = container.textContent ?? "";
    expect(texto).not.toMatch(/—|gr[aá]tis|gratuit/i);
  });

  it("versão dos termos no formato de data (gravada no aceite do cadastro)", () => {
    expect(TERMOS_VERSAO).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});
