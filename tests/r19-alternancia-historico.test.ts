// Rodada 19 (Forja, Onda 1): o histórico da marca guarda a forma e a fonte da ideia de cada post, e o motor lê as formas e
// fontes recentes, e um resumo dos últimos posts, só com ALTERNANCIA=1. Sem migração: tudo vem de analises.dados.posts.
import { afterEach, describe, expect, it, vi } from "vitest";
import { createAprendizadoService, postRecenteDoSalvo, type AprendizadoRepository } from "@/lib/aprendizado";

afterEach(() => vi.unstubAllEnvs());

describe("postRecenteDoSalvo lê a forma e a fonte da ideia", () => {
  const salvo = { gancho: "Quase fechei", assunto: "caixa", tipo_pauta: "caso", rede_principal: "instagram", slides: [], legendas: { instagram: "L" } };

  it("sem os campos novos, o post recente é o de antes", () => {
    expect(postRecenteDoSalvo(salvo)).toEqual({ gancho: "Quase fechei", assunto: "caixa", tipo_pauta: "caso", texto: "Quase fechei\nL" });
  });

  it("com forma, fonte e item da fonte, o post recente os leva", () => {
    const r = postRecenteDoSalvo({ ...salvo, forma: "lista_de_identificacao", fonte_ideia: "post_que_rendeu", fonte_ref: "conta:marca:2" });
    expect(r).toMatchObject({ forma: "lista_de_identificacao", fonte_ideia: "post_que_rendeu", fonte_ref: "conta:marca:2" });
  });

  it("fonte que não existe e forma vazia ficam de fora", () => {
    const r = postRecenteDoSalvo({ ...salvo, forma: "", fonte_ideia: "chute", fonte_ref: 3 });
    expect(r).not.toHaveProperty("forma");
    expect(r).not.toHaveProperty("fonte_ideia");
    expect(r).not.toHaveProperty("fonte_ref");
  });
});

describe("paraMotor entrega o histórico da alternância só com a chave", () => {
  const scope = { workspaceId: "11111111-1111-4111-8111-111111111111", userId: "22222222-2222-4222-8222-222222222222", accessToken: "t" };
  const deps = { embeddar: async () => null, extrairRegra: async () => ({ acao: "nenhuma" as const }), segundoPlano: () => {}, agora: () => new Date("2026-10-01T12:00:00Z") };
  const posts = [
    { gancho: "Gancho novo", assunto: "assunto novo", tipo_pauta: "caso", texto: "Gancho novo", forma: "lista_de_identificacao", fonte_ideia: "vivencia" },
    { gancho: "Gancho do meio", assunto: "assunto do meio", tipo_pauta: "tutorial", texto: "Gancho do meio", forma: "emocao_em_serie", fonte_ideia: "post_que_rendeu", fonte_ref: "conta:marca:1" },
    { gancho: "Gancho antigo", tipo_pauta: "opiniao", texto: "Gancho antigo" },
  ];
  const repo = () =>
    ({
      listarRegras: async () => [],
      resumoDecisoes: async () => ({ total: 0, aprovados: 0, ultima: null }),
      temasRecusados: async () => [],
      pautasRecentes: async () => ({ ganchos: ["Gancho novo"], memoria: [], posts }),
      formulasDaSemana: async () => [],
    }) as unknown as AprendizadoRepository;

  it("sem a chave, o histórico é o de antes (nenhuma chave nova)", async () => {
    const a = await createAprendizadoService(repo(), deps as never).paraMotor(scope, "tema", { dominio: "x.com.br" });
    expect(Object.keys(a.historico_marca ?? {}).sort()).toEqual(["assuntos_esgotados", "formulas_bloqueadas", "tipos_recentes"]);
  });

  it("com a chave, traz formas e fontes recentes (o mais novo primeiro), os itens e o resumo dos últimos posts", async () => {
    vi.stubEnv("ALTERNANCIA", "1");
    const a = await createAprendizadoService(repo(), deps as never).paraMotor(scope, "tema", { dominio: "x.com.br" });
    const h = a.historico_marca!;
    expect(h.formas_recentes).toEqual(["lista_de_identificacao", "emocao_em_serie"]);
    expect(h.fontes_recentes).toEqual(["vivencia", "post_que_rendeu"]);
    expect(h.refs_recentes).toEqual(["conta:marca:1"]);
    expect(h.posts_recentes).toEqual([
      { gancho: "Gancho novo", assunto: "assunto novo", forma: "lista_de_identificacao", fonte_ideia: "vivencia" },
      { gancho: "Gancho do meio", assunto: "assunto do meio", forma: "emocao_em_serie", fonte_ideia: "post_que_rendeu" },
      { gancho: "Gancho antigo" },
    ]);
  });

  it("com a chave e sem forma nem fonte guardadas, só o resumo dos posts entra", async () => {
    vi.stubEnv("ALTERNANCIA", "1");
    const sem = { ...repo(), pautasRecentes: async () => ({ ganchos: ["G"], memoria: [], posts: [{ gancho: "G", texto: "G" }] }) } as unknown as AprendizadoRepository;
    const h = (await createAprendizadoService(sem, deps as never).paraMotor(scope, "tema", { dominio: "x.com.br" })).historico_marca!;
    expect(h.formas_recentes).toBeUndefined();
    expect(h.fontes_recentes).toBeUndefined();
    expect(h.posts_recentes).toEqual([{ gancho: "G" }]);
  });
});
