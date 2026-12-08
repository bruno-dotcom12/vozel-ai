import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Analise } from "@/lib/types";

const estado = vi.hoisted(() => ({ cache: null as Analise | null }));
vi.mock("@/lib/store", () => ({ store: {
  buscarCache: async () => estado.cache,
  salvarAnalise: async () => undefined,
  contarUso: async () => 0,
  registrarUso: async () => undefined,
  listarDecisoes: async () => [],
  listarResultados: async () => [],
  listarVirais: async () => [],
  buscarAnalise: async () => null,
} }));
vi.mock("@/lib/llm", async original => ({ ...(await original<typeof import("@/lib/llm")>()), provedorConfigurado: () => null }));
vi.mock("@/lib/virais", async original => ({ ...(await original<typeof import("@/lib/virais")>()), contextoViralDoNicho: async () => [] }));
vi.mock("@/lib/render/identidades-existentes", () => ({ identidadesExistentes: async () => [] }));

import { analisar } from "@/lib/engine";
import { DEMOS } from "@/lib/engine/demo";
import { preferenciasSchema } from "@/lib/motor/contrato";
import { AVISO_APRENDIZADO_INDISPONIVEL, AVISO_MEMORIA_INDISPONIVEL } from "@/lib/engine/erros";

const pref = preferenciasSchema.parse({ perfil_alvo: "empresa", objetivos: ["gerar_clientes"], grava_video: "nao" });
const base = DEMOS.find(d => d.brand.dominio === "cora.com.br")!;
let numero = 0;
const marca = () => ({ ...base.brand, url: `https://memoria-aviso-${++numero}.com.br`, dominio: `memoria-aviso-${numero}.com.br` });
const memoria = (falha = false) => ({
  buscar: vi.fn(async () => { if (falha) throw new Error("banco interno token-secreto"); return { itens: [], estilo: {} }; }),
  marcarUsados: vi.fn(async () => undefined),
});
const aprendizado = (falha = false, controle = false) => ({
  sortearControle: vi.fn(async () => controle),
  carregar: vi.fn(async () => { if (falha) throw new Error("rpc privada token-secreto"); return { regras: [], exemplos: [], temas_a_evitar: [], assinatura: "" }; }),
  registrarLote: vi.fn(async () => undefined),
});
beforeEach(() => {
  estado.cache = null;
  vi.stubEnv("DEMO_MODE", "");
  vi.stubEnv("ESTRATEGISTA", "0");
  vi.stubEnv("LIMITE_GLOBAL_DIA", "1000");
  vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("Rede proibida neste teste"); }));
  vi.spyOn(console, "info").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });
const opcoes = () => ({ quantidade: 2, identificadores: [], comCreditos: true, preferencias: pref, regras: [], acervoConta: null });

