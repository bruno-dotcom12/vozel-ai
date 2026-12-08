// Rodada 22, banca 3 do Bruno: "não demorar tanto para entregar, ficar pesquisando, pesquisando". A busca de vídeos tem orçamento de tempo: até 3 consultas por frase, em paralelo,
// com cache, e um teto para a etapa inteira; ao estourar, usa o que já veio (o resto cai na imagem de IA ou no elemento).
import { describe, expect, it } from "vitest";
import type { LLM } from "@/lib/llm";
import { BUSCA_TETO_MS, buscarComOrcamento, CONSULTAS_POR_FRASE, consultasPorFrase, frasesParaBusca, type ClipeDeBanco } from "@/lib/video/broll/banco-videos";

const clipe = (id: number, tags = "coffee, cup"): ClipeDeBanco => ({
  id: `pixabay:${id}`, fonte: "pixabay", pagina: `https://pixabay.com/videos/id-${id}/`, autor: "a", licenca: "Pixabay Content License", duracao_s: 10,
  url_arquivo: `https://cdn.pixabay.com/video/${id}.mp4`, tags: tags.split(", "), largura: 1280, altura: 720,
});
const llmCom = (resposta: unknown): LLM & { chamadas: number } => {
  const o = { nome: "fake", chamadas: 0, gerar: async () => { o.chamadas++; return typeof resposta === "string" ? resposta : JSON.stringify(resposta); } };
  return o;
};

describe("consultasPorFrase", () => {
  const frases = [{ indice: 0, texto: "Eu abri uma cafeteria pequena no centro" }, { indice: 1, texto: "O café ficou frio na bancada" }];
  it("uma chamada só devolve até 3 consultas por frase: objeto, ação e ambiente, em inglês", async () => {
    const llm = llmCom({ frases: [{ indice: 0, consultas: ["coffee shop counter", "barista pouring coffee", "small cafe interior", "extra query one"] }, { indice: 1, consultas: ["cold coffee cup", "coffee on table"] }] });
    const r = await consultasPorFrase(frases, llm);
    expect(llm.chamadas).toBe(1);
    expect(CONSULTAS_POR_FRASE).toBe(3);
    expect(r.get(0)).toEqual(["coffee shop counter", "barista pouring coffee", "small cafe interior"]);
    expect(r.get(1)).toEqual(["cold coffee cup", "coffee on table"]);
  });
  it("tira pessoa, consulta comprida, repetida ou fora do formato", async () => {
    const llm = llmCom({ frases: [{ indice: 0, consultas: ["smiling woman portrait", "coffee shop counter", "coffee shop counter", "a very long query about many things here", "Café!"] }] });
    const r = await consultasPorFrase(frases, llm);
    expect(r.get(0)).toEqual(["coffee shop counter"]);
  });
  it("sem modelo ou resposta ilegível: mapa vazio, nunca erro", async () => {
    expect((await consultasPorFrase(frases, null)).size).toBe(0);
    expect((await consultasPorFrase(frases, llmCom("não é json"))).size).toBe(0);
  });
});

describe("buscarComOrcamento", () => {
  const consultas = new Map<number, string[]>([[0, ["coffee shop counter", "barista pouring coffee", "small cafe interior"]], [1, ["cold coffee cup", "coffee on table", "kitchen table morning"]]]);
  it("as consultas rodam em paralelo (não uma depois da outra)", async () => {
    let simultaneas = 0, pico = 0;
    const banco = { buscar: async (q: string) => { simultaneas++; pico = Math.max(pico, simultaneas); await new Promise((r) => setTimeout(r, 30)); simultaneas--; return [clipe(q.length)]; } };
    const t0 = Date.now();
    const r = await buscarComOrcamento(banco, consultas, { tetoMs: 2000, paralelo: 6 });
    expect(pico).toBeGreaterThanOrEqual(5);
    expect(Date.now() - t0).toBeLessThan(150);
    expect(r.stats.consultas).toBe(6);
    expect(r.stats.estourou).toBe(false);
  });
  it("junta sem repetir e guarda de qual frase e de qual consulta cada clipe veio", async () => {
    const banco = { buscar: async (q: string) => (q.includes("coffee") ? [clipe(1), clipe(2)] : [clipe(3, "table, morning")]) };
    const r = await buscarComOrcamento(banco, consultas, { tetoMs: 2000 });
    expect(r.itens.map((x) => x.clipe.id).sort()).toEqual(["pixabay:1", "pixabay:2", "pixabay:3"]);
    const um = r.itens.find((x) => x.clipe.id === "pixabay:1")!;
    expect(um.frases).toContain(0);
    expect(um.item.descricao).toMatch(/coffee/);
    expect(um.item.origem).toBe("banco");
  });
  it("uma busca que falha não derruba as outras", async () => {
    const banco = { buscar: async (q: string) => { if (q.startsWith("barista")) throw new Error("rede"); return [clipe(q.length)]; } };
    const r = await buscarComOrcamento(banco, consultas, { tetoMs: 2000 });
    expect(r.stats.falhas).toBe(1);
    expect(r.itens.length).toBeGreaterThan(0);
  });
  it("ao estourar o teto, usa o que já veio e diz quantas ficaram de fora", async () => {
    const banco = { buscar: async (q: string) => { if (q.startsWith("cold") || q.startsWith("kitchen")) await new Promise((r) => setTimeout(r, 400)); return [clipe(q.length)]; } };
    const t0 = Date.now();
    const r = await buscarComOrcamento(banco, consultas, { tetoMs: 80, paralelo: 6 });
    expect(Date.now() - t0).toBeLessThan(300);
    expect(r.stats.estourou).toBe(true);
    expect(r.stats.sem_resposta).toBeGreaterThanOrEqual(2);
    expect(r.itens.length).toBeGreaterThan(0);
  });
  it("o teto padrão da etapa é de 10 s", () => {
    expect(BUSCA_TETO_MS).toBe(10_000);
  });
});

describe("frasesParaBusca (fala sem pontuação não vira uma frase gigante)", () => {
  it("parte a frase em blocos de até 16 palavras, nas pausas quando houver", () => {
    const p = Array.from({ length: 50 }, (_, i) => ({ texto: `p${i}`, ini_ms: i * 400, fim_ms: i * 400 + 350 }));
    const fr = frasesParaBusca(p);
    expect(fr.length).toBeGreaterThanOrEqual(3);
    for (const f of fr) expect(f.texto.split(" ").length).toBeLessThanOrEqual(16);
    expect(fr.map((f) => f.indice)).toEqual(fr.map((_, i) => i));
    expect(fr.flatMap((f) => f.texto.split(" "))).toEqual(p.map((x) => x.texto));
  });
  it("frases curtas com pontuação ficam como estão", () => {
    const p = ["Oi.", "Tudo", "bem?"].map((texto, i) => ({ texto, ini_ms: i * 400, fim_ms: i * 400 + 350 }));
    expect(frasesParaBusca(p).map((f) => f.texto)).toEqual(["Oi.", "Tudo bem?"]);
  });
});
