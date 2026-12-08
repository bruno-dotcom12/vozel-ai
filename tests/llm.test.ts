import { describe, expect, it } from "vitest";
import { parametrosDoPedido } from "@/lib/llm";

describe("parâmetros do pedido ao Claude", () => {
  const longo = "x".repeat(7000);

  it("Sonnet com instrução longa usa cache de prompt e esforço", () => {
    const p = parametrosDoPedido("claude-sonnet-5", { maxTokens: 32000, esforco: "low" }, longo, "oi");
    expect(p.system).toEqual([{ type: "text", text: longo, cache_control: { type: "ephemeral" } }]);
    expect(p.output_config).toEqual({ effort: "low" });
  });

  it("Haiku e instrução curta vão sem cache e sem esforço", () => {
    expect(parametrosDoPedido("claude-haiku-4-5", { maxTokens: 16000, esforco: "low" }, longo, "oi").system).toBe(longo);
    expect(parametrosDoPedido("claude-haiku-4-5", { maxTokens: 16000, esforco: "low" }, longo, "oi").output_config).toBeUndefined();
    expect(parametrosDoPedido("claude-sonnet-5", { maxTokens: 16000 }, "curto", "oi").system).toBe("curto");
    // Editor final: sem raciocínio antes da resposta (só fora do Haiku); os outros usos seguem como estavam.
    expect((parametrosDoPedido("claude-sonnet-5", { maxTokens: 8000, esforco: "low", semPensar: true }, "curto", "oi") as { thinking?: unknown }).thinking).toEqual({ type: "disabled" });
    expect(parametrosDoPedido("claude-sonnet-5", { maxTokens: 8000, esforco: "low" }, "curto", "oi")).not.toHaveProperty("thinking");
    expect(parametrosDoPedido("claude-haiku-4-5", { maxTokens: 8000, semPensar: true }, "curto", "oi")).not.toHaveProperty("thinking");
  });
});

describe("raciocínio na escrita da pauta", () => {
  it("ANTHROPIC_PENSAR_ESCRITA: adaptativo por padrão (o esforço decide), 0 desliga", async () => {
    const { pensarNaEscrita, parametrosComPrefixo } = await import("@/lib/llm");
    expect(pensarNaEscrita(undefined)).toBe("adaptativo");
    expect(pensarNaEscrita("0")).toBe(false);
    expect(pensarNaEscrita("2048")).toBe("adaptativo");
    const p = (pensar: false | "adaptativo") =>
      parametrosComPrefixo("claude-sonnet-5", { maxTokens: 32000, esforco: "low", pensarNaEscrita: pensar }, "S", "C", "P") as ReturnType<typeof parametrosComPrefixo> & { thinking?: unknown };
    expect(p("adaptativo").thinking).toEqual({ type: "adaptive" });
    expect(p("adaptativo").output_config).toEqual({ effort: "low" });
    expect(p(false).thinking).toEqual({ type: "disabled" });
    // O sistema fica 1 hora no cache; o CONTEXTO da conta, 5 minutos.
    expect(p("adaptativo").system[0].cache_control).toEqual({ type: "ephemeral", ttl: "1h" });
    expect(p("adaptativo").messages[0].content[0].cache_control).toEqual({ type: "ephemeral" });
  });
});

describe("Sonnet 5.5", () => {
  it("sem raciocínio vira between_tools (disabled dá 400), com o fallback do servidor; o 5 segue como estava", async () => {
    const { parametrosDoPedido, parametrosComPrefixo, erroDeRecusa, modeloNovo } = await import("@/lib/llm");
    expect(modeloNovo("claude-sonnet-5-5")).toBe(true);
    expect(modeloNovo("claude-sonnet-5")).toBe(false);
    const p55 = parametrosDoPedido("claude-sonnet-5-5", { maxTokens: 8000, esforco: "low", semPensar: true }, "curto", "oi") as { thinking?: unknown; fallbacks?: unknown };
    expect(p55.thinking).toEqual({ type: "between_tools" });
    expect(p55.fallbacks).toBe("default");
    const p5 = parametrosDoPedido("claude-sonnet-5", { maxTokens: 8000, semPensar: true }, "curto", "oi") as { fallbacks?: unknown };
    expect(p5).not.toHaveProperty("fallbacks");
    const escrita = parametrosComPrefixo("claude-sonnet-5-5", { maxTokens: 32000, esforco: "low", pensarNaEscrita: false }, "S", "C", "P") as { thinking?: unknown; fallbacks?: unknown };
    expect(escrita.thinking).toEqual({ type: "between_tools" });
    expect(escrita.fallbacks).toBe("default");
    // Recusa do classificador: erro com a categoria, antes de ler o conteúdo.
    expect(erroDeRecusa({ stop_details: { category: "cyber" } }).message).toBe("Claude recusou a solicitação (cyber)");
    expect(erroDeRecusa({}).message).toBe("Claude recusou a solicitação");
  });
});

