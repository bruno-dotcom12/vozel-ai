// @vitest-environment jsdom
// Rodada 16, consertos da Fase 2 (auditoria A4, parte da Vitral): a lâmina da causa de 20 a 25 palavras passa inteira,
// com o `papel`, pelo caminho real do post (a validação da saída, o post final, a pontuação, o divisor e a arte), e a de
// 26 vira duas com o papel na primeira. A auditoria achou o papel sumindo no divisor; a causa vinha antes: a validação
// da saída (slideSchema) e o post final (postDaSaida) remontavam a lâmina sem ele.
import React from "react";
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import sharp from "sharp";
import { postDaSaida, postIASchema } from "@/lib/engine/schema";
import { portao } from "@/lib/qualidade/portao";
import { pontuarPost } from "@/lib/motor/pontuacao";
import { dividirLaminas } from "@/lib/motor/divisor";
import { MAX_PALAVRAS_CAUSA } from "@/lib/motor/regua";
import { palavrasDe } from "@/lib/qualidade/medidas";
import { LETRA_GRANDE_CORPO } from "@/lib/render/causa";
import { gerarIdentidade } from "@/lib/render/identidade";
import { Arte } from "@/lib/render/templates";
import { temaDaMarca } from "@/lib/render/tema";
import { DEMOS } from "@/lib/engine/demo";
import type { BrandProfile, PostGerado } from "@/lib/types";

/**
 * 20, 25 e 26 palavras: a régua da causa. Rodada 16, texto claro (decisão do Bruno, Forja): o teto passou de 25 a 20; a
 * de 25 numa frase só não se corta (fica inteira, com a letra grande) e vai à reescrita pelo portão.
 */
const CAUSA_20 = "A erva amargou porque a água entrou fervendo e queimou a folha; abaixo de oitenta graus, o mate fica doce.";
const CAUSA_25 = "A erva amargou porque a água entrou fervendo, perto de cem graus, e queimou a folha; abaixo de oitenta, o mate fica doce até acabar.";
const CAUSA_26 = "A erva amargou porque a água entrou fervendo, perto de cem graus, e queimou a folha. Abaixo de oitenta graus, o mate fica doce até acabar.";
/** 26 palavras numa frase sem corte de oração: o divisor não parte (nunca corta dentro da frase), e o portão pede a reescrita. */
const CAUSA_26_UMA_FRASE = "A erva amargou porque a água fervente de quase cem graus queimou a folha moída que estava guardada no armário da cozinha desde o mês passado.";

/** A saída do modelo como chega à validação (engine/index.ts: analiseIASchema.safeParse da saída do motor). */
const saida = (causa: string) => ({
  rede_principal: "instagram",
  formato: "carrossel",
  template: "capa-gancho",
  gancho: "A cuia amargou no segundo gole",
  slides: [
    { titulo: "A cuia amargou no segundo gole", texto: "" },
    { titulo: "Ela trocou a erva três vezes", texto: "E nada mudou." },
    // Conserto cirúrgico da Forja (item 6): a lâmina da causa conta título e texto; sem título, as N palavras do texto
    // são as N da lâmina, e a régua de 20, 25 e 26 segue a mesma.
    { titulo: "", texto: causa, papel: "causa" },
    { titulo: "Teste amanhã", texto: "Desligue a chaleira no primeiro chiado." },
    { titulo: "Conta como ficou", texto: "Manda a foto da cuia." },
  ],
  legendas: { instagram: "a", linkedin: "a", x: "a", facebook: "a" },
});

/** O caminho do post: validação da saída → post final → pontuação → divisor (a ordem do engine/index.ts). */
const caminho = (causa: string): PostGerado => {
  const valido = postIASchema.parse(saida(causa));
  const post = { ...postDaSaida(valido, "r16", 0), forma: "frase_sobre_foto" } as PostGerado;
  return dividirLaminas(pontuarPost(post));
};

const b = { ...DEMOS[0].brand, fontes: { titulo: "Inter", corpo: "Inter" } } as BrandProfile;
const brand = { ...b, identidade: { ...gerarIdentidade(b, "erva-mate"), composicao: "foto_faixa" } } as BrandProfile;
async function letraDoCorpo(p: PostGerado, i: number, trecho: RegExp): Promise<number> {
  const foto = `data:image/jpeg;base64,${(await sharp({ create: { width: 64, height: 80, channels: 3, background: "#3366aa" } }).jpeg().toBuffer()).toString("base64")}`;
  const html = renderToStaticMarkup(<Arte post={p} template="capa-gancho" slide={i} brand={brand} tema={temaDaMarca(brand)} w={1080} h={1350} logo={null} foto={null} fotos={{ [`lamina:${i}`]: foto }} />);
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, "text/html");
  const andar = doc.createTreeWalker(doc.body, 4);
  for (let n = andar.nextNode(); n; n = andar.nextNode()) {
    if (!trecho.test(n.textContent ?? "")) continue;
    for (let el = n.parentElement; el; el = el.parentElement) {
      const fs = (el.getAttribute("style") ?? "").match(/font-size:([\d.]+)px/)?.[1];
      if (fs) return Number(fs);
    }
  }
  throw new Error("corpo não apareceu");
}

