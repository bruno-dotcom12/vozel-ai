// Rodada 15B, consertos da revisão da Prisma (docs/rodada-15b/revisao.md), parte do Vitral:
// 1. a arte não emenda a "frase por linha" (fecho, dado, bastidor, subtítulo da capa, entrada do número, itens);
// 2. a quebra de linha não transforma prosa em checklist;
// 3. nenhum exemplo copiado da amostra nos prompts de imagem;
// 4. a assinatura se vê no papel, também na base escura.
import React from "react";
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { contrastRatio } from "@/lib/color";
import { REGRAS_DA_CENA } from "@/lib/imagem/cena";
import { SISTEMA_DIRECAO } from "@/lib/imagem/direcao";
import { SISTEMA_DIRECAO_DNA } from "@/lib/imagem/dna";
import { subDaCapa } from "@/lib/render/capa-viral";
import { gerarIdentidade } from "@/lib/render/identidade";
import { Arte } from "@/lib/render/templates";
import { temaDaMarca, TAMANHOS } from "@/lib/render/tema";
import { deduzirVisual, itensMarcados, planoDoCarrossel } from "@/lib/render/visual";
import { DEMOS } from "@/lib/engine/demo";
import type { BrandProfile, PostGerado, TemplateId } from "@/lib/types";

const DUAS = "Pagava multa todo mês\nNinguém me avisou.";
const brand = DEMOS[0].brand;

function marcacao(template: TemplateId, slides: { titulo: string; texto: string }[], slide: number) {
  const post = { ...DEMOS[0].posts[0], template, gancho: slides[0].titulo, slides } as PostGerado;
  const { w, h } = TAMANHOS.feed;
  return renderToStaticMarkup(<Arte post={post} template={template} slide={slide} brand={brand} tema={temaDaMarca(brand)} w={w} h={h} logo={null} foto={null} />);
}

describe("1. a frase por linha chega em linhas na arte", () => {
  // Cada frase na sua div (Linhas) ou, no título e no grifo, palavra por palavra com o item de quebra entre as frases.
  const separadas = (html: string) =>
    !html.includes("mês Ninguém") &&
    !/mês\nNinguém/.test(html) &&
    ((html.includes(">Pagava multa todo mês</div>") && html.includes(">Ninguém me avisou.</div>")) || /mês<\/div>(?:<\/div>)*<div style="[^"]*width:100%;height:0/.test(html));
  it("fecho do carrossel, subtítulo da capa e miolo", () => {
    const slides = [{ titulo: "Ela pagava taxa a mais", texto: DUAS }, { titulo: "O que mudou", texto: DUAS }, { titulo: "Manda para quem cobra", texto: DUAS }];
    expect(separadas(marcacao("capa-gancho", slides, 2)), "fecho").toBe(true);
    expect(separadas(marcacao("capa-gancho", slides, 0)), "capa").toBe(true);
    expect(separadas(marcacao("capa-gancho", slides, 1)), "miolo").toBe(true);
  });
  it("dado em destaque e bastidor", () => {
    expect(separadas(marcacao("dado-impacto", [{ titulo: "14% dos alunos", texto: DUAS }], 0)), "dado").toBe(true);
    expect(separadas(marcacao("bastidor", [{ titulo: "Toda segunda de manhã", texto: DUAS }], 0)), "bastidor").toBe(true);
  });
  it("subDaCapa corta pela linha e guarda a quebra do texto curto", () => {
    expect(subDaCapa(DUAS)).toBe(DUAS);
    const longa = "Uma frase curta aqui\nE depois uma história comprida que conta tudo o que aconteceu com a cliente naquele mês inteiro sem parar";
    expect(subDaCapa(longa)).toBe("Uma frase curta aqui");
    expect(subDaCapa("Frase um. Frase dois.")).toBe("Frase um. Frase dois.");
  });
});

describe("2. prosa em frase por linha não vira checklist", () => {
  it("três frases curtas, uma por linha: texto (grifo ou liso), nunca lista", () => {
    const s = { titulo: "O que mudou", texto: "Ela parou de conferir no olho\nO extrato mostrou a taxa errada\nEm um mês voltou o dinheiro." };
    expect(itensMarcados(s.texto)).toEqual([]);
    expect(deduzirVisual(s).tipo).not.toBe("checklist");
    expect(planoDoCarrossel({ slides: [{ titulo: "c", texto: "" }, s, { titulo: "f", texto: "" }] })[1].tipo).not.toBe("checklist");
  });
  it("lista de verdade (marcador ou numeração) continua checklist", () => {
    expect(deduzirVisual({ titulo: "Confira", texto: "- matrícula\n- certidão\n- IPTU" })).toEqual({ tipo: "checklist", itens: ["matrícula", "certidão", "IPTU"] });
    expect(deduzirVisual({ titulo: "Confira", texto: "1. matrícula\n2. certidão" })).toMatchObject({ tipo: "checklist" });
    expect(deduzirVisual({ titulo: "Confira", texto: "1. matrícula 2. certidão 3. IPTU" })).toMatchObject({ tipo: "checklist", itens: ["matrícula", "certidão", "IPTU"] });
    // Uma linha marcada e outra não: prosa.
    expect(itensMarcados("Três papéis antes do sinal\n- matrícula")).toEqual([]);
  });
});

describe("3. sem exemplo copiado da amostra nos prompts de imagem", () => {
  it("nem a copa da agência, nem a senhora da cadeira, nem o pátio da creche", () => {
    for (const s of [REGRAS_DA_CENA, SISTEMA_DIRECAO, SISTEMA_DIRECAO_DNA]) {
      expect(s).not.toMatch(/\bcopa\b|Salvador|senhora|caneca|creche|cachorro dormindo|reúne de pé/i);
    }
    expect(SISTEMA_DIRECAO).toMatch(/nicho inventado/);
  });
});

describe("4. a assinatura se vê no papel", () => {
  const marca = (primaria: string, secundaria: string) =>
    ({ ...brand, dominio: "x.com", paleta: { primaria, secundaria, destaque: "#fbf6ec", fundo: "#f7f6f2", texto: "#16130f", todas: [] }, fontes: { ...brand.fontes, titulo: "Inter" } }) as BrandProfile;
  it("base escura e clara, primária ou secundária: contraste 3 com o papel", () => {
    for (const [p, s] of [["#1f4b3f", "#f2b84b"], ["#0f172a", "#38bdf8"], ["#2448e8", "#16e0bd"], ["#f5c542", "#111111"]]) {
      for (const base of ["escuro", "claro"] as const) {
        for (const acento of ["primaria", "secundaria"] as const) {
          const b = { ...marca(p, s), identidade: { ...gerarIdentidade(marca(p, s), "saas-b2b"), base, acento } };
          const t = temaDaMarca(b);
          expect(contrastRatio(t.assinatura, t.papel), `${p} ${base} ${acento}`).toBeGreaterThanOrEqual(3);
        }
      }
    }
  });
  it("sem identidade gravada, a faixa de antes (a primária crua)", () => {
    expect(temaDaMarca(marca("#f5c542", "#111111")).assinatura).toBe("#f5c542");
  });
});
