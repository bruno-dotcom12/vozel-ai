import { describe, expect, it } from "vitest";
import type { Scope } from "@/lib/assinatura/contrato";
import { createAprendizadoService, decisaoParaGravar, type AprendizadoRepository } from "@/lib/aprendizado";
import {
  desempenhoPorPrincipio, desempenhoPorPrincipioNicho, MIN_DECISOES_PRINCIPIO, principioValido,
  type DecisaoComPrincipio, type MetricaComPrincipio,
} from "@/lib/aprendizado/principios";
import { lerPainelAprendizado } from "@/lib/client/aprendizado";

const SCOPE = { userId: "22222222-2222-4222-8222-222222222222", workspaceId: "33333333-3333-4333-8333-333333333333" } as Scope;

const d = (principio: string | null, decisao: DecisaoComPrincipio["decisao"], primeira = decisao, motivos: string[] = []): DecisaoComPrincipio => ({ principio, decisao, primeira_decisao: primeira, motivos });
const m = (publicacao_id: string, principio: string | null, janela: MetricaComPrincipio["janela"], alcance: number | null, salv = 0, comp = 0, skip: number | null = null, nicho = "fintech"): MetricaComPrincipio =>
  ({ publicacao_id, principio, janela, nicho, alcance, salvamentos: salv, compartilhamentos: comp, skip_rate: skip });

