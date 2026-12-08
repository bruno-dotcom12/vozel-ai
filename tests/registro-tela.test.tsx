// @vitest-environment jsdom
// Rodada 9: o registro no conselho (CRO, CRM, OAB...) pedido uma vez, só nos nichos regulados: Sobre você (#registro)
// e o "Preencher agora" no item da peça que pede o registro.
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { RegistroProfissional } from "@/components/estudio/RegistroProfissional";
import { RevisaoNiveis } from "@/components/estudio/RevisaoNiveis";
import { itemDeRegistro } from "@/lib/conhecimento/registro";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function servidorContexto(dados: Record<string, unknown>) {
  const puts: { versaoEsperada: number; dados: Record<string, unknown> }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      if (url === "/api/conta/contexto" && init?.method === "PUT") {
        const corpo = JSON.parse(String(init.body));
        puts.push(corpo);
        return new Response(JSON.stringify({ dados: corpo.dados, versao: corpo.versaoEsperada + 1 }), { status: 200 });
      }
      if (url === "/api/conta/contexto") return new Response(JSON.stringify({ dados, versao: 2 }), { status: 200 });
      return new Response("{}", { status: 404 });
    }),
  );
  return puts;
}

describe("registro profissional em Sobre você", () => {
  it("odontologia: o campo diz 'Número do CRO', com o exemplo, e salvar grava sem apagar o resto", async () => {
    const puts = servidorContexto({ perfil_alvo: "founder" });
    await act(async () => {
      render(<RegistroProfissional nicho="odontologia" />);
    });
    const campo = (await screen.findByLabelText("Número do CRO")) as HTMLInputElement;
    expect(campo.placeholder).toBe("CRO-SC 12345");
    expect(document.getElementById("registro")).toBeTruthy();
    fireEvent.change(campo, { target: { value: "CRO-SC 4321" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    expect(await screen.findByText(/os posts que pediam o registro já saem com ele/)).toBeTruthy();
    expect(puts).toEqual([{ versaoEsperada: 2, dados: { perfil_alvo: "founder", registro_profissional: "CRO-SC 4321" } }]);
  });

  it("nicho que não pede registro: o bloco não aparece", () => {
    servidorContexto({});
    render(<RegistroProfissional nicho="saas-b2b" />);
    expect(screen.queryByText("Registro profissional")).toBeNull();
  });
});

describe("item que pede o registro na peça", () => {
  it("ganha 'Preencher agora', que leva a Sobre você", () => {
    const onPreencher = vi.fn();
    render(<RevisaoNiveis itens={[{ texto: itemDeRegistro("odontologia"), nivel: "bloqueia" }, { texto: "Outro ponto sem fonte.", nivel: "bloqueia" }]} onPreencherRegistro={onPreencher} />);
    const botoes = screen.getAllByRole("button", { name: "Preencher agora" });
    expect(botoes).toHaveLength(1);
    fireEvent.click(botoes[0]);
    expect(onPreencher).toHaveBeenCalled();
    expect(screen.getByText(/Falta o seu registro profissional \(CRO\)/)).toBeTruthy();
  });
});
