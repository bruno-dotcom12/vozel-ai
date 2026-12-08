// Rodada 22: o rosto por quadro e o layout pela posição dele. Nada cobre olhos e boca; sem espaço livre, tela cheia (corte limpo).
import { describe, expect, it } from "vitest";
import { cobreOlhosOuBoca, colocarElemento, faixasLivres, intersecta, layoutPeloRosto, partesSagradas } from "@/lib/video/layout-rosto";
import { comZoom, projetarNoQuadro, rostosNoIntervalo, rostosNoRelogioFinal, type RostoAmostra, type RostoEmPixels } from "@/lib/video/rosto-quadros";

/** Rosto centralizado como o do IMG_2613 (4K em pé): o rosto ocupa de 41% a 68% da altura. */
const CENTRAL: RostoEmPixels = {
  rosto: { x: 359, y: 799, w: 512, h: 512 },
  olhos: { x: 393, y: 848, w: 402, h: 143 },
  boca: { x: 519, y: 1165, w: 217, h: 102 },
};
/** Rosto pequeno e baixo (pessoa longe, no terço inferior). */
const BAIXO: RostoEmPixels = { rosto: { x: 400, y: 1250, w: 280, h: 280 }, olhos: { x: 420, y: 1300, w: 240, h: 70 }, boca: { x: 480, y: 1440, w: 120, h: 50 } };

describe("projetarNoQuadro e comZoom", () => {
  it("quadro já em 9:16: a caixa normalizada vira pixels do 1080x1920", () => {
    expect(projetarNoQuadro({ x: 0.5, y: 0.25, w: 0.1, h: 0.2 }, 2160, 3840)).toEqual({ x: 540, y: 480, w: 108, h: 384 });
  });
  it("vídeo mais largo (4:3): o 'cobrir' amplia e corta as laterais, centrado", () => {
    const r = projetarNoQuadro({ x: 0.5, y: 0.5, w: 0.1, h: 0.1 }, 1440, 1080); // escala 1,777 -> 2560x1920, corte lateral de 740
    expect(r.x).toBeCloseTo(0.5 * 2560 - 740, 3);
    expect(r.y).toBeCloseTo(960, 3);
  });
  it("o punch-in amplia em torno do centro da largura e a 35% da sobra da altura (como o zoompan do render)", () => {
    const z = comZoom({ x: 540, y: 960, w: 100, h: 100 }, 1.2);
    expect(z.w).toBeCloseTo(120);
    expect(z.x).toBeCloseTo((540 - (1080 - 1080 / 1.2) / 2) * 1.2);
    expect(z.y).toBeCloseTo((960 - 0.35 * (1920 - 1920 / 1.2)) * 1.2);
    expect(comZoom({ x: 1, y: 2, w: 3, h: 4 }, 1)).toEqual({ x: 1, y: 2, w: 3, h: 4 });
  });
});

describe("rostosNoRelogioFinal", () => {
  const amostras: RostoAmostra[] = [0, 1000, 2000, 3000, 4000].map((t) => ({ t_ms: t, rostos: [{ rosto: { x: 0.3, y: 0.4, w: 0.4, h: 0.3 }, olhos: null, boca: null }] }));
  it("só as amostras dos trechos que ficam, no tempo emendado do vídeo final", () => {
    const r = rostosNoRelogioFinal(amostras, [{ ini_ms: 1000, fim_ms: 2000 }, { ini_ms: 3000, fim_ms: 5000 }], { largura: 2160, altura: 3840 });
    expect(r.map((x) => x.t_ms)).toEqual([0, 1000, 2000]);
  });
  it("aplica o zoom do instante", () => {
    const r = rostosNoRelogioFinal(amostras, [{ ini_ms: 0, fim_ms: 5000 }], { largura: 2160, altura: 3840 }, (t) => (t >= 2000 ? 1.2 : 1));
    expect(r[3].rostos[0].rosto.w).toBeGreaterThan(r[0].rostos[0].rosto.w);
  });
  it("rostosNoIntervalo: pega as amostras do intervalo; sem nenhuma, a anterior mais próxima", () => {
    const r = rostosNoRelogioFinal(amostras, [{ ini_ms: 0, fim_ms: 5000 }], { largura: 2160, altura: 3840 });
    expect(rostosNoIntervalo(r, 1900, 3100).length).toBeGreaterThanOrEqual(2);
    expect(rostosNoIntervalo([r[0]], 3000, 4000)).toHaveLength(1);
  });
});

