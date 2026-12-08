// Rodada 8: guardas de seguros (Susep) e de imóveis no motor, com a mesma estrutura das de saúde e da OAB.
import { describe, expect, it } from "vitest";
import { ehNichoImobiliario, ehNichoSeguros, guardaImobiliaria, guardaSeguros, nichosRegulados, PREENCHER_SAUDE, tiquesDosTextos } from "@/lib/aprendizado/tiques";
import { aplicarGuardaImobiliaria, aplicarGuardaSeguros } from "@/lib/motor/guarda-saude";
import type { PostGerado } from "@/lib/types";

const post = (gancho: string, legenda = "") =>
  ({ id: "p1", rede_principal: "instagram", formato: "carrossel", template: "capa-gancho", gancho, slides: [{ titulo: gancho, texto: "" }], legendas: { instagram: legenda, linkedin: "", x: "", facebook: "" }, hashtags: [], padrao_inspirador: "x", por_que: "" }) as unknown as PostGerado;

describe("seguros (Susep)", () => {
  it.each([
    "O nosso seguro cobre tudo.",
    "Indenização garantida em caso de sinistro.",
    "Garantimos a sua cobertura.",
    "Você vai receber a indenização sem dor de cabeça.",
    "Proteção 100% garantida para a sua família.",
    "Sua família nunca fica desamparada.",
  ])("promessa vira [PREENCHER]: %s", (f) => {
    const r = guardaSeguros(f);
    expect(r.mexeu).toBe(true);
    expect(r.texto).toBe(PREENCHER_SAUDE);
  });

  it.each([
    "A cobertura de terceiros paga danos que você causar a outro carro, dentro do limite da apólice.",
    "Cada apólice tem condições e exclusões: leia antes de assinar.",
    "Franquia é o valor que você paga no sinistro.",
  ])("informação passa: %s", (f) => expect(guardaSeguros(f).mexeu).toBe(false));

  it("nicho pelo id e pelo texto da marca", () => {
    expect(ehNichoSeguros("seguros")).toBe(true);
    expect(ehNichoSeguros(null, "Corretora de seguros com registro na Susep")).toBe(true);
    expect(ehNichoSeguros("fintech", "Conta digital")).toBe(false);
  });
});

describe("imóveis", () => {
  it.each([
    "Esse apartamento vai valorizar muito.",
    "Valorização garantida no bairro.",
    "Rentabilidade garantida com o aluguel.",
    "Rende 1% ao mês de aluguel.",
    "Investimento sem risco para a sua família.",
    "Imóvel nunca desvaloriza.",
    "Dobre o seu patrimônio com imóveis na planta.",
  ])("promessa vira [PREENCHER]: %s", (f) => expect(guardaImobiliaria(f).mexeu).toBe(true));

  it.each([
    "O bairro tem metrô a 500 metros e duas escolas.",
    "Antes de comprar, confira a matrícula e as certidões.",
    "O preço do metro quadrado na região mudou nos últimos anos; vale comparar.",
  ])("informação passa: %s", (f) => expect(guardaImobiliaria(f).mexeu).toBe(false));

  it("nicho pelo id e pelo texto da marca", () => {
    expect(ehNichoImobiliario("imobiliario")).toBe(true);
    expect(ehNichoImobiliario(null, "Imobiliária com CRECI ativo")).toBe(true);
    expect(nichosRegulados("seguros")).toEqual({ saude: false, juridico: false, seguros: true, imobiliario: false });
  });
});

describe("no motor", () => {
  it("a checagem de tiques acusa a promessa com a marca do nicho", () => {
    const t = tiquesDosTextos([{ onde: "gancho", texto: "O seguro que cobre tudo." }], { seguros: true, soSaude: true });
    expect(t[0].corrigir).toMatch(/^promessa de seguro/);
    expect(tiquesDosTextos([{ onde: "gancho", texto: "Vai valorizar 30% em um ano." }], { imobiliario: true, soSaude: true })[0].corrigir).toMatch(/^promessa de imóvel/);
    expect(tiquesDosTextos([{ onde: "gancho", texto: "O seguro que cobre tudo." }], { soSaude: true })).toEqual([]);
  });

  it("aplicarGuarda troca a frase e manda o post para revisão com o aviso", () => {
    const s = aplicarGuardaSeguros([post("Seguro de vida explicado.", "Indenização garantida para a família. Leia a apólice.")], undefined);
    expect(s.trocados).toBe(1);
    expect(s.posts[0].legendas.instagram).toContain("[PREENCHER");
    expect(s.posts[0].legendas.instagram).toContain("Leia a apólice.");
    expect((s.posts[0] as PostGerado & { precisa_revisao?: string[] }).precisa_revisao?.[0]).toMatch(/Susep/);
    const i = aplicarGuardaImobiliaria([post("Esse apartamento vai valorizar.")], undefined);
    expect(i.trocados).toBeGreaterThan(0);
    expect((i.posts[0] as PostGerado & { precisa_revisao?: string[] }).precisa_revisao?.[0]).toMatch(/valorização/);
  });
});
