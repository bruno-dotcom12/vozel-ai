import { describe, expect, it } from "vitest";
import type { CapaReceita } from "@/lib/radar/analise-contrato";
import { colorDistance, contrastRatio } from "@/lib/color";
import { coresDoDestaque, desenhoDaCapa, semRepetirDestaque, subDaCapa } from "@/lib/render/capa-viral";
import { temaDaMarca } from "@/lib/render/tema";
import type { BrandProfile } from "@/lib/types";

// Rodada 13: a capa segue o desenho da capa do viral de origem (viral_origem.capa). Sem viral, nada muda.
const receita = (c: Partial<CapaReceita> = {}): CapaReceita => ({
  layout: "foto-cheia",
  posicao_texto: "base",
  tamanho_texto: "grande",
  caixa_alta: false,
  destaque: "marca-texto",
  fundo: "foto",
  elementos: [],
  palavras: 8,
  ...c,
});
const com = { template: "capa-gancho" as const, foto: true, rosto: false, numero: false };

describe("desenhoDaCapa", () => {
  it("sem viral de origem: null (a capa fica como hoje)", () => {
    expect(desenhoDaCapa(null, com)).toBeNull();
    expect(desenhoDaCapa(undefined, com)).toBeNull();
  });

  it("templates sem capa (lista, checklist, antes e depois): null", () => {
    for (const template of ["lista", "checklist", "antes-depois"] as const) expect(desenhoDaCapa(receita(), { ...com, template })).toBeNull();
  });

  it("foto cheia com foto segue o viral: posição, tamanho, caixa alta e estilo do destaque", () => {
    const d = desenhoDaCapa(receita({ posicao_texto: "topo", tamanho_texto: "enorme", caixa_alta: true, destaque: "caixa" }), com)!;
    expect(d).toMatchObject({ molde: "foto-cheia", posicao: "topo", tamanho: "enorme", caixaAlta: true, destaque: "caixa" });
  });

  it("sem foto, os moldes de foto caem na tipografia; fundo 'foto' vira a cor viva da marca", () => {
    for (const layout of ["foto-cheia", "foto-metade", "objeto", "colagem", "pessoa-falando"] as const) {
      const d = desenhoDaCapa(receita({ layout, fundo: "foto" }), { ...com, foto: false })!;
      expect(d.molde, layout).toBe("so-tipografia");
      expect(d.fundo, layout).toBe("cor-viva");
    }
  });

  it("tipografia mantém o fundo do viral (escuro, claro, cor viva)", () => {
    for (const fundo of ["escuro", "claro", "cor-viva"] as const) expect(desenhoDaCapa(receita({ layout: "so-tipografia", fundo }), com)!.fundo).toBe(fundo);
  });

  it("foto metade com foto continua metade; colagem com foto é o mais próximo (metade); objeto com foto é foto cheia", () => {
    expect(desenhoDaCapa(receita({ layout: "foto-metade" }), com)!.molde).toBe("foto-metade");
    expect(desenhoDaCapa(receita({ layout: "colagem" }), com)!.molde).toBe("foto-metade");
    expect(desenhoDaCapa(receita({ layout: "objeto" }), com)!.molde).toBe("foto-cheia");
  });

  it("pessoa falando: com rosto vira legenda sobre a foto; foto sem rosto vira foto cheia", () => {
    expect(desenhoDaCapa(receita({ layout: "pessoa-falando" }), { ...com, rosto: true })!.molde).toBe("pessoa-falando");
    expect(desenhoDaCapa(receita({ layout: "pessoa-falando" }), com)!.molde).toBe("foto-cheia");
  });

  it("número gigante só quando o título tem número; senão tipografia", () => {
    expect(desenhoDaCapa(receita({ layout: "numero-gigante", fundo: "escuro" }), { ...com, numero: true })!.molde).toBe("numero-gigante");
    expect(desenhoDaCapa(receita({ layout: "numero-gigante", fundo: "escuro" }), com)!.molde).toBe("so-tipografia");
  });

  it("dado de impacto em tipografia é o número gigante", () => {
    expect(desenhoDaCapa(receita({ layout: "so-tipografia", fundo: "claro" }), { ...com, template: "dado-impacto", numero: true })!.molde).toBe("numero-gigante");
  });

  it("print-x sempre é print; capa de print vira print em qualquer template com capa", () => {
    expect(desenhoDaCapa(receita({ layout: "foto-cheia" }), { ...com, template: "print-x" })!.molde).toBe("print");
    expect(desenhoDaCapa(receita({ layout: "print", fundo: "claro" }), com)!.molde).toBe("print");
    expect(desenhoDaCapa(receita({ layout: "print", fundo: "claro" }), { ...com, template: "citacao" })!.molde).toBe("print");
  });
});

