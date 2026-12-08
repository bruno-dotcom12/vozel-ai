import { describe, expect, it } from "vitest";
import { contrastRatio } from "@/lib/color";
import { DEMOS } from "@/lib/engine/demo";
import { adaptarSlides } from "@/lib/render/adaptar";
import { familiaDoTitulo } from "@/lib/render/fonts";
import { temaDaMarca } from "@/lib/render/tema";
import { caber, limpar } from "@/lib/render/templates";
import { TEMPLATES } from "@/lib/engine/schema";
import type { BrandProfile } from "@/lib/types";

describe("fonte do título", () => {
  it("fonte genérica vira display pelo tom; fonte com personalidade fica", () => {
    for (const f of ["Inter", "Roboto", "Arial", "Helvetica", "system-ui", "Open Sans"]) {
      expect(familiaDoTitulo(f, "direto, prático e bem-humorado")).toBe("Schibsted Grotesk");
    }
    // R14 (auditoria A1): uma lista só de genéricas; Montserrat e Poppins escolhidas pela marca ficam.
    for (const f of ["Montserrat", "Poppins"]) expect(familiaDoTitulo(f, "direto")).toBe(f);
    expect(familiaDoTitulo("Inter")).toBe("Schibsted Grotesk");
    expect(familiaDoTitulo("Inter", "acolhedor e cuidadoso")).toBe("DM Serif Display");
    expect(familiaDoTitulo("Roboto", "Sofisticado, premium")).toBe("DM Serif Display");
    expect(familiaDoTitulo("Arial", "institucional e sério")).toBe("DM Serif Display");
    expect(familiaDoTitulo("DM Serif Display", "acolhedor")).toBe("DM Serif Display");
    expect(familiaDoTitulo("Space Grotesk")).toBe("Space Grotesk");
  });
});

describe("tema do estilo creator", () => {
  it("papel, textos e marca-texto legíveis em várias paletas", () => {
    for (const primaria of ["#10b77f", "#fe3e6d", "#0b66ff", "#ffd400", "#111111", "#f5f5f5"]) {
      const brand = { ...DEMOS[0].brand, paleta: { ...DEMOS[0].brand.paleta, primaria } } as BrandProfile;
      const t = temaDaMarca(brand);
      expect(contrastRatio(t.tintaNoPapel, t.papel)).toBeGreaterThanOrEqual(7);
      expect(contrastRatio(t.mutedNoPapel, t.papel)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(t.primariaNoPapel, t.papel)).toBeGreaterThanOrEqual(3);
      expect(contrastRatio(t.tintaNoPapel, t.marcaTexto)).toBeGreaterThanOrEqual(4.5);
    }
  });
});

describe("render", () => {
  it("tema garante contraste legível para qualquer cor principal", () => {
    const brand = DEMOS[0].brand;
    for (const cor of ["#ffe600", "#00ff85", "#111111", "#ffffff", "#8a05be", "#9f77ff"]) {
      const t = temaDaMarca(brand, cor);
      expect(contrastRatio(t.naPrimaria, t.primaria), cor).toBeGreaterThanOrEqual(3);
      expect(contrastRatio(t.tintaNoClaro, t.claro), cor).toBeGreaterThanOrEqual(7);
      expect(contrastRatio(t.primariaNoClaro, t.claro), cor).toBeGreaterThanOrEqual(3);
      expect(contrastRatio(t.destaqueNoEscuro, t.escuro), cor).toBeGreaterThanOrEqual(3);
    }
  });
  it("tema sobrevive a paleta estranha", () => {
    const b = { ...DEMOS[0].brand, paleta: { primaria: "#fefefe", secundaria: "#fdfdfd", destaque: "#ffffff", fundo: "#000000", texto: "#ffffff", todas: [] } } as BrandProfile;
    const t = temaDaMarca(b);
    expect(contrastRatio(t.tintaNoClaro, t.claro)).toBeGreaterThanOrEqual(7);
  });
  it("adapta qualquer post para qualquer template", () => {
    for (const post of DEMOS.flatMap((d) => d.posts)) {
      for (const t of TEMPLATES) {
        const slides = adaptarSlides(post, t);
        expect(slides.length, `${post.id} ${t}`).toBeGreaterThan(0);
        if (t === "antes-depois") expect(slides.length).toBeGreaterThanOrEqual(2);
        if (t === "capa-gancho") expect(slides.length).toBeGreaterThanOrEqual(3);
      }
    }
  });
  it("reduz a fonte para textos longos e tira emoji", () => {
    expect(caber("curto", 900, 400, 150, 40)).toBe(150);
    expect(caber("um texto bem mais longo que precisa quebrar em várias linhas para caber na caixa", 900, 300, 150, 40)).toBeLessThan(100);
    expect(limpar("oi 💗 tudo ✨ bem")).toBe("oi tudo bem");
  });
});
