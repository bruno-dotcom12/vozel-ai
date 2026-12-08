// @vitest-environment jsdom
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, renderHook, screen, waitFor } from "@testing-library/react";
import { AoVivo } from "@/components/estudio/AoVivo";
import type { DadosFormulario } from "@/components/estudio/Formulario";
import { AO_VIVO_VAZIO, useGeracao } from "@/components/estudio/useGeracao";
import { ESPERA_MAXIMA_CAPAS_MS } from "@/components/estudio/AoVivo";
import type { Analise } from "@/lib/types";
import { DEMOS } from "@/lib/engine/demo";
import type { BrandProfile, PostGerado } from "@/lib/types";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

// DEMOS é uma lista de análises prontas (não um objeto com chave por empresa).
const cora = DEMOS.find((d) => d.id === "cora")!;

it("mostra a pesquisa, o post pronto, o que está sendo escrito e a fila", () => {
  vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {}))); // capas ficam pintando
  const post = { ...cora.posts[0], id: "abc-p1", template: "capa-gancho" } as PostGerado;
  render(
    <AoVivo
      estado={{ resumo: { concorrentes: ["Nubank", "Inter"], em_alta: ["Pix parcelado"], virais_ao_vivo: 4 }, posts: { 0: { post, previa: true } }, escrevendo: { indice: 1, gancho: "Segundo gancho" } }}
      quantidade={3}
      totalVirais={480}
      brand={cora.brand as BrandProfile}
    />,
  );
  expect(screen.getByText(/480 posts que deram certo/)).toBeTruthy();
  // Nada de "virais" nem "biblioteca": é vocabulário interno.
  expect(screen.queryByText(/virais|biblioteca/)).toBeNull();
  expect(screen.getByText(/Nubank, Inter/)).toBeTruthy();
  expect(screen.getByText(/Pix parcelado/)).toBeTruthy();
  expect(screen.getByAltText(new RegExp(post.gancho.slice(0, 20)))).toBeTruthy();
  expect(screen.getByText("Segundo gancho")).toBeTruthy();
  expect(screen.getAllByText("Escrevendo…")).toHaveLength(2);
  // Com a capa ainda pintando, o post não conta como pronto.
  expect(screen.getByText(/0 de 3 posts prontos/)).toBeTruthy();
  expect(screen.getByText("Post 1: texto pronto, falta a capa")).toBeTruthy();
  expect(screen.getByText(/Pintando a capa/)).toBeTruthy();
});

it("a tela ao vivo mostra a quantidade pedida ao motor, não a da URL", async () => {
  // Caso real: a URL veio sem ?n= (padrão 6) e o founder escolheu 3 na tela de ajustes.
  const pedidos: { quantidade?: number }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string, init?: RequestInit) => {
      if (url === "/api/analyze") pedidos.push(JSON.parse(String(init?.body)));
      return new Promise(() => {}); // a geração fica em andamento
    }),
  );
  const daUrl: DadosFormulario = { url: "https://exemplo.com", instagram: "", linkedin: "", x: "", facebook: "", quantidade: 6, paletaInstagram: [] };
  const { result } = renderHook(() => useGeracao(480));
  act(() => {
    void result.current.gerar({ ...daUrl, quantidade: 3 }, { brand: cora.brand as BrandProfile });
  });
  expect(result.current.quantidade).toBe(3);
  await waitFor(() => expect(pedidos).toHaveLength(1));
  expect(pedidos[0].quantidade).toBe(3);

  render(<AoVivo estado={AO_VIVO_VAZIO} quantidade={result.current.quantidade || daUrl.quantidade} totalVirais={480} brand={cora.brand as BrandProfile} />);
  expect(screen.getAllByText("Escrevendo…")).toHaveLength(3);
  expect(screen.getByText(/Escrevendo os 3 posts ao mesmo tempo/)).toBeTruthy();

  act(() => result.current.reiniciar());
  expect(result.current.quantidade).toBe(0);
});

it("post que chega além do pedido aparece em vez de sumir", () => {
  vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})));
  const post = { ...cora.posts[0], id: "abc-p3", template: "capa-gancho" } as PostGerado;
  render(<AoVivo estado={{ resumo: null, posts: { 2: { post, previa: false } }, escrevendo: null }} quantidade={2} totalVirais={480} brand={cora.brand as BrandProfile} />);
  expect(screen.getByText("✓ Post 3 pronto")).toBeTruthy();
  expect(screen.getAllByText("Escrevendo…")).toHaveLength(2);
});

