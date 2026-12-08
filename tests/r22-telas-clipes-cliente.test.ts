// @vitest-environment jsdom
// R22 telas: regras do clipe (curto e leve) e envio pelo mesmo caminho do vídeo principal (links assinados, em partes).
import { afterEach, describe, expect, it, vi } from "vitest";
import { enviarVideo, problemaDoClipe, type PutParte } from "@/lib/client/video";
import { MAX_BYTES_CLIPE, MAX_CLIPES, MAX_DURACAO_CLIPE_S, envioPedidoSchema, type EnvioPartes } from "@/lib/video/contrato";

const MB = 1024 * 1024;

describe("regras do clipe", () => {
  const clipe = (extra: Partial<{ name: string; type: string; size: number }> = {}) => ({ name: "loja.mp4", type: "video/mp4", size: 5 * MB, ...extra });

  it("clipe é curto e leve: 8 clipes, 1 min e 200 MB cada", () => {
    expect([MAX_CLIPES, MAX_DURACAO_CLIPE_S, MAX_BYTES_CLIPE]).toEqual([8, 60, 200 * MB]);
  });

  it("aceita vídeo curto do celular", () => {
    expect(problemaDoClipe(clipe(), 20)).toBeNull();
    expect(problemaDoClipe(clipe({ name: "IMG.MOV", type: "" }), null)).toBeNull();
  });

  it("recusa o que não é vídeo, vazio, pesado ou comprido, dizendo a saída", () => {
    expect(problemaDoClipe(clipe({ name: "foto.heic", type: "image/heic" }), null)).toMatch(/mp4 ou mov/);
    expect(problemaDoClipe(clipe({ size: 0 }), null)).toMatch(/vazio/);
    expect(problemaDoClipe(clipe({ size: 250 * MB }), 10)).toMatch(/200 MB/);
    expect(problemaDoClipe(clipe(), 95)).toMatch(/1 min/);
  });

  it("o servidor aceita a finalidade 'clipe' no pedido de envio", () => {
    const base = { nome: "loja.mp4", bytes: 1000, tipo: "video/mp4" };
    expect(envioPedidoSchema.parse({ ...base, finalidade: "clipe" }).finalidade).toBe("clipe");
    expect(envioPedidoSchema.parse(base).finalidade).toBeUndefined();
    expect(envioPedidoSchema.safeParse({ ...base, finalidade: "outra" }).success).toBe(false);
  });
});

describe("envio do clipe pelo mesmo caminho do vídeo principal", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  const partes = (): EnvioPartes => ({
    upload_id: "u",
    tamanho_parte: 10,
    total_partes: 1,
    partes: [{ numero: 1, url: "https://r2.test/p1" }],
    enviadas: [],
    expira_em: "2099-01-01T00:00:00Z",
  });
  function servidor() {
    const pedidos: { url: string; method: string; corpo: Record<string, unknown> | null }[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        pedidos.push({ url, method: init?.method ?? "GET", corpo: init?.body ? JSON.parse(String(init.body)) : null });
        const r = (corpo: unknown) => new Response(JSON.stringify(corpo), { status: 200 });
        if (url === "/api/conta/videos/envio") return r({ video: { id: "c1", estado: "enviando" }, envio: partes() });
        if (url === "/api/conta/videos/c1/pronto") return r({ video: { id: "c1", estado: "pronto" } });
        return new Response("{}", { status: 404 });
      }),
    );
    return pedidos;
  }
  const arquivo = () => new File(["x".repeat(8)], "loja.mp4", { type: "video/mp4", lastModified: 7 });
  const opcoes = (extra: object = {}) => ({ signal: new AbortController().signal, onProgresso: () => {}, metadados: { duracao_s: 15, largura: 1080, altura: 1920 }, put: vi.fn<PutParte>(async () => {}), ...extra });

  it("usa as mesmas rotas, marca a finalidade e leva o roteiro e o post", async () => {
    const pedidos = servidor();
    const o = opcoes({ finalidade: "clipe", roteiro_id: "r1", post_id: "p1" });
    await enviarVideo(arquivo(), o);
    expect(pedidos[0]).toMatchObject({ url: "/api/conta/videos/envio", method: "POST" });
    expect(pedidos[0].corpo).toMatchObject({ nome: "loja.mp4", tipo: "video/mp4", finalidade: "clipe", roteiro_id: "r1", post_id: "p1" });
    expect(o.put).toHaveBeenCalledTimes(1);
    expect(pedidos.at(-1)).toMatchObject({ url: "/api/conta/videos/c1/pronto", method: "POST" });
  });

  it("não mexe no envio pendente do vídeo principal", async () => {
    servidor();
    localStorage.setItem("vozel:video-pendente", JSON.stringify({ id: "principal", nome: "IMG.MOV", bytes: 99, modificado: 1 }));
    await enviarVideo(arquivo(), opcoes({ finalidade: "clipe" }));
    expect(JSON.parse(localStorage.getItem("vozel:video-pendente")!).id).toBe("principal");
  });

  it("o vídeo principal segue sem finalidade", async () => {
    const pedidos = servidor();
    await enviarVideo(arquivo(), opcoes());
    expect(pedidos[0].corpo).not.toHaveProperty("finalidade");
  });

  it("clipe acima de 1 min nem chega ao servidor", async () => {
    const pedidos = servidor();
    await expect(enviarVideo(arquivo(), opcoes({ finalidade: "clipe", metadados: { duracao_s: 90, largura: 1080, altura: 1920 } }))).rejects.toThrow(/1 min/);
    expect(pedidos).toHaveLength(0);
  });
});

