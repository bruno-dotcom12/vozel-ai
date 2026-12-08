// @vitest-environment jsdom
// Rodada 11 (Forja): componentes dos créditos na tela do founder. Saldo discreto no menu (nada quando os créditos estão
// fora do ar), custo antes da ação cara e, sem crédito, o aviso com o contato no lugar do botão.
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AvisoSemCreditos, AvisoSemCreditosDaTela, CustoDaAcao, SaldoCreditos, useCustoDaAcao } from "@/components/creditos/Creditos";
import { avisarCreditosMudaram, avisarSemCreditos } from "@/lib/client/creditos";

const PRECOS = { pauta_nova: { nome: "Pauta nova", creditos: 10 }, capa_ia: { nome: "Capa por IA", creditos: 2 }, foto_founder_ia: { nome: "Foto sua por IA", creditos: 2 }, pesquisa_concorrentes: { nome: "Pesquisa de concorrentes", creditos: 4 }, ajuste_post: { nome: "Ajuste", creditos: 1 }, video: { nome: "Vídeo", creditos: 3 }, analise_site: { nome: "Análise", creditos: 1 } };
import { CONTATO_CREDITOS, MSG_SEM_CREDITOS } from "@/lib/creditos/contrato";

const resposta = (saldo: number | null, creditos = 10) => ({
  saldo: saldo === null ? null : { saldo, mensal: 100, renova_em: "2026-10-31T03:00:00Z", consumo: 100 - saldo },
  precos: PRECOS,
  contato: CONTATO_CREDITOS,
  acao: { acao: "pauta_nova", creditos, cabe: saldo === null || saldo >= creditos },
});

function servidor(saldos: (number | null)[]) {
  let i = 0;
  const f = vi.fn(async () => new Response(JSON.stringify(resposta(saldos[Math.min(i++, saldos.length - 1)])), { status: 200 }));
  vi.stubGlobal("fetch", f);
  return f;
}

afterEach(() => {
  cleanup();
  // A busca do saldo é dividida pela tela (cache curto): cada teste começa do zero.
  avisarCreditosMudaram();
  vi.unstubAllGlobals();
});

describe("saldo no menu", () => {
  it("mostra '38 créditos este mês' e a renovação no detalhe", async () => {
    servidor([38]);
    render(<SaldoCreditos />);
    expect(await screen.findByText("38 créditos este mês")).toBeTruthy();
    expect(screen.getByText(/Renova em 31\/10/)).toBeTruthy();
  });

  it("o detalhe fecha com Esc e com clique fora; o uso não vira 'X de Y' quando passa do mensal", async () => {
    servidor([38]);
    const { container } = render(<div><SaldoCreditos /><p>fora</p></div>);
    await screen.findByText("38 créditos este mês");
    const detalhe = container.querySelector("details")!;
    detalhe.open = true;
    fireEvent.keyDown(document, { key: "Escape" });
    expect(detalhe.open).toBe(false);
    detalhe.open = true;
    fireEvent.mouseDown(screen.getByText("fora"));
    expect(detalhe.open).toBe(false);
    expect(screen.getByText("Neste mês você usou 62 créditos.")).toBeTruthy();
  });

  it("créditos fora do ar (saldo null): não mostra nada", async () => {
    const f = servidor([null]);
    const { container } = render(<SaldoCreditos />);
    await waitFor(() => expect(f).toHaveBeenCalled());
    expect(container.textContent).toBe("");
  });

  it("depois de uma ação cobrada, busca de novo", async () => {
    servidor([38, 28]);
    render(<SaldoCreditos />);
    await screen.findByText("38 créditos este mês");
    act(() => avisarCreditosMudaram());
    expect(await screen.findByText("28 créditos este mês")).toBeTruthy();
  });
});

describe("custo antes da ação", () => {
  it("cabe: 'usa 10 créditos'", async () => {
    servidor([38]);
    render(<CustoDaAcao acao="pauta_nova" />);
    expect(await screen.findByText("usa 10 créditos")).toBeTruthy();
  });

  it("não cabe: o aviso com o contato", async () => {
    servidor([3]);
    render(<CustoDaAcao acao="pauta_nova" />);
    const aviso = await screen.findByRole("status");
    expect(aviso.textContent).toContain(MSG_SEM_CREDITOS);
    expect(screen.getByRole("link", { name: CONTATO_CREDITOS }).getAttribute("href")).toBe(`mailto:${CONTATO_CREDITOS}`);
  });

  it("o hook diz se cabe, para a tela trocar o botão pelo aviso", async () => {
    servidor([3]);
    function Botao() {
      const custo = useCustoDaAcao("pauta_nova");
      return custo && !custo.cabe ? <AvisoSemCreditos /> : <button type="button">Nova pauta</button>;
    }
    render(<Botao />);
    expect(screen.getByRole("button", { name: "Nova pauta" })).toBeTruthy();
    expect(await screen.findByRole("status")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Nova pauta" })).toBeNull();
  });

  it("textos sem travessão e sem grátis", async () => {
    servidor([3]);
    const { container } = render(<><SaldoCreditos /><CustoDaAcao acao="pauta_nova" /></>);
    await screen.findByRole("status");
    expect(container.textContent).not.toMatch(/—|grátis|free/i);
  });
});

describe("aviso único da tela", () => {
  it("aparece quando alguma ação ficou sem crédito, e fecha", async () => {
    servidor([0]);
    render(<AvisoSemCreditosDaTela />);
    expect(screen.queryByRole("status")).toBeNull();
    act(() => avisarSemCreditos());
    const aviso = await screen.findByRole("status");
    expect(aviso.textContent).toContain(MSG_SEM_CREDITOS);
    act(() => screen.getByRole("button", { name: /fechar/i }).click());
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("o hook dá o saldo, para o custo de várias fotos", async () => {
    servidor([5]);
    let visto: unknown = null;
    function Fotos() {
      const custo = useCustoDaAcao("pauta_nova");
      visto = custo;
      return null;
    }
    render(<Fotos />);
    await waitFor(() => expect(visto).toEqual({ creditos: 10, cabe: false, saldo: 5 }));
  });
});
