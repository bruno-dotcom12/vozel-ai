import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DIMENSOES_EMBEDDING, ESPERAS_429_MS, gerarEmbedding, gerarEmbeddings, lerRetryAfter, provedorEmbeddings } from "@/lib/memoria/embeddings";
import { custoDoLog } from "@/lib/llm/custo";


function respostaFalsa(qtd: number, tokens = 12, dim = DIMENSOES_EMBEDDING) {
  // Fora de ordem de propósito: o código ordena pelo index.
  const data = Array.from({ length: qtd }, (_, i) => ({ object: "embedding", embedding: Array.from({ length: dim }, () => i / 10), index: i })).reverse();
  return new Response(JSON.stringify({ object: "list", data, model: "x", usage: { total_tokens: tokens } }), { status: 200, headers: { "content-type": "application/json" } });
}

let info: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  vi.stubEnv("DEMO_MODE", "");
  vi.stubEnv("EMBEDDINGS_PROVIDER", "");
  vi.stubEnv("EMBEDDINGS_MODEL", "");
  vi.stubEnv("VOYAGE_API_KEY", "");
  vi.stubEnv("OPENAI_API_KEY", "");
  info = vi.spyOn(console, "info").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("embeddings sem chave", () => {
  it("devolve null e não chama a rede", async () => {
    const f = vi.fn();
    vi.stubGlobal("fetch", f);
    expect(provedorEmbeddings()).toBeNull();
    expect(await gerarEmbeddings(["a"], "documento")).toBeNull();
    vi.stubEnv("EMBEDDINGS_PROVIDER", "openai");
    vi.stubEnv("VOYAGE_API_KEY", "voy-teste"); // chave do outro provedor não vale
    expect(await gerarEmbedding("a", "consulta")).toBeNull();
    vi.stubEnv("EMBEDDINGS_PROVIDER", "voyage");
    vi.stubEnv("DEMO_MODE", "1");
    expect(await gerarEmbedding("a", "consulta")).toBeNull();
    expect(f).not.toHaveBeenCalled();
  });
});

describe("Voyage (padrão)", () => {
  it("manda voyage-4 com 1024 dimensões e input_type document ou query, e loga o custo", async () => {
    vi.stubEnv("VOYAGE_API_KEY", "voy-teste");
    const f = vi.fn(async (_url: string, init: RequestInit) => respostaFalsa((JSON.parse(String(init.body)).input as string[]).length));
    vi.stubGlobal("fetch", f);
    const v = await gerarEmbeddings(["Primeiro   texto ", "Segundo"], "documento");
    expect(v).toHaveLength(2);
    expect(v![0][0]).toBe(0);
    expect(v![1][0]).toBe(0.1);
    const [url, init] = f.mock.calls[0];
    expect(url).toBe("https://api.voyageai.com/v1/embeddings");
    expect((init.headers as Record<string, string>).authorization).toBe("Bearer voy-teste");
    expect(JSON.parse(String(init.body))).toEqual({ model: "voyage-4", input: ["Primeiro texto", "Segundo"], input_type: "document", output_dimension: 1024 });
    await gerarEmbedding("o que buscar", "consulta");
    expect(JSON.parse(String(f.mock.calls[1][1].body)).input_type).toBe("query");
    expect(info.mock.calls.flat().join("\n")).toMatch(/\[ia\] embeddings voyage-4 tokens=12 \d+ms/);
  });

  it("resposta com dimensão errada, HTTP de erro ou rede fora viram null", async () => {
    vi.stubEnv("VOYAGE_API_KEY", "voy-teste");
    vi.stubGlobal("fetch", vi.fn(async () => respostaFalsa(1, 5, 512)));
    expect(await gerarEmbedding("a", "documento")).toBeNull();
    vi.stubGlobal("fetch", vi.fn(async () => new Response("erro", { status: 500 })));
    expect(await gerarEmbedding("a", "documento")).toBeNull();
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("fetch failed"); }));
    expect(await gerarEmbedding("a", "documento")).toBeNull();
  });
});

