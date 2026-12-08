// Rodada 22: o estilo "mesclado" (a metade mais viral: ~56% do tempo com imagem, tela cheia alternando com a pessoa) e a distribuição do layout.
import { describe, expect, it } from "vitest";
import { distribuirLayouts, LAYOUTS_MESCLADO } from "@/lib/video/broll/plano";

describe("distribuirLayouts", () => {
  it("respeita as proporções com no máximo 1 de diferença e é determinístico", () => {
    for (const n of [0, 1, 3, 7, 10, 12, 25, 40]) {
      const a = distribuirLayouts(n, LAYOUTS_MESCLADO);
      expect(a).toHaveLength(n);
      expect(distribuirLayouts(n, LAYOUTS_MESCLADO)).toEqual(a);
      for (const k of ["tela_cheia", "meia_tela", "janela"] as const) expect(Math.abs(a.filter((x) => x === k).length - LAYOUTS_MESCLADO[k] * n)).toBeLessThanOrEqual(1);
    }
  });
  it("a tela cheia abre e a variação fica espalhada (nunca duas variações seguidas)", () => {
    const a = distribuirLayouts(20, LAYOUTS_MESCLADO);
    expect(a[0]).toBe("tela_cheia");
    a.slice(1).forEach((x, i) => { if (x !== "tela_cheia") expect(a[i]).toBe("tela_cheia"); });
  });
});

