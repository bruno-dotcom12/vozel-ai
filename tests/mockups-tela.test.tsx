// @vitest-environment jsdom
import React, { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { EscolherMockups, escolhasDasOpinioes, nomeDoMockup, opinioesGuardadas, type OpinioesMockups } from "@/components/onboarding/Mockups";
import { DEMOS } from "@/lib/engine/demo";
import { montarMockups } from "@/lib/mockups";
import { preferenciasSchema } from "@/lib/motor/contrato";
import type { BrandProfile } from "@/lib/types";
import { construirCatalogo, padroesDoNicho } from "@/lib/virais/catalogo";
import { itensDoArquivo } from "@/lib/virais";

vi.mock("@/components/editor/fontes", async (original) => ({
  ...(await original<typeof import("@/components/editor/fontes")>()),
  carregarFontes: async () => undefined,
}));

const cora = DEMOS.find((d) => d.brand.dominio === "cora.com.br")!.brand as BrandProfile;
const pref = preferenciasSchema.parse({
  perfil_alvo: "founder",
  conhecimento_founder: { crenca_contraria: "Planilha não é controle financeiro, é esperança." },
});
const mockups = montarMockups(cora, pref, padroesDoNicho(construirCatalogo(itensDoArquivo()), "fintech", 20), 8);
const nome = nomeDoMockup;
const marca = { nome: cora.nome, handle: "cora", logo: null, dominio: cora.dominio };

function Tela({ inicial = {} }: { inicial?: OpinioesMockups }) {
  const [opinioes, setOpinioes] = useState<OpinioesMockups>(inicial);
  return (
    <>
      <EscolherMockups
        estado={{ fase: "pronto", mockups }}
        marca={marca}
        opinioes={opinioes}
        onOpinar={(id, o) =>
          setOpinioes((x) => {
            const n = { ...x };
            if (o) n[id] = o;
            else delete n[id];
            return n;
          })
        }
      />
      <output data-testid="escolhas">{JSON.stringify(escolhasDasOpinioes(mockups, opinioes) ?? null)}</output>
    </>
  );
}

afterEach(cleanup);

describe("exemplos do fim do onboarding", () => {
  it("mostra cada tipo com o nome, a descrição e Gostei / Não quero; marcar vira preferencias.mockups", () => {
    render(<Tela />);
    const lista = screen.getByRole("list", { name: "Exemplos de post com a sua marca" });
    const cartoes = within(lista).getAllByRole("listitem");
    expect(cartoes.length).toBe(mockups.length);
    expect(screen.getByText("Nenhum marcado ainda. Pode gerar assim mesmo.")).toBeTruthy();

    const [a, b] = mockups;
    const gostei = screen.getByRole("button", { name: `Gostei: ${nome(a)}` });
    fireEvent.click(gostei);
    expect(gostei.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: `Não quero: ${nome(b)}` }));
    expect(screen.getByText("1 marcado como gostei · 1 que você não quer")).toBeTruthy();
    const escolhas = JSON.parse(screen.getByTestId("escolhas").textContent!);
    expect(escolhas.gostei.map((e: { padrao_id: string }) => e.padrao_id)).toEqual([a.padrao_id]);
    expect(escolhas.nao_quero.map((e: { padrao_id: string }) => e.padrao_id)).toEqual([b.padrao_id]);

    // Tocar de novo desmarca: sem opinião não entra em nenhuma lista.
    fireEvent.click(gostei);
    fireEvent.click(screen.getByRole("button", { name: `Não quero: ${nome(b)}` }));
    expect(screen.getByTestId("escolhas").textContent).toBe("null");
  });

  it("as palavras da pessoa aparecem marcadas; nada de grátis nem de nome interno", () => {
    render(<Tela />);
    if (mockups.some((m) => m.frase_origem === "voce")) expect(screen.getAllByText("Com as suas palavras").length).toBeGreaterThan(0);
    expect(document.body.textContent).not.toMatch(/grátis|gratuit|padrao_id|tipo_gancho|—/i);
  });

  it("escolhas guardadas voltam marcadas nos exemplos de agora", () => {
    const guardadas = escolhasDasOpinioes(mockups, { [mockups[2].id]: "gostei", [mockups[3].id]: "nao_quero" });
    expect(opinioesGuardadas(mockups, guardadas)).toEqual({ [mockups[2].id]: "gostei", [mockups[3].id]: "nao_quero" });
    expect(opinioesGuardadas(mockups, undefined)).toEqual({});
  });

  it("carregando e erro: dá para seguir sem os exemplos", () => {
    const { rerender } = render(<EscolherMockups estado={{ fase: "carregando" }} marca={marca} opinioes={{}} onOpinar={() => {}} />);
    expect(screen.getByText("Montando os exemplos com a sua marca…")).toBeTruthy();
    rerender(<EscolherMockups estado={{ fase: "erro", mensagem: "Não deu para montar os exemplos agora. Você pode pular esta etapa." }} marca={marca} opinioes={{}} onOpinar={() => {}} />);
    expect(screen.getByRole("alert").textContent).toMatch(/pular esta etapa/);
  });
});

describe("exemplos R10: molde, vídeo e por que funciona", () => {
  const video = { padrao_id: "video--curiosidade", tipo_gancho: "curiosidade" as const, prova: null };
  const r10 = montarMockups(cora, pref, padroesDoNicho(construirCatalogo(itensDoArquivo()), "fintech", 20), 8, {}, video);
  const tela = () => render(<EscolherMockups estado={{ fase: "pronto", mockups: r10 }} marca={marca} opinioes={{}} onOpinar={() => {}} />);

  it("o carrossel troca da capa para a lâmina do molde (passo, checklist, comparação)", () => {
    tela();
    const passo = r10.find((m) => m.molde === "passo")!;
    const cartao = screen.getByRole("group", { name: `Exemplo: ${nomeDoMockup(passo)}` });
    const capa = within(cartao).getByRole("button", { name: "Ver a capa" });
    const dentro = within(cartao).getByRole("button", { name: "Ver o passo a passo" });
    expect(capa.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(dentro);
    expect(dentro.getAttribute("aria-pressed")).toBe("true");
    expect(capa.getAttribute("aria-pressed")).toBe("false");
  });

  it("o vídeo curto tem moldura de vídeo e diz que a frase vai escrita na tela", () => {
    tela();
    const roteiro = r10.find((m) => m.molde === "roteiro")!;
    const cartao = screen.getByRole("group", { name: `Exemplo: ${nomeDoMockup(roteiro)}` });
    expect(within(cartao).getByText("Vídeo")).toBeTruthy();
    expect(within(cartao).getByText(/escrita na tela nos 3 primeiros segundos/)).toBeTruthy();
  });

  it("todo cartão diz por que funciona, uma vez só; com post de referência, o link para conferir", () => {
    const comProva = r10.map((m, i) => (i === 0 ? { ...m, prova: { id: "p", origem: "radar", link: "https://www.instagram.com/p/xyz/", perfil: { usuario: "contaazul" }, multiplo: 7.1, por_que: m.por_que_funciona, data: "2026-09-20" } as unknown as typeof m.prova } : m));
    render(<EscolherMockups estado={{ fase: "pronto", mockups: comProva }} marca={marca} opinioes={{}} onOpinar={() => {}} />);
    for (const m of comProva) expect(screen.getAllByText(m.por_que_funciona).length).toBe(1);
    expect(screen.getAllByText("Por que funciona:").length).toBe(comProva.length);
    const link = screen.getByRole("link", { name: /abre em outra aba/ });
    expect(link.getAttribute("href")).toBe("https://www.instagram.com/p/xyz/");
  });
});
