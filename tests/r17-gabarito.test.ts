// Rodada 17 (Prisma): o carregador do gabarito das notas (arquivo do Ocre, docs/rodada-17/proposta-gabarito-ocre.md).
// A miniatura tests/__fixtures__/r17-gabarito-mini.json é uma amostra congelada do arquivo real, com 3 notas inventadas
// para os casos ruins (sem texto, "jogaria fora", balde que não existe).
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { carregarGabarito, lerGabarito } from "@/lib/regras-motor/gabarito";
import { validarProposta } from "@/lib/regras-motor/validar";

const MINI = "tests/__fixtures__/r17-gabarito-mini.json";
const bruto = JSON.parse(readFileSync(MINI, "utf8"));

describe("lerGabarito", () => {
  const notas = lerGabarito(bruto);
  const por = (id: string) => notas.find((n) => n.id === id)!;

  it("lê as notas do formato do Ocre: balde, parte, origem, ouro e o texto pronto para a pergunta", () => {
    expect(por("radar-r15-f7a5ac0381")).toMatchObject({ balde: "jogaria", parte: "teste", origem_post: "motor", ouro: true, formato: "carrossel", post_id: "r15-f7a5ac0381" });
    expect(por("radar-r15-f7a5ac0381").texto.length).toBeGreaterThan(20);
  });

  it("só é ouro o que ele marcou ou aprovou; o balde tirado da frase (inferido) não é", () => {
    expect(por("radar-r15-70657226ef").ouro).toBe(true);
    expect(por("radar-ig-17996340618041342").ouro).toBe(true);
    expect(por("r16-texto-r16-f25dba32de").ouro).toBe(false);
  });

  it("'imagem' vira 'imagem-unica' (o nome de lib/types, o do alcance das regras)", () => {
    expect(por("radar-ig-17996340618041342").formato).toBe("imagem-unica");
  });

  it("pula a nota sem texto e a de balde que não existe; 'jogaria fora' vira jogaria", () => {
    expect(notas.map((n) => n.id)).not.toContain("sintetica-sem-texto");
    expect(notas.map((n) => n.id)).not.toContain("sintetica-balde-estranho");
    expect(por("sintetica-jogaria-fora").balde).toBe("jogaria");
  });

  it("aceita a lista pura e qualquer coisa estranha devolve lista vazia, sem lançar", () => {
    expect(lerGabarito(bruto.notas)).toHaveLength(notas.length);
    for (const x of [null, undefined, 42, "texto", {}, { notas: "x" }, [null, 3, "a"]]) expect(lerGabarito(x)).toEqual([]);
  });
});

describe("carregarGabarito", () => {
  it("lê do caminho dado; arquivo que não existe ou JSON quebrado devolve null", () => {
    expect(carregarGabarito(MINI)?.length).toBeGreaterThan(3);
    expect(carregarGabarito("tests/__fixtures__/nao-existe.json")).toBeNull();
    expect(carregarGabarito("tests/__fixtures__/r16-oito-textos/pets.json")).toEqual([]);
  });
});

describe("validarProposta sem gabarito no contexto", () => {
  it("lê o arquivo do gabarito do contexto (gabarito_arquivo); com a miniatura, há poucos posts de teste", async () => {
    const llm = vi.fn();
    const v = await validarProposta(
      { principio: "Gaivota sobrevoa oceano azul distante.", por_que: "", alcance: { etapas: ["escritor"], formatos: [] }, pergunta: { texto: "O post está livre do defeito que a regra proíbe?", criterio: "historia", ruim_se_sim: false }, portao_em_codigo: null, ja_coberto_por: [] },
      { catalogo: [], gabarito_arquivo: MINI, llm },
    );
    expect(v.parecer).toBe("segurar");
    expect(v.motivo).toMatch(/poucos posts/i);
    expect(llm).not.toHaveBeenCalled();
  });
});
