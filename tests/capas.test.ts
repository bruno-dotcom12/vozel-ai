// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { useCapasAutomaticas } from "@/components/estudio/useCapas";
import { analiseProvisoria, lerRefeitas, lerSemCapa, marcarSemCapa, pedirCapa, precisaCapa, refazerCapa } from "@/lib/client/capas";
import { lerFotos } from "@/lib/client/artes";
import { DEMOS } from "@/lib/engine/demo";
import type { BrandProfile, PostGerado } from "@/lib/types";

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

// DEMOS é uma lista de análises prontas (não um objeto com chave por empresa).
const cora = DEMOS.find((d) => d.id === "cora")!;
const brand = cora.brand as BrandProfile;
const post = (n: number, template = "capa-gancho") => ({ ...cora.posts[0], id: `an${n}-p1`, template }) as PostGerado;

describe("refazer a capa (refazer_capa)", () => {
  it("espera a capa antiga, pede uma cena nova (variação 1) e ela fica por cima", async () => {
    let soltarAntiga: () => void = () => {};
    const corpos: { variacao?: number }[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn((_: string, init?: RequestInit) => {
        const corpo = JSON.parse(String(init?.body)) as { variacao?: number };
        corpos.push(corpo);
        if (!corpo.variacao) return new Promise<Response>((r) => (soltarAntiga = () => r(new Response(JSON.stringify({ url: "https://cdn/antiga.jpg" })))));
        return Promise.resolve(new Response(JSON.stringify({ url: "https://cdn/nova.jpg" })));
      }),
    );
    const a = analiseProvisoria({ id: "an20", brand, posts: [post(20)] });
    const antiga = pedirCapa(a, post(20));
    const nova = refazerCapa(a, post(20));
    await new Promise((r) => setTimeout(r, 0));
    expect(corpos).toHaveLength(1); // a nova espera a antiga
    soltarAntiga();
    await antiga;
    expect(await nova).toBe("https://cdn/nova.jpg");
    expect(corpos.map((c) => c.variacao ?? 0)).toEqual([0, 1]);
    expect(lerFotos("an20")["an20-p1"]).toBe("https://cdn/nova.jpg");
    expect(lerRefeitas("an20").has("an20-p1")).toBe(true);
  });

  it("dois pedidos de refazer viram um só", async () => {
    const fetch = vi.fn(async () => new Response(JSON.stringify({ url: "https://cdn/nova2.jpg" })));
    vi.stubGlobal("fetch", fetch);
    const a = analiseProvisoria({ id: "an21", brand, posts: [post(21)] });
    await Promise.all([refazerCapa(a, post(21)), refazerCapa(a, post(21))]);
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});

describe("painel com refazer_capa", () => {
  it("troca a capa pintada ao vivo uma vez; foto real fica; recarregar não pede de novo", async () => {
    const fetch = vi.fn(async () => new Response(JSON.stringify({ url: "https://cdn/refeita.jpg" })));
    vi.stubGlobal("fetch", fetch);
    const p1 = { ...post(30), refazer_capa: true } as PostGerado;
    const p2 = { ...post(30), id: "an30-p2", refazer_capa: true } as PostGerado;
    const a = { ...analiseProvisoria({ id: "an30", brand, posts: [p1, p2] }), origem: "ia" as const };
    const mudar = vi.fn();
    const pers = { [p1.id]: { foto: "https://cdn/ao-vivo.jpg" }, [p2.id]: { foto: "midia:abc" } };
    const { result, unmount } = renderHook(() => useCapasAutomaticas(a, pers, mudar, true));
    await waitFor(() => expect(result.current[p1.id]).toBe("pronta"));
    expect(mudar).toHaveBeenCalledWith(p1.id, { foto: "https://cdn/refeita.jpg" });
    expect(fetch).toHaveBeenCalledTimes(1); // a foto real do post 2 fica
    unmount();
    renderHook(() => useCapasAutomaticas(a, { ...pers, [p1.id]: { foto: "https://cdn/refeita.jpg" } }, vi.fn(), true));
    await new Promise((r) => setTimeout(r, 0));
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});

describe("capas automáticas", () => {
  it("quem precisa: carrossel, citação, dado, lista e tweet (R15C: imagem sempre na capa), sem foto, fora da demo", () => {
    const a = analiseProvisoria({ id: "x", brand, posts: [] });
    expect(precisaCapa(a, post(1))).toBe(true);
    // Lista e checklist: só quando cabem com a foto (até 4 itens; R15C, auditoria da Fase 2).
    const curta = { ...post(1, "lista"), slides: post(1, "lista").slides.slice(0, 4) };
    expect(precisaCapa(a, curta)).toBe(true);
    expect(precisaCapa(a, { ...curta, slides: [...curta.slides, ...curta.slides] })).toBe(false);
    expect(precisaCapa(a, post(1, "print-x"))).toBe(true);
    // Bastidor e antes e depois pedem foto real, nunca IA.
    expect(precisaCapa(a, post(1, "bastidor"))).toBe(false);
    expect(precisaCapa(a, post(1, "antes-depois"))).toBe(false);
    expect(precisaCapa(a, post(1), "https://ja.tem")).toBe(false);
    expect(precisaCapa({ ...a, origem: "demo" }, post(1))).toBe(false);
  });

  it("dois pedidos do mesmo post viram um só, e a URL fica guardada", async () => {
    const fetch = vi.fn(async () => new Response(JSON.stringify({ url: "https://cdn/capa.jpg", direcao: "d" })));
    vi.stubGlobal("fetch", fetch);
    const a = analiseProvisoria({ id: "an2", brand, posts: [post(2)] });
    const [u1, u2] = await Promise.all([pedirCapa(a, post(2)), pedirCapa(a, post(2))]);
    expect([u1, u2]).toEqual(["https://cdn/capa.jpg", "https://cdn/capa.jpg"]);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(lerFotos("an2")["an2-p1"]).toBe("https://cdn/capa.jpg");
  });

  it("no máximo 3 capas ao mesmo tempo", async () => {
    let abertas = 0,
      pico = 0;
    const soltar: (() => void)[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(() => {
        abertas++;
        pico = Math.max(pico, abertas);
        return new Promise<Response>((r) =>
          soltar.push(() => {
            abertas--;
            r(new Response(JSON.stringify({ url: "https://cdn/x.jpg" })));
          }),
        );
      }),
    );
    const pedidos = [3, 4, 5, 6, 7].map((n) => pedirCapa(analiseProvisoria({ id: `an${n}`, brand, posts: [] }), post(n)));
    for (let i = 0; i < 5; i++) {
      await new Promise((r) => setTimeout(r, 0));
      soltar.shift()?.();
    }
    await Promise.all(pedidos);
    expect(pico).toBe(3);
  });

  it("capa tirada pela pessoa não volta sozinha", () => {
    marcarSemCapa("an9", "an9-p1");
    expect(lerSemCapa("an9").has("an9-p1")).toBe(true);
  });
});
