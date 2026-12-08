import { describe, expect, it } from "vitest";
import sharp from "sharp";
import { caberNaRede, tamanhoDaPeca } from "@/lib/publicacao/imagens";

async function jpeg(w: number, h: number): Promise<Uint8Array> {
  return new Uint8Array(await sharp({ create: { width: w, height: h, channels: 3, background: "#123456" } }).jpeg().toBuffer());
}

describe("imagens da peça no formato da rede", () => {
  it("a arte do modelo sai no tamanho da rede de destino, não no da rede principal do post", () => {
    expect(tamanhoDaPeca("instagram", "citacao")).toBe("feed");
    expect(tamanhoDaPeca("linkedin", "citacao")).toBe("linkedin");
    // Carrossel é vertical nas duas redes.
    expect(tamanhoDaPeca("linkedin", "capa-gancho")).toBe("feed");
  });

  it("Instagram: 1200x627 (1,9139:1, recusado pela rede) ganha a margem mínima até 1,91:1, sem cortar", async () => {
    const img = await caberNaRede({ bytes: await jpeg(1200, 627), tipo: "image/jpeg" }, "instagram");
    const m = await sharp(Buffer.from(img.bytes)).metadata();
    expect(m.width).toBe(1200);
    expect(m.height).toBe(629);
    expect(m.width! / m.height!).toBeLessThanOrEqual(1.91);
    expect(img.tipo).toBe("image/jpeg");
  });

  it("Instagram: imagem alta demais ganha largura até 0,5625:1", async () => {
    const img = await caberNaRede({ bytes: await jpeg(1080, 2000), tipo: "image/jpeg" }, "instagram");
    const m = await sharp(Buffer.from(img.bytes)).metadata();
    expect(m.height).toBe(2000);
    expect(m.width! / m.height!).toBeGreaterThanOrEqual(0.5625);
  });

  it("dentro da faixa, ou no LinkedIn: a imagem segue igual", async () => {
    const feed = { bytes: await jpeg(1080, 1350), tipo: "image/jpeg" as const };
    expect((await caberNaRede(feed, "instagram")).bytes).toBe(feed.bytes);
    const deitada = { bytes: await jpeg(1200, 627), tipo: "image/jpeg" as const };
    expect((await caberNaRede(deitada, "linkedin")).bytes).toBe(deitada.bytes);
  });
});
