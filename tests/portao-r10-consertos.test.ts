// Rodada 10, segunda volta (banca: 65% dos posts saíam com algo para revisar). O que dá para resolver sem o founder
// sai resolvido em código depois da reescrita: tweet que não coube vira carrossel (regra do Bruno), gancho longo fica
// com a primeira frase que cabe, chamada no meio sai do slide do meio.
import { describe, expect, it } from "vitest";
import type { PostGerado, Rede } from "@/lib/types";
import { consertarPost } from "@/lib/qualidade/portao-consertos";
import { portao } from "@/lib/qualidade/portao";

const LEGENDA = "Venda por indicação começa no atendimento.\n\n1. Atenda no mesmo dia.\n2. Anote quem indicou.\n3. Agradeça a indicação.";
const tweet = (texto: string, gancho = "Venda por indicação começa no atendimento"): PostGerado => ({
  id: "p1", rede_principal: "instagram", formato: "print-tweet", template: "print-x", gancho,
  slides: [{ titulo: "", texto }], legendas: { instagram: LEGENDA } as Record<Rede, string>, hashtags: [], padrao_inspirador: "", por_que: "",
  chamada_final: "Salve e confira na próxima venda.",
});
const LONGO = "Toda semana uma dona de loja me pergunta por que a indicação parou. Quase sempre a resposta está no atendimento depois da compra. Quem liga no dia seguinte vende de novo.";

describe("tweet que não cabe em 20 palavras vira carrossel de prints (Rodada 15: fio)", () => {
  it("o gancho na lâmina 1, uma frase do tweet por lâmina, a chamada no fim, tudo no print", () => {
    const p = consertarPost(tweet(LONGO), ["print-x-longo"]);
    expect(p.template).toBe("print-x");
    expect(p.formato).toBe("carrossel");
    expect(p.fio).toBe(true);
    expect(p.slides[0].texto).toBe("Venda por indicação começa no atendimento");
    expect(p.slides.slice(1, -1).map((s) => s.texto)).toEqual([
      "Toda semana uma dona de loja me pergunta por que a indicação parou.",
      "Quase sempre a resposta está no atendimento depois da compra.",
      "Quem liga no dia seguinte vende de novo.",
    ]);
    expect(p.slides.every((s) => s.titulo === "")).toBe(true);
    expect(p.slides.at(-1)?.texto).toBe("Salve e confira na próxima venda.");
    expect(portao(p, {}).map((r) => r.codigo)).not.toContain("print-x-longo");
    // O fio não é desfeito por outro conserto de tweet longo.
    expect(consertarPost(p, ["print-x-longo"])).toBe(p);
  });
});

describe("gancho longo", () => {
  it("fica com a primeira frase que cabe em 12 palavras, no gancho e na capa", () => {
    const p: PostGerado = { ...tweet("Curto e bom."), template: "capa-gancho", formato: "carrossel",
      gancho: "Venda por indicação começa no atendimento. Toda semana uma dona de loja me pergunta por que parou.",
      slides: [{ titulo: "Venda por indicação começa no atendimento. Toda semana uma dona de loja me pergunta por que parou.", texto: "" }, { titulo: "1. Ligue", texto: "No dia seguinte." }, { titulo: "2. Anote", texto: "Quem indicou." }, { titulo: "3. Agradeça", texto: "Sempre." }] };
    const c = consertarPost(p, ["gancho-longo"]);
    expect(c.gancho).toBe("Venda por indicação começa no atendimento.");
    expect(c.slides[0].titulo).toBe("Venda por indicação começa no atendimento.");
  });

  it("sem frase que caiba, não mexe", () => {
    const g = "Toda semana uma dona de loja do centro me pergunta por que a indicação parou de chegar";
    expect(consertarPost({ ...tweet("Curto."), gancho: g }, ["gancho-longo"]).gancho).toBe(g);
  });
});

describe("chamada no meio do carrossel", () => {
  it("a frase de chamada sai do slide do meio; o resto do slide fica", () => {
    const p: PostGerado = { ...tweet("x"), template: "capa-gancho", formato: "carrossel", gancho: "Três perguntas antes de assinar",
      slides: [{ titulo: "Três perguntas antes de assinar", texto: "" }, { titulo: "1. Quem paga a multa?", texto: "Peça por escrito. Comente MULTA que eu te mando o modelo." }, { titulo: "2. Qual é o prazo?", texto: "Anote a data." }, { titulo: "Salve", texto: "Para a próxima reunião." }] };
    const c = consertarPost(p, ["cta-no-meio"]);
    expect(c.slides[1].texto).toBe("Peça por escrito.");
    expect(portao(c, {}).map((r) => r.codigo)).not.toContain("cta-no-meio");
  });
});
