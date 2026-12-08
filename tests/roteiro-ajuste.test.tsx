// @vitest-environment jsdom
// Roteiro de vídeo: Customizar (à mão) e Pedir ajuste (texto ou voz) viram edição do roteiro, com desfazer,
// e a edição vai para /api/conta/decisoes como "editado" com tipo "roteiro".
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { RoteiroCard } from "@/components/estudio/RoteiroCard";
import { useFeedback } from "@/components/estudio/useFeedback";
import { edicaoDoRoteiro, type EdicaoRoteiro } from "@/lib/client/ajuste";
import { corpoDecisaoRoteiro } from "@/lib/client/aprendizado";
import type { RoteiroVideo } from "@/lib/motor/contrato";
import type { Analise } from "@/lib/types";

vi.mock("@/components/gravacao/Gravador", () => ({
  Gravador: ({ rotuloGravar }: { rotuloGravar?: string }) => <button type="button">{rotuloGravar}</button>,
}));

const ROTEIRO: RoteiroVideo = {
  id: "r1",
  titulo: "Por que clínica perde paciente",
  rede: "instagram",
  duracao_seg: 45,
  gancho: "Seu paciente não some por acaso.",
  cenas: [{ fala: "Primeira fala", tela: "Texto na tela" }, { fala: "Segunda fala" }],
  chamada_final: "Comenta QUERO",
  legenda: "Legenda original",
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe("funções do roteiro", () => {
  it("edição guarda só o que mudou; igual ao original vira null", () => {
    expect(edicaoDoRoteiro(ROTEIRO, { ...ROTEIRO, gancho: "Novo gancho", cenas: [ROTEIRO.cenas[0]] })).toEqual({ gancho: "Novo gancho", cenas: [ROTEIRO.cenas[0]] });
    expect(edicaoDoRoteiro(ROTEIRO, { ...ROTEIRO, cenas: ROTEIRO.cenas.map((c) => ({ ...c })) })).toBeNull();
    expect(edicaoDoRoteiro(ROTEIRO, { ...ROTEIRO, dica_gravacao: "" })).toBeNull();
    expect(edicaoDoRoteiro(ROTEIRO, { ...ROTEIRO, dica_gravacao: "Grave na janela" })).toEqual({ dica_gravacao: "Grave na janela" });
  });

  it("decisão do roteiro leva tipo, antes e depois com as mesmas chaves", () => {
    expect(corpoDecisaoRoteiro("a1", ROTEIRO, { gancho: "Novo" })).toEqual({
      tipo: "roteiro",
      analise_id: "a1",
      roteiro_id: "r1",
      decisao: "editado",
      roteiro: ROTEIRO,
      edicao: { antes: { gancho: ROTEIRO.gancho }, depois: { gancho: "Novo" } },
    });
    expect(corpoDecisaoRoteiro("a1", ROTEIRO, null)).toBeNull();
    expect(corpoDecisaoRoteiro("a1", ROTEIRO, { gancho: ROTEIRO.gancho })).toBeNull();
  });
});

/** O cartão com a edição guardada no próprio teste, como o painel faz. */
function Cartao({ onEdicao, podeAjustar = false }: { onEdicao: (e: EdicaoRoteiro | null) => void; podeAjustar?: boolean }) {
  const [edicao, setEdicao] = React.useState<EdicaoRoteiro | null>(null);
  return (
    <RoteiroCard
      roteiro={ROTEIRO}
      indice={0}
      edicao={edicao}
      analiseId="a1"
      podeAjustar={podeAjustar}
      onEdicao={(e) => {
        setEdicao(e);
        onEdicao(e);
      }}
    />
  );
}

describe("cartão do roteiro", () => {
  it("roteiro provisório (sem onEdicao) não mostra Customizar nem Pedir ajuste", () => {
    render(<RoteiroCard roteiro={ROTEIRO} indice={0} />);
    expect(screen.queryByRole("button", { name: "Customizar" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Pedir ajuste" })).toBeNull();
  });

  it("Customizar edita gancho e cenas, marca como editado e volta ao original", () => {
    const onEdicao = vi.fn();
    render(<Cartao onEdicao={onEdicao} />);
    expect(screen.queryByRole("button", { name: "Pedir ajuste" })).toBeNull(); // sem conta
    fireEvent.click(screen.getByRole("button", { name: "Customizar" }));
    fireEvent.change(screen.getByLabelText("Primeiros 3 segundos"), { target: { value: "Paciente some por um motivo." } });
    fireEvent.click(screen.getByRole("button", { name: "Tirar a cena 2" }));
    fireEvent.click(screen.getByRole("button", { name: "Adicionar cena" }));
    fireEvent.change(screen.getByLabelText("Fala da cena 2"), { target: { value: "Cena nova" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));

    expect(onEdicao).toHaveBeenLastCalledWith({ gancho: "Paciente some por um motivo.", cenas: [{ fala: "Primeira fala", tela: "Texto na tela" }, { fala: "Cena nova" }] });
    expect(screen.getByText("Paciente some por um motivo.")).toBeTruthy();
    expect(screen.getByText("Cena nova")).toBeTruthy();
    expect(screen.getByText("editado")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Customizar" }));
    fireEvent.click(screen.getByRole("button", { name: "Voltar ao original" }));
    expect(onEdicao).toHaveBeenLastCalledWith(null);
    expect(screen.getByText(ROTEIRO.gancho)).toBeTruthy();
  });

  it("Pedir ajuste manda o roteiro na tela, aplica o que voltou e deixa desfazer", async () => {
    const pedidos: Record<string, unknown>[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (caminho: string, init?: RequestInit) => {
        pedidos.push({ caminho, ...JSON.parse(String(init?.body)) });
        return { ok: true, status: 200, json: async () => ({ status: "ok", roteiro: { ...ROTEIRO, chamada_final: "Salva este vídeo" }, mudancas: ["Troquei o fechamento"] }) };
      }),
    );
    const onEdicao = vi.fn();
    render(<Cartao onEdicao={onEdicao} podeAjustar />);
    fireEvent.click(screen.getByRole("button", { name: "Pedir ajuste" }));
    expect(screen.getByRole("button", { name: "Falar o ajuste" })).toBeTruthy();
    fireEvent.change(screen.getByLabelText("O que você quer mudar"), { target: { value: "fecha pedindo para salvar" } });
    fireEvent.click(screen.getByRole("button", { name: "Ajustar" }));

    expect(await screen.findByText("Troquei o fechamento")).toBeTruthy();
    expect(pedidos[0]).toMatchObject({ caminho: "/api/conta/roteiros/ajustar", analise_id: "a1", roteiro_id: "r1", instrucao: "fecha pedindo para salvar", roteiro: { id: "r1" } });
    expect(onEdicao).toHaveBeenLastCalledWith({ chamada_final: "Salva este vídeo" });
    expect(screen.getByText("Salva este vídeo")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Desfazer" }));
    expect(onEdicao).toHaveBeenLastCalledWith(null);
    expect(screen.getByText(ROTEIRO.chamada_final)).toBeTruthy();
  });
});

describe("decisão do roteiro indo para a conta", () => {
  const analise = { id: "an1", nicho: "saas", brand: { dominio: "exemplo.com" }, posts: [] } as unknown as Analise;

  it("com conta, a edição vai com tipo roteiro; sem conta, nada vai", async () => {
    const chamadas: { caminho: string; corpo: Record<string, unknown> }[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (caminho: string, init?: RequestInit) => {
        chamadas.push({ caminho, corpo: JSON.parse(String(init?.body)) });
        return { ok: true, status: 201, json: async () => ({ ok: true, id: "d1" }) };
      }),
    );
    const sem = renderHook(() => useFeedback(analise, { aprender: false }));
    act(() => sem.result.current.editarRoteiro(ROTEIRO, { gancho: "Outro" }));
    const com = renderHook(() => useFeedback(analise, { aprender: true }));
    act(() => com.result.current.editarRoteiro(ROTEIRO, { gancho: "Outro" }));
    await waitFor(() => expect(chamadas).toHaveLength(1));
    expect(chamadas[0]).toMatchObject({
      caminho: "/api/conta/decisoes",
      corpo: { tipo: "roteiro", roteiro_id: "r1", decisao: "editado", edicao: { antes: { gancho: ROTEIRO.gancho }, depois: { gancho: "Outro" } } },
    });
  });
});
