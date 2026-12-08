import { describe, expect, it } from "vitest";
import { LICENCA_SEM_CREDITO, temMarcaDagua } from "./marca-dagua";

describe("marca d'água e crédito na imagem (banca 14)", () => {
  it("pega crédito de foto, @ e site", () => {
    expect(temMarcaDagua([{ t: "Foto: Arezzo Brasil / CC BY 3.0", x: 0, y: 0.9, w: 0.5, h: 0.03 }]).tem).toBe(true);
    expect(temMarcaDagua([{ t: "@dantedogworks", x: 0, y: 0.5, w: 0.3, h: 0.03 }]).tem).toBe(true);
    expect(temMarcaDagua([{ t: "www.exemplo.com", x: 0, y: 0.5, w: 0.3, h: 0.03 }]).tem).toBe(true);
  });
  it("imagem sem texto passa; ruído curto ou de baixa confiança não derruba", () => {
    expect(temMarcaDagua([]).tem).toBe(false);
    expect(temMarcaDagua([{ t: "a", x: 0, y: 0, w: 0.01, h: 0.01 }, { t: "xyz", x: 0, y: 0, w: 0.1, h: 0.02, c: 0.2 }]).tem).toBe(false);
  });
  it("só licença sem crédito passa", () => {
    for (const l of ["CC0 1.0", "Public domain", "Pixabay Content License"]) expect(LICENCA_SEM_CREDITO.test(l)).toBe(true);
    for (const l of ["CC BY 3.0", "CC BY-SA 4.0"]) expect(LICENCA_SEM_CREDITO.test(l)).toBe(false);
  });
});
