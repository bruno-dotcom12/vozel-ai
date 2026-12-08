import { describe, expect, it, vi } from "vitest";
import {
  comReservaNaRecusa,
  ehRecusa,
  erroDeRecusa,
  fatorDeTokens,
  haiku55,
  modeloDoUso,
  modeloNovo,
  parametrosComAnexos,
  parametrosComPrefixo,
  parametrosDoPedido,
  semRaciocinio,
  temFallbackDoServidor,
  type LLM,
} from "@/lib/llm";
import { custoDoLog, dolaresDeTexto, itemDaLinha } from "@/lib/llm/custo";

// Rodada 19 (Lente): o cliente aceita o Haiku 5.5 como a documentação manda (platform.claude.com/docs/en/models/haiku-5-5,
// consultada em 07/10/2026): thinking adaptativo ligado por padrão e contado no max_tokens; "disabled" vale em effort
// low, medium e high; temperature só 1 e top_p só 0,99 (omitir); sem fallback no servidor; tokenizador com 30% mais
// tokens; preço por faixa de 100 mil tokens do pedido. Nada muda de modelo por padrão.

type Pedido = Record<string, unknown> & { thinking?: unknown; fallbacks?: unknown; output_config?: unknown; max_tokens: number; temperature?: unknown };
const pedido = (modelo: string, op: Parameters<typeof parametrosDoPedido>[1], sistema = "curto", prompt = "oi") => parametrosDoPedido(modelo, op, sistema, prompt) as unknown as Pedido;

describe("reconhecer o modelo", () => {
  it("haiku55 só casa o Haiku 5.5; o 4.5 e o Sonnet 5.5 não", () => {
    expect(haiku55("claude-haiku-5-5")).toBe(true);
    expect(haiku55("claude-haiku-4-5")).toBe(false);
    expect(haiku55("claude-haiku-4-5-20251001")).toBe(false);
    expect(haiku55("claude-sonnet-5-5")).toBe(false);
  });

  it("o fallback do servidor existe no Sonnet 5.5 e no Opus 5.5, não no Haiku 5.5 nem nos antigos", () => {
    expect(temFallbackDoServidor("claude-sonnet-5-5")).toBe(true);
    expect(temFallbackDoServidor("claude-opus-5-5")).toBe(true);
    expect(temFallbackDoServidor("claude-haiku-5-5")).toBe(false);
    expect(temFallbackDoServidor("claude-haiku-4-5")).toBe(false);
    expect(temFallbackDoServidor("claude-sonnet-5")).toBe(false);
  });

  it("a família 5.5 (temperatura fora do padrão dá 400) inclui o Haiku 5.5", () => {
    expect(modeloNovo("claude-haiku-5-5")).toBe(true);
    expect(modeloNovo("claude-haiku-4-5")).toBe(false);
  });

  it("sem raciocínio: Sonnet 5.5 usa between_tools, Haiku 5.5 usa disabled (o between_tools é só do Sonnet 5.5)", () => {
    expect(semRaciocinio("claude-sonnet-5-5")).toEqual({ thinking: { type: "between_tools" } });
    expect(semRaciocinio("claude-haiku-5-5")).toEqual({ thinking: { type: "disabled" } });
    expect(semRaciocinio("claude-sonnet-5")).toEqual({ thinking: { type: "disabled" } });
  });
});

