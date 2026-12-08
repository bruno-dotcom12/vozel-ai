import { describe, expect, it } from "vitest";
import { ESTILOS_ROSTO, MAX_ESTILOS_POR_PEDIDO, ROUPAS_ROSTO, estilosPara } from "@/lib/rosto/estilos";
import { ESTILO_VARIACAO, GUARDAS_ROSTO, NATURALIDADE_ROSTO, promptDoRosto, roupaDaVariante } from "@/lib/rosto/prompt";

// Rodada 10: o teste cego (docs/pesquisa/r10-rosto-provedores.md) deu variedade 2 de 5 no gpt-image-2: as 6 fotos com a
// mesma camisa clara, o mesmo sorriso e pele retocada; o Gemini pôs a maçã no notebook. O prompt varia roupa,
// expressão, enquadramento, luz e cenário de forma controlada e pede pele real, sem logo nem texto.
describe("estilos com variedade", () => {
  it("cada estilo tem expressão, enquadramento, luz e cenário próprios", () => {
    for (const campo of ["expressao", "enquadramento", "luz", "cenario"] as const) {
      expect(new Set(ESTILOS_ROSTO.map((e) => e[campo])).size, campo).toBe(ESTILOS_ROSTO.length);
    }
  });

  it("cobre sério, pensando, rindo de verdade e falando", () => {
    const expressoes = ESTILOS_ROSTO.map((e) => e.expressao).join(" | ");
    for (const re of [/serious/i, /thinking|thoughtful/i, /genuine laugh/i, /speaking|mid-sentence/i]) expect(expressoes).toMatch(re);
  });

  it("no máximo 2 estilos sorriem: o sorriso aberto em tudo era o defeito", () => {
    expect(ESTILOS_ROSTO.filter((e) => /smil/i.test(e.expressao)).length).toBeLessThanOrEqual(2);
  });

  it("cada estilo diz para que post serve, e há estilo para opinião, tutorial e capa", () => {
    for (const e of ESTILOS_ROSTO) expect(e.bomPara.length, e.id).toBeGreaterThan(0);
    for (const uso of ["opiniao", "tutorial", "capa"] as const) expect(estilosPara(uso).length, uso).toBeGreaterThanOrEqual(2);
    expect(estilosPara("opiniao").map((e) => e.id)).toContain("falando-camera");
  });

  it("nenhuma cena inventa fato: sem palco, prêmio, plateia, cliente, paciente, jaleco, antes e depois ou tela com conteúdo", () => {
    const proibido = /stage|award|audience|crowd|client|patient|customer|coat|scrubs|clinic|before|after|whiteboard with|screen showing|logo/i;
    for (const e of ESTILOS_ROSTO) expect(`${e.enquadramento} ${e.expressao} ${e.cenario} ${e.luz}`, e.id).not.toMatch(proibido);
  });

  it("até 3 estilos por pedido", () => {
    expect(MAX_ESTILOS_POR_PEDIDO).toBe(3);
  });
});

describe("prompt", () => {
  it("leva as guardas da Rodada 5 e a naturalidade em todo estilo e na variação", () => {
    for (const id of [...ESTILOS_ROSTO.map((e) => e.id), ESTILO_VARIACAO]) {
      const p = promptDoRosto(id)!;
      expect(p, id).toContain(GUARDAS_ROSTO);
      expect(p, id).toContain(NATURALIDADE_ROSTO);
    }
    expect(promptDoRosto("inventado")).toBeNull();
  });

  it("pele real, sem retoque, e sem copiar joia ou relógio das referências", () => {
    expect(NATURALIDADE_ROSTO).toMatch(/visible pores/i);
    expect(NATURALIDADE_ROSTO).toMatch(/no retouching/i);
    expect(NATURALIDADE_ROSTO).toMatch(/no beauty filter/i);
    expect(GUARDAS_ROSTO).toMatch(/do not copy jewelry/i);
  });

  it("objeto nenhum com marca: notebook, celular, caneca e roupa sem logo nem símbolo", () => {
    expect(GUARDAS_ROSTO).toMatch(/laptop/i);
    expect(GUARDAS_ROSTO).toMatch(/no fruit/i);
    expect(GUARDAS_ROSTO).toMatch(/No text, letters, numbers, logos or watermarks/);
  });

  it("a roupa varia pela variante e entra no prompt; nenhuma é a camisa clara de antes", () => {
    const roupas = Array.from({ length: ROUPAS_ROSTO.length }, (_, k) => roupaDaVariante(k));
    expect(new Set(roupas).size).toBe(ROUPAS_ROSTO.length);
    expect(roupaDaVariante(ROUPAS_ROSTO.length)).toBe(roupaDaVariante(0));
    expect(promptDoRosto("falando-camera", 2)).toContain(roupaDaVariante(2));
    expect(promptDoRosto("falando-camera", 2)).not.toBe(promptDoRosto("falando-camera", 3));
    for (const r of ROUPAS_ROSTO) expect(r).not.toMatch(/light (shirt|blouse)|white shirt/i);
  });

  it("o prompt nomeia expressão, enquadramento, luz e cenário do estilo", () => {
    const e = ESTILOS_ROSTO.find((x) => x.id === "pensando")!;
    const p = promptDoRosto("pensando", 0)!;
    for (const parte of [e.expressao, e.enquadramento, e.luz, e.cenario]) expect(p).toContain(parte);
  });
});
