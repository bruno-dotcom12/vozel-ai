// Rodada 19 (Forja, Onda 2): decisão do Bruno sobre o histórico do estrategista. Todos os posts das últimas pautas contam para não
// repetir (o founder viu todos), e os aprovados entram marcados como "o público viu". Mais: o post guarda as regras do repertório que
// recebeu, e o histórico entrega as dos últimos posts (a regra que acabou de sair descansa).
import { afterEach, describe, expect, it, vi } from "vitest";
import { aprovadosDasDecisoes, chaveDaDecisao, createAprendizadoService, DECISOES_QUE_O_PUBLICO_VIU, postRecenteDoSalvo, type AprendizadoRepository } from "@/lib/aprendizado";
import { blocoDoHistoricoDaMarca, historicoDaAlternancia, POSTS_QUE_DESCANSAM } from "@/lib/motor/alternancia";

afterEach(() => vi.unstubAllEnvs());

describe("quais decisões contam como 'o público viu'", () => {
  it("aprovado e editado (o founder aceitou o post); recusado não", () => {
    expect([...DECISOES_QUE_O_PUBLICO_VIU].sort()).toEqual(["aprovado", "editado"]);
  });

  it("as chaves vêm da pauta e do post; linha torta é ignorada", () => {
    const s = aprovadosDasDecisoes([
      { analise_id: "a1", post_id: "p1", decisao: "aprovado" },
      { analise_id: "a1", post_id: "p2", decisao: "editado" },
      { analise_id: "a1", post_id: "p3", decisao: "recusado" },
      { analise_id: 7, post_id: "p4", decisao: "aprovado" },
      { analise_id: "a2", post_id: "", decisao: "aprovado" },
    ]);
    expect([...s].sort()).toEqual([chaveDaDecisao("a1", "p1"), chaveDaDecisao("a1", "p2")].sort());
  });
});

describe("postRecenteDoSalvo: aprovado e regras usadas", () => {
  const salvo = { id: "p1", gancho: "Quase fechei", assunto: "caixa", slides: [], legendas: {} };

  it("sem a marca e sem regras, o post recente é o de antes", () => {
    expect(postRecenteDoSalvo(salvo)).toEqual({ gancho: "Quase fechei", assunto: "caixa", texto: "Quase fechei" });
  });

  it("com a decisão do founder, o post recente leva aprovado: true", () => {
    expect(postRecenteDoSalvo(salvo, { aprovado: true })).toMatchObject({ aprovado: true });
    expect(postRecenteDoSalvo(salvo, { aprovado: false })).not.toHaveProperty("aprovado");
  });

  it("lê as regras que o post recebeu (só ids em texto, no máximo 4)", () => {
    const r = postRecenteDoSalvo({ ...salvo, regras_usadas: ["aaa", "bbb", 3, "", "ccc", "ddd", "eee"] });
    expect(r?.regras_usadas).toEqual(["aaa", "bbb", "ccc", "ddd"]);
    expect(postRecenteDoSalvo({ ...salvo, regras_usadas: [] })).not.toHaveProperty("regras_usadas");
  });
});

describe("historicoDaAlternancia e o bloco do estrategista", () => {
  const posts = [
    { gancho: "Gancho novo", assunto: "assunto novo", aprovado: true, regras_usadas: ["r-a"], texto: "x" },
    { gancho: "Gancho do meio", regras_usadas: ["r-a", "r-b"], texto: "x" },
    { gancho: "Gancho antigo", aprovado: true, texto: "x" },
    { gancho: "Gancho muito antigo", regras_usadas: ["r-z"], texto: "x" },
  ];

  it("o resumo leva a marca de aprovado e as regras dos últimos posts, sem repetir", () => {
    const h = historicoDaAlternancia(posts);
    expect(h.posts_recentes?.map((p) => p.aprovado ?? false)).toEqual([true, false, true, false]);
    expect(h.regras_recentes).toEqual(["r-a", "r-b"]);
    expect(POSTS_QUE_DESCANSAM).toBe(3);
  });

  it("sem regras guardadas, o campo nem aparece", () => {
    expect(historicoDaAlternancia([{ gancho: "G", texto: "G" }])).not.toHaveProperty("regras_recentes");
  });

  it("o bloco marca os aprovados como 'o público viu' e diz que todos contam para não repetir", () => {
    const linhas = blocoDoHistoricoDaMarca([{ gancho: "Gancho novo", assunto: "assunto novo", aprovado: true }, { gancho: "Gancho recusado" }], [], []);
    const texto = linhas.join("\n");
    expect(linhas[0]).toMatch(/todos contam para não repetir/i);
    expect(texto).toContain('- [o público viu] assunto: assunto novo; gancho: "Gancho novo"');
    expect(texto).toContain('- gancho: "Gancho recusado"');
    expect(texto).not.toMatch(/—/);
  });
});

describe("paraMotor com a chave entrega a marca de aprovado e as regras recentes", () => {
  const scope = { workspaceId: "11111111-1111-4111-8111-111111111111", userId: "22222222-2222-4222-8222-222222222222", accessToken: "t" };
  const deps = { embeddar: async () => null, extrairRegra: async () => ({ acao: "nenhuma" as const }), segundoPlano: () => {}, agora: () => new Date("2026-10-01T12:00:00Z") };
  const repo = () =>
    ({
      listarRegras: async () => [],
      resumoDecisoes: async () => ({ total: 0, aprovados: 0, ultima: null }),
      temasRecusados: async () => [],
      pautasRecentes: async () => ({
        ganchos: ["Novo"],
        memoria: [],
        posts: [
          { gancho: "Novo", texto: "Novo", aprovado: true, regras_usadas: ["r-a"] },
          { gancho: "Recusado", texto: "Recusado" },
        ],
      }),
      formulasDaSemana: async () => [],
    }) as unknown as AprendizadoRepository;

  it("sem a chave, nada de novo no histórico", async () => {
    const a = await createAprendizadoService(repo(), deps as never).paraMotor(scope, "tema", { dominio: "x.com.br" });
    expect(a.historico_marca).toBeUndefined();
  });

  it("com a chave, o resumo tem os dois posts, o aprovado marcado, e as regras recentes", async () => {
    vi.stubEnv("ALTERNANCIA", "1");
    const h = (await createAprendizadoService(repo(), deps as never).paraMotor(scope, "tema", { dominio: "x.com.br" })).historico_marca!;
    expect(h.posts_recentes).toEqual([{ gancho: "Novo", aprovado: true }, { gancho: "Recusado" }]);
    expect(h.regras_recentes).toEqual(["r-a"]);
  });
});