describe("pedido ao Haiku 5.5", () => {
  it("nunca manda fallbacks nem between_tools", () => {
    const p = pedido("claude-haiku-5-5", { maxTokens: 8000, esforco: "low", semPensar: true });
    expect(p).not.toHaveProperty("fallbacks");
    expect(p.thinking).toEqual({ type: "disabled" });
  });

  it("manda o esforço (o Haiku 5.5 é o primeiro Haiku com effort); o 4.5 segue sem", () => {
    expect(pedido("claude-haiku-5-5", { maxTokens: 8000, esforco: "low" }).output_config).toEqual({ effort: "low" });
    expect(pedido("claude-haiku-4-5", { maxTokens: 8000, esforco: "low" })).not.toHaveProperty("output_config");
  });

  it("sem pedir nada de raciocínio, não manda thinking (o adaptativo já vem ligado); pensar manda adaptive", () => {
    expect(pedido("claude-haiku-5-5", { maxTokens: 8000, esforco: "low" })).not.toHaveProperty("thinking");
    expect(pedido("claude-haiku-5-5", { maxTokens: 8000, esforco: "low", pensar: true }).thinking).toEqual({ type: "adaptive" });
  });

  it("o raciocínio conta no max_tokens: tokenizador +30% e espaço por esforço; desligado, só o +30%", () => {
    expect(fatorDeTokens("claude-haiku-5-5")).toBe(1.3);
    expect(fatorDeTokens("claude-haiku-4-5")).toBe(1);
    expect(fatorDeTokens("claude-sonnet-5-5")).toBe(1);
    expect(pedido("claude-haiku-5-5", { maxTokens: 6000, esforco: "low" }).max_tokens).toBe(7800 + 2000);
    expect(pedido("claude-haiku-5-5", { maxTokens: 6000, esforco: "medium" }).max_tokens).toBe(7800 + 4000);
    expect(pedido("claude-haiku-5-5", { maxTokens: 6000, esforco: "high" }).max_tokens).toBe(7800 + 8000);
    // Sem esforço dito, o padrão do modelo é medium.
    expect(pedido("claude-haiku-5-5", { maxTokens: 6000 }).max_tokens).toBe(7800 + 4000);
    expect(pedido("claude-haiku-5-5", { maxTokens: 6000, esforco: "low", semPensar: true }).max_tokens).toBe(7800);
    expect(pedido("claude-haiku-4-5", { maxTokens: 6000 }).max_tokens).toBe(6000);
    expect(pedido("claude-sonnet-5-5", { maxTokens: 6000, esforco: "low" }).max_tokens).toBe(6000);
  });

  it("o cache do sistema vale a partir de 512 tokens (cerca de 3 mil caracteres); o Haiku 4.5 segue sem cache", () => {
    const medio = "x".repeat(3500);
    expect(pedido("claude-haiku-5-5", { maxTokens: 8000 }, medio).system).toEqual([{ type: "text", text: medio, cache_control: { type: "ephemeral" } }]);
    expect(pedido("claude-haiku-5-5", { maxTokens: 8000 }, "x".repeat(1000)).system).toBe("x".repeat(1000));
    expect(pedido("claude-haiku-4-5", { maxTokens: 8000 }, "x".repeat(7000)).system).toBe("x".repeat(7000));
  });

  it("Sonnet 5.5 não muda: between_tools, fallback do servidor, max_tokens como veio", () => {
    const p = pedido("claude-sonnet-5-5", { maxTokens: 8000, esforco: "low", semPensar: true });
    expect(p.thinking).toEqual({ type: "between_tools" });
    expect(p.fallbacks).toBe("default");
    expect(p.max_tokens).toBe(8000);
  });
});

describe("pedido com prefixo ao Haiku 5.5", () => {
  const com = (modelo: string, pensar: false | "adaptativo" | undefined, esforco: "low" | "medium" | "high" = "low") =>
    parametrosComPrefixo(modelo, { maxTokens: 10000, esforco, pensarNaEscrita: pensar }, "S", "C", "P") as unknown as Pedido;

  it("esforço e raciocínio seguem as regras do Haiku 5.5, sem fallbacks", () => {
    expect(com("claude-haiku-5-5", false).thinking).toEqual({ type: "disabled" });
    expect(com("claude-haiku-5-5", "adaptativo").thinking).toEqual({ type: "adaptive" });
    expect(com("claude-haiku-5-5", undefined)).not.toHaveProperty("thinking");
    expect(com("claude-haiku-5-5", "adaptativo").output_config).toEqual({ effort: "low" });
    expect(com("claude-haiku-5-5", "adaptativo")).not.toHaveProperty("fallbacks");
    expect(com("claude-haiku-5-5", false).max_tokens).toBe(13000);
    expect(com("claude-haiku-5-5", "adaptativo").max_tokens).toBe(13000 + 2000);
  });

  it("o Haiku 4.5 continua sem esforço nem raciocínio", () => {
    const p = com("claude-haiku-4-5", "adaptativo");
    expect(p).not.toHaveProperty("thinking");
    expect(p).not.toHaveProperty("output_config");
    expect(p.max_tokens).toBe(10000);
  });
});

