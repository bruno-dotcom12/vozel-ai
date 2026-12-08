import { describe, expect, it } from "vitest";
import { colorDistance, contrastRatio } from "@/lib/color";
import { brandSemSite } from "@/lib/brand/sem-site";
import { familiaDoNicho, PALETAS_DO_NICHO, paletaDoNicho } from "@/lib/brand/paletas-nicho";
import { FONTES_EMBUTIDAS } from "@/lib/render/fonts";
import { temaDaMarca } from "@/lib/render/tema";
import { IDS_NICHO, type BrandProfile } from "@/lib/types";

// Rodada 13: marca sem site deixa de cair numa paleta só ("todos estão com a mesma paleta", nota do Bruno).
describe("paletas por nicho", () => {
  it("todo nicho tem 2 ou 3 paletas", () => {
    for (const nicho of IDS_NICHO) {
      const n = PALETAS_DO_NICHO(nicho).length;
      expect(n, nicho).toBeGreaterThanOrEqual(2);
      expect(n, nicho).toBeLessThanOrEqual(3);
    }
  });

  it("cada paleta lê bem: texto no fundo, texto na cor da marca, segunda cor que se distingue", () => {
    for (const nicho of IDS_NICHO) {
      for (const p of PALETAS_DO_NICHO(nicho)) {
        expect(contrastRatio(p.texto, p.fundo), `${nicho} ${p.primaria}`).toBeGreaterThanOrEqual(7);
        const tema = temaDaMarca({ paleta: { ...p, todas: [] } } as unknown as BrandProfile);
        expect(contrastRatio(tema.naPrimaria, tema.primaria), `${nicho} ${p.primaria}`).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(tema.primariaNoPapel, tema.papel), `${nicho} ${p.primaria}`).toBeGreaterThanOrEqual(3);
        expect(colorDistance(p.secundaria, p.primaria), `${nicho} ${p.primaria}`).toBeGreaterThan(80);
      }
    }
  });

  it("a escolha é estável pelo nome e espalha marcas diferentes do mesmo nicho", () => {
    expect(paletaDoNicho("pets", "Pata Mansa")).toEqual(paletaDoNicho("pets", "Pata Mansa"));
    const nomes = ["Pata Mansa", "Bicho Feliz", "Au Au Banho", "Cão Sereno", "Patinhas", "Miau & Cia"];
    expect(new Set(nomes.map((n) => paletaDoNicho("pets", n).primaria)).size).toBeGreaterThanOrEqual(2);
  });

  it("nichos diferentes não dividem a mesma paleta principal", () => {
    expect(paletaDoNicho("advocacia", "Silva").primaria).not.toBe(paletaDoNicho("fitness", "Silva").primaria);
  });

  it("sem nicho, ainda varia pelo nome (não volta à paleta única)", () => {
    const nomes = ["Alfa", "Beta", "Gama", "Delta", "Épsilon", "Zeta", "Eta", "Teta"];
    expect(new Set(nomes.map((n) => paletaDoNicho(undefined, n).primaria)).size).toBeGreaterThanOrEqual(3);
  });
});

describe("família do título por nicho", () => {
  it("todo nicho tem uma família que a arte desenha sem internet", () => {
    for (const nicho of IDS_NICHO) expect(Object.keys(FONTES_EMBUTIDAS), nicho).toContain(familiaDoNicho(nicho));
  });

  it("advocacia não usa a mesma letra de fitness", () => {
    expect(familiaDoNicho("advocacia")).not.toBe(familiaDoNicho("fitness"));
  });
});

describe("brandSemSite", () => {
  it("sem print do Instagram, a paleta e a letra vêm do nicho", () => {
    const b = brandSemSite({ nome: "Pata Mansa", descricao: "Creche e banho para cães.", nicho: "pets" });
    expect(b.paleta.primaria).toBe(paletaDoNicho("pets", "Pata Mansa").primaria);
    expect(b.fontes.titulo).toBe(familiaDoNicho("pets"));
  });

  it("com as cores do print, as cores dele valem", () => {
    const b = brandSemSite({ nome: "Pata Mansa", descricao: "Creche.", nicho: "pets", paleta: ["#123456", "#abcdef"] });
    expect(b.paleta.primaria).toBe("#123456");
    expect(b.paleta.secundaria).toBe("#abcdef");
  });
});
