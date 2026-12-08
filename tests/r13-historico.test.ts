// Rodada 13: o histórico da marca guarda os virais de origem dos últimos posts, para o lote novo não repetir.
import { describe, expect, it } from "vitest";
import { createAprendizadoService, postRecenteDoSalvo, type AprendizadoRepository } from "@/lib/aprendizado";

describe("virais de origem recentes", () => {
  it("o post salvo leva o id do viral de origem", () => {
    const salvo = { gancho: "Quase fechei", rede_principal: "instagram", slides: [], legendas: {}, viral_origem: { id: "v-123", nicho: "fintech" } };
    expect(postRecenteDoSalvo(salvo)?.viral_origem_id).toBe("v-123");
    expect(postRecenteDoSalvo({ gancho: "Sem origem", slides: [], legendas: {} })).not.toHaveProperty("viral_origem_id");
  });

  it("o motor recebe os ids em historico_marca.virais_recentes", async () => {
    const scope = { workspaceId: "11111111-1111-4111-8111-111111111111", userId: "22222222-2222-4222-8222-222222222222", accessToken: "t" };
    const deps = { embeddar: async () => null, extrairRegra: async () => ({ acao: "nenhuma" as const }), segundoPlano: () => {}, agora: () => new Date("2026-10-02T12:00:00Z") };
    const repo = {
      listarRegras: async () => [],
      resumoDecisoes: async () => ({ total: 0, aprovados: 0, ultima: null }),
      temasRecusados: async () => [],
      pautasRecentes: async () => ({
        ganchos: [], memoria: [],
        posts: [{ gancho: "A", texto: "A", viral_origem_id: "v1" }, { gancho: "B", texto: "B" }, { gancho: "C", texto: "C", viral_origem_id: "v2" }],
      }),
      formulasDaSemana: async () => [],
    } as unknown as AprendizadoRepository;
    const a = await createAprendizadoService(repo, deps as never).paraMotor(scope, "tema", { dominio: "m.com.br" });
    expect(a.historico_marca?.virais_recentes).toEqual(["v1", "v2"]);
  });
});
