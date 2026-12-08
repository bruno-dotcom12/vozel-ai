// Rodada 18 (pedido-marcas-voz-forja.md): quatro marcas de voz que o motor ainda não pegava, em código, medidas contra o texto
// humano antes de valerem. Aqui, os detectores (src/lib/qualidade/marcas-voz-r18.ts): o que marcam e o uso natural que não podem
// marcar. Os exemplos são frases gerais, nunca a frase de uma nota. As taxas (humana e do motor) e a decisão de cada marca saem
// de scripts/r18-marcas-taxas.ts e estão em docs/rodada-18/marcas-voz.md.
import { describe, expect, it } from "vitest";
import { defesasDeObjecaoDe, doisPontosDeRevelacaoDe, gerundiosDeEnfeiteDe, papelTrocadoDe } from "@/lib/qualidade/marcas-voz-r18";

const textos = (...t: string[]) => t.map((texto, i) => ({ onde: `no slide ${i + 2}`, texto }));

describe("papel trocado: a mesma pessoa chamada por papéis diferentes", () => {
  it("marca a compradora que vira cliente, no mesmo texto ou em lâminas diferentes", () => {
    const a = papelTrocadoDe(textos("A compradora pediu a matrícula do imóvel.", "Dias depois, a cliente soube da penhora."));
    expect(a?.onde).toBe("no slide 3");
    expect(a?.trecho).toMatch(/compradora/);
    expect(a?.trecho).toMatch(/cliente/);
    expect(papelTrocadoDe(textos("A compradora pediu a matrícula. A cliente soube da penhora na mesma semana."))).not.toBeNull();
    expect(papelTrocadoDe(textos("O comprador assinou o contrato.", "O cliente nunca soube da dívida."))).not.toBeNull();
  });

  it("outros pares de papéis que são a mesma pessoa vista de ângulos diferentes: dona e proprietária, aluna e estudante", () => {
    expect(papelTrocadoDe(textos("A dona abriu a loja em março.", "A proprietária decidiu reduzir o estoque."))).not.toBeNull();
    expect(papelTrocadoDe(textos("A aluna chegou atrasada.", "A estudante perdeu a prova."))).not.toBeNull();
  });

  it("não marca duas pessoas de papéis diferentes (a corretora e a compradora), gêneros diferentes nem a mesma palavra repetida", () => {
    expect(papelTrocadoDe(textos("A corretora mandou o contrato.", "A compradora assinou."))).toBeNull();
    expect(papelTrocadoDe(textos("A compradora pediu a matrícula.", "O cliente soube da dívida."))).toBeNull();
    expect(papelTrocadoDe(textos("A cliente ligou na segunda.", "A cliente voltou na sexta."))).toBeNull();
  });

  it("só o papel dito com artigo definido no singular conta: 'uma cliente', 'as clientes' e a fala entre aspas ficam de fora", () => {
    expect(papelTrocadoDe(textos("Uma cliente me ligou.", "A compradora assinou."))).toBeNull();
    expect(papelTrocadoDe(textos("As clientes gostaram.", "A compradora assinou."))).toBeNull();
    expect(papelTrocadoDe(textos("A compradora assinou.", "Ela disse: \"a cliente sempre tem razão\"."))).toBeNull();
  });
});

describe("gerúndio de enfeite pendurado no fim da frase", () => {
  it("marca o gerúndio de efeito depois da vírgula, no fim da frase", () => {
    expect(gerundiosDeEnfeiteDe("O sistema avisa três dias antes, garantindo que ninguém esqueça a data.")).toHaveLength(1);
    expect(gerundiosDeEnfeiteDe("A equipe revisa o contrato, reforçando a confiança do comprador.")).toHaveLength(1);
    expect(gerundiosDeEnfeiteDe("Ela refez a conta, evidenciando o erro. Depois ligou, fortalecendo o vínculo.")).toHaveLength(2);
  });

  it("não marca gerúndio de ação narrada, sem vírgula, no começo da frase ou fora da lista dos de efeito", () => {
    expect(gerundiosDeEnfeiteDe("Ele saiu correndo, chorando.")).toEqual([]);
    expect(gerundiosDeEnfeiteDe("Estou garantindo a vaga dele hoje.")).toEqual([]);
    expect(gerundiosDeEnfeiteDe("Garantindo o prazo, ele fechou o negócio.")).toEqual([]);
    expect(gerundiosDeEnfeiteDe("Eu abri o forno, vendo a massa crescer.")).toEqual([]);
  });
});

describe("dois-pontos de revelação: 'O detalhe: ...'", () => {
  it("marca o substantivo de revelação com artigo, no começo da frase, seguido de dois-pontos", () => {
    expect(doisPontosDeRevelacaoDe("O detalhe: ninguém conferiu a matrícula.")).toHaveLength(1);
    expect(doisPontosDeRevelacaoDe("Ela mudou o horário. A verdade: o prazo já tinha vencido.")).toHaveLength(1);
    expect(doisPontosDeRevelacaoDe("Mas o segredo: ela guardou o recibo.")).toHaveLength(1);
    expect(doisPontosDeRevelacaoDe("Spoiler: deu certo.")).toHaveLength(1);
  });

  it("não marca rótulo, passo, horário, lista nem dois-pontos no meio da frase", () => {
    expect(doisPontosDeRevelacaoDe("Passo 1: abra o aplicativo.")).toEqual([]);
    expect(doisPontosDeRevelacaoDe("Resultado: 40% menos atraso.")).toEqual([]);
    expect(doisPontosDeRevelacaoDe("Saí às 8:30 e voltei às 18:00.")).toEqual([]);
    expect(doisPontosDeRevelacaoDe("Ela levou três coisas: o contrato, a certidão e o recibo.")).toEqual([]);
    expect(doisPontosDeRevelacaoDe("O contrato tem um detalhe que ninguém leu.")).toEqual([]);
  });
});

describe("defesa contra objeção que ninguém fez", () => {
  it("marca as formas de se defender de antemão, cada uma com o nome da forma", () => {
    const formas = (t: string) => defesasDeObjecaoDe(t).map((x) => x.forma);
    expect(formas("Não estou dizendo que o preço é ruim.")).toEqual(["nao-estou-dizendo"]);
    expect(formas("Isso não quer dizer que ela errou.")).toEqual(["nao-quer-dizer"]);
    expect(formas("Não me entenda mal. A conta fechou no azul.")).toEqual(["nao-entenda-mal"]);
    expect(formas("Você pode estar pensando que é caro.")).toEqual(["voce-pode-pensar"]);
    expect(formas("Antes que alguém pergunte: sim, tem garantia.")).toEqual(["antes-que-perguntem"]);
    expect(formas("Sei que você deve estar pensando: mais um aplicativo.")).toEqual(["sei-que-pensa"]);
  });

  it("não marca a negação comum, o que alguém realmente disse no passado nem a explicação do que a frase anterior significa", () => {
    expect(defesasDeObjecaoDe("Não estou em casa hoje.")).toEqual([]);
    expect(defesasDeObjecaoDe("Ele disse que não ia chegar cedo e não chegou.")).toEqual([]);
    expect(defesasDeObjecaoDe("Ela não quis dizer que desistia, só que ia demorar.")).toEqual([]);
    expect(defesasDeObjecaoDe("O prazo é de cinco dias úteis.")).toEqual([]);
  });
});
