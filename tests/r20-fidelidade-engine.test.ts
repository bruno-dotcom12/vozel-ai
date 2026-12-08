import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Analise } from "@/lib/types";
const estado = vi.hoisted(() => ({ cache: null as Analise | null }));
vi.mock("@/lib/store", () => ({ store: { buscarCache: async () => estado.cache, salvarAnalise: async () => undefined, contarUso: async () => 0, registrarUso: async () => undefined, listarDecisoes: async () => [], listarResultados: async () => [], listarVirais: async () => [], buscarAnalise: async () => null } }));
vi.mock("@/lib/llm", async original => ({ ...(await original<typeof import("@/lib/llm")>()), provedorConfigurado: () => null }));
vi.mock("@/lib/virais", async original => ({ ...(await original<typeof import("@/lib/virais")>()), contextoViralDoNicho: async () => [] }));
vi.mock("@/lib/render/identidades-existentes", () => ({ identidadesExistentes: async () => [] }));
import { analisar, chaveCache } from "@/lib/engine";
import { DEMOS } from "@/lib/engine/demo";
import { preferenciasSchema } from "@/lib/motor/contrato";
const base = DEMOS.find(d => d.brand.dominio === "cora.com.br")!;
const pref = preferenciasSchema.parse({ perfil_alvo: "empresa", objetivos: ["gerar_clientes"], grava_video: "nao" });
const op = () => ({ quantidade: 2, identificadores: [], comCreditos: true, preferencias: pref, regras: [], acervoConta: null });
beforeEach(() => {
  estado.cache = null; vi.stubEnv("DEMO_MODE", ""); vi.stubEnv("ESTRATEGISTA", "0"); vi.stubEnv("LIMITE_GLOBAL_DIA", "1000");
  vi.stubGlobal("fetch", vi.fn(async () => { throw Error("Rede proibida"); }));
  vi.spyOn(console, "info").mockImplementation(() => {}); vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });
it("flags ausentes e0 mantêm a chave anterior; cada1 separa cache", () => {
  vi.stubEnv("FONTE_NATUREZA", ""); vi.stubEnv("FIDELIDADE_BLOQUEANTE", "");
  const anterior = chaveCache("https://exemplo.com", pref);
  vi.stubEnv("FONTE_NATUREZA", "0"); vi.stubEnv("FIDELIDADE_BLOQUEANTE", "0"); expect(chaveCache("https://exemplo.com", pref)).toBe(anterior);
  vi.stubEnv("FONTE_NATUREZA", "1"); expect(chaveCache("https://exemplo.com", pref)).toBe(anterior + "#natureza:1");
  vi.stubEnv("FIDELIDADE_BLOQUEANTE", "1"); expect(chaveCache("https://exemplo.com", pref)).toBe(anterior + "#natureza:1#fidelidade-bloqueante:1");
});
it("saída local sem juiz é rascunho bloqueado e tem snapshot real do servidor", async () => {
  vi.stubEnv("FIDELIDADE_BLOQUEANTE", "1"); vi.stubEnv("CICLO_VOLTAS", "0");
  const a = await analisar({ ...base.brand, url: "https://p0-local.example", dominio: "p0-local.example" }, op());
  expect(a.posts.length).toBeGreaterThan(0); expect(a.posts.every(p => p.fidelidade_publicacao?.estado === "bloqueado")).toBe(true);
  expect(a.fontes_fidelidade?.textos.length).toBeGreaterThan(0);
});
it("cache sem fontes não é pronto nem muta cache; registro recebe bloqueio", async () => {
  vi.stubEnv("FIDELIDADE_BLOQUEANTE", "1"); estado.cache = structuredClone(base);
  const registrarNaConta = vi.fn(async () => undefined);
  const a = await analisar({ ...base.brand, url: "https://p0-cache.example", dominio: "p0-cache.example" }, { ...op(), registrarNaConta });
  expect(a.origem).toBe("cache"); expect(a.posts.every(p => p.fidelidade_publicacao?.estado === "bloqueado")).toBe(true);
  expect(estado.cache.posts.every(p => !p.fidelidade_publicacao)).toBe(true); expect(registrarNaConta).toHaveBeenCalledTimes(1);
});
it("demo sem juiz também não se apresenta como conferida", async () => {
  vi.stubEnv("DEMO_MODE", "1"); vi.stubEnv("FIDELIDADE_BLOQUEANTE", "1");
  const a = await analisar(base.brand, op()); expect(a.posts.every(p => p.fidelidade_publicacao?.estado === "bloqueado")).toBe(true);
});
it.each([undefined, "0"])("chave %s não adiciona estado/snapshot no cache", async valor => {
  vi.stubEnv("FIDELIDADE_BLOQUEANTE", valor ?? ""); estado.cache = structuredClone(base);
  const a = await analisar({ ...base.brand, url: "https://p0-off.example", dominio: "p0-off.example" }, op());
  expect(a.fontes_fidelidade).toBeUndefined(); expect(a.posts.every(p => !p.fidelidade_publicacao)).toBe(true);
});

it("decisões, ritmo e arte separam cache só quando exatamente 1", () => {
  for (const k of ["FONTE_NATUREZA","FIDELIDADE_BLOQUEANTE","DECISOES_BRUNO_R20","RITMO_POR_FRASE","PRIMARIA_NA_ARTE"]) vi.stubEnv(k,"0");
  const antes = chaveCache("https://marca.test", pref);
  for (const [k,sufixo] of [["DECISOES_BRUNO_R20","#decisoes-bruno-r20:4"],["RITMO_POR_FRASE","#ritmo-por-frase:1"],["PRIMARIA_NA_ARTE","#primaria-na-arte:1"]]) {
    vi.stubEnv(k,"1"); expect(chaveCache("https://marca.test",pref)).toBe(antes+sufixo);
    vi.stubEnv(k,"0"); expect(chaveCache("https://marca.test",pref)).toBe(antes);
  }
});
