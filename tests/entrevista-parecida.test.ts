// Pergunta repetida na mesma semana (auditoria da Rodada 7: a 6 repetia a 1 com outras palavras).
import { describe, expect, it } from "vitest";
import { PERGUNTAS_BASE, perguntaParecida } from "@/lib/entrevista";

describe("perguntaParecida", () => {
  it("pega a mesma pergunta dita de outro jeito", () => {
    expect(
      perguntaParecida(
        "Teve algum cliente novo ou conversa importante essa semana? Conte como foi.",
        "Aconteceu algum cliente, conversa ou decisão desde a semana passada que você queira contar?",
      ),
    ).toBe(true);
    expect(perguntaParecida("Qual cliente você contratou?", "qual cliente voce contratou")).toBe(true);
  });

  it("não junta perguntas de assuntos diferentes que só dividem uma palavra", () => {
    expect(perguntaParecida("Qual cliente novo chegou nesta semana?", "Que decisão de preço você tomou nesta semana?")).toBe(false);
    expect(perguntaParecida("Conte um cliente que quase desistiu.", "O que o seu mercado entende errado?")).toBe(false);
  });

  it("as perguntas-base continuam todas diferentes entre si", () => {
    for (const a of PERGUNTAS_BASE) for (const b of PERGUNTAS_BASE) if (a !== b) expect(perguntaParecida(a.texto, b.texto), `${a.id} x ${b.id}`).toBe(false);
  });
});
