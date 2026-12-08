// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { DadosFormulario } from "@/components/estudio/Formulario";
import { useGeracao } from "@/components/estudio/useGeracao";
import { assinaturaDaGeracao, assinaturaDoPedido, criarPoliticaAntecipada, decidirAntecipada, MAX_DESCARTES } from "@/lib/client/antecipada";
import { DEMOS } from "@/lib/engine/demo";
import type { Analise, BrandProfile, PostGerado } from "@/lib/types";

afterEach(() => vi.unstubAllGlobals());

describe("assinatura do pedido", () => {
  it("é a mesma com as chaves em outra ordem e muda quando algo que mexe na pauta muda", () => {
    const a = assinaturaDoPedido({ dominio: "Cora.com.br", quantidade: 6, preferencias: { objetivos: ["autoridade"], tom: { a: 1, b: 2 } } });
    const b = assinaturaDoPedido({ dominio: "cora.com.br", quantidade: 6, preferencias: { tom: { b: 2, a: 1 }, objetivos: ["autoridade"] } });
    expect(a).toBe(b);
    expect(assinaturaDoPedido({ dominio: "cora.com.br", quantidade: 5, preferencias: { objetivos: ["autoridade"] } })).not.toBe(
      assinaturaDoPedido({ dominio: "cora.com.br", quantidade: 6, preferencias: { objetivos: ["autoridade"] } }),
    );
    const d = { url: "https://www.cora.com.br/", quantidade: 6, instagram: "cora", paletaInstagram: [] };
    const gostei = { mockups: { gostei: [{ padrao_id: "carrossel--numero" }], nao_quero: [] } };
    expect(assinaturaDaGeracao(d, gostei)).not.toBe(assinaturaDaGeracao(d, { mockups: { gostei: [], nao_quero: [] } }));
    expect(assinaturaDaGeracao({ ...d, instagram: "" }, gostei)).toBe(assinaturaDaGeracao({ ...d, instagram: undefined }, gostei));
  });
});

describe("regra de quando antecipar", () => {
  it("agenda, mantém a que já começou mesmo com o pedido mudado, descarta só quando sai dos Exemplos e para depois de 2 descartes", () => {
    const p = criarPoliticaAntecipada();
    expect(p.mudou("A")).toEqual({ descartar: false, agendar: true });
    p.comecou("A");
    expect(p.mudou("A")).toEqual({ descartar: false, agendar: false });
    // Auditoria final (B1): marcar um exemplo depois de a pauta começar não joga fora a pauta quase pronta (era uma
    // geração inteira a mais); o clique usa a que está em andamento.
    expect(p.mudou("B")).toEqual({ descartar: false, agendar: false });
    expect(p.saiu()).toBe(true);
    expect(p.mudou("B")).toEqual({ descartar: false, agendar: true });
    p.comecou("B");
    expect(p.saiu()).toBe(true);
    expect(p.descartes()).toBe(MAX_DESCARTES);
    // Teto batido: não agenda mais (só gera no clique).
    expect(p.mudou("C")).toEqual({ descartar: false, agendar: false });
    expect(p.saiu()).toBe(false);
  });
});

describe("o que a tela de ajustes faz com a antecipada (auditoria final, B1)", () => {
  it("só começa com o pedido pronto nos Exemplos; estado passageiro não descarta; sair dos Exemplos descarta", () => {
    const p = criarPoliticaAntecipada();
    // Pedido ainda não pronto (sem opinião nos exemplos, algo carregando): nada.
    expect(decidirAntecipada(p, { naExemplos: true, assinatura: null })).toEqual({ descartar: false, agendar: false });
    expect(decidirAntecipada(p, { naExemplos: true, assinatura: "A" })).toEqual({ descartar: false, agendar: true });
    p.comecou("A");
    // Algo passageiro (o clique espera a fala ser guardada, um material sendo lido): a pauta fica.
    expect(decidirAntecipada(p, { naExemplos: true, assinatura: null })).toEqual({ descartar: false, agendar: false });
    // Marcou outro exemplo depois de começar: fica (o clique usa a que está em andamento).
    expect(decidirAntecipada(p, { naExemplos: true, assinatura: "B" })).toEqual({ descartar: false, agendar: false });
    // Voltou a uma etapa anterior: descarta.
    expect(decidirAntecipada(p, { naExemplos: false, assinatura: null })).toEqual({ descartar: true, agendar: false });
  });
});

