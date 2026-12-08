import { afterEach, describe, expect, it, vi } from "vitest";
import { familiaSegura } from "@/lib/editor/do-modelo";
import { fontesDaCena, fontesEmCache, MAX_FONTES_EM_CACHE } from "@/lib/render/fonts";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("cache de fontes", () => {
  it("não passa do teto (LRU), mesmo com muitas famílias diferentes", async () => {
    // Google Fonts de mentira: CSS com a URL do arquivo e um arquivo qualquer.
    vi.stubGlobal("fetch", vi.fn(async (u: string) =>
      String(u).includes("css2")
        ? new Response("src: url(https://fonts.gstatic.test/f.ttf) format('truetype');")
        : new Response(new Uint8Array([1, 2, 3, 4]))));
    const familias = Array.from({ length: MAX_FONTES_EM_CACHE + 20 }, (_, i) => ({ familia: `Familia Teste ${i}`, pesos: [400] }));
    await fontesDaCena(familias);
    expect(fontesEmCache()).toBeLessThanOrEqual(MAX_FONTES_EM_CACHE);
  });
});

describe("nome da fonte da marca", () => {
  it("vira um nome de família de verdade, ou Inter", () => {
    expect(familiaSegura('"Plus Jakarta Sans", sans-serif')).toBe("Plus Jakarta Sans");
    expect(familiaSegura("Georgia, serif")).toBe("Georgia");
    expect(familiaSegura("x;y")).toBe("Inter");
    expect(familiaSegura(null)).toBe("Inter");
  });
});
