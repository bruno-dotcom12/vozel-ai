// Rodada 15B (revisão da Prisma, item 10): as medidas comuns do portão e do avaliador (src/lib/qualidade/medidas.ts).
import { describe, expect, it } from "vitest";
import {
  batidasDe,
  chamadaDoPost,
  falaComGenteDeFora,
  ganchoDaCapa,
  palavraRepetida,
  palavrasDe,
  provaSoNaLegenda,
  regionaisNoTexto,
  temConcretoNoInicio,
} from "@/lib/qualidade/medidas";
import type { PostGerado, SlidePost } from "@/lib/types";

const post = (slides: SlidePost[], legenda = "", x: Partial<PostGerado> = {}): PostGerado => ({
  id: "t",
  rede_principal: "instagram",
  formato: "carrossel",
  template: "capa-gancho",
  gancho: slides[0]?.titulo ?? "",
  slides,
  legendas: { instagram: legenda } as PostGerado["legendas"],
  hashtags: [],
  padrao_inspirador: "",
  por_que: "",
  ...x,
});

describe("gancho da capa: o que aparece na primeira tela", () => {
  it("carrossel: o título da capa", () => {
    const p = post([{ titulo: "Você tá esperando ficar pior?", texto: "" }, { titulo: "Meio", texto: "" }], "", { gancho: "Você tá esperando ficar pior para cuidar de você?" });
    expect(ganchoDaCapa(p)).toBe("Você tá esperando ficar pior?");
  });

  it("carrossel com a segunda batida no subtítulo da capa: as duas batidas", () => {
    const p = post([{ titulo: "Ele mordeu no terceiro dia", texto: "Hoje é o mascote da creche" }, { titulo: "Meio", texto: "" }], "", {
      gancho: "Ele mordeu no terceiro dia\nHoje é o mascote da creche",
    });
    expect(ganchoDaCapa(p)).toBe("Ele mordeu no terceiro dia\nHoje é o mascote da creche");
  });

  it("subtítulo que não é parte do gancho fica de fora", () => {
    const p = post([{ titulo: "Em 2018 eu vi uma mulher chorar", texto: "Era numa tarde, na academia." }, { titulo: "Meio", texto: "" }]);
    expect(ganchoDaCapa(p)).toBe("Em 2018 eu vi uma mulher chorar");
  });

  it("print e fio: o primeiro tweet (a lâmina inteira)", () => {
    const p = post([{ titulo: "", texto: "Sua planilha funcionava\nAté você ter vinte clientes" }], "", { formato: "print-tweet", template: "print-x", gancho: "outra coisa" });
    expect(ganchoDaCapa(p)).toBe("Sua planilha funcionava\nAté você ter vinte clientes");
  });

  it("roteiro: a primeira fala", () => {
    const p = post([{ titulo: "Texto da tela", texto: "Você confia no seu sistema?" }], "", { padrao_inspirador: "roteiro-de-video", gancho: "Você confia no seu sistema?" });
    expect(ganchoDaCapa(p)).toBe("Você confia no seu sistema?");
  });

  it("sem título: o campo gancho", () => {
    expect(ganchoDaCapa(post([{ titulo: "", texto: "" }], "", { gancho: "Calma antes do pix" }))).toBe("Calma antes do pix");
  });
});

describe("palavras, batidas, repetição e concreto", () => {
  it("palavras sem pontuação; R$ e número contam", () => {
    expect(palavrasDe("Pagou R$ 300? Calma — antes do pix.")).toHaveLength(7);
  });

  it("batidas: linhas, ou frases numa linha só (abreviação não corta)", () => {
    expect(batidasDe("Ele mordeu\nHoje é o mascote")).toBe(2);
    expect(batidasDe("Ele mordeu. Ficou. Hoje é o mascote.")).toBe(3);
    expect(batidasDe("A Dra. Ana atende hoje")).toBe(1);
  });

  it("palavra repetida: conteúdo de 3 letras ou mais, sem verbo de ligação e sem número", () => {
    expect(palavraRepetida("A Solange perdia dinheiro e não sabia onde perdia")).toBe("perdia");
    expect(palavraRepetida("Ele tem casa e tem carro")).toBeNull();
    expect(palavraRepetida("3 sócios e 3 lojas")).toBeNull();
    expect(palavraRepetida("Pão quente, pão frio")).toBe("pao");
  });

  it("concreto nas 7 primeiras", () => {
    expect(temConcretoNoInicio("Achou um apê barato direto com o dono?")).toBe(true);
    expect(temConcretoNoInicio("Você sabe quem olhou o seu resultado essa semana?")).toBe(false);
    // A 2ª batida começa em maiúscula depois de uma quebra de linha: não é nome próprio.
    expect(temConcretoNoInicio("O que importa\nNinguém sabe", "O que importa\nNinguém sabe")).toBe(false);
  });
});

describe("prova só na legenda", () => {
  it("nenhum dado da legenda aparece numa lâmina: escondida", () => {
    const p = post([{ titulo: "Capa", texto: "" }, { titulo: "Meio", texto: "A conta baixou." }], "A conta caiu 40% em 3 meses.");
    expect(provaSoNaLegenda(p)).toEqual({ escondida: true, numeros: ["40%", "3 meses"] });
  });

  it("um dado da legenda numa lâmina basta (o mais forte pode estar ali)", () => {
    const p = post([{ titulo: "Capa", texto: "" }, { titulo: "Meio", texto: "A conta caiu 40%." }], "A conta caiu 40% em 3 meses, com 12 clientes.");
    expect(provaSoNaLegenda(p).escondida).toBe(false);
  });

  it("ano, hashtag e número pequeno sem unidade não são prova", () => {
    const p = post([{ titulo: "Capa", texto: "" }, { titulo: "Meio", texto: "Texto." }], "Desde 2019 são 3 passos. #top10");
    expect(provaSoNaLegenda(p)).toEqual({ escondida: false, numeros: [] });
  });
});

describe("regionalismo e chamada para gente de fora", () => {
  it("fala regional de verdade, sem pegar palavra comum", () => {
    expect(regionaisNoTexto("Bah, o teu mate")).toEqual(["bah", "teu"]);
    expect(regionaisNoTexto("A pia da cozinha, se você visse, tu sabe")).toEqual([]);
  });

  it("gente de fora: lista fechada de regiões, só na chamada", () => {
    expect(falaComGenteDeFora("Manda para quem procura erva boa fora do Sul.")).toBe(true);
    expect(falaComGenteDeFora("A gente atende fora do horário.")).toBe(false);
    const p = post(
      [{ titulo: "Capa", texto: "" }, { titulo: "Fim", texto: "Manda para quem mora fora do Sul." }],
      "Atendemos fora do horário comercial.\n\nSalva este post.\n\n#mate",
    );
    expect(chamadaDoPost(p)).toContain("fora do Sul");
    expect(chamadaDoPost(p)).not.toContain("#mate");
  });
});
