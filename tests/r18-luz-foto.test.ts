// Rodada 18 (Vitral, pedido-arte-notas-vitral.md, itens 1 e 2): a arte mede a luz da foto na área do texto (e do contador) para
// escurecer o véu ou trocar a cor até ler. Aqui, o medidor (sharp, sem rede) e a conta do véu e da cor. Sem IA.
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { contrastRatio, luminance } from "@/lib/color";
import { alfaDoVeuParaLer, cinzaDaLuminancia, luzNaFaixa } from "@/lib/render/luz";
import { medirLuz } from "@/lib/render/fotos-arte";
import { luzDaFoto } from "@/lib/render/luz-servidor";

const jpeg = async (w: number, h: number, fundo: string, blocos: { left: number; top: number; width: number; height: number; cor: string }[] = []) => {
  const base = sharp({ create: { width: w, height: h, channels: 3, background: fundo } });
  const camadas = await Promise.all(blocos.map(async (b) => ({ input: await sharp({ create: { width: b.width, height: b.height, channels: 3, background: b.cor } }).png().toBuffer(), left: b.left, top: b.top })));
  return base.composite(camadas).jpeg({ quality: 95 }).toBuffer();
};
const QUADRO = { w: 1080, h: 1350 };

describe("luzDaFoto: a luz do recorte visível, por faixa da lâmina", () => {
  it("foto branca mede perto de 1; preta, perto de 0", async () => {
    const clara = await luzDaFoto(await jpeg(200, 250, "#ffffff"), QUADRO);
    const escura = await luzDaFoto(await jpeg(200, 250, "#000000"), QUADRO);
    expect(luzNaFaixa(clara!, 0, 1).media).toBeGreaterThan(0.95);
    expect(luzNaFaixa(escura!, 0, 1).media).toBeLessThan(0.02);
  });

  it("metade de cima clara e metade de baixo escura: cada faixa mede a sua", async () => {
    const buf = await jpeg(200, 250, "#000000", [{ left: 0, top: 0, width: 200, height: 125, cor: "#ffffff" }]);
    const luz = (await luzDaFoto(buf, QUADRO))!;
    expect(luzNaFaixa(luz, 0.05, 0.4).media).toBeGreaterThan(0.9);
    expect(luzNaFaixa(luz, 0.6, 0.95).media).toBeLessThan(0.05);
  });

  it("o p85 enxerga o canto claro que a média esconde (é ele que faz o texto branco sumir)", async () => {
    const buf = await jpeg(200, 250, "#101010", [{ left: 0, top: 150, width: 90, height: 100, cor: "#ffffff" }]);
    const f = luzNaFaixa((await luzDaFoto(buf, QUADRO))!, 0.6, 1);
    expect(f.p85).toBeGreaterThan(f.media);
    expect(f.p85).toBeGreaterThan(0.5);
  });

  it("segue o recorte da lâmina: a foto paisagem cortada ao centro não conta o que fica fora da lâmina", async () => {
    // Foto larga, faixas laterais claras e o meio escuro: numa lâmina 4:5 só o meio aparece.
    const buf = await jpeg(500, 250, "#000000", [{ left: 0, top: 0, width: 150, height: 250, cor: "#ffffff" }, { left: 350, top: 0, width: 150, height: 250, cor: "#ffffff" }]);
    expect(luzNaFaixa((await luzDaFoto(buf, QUADRO))!, 0, 1).media).toBeLessThan(0.05);
  });

  it("aceita data URI e devolve null para o que não é imagem (nunca lança)", async () => {
    const uri = `data:image/jpeg;base64,${(await jpeg(100, 125, "#808080")).toString("base64")}`;
    expect(await luzDaFoto(uri, QUADRO)).not.toBeNull();
    expect(await luzDaFoto("data:image/jpeg;base64,AAAA", QUADRO)).toBeNull();
    expect(await luzDaFoto("não é imagem", QUADRO)).toBeNull();
  });
});

describe("alfaDoVeuParaLer: o véu mínimo para o texto ler", () => {
  const ESCURO = luminance("#16130f");
  const efetiva = (foto: number, alfa: number) => foto * (1 - alfa) + ESCURO * alfa;
  const contraste = (foto: number, alfa: number, tinta = "#ffffff") => {
    const L = efetiva(foto, alfa);
    const a = luminance(tinta);
    return (Math.max(a, L) + 0.05) / (Math.min(a, L) + 0.05);
  };

  it("foto escura que já lê: nenhum véu a mais (devolve o de antes)", () => {
    expect(alfaDoVeuParaLer(0.05, ESCURO, 1, { base: 0.5 })).toBe(0.5);
  });

  it("foto clara: o véu sobe até o texto branco ler com 4,5", () => {
    const a = alfaDoVeuParaLer(0.9, ESCURO, 1, { base: 0.5 });
    expect(a).toBeGreaterThan(0.5);
    expect(contraste(0.9, a)).toBeGreaterThanOrEqual(4.5 - 0.01);
  });

  it("foto branca: sobe muito, mas nunca passa do teto (a foto continua aparecendo)", () => {
    expect(alfaDoVeuParaLer(1, ESCURO, 1, { base: 0.5 })).toBeLessThanOrEqual(0.88);
  });

  it("nunca abaixo do véu de antes, e cresce com a luz da foto", () => {
    let antes = 0;
    for (const L of [0, 0.1, 0.3, 0.5, 0.7, 0.9, 1]) {
      const a = alfaDoVeuParaLer(L, ESCURO, 1, { base: 0.4 });
      expect(a).toBeGreaterThanOrEqual(0.4);
      expect(a).toBeGreaterThanOrEqual(antes);
      antes = a;
    }
  });
});

describe("cinzaDaLuminancia", () => {
  it("é o cinza de luminância dada: volta à mesma luminância, de 0 a 1", () => {
    for (const L of [0, 0.02, 0.18, 0.5, 0.8, 1]) expect(luminance(cinzaDaLuminancia(L))).toBeCloseTo(L, 1);
    expect(cinzaDaLuminancia(0)).toBe("#000000");
    expect(cinzaDaLuminancia(1)).toBe("#ffffff");
    expect(contrastRatio(cinzaDaLuminancia(0.9), "#ffffff")).toBeLessThan(1.3);
  });
});

describe("medirLuz: a luz das fotos da arte (a rota de render e o PDF usam)", () => {
  const uri = async (cor: string) => `data:image/jpeg;base64,${(await jpeg(80, 100, cor)).toString("base64")}`;

  it("mede a foto de cada lâmina e a da capa, só das chaves que a arte lê", async () => {
    const clara = await uri("#ffffff");
    const luz = await medirLuz({ "lamina:0": clara, "lamina:2": await uri("#000000"), autor: clara, "midia-qualquer": clara }, QUADRO, clara);
    expect(Object.keys(luz).sort()).toEqual(["foto", "lamina:0", "lamina:2"]);
    expect(luzNaFaixa(luz["lamina:0"], 0, 1).media).toBeGreaterThan(0.9);
    expect(luzNaFaixa(luz["lamina:2"], 0, 1).media).toBeLessThan(0.05);
  });

  it("foto que não mede fica de fora (a arte sai como antes), sem lançar", async () => {
    const luz = await medirLuz({ "lamina:1": "data:image/png;base64,AAAA" }, QUADRO, null);
    expect(luz).toEqual({});
  });
});
