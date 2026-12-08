import { afterEach, describe, expect, it, vi } from "vitest";
import { brandSemSite } from "@/lib/brand/sem-site";
import { cortarEntendimento, entenderEmpresa, SISTEMA_ENTENDER } from "@/lib/contexto/entender";
import { cortarExtracao, extrairMaterial } from "@/lib/contexto/extrair";
import type { LLM } from "@/lib/llm";
import { SISTEMA_CLASSIFICAR } from "@/lib/respostas/classificar";
import { ehAvisoMedico, revisarResposta, SISTEMA_REVISOR } from "@/lib/respostas/rascunho";
import { IDS_NICHO } from "@/lib/types";

// Rodada 9 (testes de modelo da Prisma, docs/pesquisa/teste-modelo-*.md): o entendimento não cai por evidência longa e
// conhece os nichos do produto; o revisor nunca tira o aviso médico; a classificação separa pergunta de possível cliente.
// Sem IA de verdade: modelos de mentira.

const llm = (resposta: unknown): LLM => ({ nome: "falso", gerar: async () => (typeof resposta === "string" ? resposta : JSON.stringify(resposta)) });

afterEach(() => vi.restoreAllMocks());

describe("entender o site", () => {
  const site = "Atendimento psicológico para adultos com ansiedade em Natal. Terapia presencial e online, com sessões semanais e plano de cuidado combinado com cada paciente desde a primeira conversa, sem pressa e sem fórmula pronta para ninguém.";
  const brand = brandSemSite({ nome: "Clínica Calma", descricao: site });

  it("evidência com mais de 250 caracteres é cortada, não derruba o entendimento; o trecho cortado segue literal", async () => {
    const longa = `${site} ${site}`;
    expect(longa.length).toBeGreaterThan(250);
    const r = await entenderEmpresa({ brand, founder: {}, materiais: [] }, llm({
      negocio: "Psicoterapia para adultos", segmento: "Saúde mental", publico: "Adultos com ansiedade", nicho: "psicologia",
      evidencias: [{ fonte: "site", trecho: longa }], duvidas: [], fonte: "ia",
    }));
    expect(r.nicho).toBe("psicologia");
    expect(r.evidencias).toHaveLength(1);
    expect(r.evidencias[0].trecho.length).toBeLessThanOrEqual(250);
  });

  it("texto e listas longas cabem nos limites; nicho fora da lista vira outro", () => {
    const c = cortarEntendimento({
      negocio: "x".repeat(2000), segmento: "y".repeat(400), publico: "z".repeat(500), nicho: "mineracao-espacial",
      evidencias: Array.from({ length: 12 }, () => ({ fonte: "site", trecho: "t".repeat(300) })), duvidas: Array.from({ length: 10 }, () => "d".repeat(300)), fonte: "ia",
    }) as Record<string, unknown>;
    expect((c.negocio as string).length).toBe(1200);
    expect(c.nicho).toBe("outro");
    expect(c.evidencias).toHaveLength(8);
    expect(c.duvidas).toHaveLength(8);
    expect(cortarEntendimento({ nicho: " PETS " })).toMatchObject({ nicho: "pets" });
  });

  it("o pedido traz todos os nichos do produto, não só 5", () => {
    for (const n of IDS_NICHO) expect(SISTEMA_ENTENDER).toContain(n);
    expect(SISTEMA_ENTENDER).not.toContain("os cinco nichos");
  });
});

describe("ler materiais", () => {
  it("evidência longa é cortada; fato de campo desconhecido e cor sem código saem sozinhos", async () => {
    const m = await extrairMaterial({ nome: "Guia", origem: "outro", texto: "guia da marca" }, llm({
      fatos: [
        { campo: "tom", texto: "Fala próxima, sem jargão", evidencia: "e".repeat(400) },
        { campo: "slogan", texto: "Campo que não existe", evidencia: "" },
      ],
      cores: [{ hex: "#1A2B3C", origem: "declarada", evidencia: "c".repeat(300) }, { hex: "azul", origem: "estimada", evidencia: "" }],
      avisos: ["a".repeat(400)],
    }));
    expect(m.fatos.map((f) => f.campo)).toEqual(["tom"]);
    expect(m.fatos[0].evidencia.length).toBe(250);
    expect(m.cores.map((c) => c.hex)).toEqual(["#1A2B3C"]);
    expect(m.avisos[0].length).toBe(250);
  });

  it("resposta sem lista nenhuma segue recusada (não inventa material vazio)", () => {
    expect(cortarExtracao("texto")).toBe("texto");
  });
});

describe("revisor de promessa: aviso médico nunca sai", () => {
  const rascunho = "Oi, Marta! Uma aluna que também tinha desistido me disse que melhorou rápido. O nosso trabalho não substitui isso, então converse com a sua médica sobre a reposição. Se quiser, a gente conversa por mensagem.";

  it("reconhece as formas do aviso", () => {
    for (const f of ["O nosso trabalho não substitui isso.", "Converse com a sua médica antes.", "Leve essa dúvida ao seu ginecologista.", "Procure um profissional de saúde.", "Isso pede avaliação médica."]) expect(ehAvisoMedico(f), f).toBe(true);
    for (const f of ["Uma aluna melhorou rápido.", "A gente conversa por mensagem.", "Isso substitui o remédio."]) expect(ehAvisoMedico(f), f).toBe(false);
  });

  it("o revisor aponta o aviso como promessa: ele fica, e a promessa de verdade sai", async () => {
    const r = await revisarResposta(llm({ promessa: ["Uma aluna que também tinha desistido me disse que melhorou rápido.", "O nosso trabalho não substitui isso"], inventado: [] }), { mensagem: "Isso funciona?", rascunho, regulado: true });
    expect(r.texto).toContain("O nosso trabalho não substitui isso");
    expect(r.texto).not.toContain("melhorou rápido");
    expect(r.tiradas).toEqual(["Uma aluna que também tinha desistido me disse que melhorou rápido."]);
  });

  it("só o aviso apontado: nada sai e nada conta como tirado", async () => {
    const r = await revisarResposta(llm({ promessa: [], inventado: ["converse com a sua médica sobre a reposição"] }), { mensagem: "Isso funciona?", rascunho, regulado: true });
    expect(r).toMatchObject({ texto: rascunho, tiradas: [], motivos: [], conferido: true });
  });

  it("o pedido do revisor traz o caso de cliente contado de passagem e diz que o aviso não é promessa", () => {
    expect(SISTEMA_REVISOR).toMatch(/mesmo de passagem/);
    expect(SISTEMA_REVISOR).toMatch(/não substitui o médico[^]*nunca é promessa nem inventado/);
  });
});

describe("classificação: pergunta x possível cliente", () => {
  it("o pedido diz que só pedido de compra ou atendimento é possível cliente", () => {
    expect(SISTEMA_CLASSIFICAR).not.toContain("Na dúvida entre pergunta e possível cliente, escolha possível cliente");
    expect(SISTEMA_CLASSIFICAR).toMatch(/é possível cliente quem pede compra ou atendimento/);
    expect(SISTEMA_CLASSIFICAR).toMatch(/sobre o próprio caso[^]*é pergunta/);
  });
});
