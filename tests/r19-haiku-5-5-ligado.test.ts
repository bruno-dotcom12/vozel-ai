import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Rodada 19, Onda 2 (Lente): decisão do Bruno de 07/10, depois da banca de docs/rodada-19/lente-haiku-5-5.md. Quatro tarefas rápidas passam para o
// Claude Haiku 5.5 pelo código (tiques, agrupar histórias da memória, análise de mídia e a reserva da conferência de imagem), por cima do
// ANTHROPIC_MODEL da Vercel (que é claude-haiku-4-5 em produção e segue valendo para as outras rápidas). Juiz de fidelidade, avaliador e validação ficam.

const create = vi.fn();
const stream = vi.fn();
vi.mock("@anthropic-ai/sdk", () => ({
  default: class {
    messages = { create, stream };
  },
}));

import { conferidorDaCapa } from "@/lib/imagem/conferir";
import { modeloDoUso, provedorConfigurado, TAREFAS_NO_HAIKU_55 } from "@/lib/llm";
import { itemDaLinha } from "@/lib/llm/custo";
import { definirGravadorDoLivro, type LinhaDoLivro } from "@/lib/llm/livro";
import { registrarLinhaIa } from "@/lib/llm/medidor";
import { gruposDoModelo, PRAZO_HISTORIAS_MS } from "@/lib/memoria/historias";

const H55 = "claude-haiku-5-5";
const H45 = "claude-haiku-4-5";
const COM_RESERVA = `claude:${H55}+claude:${H45}`;

beforeEach(() => {
  vi.stubEnv("DEMO_MODE", "");
  vi.stubEnv("LLM_PROVIDER", "claude");
  vi.stubEnv("ANTHROPIC_API_KEY", "sk-teste");
  vi.stubEnv("GEMINI_API_KEY", "");
  vi.stubEnv("ANTHROPIC_MODEL", "");
  vi.stubEnv("ANTHROPIC_MODEL_RAPIDO", "");
  vi.stubEnv("ANTHROPIC_EFFORT_RAPIDO", "");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  vi.useRealTimers();
  create.mockReset();
  stream.mockReset();
  definirGravadorDoLivro(undefined);
});

describe("as quatro tarefas decididas", () => {
  it("são estas, e só estas", () => {
    expect([...TAREFAS_NO_HAIKU_55].sort()).toEqual(["agrupar-historias", "conferir-imagem", "gancho-seletor", "midias", "tiques"]);
  });

  it.each(TAREFAS_NO_HAIKU_55)("%s: o padrão é o Haiku 5.5, com e sem o ANTHROPIC_MODEL da Vercel", (tarefa) => {
    expect(modeloDoUso("rapido", {}, tarefa)).toBe(H55);
    expect(modeloDoUso("rapido", { ANTHROPIC_MODEL: H45 }, tarefa)).toBe(H55);
    expect(modeloDoUso("rapido", { ANTHROPIC_MODEL: "claude-sonnet-5-5" }, tarefa)).toBe(H55);
  });

  it.each(TAREFAS_NO_HAIKU_55)("%s: o cliente que o código entrega é o Haiku 5.5, com o Haiku 4.5 de reserva para a recusa", (tarefa) => {
    expect(provedorConfigurado("rapido", tarefa)?.nome).toBe(COM_RESERVA);
    vi.stubEnv("ANTHROPIC_MODEL", H45);
    expect(provedorConfigurado("rapido", tarefa)?.nome).toBe(COM_RESERVA);
  });

  it("a reserva é o modelo que a rápida tinha (o ANTHROPIC_MODEL da Vercel), nunca o próprio Haiku 5.5", () => {
    vi.stubEnv("ANTHROPIC_MODEL", "claude-sonnet-5-5");
    expect(provedorConfigurado("rapido", "tiques")?.nome).toBe(`claude:${H55}+claude:claude-sonnet-5-5`);
    vi.stubEnv("ANTHROPIC_MODEL", H55);
    expect(provedorConfigurado("rapido", "tiques")?.nome).toBe(COM_RESERVA);
  });
});