describe("subDaCapa (o rodapé da capa que ninguém lê fica curto)", () => {
  it("texto curto fica", () => {
    expect(subDaCapa("O caso de uma distribuidora de bebidas de Contagem.")).toBe("O caso de uma distribuidora de bebidas de Contagem.");
  });

  it("texto longo fica só com a primeira frase, se ela for curta", () => {
    expect(subDaCapa("O aparelho pingava. Dona Marlene tem consultório de psicologia no Setor Bueno e já ia comprar um novo aparelho.")).toBe("O aparelho pingava.");
  });

  it("história longa sem frase curta some do rodapé", () => {
    expect(subDaCapa("Dona Marlene tem consultório de psicologia no Setor Bueno e o aparelho pingava na parede, então ela já ia comprar um novo.")).toBe("");
  });
});

describe("semRepetirDestaque (rótulo que repete o número não aparece duas vezes)", () => {
  it("título que só repete o número com uma preposição solta some", () => {
    expect(semRepetirDestaque("O mês fechava em 8 dias úteis", "8 dias úteis")).toBe("");
  });

  it("título igual ao número some", () => {
    expect(semRepetirDestaque("8 dias úteis.", "8 dias úteis")).toBe("");
  });

  it("título com o número e um complemento que se sustenta fica só com o complemento", () => {
    expect(semRepetirDestaque("8 dias úteis para fechar o mês", "8 dias úteis")).toBe("para fechar o mês");
  });

  it("título sem o número fica como está", () => {
    expect(semRepetirDestaque("Sete anos e segue firme", "R$ 220")).toBe("Sete anos e segue firme");
  });

  it("acento, caixa e o R$ não atrapalham a comparação", () => {
    expect(semRepetirDestaque("Gastou r$ 220", "R$ 220")).toBe("");
  });
});

describe("coresDoDestaque (o estilo do destaque do viral com contraste checado)", () => {
  const paletas = [
    { primaria: "#1F4B3F", secundaria: "#F2B84B", destaque: "#F7F5EF", fundo: "#f7f6f2", texto: "#16130f" },
    { primaria: "#ff4a1c", secundaria: "#16130f", destaque: "#ffb199", fundo: "#f7f6f2", texto: "#16130f" },
    { primaria: "#f5d90a", secundaria: "#111111", destaque: "#fff7c2", fundo: "#ffffff", texto: "#111111" },
    { primaria: "#0B5C8A", secundaria: "#F2A900", destaque: "#F4F7F9", fundo: "#f7f6f2", texto: "#16130f" },
  ];
  for (const pal of paletas) {
    const tema = temaDaMarca({ paleta: { ...pal, todas: [] } } as unknown as BrandProfile);
    const superficies: [string, string, string][] = [
      ["papel", tema.papel, tema.tintaNoPapel],
      ["primária", tema.primaria, tema.naPrimaria],
      ["escuro", tema.escuro, "#ffffff"],
    ];
    for (const [nome, fundo, tinta] of superficies) {
      it(`${pal.primaria} sobre ${nome}: cada estilo lê bem`, () => {
        const cor = coresDoDestaque("cor", fundo, tinta, tema)!;
        expect(contrastRatio(cor.cor, fundo)).toBeGreaterThanOrEqual(3);
        const marca = coresDoDestaque("marca-texto", fundo, tinta, tema)!;
        expect(contrastRatio(marca.naCor, marca.cor)).toBeGreaterThanOrEqual(4.5);
        const sub = coresDoDestaque("sublinhado", fundo, tinta, tema)!;
        expect(contrastRatio(sub.cor, fundo)).toBeGreaterThanOrEqual(3);
        const caixa = coresDoDestaque("caixa", fundo, tinta, tema)!;
        expect(contrastRatio(caixa.naCor, caixa.cor)).toBeGreaterThanOrEqual(4.5);
        expect(colorDistance(caixa.cor, fundo)).toBeGreaterThan(60);
        expect(coresDoDestaque("nenhum", fundo, tinta, tema)).toBeNull();
      });
    }
  }
});
