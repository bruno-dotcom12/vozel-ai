import { describe, expect, it } from "vitest";
import { errosDeFidelidade, lerExtracao, SISTEMA_EXTRATOR } from "@/lib/memoria/extrator";
import { classeDeReserva, pedeEmprego, SISTEMA_CLASSIFICAR } from "@/lib/respostas/classificar";

// Correções da R9 depois das conferências da Prisma (fim de docs/pesquisa/teste-modelo-extrator-memoria.md e
// teste-modelo-classificar-mensagem.md). Sem IA.

describe("donoTrocado: só a resposta, e ano não é resultado", () => {
  const pergunta = "Pergunta: Conte uma história real de um cliente ou do seu negócio.";
  const resposta = "Em 2016 eu abri a confeitaria na garagem de casa. No primeiro Natal, o forno quebrou na véspera e eu entreguei 40 encomendas usando o forno da vizinha. Hoje tenho loja própria.";
  const fonte = `${pergunta}\nResposta do founder: ${resposta}`;

  it("a história que começa com um ano depois da pergunta sobre cliente não sai", () => {
    const texto = "Em 2016 abri a confeitaria na garagem. No primeiro Natal, o forno quebrou na véspera e entreguei 40 encomendas com o forno da vizinha. Hoje tenho loja própria.";
    expect(errosDeFidelidade(texto, resposta, fonte)).toEqual([]);
    const r = lerExtracao({ itens: [{ tipo: "historia", perfil: "founder", texto, texto_original: resposta }] }, fonte, { fonte: "onboarding" });
    expect(r.itens).toHaveLength(1);
    expect(r.descartados).toBe(0);
  });

  it("o resultado dos clientes dito na resposta continua protegido", () => {
    const f = `${pergunta}\nResposta do founder: Nos clientes, o fechamento do mês cai de 12 dias para 3.`;
    expect(errosDeFidelidade("Reduzi o fechamento de 12 dias para 3.", "Nos clientes, o fechamento do mês cai de 12 dias para 3.", f))
      .toEqual([expect.stringContaining("clientes")]);
  });

  it("ano perto de 'cliente' na resposta também não vira resultado", () => {
    const f = "Em 2019 o meu primeiro cliente grande assinou com a gente.";
    expect(errosDeFidelidade("Em 2019 assinei o primeiro contrato grande.", f, f).filter((e) => e.includes("clientes"))).toEqual([]);
  });
});

describe("pedido da memória: o founder não vira 'ele' ou 'ela'", () => {
  it("fala de si na primeira pessoa fica na primeira pessoa", () => {
    expect(SISTEMA_EXTRATOR).toMatch(/nunca use "ele" ou "ela" para o próprio founder/);
    expect(SISTEMA_EXTRATOR).toMatch(/Nunca troque essa pessoa por "eu"/);
  });
});

describe("classificação: intenção de começar e pedido de emprego", () => {
  it("o pedido trata intenção de começar como possível cliente e emprego como outro", () => {
    expect(SISTEMA_CLASSIFICAR).toMatch(/quem mostra que quer começar com o founder/);
    expect(SISTEMA_CLASSIFICAR).toMatch(/Quem pede emprego ou estágio é "outro", nunca possível cliente/);
  });

  it("os exemplos do pedido não são as mensagens das conferências", () => {
    for (const t of [/dezembro/i, /casos? dif[ií]ce/i, /calores/i, /contratando fisio/i, /anticoncepcional/i, /hormonal/i, /exagero/i, /s[oó]cio\?/i, /moda\?/i])
      expect(SISTEMA_CLASSIFICAR, String(t)).not.toMatch(t);
  });

  it("na reserva sem modelo, pedido de emprego com 'vaga' é outro; vaga de atendimento é cliente", () => {
    expect(pedeEmprego("Oi! Tem vaga de estágio para recém formada?")).toBe(true);
    expect(classeDeReserva({ texto: "Tem vaga de estágio para recém formada?" }).classe).toBe("outro");
    expect(classeDeReserva({ texto: "Aceitam currículo? Tem vagas?" }).classe).toBe("outro");
    expect(classeDeReserva({ texto: "Tem vaga para quinta à tarde?" }).classe).toBe("possivel_cliente");
  });
});
