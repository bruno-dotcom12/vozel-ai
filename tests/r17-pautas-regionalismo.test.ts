// Rodada 17: o resumo de cada pauta na lista (GET /api/conta/pautas) leva o jeito regional lido (regionalismo_lido), para a
// tela "Sobre você" ler a mais recente sem abrir a pauta inteira.
import { describe, expect, it, vi } from "vitest";
import type { Scope } from "@/lib/assinatura/contrato";

vi.mock("@/lib/store", () => ({ store: { buscarAnalise: async () => null } }));

import { COLUNAS_DO_RESUMO, createPautasService, linhaDoResumo, type PautasRepository } from "@/lib/pautas";

const SCOPE: Scope = { userId: "22222222-2222-4222-8222-222222222222", workspaceId: "33333333-3333-4333-8333-333333333333" } as Scope;
const LIDO = { jeito: "gaúcho", marcas: ["bah", "tri"], origem: "conta" as const };

function servico(regionalismo: Record<string, unknown>) {
  const repo = {
    lotes: async () => [{ analise_id: "a", criado_em: "2026-10-07T10:00:00Z" }, { analise_id: "b", criado_em: "2026-10-06T10:00:00Z" }],
    resumos: async (_s: Scope, ids: string[]) => ids.map((id) => ({ id, site: "loja.com.br", nome: "Loja", capa: "Gancho", posts: 4, ...(regionalismo[id] !== undefined ? { regionalismo_lido: regionalismo[id] } : {}) })),
    contagens: async () => [],
  } as unknown as PautasRepository;
  return createPautasService(repo);
}

describe("regionalismo_lido no resumo da lista de pautas", () => {
  it("leva o jeito lido de cada pauta, e null quando a pauta não tem", async () => {
    const pautas = await servico({ a: LIDO }).listar(SCOPE);
    expect(pautas.find((p) => p.id === "a")?.regionalismo_lido).toEqual(LIDO);
    expect(pautas.find((p) => p.id === "b")?.regionalismo_lido).toBeNull();
  });

  it("a linha do banco com o campo estragado não derruba o resumo: vira null", () => {
    const base = { id: "a", n_posts: 4, site: "loja.com.br", nome: "Loja", capa: "Gancho" };
    expect(linhaDoResumo({ ...base, regionalismo_lido: LIDO })).toMatchObject({ id: "a", posts: 4, regionalismo_lido: LIDO });
    for (const ruim of ["gaúcho", { jeito: "x", marcas: "bah", origem: "conta" }, { jeito: "x", marcas: [], origem: "outra" }, null, undefined]) {
      expect(linhaDoResumo({ ...base, regionalismo_lido: ruim })).toMatchObject({ id: "a", regionalismo_lido: null });
    }
    expect(linhaDoResumo({ id: 3 })).toBeNull();
  });

  it("a consulta da lista pede o campo da análise", () => {
    expect(COLUNAS_DO_RESUMO).toContain("regionalismo_lido:dados->regionalismo_lido");
    expect(COLUNAS_DO_RESUMO).toContain("capa:dados->posts->0->>gancho");
  });
});
