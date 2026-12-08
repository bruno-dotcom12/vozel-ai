import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ITEM_SEM_REVISAO, MAX_REVISOES_JUNTAS, prazoDaRevisao, revisarPortugues } from "@/lib/motor/revisao-portugues";
import { nivelDoItem } from "@/lib/motor/revisao";
import type { LLM } from "@/lib/llm";
import type { PostGerado } from "@/lib/types";

// Rodada 9 (pedido do Maestro em 01/10): na prova da Lente, a revisão de português passou do prazo nos 4 posts e a
// pauta seguiu calada. Agora a revisão diz se rodou, o prazo segue o tamanho, a chamada que estoura é cancelada, no
// máximo 3 rodam juntas, e a peça que fica sem revisão ganha um item de sugestão.

const post = (i: number, legenda = "Uma legenda curta de teste.") =>
  ({ id: `p${i}`, rede_principal: "instagram", gancho: `Gancho do post ${i}`, slides: [{ titulo: `Gancho do post ${i}`, texto: "" }], legendas: { instagram: legenda } }) as unknown as PostGerado;

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("prazo da revisão de português", () => {
  it("cresce com o tamanho do pedido, entre 12 e 30 s", () => {
    expect(prazoDaRevisao(0)).toBe(12_000);
    expect(prazoDaRevisao(1_000)).toBe(15_000);
    expect(prazoDaRevisao(2_000)).toBe(20_000);
    expect(prazoDaRevisao(10_000)).toBe(30_000);
  });

  it("o prazo de quem chama é o teto", async () => {
    vi.useFakeTimers();
    const lento: LLM = { nome: "lento", gerar: () => new Promise<string>(() => {}) };
    const r = revisarPortugues([post(0)], lento, { prazoMs: 5_000 });
    await vi.advanceTimersByTimeAsync(5_001);
    expect((await r).rodou).toBe(false);
  });
});

describe("revisão de português que não roda", () => {
  it("passou do prazo: devolve rodou false e os posts iguais", async () => {
    vi.useFakeTimers();
    const lento: LLM = { nome: "lento", gerar: () => new Promise<string>(() => {}) };
    const p = post(0);
    const r = revisarPortugues([p], lento);
    await vi.advanceTimersByTimeAsync(prazoDaRevisao(200));
    const fim = await r;
    expect(fim.rodou).toBe(false);
    expect(fim.posts[0]).toBe(p);
  });

  it("cancela a chamada do Claude que passou do prazo", async () => {
    vi.useFakeTimers();
    let sinal: AbortSignal | undefined;
    const lento: LLM = {
      nome: "lento",
      gerar: () => new Promise<string>(() => {}),
      gerarEmStream: (_s, _p, _t, s) => {
        sinal = s;
        return new Promise<string>((_, rej) => s?.addEventListener("abort", () => rej(new Error("abortado"))));
      },
    };
    const r = revisarPortugues([post(0)], lento, { prazoMs: 12_000 });
    await vi.advanceTimersByTimeAsync(12_001);
    expect((await r).rodou).toBe(false);
    expect(sinal?.aborted).toBe(true);
  });

  it("erro ou resposta sem JSON contam como não rodou; lista vazia conta como rodou", async () => {
    const erro: LLM = { nome: "erro", gerar: async () => { throw new Error("fora"); } };
    const semJson: LLM = { nome: "texto", gerar: async () => "não consegui revisar" };
    const vazia: LLM = { nome: "ok", gerar: async () => JSON.stringify({ correcoes: [] }) };
    expect((await revisarPortugues([post(0)], erro)).rodou).toBe(false);
    expect((await revisarPortugues([post(0)], semJson)).rodou).toBe(false);
    expect((await revisarPortugues([post(0)], vazia)).rodou).toBe(true);
  });

  it("só o forte falhando não tira a revisão: o rápido cobriu o texto todo", async () => {
    const rapido: LLM = { nome: "rapido", gerar: async () => JSON.stringify({ correcoes: [] }) };
    const forte: LLM = { nome: "forte", gerar: async () => { throw new Error("fora"); } };
    // "Only" no gancho: o detector manda o gancho ao forte.
    const p = { ...post(0), gancho: "Only quem vende sabe", slides: [{ titulo: "Only quem vende sabe", texto: "" }] } as unknown as PostGerado;
    expect((await revisarPortugues([p], rapido, { forte })).rodou).toBe(true);
  });
});

describe("teto de revisões juntas", () => {
  it(`no máximo ${MAX_REVISOES_JUNTAS} chamadas ao mesmo tempo, e todas terminam`, async () => {
    let agora = 0;
    let pico = 0;
    const soltar: (() => void)[] = [];
    const llm: LLM = {
      nome: "contado",
      gerar: () => {
        agora++;
        pico = Math.max(pico, agora);
        return new Promise<string>((ok) => soltar.push(() => { agora--; ok(JSON.stringify({ correcoes: [] })); }));
      },
    };
    const todas = Promise.all([0, 1, 2, 3, 4].map((i) => revisarPortugues([post(i)], llm)));
    for (let k = 0; k < 5; k++) {
      await vi.waitFor(() => expect(soltar.length).toBeGreaterThan(0));
      soltar.shift()!();
    }
    const r = await todas;
    expect(pico).toBe(MAX_REVISOES_JUNTAS);
    expect(r.every((x) => x.rodou)).toBe(true);
  });
});

describe("item de quando a revisão não rodou", () => {
  it("é sugestão (não trava a publicação) e não fala de sistema", () => {
    expect(nivelDoItem(ITEM_SEM_REVISAO)).toBe("sugestao");
    expect(ITEM_SEM_REVISAO).toContain("A revisão de português não rodou nesta peça");
  });
});
