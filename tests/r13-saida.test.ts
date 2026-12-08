// Rodada 13: o viral_origem do post e do roteiro é montado pelo código a partir do viral que a pauta atribuiu, nunca
// pelo modelo; padrao_inspirador e os gatilhos são os do viral. Post que fugiu do formato do viral fica sem origem.
import { describe, expect, it } from "vitest";
import { DEMOS } from "@/lib/engine/demo";
import { saidaMotorSchema, saidaParaAnaliseIA, type PautaDoPost } from "@/lib/motor/saida";
import { viralOrigemDe, type CandidatoOrigem } from "@/lib/radar/origem";
import { origemDaPauta } from "@/lib/motor/paralelo";
import { viral } from "./fixtures-r13";

const cora = DEMOS.find((d) => d.brand.dominio === "cora.com.br")!;
const post = (id: string, formato: string, extra: Record<string, unknown> = {}) => ({
  post_id: id, rede: "instagram", formato, template: "capa-gancho", objetivo: "gerar_clientes", gancho: "Você sabe quanto cada boleto atrasado custa?",
  slides_ou_arte: [{ titulo: "Você sabe quanto cada boleto atrasado custa?", texto: "" }, { titulo: "A conta", texto: "R$ 11 mil em 3 meses." }],
  legenda: "Você sabe quanto cada boleto atrasado custa?\n\nUma cliente perdeu R$ 11 mil.", hashtags: [], chamada_final: "", por_que_funciona: "",
  padrao_referencia: { nome: "Carrossel com gancho de curiosidade", fonte_url: "" }, gatilho_salvar: "checklist", gatilho_compartilhar: "", ...extra,
});
const roteiro = (id: string) => ({
  roteiro_id: id, titulo: "t", rede: "instagram", duracao_seg: 40, gancho: "Você sabe quanto custa?", gancho_tela: "Quanto custa?",
  cenas: [{ fala: "Abri a planilha." }, { fala: "Olha a conta." }], chamada_final: "Comenta CONTA.", legenda: "Legenda.",
});

describe("viral_origem pelo código", () => {
  const c = { viral: viral("orig", { multiplo: 9, salvar: "nenhum", compartilhar: "opiniao_forte" }), emprestado: false } as unknown as CandidatoOrigem;
  const pautaPorPostId = new Map<string, PautaDoPost>([
    ["p1", { rede: "instagram", origem: origemDaPauta(c) }],
    ["p2", { rede: "instagram", origem: origemDaPauta(c) }],
    ["p3", { rede: "instagram" }],
  ]);
  const bruto = saidaMotorSchema.parse({
    posts: [post("p1", "carrossel", { viral_origem: { id: "inventado" } }), post("p2", "print_de_tweet"), post("p3", "carrossel")],
    roteiros: [roteiro("origem-v1"), roteiro("v2")],
  });
  const r = saidaParaAnaliseIA(bruto, {
    brand: cora.brand, palpite: "fintech", quantidade: 4, redes: ["instagram"], pautaPorPostId,
    roteiroPorId: new Map([["origem-v1", origemDaPauta({ ...c, viral: viral("reel", { formato: "video" }) as never })]]),
  });

  it("o post da pauta com viral ganha o viral_origem, o padrão e os gatilhos do viral", () => {
    expect(r.extrasPosts[0].viral_origem).toEqual(viralOrigemDe(c));
    expect(r.analise.posts[0].padrao_inspirador).toBe("carrossel--pergunta");
    expect(r.extrasPosts[0]).toMatchObject({ gatilho_salvar: "nenhum", gatilho_compartilhar: "opiniao_forte" });
  });

  it("o modelo trocou o formato: sem viral_origem (o post não segue mais o viral)", () => {
    expect(r.extrasPosts[1].viral_origem).toBeUndefined();
  });

  it("sem viral na pauta, nada muda", () => {
    expect(r.extrasPosts[2].viral_origem).toBeUndefined();
    expect(r.extrasPosts[2].gatilho_salvar).toBe("checklist");
  });

  it("o roteiro da pauta com Reels de origem ganha o viral_origem dele; o roteiro novo, não", () => {
    expect(r.roteiros?.[0].viral_origem?.id).toBe("reel");
    expect(r.roteiros?.[1].viral_origem).toBeUndefined();
  });
});