describe("layoutPeloRosto", () => {
  it("rosto centralizado: meia tela e janela viram tela cheia (nunca sobra só a boca ou a sobrancelha)", () => {
    expect(layoutPeloRosto([CENTRAL], "meia_tela")).toBe("tela_cheia");
    expect(layoutPeloRosto([CENTRAL], "janela")).toBe("tela_cheia");
    expect(layoutPeloRosto([CENTRAL], "tela_cheia")).toBe("tela_cheia");
  });
  it("rosto todo na metade de baixo: meia tela vale; a janela só se não tocar a caixa do rosto", () => {
    expect(layoutPeloRosto([BAIXO], "meia_tela")).toBe("meia_tela");
    expect(layoutPeloRosto([BAIXO], "janela")).toBe("tela_cheia"); // a janela (y 300 a 1300) tocaria a cabeça
  });
  it("sem rosto detectado no intervalo não dá para garantir: tela cheia", () => {
    expect(layoutPeloRosto([], "meia_tela")).toBe("tela_cheia");
  });
  it("com dois rostos, todos precisam caber", () => {
    expect(layoutPeloRosto([BAIXO, CENTRAL], "meia_tela")).toBe("tela_cheia");
  });
});

describe("colocarElemento e faixasLivres", () => {
  it("rosto centralizado com espaço em cima: a faixa livre fica acima da cabeça, dentro da área segura", () => {
    const f = faixasLivres([CENTRAL]);
    expect(f.length).toBeGreaterThan(0);
    expect(f[0].y).toBeGreaterThanOrEqual(220);
    expect(f[0].y + f[0].h).toBeLessThanOrEqual(CENTRAL.rosto.y);
  });
  it("a aba de comentários cabe acima da cabeça e não toca olhos, boca nem a caixa do rosto", () => {
    const r = colocarElemento({ w: 840, h: 300 }, [CENTRAL]);
    expect(r).not.toBeNull();
    expect(cobreOlhosOuBoca([r!], [CENTRAL])).toBe(false);
    for (const p of partesSagradas(CENTRAL)) expect(intersecta(r!, p)).toBe(false);
  });
  it("elemento grande demais para a faixa: não entra (null), nunca cobre o rosto", () => {
    expect(colocarElemento({ w: 840, h: 700 }, [CENTRAL])).toBeNull();
  });
  it("numa faixa mais baixa o elemento entra reduzido (80% ou 65%), nunca menor, e continua sem tocar o rosto", () => {
    const ALTO: RostoEmPixels = { rosto: { x: 359, y: 600, w: 512, h: 512 }, olhos: { x: 393, y: 650, w: 402, h: 143 }, boca: { x: 519, y: 970, w: 217, h: 102 } };
    // caixa ampliada (banca 6): topo = 600 - 0,5*512 - 41 = 303 -> faixa de 220 a 303 = 83 px: nem a 65% (195) cabe
    expect(colocarElemento({ w: 840, h: 300 }, [ALTO])).toBeNull();
    const MEIO: RostoEmPixels = { rosto: { x: 359, y: 770, w: 512, h: 512 }, olhos: { x: 393, y: 820, w: 402, h: 143 }, boca: { x: 519, y: 1140, w: 217, h: 102 } };
    const r = colocarElemento({ w: 840, h: 300 }, [MEIO]); // faixa de 270 a 473 = 203 px: cabe a 65% (546x195)
    expect(r).not.toBeNull();
    expect(r!.w).toBeLessThan(840);
    expect(r!.w / r!.h).toBeCloseTo(840 / 300, 1);
    expect(cobreOlhosOuBoca([r!], [MEIO])).toBe(false);
  });
  it("respeita outro elemento do mesmo instante", () => {
    const um = colocarElemento({ w: 300, h: 300 }, [CENTRAL])!;
    const dois = colocarElemento({ w: 300, h: 300 }, [CENTRAL], [um]);
    if (dois) expect(intersecta(dois, um)).toBe(false);
  });
  it("cobreOlhosOuBoca pega um painel sobre os olhos e sobre a boca", () => {
    expect(cobreOlhosOuBoca([{ x: 300, y: 850, w: 500, h: 200 }], [CENTRAL])).toBe(true);
    expect(cobreOlhosOuBoca([{ x: 500, y: 1150, w: 300, h: 150 }], [CENTRAL])).toBe(true);
    expect(cobreOlhosOuBoca([{ x: 120, y: 260, w: 840, h: 300 }], [CENTRAL])).toBe(false);
  });
});
