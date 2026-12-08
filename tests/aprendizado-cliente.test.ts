import { describe, expect, it } from "vitest";
import {
  antesEDepois,
  corpoDecisao,
  ganhoSobreControle,
  lerPainelAprendizado,
  ordenarRegras,
  resumoAprovacao,
  situacaoDaRegra,
  somarWorkspaces,
  taxaDePrimeira,
  type RegraAprendida,
} from "@/lib/client/aprendizado";
import type { PostGerado } from "@/lib/types";

const POST: PostGerado = {
  id: "p1",
  rede_principal: "instagram",
  formato: "carrossel",
  template: "capa-gancho",
  gancho: "Gancho original",
  slides: [
    { titulo: "Um", texto: "texto um" },
    { titulo: "Dois", texto: "texto dois" },
  ],
  legendas: { instagram: "leg ig", linkedin: "leg li", x: "leg x", facebook: "leg fb" },
  hashtags: [],
  padrao_inspirador: "lista",
  por_que: "",
  trilho: "founder",
};

describe("corpo da decisão", () => {
  it("aprovado leva o post e o perfil do trilho, sem motivos", () => {
    const c = corpoDecisao("a1", POST, "aprovado", { recusa: { motivos: ["visual"] } });
    expect(c).toEqual({ analise_id: "a1", post_id: "p1", decisao: "aprovado", post: POST, perfil: "founder" });
  });

  it("recusado leva os motivos sem repetir e o texto livre só junto de 'outro'", () => {
    const c = corpoDecisao("a1", POST, "recusado", { recusa: { motivos: ["visual", "visual", "outro"], motivo_livre: "  cliente pediu sigilo  " } });
    expect(c.motivos).toEqual(["visual", "outro"]);
    expect(c.motivo_livre).toBe("cliente pediu sigilo");
  });

  it("'outro' sem texto sai da lista e texto livre é cortado em 300", () => {
    expect(corpoDecisao("a1", POST, "recusado", { recusa: { motivos: ["outro"], motivo_livre: "  " } })).not.toHaveProperty("motivos");
    const longo = corpoDecisao("a1", POST, "recusado", { recusa: { motivos: ["outro"], motivo_livre: "x".repeat(400) } });
    expect(longo.motivo_livre).toHaveLength(300);
  });

  it("post sem trilho não manda perfil (a rota usa founder)", () => {
    const { trilho: _t, ...semTrilho } = POST;
    void _t;
    expect(corpoDecisao("a1", semTrilho, "aprovado")).not.toHaveProperty("perfil");
  });
});

describe("antes e depois da edição", () => {
  it("só entram os campos que mudaram, com as mesmas chaves nos dois lados", () => {
    const r = antesEDepois(POST, { gancho: "Gancho novo", legendas: { instagram: "leg ig", linkedin: "nova li" } });
    expect(r).toEqual({ antes: { gancho: "Gancho original", legendas: { linkedin: "leg li" } }, depois: { gancho: "Gancho novo", legendas: { linkedin: "nova li" } } });
  });

  it("slides mudados vão inteiros", () => {
    const slides = [POST.slides[0], { titulo: "Dois", texto: "outro texto" }];
    expect(antesEDepois(POST, { slides })).toEqual({ antes: { slides: POST.slides }, depois: { slides } });
  });

  it("sem edição ou igual ao original, null", () => {
    expect(antesEDepois(POST, null)).toBeNull();
    expect(antesEDepois(POST, { gancho: "Gancho original", slides: POST.slides.map((s) => ({ ...s })) })).toBeNull();
  });
});

describe("resumo para o founder", () => {
  it("X de Y aprovados de primeira no período", () => {
    expect(resumoAprovacao({ aprovados_de_primeira: 12, total_decididos: 20, taxa_edicao: 0.1, regeneracoes_medias: 0.5, periodo_dias: 28 })).toBe(
      "12 de 20 posts aprovados de primeira nas últimas 4 semanas",
    );
    expect(resumoAprovacao({ aprovados_de_primeira: 1, total_decididos: 1, taxa_edicao: 0, regeneracoes_medias: 0, periodo_dias: 7 })).toBe(
      "1 de 1 post aprovado de primeira nos últimos 7 dias",
    );
  });

  it("sem decisões não mostra nada", () => {
    expect(resumoAprovacao({ aprovados_de_primeira: 0, total_decididos: 0, taxa_edicao: 0, regeneracoes_medias: 0, periodo_dias: 28 })).toBeNull();
    expect(resumoAprovacao(null)).toBeNull();
  });
});