describe("limite de taxa (429)", () => {
  const limite = (headers: Record<string, string> = {}) => new Response("limite", { status: 429, headers });
  beforeEach(() => {
    vi.stubEnv("VOYAGE_API_KEY", "voy-teste");
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
  });
  afterEach(() => vi.useRealTimers());

  it("tenta de novo depois de 20 s e 40 s e devolve o vetor quando passa", async () => {
    const f = vi.fn().mockResolvedValueOnce(limite()).mockResolvedValueOnce(limite()).mockResolvedValueOnce(respostaFalsa(2));
    vi.stubGlobal("fetch", f);
    let pronto = false;
    const p = gerarEmbeddings(["a", "b"], "documento").then((v) => { pronto = true; return v; });
    await vi.advanceTimersByTimeAsync(19_999);
    expect(f).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(f).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(39_999);
    expect(f).toHaveBeenCalledTimes(2);
    expect(pronto).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(await p).toHaveLength(2);
    expect(f).toHaveBeenCalledTimes(3);
  });

  it("respeita o Retry-After em segundos", async () => {
    const f = vi.fn().mockResolvedValueOnce(limite({ "retry-after": "3" })).mockResolvedValueOnce(respostaFalsa(1));
    vi.stubGlobal("fetch", f);
    const p = gerarEmbedding("a", "documento");
    await vi.advanceTimersByTimeAsync(2_999);
    expect(f).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(await p).toHaveLength(1024);
  });

  it("depois de 2 novas tentativas desiste e devolve null (quem chama grava sem vetor)", async () => {
    const f = vi.fn(async () => limite());
    vi.stubGlobal("fetch", f);
    const p = gerarEmbedding("a", "documento");
    await vi.advanceTimersByTimeAsync(60_000);
    expect(await p).toBeNull();
    expect(f).toHaveBeenCalledTimes(3);
  });

  it("vários textos vão numa chamada só", async () => {
    const f = vi.fn(async (_url: string, init: RequestInit) => respostaFalsa((JSON.parse(String(init.body)).input as string[]).length));
    vi.stubGlobal("fetch", f);
    expect(await gerarEmbeddings(Array.from({ length: 50 }, (_, i) => `texto ${i}`), "documento")).toHaveLength(50);
    expect(f).toHaveBeenCalledTimes(1);
  });

  it("lerRetryAfter aceita segundos e data HTTP", () => {
    expect(lerRetryAfter("7")).toBe(7000);
    expect(lerRetryAfter(new Date(Date.now() + 5000).toUTCString(), Date.now())).toBeGreaterThan(3000);
    expect(lerRetryAfter(null)).toBeNull();
    expect(lerRetryAfter("amanhã")).toBeNull();
    expect(ESPERAS_429_MS).toEqual([20_000, 40_000]);
  });
});

describe("OpenAI", () => {
  it("manda text-embedding-3-small com dimensions 1024", async () => {
    vi.stubEnv("EMBEDDINGS_PROVIDER", "openai");
    vi.stubEnv("OPENAI_API_KEY", "sk-openai");
    const f = vi.fn(async () => respostaFalsa(1, 7));
    vi.stubGlobal("fetch", f);
    expect(provedorEmbeddings()).toMatchObject({ nome: "openai", modelo: "text-embedding-3-small" });
    const v = await gerarEmbedding("texto", "consulta");
    expect(v).toHaveLength(1024);
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.openai.com/v1/embeddings");
    expect((init.headers as Record<string, string>).authorization).toBe("Bearer sk-openai");
    expect(JSON.parse(String(init.body))).toEqual({ model: "text-embedding-3-small", input: ["texto"], dimensions: 1024 });
  });
});

describe("custo dos embeddings no log", () => {
  it("entra no total pelo preço do modelo", () => {
    const r = custoDoLog("[ia] embeddings voyage-4 tokens=1000000 120ms\n[ia] embeddings text-embedding-3-small tokens=500000 90ms");
    expect(r.itens.map((i) => i.tipo)).toEqual(["embeddings", "embeddings"]);
    expect(r.total).toBeCloseTo(0.06 + 0.01, 6);
    expect(r.desconhecidos).toEqual([]);
  });
});
