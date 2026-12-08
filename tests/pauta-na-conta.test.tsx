// @vitest-environment jsdom
// Auditoria final (B1, a ponta): o painel abre com os posts prontos antes de a pauta antecipada estar gravada na conta.
// A personalização (cor, modelo, foto, texto) feita nesse intervalo dava 404 e se perdia: agora ela espera a pauta
// entrar na conta e só então é enviada, na ordem em que foi feita.
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { esperarPautaNaConta, pautaChegando } from "@/lib/client/pauta-na-conta";
import { gravarPersonalizacao } from "@/lib/client/pautas-conta";
import { useGeracao } from "@/components/estudio/useGeracao";
import type { DadosFormulario } from "@/components/estudio/Formulario";
import { DEMOS } from "@/lib/engine/demo";
import type { Analise, BrandProfile, PostGerado } from "@/lib/types";

afterEach(() => vi.unstubAllGlobals());
const tick = () => new Promise((r) => setTimeout(r, 20));

describe("pauta chegando na conta", () => {
  it("sem pauta chegando, nada espera; com ela, espera até a confirmação", async () => {
    await esperarPautaNaConta("nenhuma");
    const pronta = pautaChegando("p-1");
    let saiu = false;
    void esperarPautaNaConta("p-1").then(() => void (saiu = true));
    await tick();
    expect(saiu).toBe(false);
    pronta();
    await tick();
    expect(saiu).toBe(true);
    // Depois de chegar, não espera mais.
    await esperarPautaNaConta("p-1");
  });

  it("não espera para sempre: depois do prazo, segue (e a rota responde o que tiver)", async () => {
    pautaChegando("p-2");
    const t = Date.now();
    await esperarPautaNaConta("p-2", 50);
    expect(Date.now() - t).toBeGreaterThanOrEqual(45);
  });

  it("a personalização feita antes espera a pauta e sai na ordem", async () => {
    const enviados: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init?: RequestInit) => {
      enviados.push(JSON.parse(String(init?.body)).personalizacao?.cor ?? "null");
      return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { "content-type": "application/json" } });
    }));
    const pronta = pautaChegando("p-3");
    const a = gravarPersonalizacao("p-3", "p-3-p1", { cor: "azul" } as never);
    const b = gravarPersonalizacao("p-3", "p-3-p1", { cor: "verde" } as never);
    await tick();
    expect(enviados).toEqual([]);
    pronta();
    await Promise.all([a, b]);
    expect(enviados).toEqual(["azul", "verde"]);
  });
});

describe("a geração marca a pauta antecipada como chegando até a confirmação", () => {
  const cora = DEMOS.find((d) => d.id === "cora")!;
  const p = (i: number) => ({ ...cora.posts[i], id: `lote9-p${i + 1}` }) as PostGerado;
  const parcial = { ...cora, id: "lote9", posts: [p(0), p(1)], roteiros: [] } as Analise;
  const dados: DadosFormulario = { url: "https://exemplo.com", instagram: "", linkedin: "", x: "", facebook: "", quantidade: 2, paletaInstagram: [] };

  it("posts prontos com o clique ligado: a personalização espera; confirmada a pauta, ela sai depois da confirmação", async () => {
    const cod = new TextEncoder();
    const ordem: string[] = [];
    let ctl!: ReadableStreamDefaultController<Uint8Array>;
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      if (url === "/api/analyze") {
        const corpo = new ReadableStream<Uint8Array>({ start: (c) => void (ctl = c) });
        return new Response(corpo, { headers: { "content-type": "application/x-ndjson" } });
      }
      ordem.push(url.includes("personalizacoes") ? "personalizacao" : url);
      return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { "content-type": "application/json" } });
    }));
    const enviar = (e: unknown) => ctl.enqueue(cod.encode(JSON.stringify(e) + "\n"));
    const { result } = renderHook(() => useGeracao(1));
    act(() => result.current.antecipar(dados, { brand: cora.brand as BrandProfile, assinatura: "A" }));
    await waitFor(() => expect(ctl).toBeDefined());
    act(() => void result.current.gerar(dados, { brand: cora.brand as BrandProfile, assinatura: "A" }));
    enviar({ tipo: "posts_prontos", analise: parcial, faltando: [] });
    await tick();
    const gravada = gravarPersonalizacao("lote9", "lote9-p1", { cor: "azul" } as never);
    await tick();
    expect(ordem).toEqual([]);
    enviar({ tipo: "final", analise: parcial });
    ctl.close();
    await gravada;
    expect(ordem).toEqual(["/api/analyze/confirmar", "personalizacao"]);
  });

  it("a geração falha depois dos posts prontos: a espera é solta na hora (não fica presa até o prazo)", async () => {
    const cod = new TextEncoder();
    let ctl!: ReadableStreamDefaultController<Uint8Array>;
    const ordem: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      if (url === "/api/analyze") {
        const corpo = new ReadableStream<Uint8Array>({ start: (c) => void (ctl = c) });
        return new Response(corpo, { headers: { "content-type": "application/x-ndjson" } });
      }
      ordem.push(url);
      return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { "content-type": "application/json" } });
    }));
    const { result } = renderHook(() => useGeracao(1));
    act(() => result.current.antecipar(dados, { brand: cora.brand as BrandProfile, assinatura: "A" }));
    await waitFor(() => expect(ctl).toBeDefined());
    act(() => void result.current.gerar(dados, { brand: cora.brand as BrandProfile, assinatura: "A" }));
    ctl.enqueue(cod.encode(JSON.stringify({ tipo: "posts_prontos", analise: { ...parcial, id: "lote10" }, faltando: [] }) + "\n"));
    await tick();
    const gravada = gravarPersonalizacao("lote10", "lote10-p1", { cor: "azul" } as never);
    ctl.enqueue(cod.encode(JSON.stringify({ tipo: "erro", mensagem: "caiu" }) + "\n"));
    ctl.close();
    await gravada;
    expect(ordem.some((u) => u.includes("lote10/personalizacoes"))).toBe(true);
  });
});
