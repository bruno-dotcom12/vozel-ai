// @vitest-environment jsdom
// Reauditoria (A1): as capas que a tela pede sozinha avisam o servidor (automatica), que as põe no custo único da
// primeira pauta. A capa pedida pelo founder ("Criar imagem com IA", "Gerar outra") vai sem a marca e cobra 2.
import { afterEach, describe, expect, it, vi } from "vitest";
import { analiseProvisoria, pedirCapa, refazerCapa } from "@/lib/client/capas";
import { criarImagemIA } from "@/lib/client/artes";
import { DEMOS } from "@/lib/engine/demo";
import type { BrandProfile, PostGerado } from "@/lib/types";

const cora = DEMOS.find((d) => d.id === "cora")!;
const brand = cora.brand as BrandProfile;
const post = (id: string) => ({ ...cora.posts[0], id, template: "capa-gancho" }) as PostGerado;

function corpos() {
  const lista: Record<string, unknown>[] = [];
  vi.stubGlobal("fetch", vi.fn(async (_: string, init?: RequestInit) => {
    lista.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
    return new Response(JSON.stringify({ url: "https://cdn/capa.jpg", direcao: "x" }));
  }));
  return lista;
}

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe("a capa automática vai marcada", () => {
  it("pedirCapa e refazerCapa mandam automatica: true", async () => {
    const lista = corpos();
    const a = analiseProvisoria({ id: "auto1", brand, posts: [post("auto1-p1")] });
    await pedirCapa(a, post("auto1-p1"));
    await refazerCapa(a, post("auto1-p1"));
    expect(lista.map((c) => [c.automatica, c.variacao])).toEqual([[true, 0], [true, 1]]);
  });

  it("o pedido do founder (criarImagemIA direto) vai sem a marca", async () => {
    const lista = corpos();
    const a = analiseProvisoria({ id: "auto2", brand, posts: [post("auto2-p1")] });
    await criarImagemIA(a, post("auto2-p1"), {}, 0);
    expect(lista[0].automatica).toBeUndefined();
  });
});