describe("as outras rápidas não mudam", () => {
  it("sem tarefa, ou com tarefa fora das quatro, vale o ANTHROPIC_MODEL e, sem ele, o Haiku 4.5", () => {
    expect(modeloDoUso("rapido", {})).toBe(H45);
    expect(modeloDoUso("rapido", { ANTHROPIC_MODEL: H45 })).toBe(H45);
    expect(modeloDoUso("rapido", { ANTHROPIC_MODEL: "claude-modelo-x" })).toBe("claude-modelo-x");
    for (const t of ["portugues", "entrevista", "video-gancho", "respostas", "regras-por-conta", "reuniao", "radar", "checagem-ia"]) {
      expect(modeloDoUso("rapido", { ANTHROPIC_MODEL: H45 }, t), t).toBe(H45);
      expect(provedorConfigurado("rapido", t)?.nome, t).toBe(`claude:${H45}`);
    }
    expect(provedorConfigurado("rapido")?.nome).toBe(`claude:${H45}`);
  });

  it("os outros usos seguem como estavam: Sonnet 5.5 nos posts, no editor, no contexto e na memória", () => {
    expect(provedorConfigurado("posts")?.nome).toBe("claude:claude-sonnet-5-5");
    expect(provedorConfigurado("editor")?.nome).toBe("claude:claude-sonnet-5-5");
    expect(provedorConfigurado("contexto")?.nome).toBe("claude:claude-sonnet-5-5");
    expect(provedorConfigurado("memoria")?.nome).toBe("claude:claude-sonnet-5-5");
    // Uma tarefa dita fora do "rapido" não puxa o Haiku 5.5.
    expect(provedorConfigurado("posts", "tiques")?.nome).toBe("claude:claude-sonnet-5-5");
  });
});

describe("voltar atrás sem deploy de código", () => {
  it("ANTHROPIC_MODEL_<TAREFA> volta uma tarefa só (hífen vira sublinhado)", () => {
    expect(modeloDoUso("rapido", { ANTHROPIC_MODEL_TIQUES: H45 }, "tiques")).toBe(H45);
    expect(modeloDoUso("rapido", { ANTHROPIC_MODEL_TIQUES: H45 }, "midias")).toBe(H55);
    expect(modeloDoUso("rapido", { ANTHROPIC_MODEL_AGRUPAR_HISTORIAS: H45 }, "agrupar-historias")).toBe(H45);
    expect(modeloDoUso("rapido", { ANTHROPIC_MODEL_CONFERIR_IMAGEM: H45 }, "conferir-imagem")).toBe(H45);
    vi.stubEnv("ANTHROPIC_MODEL_MIDIAS", H45);
    expect(provedorConfigurado("rapido", "midias")?.nome).toBe(`claude:${H45}`);
    expect(provedorConfigurado("rapido", "tiques")?.nome).toBe(COM_RESERVA);
  });

  it("ANTHROPIC_MODEL_RAPIDO volta (ou troca) todas as rápidas de uma vez, por cima do padrão das quatro; a da tarefa vence a dela", () => {
    expect(modeloDoUso("rapido", { ANTHROPIC_MODEL_RAPIDO: H45 }, "tiques")).toBe(H45);
    expect(modeloDoUso("rapido", { ANTHROPIC_MODEL_RAPIDO: H45 })).toBe(H45);
    expect(modeloDoUso("rapido", { ANTHROPIC_MODEL_RAPIDO: H45, ANTHROPIC_MODEL_TIQUES: H55 }, "tiques")).toBe(H55);
    expect(modeloDoUso("rapido", { ANTHROPIC_MODEL_RAPIDO: H55 }, "portugues")).toBe(H55);
  });
});

