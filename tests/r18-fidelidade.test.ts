// Rodada 18, fidelidade aos fatos (Forja; decisão do Bruno, 07/10: o serviço não inventa nada, tudo vem do contexto da conta).
// A camada de código do portão: o que dá para conferir sem IA (fala entre aspas, nome próprio, número com a grandeza). O que
// ela acha vai ao juiz como ponto a conferir; ela nunca decide sozinha. Os exemplos são genéricos (outros nichos e outras
// frases), nunca a frase do caso que mostrou o buraco.
import { describe, expect, it } from "vitest";
import type { PostGerado } from "@/lib/types";
import { pontosParaConferir, textosDoPost } from "@/lib/qualidade/fidelidade";

const post = (o: Partial<PostGerado> & { lam?: string[] } = {}): PostGerado =>
  ({
    id: "p1",
    rede_principal: "instagram",
    formato: "carrossel",
    template: "capa-gancho",
    gancho: o.gancho ?? "Gancho qualquer",
    slides: (o.lam ?? ["Primeira lâmina", "Segunda lâmina"]).map((t, i) => ({ titulo: `Título ${i + 1}`, texto: t })),
    legendas: { instagram: o.legendas?.instagram ?? "Legenda simples." },
    hashtags: [],
    padrao_inspirador: "x",
    por_que: "",
    ...o,
  }) as unknown as PostGerado;

const FONTES = [
  "A Oficina Brasa conserta freios e suspensão em Campinas desde 2015.",
  "Na revisão de domingo, o dono disse: \"Pode deixar o carro aqui até terça\". A conta ficou em 1.200 reais de mão de obra.",
  "Em 2024 a oficina cresceu 35% em faturamento, segundo o dono.",
];

describe("textosDoPost: onde cada texto está", () => {
  it("lista gancho, lâminas (título e texto) e legenda, cada um com o seu lugar", () => {
    const t = textosDoPost(post({ gancho: "G", lam: ["a", "b"], legendas: { instagram: "L" } } as never));
    expect(t.map((x) => x.onde)).toEqual(["gancho", "lâmina 1", "lâmina 1", "lâmina 2", "lâmina 2", "legenda"]);
  });
});

describe("fala entre aspas", () => {
  it("fala de terceiro que não está nas fontes vira ponto a conferir, com o lugar", () => {
    const p = post({ lam: ["A cliente olhou o orçamento e disse: \"Não tenho esse dinheiro agora, volto depois do pagamento\"."] });
    const pontos = pontosParaConferir(p, FONTES).filter((x) => x.tipo === "fala");
    expect(pontos).toHaveLength(1);
    expect(pontos[0].onde).toBe("lâmina 1");
    expect(pontos[0].detalhe).toContain("Não tenho esse dinheiro agora");
  });

  it("fala que está nas fontes (com outra pontuação e caixa) não pede conferência", () => {
    const p = post({ lam: ["No domingo, o dono disse: “pode deixar o carro aqui até terça.”"] });
    expect(pontosParaConferir(p, FONTES).filter((x) => x.tipo === "fala")).toEqual([]);
  });

  it("palavra ou termo entre aspas (menos de 4 palavras) não é fala", () => {
    const p = post({ lam: ["O \"plano básico\" cobre só a revisão e a \"troca de óleo\"."] });
    expect(pontosParaConferir(p, FONTES).filter((x) => x.tipo === "fala")).toEqual([]);
  });

  it("aspas retas, curvas e francesas contam do mesmo jeito", () => {
    const frase = "Vamos resolver isso hoje mesmo sem custo nenhum";
    for (const [a, b] of [['"', '"'], ["“", "”"], ["«", "»"]]) {
      const p = post({ lam: [`O gerente falou ${a}${frase}${b} e foi embora.`] });
      expect(pontosParaConferir(p, FONTES).filter((x) => x.tipo === "fala")).toHaveLength(1);
    }
  });
});