it("posts que chegam fora de ordem caem no lugar certo pelo índice", () => {
  vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})));
  const p = (i: number) => ({ ...cora.posts[i], id: `abc-p${i + 1}`, template: "lista" }) as PostGerado;
  render(
    <AoVivo
      estado={{ resumo: null, posts: { 2: { post: p(2), previa: false }, 0: { post: p(0), previa: false } }, escrevendo: { indice: 1, gancho: null } }}
      quantidade={3}
      totalVirais={480}
      brand={cora.brand as BrandProfile}
    />,
  );
  const cartoes = screen.getAllByRole("listitem").filter((li) => li.closest("ol"));
  expect(cartoes.map((li) => li.textContent)).toEqual(["✓ Post 1 pronto", "Escrevendo…", "✓ Post 3 pronto"]);
  expect(screen.getByText(/2 de 3 posts prontos/)).toBeTruthy();
});

describe("fim da geração ao vivo", () => {
  // R15C: a lista também ganha capa automática; o bastidor (foto real, nunca IA) segue sem capa pendente.
  const p = (i: number, template = "bastidor") => ({ ...cora.posts[i], id: `abc-p${i + 1}`, template }) as PostGerado;

  it("com os posts fechados e sem capa pendente, avisa que dá para abrir o painel", () => {
    vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})));
    const onPronto = vi.fn();
    const posts = { 0: { post: p(0), previa: true }, 1: { post: p(1), previa: true } };
    const { rerender } = render(<AoVivo estado={{ resumo: null, posts, escrevendo: null }} quantidade={2} totalVirais={1} brand={cora.brand as BrandProfile} onPronto={onPronto} />);
    expect(onPronto).not.toHaveBeenCalled(); // sem o "posts_prontos", espera o final
    expect(screen.getByText(/Fechando o calendário e os roteiros/)).toBeTruthy();
    rerender(<AoVivo estado={{ resumo: null, posts, escrevendo: null }} quantidade={2} totalVirais={1} brand={cora.brand as BrandProfile} postsProntos onPronto={onPronto} />);
    expect(onPronto).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Posts prontos. Abrindo.")).toBeTruthy();
  });

  it("capa demorando: espera no máximo o prazo e abre mesmo assim", () => {
    vi.useFakeTimers();
    try {
      vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {}))); // a capa nunca termina
      const onPronto = vi.fn();
      render(
        <AoVivo
          estado={{ resumo: null, posts: { 0: { post: p(0, "capa-gancho"), previa: true } }, escrevendo: null }}
          quantidade={1}
          totalVirais={1}
          brand={cora.brand as BrandProfile}
          postsProntos
          onPronto={onPronto}
        />,
      );
      expect(screen.getByText("Textos prontos. Pintando a última capa.")).toBeTruthy();
      act(() => vi.advanceTimersByTime(ESPERA_MAXIMA_CAPAS_MS - 1000));
      expect(onPronto).not.toHaveBeenCalled();
      act(() => vi.advanceTimersByTime(1000));
      expect(onPronto).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  /** Stream NDJSON que o teste alimenta aos poucos, como o servidor. */
  function streamControlado() {
    const cod = new TextEncoder();
    let ctl!: ReadableStreamDefaultController<Uint8Array>;
    const corpo = new ReadableStream<Uint8Array>({ start: (c) => void (ctl = c) });
    return {
      resposta: new Response(corpo, { headers: { "content-type": "application/x-ndjson" } }),
      enviar: (e: unknown) => ctl.enqueue(cod.encode(JSON.stringify(e) + "\n")),
      fechar: () => ctl.close(),
    };
  }
  const daUrl: DadosFormulario = { url: "https://exemplo.com", instagram: "", linkedin: "", x: "", facebook: "", quantidade: 2, paletaInstagram: [] };
  const parcial = { ...cora, id: "lote1", posts: [p(0), p(1)], roteiros: [] } as Analise;
  const completa = { ...parcial, roteiros: cora.roteiros?.length ? cora.roteiros : [{ id: "r1" }] } as Analise;

  it("abre o painel no posts_prontos e funde o final quando chega", async () => {
    const s = streamControlado();
    vi.stubGlobal("fetch", vi.fn(async (url: string) => (url === "/api/analyze" ? s.resposta : new Promise(() => {}))));
    const { result } = renderHook(() => useGeracao(1));
    act(() => void result.current.gerar(daUrl, { brand: cora.brand as BrandProfile }));
    await waitFor(() => expect(result.current.fase).toBe("trabalhando"));
    await waitFor(() => expect(vi.mocked(fetch)).toHaveBeenCalled(), { timeout: 3000 });
    s.enviar({ tipo: "inicio", concorrentes: [], em_alta: [], virais_ao_vivo: 0 });
    s.enviar({ tipo: "post", indice: 1, post: p(1), previa: true });
    s.enviar({ tipo: "post", indice: 0, post: p(0), previa: true });
    s.enviar({ tipo: "posts_prontos", analise: parcial, faltando: ["calendario", "roteiros"] });
    await waitFor(() => expect(result.current.postsProntos).toBe(true));
    expect(result.current.fase).toBe("trabalhando");

    act(() => result.current.abrirParcial());
    expect(result.current.fase).toBe("pronto");
    expect(result.current.analise?.id).toBe("lote1");
    expect(result.current.completando).toEqual(["calendario", "roteiros"]);

    s.enviar({ tipo: "final", analise: completa });
    s.fechar();
    await waitFor(() => expect(result.current.completando).toBeNull());
    expect(result.current.analise).toEqual(completa);
    expect(result.current.fase).toBe("pronto");
  });

  it("se o resto não chega depois de abrir, os posts ficam e aparece um aviso", async () => {
    const s = streamControlado();
    vi.stubGlobal("fetch", vi.fn(async (url: string) => (url === "/api/analyze" ? s.resposta : new Promise(() => {}))));
    const { result } = renderHook(() => useGeracao(1));
    act(() => void result.current.gerar(daUrl, { brand: cora.brand as BrandProfile }));
    await waitFor(() => expect(vi.mocked(fetch)).toHaveBeenCalled(), { timeout: 3000 });
    s.enviar({ tipo: "posts_prontos", analise: parcial, faltando: ["roteiros"] });
    await waitFor(() => expect(result.current.postsProntos).toBe(true));
    act(() => result.current.abrirParcial());
    s.fechar();
    await waitFor(() => expect(result.current.avisoFinal).toMatch(/não terminaram/));
    expect(result.current.fase).toBe("pronto");
    expect(result.current.analise?.id).toBe("lote1");
    expect(result.current.completando).toBeNull();
  });
});

