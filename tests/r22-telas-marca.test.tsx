// @vitest-environment jsdom
// R22 telas: na parte de marca do onboarding, a escolha do @ no topo dos posts (com prévia lado a lado, padrão sem @) e
// o tipo da conta no Instagram e no TikTok (pessoal, criador, empresa), com a razão da pergunta em uma linha.
import React, { useEffect } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { ResumoNegocio, useResumoNegocio } from "@/components/onboarding/ResumoNegocio";
import type { BrandProfile } from "@/lib/types";
import recallo from "./fixtures/marcas/recallo.json";

const brand = recallo as BrandProfile;
const entrada = { brand, founder: {}, materiais: [] };

let ultimo: ReturnType<typeof useResumoNegocio>;
function Tela({ instagram }: { instagram?: string }) {
  const b = instagram ? { ...brand, handles: { ...brand.handles, instagram } } : brand;
  const controle = useResumoNegocio({ entrada: { ...entrada, brand: b }, revisao: 1, chaveEntrada: "k", pendente: false, ativo: false });
  useEffect(() => {
    ultimo = controle;
  });
  return <ResumoNegocio controle={controle} />;
}
const confirmado = () => {
  const c = ultimo.montar();
  if (typeof c === "string") throw new Error(c);
  return c;
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("@ no topo dos posts", () => {
  it("pergunta com duas prévias lado a lado e o padrão é sem @", () => {
    render(<Tela instagram="@recallo.app" />);
    const grupo = screen.getByRole("radiogroup", { name: /Mostrar meu @ no topo dos posts\?/ });
    const sem = within(grupo).getByRole("radio", { name: /Sem @/ }) as HTMLInputElement;
    const com = within(grupo).getByRole("radio", { name: /Com @/ }) as HTMLInputElement;
    expect(sem.checked).toBe(true);
    expect(com.checked).toBe(false);
    // Prévia com o @ da conta numa das duas; a outra sem nenhum @.
    expect(within(grupo).getAllByText("@recallo.app")).toHaveLength(1);
    expect(confirmado().mostrar_arroba).toBeUndefined();
  });

  it("sem @ conhecido, a prévia usa um exemplo", () => {
    render(<Tela />);
    expect(screen.getByText("@suaempresa")).toBeTruthy();
  });

  it("escolher 'Com @' vai para o contexto confirmado e dá para voltar", () => {
    render(<Tela />);
    fireEvent.click(screen.getByRole("radio", { name: /Com @/ }));
    expect(confirmado().mostrar_arroba).toBe(true);
    fireEvent.click(screen.getByRole("radio", { name: /Sem @/ }));
    expect(confirmado().mostrar_arroba).toBeFalsy();
  });
});

describe("tipo da conta", () => {
  it("explica em uma linha por que pergunta e oferece pessoal, criador e empresa em cada rede", () => {
    render(<Tela />);
    expect(screen.getByText(/para sugerir músicas que a sua conta pode usar/i)).toBeTruthy();
    for (const rede of ["Instagram", "TikTok"]) {
      const grupo = screen.getByRole("radiogroup", { name: new RegExp(`Tipo da conta no ${rede}`) });
      for (const tipo of ["Pessoal", "Criador", "Empresa"]) expect(within(grupo).getByRole("radio", { name: tipo })).toBeTruthy();
      expect(within(grupo).queryAllByRole("radio").filter((r) => (r as HTMLInputElement).checked)).toHaveLength(0);
    }
  });

  it("sem resposta, nada vai no contexto", () => {
    render(<Tela />);
    expect(confirmado().tipo_conta).toBeUndefined();
  });

  it("cada rede guarda o seu tipo e dá para trocar", () => {
    render(<Tela />);
    const ig = screen.getByRole("radiogroup", { name: /Tipo da conta no Instagram/ });
    const tt = screen.getByRole("radiogroup", { name: /Tipo da conta no TikTok/ });
    fireEvent.click(within(ig).getByRole("radio", { name: "Empresa" }));
    expect(confirmado().tipo_conta).toEqual({ instagram: "empresa" });
    fireEvent.click(within(tt).getByRole("radio", { name: "Criador" }));
    expect(confirmado().tipo_conta).toEqual({ instagram: "empresa", tiktok: "criador" });
    fireEvent.click(within(ig).getByRole("radio", { name: "Pessoal" }));
    expect(confirmado().tipo_conta).toEqual({ instagram: "pessoal", tiktok: "criador" });
  });
});

describe("texto da tela", () => {
  it("sem travessão, sem 'grátis' e sem 'free'", () => {
    const { container } = render(<Tela instagram="@recallo.app" />);
    const texto = container.textContent ?? "";
    expect(texto).not.toMatch(/—|grátis|gratis|\bfree\b/i);
    expect(texto).not.toMatch(/não é .{1,40}, é /i);
  });
});
