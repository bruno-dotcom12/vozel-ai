// @vitest-environment jsdom
// Rodada 19, Onda 2 (Vitral): no onboarding, o bloco "Para seus posts terem a sua cara" fecha com "Uma frase que um cliente já disse". As
// frases ficam no estado da tela (vão para o contexto da conta junto com as respostas, ver TelaAjustes) e só aparecem com a conta ligada.
import React, { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { PassoSaber, SABER_VAZIO, type Saber } from "@/components/onboarding/PassoSaber";
import type { FalaReal } from "@/lib/motor/contrato";

// O gravador tem cobertura própria (tests/gravador.test.tsx); aqui só ocupa o lugar do botão.
vi.mock("@/components/gravacao/Gravador", () => ({ Gravador: () => <button type="button">Simular gravação</button> }));

const RESPONDIDO: Partial<Saber> = { problema_cliente: "Perde venda no WhatsApp.", objecao_cliente: "Se precisa trocar de sistema.", diferencial: "Configura tudo em um dia." };
const FALA: FalaReal = { id: "f-um", caso: "A cliente que achou que o aparelho tinha acabado", fala: "Achei que tinha acabado, ia comprar outro.", quem: "uma cliente", pode_citar_nome: false, origem: "onboarding" };
const MEMORIA = {
  itens: [
    { id: "m1", perfil: "founder", tipo: "historia", texto: "A cliente que quase desistiu no primeiro mês.", texto_original: null, fonte: "manual", fonte_id: null, usado_em_posts: 0, ultimo_uso: null, ativo: true, criado_em: "2026-10-01", atualizado_em: "2026-10-01" },
    { id: "m2", perfil: "founder", tipo: "opiniao", texto: "Desconto atrai o cliente errado.", texto_original: null, fonte: "manual", fonte_id: null, usado_em_posts: 0, ultimo_uso: null, ativo: true, criado_em: "2026-10-01", atualizado_em: "2026-10-01" },
  ],
  estilo: {},
};

const mudancas = vi.fn();
function Passo({ falasIniciais = [], saberInicial = RESPONDIDO, leitura = null, comFalas = true }: { falasIniciais?: FalaReal[]; saberInicial?: Partial<Saber>; leitura?: { grifos: string[] } | null; comFalas?: boolean }) {
  const [saber, setSaber] = useState<Saber>({ ...SABER_VAZIO, ...saberInicial });
  const [falas, setFalas] = useState<FalaReal[]>(falasIniciais);
  return (
    <PassoSaber
      saber={saber}
      onChange={setSaber}
      onContinuar={vi.fn()}
      leitura={leitura}
      {...(comFalas
        ? {
            falas,
            onFalas: (f: FalaReal[]) => {
              mudancas(f);
              setFalas(f);
            },
          }
        : {})}
    />
  );
}

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_CONTA_ENABLED", "1");
  window.scrollTo = vi.fn();
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({ ok: true, status: 200, json: async () => MEMORIA })),
  );
});
afterEach(() => {
  cleanup();
  mudancas.mockReset();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const titulo = () => screen.getByRole("heading", { name: "Uma frase que um cliente já disse" });
function preencher() {
  fireEvent.change(screen.getByLabelText("De que história é esta frase?"), { target: { value: FALA.caso } });
  fireEvent.change(screen.getByLabelText("O que a pessoa disse, do jeito que disse"), { target: { value: FALA.fala } });
  fireEvent.change(screen.getByLabelText("Quem disse?"), { target: { value: "uma cliente" } });
}

describe("onboarding: uma frase que um cliente já disse", () => {
  it("aparece no fim do bloco opcional, com a razão de pedirmos e o aviso da ligação ao caso", () => {
    const { container } = render(<Passo />);
    expect(screen.getByRole("heading", { name: "Para seus posts terem a sua cara" })).toBeTruthy();
    expect(titulo()).toBeTruthy();
    expect(container.textContent).toContain("O post não inventa o que um cliente disse. Com uma frase de verdade, ele fica mais vivo.");
    expect(container.textContent).toContain("A frase só volta em posts que contam essa mesma história.");
    expect(screen.getByRole("button", { name: "Acrescentar uma frase" })).toBeTruthy();
  });

  it("só depois das três perguntas, junto do bloco opcional", () => {
    render(<Passo saberInicial={{}} />);
    expect(screen.queryByRole("heading", { name: "Uma frase que um cliente já disse" })).toBeNull();
  });

  it("acrescentar entrega a lista nova à tela, com origem onboarding, e mostra a frase", () => {
    render(<Passo />);
    fireEvent.click(screen.getByRole("button", { name: "Acrescentar uma frase" }));
    // o título do formulário não repete o da seção
    expect(screen.getAllByRole("heading", { name: "Uma frase que um cliente já disse" })).toHaveLength(1);
    preencher();
    fireEvent.click(screen.getByRole("button", { name: "Guardar a frase" }));
    return waitFor(() => expect(mudancas).toHaveBeenCalledTimes(1)).then(() => {
      const [lista] = mudancas.mock.calls[0] as [FalaReal[]];
      expect(lista).toHaveLength(1);
      expect(lista[0]).toMatchObject({ caso: FALA.caso, fala: FALA.fala, quem: "uma cliente", pode_citar_nome: false, origem: "onboarding" });
      expect(lista[0].id).toBeTruthy();
      expect(screen.getByText(`“${FALA.fala}”`)).toBeTruthy();
    });
  });

  it("falta preencher: não entrega nada e diz o que falta", () => {
    render(<Passo />);
    fireEvent.click(screen.getByRole("button", { name: "Acrescentar uma frase" }));
    fireEvent.click(screen.getByRole("button", { name: "Guardar a frase" }));
    expect(screen.getAllByRole("alert").map((a) => a.textContent)).toContain("Conte em uma linha de que história é esta frase.");
    expect(mudancas).not.toHaveBeenCalled();
  });

  it("editar e apagar entregam a lista nova, mantendo o id", async () => {
    render(<Passo falasIniciais={[FALA, { ...FALA, id: "f-dois", fala: "Outra frase de outro cliente." }]} />);
    fireEvent.click(screen.getAllByRole("button", { name: /^Editar: / })[0]);
    fireEvent.change(screen.getByLabelText("O que a pessoa disse, do jeito que disse"), { target: { value: "Achei que o aparelho tinha acabado." } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(mudancas).toHaveBeenCalledTimes(1));
    expect((mudancas.mock.calls[0][0] as FalaReal[]).map((f) => [f.id, f.fala])).toEqual([
      ["f-um", "Achei que o aparelho tinha acabado."],
      ["f-dois", "Outra frase de outro cliente."],
    ]);
    fireEvent.click(screen.getAllByRole("button", { name: /^Apagar: / })[1]);
    fireEvent.click(screen.getByRole("button", { name: "Apagar" }));
    await waitFor(() => expect(mudancas).toHaveBeenCalledTimes(2));
    expect((mudancas.mock.calls[1][0] as FalaReal[]).map((f) => f.id)).toEqual(["f-um"]);
  });

  it("liga a frase a uma história que o founder já contou, quando a memória tem", async () => {
    render(<Passo />);
    fireEvent.click(screen.getByRole("button", { name: "Acrescentar uma frase" }));
    const lista = (await screen.findByLabelText(/qual história que você já contou/)) as HTMLSelectElement;
    await waitFor(() => expect(within(lista).getAllByRole("option")).toHaveLength(2));
    expect(within(lista).getAllByRole("option")[1].textContent).toMatch(/^A cliente que quase desistiu/);
    preencher();
    fireEvent.change(lista, { target: { value: "m1" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar a frase" }));
    await waitFor(() => expect(mudancas).toHaveBeenCalledTimes(1));
    expect((mudancas.mock.calls[0][0] as FalaReal[])[0].memoria_id).toBe("m1");
  });

  it("sem conta, o onboarding fica como era: sem o bloco e sem pedir a memória", () => {
    vi.stubEnv("NEXT_PUBLIC_CONTA_ENABLED", "");
    render(<Passo />);
    expect(screen.queryByRole("heading", { name: "Uma frase que um cliente já disse" })).toBeNull();
    expect(screen.getByRole("heading", { name: "Para seus posts terem a sua cara" })).toBeTruthy();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("na demo dos jurados (respostas já escritas para ler) e quando a tela não passa as frases, o bloco não aparece", () => {
    const { unmount } = render(<Passo leitura={{ grifos: [] }} />);
    expect(screen.queryByRole("heading", { name: "Uma frase que um cliente já disse" })).toBeNull();
    unmount();
    render(<Passo comFalas={false} />);
    expect(screen.queryByRole("heading", { name: "Uma frase que um cliente já disse" })).toBeNull();
  });

  it("o texto do bloco não traz travessão nem a palavra grátis", () => {
    const { container } = render(<Passo falasIniciais={[FALA]} />);
    fireEvent.click(screen.getByRole("button", { name: "Acrescentar outra frase" }));
    expect(container.textContent).not.toMatch(/—|gr[aá]tis|free/i);
  });
});