describe("pauta antecipada no useGeracao", () => {
  const cora = DEMOS.find((d) => d.id === "cora")!;
  const p = (i: number) => ({ ...cora.posts[i], id: `lote1-p${i + 1}` }) as PostGerado;
  const parcial = { ...cora, id: "lote1", posts: [p(0), p(1)], roteiros: [] } as Analise;
  const completa = { ...parcial, roteiros: [] } as Analise;
  const dados: DadosFormulario = { url: "https://exemplo.com", instagram: "", linkedin: "", x: "", facebook: "", quantidade: 2, paletaInstagram: [] };

  /** Stream NDJSON que o teste alimenta aos poucos, como o servidor, e que aborta com o sinal do pedido. */
  function servidor() {
    const cod = new TextEncoder();
    const pedidos: { corpo: Record<string, unknown>; sinal?: AbortSignal; enviar: (e: unknown) => void; fechar: () => void }[] = [];
    const confirmados: unknown[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        if (url === "/api/analyze/confirmar") {
          confirmados.push(JSON.parse(String(init?.body)));
          return new Response("{}", { status: 200 });
        }
        if (url !== "/api/analyze") return new Promise(() => {});
        let ctl!: ReadableStreamDefaultController<Uint8Array>;
        const corpo = new ReadableStream<Uint8Array>({ start: (c) => void (ctl = c) });
        init?.signal?.addEventListener("abort", () => ctl.error(new DOMException("aborted", "AbortError")));
        pedidos.push({
          corpo: JSON.parse(String(init?.body)),
          sinal: init?.signal ?? undefined,
          enviar: (e) => ctl.enqueue(cod.encode(JSON.stringify(e) + "\n")),
          fechar: () => ctl.close(),
        });
        return new Response(corpo, { headers: { "content-type": "application/x-ndjson" } });
      }),
    );
    return { pedidos, confirmados };
  }

  it("o clique com a mesma assinatura se liga à pauta em andamento: um pedido só, os posts já prontos aparecem e ela é confirmada", async () => {
    const s = servidor();
    const { result } = renderHook(() => useGeracao(1));
    act(() => result.current.antecipar(dados, { brand: cora.brand as BrandProfile, assinatura: "A" }));
    await waitFor(() => expect(s.pedidos).toHaveLength(1));
    expect(s.pedidos[0].corpo.antecipada).toBe(true);
    s.pedidos[0].enviar({ tipo: "post", indice: 0, post: p(0), previa: true });
    // Nada aparece antes do clique.
    await new Promise((r) => setTimeout(r, 20));
    expect(result.current.fase).toBe("parado");
    expect(result.current.aoVivo.posts).toEqual({});

    act(() => void result.current.gerar(dados, { brand: cora.brand as BrandProfile, assinatura: "A" }));
    expect(result.current.fase).toBe("trabalhando");
    expect(Object.keys(result.current.aoVivo.posts)).toEqual(["0"]);
    s.pedidos[0].enviar({ tipo: "post", indice: 1, post: p(1), previa: true });
    await waitFor(() => expect(Object.keys(result.current.aoVivo.posts)).toEqual(["0", "1"]));
    s.pedidos[0].enviar({ tipo: "posts_prontos", analise: parcial, faltando: [] });
    // Auditoria final (B1): a pauta só é gravada no fim; confirmar nos posts prontos dava 404 e a pauta não ia para a conta.
    await new Promise((r) => setTimeout(r, 30));
    expect(s.confirmados).toEqual([]);
    s.pedidos[0].enviar({ tipo: "final", analise: completa });
    await waitFor(() => expect(s.confirmados).toEqual([{ analise_id: "lote1" }]));
    s.pedidos[0].fechar();
    await waitFor(() => expect(result.current.fase).toBe("pronto"), { timeout: 3000 });
    expect(result.current.analise?.id).toBe("lote1");
    expect(s.pedidos).toHaveLength(1);
    expect(s.confirmados).toHaveLength(1);
  });

  it("assinatura diferente no clique: espera a antecipada em andamento e nunca começa outra (auditoria final, B1)", async () => {
    const s = servidor();
    const { result } = renderHook(() => useGeracao(1));
    act(() => result.current.antecipar(dados, { brand: cora.brand as BrandProfile, assinatura: "A" }));
    await waitFor(() => expect(s.pedidos).toHaveLength(1));
    act(() => void result.current.gerar(dados, { brand: cora.brand as BrandProfile, assinatura: "B" }));
    expect(result.current.fase).toBe("trabalhando");
    await new Promise((r) => setTimeout(r, 30));
    expect(s.pedidos).toHaveLength(1);
    expect(s.pedidos[0].sinal?.aborted).toBe(false);
    s.pedidos[0].enviar({ tipo: "final", analise: completa });
    s.pedidos[0].fechar();
    await waitFor(() => expect(result.current.fase).toBe("pronto"), { timeout: 3000 });
    expect(s.confirmados).toEqual([{ analise_id: "lote1" }]);
  });

  it("antecipada de 'Gerar pauta nova' confirma como pauta nova (crédito da pauta nova, Forja)", async () => {
    const s = servidor();
    const { result } = renderHook(() => useGeracao(1));
    act(() => result.current.antecipar(dados, { brand: cora.brand as BrandProfile, assinatura: "A", nova: true }));
    await waitFor(() => expect(s.pedidos).toHaveLength(1));
    act(() => void result.current.gerar(dados, { brand: cora.brand as BrandProfile, assinatura: "A", nova: true }));
    s.pedidos[0].enviar({ tipo: "final", analise: completa });
    s.pedidos[0].fechar();
    await waitFor(() => expect(s.confirmados).toEqual([{ analise_id: "lote1", nova: true }]));
  });

  it("confirmação com 404 (a pauta ainda não está gravada) tenta de novo e não fica perdida", async () => {
    const s = servidor();
    const respostas = [404, 200];
    const fetchBase = globalThis.fetch as unknown as (url: string, init?: RequestInit) => Promise<Response>;
    const tentativas: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      if (url !== "/api/analyze/confirmar") return fetchBase(url, init);
      tentativas.push(String(init?.body));
      return new Response("{}", { status: respostas.shift() ?? 200 });
    }));
    const { result } = renderHook(() => useGeracao(1));
    act(() => result.current.antecipar(dados, { brand: cora.brand as BrandProfile, assinatura: "A" }));
    await waitFor(() => expect(s.pedidos).toHaveLength(1));
    act(() => void result.current.gerar(dados, { brand: cora.brand as BrandProfile, assinatura: "A" }));
    s.pedidos[0].enviar({ tipo: "final", analise: completa });
    s.pedidos[0].fechar();
    await waitFor(() => expect(tentativas).toHaveLength(2), { timeout: 4000 });
  });

  it("descartar aborta a que ninguém está vendo; antecipar de novo com a mesma assinatura não pede outra", async () => {
    const s = servidor();
    const { result } = renderHook(() => useGeracao(1));
    act(() => result.current.antecipar(dados, { brand: cora.brand as BrandProfile, assinatura: "A" }));
    act(() => result.current.antecipar(dados, { brand: cora.brand as BrandProfile, assinatura: "A" }));
    await waitFor(() => expect(s.pedidos).toHaveLength(1));
    act(() => result.current.descartarAntecipada());
    expect(s.pedidos[0].sinal?.aborted).toBe(true);
    expect(result.current.fase).toBe("parado");
  });

  it("pronta antes do clique: o painel abre quase na hora", async () => {
    const s = servidor();
    const { result } = renderHook(() => useGeracao(1));
    act(() => result.current.antecipar(dados, { brand: cora.brand as BrandProfile, assinatura: "A" }));
    await waitFor(() => expect(s.pedidos).toHaveLength(1));
    s.pedidos[0].enviar({ tipo: "posts_prontos", analise: parcial, faltando: [] });
    s.pedidos[0].enviar({ tipo: "final", analise: completa });
    s.pedidos[0].fechar();
    await new Promise((r) => setTimeout(r, 20));
    expect(s.confirmados).toEqual([]);
    const t = Date.now();
    act(() => void result.current.gerar(dados, { brand: cora.brand as BrandProfile, assinatura: "A" }));
    await waitFor(() => expect(result.current.fase).toBe("pronto"), { timeout: 3000 });
    expect(Date.now() - t).toBeLessThan(2000);
    expect(s.confirmados).toEqual([{ analise_id: "lote1" }]);
  });

  it("servidor recusa a antecipada (429, antecipadas demais): o clique gera do jeito de sempre", async () => {
    const pedidos: Record<string, unknown>[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        if (url !== "/api/analyze") return new Promise(() => {});
        const corpo = JSON.parse(String(init?.body));
        pedidos.push(corpo);
        if (corpo.antecipada) return new Response(JSON.stringify({ erro: "Muitas pautas adiantadas.", codigo: "antecipadas_demais" }), { status: 429 });
        return new Promise(() => {});
      }),
    );
    const { result } = renderHook(() => useGeracao(1));
    act(() => result.current.antecipar(dados, { brand: cora.brand as BrandProfile, assinatura: "A" }));
    await waitFor(() => expect(pedidos).toHaveLength(1));
    await new Promise((r) => setTimeout(r, 20));
    act(() => void result.current.gerar(dados, { brand: cora.brand as BrandProfile, assinatura: "A" }));
    await waitFor(() => expect(pedidos).toHaveLength(2), { timeout: 3000 });
    expect(pedidos[1].antecipada).toBeUndefined();
    expect(result.current.fase).toBe("trabalhando");
  });
});
