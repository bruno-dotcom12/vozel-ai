// Rodada 18 (Lente), Frente D: o Gemini que assiste a vídeo aceita raciocínio "low" (thinkingLevel) para tarefa de classificação, e o radar, que não
// pede, segue com o padrão do modelo.
import { describe, expect, it, vi } from "vitest";
import { gerarComVideoGemini } from "@/lib/llm/gemini-video";

const resposta = () => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: "{}" }] } }], usageMetadata: { promptTokenCount: 1000, candidatesTokenCount: 100 } }), { status: 200 });
const arquivo = { name: "files/x", uri: "https://exemplo/x" };

describe("gerarComVideoGemini: raciocínio", () => {
  it("raciocinio low vai como thinkingConfig.thinkingLevel", async () => {
    const f = vi.fn(async () => resposta());
    await gerarComVideoGemini(arquivo, "video/mp4", "s", "p", { chave: "k", modelo: "gemini-3.8-flash", raciocinio: "low", fetch: f as unknown as typeof fetch });
    const corpo = JSON.parse((f.mock.calls[0] as unknown as [string, { body: string }])[1].body);
    expect(corpo.generationConfig.thinkingConfig).toEqual({ thinkingLevel: "low" });
  });

  it("sem pedir, nada de thinkingConfig: o radar segue como era", async () => {
    const f = vi.fn(async () => resposta());
    await gerarComVideoGemini(arquivo, "video/mp4", "s", "p", { chave: "k", modelo: "gemini-3.8-flash", fetch: f as unknown as typeof fetch });
    const corpo = JSON.parse((f.mock.calls[0] as unknown as [string, { body: string }])[1].body);
    expect(corpo.generationConfig.thinkingConfig).toBeUndefined();
  });
});