describe("o cliente do Haiku 5.5 nessas tarefas é a configuração que venceu na banca", () => {
  const usoOk = { input_tokens: 100, output_tokens: 20 };

  it("texto (tiques, agrupar): esforço low, raciocínio adaptativo (nada de thinking no pedido), 30% a mais de max_tokens e o espaço do raciocínio, sem fallbacks", async () => {
    stream.mockReturnValue({ on: () => undefined, finalMessage: async () => ({ stop_reason: "end_turn", usage: usoOk, content: [{ type: "text", text: "{}" }], model: H55 }) });
    vi.spyOn(console, "info").mockImplementation(() => undefined);
    await provedorConfigurado("rapido", "tiques")!.gerar("sistema", "pedido");
    const p = stream.mock.calls[0][0];
    expect(p).toMatchObject({ model: H55, max_tokens: 22800, output_config: { effort: "low" } });
    expect(p).not.toHaveProperty("thinking");
    expect(p).not.toHaveProperty("fallbacks");
    expect(p).not.toHaveProperty("temperature");
  });

  it("visão (mídias, conferência): esforço low, raciocínio desligado, sem temperatura, 7.800 tokens", async () => {
    create.mockResolvedValue({ stop_reason: "end_turn", usage: usoOk, content: [{ type: "text", text: "{}" }], model: H55 });
    vi.spyOn(console, "info").mockImplementation(() => undefined);
    await provedorConfigurado("rapido", "midias")!.gerarComAnexos!("sistema", "pedido", [{ mime: "image/jpeg", dadosBase64: "AAAA" }], { temperatura: 0 });
    const p = create.mock.calls[0][0];
    expect(p).toMatchObject({ model: H55, max_tokens: 7800, output_config: { effort: "low" }, thinking: { type: "disabled" } });
    expect(p).not.toHaveProperty("temperature");
    expect(p).not.toHaveProperty("fallbacks");
  });

  it("a recusa do classificador na tarefa troca para o Haiku 4.5 e a chamada sai", async () => {
    vi.spyOn(console, "info").mockImplementation(() => undefined);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    stream
      .mockReturnValueOnce({ on: () => undefined, finalMessage: async () => ({ stop_reason: "refusal", stop_details: { category: "general_harms" }, usage: usoOk, content: [], model: H55 }) })
      .mockReturnValueOnce({ on: () => undefined, finalMessage: async () => ({ stop_reason: "end_turn", usage: usoOk, content: [{ type: "text", text: "da reserva" }], model: H45 }) });
    expect(await provedorConfigurado("rapido", "tiques")!.gerar("s", "p")).toBe("da reserva");
    expect(stream.mock.calls.map((c) => c[0].model)).toEqual([H55, H45]);
  });
});

describe("a conferência da capa: o Gemini segue o padrão, o Haiku 5.5 é a reserva", () => {
  it("sem o Gemini, quem confere é o Haiku 5.5 (com o 4.5 de reserva)", () => {
    expect(conferidorDaCapa({})?.nome).toBe(COM_RESERVA);
    expect(conferidorDaCapa({ GEMINI_API_KEY: "g" })?.nome).toBe(COM_RESERVA);
  });

  it("IMAGEM_CONFERIR=gemini: o Gemini 3.8 Flash confere e cai no Haiku 5.5", () => {
    expect(conferidorDaCapa({ IMAGEM_CONFERIR: "gemini", GEMINI_API_KEY: "g" })?.nome).toBe(`gemini:gemini-3.8-flash+${COM_RESERVA}`);
  });
});

describe("agrupar histórias da memória: o prazo sobe de 6 para 10 s", () => {
  it("PRAZO_HISTORIAS_MS é 10 s e a resposta de 8 s ainda entra", async () => {
    expect(PRAZO_HISTORIAS_MS).toBe(10_000);
    vi.useFakeTimers();
    const llm = { nome: "x", gerar: () => new Promise<string>((ok) => setTimeout(() => ok('{"grupos":[["a","b"]]}'), 8_000)) };
    const r = gruposDoModelo([{ id: "a", texto: "um" }, { id: "b", texto: "dois" }], llm);
    await vi.advanceTimersByTimeAsync(8_001);
    expect(await r).toEqual([["a", "b"]]);
  });

  it("passou de 10 s: null, e o chamador cai na comparação de palavras", async () => {
    vi.useFakeTimers();
    const llm = { nome: "x", gerar: () => new Promise<string>((ok) => setTimeout(() => ok('{"grupos":[["a","b"]]}'), 11_000)) };
    const r = gruposDoModelo([{ id: "a", texto: "um" }, { id: "b", texto: "dois" }], llm);
    await vi.advanceTimersByTimeAsync(10_001);
    expect(await r).toBeNull();
  });
});

