import { afterEach, describe, expect, it, vi } from "vitest";
import { provedorConfigurado } from "@/lib/llm";

// Rodada 7: a GEMINI_API_KEY está na Vercel para a análise de vídeo do radar. Ela nunca pode trocar o motor dos posts.
describe("provedorConfigurado", () => {
  afterEach(() => vi.unstubAllEnvs());
  const env = (e: Record<string, string>) => {
    vi.stubEnv("DEMO_MODE", "0");
    for (const k of ["LLM_PROVIDER", "GEMINI_API_KEY", "ANTHROPIC_API_KEY"]) vi.stubEnv(k, e[k] ?? "");
  };
  const nome = () => provedorConfigurado("posts")?.constructor.name ?? null;

  it("sem LLM_PROVIDER, com as duas chaves, usa Claude", () => {
    env({ GEMINI_API_KEY: "g", ANTHROPIC_API_KEY: "a" });
    expect(nome()).toBe("ClaudeLLM");
  });
  it("com LLM_PROVIDER=claude e as duas chaves, usa Claude", () => {
    env({ LLM_PROVIDER: "claude", GEMINI_API_KEY: "g", ANTHROPIC_API_KEY: "a" });
    expect(nome()).toBe("ClaudeLLM");
  });
  it("só a chave do Gemini não liga o Gemini no motor: fica sem provedor (modo local)", () => {
    env({ GEMINI_API_KEY: "g" });
    expect(nome()).toBeNull();
    env({ LLM_PROVIDER: "claude", GEMINI_API_KEY: "g" });
    expect(nome()).toBeNull();
  });
  it("valor desconhecido em LLM_PROVIDER cai no Claude", () => {
    env({ LLM_PROVIDER: "openai", GEMINI_API_KEY: "g", ANTHROPIC_API_KEY: "a" });
    expect(nome()).toBe("ClaudeLLM");
  });
  it("o Gemini só escreve posts com LLM_PROVIDER=gemini dito de propósito", () => {
    env({ LLM_PROVIDER: "gemini", GEMINI_API_KEY: "g", ANTHROPIC_API_KEY: "a" });
    expect(nome()).toBe("GeminiLLM");
  });
});