describe("a causa pelo caminho inteiro do post (A4)", () => {
  it("as frases de teste têm 20, 25 e 26 palavras", () => {
    expect(palavrasDe(CAUSA_20)).toHaveLength(20);
    expect(palavrasDe(CAUSA_20)).toHaveLength(MAX_PALAVRAS_CAUSA);
    expect(palavrasDe(CAUSA_25)).toHaveLength(25);
    expect(palavrasDe(CAUSA_26)).toHaveLength(26);
  });

  it("a validação da saída e o post final guardam o papel da causa (valor desconhecido some)", () => {
    const valido = postIASchema.parse(saida(CAUSA_20));
    expect(postDaSaida(valido, "r16", 0).slides.map((s) => s.papel)).toEqual([undefined, undefined, "causa", undefined, undefined]);
    const outro = postIASchema.parse({ ...saida(CAUSA_20), slides: saida(CAUSA_20).slides.map((s) => (s.papel ? { ...s, papel: "virada" } : s)) });
    expect(postDaSaida(outro, "r16", 0).slides.some((s) => "papel" in s)).toBe(false);
  });

  it("uma causa só por post, e nunca a capa (também no caminho sem o motor, que não passa pelo comUmaCausa)", () => {
    const duas = postIASchema.parse({ ...saida(CAUSA_20), slides: saida(CAUSA_20).slides.map((s, i) => (i === 0 || i === 3 ? { ...s, papel: "causa" } : s)) });
    expect(postDaSaida(duas, "r16", 0).slides.map((s) => s.papel)).toEqual([undefined, undefined, "causa", undefined, undefined]);
  });

  for (const [nome, causa] of [["20", CAUSA_20], ["25", CAUSA_25]] as const) {
    it(`${nome} palavras: inteira, com o papel, pela pontuação e pelo divisor; na arte com a letra grande`, async () => {
      const p = caminho(causa);
      expect(p.slides).toHaveLength(5);
      expect(p.slides[2].papel).toBe("causa");
      expect(palavrasDe(p.slides[2].texto)).toHaveLength(Number(nome));
      expect(await letraDoCorpo(p, 2, /amargou|porque/)).toBeGreaterThanOrEqual(LETRA_GRANDE_CORPO);
    });
  }

  it("26 palavras: duas lâminas, o papel na primeira, a continuação também com a letra grande", async () => {
    const p = caminho(CAUSA_26);
    expect(p.slides).toHaveLength(6);
    expect(p.slides[2].papel).toBe("causa");
    expect(p.slides[3].papel).toBeUndefined();
    expect(p.slides[3].continua).toBe(true);
    expect(palavrasDe(p.slides[2].texto).length + palavrasDe(p.slides[3].texto).length).toBe(26);
    expect(await letraDoCorpo(p, 2, /amargou|porque/)).toBeGreaterThanOrEqual(LETRA_GRANDE_CORPO);
    expect(await letraDoCorpo(p, 3, /oitenta|doce/)).toBeGreaterThanOrEqual(LETRA_GRANDE_CORPO);
  });

  // A régua da causa no portão (portao.ts, laminaLonga) é da Forja (consertos da Fase 2, A4, db17c6f); aqui, a prova de
  // que o portão, o divisor e a arte medem a mesma causa.
  it("o portão (laminaLonga) não reprova a causa de 20 palavras; a de 26 que o divisor parte também passa; a de 25 e a de 26 numa frase só, que ele não parte, reprovam", () => {
    const doPortao = (causa: string) => {
      const valido = postIASchema.parse(saida(causa));
      return portao({ ...postDaSaida(valido, "r16", 0), forma: "frase_sobre_foto" } as PostGerado).map((r) => r.codigo);
    };
    expect(doPortao(CAUSA_20)).not.toContain("lamina-longa");
    expect(doPortao(CAUSA_25)).toContain("lamina-longa");
    expect(doPortao(CAUSA_26)).not.toContain("lamina-longa");
    expect(palavrasDe(CAUSA_26_UMA_FRASE)).toHaveLength(26);
    expect(caminho(CAUSA_26_UMA_FRASE).slides).toHaveLength(5);
    expect(doPortao(CAUSA_26_UMA_FRASE)).toContain("lamina-longa");
  });
});
