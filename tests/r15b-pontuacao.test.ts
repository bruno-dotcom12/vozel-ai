import { describe, expect, it } from "vitest";
import type { PostGerado } from "@/lib/types";
import { pontuarGancho, pontuarLamina, pontuarLegenda, pontuarPost, pontuarTitulo, semExclamacao, semTravessao } from "@/lib/motor/pontuacao";

describe("pontuação da lâmina: frase por linha, só a última com ponto", () => {
  it("uma frase só fica com o ponto", () => {
    expect(pontuarLamina("Hoje é o mascote da creche.")).toBe("Hoje é o mascote da creche.");
  });

  it("última frase sem ponto ganha o ponto", () => {
    expect(pontuarLamina("Hoje é o mascote da creche")).toBe("Hoje é o mascote da creche.");
  });

  it("várias frases: uma por linha, sem ponto, a última com ponto", () => {
    expect(pontuarLamina("O Thor é um labrador e mordeu de leve outro cachorro. A vontade de todo mundo era tirá-lo do grupo. Eu olhei antes."))
      .toBe("O Thor é um labrador e mordeu de leve outro cachorro\nA vontade de todo mundo era tirá-lo do grupo\nEu olhei antes.");
  });

  it("pergunta mantém o ponto de interrogação em qualquer linha", () => {
    expect(pontuarLamina("Você confia no número do sistema? Eu não confiaria."))
      .toBe("Você confia no número do sistema?\nEu não confiaria.");
    expect(pontuarLamina("Eu vi isso. Qual foi a coisa mais estranha que ele fez?")).toBe("Eu vi isso\nQual foi a coisa mais estranha que ele fez?");
  });

  it("não quebra em número decimal, R$, abreviação nem reticências", () => {
    expect(pontuarLamina("A taxa caiu de 3,5% para 2.9% com a Dra. Ana. O caixa fechou em R$ 1.500,00 no mês."))
      .toBe("A taxa caiu de 3,5% para 2.9% com a Dra. Ana\nO caixa fechou em R$ 1.500,00 no mês.");
    expect(pontuarLamina("Ele esperou... e nada. Depois ligou.")).toBe("Ele esperou... e nada\nDepois ligou.");
    expect(pontuarLamina("Visite www.site.com.br hoje. Vale a pena.")).toBe("Visite www.site.com.br hoje\nVale a pena.");
  });

  it("fala entre aspas fica inteira, com a exclamação dela", () => {
    expect(pontuarLamina('Ela gritou: "Achei o erro!" Depois sentou.')).toBe('Ela gritou: "Achei o erro!"\nDepois sentou.');
    // Revisão da Prisma: o ponto de dentro da fala entre aspas fica (é da fala, não da lâmina).
    expect(pontuarLamina("Ele disse “vou fechar.” E fechou.")).toBe("Ele disse “vou fechar.”\nE fechou.");
  });

  it("exclamação fora de fala vira ponto (e some fora da última linha)", () => {
    expect(pontuarLamina("Que dia! Ninguém esperava!")).toBe("Que dia\nNinguém esperava.");
    expect(pontuarLamina("Sério?! Foi assim.")).toBe("Sério?\nFoi assim.");
  });

  it("linhas que já existem ficam; lista não ganha ponto no fim", () => {
    expect(pontuarLamina("Primeiro passo.\nSegundo passo.")).toBe("Primeiro passo\nSegundo passo.");
    expect(pontuarLamina("✓ RG\n✓ CPF\n✓ Matrícula do imóvel")).toBe("✓ RG\n✓ CPF\n✓ Matrícula do imóvel");
    expect(pontuarLamina("1. Confira o RG. Depois o CPF.\n2. Peça a matrícula")).toBe("1. Confira o RG\nDepois o CPF\n2. Peça a matrícula");
  });

  it("texto vazio fica vazio", () => {
    expect(pontuarLamina("")).toBe("");
    expect(pontuarLamina("   ")).toBe("");
  });
});

describe("título e gancho", () => {
  it("título de uma frase não leva ponto", () => {
    expect(pontuarTitulo("Ele mordeu no terceiro dia.")).toBe("Ele mordeu no terceiro dia");
    expect(pontuarTitulo("Todo mundo achou que ele era bravo")).toBe("Todo mundo achou que ele era bravo");
    expect(pontuarTitulo("Quem paga a conta?")).toBe("Quem paga a conta?");
  });

  it("gancho em duas batidas: quebra de linha, sem ponto", () => {
    expect(pontuarGancho("Ele mordeu no terceiro dia. Hoje é o mascote da creche.")).toBe("Ele mordeu no terceiro dia\nHoje é o mascote da creche");
    expect(pontuarGancho("Achou um apê barato direto com o dono? Calma antes do pix.")).toBe("Achou um apê barato direto com o dono?\nCalma antes do pix");
    expect(pontuarGancho("Sua planilha funcionava\nAté você ter vinte clientes.")).toBe("Sua planilha funcionava\nAté você ter vinte clientes");
  });

  it("gancho de uma frase só perde o ponto e a exclamação", () => {
    expect(pontuarGancho("Em 2018 eu vi uma mulher chorar por causa de uma cadeira!")).toBe("Em 2018 eu vi uma mulher chorar por causa de uma cadeira");
  });
});