it("evento 'capa': pinta a capa enquanto o texto é conferido, sem mostrar o texto cru, e não pede de novo", async () => {
  const pedidos: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string) => {
      pedidos.push(String(url));
      return new Promise(() => {}); // a capa fica pintando
    }),
  );
  const cru = { ...cora.posts[0], id: "pauta9-p1", template: "capa-gancho", gancho: "Gancho cru com tique de IA" } as PostGerado;
  const { rerender } = render(<AoVivo estado={{ resumo: null, posts: {}, escrevendo: null, capas: { 0: cru } }} quantidade={2} totalVirais={480} brand={cora.brand as BrandProfile} />);
  expect(screen.getByText("Conferindo o texto…")).toBeTruthy();
  expect(screen.getByText("A capa já está sendo pintada.")).toBeTruthy();
  expect(screen.queryByText(/Gancho cru/)).toBeNull();
  await waitFor(() => expect(pedidos.filter((u) => u === "/api/imagem")).toHaveLength(1));
  // Chega o post checado, com o mesmo id: vira o cartão pronto e a capa não é pedida de novo.
  const checado = { ...cru, gancho: "Gancho conferido" };
  rerender(<AoVivo estado={{ resumo: null, posts: { 0: { post: checado, previa: true } }, escrevendo: null, capas: { 0: cru } }} quantidade={2} totalVirais={480} brand={cora.brand as BrandProfile} />);
  expect(screen.queryByText("Conferindo o texto…")).toBeNull();
  expect(screen.getByAltText(/Gancho conferido/)).toBeTruthy();
  await new Promise((r) => setTimeout(r, 0));
  expect(pedidos.filter((u) => u === "/api/imagem")).toHaveLength(1);
});

it("useGeracao guarda o evento 'capa' por índice", async () => {
  const cru = { ...cora.posts[0], id: "pauta8-p2" } as PostGerado;
  const linhas = [{ tipo: "capa", indice: 1, post: cru }].map((e) => JSON.stringify(e) + "\n").join("");
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      if (url !== "/api/analyze") return new Promise(() => {});
      const corpo = new ReadableStream({
        start(c) {
          c.enqueue(new TextEncoder().encode(linhas));
        },
      });
      return new Response(corpo, { headers: { "content-type": "application/x-ndjson" } });
    }),
  );
  const { result } = renderHook(() => useGeracao(480));
  act(() => {
    void result.current.gerar({ url: "https://exemplo.com", instagram: "", linkedin: "", x: "", facebook: "", quantidade: 2, paletaInstagram: [] }, { brand: cora.brand as BrandProfile });
  });
  await waitFor(() => expect(result.current.aoVivo.capas?.[1]?.id).toBe("pauta8-p2"));
  expect(result.current.aoVivo.posts).toEqual({});
});
