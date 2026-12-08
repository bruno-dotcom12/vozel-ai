import { afterEach, describe, expect, it, vi } from "vitest";
import sharp from "sharp";
import { DEMOS } from "@/lib/engine/demo";
import { criarImagemDoPost } from "@/lib/imagem";
import { falhaQuePedeReserva, gerarImagemGemini, MODELO_GEMINI_IMAGEM, reservaGemini } from "@/lib/imagem/gemini";
import { ErroImagem, MSG_MODERACAO, MSG_OCUPADO } from "@/lib/imagem/openai";
import { itemDaLinha } from "@/lib/llm/custo";

const cora = DEMOS.find((d) => d.id === "cora")!;
const post = { ...cora.posts[0], direcao_capa: { cena: "A calm sculpture made of stacked stones catching soft morning light", estilo: "fotografia" as const } };
const marca = { nome: cora.brand.nome, dominio: cora.brand.dominio, paleta: cora.brand.paleta };
const imagem = { bytes: Buffer.from([0xff, 0xd8, 0xff, 1]), tipo: "image/jpeg" as const, uso: { entrada: 1, saida: 1 } };

function armazenamento(existentes: string[] = []) {
  const subidos: string[] = [];
  return { subidos, arm: { urlPublica: (c: string) => `https://cdn/${c}`, existe: async (c: string) => existentes.includes(c) || subidos.includes(c), subir: async (c: string) => void subidos.push(c) } };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("reserva da capa pelo Gemini", () => {
  it("só liga com IMAGEM_RESERVA=gemini e a chave do Gemini; nunca pelo LLM_PROVIDER", () => {
    expect(reservaGemini({ GEMINI_API_KEY: "g" })).toBeNull();
    expect(reservaGemini({ IMAGEM_RESERVA: "gemini" })).toBeNull();
    expect(reservaGemini({ LLM_PROVIDER: "gemini", GEMINI_API_KEY: "g" })).toBeNull();
    expect(reservaGemini({ IMAGEM_RESERVA: "gemini", GEMINI_API_KEY: "g" })).toEqual({ modelo: MODELO_GEMINI_IMAGEM, chave: "g" });
    expect(reservaGemini({ IMAGEM_RESERVA: "gemini", GEMINI_API_KEY: "g", GEMINI_IMAGE_MODEL: "gemini-3.1-flash-lite-image" })?.modelo).toBe("gemini-3.1-flash-lite-image");
  });

  it("só falha de serviço chama a reserva; recusa de conteúdo não", () => {
    expect(falhaQuePedeReserva(new ErroImagem(MSG_OCUPADO, 503))).toBe(true);
    expect(falhaQuePedeReserva(new ErroImagem(MSG_MODERACAO, 422))).toBe(false);
    expect(falhaQuePedeReserva(new Error("x"))).toBe(false);
  });

  it("OpenAI fora do ar: a capa sai pelo Gemini, em outro arquivo, com o modelo dito", async () => {
    const { arm, subidos } = armazenamento();
    const openai = vi.fn(async () => { throw new ErroImagem(MSG_OCUPADO, 503); });
    const gemini = vi.fn(async () => imagem);
    const r = await criarImagemDoPost({ post, brand: marca }, {
      llm: null, conferidor: null, armazenamento: arm, chaveOpenAI: "k", reserva: { modelo: MODELO_GEMINI_IMAGEM, chave: "g" }, geradores: { openai, gemini },
    });
    expect(openai).toHaveBeenCalledTimes(1);
    // R20: a capa do carrossel é em pé; a reserva recebe a mesma proporção.
    expect(gemini).toHaveBeenCalledWith(expect.stringMatching(/Absolutely no text/), { chave: "g", modelo: MODELO_GEMINI_IMAGEM, aspecto: "4:5", tamanho: { largura: 1024, altura: 1280 } });
    expect(r).toMatchObject({ modelo: MODELO_GEMINI_IMAGEM, cache: false });
    expect(subidos).toHaveLength(1);
    // A OpenAI segue fora: o mesmo post acha a capa da reserva e não gasta de novo.
    const r2 = await criarImagemDoPost({ post, brand: marca }, {
      llm: null, conferidor: null, armazenamento: arm, chaveOpenAI: "k", reserva: { modelo: MODELO_GEMINI_IMAGEM, chave: "g" }, geradores: { openai, gemini },
    });
    expect(r2).toMatchObject({ url: r.url, cache: true, modelo: MODELO_GEMINI_IMAGEM });
    expect(gemini).toHaveBeenCalledTimes(1);
  });

  it("sem reserva ou com recusa de conteúdo, o erro da OpenAI segue para a tela", async () => {
    const { arm } = armazenamento();
    const gemini = vi.fn(async () => imagem);
    const ocupado = vi.fn(async () => { throw new ErroImagem(MSG_OCUPADO, 503); });
    await expect(criarImagemDoPost({ post, brand: marca }, { llm: null, conferidor: null, armazenamento: arm, chaveOpenAI: "k", reserva: null, geradores: { openai: ocupado, gemini } }))
      .rejects.toMatchObject({ status: 503 });
    const recusa = vi.fn(async () => { throw new ErroImagem(MSG_MODERACAO, 422); });
    await expect(criarImagemDoPost({ post, brand: marca }, { llm: null, conferidor: null, armazenamento: arm, chaveOpenAI: "k", reserva: { modelo: MODELO_GEMINI_IMAGEM, chave: "g" }, geradores: { openai: recusa, gemini } }))
      .rejects.toMatchObject({ status: 422 });
    expect(gemini).not.toHaveBeenCalled();
  });

  it("chamada ao Gemini: chave no cabeçalho, saída de imagem 3:2 em 1K, JPEG 1536x1024 e custo no livro", async () => {
    const png = (await sharp({ create: { width: 1264, height: 848, channels: 3, background: "#336699" } }).png().toBuffer()).toString("base64");
    const f = vi.fn(async (...args: [string, RequestInit?]) => { void args; return new Response(JSON.stringify({
      candidates: [{ finishReason: "STOP", content: { parts: [{ text: "pensando", thought: true }, { inlineData: { mimeType: "image/png", data: png } }] } }],
      usageMetadata: { promptTokenCount: 385, candidatesTokenCount: 1120, thoughtsTokenCount: 420 },
    })); });
    const log = vi.spyOn(console, "info").mockImplementation(() => undefined);
    const img = await gerarImagemGemini("prompt", { chave: "g", fetch: f as unknown as typeof fetch });
    const [url, init] = f.mock.calls[0];
    expect(url).toBe(`https://generativelanguage.googleapis.com/v1beta/models/${MODELO_GEMINI_IMAGEM}:generateContent`);
    expect(url).not.toContain("g&");
    expect((init!.headers as Record<string, string>)["x-goog-api-key"]).toBe("g");
    expect(JSON.parse(String(init!.body)).generationConfig).toEqual({ responseModalities: ["IMAGE"], imageConfig: { aspectRatio: "3:2", imageSize: "1K" } });
    expect(await sharp(img.bytes).metadata()).toMatchObject({ format: "jpeg", width: 1536, height: 1024 });
    expect(img.uso).toEqual({ entrada: 385, saida: 1540 });
    const linha = log.mock.calls.map((c) => String(c[0])).find((l) => l.startsWith("[imagem] gemini"))!;
    const item = itemDaLinha(linha)!;
    expect(item).toMatchObject({ tipo: "imagem", modelo: MODELO_GEMINI_IMAGEM, desconhecido: false });
    // 385 x 0,50 + 1.540 x 60, por milhão.
    expect(item.dolares).toBeCloseTo(0.0926, 4);
  });

  it("recusa de segurança vira a mensagem de conteúdo; 429 e 5xx viram 'ocupado'; sem imagem, erro", async () => {
    const resp = (corpo: unknown, status = 200) => vi.fn(async () => new Response(JSON.stringify(corpo), { status })) as unknown as typeof fetch;
    await expect(gerarImagemGemini("p", { chave: "g", fetch: resp({ candidates: [{ finishReason: "IMAGE_SAFETY", content: { parts: [] } }] }) })).rejects.toMatchObject({ status: 422 });
    await expect(gerarImagemGemini("p", { chave: "g", fetch: resp({ promptFeedback: { blockReason: "PROHIBITED_CONTENT" } }) })).rejects.toMatchObject({ status: 422 });
    await expect(gerarImagemGemini("p", { chave: "g", fetch: resp({ error: {} }, 429) })).rejects.toMatchObject({ status: 503 });
    await expect(gerarImagemGemini("p", { chave: "g", fetch: resp({ error: {} }, 500) })).rejects.toMatchObject({ status: 503 });
    await expect(gerarImagemGemini("p", { chave: "g", fetch: resp({ candidates: [{ finishReason: "STOP", content: { parts: [{ text: "só texto" }] } }] }) })).rejects.toMatchObject({ status: 502 });
  });
});