describe("pedido com anexos (visão)", () => {
  const anexos = [{ mime: "image/jpeg" as const, dadosBase64: "AAAA" }];
  const com = (modelo: string, op?: { temperatura?: number }) => parametrosComAnexos(modelo, "sistema", "prompt", anexos, op) as unknown as Pedido;

  it("Haiku 5.5: sem temperatura (só 1 é aceito), esforço baixo, raciocínio desligado, espaço pelo tokenizador, sem fallbacks", () => {
    const p = com("claude-haiku-5-5", { temperatura: 0 });
    expect(p).not.toHaveProperty("temperature");
    expect(p.output_config).toEqual({ effort: "low" });
    expect(p.thinking).toEqual({ type: "disabled" });
    expect(p.max_tokens).toBe(7800);
    expect(p).not.toHaveProperty("fallbacks");
  });

  it("Haiku 4.5 mantém a temperatura 0 da classificação; Sonnet 5.5 e o Haiku 4.5 seguem como estavam", () => {
    expect(com("claude-haiku-4-5", { temperatura: 0 }).temperature).toBe(0);
    const h4 = com("claude-haiku-4-5", { temperatura: 0 });
    expect(h4).not.toHaveProperty("thinking");
    expect(h4).not.toHaveProperty("output_config");
    expect(h4.max_tokens).toBe(6000);
    const s55 = com("claude-sonnet-5-5", { temperatura: 0 });
    expect(s55).not.toHaveProperty("temperature");
    expect(s55).not.toHaveProperty("thinking");
    expect(s55.max_tokens).toBe(6000);
  });
});

describe("modelo de cada tarefa", () => {
  it("o padrão não mudou: Haiku 4.5 nas rápidas, Sonnet 5.5 no resto; a variável da tarefa troca", () => {
    expect(modeloDoUso("rapido", {})).toBe("claude-haiku-4-5");
    expect(modeloDoUso("contexto", {})).toBe("claude-sonnet-5-5");
    expect(modeloDoUso("memoria", {})).toBe("claude-sonnet-5-5");
    expect(modeloDoUso("posts", {})).toBe("claude-sonnet-5-5");
    expect(modeloDoUso("editor", {})).toBe("claude-sonnet-5-5");
    expect(modeloDoUso("pesquisa", {})).toBe("claude-sonnet-5");
    expect(modeloDoUso("estrategista", {})).toBe("claude-opus-5-5");
    expect(modeloDoUso("humanizar", {})).toBe("claude-opus-5-5");
    expect(modeloDoUso("rapido", { ANTHROPIC_MODEL: "claude-haiku-5-5" })).toBe("claude-haiku-5-5");
    expect(modeloDoUso("memoria", { ANTHROPIC_MODEL_MEMORIA: " claude-haiku-5-5 " })).toBe("claude-haiku-5-5");
    expect(modeloDoUso("rapido", { ANTHROPIC_MODEL: "" })).toBe("claude-haiku-4-5");
  });

  it("chave própria da tarefa passa na frente do ANTHROPIC_MODEL da Vercel (que segue em claude-haiku-4-5 em produção)", () => {
    const vercel = { ANTHROPIC_MODEL: "claude-haiku-4-5" };
    // Sem chave nova, numa tarefa que o Bruno não trocou, a variável da Vercel manda, como hoje (as quatro trocadas: tests/r19-haiku-5-5-ligado.test.ts).
    expect(modeloDoUso("rapido", vercel, "portugues")).toBe("claude-haiku-4-5");
    // A chave das rápidas em geral e a da tarefa vencem a variável antiga; a da tarefa vence a das rápidas.
    expect(modeloDoUso("rapido", { ...vercel, ANTHROPIC_MODEL_RAPIDO: "claude-haiku-5-5" }, "portugues")).toBe("claude-haiku-5-5");
    expect(modeloDoUso("rapido", { ...vercel, ANTHROPIC_MODEL_RAPIDO: "claude-haiku-5-5", ANTHROPIC_MODEL_PORTUGUES: "claude-haiku-4-5" }, "portugues")).toBe("claude-haiku-4-5");
    expect(modeloDoUso("rapido", { ...vercel, ANTHROPIC_MODEL_MIDIAS: "claude-haiku-5-5" }, "midias")).toBe("claude-haiku-5-5");
    // A chave de uma tarefa não vaza para as outras.
    expect(modeloDoUso("rapido", { ...vercel, ANTHROPIC_MODEL_MIDIAS: "claude-haiku-5-5" }, "portugues")).toBe("claude-haiku-4-5");
    // Nome da tarefa com hífen vira a variável com sublinhado.
    expect(modeloDoUso("rapido", { ANTHROPIC_MODEL_CONFERIR_IMAGEM: "claude-haiku-5-5" }, "conferir-imagem")).toBe("claude-haiku-5-5");
  });
});