describe("princípio do cânone no aprendizado (R9, item 6)", () => {
  it("id válido só em kebab-case e, com a lista do cânone, dentro dela; o resto vira null sem erro", () => {
    expect(principioValido("utilidade-pratica")).toBe("utilidade-pratica");
    expect(principioValido(" emocao-alta-excitacao ")).toBe("emocao-alta-excitacao");
    for (const ruim of [null, undefined, 3, "", "Utilidade Pratica", "a--b", "x; drop table", "a".repeat(81)]) expect(principioValido(ruim)).toBeNull();
    // Padrão: a lista do cânone (idsDoCanone); id em formato certo mas fora dela vira null.
    expect(principioValido("inventado-pelo-modelo")).toBeNull();
    expect(principioValido("inventado-pelo-modelo", null)).toBe("inventado-pelo-modelo");
    const ids = new Set(["utilidade-pratica"]);
    expect(principioValido("utilidade-pratica", ids)).toBe("utilidade-pratica");
    expect(principioValido("lacuna-de-informacao", ids)).toBeNull();
  });

  it("só entra princípio com 4 decisões ou mais; peça sem princípio fica de fora", () => {
    expect(MIN_DECISOES_PRINCIPIO).toBe(4);
    const r = desempenhoPorPrincipio([
      d("utilidade-pratica", "aprovado"), d("utilidade-pratica", "aprovado"), d("utilidade-pratica", "editado", "aprovado"),
      d("utilidade-pratica", "recusado", "recusado", ["assunto-errado", "nao-soa-como-eu"]), d("utilidade-pratica", "recusado", "recusado", ["assunto-errado"]),
      d("lacuna-de-informacao", "aprovado"), d("lacuna-de-informacao", "aprovado"), d("lacuna-de-informacao", "aprovado"),
      d(null, "aprovado"), d(null, "aprovado"), d(null, "aprovado"), d(null, "aprovado"),
    ]);
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ principio: "utilidade-pratica", decisoes: 5, aprovados: 3, recusados: 2, taxa_aprovacao: 0.6, taxa_de_primeira: 0.4, motivo_mais_comum: "assunto-errado", publicados: 0, ressonancia_media: null });
  });

  it("desempenho pela leitura mais madura de cada publicação: salvam e enviam por alcance, skip rate e alcance", () => {
    const decisoes = Array.from({ length: 4 }, () => d("utilidade-pratica", "aprovado"));
    const r = desempenhoPorPrincipio(decisoes, [
      m("p1", "utilidade-pratica", "24h", 500, 5, 5), m("p1", "utilidade-pratica", "7d", 1000, 30, 10, 0.4),
      m("p2", "utilidade-pratica", "72h", 2000, 20, 0, 0.6),
      m("p3", "utilidade-pratica", "7d", null),
      m("p4", null, "7d", 9999, 999, 999),
    ]);
    // p1 (7d): 40/1000 = 0,04; p2: 20/2000 = 0,01; média 0,025. Skip: 0,4 e 0,6.
    expect(r[0]).toMatchObject({ publicados: 3, ressonancia_media: 0.025, skip_rate_medio: 0.5, alcance_medio: 1500 });
  });

  it("por nicho, só pares com 4 publicações ou mais", () => {
    const met = [
      ...["a", "b", "c", "d"].map((id, i) => m(id, "utilidade-pratica", "7d", 1000, 10 * (i + 1), 0, null, "fintech")),
      ...["e", "f", "g"].map((id) => m(id, "utilidade-pratica", "7d", 1000, 10, 0, null, "healthtech")),
    ];
    expect(desempenhoPorPrincipioNicho(met)).toEqual([{ principio: "utilidade-pratica", nicho: "fintech", publicados: 4, ressonancia_media: 0.025, skip_rate_medio: null }]);
  });

  it("a decisão leva o princípio do post já conferido (inválido vira null; peça antiga segue sem o campo)", () => {
    const base = { analise_id: "A", post_id: "p1", decisao: "aprovado" as const };
    expect(decisaoParaGravar({ ...base, post: { gancho: "g", slides: [], legendas: {}, principio_aplicado: "utilidade-pratica" } }).post).toMatchObject({ principio_aplicado: "utilidade-pratica" });
    expect(decisaoParaGravar({ ...base, post: { gancho: "g", slides: [], legendas: {}, principio_aplicado: "Inventado Agora" } }).post).toMatchObject({ principio_aplicado: null });
    expect(decisaoParaGravar({ ...base, post: { gancho: "g", slides: [], legendas: {} } }).post).not.toHaveProperty("principio_aplicado");
    const roteiro = decisaoParaGravar({ tipo: "roteiro", analise_id: "A", roteiro_id: "r1", decisao: "aprovado", roteiro: { titulo: "t", gancho: "g", cenas: [], chamada_final: "", legenda: "", principio_aplicado: "lacuna-de-informacao" } });
    expect(roteiro.post).toMatchObject({ principio_aplicado: "lacuna-de-informacao" });
  });

  it("o resumo da conta traz por_principio; se a leitura por princípio falhar, o resto do painel segue", async () => {
    const decisoes = Array.from({ length: 4 }, (_, i) => d("utilidade-pratica", i ? "aprovado" : "recusado", i ? "aprovado" : "recusado", ["visual"]));
    const repo = {
      decisoesDesde: async () => [], lotesDesde: async () => [], decisoesDaAnalise: async () => [],
      decisoesComPrincipio: async () => decisoes,
      metricasComPrincipio: async () => [m("p1", "utilidade-pratica", "7d", 1000, 50, 0)],
    } as unknown as AprendizadoRepository;
    const svc = createAprendizadoService(repo, { embeddar: async () => null, extrairRegra: async () => ({ acao: "nenhuma" }) as never });
    const r = await svc.metricas(SCOPE, 28);
    expect(r.por_principio).toEqual([expect.objectContaining({ principio: "utilidade-pratica", decisoes: 4, taxa_aprovacao: 0.75, motivo_mais_comum: "visual", publicados: 1, ressonancia_media: 0.05 })]);
    const quebrado = { ...repo, decisoesComPrincipio: async () => { throw new Error("coluna não existe"); } } as unknown as AprendizadoRepository;
    const r2 = await createAprendizadoService(quebrado, { embeddar: async () => null, extrairRegra: async () => ({ acao: "nenhuma" }) as never }).metricas(SCOPE, 28);
    expect(r2.por_principio).toBeUndefined();
    expect(r2.total_decididos).toBe(0);
  });

  it("o admin lê as listas de princípio da resposta e tolera resposta antiga, sem elas", () => {
    const p = { principio: "utilidade-pratica", decisoes: 4, aprovados: 3, recusados: 1, taxa_aprovacao: 0.75, taxa_de_primeira: 0.5, motivo_mais_comum: "visual", publicados: 2, ressonancia_media: 0.03, skip_rate_medio: null, alcance_medio: 800 };
    const painel = lerPainelAprendizado({
      periodo_dias: 28, principios: [p, { principio: 7 }], principios_por_nicho: [{ principio: "utilidade-pratica", nicho: "fintech", publicados: 4, ressonancia_media: 0.02, skip_rate_medio: 0.5 }],
      workspaces: [{ workspace_id: "w1", nome: "a@b.c", normal: {}, controle: {}, regras_ativas: 1, por_principio: [p] }],
    });
    expect(painel.principios).toEqual([p]);
    expect(painel.principios_por_nicho).toHaveLength(1);
    expect(painel.workspaces[0].por_principio).toEqual([p]);
    const antigo = lerPainelAprendizado({ periodo_dias: 28, workspaces: [{ workspace_id: "w1", normal: {}, controle: {} }] });
    expect(antigo).toMatchObject({ principios: [], principios_por_nicho: [], workspaces: [{ por_principio: [] }] });
  });
});
