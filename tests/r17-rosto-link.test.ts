// Rodada 17, Frente C (Lente, fase 2b): a banca cega achou o link duas vezes na chamada final (no texto e na pílula).
// Regra geral na arte: a pílula leva o link e o texto não repete. Decisão do Bruno, 07/10.
import { describe, expect, it } from "vitest";
import type { CamadaTexto } from "@/lib/editor/cena";
import { cenaDoModelo } from "@/lib/editor/do-modelo";
import { DEMOS } from "@/lib/engine/demo";
import { semLinkRepetido } from "@/lib/render/link-da-acao";
import type { BrandProfile, PostGerado } from "@/lib/types";

describe("semLinkRepetido: o texto da chamada final não repete o link da pílula", () => {
  const acao = "appnoz.com.br";

  it("tira o link do fim da frase e a ligação que ficou pendurada", () => {
    expect(semLinkRepetido("Conheça a NOZ em appnoz.com.br", acao)).toBe("Conheça a NOZ");
    expect(semLinkRepetido("Conheça a NOZ no site appnoz.com.br.", acao)).toBe("Conheça a NOZ.");
  });

  it("sobrando só a instrução que apontava para o link, o texto some (a pílula já é a ação)", () => {
    expect(semLinkRepetido("Saiba mais pelo link: appnoz.com.br", acao)).toBe("");
    expect(semLinkRepetido("Acesse appnoz.com.br", acao)).toBe("");
  });

  it("texto que era só o link some", () => {
    expect(semLinkRepetido("appnoz.com.br", acao)).toBe("");
    expect(semLinkRepetido("  https://www.appnoz.com.br/ ", acao)).toBe("");
  });

  it("reconhece o link com protocolo, www, barra no fim e maiúsculas", () => {
    expect(semLinkRepetido("Acesse https://www.AppNoz.com.br/ hoje", acao)).toBe("Acesse hoje");
  });

  it("no meio da frase, só tira o link", () => {
    expect(semLinkRepetido("Veja appnoz.com.br e tire a dúvida", acao)).toBe("Veja e tire a dúvida");
  });

  it("frase sem o link fica como está, inclusive palavras parecidas com as ligações", () => {
    expect(semLinkRepetido("Fale com a NOZ.", acao)).toBe("Fale com a NOZ.");
    expect(semLinkRepetido("Não deixe para amanhã", acao)).toBe("Não deixe para amanhã");
  });

  it("serve para o arroba da pílula", () => {
    expect(semLinkRepetido("Siga @noz.app", "@noz.app")).toBe("Siga");
  });

  it("sem ação, nada muda", () => {
    expect(semLinkRepetido("Conheça a NOZ em appnoz.com.br", "")).toBe("Conheça a NOZ em appnoz.com.br");
  });
});

describe("o editor segue a mesma regra na chamada final", () => {
  const brand = { ...DEMOS[0].brand, dominio: "conciliai.com.br" } as BrandProfile;
  const slides = [{ titulo: "Todo dono adia esta conversa", texto: "E paga caro" }, { titulo: "O meio", texto: "Um fato" }, { titulo: "Quer ser ouvido de volta?", texto: "Conheça a NOZ em conciliai.com.br" }];

  it("o link fica só na pílula da chamada final", () => {
    const post = { ...DEMOS[0].posts[0], id: "p", gancho: slides[0].titulo, slides, template: "capa-gancho", formato: "carrossel" } as unknown as PostGerado;
    const cena = cenaDoModelo(post, brand, "capa-gancho", "feed");
    const textos = cena.laminas[2].camadas.filter((x): x is CamadaTexto => x.tipo === "texto").map((t) => t.texto);
    expect(textos.filter((t) => t.includes("conciliai.com.br"))).toHaveLength(1);
    expect(textos.some((t) => t.includes("Conheça a NOZ"))).toBe(true);
  });
});
