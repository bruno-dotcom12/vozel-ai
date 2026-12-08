// Rodada 22, banca 6: o perfil de edição se adapta à marca (contexto + virais do nicho), não é receita fixa.
import { describe, expect, it } from "vitest";
import type { LLM } from "@/lib/llm";
import { lerPerfil, montarPerfil, perfilPorRegras, resumirViraisDoNicho, textoDoPerfil, type ContextoDaMarca } from "@/lib/video/broll/perfil-edicao";

const marca = (o: Partial<ContextoDaMarca> = {}): ContextoDaMarca => ({ nicho: "estetica", cor: "#c08a6b", fonte: "Montserrat", temRosto: true, clipesDoNegocio: 0, fotosDoNegocio: 0, ...o });
const radar = {
  modelos: { modelos: [{ nicho: "estetica", objetivo: "alcance", porque: { mecanismo: "Pergunta do público respondida com bastidor." } }], referencias: [{ nicho: "estetica", objetivo: "alcance" }, { nicho: "agro" }] },
  linha: [{ nicho: "estetica", valido: true, metricas: { trocas_por_minuto: 20, pct_com_imagem: 40 } }, { nicho: "estetica", valido: true, metricas: { trocas_por_minuto: 30, pct_com_imagem: 55 } }, { nicho: "estetica", valido: false, metricas: { trocas_por_minuto: 99 } }, { nicho: "agro", valido: true, metricas: { trocas_por_minuto: 5 } }],
};

describe("resumirViraisDoNicho", () => {
  it("conta modelos e referências do nicho e tira a mediana só dos Reels válidos", () => {
    const v = resumirViraisDoNicho("estetica", radar.modelos, radar.linha);
    expect(v).toMatchObject({ modelos: 1, referencias: 1, objetivos: { alcance: 2 }, mediana_trocas_por_min: 30, mediana_pct_imagem: 55 });
    expect(v.mecanismos).toEqual(["Pergunta do público respondida com bastidor."]);
    expect(resumirViraisDoNicho("pets", radar.modelos, radar.linha).mediana_trocas_por_min).toBeNull();
  });
});

describe("perfilPorRegras (adapta à marca)", () => {
  it("a receita muda com o que a marca tem: clipes > fotos > nicho de dado > nicho de saúde > padrão", () => {
    expect(perfilPorRegras(marca({ clipesDoNegocio: 5 }), null).receita).toBe("clipes_do_negocio");
    expect(perfilPorRegras(marca({ fotosDoNegocio: 4 }), null).receita).toBe("prova_literal");
    expect(perfilPorRegras(marca({ nicho: "financas-pessoais" }), null).receita).toBe("cartao_no_alto");
    expect(perfilPorRegras(marca({ nicho: "estetica" }), null).receita).toBe("ui_digitada");
    expect(perfilPorRegras(marca({ nicho: "turismo" }), null).receita).toBe("prova_literal");
  });
  it("ritmo dentro do pedido do Bruno (>= 10 apoios, 12 a 20 elementos) e ajustado aos virais; CTA só com oferta; letra pelo tom e nicho", () => {
    const v = resumirViraisDoNicho("estetica", radar.modelos, radar.linha);
    const p = perfilPorRegras(marca({ tom: "direto e firme", temOferta: true }), v);
    expect(p.ritmo.apoios_por_min).toBeGreaterThanOrEqual(10);
    expect(p.ritmo.elementos_por_min).toBeGreaterThanOrEqual(12);
    expect(p.ritmo.elementos_por_min).toBeLessThanOrEqual(20);
    expect(p.cta).toBe("comentar_palavra");
    expect(p.tipografia.peso).toBe("forte");
    expect(perfilPorRegras(marca({ nicho: "moda" }), null).tipografia.serifa).toBe(true);
    expect(perfilPorRegras(marca(), null).cta).toBe("seguir");
    expect(p.porque).toContain("1 modelos e 1 referências");
  });
  it("sem tela cheia de cor: nenhuma receita nem tipo de elemento a pede", () => {
    for (const nicho of ["estetica", "financas-pessoais", "turismo"]) expect(JSON.stringify(perfilPorRegras(marca({ nicho }), null))).not.toMatch(/tela_cheia/);
  });
});

describe("lerPerfil e montarPerfil", () => {
  const base = perfilPorRegras(marca(), null);
  it("valida campo a campo: lista fechada, faixa de ritmo, CTA de comentar só com oferta", () => {
    const p = lerPerfil(JSON.stringify({ receita: "cartao_no_alto", ritmo: { apoios_por_min: 99, elementos_por_min: 15 }, tipos_de_elemento: ["pergunta", "tela_cheia", "chips"], tipografia: { serifa: true, peso: "forte" }, cta: "comentar_palavra", porque: "tom firme e público com dúvida" }), base);
    expect(p).toMatchObject({ receita: "cartao_no_alto", origem: "modelo", cta: "seguir" });
    expect(p.ritmo).toEqual({ apoios_por_min: 16, elementos_por_min: 15 });
    expect(p.tipos_de_elemento).toEqual(["pergunta", "chips"]);
    expect(lerPerfil(JSON.stringify({ receita: "inventada" }), base).receita).toBe(base.receita);
    expect(lerPerfil("não é json", base)).toEqual(base);
  });
  it("sem modelo ou com erro devolve o perfil por regras; o texto curto traz receita, ritmo, tipos, letra, CTA e o porquê", async () => {
    expect((await montarPerfil({ marca: marca(), virais: null, llm: null })).origem).toBe("regras");
    const erro: LLM = { nome: "x", gerar: async () => { throw new Error("falhou"); } };
    expect((await montarPerfil({ marca: marca(), virais: null, llm: erro })).origem).toBe("regras");
    const t = textoDoPerfil(base);
    expect(t).toMatch(/apoios e \d+ elementos por minuto/);
    expect(t).toMatch(/Por quê:/);
  });
});
