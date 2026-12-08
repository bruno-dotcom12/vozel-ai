import { describe, expect, it } from "vitest";
import sharp from "sharp";
import { colorDistance } from "@/lib/color";
import { coresDeImagens, paletaDoFeed } from "@/lib/brand/cores-feed";

// Rodada 13: marca com Instagram e sem paleta do site tira as cores do próprio feed (sharp, sem IA).
const liso = (cor: string, w = 60, h = 60) => sharp({ create: { width: w, height: h, channels: 3, background: cor } }).png().toBuffer();
/** Imagem com duas cores: `fracao` da altura na primeira, o resto na segunda. */
async function duas(a: string, b: string, fracao: number) {
  const topo = Math.round(80 * fracao);
  return sharp({ create: { width: 80, height: 80, channels: 3, background: b } })
    .composite([{ input: await sharp({ create: { width: 80, height: topo, channels: 3, background: a } }).png().toBuffer(), left: 0, top: 0 }])
    .png()
    .toBuffer();
}

describe("cores do feed", () => {
  it("a cor viva que mais aparece no feed vira a principal; branco e preto ficam de fora", async () => {
    const imgs = [await duas("#0b6e4f", "#ffffff", 0.5), await duas("#0b6e4f", "#111111", 0.4), await liso("#f4f1ea")];
    const cores = await coresDeImagens(imgs);
    const paleta = paletaDoFeed(cores)!;
    expect(colorDistance(paleta[0], "#0b6e4f")).toBeLessThan(30);
  });

  it("segunda cor da marca quando o feed tem duas cores vivas diferentes", async () => {
    const imgs = [await duas("#c2410c", "#1e3a8a", 0.6), await duas("#c2410c", "#ffffff", 0.5), await duas("#1e3a8a", "#ffffff", 0.3)];
    const paleta = paletaDoFeed(await coresDeImagens(imgs))!;
    expect(colorDistance(paleta[0], "#c2410c")).toBeLessThan(30);
    expect(colorDistance(paleta[1], "#1e3a8a")).toBeLessThan(30);
  });

  it("feed só de neutros (preto, branco, cinza): sem paleta, a marca fica com a do nicho", async () => {
    const imgs = [await liso("#ffffff"), await liso("#111111"), await liso("#888888")];
    expect(paletaDoFeed(await coresDeImagens(imgs))).toBeNull();
  });

  it("imagem que não abre fica de fora sem derrubar as outras", async () => {
    const cores = await coresDeImagens([Buffer.from("não é imagem"), await liso("#7c3aed")]);
    expect(colorDistance(paletaDoFeed(cores)![0], "#7c3aed")).toBeLessThan(30);
  });
});