describe("regras", () => {
  const regra = (id: string, evidencias: number, ativa = true, atualizado_em = "2026-09-28T10:00:00Z"): RegraAprendida => ({
    id,
    perfil: "founder",
    regra: `regra ${id}`,
    evidencias,
    ativa,
    atualizado_em,
  });

  it("diz quantas vezes apareceu e se já vale nos posts", () => {
    expect(situacaoDaRegra(regra("a", 1))).toEqual({ vezes: "Apareceu 1 vez", uso: "vale nos posts a partir de 3 vezes" });
    expect(situacaoDaRegra(regra("a", 4))).toEqual({ vezes: "Apareceu 4 vezes", uso: "já vale nos seus posts" });
    expect(situacaoDaRegra(regra("a", 4, false)).uso).toBe("desativada, fica fora dos posts");
  });

  it("ativas primeiro, depois as que mais apareceram", () => {
    const ordem = ordenarRegras([regra("a", 5, false), regra("b", 1), regra("c", 3), regra("d", 3, true, "2026-09-29T10:00:00Z")]).map((r) => r.id);
    expect(ordem).toEqual(["d", "c", "b", "a"]);
  });
});

describe("admin", () => {
  const m = (a: number, t: number, ed = 0, rg = 0) => ({ aprovados_de_primeira: a, total_decididos: t, taxa_edicao: ed, regeneracoes_medias: rg });

  it("taxa e ganho sobre o controle em pontos percentuais", () => {
    expect(taxaDePrimeira(m(3, 4))).toBe(0.75);
    expect(taxaDePrimeira(m(0, 0))).toBeNull();
    expect(ganhoSobreControle({ normal: m(3, 4), controle: m(1, 2) })).toBe(25);
    expect(ganhoSobreControle({ normal: m(3, 4), controle: m(0, 0) })).toBeNull();
  });

  it("soma as contas pesando as médias pelo número de decisões", () => {
    const ws = [
      { workspace_id: "w1", nome: "A", normal: m(8, 10, 0.2, 1), controle: m(1, 2), regras_ativas: 2, atualizado_em: null },
      { workspace_id: "w2", nome: "B", normal: m(5, 30, 0.6, 2), controle: m(0, 0), regras_ativas: 1, atualizado_em: null },
    ];
    const t = somarWorkspaces(ws);
    expect(t.normal.aprovados_de_primeira).toBe(13);
    expect(t.normal.total_decididos).toBe(40);
    expect(t.normal.taxa_edicao).toBeCloseTo(0.5);
    expect(t.normal.regeneracoes_medias).toBeCloseTo(1.75);
    expect(t.regras_ativas).toBe(3);
  });

  it("lê a resposta da rota com campos faltando sem quebrar", () => {
    const p = lerPainelAprendizado({
      periodo_dias: 28,
      workspaces: [
        { workspace_id: "w1", nome: "  ", normal: { aprovados_de_primeira: 1, total_decididos: 2 } },
        { nome: "sem id" },
        { workspace_id: "w2", nome: "Maior", normal: m(5, 9), controle: m(1, 1), regras_ativas: "2" },
      ],
    });
    expect(p.periodo_dias).toBe(28);
    expect(p.workspaces.map((w) => w.workspace_id)).toEqual(["w2", "w1"]);
    expect(p.workspaces[1]).toMatchObject({ nome: null, controle: m(0, 0), regras_ativas: 0 });
    expect(p.workspaces[0].regras_ativas).toBe(2);
    expect(lerPainelAprendizado(null)).toEqual({ workspaces: [], periodo_dias: 0, principios: [], principios_por_nicho: [] });
  });
});
