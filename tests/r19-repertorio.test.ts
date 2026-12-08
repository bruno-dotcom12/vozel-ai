// Rodada 19 (Forja, Onda 2): as regras do motor como repertório. O estrategista escolhe, por vaga, de 0 a poucas; o código
// confere (id desconhecido cai, formato errado cai, limite por vaga e por lote, a regra dos últimos posts descansa) e o filtro
// só deixa passar as escolhidas (mais as marcadas "sempre"). Funções puras, sem modelo.
import { describe, expect, it } from "vitest";
import type { Etapa, RegraMotor } from "@/lib/regras-motor/contrato";
import {
  blocoDoRepertorio,
  ehFixa,
  escolherRepertorioDoLote,
  limitePorRegra,
  MAX_NO_PEDIDO,
  MAX_REGRAS_POR_VAGA,
  regrasDoItem,
  repertorioDoLote,
  type EscolhaPedida,
} from "@/lib/regras-motor/repertorio";
import { novaRegra, propostaExemplo } from "./r17-regras-fabrica";

let k = 0;
function ligada(principio: string, etapas: Etapa[] = ["escritor"], formatos: string[] = [], extra: Partial<RegraMotor> = {}, alcance: Partial<RegraMotor["alcance"]> & { sempre?: boolean } = {}): RegraMotor {
  const quando = new Date(Date.UTC(2026, 9, 1, 10, 0, ++k)).toISOString();
  const a = { etapas, formatos, ...alcance };
  return novaRegra({ estado: "ligada", principio, alcance: a, proposta: propostaExemplo({ principio, alcance: a }), decidida_em: quando, ligada_em: quando, ...extra });
}
const P = (n: number) => `Princípio de teste número ${n}, escrito em uma frase só para o pedido do estrategista.`;

describe("repertorioDoLote: o que entra na lista que o estrategista vê", () => {
  it("só as ligadas, que não são fixas e que servem a uma etapa e a um formato do lote, com rótulos R1, R2...", () => {
    const a = ligada(P(1), ["escritor"], ["carrossel"]);
    const b = ligada(P(2), ["estrategista", "legenda"]);
    const fixa = ligada(P(3), ["escritor"], [], {}, { sempre: true });
    const deVideo = ligada(P(4), ["roteiro"]);
    const deArte = ligada(P(5), ["arte"]);
    const outroFormato = ligada(P(6), ["escritor"], ["citacao"]);
    const desligada = ligada(P(7), ["escritor"], [], { estado: "desligada" });
    const r = repertorioDoLote([a, b, fixa, deVideo, deArte, outroFormato, desligada], ["carrossel"]);
    expect(r.map((x) => x.regra.id)).toEqual([a.id, b.id]);
    expect(r.map((x) => x.rotulo)).toEqual(["R1", "R2"]);
    // O roteiro entra quando o lote tem vaga de vídeo.
    expect(repertorioDoLote([a, deVideo], ["carrossel", "roteiro"]).map((x) => x.regra.id)).toEqual([a.id, deVideo.id]);
  });

  it("sem regra, lista vazia; com mais que o teto, ficam as mais novas", () => {
    expect(repertorioDoLote(undefined, ["carrossel"])).toEqual([]);
    expect(repertorioDoLote([], ["carrossel"])).toEqual([]);
    const muitas = Array.from({ length: MAX_NO_PEDIDO + 3 }, (_, i) => ligada(P(100 + i)));
    const r = repertorioDoLote(muitas, ["carrossel"]);
    expect(r).toHaveLength(MAX_NO_PEDIDO);
    expect(r[0].regra.id).toBe(muitas[3].id);
    expect(r[MAX_NO_PEDIDO - 1].regra.id).toBe(muitas[muitas.length - 1].id);
  });

  it("ehFixa: só a regra marcada 'sempre'", () => {
    expect(ehFixa(ligada(P(8)))).toBe(false);
    expect(ehFixa(ligada(P(9), ["escritor"], [], {}, { sempre: true }))).toBe(true);
  });
});

