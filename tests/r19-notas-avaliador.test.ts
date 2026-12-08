// Rodada 19, Onda 5 (Forja, T2 e T5): o avaliador de ganchos lê as fontes e responde duas perguntas a mais (entende de primeira? afirma além das
// fontes?); o avaliador do post ganha a pergunta "o post entrega o que o gancho promete?"; a emoção em série deixa de ter a abertura repetida
// desculpada. Tudo só com NOTAS_R19=1. Sem a chave, o pedido e o esquema são os de antes (gabarito tests/golden-r19-notas.json, gerado com o código anterior).
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { EntradaAvaliacao } from "@/lib/qualidade/avaliador/tipos";

type Chamada = { sistema: string; fixos: unknown[]; blocos: { type: string; text?: string }[]; schema: unknown; rotulo: string };
const chamadas: Chamada[] = [];
/** O que o modelo "responde" para os ganchos: um item por gancho, na ordem. */
let respostaDosGanchos: Record<string, unknown>[] = [];

vi.mock("@/lib/qualidade/avaliador/chamada", async (original) => ({
  ...(await original<typeof import("@/lib/qualidade/avaliador/chamada")>()),
  chamarAvaliador: vi.fn(async (sistema: string, fixos: unknown[], blocos: Chamada["blocos"], schema: unknown, rotulo: string) => {
    chamadas.push({ sistema, fixos, blocos, schema, rotulo });
    return { json: { ganchos: respostaDosGanchos.map((g, i) => ({ i: i + 1, ...g })) }, dolares: 0 };
  }),
}));

const { avaliarGanchos } = await import("@/lib/qualidade/avaliador");
const { avaliarGanchosSubjetivo } = await import("@/lib/qualidade/avaliador/subjetivo");
const { perguntasDasRegras, PERGUNTA_DO_GANCHO_PAGO } = await import("@/lib/qualidade/avaliador/regras");
const { perguntasDaForma } = await import("@/lib/qualidade/avaliador/perguntas");
/** O avaliador conhece a forma pelo id. */
const EMOCAO = "emocao_em_serie" as Parameters<typeof perguntasDaForma>[0];

const FONTES = ["A empresa atende donos de lojas pequenas e conta que um cliente perdeu R$ 11 mil em 3 meses com boleto atrasado.", "Segundo o founder, a taxa de cancelamento caiu de 14% para 9%."];
const entrada: EntradaAvaliacao = { nicho: "fintech", fontes: FONTES, arquetipos_recentes: [], regionalismo: null, objetivo: null };
const GANCHOS = [
  { texto: "Um dono perdeu R$ 11 mil em 3 meses com boleto atrasado", arquetipo: "historia" as const },
  { texto: "O balancete não fechou e ninguém voltou a falar com ele", arquetipo: "confronto" as const },
  { texto: "Boleto atrasado custa caro e ninguém cobra", arquetipo: "erro_comum" as const },
];

// Três ganchos iguais: a pena de código é a mesma, então só a resposta do modelo faz a diferença.
const IGUAIS = [0, 1, 2].map(() => ({ texto: GANCHOS[0].texto, arquetipo: "historia" as const }));

const chave = process.env.NOTAS_R19;
const chaveApi = process.env.ANTHROPIC_API_KEY;
beforeAll(() => {
  process.env.ANTHROPIC_API_KEY = "teste";
});
afterAll(() => {
  if (chaveApi === undefined) delete process.env.ANTHROPIC_API_KEY;
  else process.env.ANTHROPIC_API_KEY = chaveApi;
});
beforeEach(() => {
  delete process.env.NOTAS_R19;
  chamadas.length = 0;
  respostaDosGanchos = GANCHOS.map(() => ({ nota: 8, motivo: "", ri_do_cliente: false }));
});
afterEach(() => {
  if (chave === undefined) delete process.env.NOTAS_R19;
  else process.env.NOTAS_R19 = chave;
});

const sha = (x: unknown) => createHash("sha256").update(typeof x === "string" ? x : JSON.stringify(x)).digest("hex");
const arquivo = path.join(import.meta.dirname, "golden-r19-notas.json");

describe("sem NOTAS_R19=1, o avaliador de ganchos e as perguntas são os de antes", () => {
  it("o pedido, o esquema, as perguntas das regras e a pergunta da forma têm o hash do gabarito", async () => {
    await avaliarGanchosSubjetivo(GANCHOS, entrada);
    const atual = {
      pedido_dos_ganchos: sha(chamadas[0].blocos.map((b) => b.text).join("\n")),
      esquema_dos_ganchos: sha(chamadas[0].schema),
      perguntas_das_regras: sha(perguntasDasRegras(undefined, "carrossel")),
      perguntas_da_emocao_em_serie: sha(perguntasDaForma(EMOCAO, {})),
    };
    if (process.env.GERAR_GOLDEN === "1") writeFileSync(arquivo, `${JSON.stringify(atual, null, 1)}\n`);
    expect(existsSync(arquivo)).toBe(true);
    expect(atual).toEqual(JSON.parse(readFileSync(arquivo, "utf8")));
  });
  it("sem a chave, as duas respostas a mais (se o modelo as mandar) não mudam a nota nem os motivos", async () => {
    respostaDosGanchos = IGUAIS.map(() => ({ nota: 8, motivo: "", ri_do_cliente: false }));
    const sem = await avaliarGanchos(IGUAIS, entrada);
    respostaDosGanchos = IGUAIS.map(() => ({ nota: 8, motivo: "", ri_do_cliente: false, entende_de_primeira: false, alem_das_fontes: true }));
    expect(await avaliarGanchos(IGUAIS, entrada)).toEqual(sem);
  });
});