describe("número com a grandeza", () => {
  it("o número que está nas fontes com outra grandeza vira ponto, com o trecho da fonte para o juiz comparar", () => {
    // 35% é crescimento de faturamento nas fontes; o post diz que é de clientes.
    const p = post({ lam: ["A oficina teve 35% de clientes novos em 2024."] });
    const pontos = pontosParaConferir(p, FONTES).filter((x) => x.tipo === "numero");
    expect(pontos).toHaveLength(1);
    expect(pontos[0].detalhe).toContain("35%");
    expect(pontos[0].fontes?.[0]).toContain("35% em faturamento");
  });

  it("o número com a mesma grandeza da fonte não pede conferência", () => {
    const p = post({ lam: ["Em 2024 a oficina cresceu 35% em faturamento."] });
    expect(pontosParaConferir(p, FONTES).filter((x) => x.tipo === "numero")).toEqual([]);
  });

  it("número no fim da frase: a grandeza que vem antes dele conta", () => {
    const igual = post({ lam: ["Em 2024 o faturamento da oficina cresceu 35%."] });
    expect(pontosParaConferir(igual, FONTES).filter((x) => x.tipo === "numero")).toEqual([]);
    const outra = post({ lam: ["Em 2024 a satisfação dos clientes da loja cresceu 35%."] });
    expect(pontosParaConferir(outra, FONTES).filter((x) => x.tipo === "numero")).toHaveLength(1);
  });

  it("número vizinho na fonte, com outra grandeza, não vale como grandeza em comum", () => {
    // Na fonte: 35% é faturamento e 20% é clientes novos. O post põe a grandeza dos clientes no 35%.
    const fontes = ["Em 2024 a oficina cresceu 35% em faturamento e 20% em clientes novos, segundo o dono."];
    const errado = post({ lam: ["Em 2024 os clientes novos da oficina cresceram 35%."] });
    expect(pontosParaConferir(errado, fontes).filter((x) => x.tipo === "numero")).toHaveLength(1);
    const certo = post({ lam: ["Em 2024 os clientes novos da oficina cresceram 20%."] });
    expect(pontosParaConferir(certo, fontes).filter((x) => x.tipo === "numero")).toEqual([]);
  });

  it("a mesma quantia em reais e em mil conta como o mesmo número", () => {
    const p = post({ lam: ["A mão de obra saiu por 1,2 mil reais."] });
    // 1.200 reais de mão de obra está nas fontes, com a mesma grandeza.
    expect(pontosParaConferir(p, FONTES).filter((x) => x.tipo === "numero")).toEqual([]);
  });

  it("número que não está nas fontes fica de fora (quem trata é o checar-numeros)", () => {
    const p = post({ lam: ["A oficina atendeu 410 carros."] });
    expect(pontosParaConferir(p, FONTES).filter((x) => x.tipo === "numero")).toEqual([]);
  });
});

describe("nome próprio", () => {
  const nomes = (p: PostGerado, conhecidos: string[] = []) => pontosParaConferir(p, FONTES, conhecidos).filter((x) => x.tipo === "nome").map((x) => x.detalhe);

  it("nome de empresa ou parceiro que as fontes não trazem vira ponto", () => {
    const p = post({ lam: ["Um cliente fechou o contrato com a Distribuidora Aurora depois da revisão."] });
    expect(nomes(p)).toEqual(["Distribuidora Aurora"]);
  });

  it("nome que está nas fontes não pede conferência", () => {
    const p = post({ lam: ["Na Oficina Brasa o freio é revisado em Campinas."] });
    expect(nomes(p)).toEqual([]);
  });

  it("a palavra que abre a frase não é nome, nem dia, mês ou rede social", () => {
    const p = post({ lam: ["Hoje a revisão fica pronta. Na sexta, avise pelo Instagram e pelo WhatsApp. Em Março tem mais."] });
    expect(nomes(p)).toEqual([]);
  });

  it("o nome da conta (marca e founder) passado como conhecido nunca é de terceiro", () => {
    const p = post({ lam: ["Quem toca a Vozel junto com a Marina é o time de atendimento."] });
    expect(nomes(p)).toEqual(["Vozel", "Marina"]);
    expect(nomes(p, ["Vozel", "Marina Lopes"])).toEqual([]);
  });

  it("dois nomes ligados por 'de' ou 'e' contam como um só", () => {
    const p = post({ lam: ["O contrato saiu com a Casa de Tintas Horizonte e a gerente seguiu."] });
    expect(nomes(p)).toEqual(["Casa de Tintas Horizonte"]);
  });
});

describe("sem fontes", () => {
  it("sem texto de fonte não há o que comparar: nada a conferir", () => {
    const p = post({ lam: ["A Distribuidora Aurora disse: \"Vamos fechar tudo hoje mesmo com você\"."] });
    expect(pontosParaConferir(p, [])).toEqual([]);
    expect(pontosParaConferir(p, [null, undefined, "  "])).toEqual([]);
  });
});

describe("repetição", () => {
  it("o mesmo ponto na capa, no texto e em cada legenda conta uma vez", () => {
    const fala = "Vamos resolver isso hoje mesmo sem custo nenhum";
    const p = post({ lam: [`O gerente falou "${fala}".`], legendas: { instagram: `O gerente falou "${fala}".`, linkedin: `O gerente falou "${fala}".` } as never });
    expect(pontosParaConferir(p, FONTES).filter((x) => x.tipo === "fala")).toHaveLength(1);
  });
});