describe("limitePorRegra: a mesma regra não vai em todas as vagas", () => {
  it("uma vaga: 1; duas: 1; três: 2; quatro: 2; oito: 4", () => {
    expect([1, 2, 3, 4, 8].map(limitePorRegra)).toEqual([1, 1, 2, 2, 4]);
  });
});

describe("escolherRepertorioDoLote: a escolha do estrategista, conferida em código", () => {
  const r1 = ligada(P(11), ["escritor"], ["carrossel"]);
  const r2 = ligada(P(12), ["escritor"]);
  const r3 = ligada(P(13), ["legenda"]);
  const r4 = ligada(P(14), ["roteiro"]);
  const itens = repertorioDoLote([r1, r2, r3, r4], ["carrossel", "roteiro"]);
  const rotulo = (r: RegraMotor) => itens.find((i) => i.regra.id === r.id)!.rotulo;
  const vagas = (n: number, formato = "carrossel") => Array.from({ length: n }, (_, i) => ({ id: `p${i + 1}`, formato }));
  const pede = (m: Record<string, (string | EscolhaPedida)[]>) => new Map(Object.entries(m).map(([v, xs]) => [v, xs.map((x) => (typeof x === "string" ? { regra: x, por_que: "serve" } : x))]));
  const ids = (m: ReturnType<typeof escolherRepertorioDoLote>, v: string) => (m.get(v) ?? []).map((x) => x.id);

  it("o rótulo (R1) e o id valem; rótulo inventado e regra de outro formato caem", () => {
    const m = escolherRepertorioDoLote(vagas(3), pede({ p1: [rotulo(r1).toLowerCase(), "R99"], p2: [r2.id], p3: [rotulo(r4)] }), itens);
    expect(ids(m, "p1")).toEqual([r1.id]);
    expect(ids(m, "p2")).toEqual([r2.id]);
    // r4 é só da etapa do roteiro: não serve a uma vaga de carrossel.
    expect(ids(m, "p3")).toEqual([]);
  });

  it("no máximo 2 por vaga, sem repetir a mesma regra na vaga", () => {
    const m = escolherRepertorioDoLote(vagas(4), pede({ p1: [rotulo(r1), rotulo(r1), rotulo(r2), rotulo(r3)] }), itens);
    expect(ids(m, "p1")).toHaveLength(MAX_REGRAS_POR_VAGA);
    expect(new Set(ids(m, "p1")).size).toBe(MAX_REGRAS_POR_VAGA);
  });

  it("vaga que não pediu nada fica com lista vazia (é o normal)", () => {
    const m = escolherRepertorioDoLote(vagas(3), pede({}), itens);
    expect(vagas(3).map((v) => ids(m, v.id))).toEqual([[], [], []]);
  });

  it("a mesma regra não entra em todas as vagas: no teto do lote as seguintes perdem", () => {
    const todas = pede({ p1: [rotulo(r2)], p2: [rotulo(r2)], p3: [rotulo(r2)], p4: [rotulo(r2)] });
    const m = escolherRepertorioDoLote(vagas(4), todas, itens);
    const usos = vagas(4).filter((v) => ids(m, v.id).includes(r2.id)).length;
    expect(usos).toBe(limitePorRegra(4));
    expect(usos).toBeLessThan(4);
    // Duas vagas: a regra vale em uma só, nunca nas duas.
    const duas = escolherRepertorioDoLote(vagas(2), pede({ p1: [rotulo(r2)], p2: [rotulo(r2)] }), itens);
    expect(vagas(2).filter((v) => ids(duas, v.id).includes(r2.id))).toHaveLength(1);
  });

  it("uma vaga só pode levar a regra (não há 'outras vagas' para dividir)", () => {
    expect(ids(escolherRepertorioDoLote(vagas(1), pede({ p1: [rotulo(r2)] }), itens), "p1")).toEqual([r2.id]);
  });

  it("a regra dos últimos posts descansa: entra em uma vaga só, quando há outra regra que sirva", () => {
    const m = escolherRepertorioDoLote(vagas(4), pede({ p1: [rotulo(r2)], p2: [rotulo(r2)], p3: [rotulo(r2)] }), itens, [r2.id]);
    expect(vagas(4).filter((v) => ids(m, v.id).includes(r2.id))).toHaveLength(1);
    // Sem outra regra para servir (todas descansam), vale o teto comum do lote.
    const todasDescansam = escolherRepertorioDoLote(vagas(4), pede({ p1: [rotulo(r2)], p2: [rotulo(r2)], p3: [rotulo(r2)] }), itens, itens.map((i) => i.regra.id));
    expect(vagas(4).filter((v) => ids(todasDescansam, v.id).includes(r2.id))).toHaveLength(limitePorRegra(4));
  });

  it("com mais pedidas que o limite, as que descansam ficam por último", () => {
    const m = escolherRepertorioDoLote(vagas(4), pede({ p1: [rotulo(r1), rotulo(r2), rotulo(r3)] }), itens, [r1.id]);
    expect(ids(m, "p1")).toEqual([r2.id, r3.id]);
  });

  it("guarda o motivo que o estrategista deu", () => {
    const m = escolherRepertorioDoLote(vagas(2), pede({ p1: [{ regra: rotulo(r1), por_que: "o assunto é um documento" }] }), itens);
    expect(m.get("p1")).toEqual([{ id: r1.id, por_que: "o assunto é um documento" }]);
  });

  it("vaga de vídeo usa o formato 'roteiro' do alcance", () => {
    const m = escolherRepertorioDoLote([{ id: "v1", formato: "roteiro" }, { id: "p1", formato: "carrossel" }], pede({ v1: [rotulo(r4)], p1: [rotulo(r4)] }), itens);
    expect(ids(m, "v1")).toEqual([r4.id]);
    expect(ids(m, "p1")).toEqual([]);
  });
});