describe("T2: o avaliador de ganchos lê as fontes e responde duas perguntas a mais", () => {
  it("o pedido leva as fontes e as duas perguntas, e o esquema pede as duas respostas", async () => {
    process.env.NOTAS_R19 = "1";
    await avaliarGanchosSubjetivo(GANCHOS, entrada);
    const pedido = chamadas[0].blocos.map((b) => b.text).join("\n");
    expect(pedido).toContain("## Fontes da marca");
    expect(pedido).toContain("a taxa de cancelamento caiu de 14% para 9%");
    expect(pedido).toContain("Dá para entender de primeira, sem conhecer o ramo?");
    expect(pedido).toMatch(/"entende_de_primeira": true, "alem_das_fontes": false/);
    const itens = (chamadas[0].schema as { properties: { ganchos: { items: { properties: Record<string, unknown>; required: string[] } } } }).properties.ganchos.items;
    expect(Object.keys(itens.properties)).toEqual(expect.arrayContaining(["entende_de_primeira", "alem_das_fontes"]));
    expect(itens.required).toEqual(expect.arrayContaining(["entende_de_primeira", "alem_das_fontes"]));
  });
  it("sem fontes na entrada o bloco das fontes não vira promessa vazia", async () => {
    process.env.NOTAS_R19 = "1";
    await avaliarGanchosSubjetivo(GANCHOS, { ...entrada, fontes: [] });
    expect(chamadas[0].blocos.map((b) => b.text).join("\n")).not.toContain("## Fontes da marca");
  });
  it("o gancho opaco e o que afirma além das fontes perdem pontos e dizem por quê; o limpo fica na frente", async () => {
    process.env.NOTAS_R19 = "1";
    respostaDosGanchos = [
      { nota: 8, motivo: "", ri_do_cliente: false, entende_de_primeira: false, alem_das_fontes: false },
      { nota: 8, motivo: "", ri_do_cliente: false, entende_de_primeira: true, alem_das_fontes: true },
      { nota: 8, motivo: "", ri_do_cliente: false, entende_de_primeira: true, alem_das_fontes: false },
    ];
    const notas = await avaliarGanchos(IGUAIS, entrada);
    expect(notas[2].nota).toBeGreaterThan(notas[0].nota);
    expect(notas[2].nota).toBeGreaterThan(notas[1].nota);
    expect(notas[0].motivos.join(" ")).toMatch(/palavra do ramo|entender de primeira/);
    expect(notas[1].motivos.join(" ")).toMatch(/as fontes não trazem/);
    expect(notas[2].motivos.join(" ")).not.toMatch(/fontes não trazem|entender de primeira/);
  });
  it("a pena nunca deixa a nota abaixo de zero", async () => {
    process.env.NOTAS_R19 = "1";
    respostaDosGanchos = GANCHOS.map(() => ({ nota: 0, motivo: "fraco", ri_do_cliente: false, entende_de_primeira: false, alem_das_fontes: true }));
    for (const n of await avaliarGanchos(IGUAIS, entrada)) expect(n.nota).toBe(0);
  });
});

describe("T2: o avaliador do post pergunta se o corpo entrega o que o gancho promete", () => {
  it("sem a chave a lista de perguntas das regras é a de sempre (vazia sem regra ligada)", () => {
    expect(perguntasDasRegras(undefined, "carrossel")).toEqual([]);
  });
  it("com a chave a pergunta entra, no critério gancho, com id de pergunta de regra", () => {
    process.env.NOTAS_R19 = "1";
    const ps = perguntasDasRegras(undefined, "carrossel");
    expect(ps).toEqual([PERGUNTA_DO_GANCHO_PAGO]);
    expect(PERGUNTA_DO_GANCHO_PAGO.criterio).toBe("gancho");
    expect(PERGUNTA_DO_GANCHO_PAGO.id).toMatch(/^RM-[0-9a-f]{8}$/);
    expect(PERGUNTA_DO_GANCHO_PAGO.texto).toMatch(/entrega o que o gancho promete/);
    expect(PERGUNTA_DO_GANCHO_PAGO.ruim_se_sim).toBeUndefined();
  });
});

describe("T5: a emoção em série deixa de ter a abertura repetida desculpada", () => {
  const v1 = (ps: readonly { id: string; texto: string }[]) => ps.find((p) => p.id === "V1")!.texto;
  it("sem a chave, a pergunta V1 diz que a abertura que se repete é a forma e não conta como IA", () => {
    expect(v1(perguntasDaForma(EMOCAO, {}))).toMatch(/não conte como IA/);
  });
  it("com a chave, a V1 volta a contar a abertura repetida", () => {
    process.env.NOTAS_R19 = "1";
    expect(v1(perguntasDaForma(EMOCAO, {}))).not.toMatch(/não conte como IA/);
  });
});
