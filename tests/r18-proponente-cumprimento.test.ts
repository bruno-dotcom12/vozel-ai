// Rodada 18, Fase 2 (Forja): o proponente e a falha de cumprimento. A medição da Prisma (docs/rodada-18/medicao-cumprimento.md)
// mostrou que, nos 19 defeitos de regra que já valia, a pergunta certa não é "falta portão?", e sim "o item tem caminho de
// conserto?": 11 têm caminho e ele não conserta, 6 não têm, 2 não são vistos. Quando a resposta do proponente é "falha de
// cumprimento", ele passa a dizer qual item já cobria, se esse item tem caminho de conserto (o código confere, não o modelo) e,
// se não tem, a pedir o caminho (gatilho ou portão) em vez de calar.
import { describe, expect, it } from "vitest";
import type { LLM } from "@/lib/llm";
import type { Nota } from "@/lib/regras-motor/contrato";
import type { ItemDoCatalogo } from "@/lib/regras-motor/catalogo";
import { catalogoDoMotor } from "@/lib/regras-motor/catalogo";
import { prefixoDoCatalogo, proporParaNota, SISTEMA_PROPONENTE } from "@/lib/regras-motor/proponente";
import { temCaminhoDeConserto } from "@/lib/regras-motor/caminho-de-conserto";

const nota: Nota = {
  id: "r18-teste-1",
  post_id: "r18-aaaaaaaaaa",
  vaga: 1,
  nicho: "pets",
  formato: "carrossel",
  balde: "jogaria",
  nota: 3,
  frase: "As frases não se ligam, a pessoa não entende a história.",
  laminas: [],
  referencia_design: false,
};
const catalogo: ItemDoCatalogo[] = [
  { id: "REGRA_DA_FLUIDEZ", tipo: "regua", texto: "cada lâmina continua a anterior, como numa conversa, retomando quem age." },
  { id: "K4", tipo: "pergunta", texto: "[historia] Lida em voz alta, cada lâmina continua a anterior, sem salto?" },
  { id: "K3", tipo: "pergunta", texto: "[compartilhavel] O post diz a dor por dentro?" },
  { id: "G2", tipo: "pergunta", texto: "[gancho] A primeira tela cria tensão ou provoca, em vez de ser título, slogan, clichê ou abstração?" },
  { id: "titulo-cortado", tipo: "portao", texto: "Título que termina em conjunção, preposição ou artigo." },
  { id: "sujeito-abstrato", tipo: "portao", texto: "A coisa abstrata fazendo ação de gente." },
];
const entrada = { nota, amostra: "data/qualidade/r18/amostra", post: null, catalogo };

function falso(respostas: string[]) {
  let i = 0;
  const llm = { nome: "falso", gerar: async () => "", gerarComPrefixo: async () => respostas[Math.min(i++, respostas.length - 1)] } as unknown as LLM;
  return { llm };
}
const semRegra = (falha: unknown, sem_regra_porque: string | null = null) => JSON.stringify({ propostas: [], sem_regra_porque, falha_de_cumprimento: falha });

describe("o catálogo diz quais itens têm caminho de conserto (a cirurgia ou a reescrita agem sobre eles)", () => {
  it("tem caminho o que a cirurgia de hoje ataca (U7, H11, K4, K5, os portões com citação e os 12 códigos); gancho (G2, G6, V3 e os códigos de gancho), régua e o que só mede não", () => {
    for (const id of ["U7", "H11", "K4", "K5", "K1", "K2", "V1", "V5", "H12", "voz_ia", "texto_confuso", "humor_contra_cliente", "causa-longa", "chamada-folheto", "direct-solto", "termo-sem-explicacao", "eu-na-frente", "titulo-cortado"]) expect(temCaminhoDeConserto(id), id).toBe(true);
    for (const id of ["G2", "G6", "V3", "gancho-abre-pelo-nome", "gancho-abstrato", "aponta-pro-nada", "K3", "C1", "REGRA_DA_FLUIDEZ", "sujeito-abstrato", "caso-sem-origem", "RM-1234abcd"]) expect(temCaminhoDeConserto(id), id).toBe(false);
  });

  it("o prefixo marca cada pergunta e cada portão; régua e o resto ficam como antes", () => {
    const prefixo = prefixoDoCatalogo(catalogo);
    expect(prefixo).toMatch(/\[pergunta\] K4: .*\[com caminho de conserto\]$/m);
    expect(prefixo).toMatch(/\[pergunta\] K3: .*\[sem caminho de conserto\]$/m);
    expect(prefixo).toMatch(/\[portao\] titulo-cortado: .*\[com caminho de conserto\]$/m);
    expect(prefixo).toMatch(/\[portao\] sujeito-abstrato: .*\[sem caminho de conserto\]$/m);
    expect(prefixo).toContain("[regua] REGRA_DA_FLUIDEZ: cada lâmina continua a anterior, como numa conversa, retomando quem age.\n");
    expect(prefixo).not.toMatch(/\[regua\] .*caminho de conserto/);
  });

  it("o catálogo de hoje marca as perguntas H11 e K3 de acordo", () => {
    const hoje = prefixoDoCatalogo(catalogoDoMotor());
    expect(hoje).toMatch(/\[pergunta\] H11: .*\[com caminho de conserto\]$/m);
    expect(hoje).toMatch(/\[pergunta\] K3: .*\[sem caminho de conserto\]$/m);
  });
});

