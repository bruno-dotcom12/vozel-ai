// @vitest-environment jsdom
// Rodada 17, Fase 2 (Vitral): "Esta história veio de: <trecho da memória>" no cartão do post e do roteiro, quando o motor
// gravou `origem_caso` (motor/origem-caso.ts). O founder reconhece o próprio caso e, havendo a aba Sobre você, vai até o
// item da memória (âncora "memoria-<id>", a mesma do "Veio de"). Sem `origem_caso`, nada aparece.
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { OrigensContexto } from "@/components/estudio/origens-contexto";
import { PostCard } from "@/components/estudio/PostCard";
import { RoteiroCard } from "@/components/estudio/RoteiroCard";
import type { RoteiroVideo } from "@/lib/motor/contrato";
import { DEMOS } from "@/lib/engine/demo";
import type { Analise, PostGerado } from "@/lib/types";

class ObservadorFalso {
  observe() {}
  unobserve() {}
  disconnect() {}
}
beforeEach(() => {
  vi.stubGlobal("ResizeObserver", ObservadorFalso);
  // Artes, fontes e estado do Canva ficam esperando: o teste é do que o cartão diz, não da arte.
  vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})));
  localStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const TRECHO = "A cliente chegou com a cadeira de rodas quebrada e a gente consertou na hora, sem cobrar a visita.";
const ORIGEM = { memoria_id: "item-42", trecho: TRECHO };
const analise = { ...DEMOS[0], id: "lote-1", origem: "ia" } as Analise;
const post = (extra: Partial<PostGerado> = {}) => ({ ...analise.posts[0], ...extra }) as PostGerado;
const cartao = (p: PostGerado, props: Partial<React.ComponentProps<typeof PostCard>> = {}) => (
  <PostCard analise={analise} post={p} indice={0} pers={{}} onPers={() => {}} onBaixar={() => {}} {...props} />
);
const ROTEIRO: RoteiroVideo = {
  id: "r1",
  titulo: "Quando o conserto não pode esperar",
  rede: "instagram",
  duracao_seg: 40,
  gancho: "Ela não podia esperar até segunda.",
  cenas: [{ fala: "A cadeira quebrou na sexta." }, { fala: "A gente foi lá." }],
  chamada_final: "Chama a gente",
  legenda: "Legenda",
};

describe("de onde veio a história, no cartão do post", () => {
  it("mostra 'Esta história veio de:' com o trecho da memória", () => {
    render(cartao(post({ origem_caso: ORIGEM })));
    expect(screen.getByText("Esta história veio de:")).toBeTruthy();
    expect(screen.getByText(new RegExp(TRECHO.slice(0, 40)))).toBeTruthy();
  });

  it("sem origem_caso (cena do grupo, fatos gerais), não mostra nada", () => {
    render(cartao(post()));
    expect(screen.queryByText(/Esta história veio de/)).toBeNull();
  });

  it("trecho em branco também não mostra nada", () => {
    render(cartao(post({ origem_caso: { memoria_id: "item-42", trecho: "   " } })));
    expect(screen.queryByText(/Esta história veio de/)).toBeNull();
  });

  it("o texto longo é cortado na tela, e o inteiro fica à mão", () => {
    render(cartao(post({ origem_caso: ORIGEM })));
    const linha = screen.getByText("Esta história veio de:").closest("p")!;
    expect(linha.className).toMatch(/line-clamp-2/);
    expect(linha.getAttribute("title")).toBe(TRECHO);
  });

  it("com a aba Sobre você, 'Ver na memória' leva ao item; sem ela, não há botão", () => {
    const irPara = vi.fn();
    const { unmount } = render(<OrigensContexto.Provider value={{ origens: {}, irPara }}>{cartao(post({ origem_caso: ORIGEM }))}</OrigensContexto.Provider>);
    fireEvent.click(screen.getByRole("button", { name: "Ver na memória" }));
    expect(irPara).toHaveBeenCalledWith("memoria-item-42");
    unmount();
    render(cartao(post({ origem_caso: ORIGEM })));
    expect(screen.queryByRole("button", { name: "Ver na memória" })).toBeNull();
  });

  it("aparece também no cartão em foco (aba Hoje)", () => {
    render(cartao(post({ origem_caso: ORIGEM }), { foco: true }));
    expect(screen.getByText("Esta história veio de:")).toBeTruthy();
  });
});

describe("de onde veio a história, no cartão do roteiro", () => {
  it("mostra a origem do caso do vídeo; origem_caso nula, nada", () => {
    const { unmount } = render(<RoteiroCard roteiro={{ ...ROTEIRO, origem_caso: ORIGEM }} indice={0} />);
    expect(screen.getByText("Esta história veio de:")).toBeTruthy();
    unmount();
    render(<RoteiroCard roteiro={{ ...ROTEIRO, origem_caso: null }} indice={0} />);
    expect(screen.queryByText(/Esta história veio de/)).toBeNull();
  });
});