describe("falha de personalização vira aviso na pauta", () => {
  it("memória que lança: pauta segue, aviso chega e não expõe detalhes", async () => {
    const a = await analisar(marca(), { ...opcoes(), memoria: memoria(true) });
    expect(a.posts.length).toBeGreaterThan(0);
    expect(a.avisos).toContain(AVISO_MEMORIA_INDISPONIVEL);
    expect(a.avisos).not.toContain(AVISO_APRENDIZADO_INDISPONIVEL);
    expect(a.avisos.join(" ")).not.toMatch(/token-secreto|banco interno/);
  });
  it("aprendizado que lança: pauta segue com aviso específico", async () => {
    const a = await analisar(marca(), { ...opcoes(), aprendizado: aprendizado(true) });
    expect(a.posts.length).toBeGreaterThan(0);
    expect(a.avisos).toContain(AVISO_APRENDIZADO_INDISPONIVEL);
    expect(a.avisos).not.toContain(AVISO_MEMORIA_INDISPONIVEL);
  });
  it("duas falhas preservam os dois avisos uma vez cada", async () => {
    const a = await analisar(marca(), { ...opcoes(), memoria: memoria(true), aprendizado: aprendizado(true) });
    expect(a.avisos.filter(x => x === AVISO_MEMORIA_INDISPONIVEL)).toHaveLength(1);
    expect(a.avisos.filter(x => x === AVISO_APRENDIZADO_INDISPONIVEL)).toHaveLength(1);
  });
  it("conta sem histórico e sem exemplos é estado normal, sem aviso", async () => {
    const a = await analisar(marca(), { ...opcoes(), memoria: memoria(), aprendizado: aprendizado() });
    expect(a.avisos).not.toContain(AVISO_MEMORIA_INDISPONIVEL);
    expect(a.avisos).not.toContain(AVISO_APRENDIZADO_INDISPONIVEL);
  });
  it("controle intencional não busca memória nem finge falha", async () => {
    const m = memoria(true);
    const a = await analisar(marca(), { ...opcoes(), memoria: m, aprendizado: aprendizado(false, true) });
    expect(m.buscar).not.toHaveBeenCalled();
    expect(a.avisos).not.toContain(AVISO_MEMORIA_INDISPONIVEL);
  });
  it("sem preferências não consulta personalização nem gera aviso", async () => {
    const m = memoria(true), apr = aprendizado(true);
    const a = await analisar(marca(), { ...opcoes(), preferencias: undefined, memoria: m, aprendizado: apr });
    expect(m.buscar).not.toHaveBeenCalled(); expect(apr.carregar).not.toHaveBeenCalled();
    expect(a.avisos).not.toContain(AVISO_MEMORIA_INDISPONIVEL);
    expect(a.avisos).not.toContain(AVISO_APRENDIZADO_INDISPONIVEL);
  });
  it("cache também recebe aviso de falha da leitura atual", async () => {
    estado.cache = { ...base, avisos: [] };
    const a = await analisar(marca(), { ...opcoes(), memoria: memoria(true) });
    expect(a.origem).toBe("cache");
    expect(a.avisos).toContain(AVISO_MEMORIA_INDISPONIVEL);
  });
  it("recuperação remove avisos antigos do cache e preserva os outros", async () => {
    const antigos = [AVISO_MEMORIA_INDISPONIVEL, AVISO_APRENDIZADO_INDISPONIVEL, "Confira o destino do link."];
    estado.cache = { ...base, avisos: antigos };
    const a = await analisar(marca(), { ...opcoes(), memoria: memoria(), aprendizado: aprendizado() });
    expect(a.origem).toBe("cache");
    expect(a.avisos).not.toContain(AVISO_MEMORIA_INDISPONIVEL);
    expect(a.avisos).not.toContain(AVISO_APRENDIZADO_INDISPONIVEL);
    expect(a.avisos).toContain("Confira o destino do link.");
    expect(estado.cache.avisos).toEqual(antigos);
  });
  it("provedores ausentes com preferências não são falha", async () => {
    const a = await analisar(marca(), opcoes());
    expect(a.avisos).not.toContain(AVISO_MEMORIA_INDISPONIVEL);
    expect(a.avisos).not.toContain(AVISO_APRENDIZADO_INDISPONIVEL);
  });
  it("cache mantém só a falha atual, sem aviso antigo da fonte recuperada", async () => {
    estado.cache = { ...base, avisos: [AVISO_MEMORIA_INDISPONIVEL, AVISO_APRENDIZADO_INDISPONIVEL] };
    const a = await analisar(marca(), { ...opcoes(), memoria: memoria(true), aprendizado: aprendizado() });
    expect(a.avisos.filter(x => x === AVISO_MEMORIA_INDISPONIVEL)).toHaveLength(1);
    expect(a.avisos).not.toContain(AVISO_APRENDIZADO_INDISPONIVEL);
  });
  it("duas falhas no cache também aparecem uma vez cada", async () => {
    estado.cache = { ...base, avisos: [AVISO_MEMORIA_INDISPONIVEL, AVISO_APRENDIZADO_INDISPONIVEL] };
    const a = await analisar(marca(), { ...opcoes(), memoria: memoria(true), aprendizado: aprendizado(true) });
    expect(a.avisos.filter(x => x === AVISO_MEMORIA_INDISPONIVEL)).toHaveLength(1);
    expect(a.avisos.filter(x => x === AVISO_APRENDIZADO_INDISPONIVEL)).toHaveLength(1);
  });
  it("throw síncrono nos provedores também segue com aviso", async () => {
    const m = memoria(), apr = aprendizado();
    m.buscar.mockImplementation(() => { throw new Error("memória fora"); });
    apr.carregar.mockImplementation(() => { throw new Error("aprendizado fora"); });
    const a = await analisar(marca(), { ...opcoes(), memoria: m, aprendizado: apr });
    expect(a.posts.length).toBeGreaterThan(0);
    expect(a.avisos).toContain(AVISO_MEMORIA_INDISPONIVEL);
    expect(a.avisos).toContain(AVISO_APRENDIZADO_INDISPONIVEL);
  });
});