describe("regrasDoItem: o que o escritor e o avaliador de uma vaga recebem", () => {
  const a = ligada(P(21));
  const b = ligada(P(22));
  const fixa = ligada(P(23), ["escritor"], [], {}, { sempre: true });
  const todas = [a, b, fixa];

  it("sem escolha guardada, todas (o motor de antes)", () => {
    expect(regrasDoItem(todas, undefined)).toBe(todas);
    expect(regrasDoItem(undefined, ["x"])).toBeUndefined();
  });

  it("com escolha guardada, só as escolhidas e as 'sempre'", () => {
    expect(regrasDoItem(todas, [a.id]).map((r) => r.id)).toEqual([a.id, fixa.id]);
    expect(regrasDoItem(todas, []).map((r) => r.id)).toEqual([fixa.id]);
    expect(regrasDoItem(todas, ["id-que-nao-existe"]).map((r) => r.id)).toEqual([fixa.id]);
  });
});

describe("blocoDoRepertorio: a seção do pedido do estrategista", () => {
  const a = ligada(P(31), ["escritor", "legenda"], ["carrossel"]);
  const b = ligada(P(32), ["estrategista"]);
  const itens = repertorioDoLote([a, b], ["carrossel"]);

  it("sem regra, nada", () => {
    expect(blocoDoRepertorio([], [])).toEqual([]);
  });

  it("uma linha por regra, com rótulo, onde vale e o princípio; marca a que a marca usou nos últimos posts", () => {
    const linhas = blocoDoRepertorio(itens, [a.id]);
    expect(linhas[0]).toMatch(/^# Repertório de regras/);
    expect(linhas.join("\n")).toContain(`R1 (escritor, legenda; carrossel; a marca usou nos últimos posts): ${P(31)}`);
    expect(linhas.join("\n")).toContain(`R2 (estrategista): ${P(32)}`);
    expect(linhas[linhas.length - 1]).toBe("");
  });

  it("sem travessão no texto que vai ao modelo", () => {
    expect(blocoDoRepertorio(itens, []).join("\n")).not.toMatch(/—/);
  });
});
