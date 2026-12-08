// @vitest-environment jsdom
// Rodada 14, conserto da auditoria da imagem (achado 5): o `pedir_foto` de /api/imagem chega à tela. O navegador guarda
// o pedido por post e o card do post do founder mostra um aviso curto com o atalho para Suas fotos. A capa recusada pela
// conferência vira erro (também na automática, para um clique tentar de novo).
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AvisoFotoDoFounder } from "@/components/estudio/AvisoFotoDoFounder";
import { OrigensContexto } from "@/components/estudio/origens-contexto";
import { ANCORA_ENVIO_FOTOS } from "@/components/estudio/kit";
import { MSG_CAPA_RECUSADA, criarImagemIA, gravarPedirFoto, lerFotosLaminas, lerPedirFoto } from "@/lib/client/artes";
import { analiseProvisoria, pedirCapa } from "@/lib/client/capas";
import { DEMOS } from "@/lib/engine/demo";
import type { BrandProfile, PostGerado } from "@/lib/types";

const cora = DEMOS.find((d) => d.id === "cora")!;
const brand = cora.brand as BrandProfile;
const post = (id: string, trilho?: "founder" | "empresa") => ({ ...cora.posts[0], id, template: "capa-gancho", ...(trilho ? { trilho } : {}) }) as PostGerado;
const responder = (corpo: object) => vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(corpo))));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe("pedir_foto no navegador", () => {
  it("guarda o pedido por post e tira quando a foto chega", async () => {
    const a = analiseProvisoria({ id: "pf1", brand, posts: [post("pf1-p1", "founder")] });
    responder({ url: "https://cdn/capa.jpg", direcao: "", fotos_laminas: { "0": "https://cdn/capa.jpg" }, pedir_foto: true });
    await criarImagemIA(a, post("pf1-p1", "founder"), {}, 0);
    expect(lerPedirFoto("pf1").has("pf1-p1")).toBe(true);
    responder({ url: "https://cdn/capa.jpg", direcao: "", fotos_laminas: { "0": "midia:00000000-0000-4000-8000-000000000001" }, pedir_foto: false });
    await criarImagemIA(a, post("pf1-p1", "founder"), {}, 0);
    expect(lerPedirFoto("pf1").has("pf1-p1")).toBe(false);
  });

  it("capa recusada pela conferência: erro claro, as internas ficam guardadas, e a automática pode tentar de novo", async () => {
    const a = analiseProvisoria({ id: "pf2", brand, posts: [post("pf2-p1")] });
    responder({ url: null, direcao: "", fotos_laminas: { "1": "https://cdn/l1.jpg" }, pedir_foto: false, capa_recusada: true });
    await expect(criarImagemIA(a, post("pf2-p1"), {}, 0)).rejects.toThrow(MSG_CAPA_RECUSADA);
    expect(lerFotosLaminas("pf2")["pf2-p1"]).toEqual({ "1": "https://cdn/l1.jpg" });
    await expect(pedirCapa(a, post("pf2-p1"))).rejects.toThrow(MSG_CAPA_RECUSADA);
    // Não ficou marcada como "sem capa": o próximo pedido vai ao servidor de novo.
    responder({ url: "https://cdn/capa2.jpg", direcao: "", fotos_laminas: { "0": "https://cdn/capa2.jpg" } });
    await expect(pedirCapa(a, post("pf2-p1"))).resolves.toBe("https://cdn/capa2.jpg");
  });
});

describe("aviso no card do post", () => {
  it("só no post do founder, com o atalho para Suas fotos em Sobre você", () => {
    const irPara = vi.fn();
    gravarPedirFoto("pf3", "pf3-p1", true);
    render(
      <OrigensContexto.Provider value={{ origens: {}, irPara }}>
        <AvisoFotoDoFounder analiseId="pf3" post={post("pf3-p1", "founder")} />
      </OrigensContexto.Provider>,
    );
    expect(screen.getByText(/Para usar o formato deste viral, mande uma foto sua em Sobre você\./)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Mandar foto" }));
    expect(irPara).toHaveBeenCalledWith(ANCORA_ENVIO_FOTOS);
    // A foto chegou (pedir_foto false): o aviso some na hora.
    act(() => gravarPedirFoto("pf3", "pf3-p1", false));
    expect(screen.queryByText(/mande uma foto sua/)).toBeNull();
  });

  it("post da empresa não mostra o aviso", () => {
    gravarPedirFoto("pf4", "pf4-p1", true);
    render(<AvisoFotoDoFounder analiseId="pf4" post={post("pf4-p1", "empresa")} />);
    expect(screen.queryByText(/mande uma foto sua/)).toBeNull();
  });
});