describe("recusa do classificador (o Haiku 5.5 não tem fallback no servidor)", () => {
  it("a recusa é um erro reconhecível, com a categoria, e a mensagem de sempre", () => {
    const e = erroDeRecusa({ stop_details: { category: "general_harms" } });
    expect(ehRecusa(e)).toBe(true);
    expect(e.message).toBe("Claude recusou a solicitação (general_harms)");
    expect(ehRecusa(new Error("Claude recusou a solicitação"))).toBe(false);
    expect(ehRecusa(erroDeRecusa({}))).toBe(true);
  });

  const llm = (nome: string, o: Partial<LLM>): LLM => ({ nome, gerar: vi.fn(async () => "x"), ...o }) as LLM;

  it("recusa do Haiku 5.5 cai no modelo de hoje, em gerar, gerarComAnexos e gerarComPrefixo sem stream", async () => {
    const recusa = async () => {
      throw erroDeRecusa({ stop_details: { category: "cyber" } });
    };
    const reserva = llm("claude:claude-haiku-4-5", { gerar: vi.fn(async () => "da reserva"), gerarComAnexos: vi.fn(async () => "anexos da reserva"), gerarComPrefixo: vi.fn(async () => "prefixo da reserva") });
    const info = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const l = comReservaNaRecusa(llm("claude:claude-haiku-5-5", { gerar: recusa, gerarComAnexos: recusa, gerarComPrefixo: recusa }), reserva);
    expect(l.nome).toBe("claude:claude-haiku-5-5+claude:claude-haiku-4-5");
    expect(await l.gerar("s", "p")).toBe("da reserva");
    expect(await l.gerarComAnexos!("s", "p", [])).toBe("anexos da reserva");
    expect(await l.gerarComPrefixo!("s", "pre", "ped")).toBe("prefixo da reserva");
    expect(info).toHaveBeenCalled();
    expect(String(info.mock.calls[0][0])).toContain("cyber");
    info.mockRestore();
  });

  it("outro erro não cai na reserva; sem reserva, a recusa sobe com o erro claro; sem recusa, a reserva nem é chamada", async () => {
    const reserva = llm("reserva", { gerar: vi.fn(async () => "da reserva") });
    const queda = comReservaNaRecusa(llm("principal", { gerar: async () => { throw new Error("HTTP 500"); } }), reserva);
    await expect(queda.gerar("s", "p")).rejects.toThrow("HTTP 500");
    expect(reserva.gerar).not.toHaveBeenCalled();
    const sem = comReservaNaRecusa(llm("principal", { gerar: async () => { throw erroDeRecusa({ stop_details: { category: "bio" } }); } }), null);
    await expect(sem.gerar("s", "p")).rejects.toThrow("Claude recusou a solicitação (bio)");
    const ok = comReservaNaRecusa(llm("principal", { gerar: async () => "ok" }), reserva);
    expect(await ok.gerar("s", "p")).toBe("ok");
    expect(reserva.gerar).not.toHaveBeenCalled();
  });

  it("no stream a reserva não repete o texto que já saiu: a recusa sobe", async () => {
    const reserva = llm("reserva", { gerarEmStream: vi.fn(async () => "x") });
    const l = comReservaNaRecusa(llm("principal", { gerarEmStream: async (_s, _p, aoTexto) => { aoTexto("meio"); throw erroDeRecusa({}); } }), reserva);
    await expect(l.gerarEmStream!("s", "p", () => undefined)).rejects.toThrow("Claude recusou");
    expect(reserva.gerarEmStream).not.toHaveBeenCalled();
  });
});