describe("o prompt do proponente trata a falha de cumprimento", () => {
  it("manda perguntar se o item tem caminho de conserto, e pedir o caminho quando não tem, em vez de calar", () => {
    expect(SISTEMA_PROPONENTE).toContain("falha_de_cumprimento");
    expect(SISTEMA_PROPONENTE).toMatch(/caminho de conserto/);
    expect(SISTEMA_PROPONENTE).toMatch(/gatilho|portão em código/);
    // As frases de antes continuam (tests/r17-regras-proponente.test.ts).
    expect(SISTEMA_PROPONENTE).toMatch(/a falha é de cumprimento, não de regra/i);
  });
});

describe("proporParaNota: a falha de cumprimento", () => {
  it("o item tem caminho de conserto e o post errou mesmo assim: o proponente diz isso, sem regra nova (o código confere o caminho)", async () => {
    const { llm } = falso([semRegra({ item: "K4", caminho: "nao_tem", pedido: "a cirurgia devia ter religado a lâmina" })]);
    const r = await proporParaNota(entrada, { llm });
    expect(r.propostas).toEqual([]);
    expect(r.falha_de_cumprimento).toEqual({ item: "K4", caminho: "tem", pedido: "a cirurgia devia ter religado a lâmina" });
    expect(r.sem_regra_porque).toMatch(/K4/);
    expect(r.sem_regra_porque).toMatch(/tem caminho de conserto/);
    expect(r.sem_regra_porque).toMatch(/a cirurgia devia ter religado a lâmina/);
  });

  it("o item não tem caminho: o proponente pede o caminho (gatilho ou portão) em vez de calar, e o motivo traz o pedido", async () => {
    const { llm } = falso([semRegra({ item: "sujeito-abstrato", caminho: "tem", pedido: "ligar a lâmina com a anterior pelo sujeito: o conserto reescreve a lâmina com o sujeito abstrato" })]);
    const r = await proporParaNota(entrada, { llm });
    expect(r.falha_de_cumprimento?.caminho).toBe("nao_tem");
    expect(r.falha_de_cumprimento?.pedido).toMatch(/reescreve a lâmina com o sujeito abstrato/);
    expect(r.sem_regra_porque).toMatch(/não tem caminho de conserto/);
    expect(r.sem_regra_porque).toMatch(/pedido/i);
  });

  it("o gancho (G2) não tem caminho de conserto na cirurgia de hoje: o proponente pede o caminho, e o código marca 'nao_tem' mesmo que o modelo diga que tem", async () => {
    const { llm } = falso([semRegra({ item: "G2", caminho: "tem", pedido: "a cirurgia devia reescrever a capa quando a primeira tela não provoca" })]);
    const r = await proporParaNota(entrada, { llm });
    expect(r.falha_de_cumprimento).toEqual({ item: "G2", caminho: "nao_tem", pedido: "a cirurgia devia reescrever a capa quando a primeira tela não provoca" });
    expect(r.sem_regra_porque).toMatch(/não tem caminho de conserto/);
  });

  it("sem pedido do modelo, o código escreve o pedido do caminho que falta", async () => {
    const { llm } = falso([semRegra({ item: "REGRA_DA_FLUIDEZ", caminho: "nao_tem" })]);
    const r = await proporParaNota(entrada, { llm });
    expect(r.falha_de_cumprimento?.caminho).toBe("nao_tem");
    expect(r.falha_de_cumprimento?.pedido).toMatch(/gatilho|portão/);
    expect(r.falha_de_cumprimento?.pedido).toContain("REGRA_DA_FLUIDEZ");
  });

  it("o item que não está no catálogo não vale: fica o motivo do modelo, sem estrutura inventada", async () => {
    const { llm } = falso([semRegra({ item: "ITEM_QUE_NAO_EXISTE", caminho: "nao_tem", pedido: "x" }, "Coberto por outra coisa.")]);
    const r = await proporParaNota(entrada, { llm });
    expect(r.falha_de_cumprimento).toBeNull();
    expect(r.sem_regra_porque).toBe("Coberto por outra coisa.");
  });

  it("sem falha de cumprimento, o resultado é o de antes (campo nulo)", async () => {
    const { llm } = falso([JSON.stringify({ propostas: [], sem_regra_porque: "Elogio sem dizer o quê." })]);
    const r = await proporParaNota(entrada, { llm });
    expect(r.falha_de_cumprimento).toBeNull();
    expect(r.sem_regra_porque).toBe("Elogio sem dizer o quê.");
  });

  it("a falha de cumprimento com uma proposta junto: as duas ficam (a proposta passa pela trava como sempre)", async () => {
    const proposta = { principio: "Cada lâmina do post precisa continuar a anterior, retomando quem age, para quem lê nunca ter de adivinhar de quem a frase fala.", por_que: "A nota diz que as frases não se ligam.", alcance: { etapas: ["escritor"], formatos: [] }, pergunta: null, portao_em_codigo: null, ja_coberto_por: [] };
    const { llm } = falso([JSON.stringify({ propostas: [proposta], sem_regra_porque: null, falha_de_cumprimento: { item: "K4", caminho: "tem", pedido: "religar" } })]);
    const r = await proporParaNota(entrada, { llm });
    expect(r.propostas).toHaveLength(1);
    expect(r.falha_de_cumprimento?.item).toBe("K4");
  });
});
