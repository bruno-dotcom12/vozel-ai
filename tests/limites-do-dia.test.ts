import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const db = await vi.hoisted(async () => {
  const { criarContaFalsa } = await import("./helpers/conta-falsa");
  return { ...criarContaFalsa(), quebrar: { valor: false } };
});
vi.mock("@/lib/auth/server", () => ({ createSessionClient: vi.fn(async () => db.sessao) }));
vi.mock("@supabase/supabase-js", () => ({
  createClient: vi.fn(() => ({
    rpc: (nome: string, args: Record<string, unknown>) =>
      db.quebrar.valor ? Promise.resolve({ data: null, error: { code: "P0001", message: "invalid frequency input" } }) : db.rpcService(nome, args),
    storage: db.storage,
  })),
}));

import { readFileSync } from "node:fs";
import { cabeNoLimite, limiteDoDia, MSG_IMAGENS_RAJADA } from "@/lib/workspace/frequency";
import { MSG_TETO_IMAGENS, reservarUsoImagem } from "@/lib/imagem";
import { ENV_CONTA } from "./helpers/conta-falsa";

const scope = { userId: db.USER, workspaceId: db.WORKSPACE };

beforeEach(() => {
  for (const [k, v] of Object.entries(ENV_CONTA)) vi.stubEnv(k, v);
  db.limpar();
  db.quebrar.valor = false;
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("limites por conta", () => {
  it("Rodada 20: pauta não tem limite por dia (só créditos); a rota de gerar não confere o dia", () => {
    const rota = readFileSync("src/app/api/analyze/route.ts", "utf8");
    expect(rota).not.toMatch(/cabeNoDia|cabeNoLimite|pautas_do_dia/);
  });

  it("Rodada 20: imagem com conta não tem limite por dia nem por IP; as rotas usam só o teto global (ip null)", () => {
    const imagem = readFileSync("src/app/api/imagem/route.ts", "utf8");
    expect(imagem).toMatch(/reservarUsoImagem\(null, new Date\(\), imagens\)/);
    expect(readFileSync("src/app/api/conta/cenas/ajustar/route.ts", "utf8")).toMatch(/reservarUsoImagem\(null\)/);
    vi.stubEnv("LIMITE_IMAGENS_POR_IP", "1");
    vi.stubEnv("LIMITE_IMAGENS_DIA", "3");
    const dia = new Date("2032-03-03T12:00:00Z");
    expect(reservarUsoImagem(null, dia)).toBe(true);
    expect(reservarUsoImagem(null, dia)).toBe(true);
    expect(reservarUsoImagem(null, dia)).toBe(true);
    expect(reservarUsoImagem(null, dia)).toBe(false);
  });

  it("limite do dia vem da variável quando é um inteiro válido", () => {
    expect(limiteDoDia("8", 20)).toBe(8);
    expect(limiteDoDia(" 50 ", 20)).toBe(50);
    for (const ruim of [undefined, "", "0", "-3", "2.5", "abc", "5000"]) expect(limiteDoDia(ruim, 20)).toBe(20);
  });

  it("imagens: freio de rajada de 40 por hora (não por dia), contado à parte dos rascunhos", async () => {
    for (let i = 0; i < 40; i++) expect(await cabeNoLimite("capa_ilustrativa", scope)).toBe(true);
    expect(await cabeNoLimite("capa_ilustrativa", scope)).toBe(false);
    expect(db.rpcService).toHaveBeenLastCalledWith("reserve_workspace_frequency", expect.objectContaining({ p_action: "capa_ilustrativa", p_window_seconds: 3600, p_limit: 40 }));
    expect(await cabeNoLimite("resposta_rascunho", scope)).toBe(true);
  });

  it("conferência que falha (migração ainda não aplicada) deixa seguir e vai para o log", async () => {
    db.quebrar.valor = true;
    expect(await cabeNoLimite("capa_ilustrativa", scope)).toBe(true);
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining("[limite] capa_ilustrativa sem conferência"));
  });

  it("mensagens calmas, sem falar de custo", () => {
    for (const m of [MSG_IMAGENS_RAJADA, MSG_TETO_IMAGENS]) {
      expect(m).toMatch(/Tente de novo/);
      expect(m).not.toMatch(/custo|US\$|dólar|limite|grátis|hoje|amanhã|—/i);
    }
  });
});
