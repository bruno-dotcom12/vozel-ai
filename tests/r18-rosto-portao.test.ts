// Rodada 18 (Lente), fotos ultrarrealistas: o portão de idade e parecença. Toda foto nova de IA do founder é lida por visão contra as referências
// dele antes de ir à tela: a que envelhece a pessoa de forma clara ou não parece com ela é refeita uma vez; na segunda falha, não vai.
// Vale para qualquer gerador. Aqui, a decisão pura e a leitura por visão (com um LLM de mentira); a integração está em tests/rosto.test.ts.
import { describe, expect, it, vi } from "vitest";
import { conferirComVisao, decidirPortao, lerRespostaPortao, PARECENCA_MINIMA } from "@/lib/rosto/portao";
import type { LLM } from "@/lib/llm";

describe("decidirPortao: quando a foto nova não pode ir ao founder", () => {
  it("a mesma idade e parecida: passa", () => {
    expect(decidirPortao({ mesma_pessoa: 4, idade: "igual" })).toEqual({ ok: true });
    expect(decidirPortao({ mesma_pessoa: 5, idade: "mais_nova" })).toEqual({ ok: true });
  });

  it("'um pouco mais velha' passa: a tela já avisa que a foto pode parecer mais velha (decisão do Bruno de 07/10)", () => {
    expect(decidirPortao({ mesma_pessoa: 4, idade: "um_pouco_mais_velha" })).toEqual({ ok: true });
  });

  it("claramente mais velha: falha por idade", () => {
    expect(decidirPortao({ mesma_pessoa: 4, idade: "claramente_mais_velha" })).toEqual({ ok: false, motivo: "idade" });
  });

  it("parecença abaixo do mínimo: falha por parecença; no mínimo, passa", () => {
    expect(PARECENCA_MINIMA).toBe(3);
    expect(decidirPortao({ mesma_pessoa: 2, idade: "igual" })).toEqual({ ok: false, motivo: "parecenca" });
    expect(decidirPortao({ mesma_pessoa: 3, idade: "igual" })).toEqual({ ok: true });
  });

  it("falha nas duas coisas: o motivo é a idade (é o que o founder percebe primeiro)", () => {
    expect(decidirPortao({ mesma_pessoa: 1, idade: "claramente_mais_velha" })).toEqual({ ok: false, motivo: "idade" });
  });
});

describe("lerRespostaPortao: a resposta do modelo de visão", () => {
  it("lê o JSON, com ou sem cerca de código", () => {
    expect(lerRespostaPortao('{"mesma_pessoa": 4, "idade": "igual", "motivo": "mesmo rosto"}')).toEqual({ mesma_pessoa: 4, idade: "igual", motivo: "mesmo rosto" });
    expect(lerRespostaPortao('```json\n{"mesma_pessoa":2,"idade":"claramente_mais_velha"}\n```')).toEqual({ mesma_pessoa: 2, idade: "claramente_mais_velha" });
  });

  it("resposta fora do formato vira null (sem leitura), nunca um veredito inventado", () => {
    expect(lerRespostaPortao("não sei")).toBeNull();
    expect(lerRespostaPortao('{"mesma_pessoa": 9, "idade": "igual"}')).toBeNull();
    expect(lerRespostaPortao('{"mesma_pessoa": 3, "idade": "velhíssima"}')).toBeNull();
    expect(lerRespostaPortao('{"idade": "igual"}')).toBeNull();
  });
});

const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xd9]);
const llmQue = (resposta: string | Error): LLM => ({
  nome: "teste",
  gerar: async () => "",
  gerarComAnexos: vi.fn(async () => { if (resposta instanceof Error) throw resposta; return resposta; }),
}) as unknown as LLM;

describe("conferirComVisao: a foto nova contra as referências", () => {
  it("manda a foto nova primeiro e as referências depois, e devolve o veredito", async () => {
    const llm = llmQue('{"mesma_pessoa": 2, "idade": "igual"}');
    const r = await conferirComVisao(jpeg, [jpeg, jpeg, jpeg], llm);
    expect(r).toMatchObject({ veredito: { ok: false, motivo: "parecenca" }, lido: true });
    const chamada = (llm.gerarComAnexos as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(chamada[2]).toHaveLength(4);
    expect(chamada[1]).toMatch(/primeira imagem/i);
  });

  it("sem LLM com visão, resposta ilegível ou erro do modelo: não bloqueia a foto (o portão é uma rede, não um ponto único de falha)", async () => {
    for (const llm of [null, llmQue("lixo"), llmQue(new Error("fora do ar"))]) {
      expect(await conferirComVisao(jpeg, [jpeg], llm)).toMatchObject({ veredito: { ok: true }, lido: false });
    }
  });

  it("sem referência nenhuma, não há com o que comparar: passa", async () => {
    const llm = llmQue('{"mesma_pessoa": 1, "idade": "claramente_mais_velha"}');
    expect(await conferirComVisao(jpeg, [], llm)).toMatchObject({ veredito: { ok: true }, lido: false });
    expect(llm.gerarComAnexos).not.toHaveBeenCalled();
  });
});