describe("travessão e exclamação", () => {
  it("travessão vira vírgula entre palavras e some no começo da fala", () => {
    expect(semTravessao("Ela parou — e pensou")).toBe("Ela parou, e pensou");
    expect(semTravessao("— Vou fechar, disse ela")).toBe("Vou fechar, disse ela");
    expect(semTravessao("De 2019–2020 cresceu")).toBe("De 2019 a 2020 cresceu");
    expect(semTravessao("Fim —")).toBe("Fim");
  });

  it("exclamação some fora das aspas e fica dentro delas", () => {
    expect(semExclamacao("Que dia! Ela disse \"Nossa!\" e riu!")).toBe("Que dia. Ela disse \"Nossa!\" e riu.");
    expect(semExclamacao("Sério?! Foi!!!")).toBe("Sério? Foi.");
  });
});

describe("legenda: fala corrida, sem picotar", () => {
  it("tira exclamação e travessão, mantém parágrafos e frases na mesma linha", () => {
    const legenda = "Ele mordeu no terceiro dia. Hoje é o mascote!\n\nO Thor chegou — e mordeu. Eu olhei.\n\n#pets #creche";
    expect(pontuarLegenda(legenda)).toBe("Ele mordeu no terceiro dia. Hoje é o mascote.\n\nO Thor chegou, e mordeu. Eu olhei.\n\n#pets #creche");
  });
});

describe("o post inteiro", () => {
  const post = {
    id: "p1",
    formato: "carrossel",
    rede_principal: "instagram",
    gancho: "Ele mordeu no terceiro dia. Hoje é o mascote da creche!",
    slides: [
      { titulo: "Ele mordeu no terceiro dia.", texto: "Hoje é o mascote da creche." },
      { titulo: "Todo mundo achou que ele era bravo.", texto: "O Thor é um labrador. A vontade de todo mundo era tirá-lo do grupo", visual: { tipo: "grifo", trecho: "tirá-lo do grupo" } },
      { titulo: "O que mudou", texto: "", visual: { tipo: "checklist", itens: ["Grupo menor!", "Pausa — antes do meio-dia"] } },
    ],
    legendas: { instagram: "Ele mordeu no terceiro dia. Hoje é o mascote da creche!\n\nManda para quem tem cachorro — de verdade." },
    chamada_final: "Manda para quem tem cachorro!",
  } as unknown as PostGerado;

  const r = pontuarPost(post);

  it("gancho e capa sem ponto, em duas batidas", () => {
    expect(r.gancho).toBe("Ele mordeu no terceiro dia\nHoje é o mascote da creche");
    expect(r.slides[0]).toMatchObject({ titulo: "Ele mordeu no terceiro dia", texto: "Hoje é o mascote da creche" });
  });

  it("lâminas: título sem ponto, texto frase por linha", () => {
    expect(r.slides[1].titulo).toBe("Todo mundo achou que ele era bravo");
    expect(r.slides[1].texto).toBe("O Thor é um labrador\nA vontade de todo mundo era tirá-lo do grupo.");
    expect(r.slides[1].visual).toEqual({ tipo: "grifo", trecho: "tirá-lo do grupo" });
    expect(r.slides[2].texto).toBe("");
    expect(r.slides[2].visual).toEqual({ tipo: "checklist", itens: ["Grupo menor", "Pausa, antes do meio-dia"] });
  });

  it("legenda e chamada sem exclamação nem travessão", () => {
    expect(r.legendas.instagram).toBe("Ele mordeu no terceiro dia. Hoje é o mascote da creche.\n\nManda para quem tem cachorro, de verdade.");
    expect(r.chamada_final).toBe("Manda para quem tem cachorro.");
  });

  it("não mexe no post original e é idempotente", () => {
    expect(post.gancho).toBe("Ele mordeu no terceiro dia. Hoje é o mascote da creche!");
    expect(pontuarPost(r)).toEqual(r);
  });
});

describe("consertos da revisão da Prisma", () => {
  it("'pé' e sigla de empresa no fim da frase não prendem a frase seguinte", () => {
    expect(pontuarLamina("Fiquei de pé. Ninguém viu.")).toBe("Fiquei de pé\nNinguém viu.");
    expect(pontuarLamina("Virei Ltda. Agora pago menos imposto.")).toBe("Virei Ltda\nAgora pago menos imposto.");
    expect(pontuarLamina("A Dra. Ana atendeu no sábado. Foi rápido.")).toBe("A Dra. Ana atendeu no sábado\nFoi rápido.");
  });

  it("aspa reta depois de número é polegada, não fala", () => {
    expect(pontuarLamina('Comprei uma TV de 32" na promoção! Valeu a pena.')).toBe('Comprei uma TV de 32" na promoção\nValeu a pena.');
  });

  it("@, # e endereço no fim não ganham ponto", () => {
    expect(pontuarLamina("Siga @vozel.ai")).toBe("Siga @vozel.ai");
    expect(pontuarLamina("Tudo no site vozel.ai")).toBe("Tudo no site vozel.ai");
    expect(pontuarLamina("Veja https://vozel.ai/planos")).toBe("Veja https://vozel.ai/planos");
    expect(pontuarLamina("Use a tag #fiquedepe")).toBe("Use a tag #fiquedepe");
  });

  it("frase que começa com emoji também separa", () => {
    expect(pontuarLamina("Pronto. 👉 Agora é com você.")).toBe("Pronto\n👉 Agora é com você.");
  });
});