describe("os pontos de chamada pedem a tarefa (e só eles)", () => {
  const ler = (f: string) => readFileSync(path.join(process.cwd(), f), "utf8");
  const chamadas = (f: string, tarefa: string) => ler(f).split(`provedorConfigurado("rapido", "${tarefa}")`).length - 1;
  const semTarefa = (f: string) => ler(f).split('provedorConfigurado("rapido")').length - 1;

  it("tiques: os três do motor e o do ajuste de post; o português e o resto do motor seguem sem tarefa", () => {
    expect(chamadas("src/lib/engine/index.ts", "tiques")).toBe(3);
    expect(chamadas("src/app/api/conta/posts/ajustar/route.ts", "tiques")).toBe(1);
    const motor = ler("src/lib/engine/index.ts");
    expect(motor).toMatch(/`tiques\$\{rotulo\}`, \(\) => corrigirTiques\(lista, provedorConfigurado\("rapido", "tiques"\)/);
    expect(motor).toMatch(/"tiques dos roteiros", \(\) => corrigirTiquesDosRoteiros\(lista, provedorConfigurado\("rapido", "tiques"\)/);
    expect(motor).toMatch(/"tiques do lote", \(\) => corrigirTiques\(c\.posts, provedorConfigurado\("rapido", "tiques"\)/);
    expect(motor.match(/revisarPortugues\([^)]*provedorConfigurado\("rapido"\)/g)?.length).toBeGreaterThanOrEqual(4);
  });

  it("memória: só o agrupamento; a extração segue sem tarefa", () => {
    expect(chamadas("src/lib/memoria/index.ts", "agrupar-historias")).toBe(1);
    expect(semTarefa("src/lib/memoria/index.ts")).toBe(1);
  });

  it("mídias: a análise e a checagem de que ela existe", () => {
    expect(chamadas("src/lib/midias/index.ts", "midias")).toBe(2);
    expect(semTarefa("src/lib/midias/index.ts")).toBe(0);
  });

  it("conferência da capa: a reserva", () => {
    expect(chamadas("src/lib/imagem/conferir.ts", "conferir-imagem")).toBe(1);
    expect(semTarefa("src/lib/imagem/conferir.ts")).toBe(0);
  });

  it("as outras rápidas não ganharam tarefa", () => {
    for (const f of ["src/lib/video/gancho-ia.ts", "src/lib/video/ajuste-ia.ts", "src/lib/video/index.ts", "src/lib/publicacao/index.ts", "src/lib/respostas/index.ts", "src/lib/entrevista/index.ts", "src/lib/entrevista/conversa.ts", "src/lib/reuniao/index.ts", "src/lib/radar/analise.ts", "src/lib/aprendizado/regras.ts", "src/lib/qualidade/checagem-ia.ts"]) {
      expect(ler(f), f).not.toMatch(/provedorConfigurado\("rapido", "(tiques|agrupar-historias|midias|conferir-imagem)"\)/);
    }
  });
});

describe("o livro de custos (custos_ia) grava o Haiku 5.5 pelo preço dele", () => {
  beforeEach(() => vi.stubEnv("NEXT_RUNTIME", "nodejs"));

  it("a linha de uso do Haiku 5.5 entra com o modelo e o preço da faixa, sem marcar como desconhecido", async () => {
    const linhas: LinhaDoLivro[] = [];
    definirGravadorDoLivro(async (l) => { linhas.push(...l); });
    vi.spyOn(console, "info").mockImplementation(() => undefined);
    registrarLinhaIa("[ia] gerar claude-haiku-5-5 entrada=2000 saida=500 cache_leitura=1000 90ms");
    registrarLinhaIa("[ia] anexos claude-haiku-5-5 entrada=150000 saida=100 5ms");
    await new Promise((r) => setTimeout(r, 0));
    expect(linhas.map((l) => l.modelo)).toEqual([H55, H55]);
    expect(linhas[0].usd).toBeCloseTo((2000 * 0.1 + 500 * 0.5 + 1000 * 0.01) / 1e6, 6);
    // Acima de 100 mil tokens no pedido o preço é o da faixa de cima.
    expect(linhas[1].usd).toBeCloseTo((150_000 * 0.5 + 100 * 2.5) / 1e6, 6);
    expect(linhas.every((l) => !("desconhecido" in l.extras))).toBe(true);
    expect(itemDaLinha("[ia] gerar claude-haiku-5-5 entrada=1 saida=1")!.desconhecido).toBe(false);
  });
});

describe("gancho do vídeo no Sonnet 5.5 (banca cega de 11/10 da R22)", () => {
  it("o padrão da tarefa gancho-video é o Sonnet 5.5; a variável própria troca sem deploy", () => {
    expect(modeloDoUso("rapido", {}, "gancho-video")).toBe("claude-sonnet-5-5");
    expect(modeloDoUso("rapido", { ANTHROPIC_MODEL: "claude-haiku-4-5" }, "gancho-video")).toBe("claude-sonnet-5-5");
    expect(modeloDoUso("rapido", { ANTHROPIC_MODEL_GANCHO_VIDEO: "claude-haiku-5-5" }, "gancho-video")).toBe("claude-haiku-5-5");
    expect(modeloDoUso("rapido", {}, "outra-coisa")).toBe("claude-haiku-4-5");
  });
});
