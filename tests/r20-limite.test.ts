// Rodada 20 (auditoria 08/10, B1): sem limite por dia nem por acesso para quem tem conta (só os créditos) e nunca uma
// pauta sem IA escondida por limite: sem conta, o limite vira erro claro; o teto contra script também.
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const uso = vi.hoisted(() => ({ contagem: 0, registrados: [] as string[] }));
vi.mock("@/lib/store", () => ({
  store: {
    buscarCache: async () => null,
    salvarAnalise: async () => undefined,
    contarUso: async () => uso.contagem,
    registrarUso: async (k: string) => void uso.registrados.push(k),
    listarDecisoes: async () => [],
    listarResultados: async () => [],
    listarVirais: async () => [],
    buscarAnalise: async () => null,
  },
}));

const llm = vi.hoisted(() => ({ chamadas: 0, resposta: "não é json" }));
vi.mock("@/lib/llm", async (original) => ({
  ...(await original<typeof import("@/lib/llm")>()),
  provedorConfigurado: () => ({
    nome: "falso",
    gerar: async () => {
      llm.chamadas++;
      return llm.resposta;
    },
  }),
}));

import { analisar } from "@/lib/engine";
import { DEMOS } from "@/lib/engine/demo";
import { AVISO_FORA_DA_CONTA, ErroDaPauta, MSG_LIMITE_VISITANTE, MSG_TETO_GLOBAL } from "@/lib/engine/erros";
import { preferenciasSchema } from "@/lib/motor/contrato";

const cora = DEMOS.find((d) => d.brand.dominio === "cora.com.br")!.brand;
let n = 0;
const marca = () => ({ ...cora, url: `https://r20-${++n}.com.br`, dominio: `r20-${n}.com.br` });

beforeEach(() => {
  uso.contagem = 0;
  uso.registrados = [];
  llm.chamadas = 0;
  vi.stubEnv("DEMO_MODE", "");
  vi.stubEnv("LIMITE_ANALISES_POR_EMAIL", "3");
  // Estes testes são do limite e do registro na conta, com a IA respondendo errado de propósito: a versão sem IA é o cenário.
  vi.stubEnv("PAUTA_EXIGE_IA", "0");
  vi.spyOn(console, "info").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("limite da pauta com IA", () => {
  it("sem conta, acima do limite do acesso: erro claro, sem IA e sem pauta feita sem IA", async () => {
    uso.contagem = 3;
    const r = analisar(marca(), { quantidade: 2, identificadores: ["ip:1"] });
    await expect(r).rejects.toBeInstanceOf(ErroDaPauta);
    await expect(r).rejects.toMatchObject({ status: 429, codigo: "limite_visitante", message: MSG_LIMITE_VISITANTE });
    expect(llm.chamadas).toBe(0);
  });

  it("com conta (créditos), o uso do acesso não trava: a IA roda mesmo com o ip acima do limite", async () => {
    uso.contagem = 50;
    const a = await analisar(marca(), { quantidade: 2, identificadores: ["ip:1"], comCreditos: true });
    expect(llm.chamadas).toBeGreaterThan(0);
    // A IA respondeu errado aqui (de propósito): a versão sem IA sai com o aviso de falha, nunca com o de limite.
    expect(a.origem).toBe("local");
    expect(a.avisos.join(" ")).not.toMatch(/limite/i);
  });

  it("teto global contra script: erro claro também para quem tem conta", async () => {
    vi.stubEnv("LIMITE_GLOBAL_DIA", "0");
    const r = analisar(marca(), { quantidade: 2, identificadores: [], comCreditos: true });
    await expect(r).rejects.toMatchObject({ status: 503, codigo: "teto_global", message: MSG_TETO_GLOBAL });
    expect(llm.chamadas).toBe(0);
  });

  it("a pauta de domingo paga em créditos: não cai no limite do acesso", () => {
    expect(readFileSync("src/lib/semanal/index.ts", "utf8")).toMatch(/identificadores: \[`semanal:\$\{scope\.workspaceId\}`\], comCreditos: true/);
  });

  it("nenhum texto fala em limite por dia", () => {
    for (const m of [MSG_LIMITE_VISITANTE, MSG_TETO_GLOBAL]) expect(m).not.toMatch(/por dia|hoje|grátis|gratuit/i);
  });
});

describe("pauta guardada na conta", () => {
  const pref = preferenciasSchema.parse({ perfil_alvo: "empresa", objetivos: ["gerar_clientes"] });

  it("sessão aberta em outro site: a pauta entra na conta pelo registrarNaConta", async () => {
    const registrarNaConta = vi.fn(async () => undefined);
    const a = await analisar(marca(), { quantidade: 2, identificadores: [], comCreditos: true, preferencias: pref, registrarNaConta });
    expect(registrarNaConta).toHaveBeenCalledWith(a.id);
    expect(a.avisos).not.toContain(AVISO_FORA_DA_CONTA);
  });

  it("o registro do lote que falha não é engolido: a pauta avisa que não ficou na conta", async () => {
    const registrarLote = vi.fn(async () => {
      throw new Error("banco fora");
    });
    const aprendizado = { sortearControle: async () => false, carregar: async () => ({ regras: [], exemplos: [], temas_a_evitar: [], assinatura: "" }), registrarLote };
    const a = await analisar(marca(), { quantidade: 2, identificadores: [], comCreditos: true, preferencias: pref, aprendizado });
    expect(registrarLote).toHaveBeenCalled();
    expect(a.avisos).toContain(AVISO_FORA_DA_CONTA);
  });

  it("antecipada não registra no gerar (a confirmação registra)", async () => {
    const registrarNaConta = vi.fn(async () => undefined);
    await analisar(marca(), { quantidade: 2, identificadores: [], comCreditos: true, preferencias: pref, registrarNaConta, antecipada: true });
    expect(registrarNaConta).not.toHaveBeenCalled();
  });
});