describe("custo do Haiku 5.5", () => {
  it("até 100 mil tokens no pedido: US$ 0,10 de entrada e 0,50 de saída por milhão", () => {
    expect(dolaresDeTexto("claude-haiku-5-5", { entrada: 50_000, saida: 2_000 }).dolares).toBeCloseTo((50_000 * 0.1 + 2_000 * 0.5) / 1e6, 8);
    // 100 mil exatos ainda são "até 100 mil".
    expect(dolaresDeTexto("claude-haiku-5-5", { entrada: 100_000, saida: 0 }).dolares).toBeCloseTo(0.01, 8);
  });

  it("acima de 100 mil tokens no pedido (entrada mais cache): 0,50 e 2,50, também no cache", () => {
    expect(dolaresDeTexto("claude-haiku-5-5", { entrada: 120_000, saida: 1_000 }).dolares).toBeCloseTo((120_000 * 0.5 + 1_000 * 2.5) / 1e6, 8);
    expect(dolaresDeTexto("claude-haiku-5-5", { entrada: 1_000, saida: 0, cacheLeitura: 99_500 }).dolares).toBeCloseTo((1_000 * 0.5 + 99_500 * 0.05) / 1e6, 8);
  });

  it("o cache do Haiku 5.5: leitura 0,01, escrita de 5 minutos 0,125 e de 1 hora 0,20 por milhão (até 100 mil)", () => {
    const r = dolaresDeTexto("claude-haiku-5-5", { entrada: 100, saida: 0, cacheLeitura: 1_000, cacheEscrita: 2_000, cacheEscrita1h: 3_000 });
    expect(r.dolares).toBeCloseTo((100 * 0.1 + 1_000 * 0.01 + 2_000 * 0.125 + 3_000 * 0.2) / 1e6, 10);
    expect(r.desconhecido).toBe(false);
  });

  it("os outros modelos seguem como estavam e o desconhecido é marcado", () => {
    expect(dolaresDeTexto("claude-haiku-4-5", { entrada: 1_000_000, saida: 100_000 }).dolares).toBeCloseTo(1.5, 8);
    expect(dolaresDeTexto("claude-sonnet-5-5", { entrada: 120_000, saida: 1_000 }).dolares).toBeCloseTo((120_000 * 2 + 1_000 * 10) / 1e6, 8);
    expect(dolaresDeTexto("claude-modelo-novo", { entrada: 1_000, saida: 0 }).desconhecido).toBe(true);
  });

  it("a linha do log do Haiku 5.5 entra no livro com o preço certo", () => {
    const item = itemDaLinha("[ia] tiques claude-haiku-5-5 entrada=2000 saida=500 cache_leitura=1000 90ms")!;
    expect(item.modelo).toBe("claude-haiku-5-5");
    expect(item.desconhecido).toBe(false);
    expect(item.dolares).toBeCloseTo((2000 * 0.1 + 500 * 0.5 + 1000 * 0.01) / 1e6, 10);
    expect(custoDoLog("[ia] anexos claude-haiku-5-5 entrada=150000 saida=100 5ms").total).toBeCloseTo((150_000 * 0.5 + 100 * 2.5) / 1e6, 8);
  });
});
