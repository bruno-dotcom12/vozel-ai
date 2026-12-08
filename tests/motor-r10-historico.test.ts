// Rodada 10, A4: variedade por marca. Fórmula no máximo 1 vez por marca em 15 posts e nunca em 2 marcas na mesma
// semana; mesmo assunto no máximo 2 vezes em 15; rotação de pauta pelo histórico. Nada do texto de outra conta vai ao
// prompt: só "fórmula X bloqueada nesta semana" (decisão do Maestro).
import { describe, expect, it, vi } from "vitest";
import { createAprendizadoService, type AprendizadoRepository } from "@/lib/aprendizado";
import { assuntosEsgotados, chaveDoAssunto, FORMULAS, formulasDoTexto, mesmoAssunto } from "@/lib/qualidade/repeticao";
import { marcarPortao, portao, PREFIXO_PORTAO } from "@/lib/qualidade/portao";
import type { PostGerado, Rede } from "@/lib/types";

describe("fórmulas clonadas entre marcas", () => {
  it("acha as 7 fórmulas que o Bruno listou", () => {
    expect(formulasDoTexto("Estética é cara? Depende do que você faz.")).toEqual(["e-caro"]);
    expect(formulasDoTexto("Meu pão é mais caro? Sim, uns 20%.")).toEqual(["e-caro"]);
    expect(formulasDoTexto("Sabe quem mais sofre com isso?")).toEqual(["sabe-quem"]);
    expect(formulasDoTexto("Quase fechei a clínica em 2019.")).toEqual(["quase-fechei"]);
    expect(formulasDoTexto("Uma cliente chorou na nossa maca.")).toEqual(["cliente-chorou"]);
    expect(formulasDoTexto("Prefiro perder o cliente a mentir.")).toEqual(["prefiro-perder-cliente"]);
    expect(formulasDoTexto("Toda sexta a equipe para para o ritual do café.")).toEqual(["ritual-equipe"]);
    expect(formulasDoTexto("Na pandemia, o salão ficou vazio.")).toEqual(["pandemia-2020"]);
    expect(formulasDoTexto("Venda por indicação começa no atendimento.")).toEqual([]);
    expect(FORMULAS).toHaveLength(7);
  });
});

describe("mesmo assunto", () => {
  it("acidez do solo e solo ácido são o mesmo assunto; data de moagem não", () => {
    expect(chaveDoAssunto("acidez do solo")).toBe(chaveDoAssunto("solo ácido"));
    expect(mesmoAssunto("acidez do solo", "solo ácido")).toBe(true);
    expect(mesmoAssunto("acidez do solo", "data de moagem")).toBe(false);
  });

  it("assunto que já saiu 2 vezes nos últimos 15 posts está esgotado", () => {
    const recentes = ["acidez do solo", "solo ácido", "data de moagem", "custo do adubo"];
    expect(assuntosEsgotados(recentes)).toEqual(["acidez do solo"]);
  });
});

const post = (over: Partial<PostGerado> = {}): PostGerado => ({
  id: "p1", rede_principal: "instagram", formato: "carrossel", template: "capa-gancho",
  gancho: "Três perguntas antes de assinar o contrato",
  slides: [{ titulo: "Três perguntas antes de assinar o contrato", texto: "" }, { titulo: "1. Quem paga a multa?", texto: "Peça por escrito." }, { titulo: "2. Qual é o prazo?", texto: "Anote a data." }, { titulo: "3. Quem assina?", texto: "Confira." }],
  legendas: { instagram: "Três perguntas antes de assinar o contrato.\n\nUse na próxima reunião." } as Record<Rede, string>,
  hashtags: [], padrao_inspirador: "", por_que: "",
  ...over,
});

describe("portão: fórmula e assunto", () => {
  it("fórmula bloqueada (já usada pela marca ou por outra marca na semana) reprova", () => {
    const r = portao(post({ gancho: "Quase fechei a loja em 2019" }), { formulasBloqueadas: ["quase-fechei"] }).find((x) => x.codigo === "formula-bloqueada");
    expect(r?.corrigir).toMatch(/quase fechei/i);
    expect(portao(post({ gancho: "Quase fechei a loja em 2019" }), {}).map((x) => x.codigo)).not.toContain("formula-bloqueada");
  });

  it("assunto esgotado reprova", () => {
    const r = portao(post({ assunto: "solo ácido" }), { assuntosEsgotados: ["acidez do solo"] });
    expect(r.map((x) => x.codigo)).toContain("assunto-repetido");
  });

  // Pauta de verificação da R13: variedade do lote é régua interna; o segundo post vai para o log, sem aviso ao founder.
  it("no lote, a mesma fórmula em 2 posts: o segundo conta no log, sem aviso ao founder", () => {
    const log = vi.spyOn(console, "info").mockImplementation(() => {});
    const [a, b] = marcarPortao([post({ id: "p1", gancho: "Quase fechei a loja" }), post({ id: "p2", gancho: "Quase fechei o escritório" })], {});
    expect((a.precisa_revisao ?? []).some((x) => x.startsWith(PREFIXO_PORTAO))).toBe(false);
    expect((b.precisa_revisao ?? []).some((x) => x.startsWith(PREFIXO_PORTAO))).toBe(false);
    expect(log.mock.calls.flat().join(" ")).toMatch(/p2 .*formula_repetida_apos_reescrita/);
    log.mockRestore();
  });
});

describe("histórico da marca no aprendizado", () => {
  const scope = { workspaceId: "11111111-1111-4111-8111-111111111111", userId: "22222222-2222-4222-8222-222222222222", accessToken: "t" };
  const deps = { embeddar: async () => null, extrairRegra: async () => ({ acao: "nenhuma" as const }), segundoPlano: () => {}, agora: () => new Date("2026-10-01T12:00:00Z") };
  const repo = (semana: string[]) => ({
    listarRegras: async () => [],
    resumoDecisoes: async () => ({ total: 0, aprovados: 0, ultima: null }),
    temasRecusados: async () => [],
    pautasRecentes: async () => ({
      ganchos: ["Quase fechei a loja"],
      memoria: [],
      posts: [
        { gancho: "Quase fechei a loja", assunto: "acidez do solo", tipo_pauta: "caso", texto: "Quase fechei a loja." },
        { gancho: "Solo ácido não absorve", assunto: "solo ácido", tipo_pauta: "tutorial", texto: "Solo ácido não absorve." },
      ],
    }),
    formulasDaSemana: async () => semana,
  }) as unknown as AprendizadoRepository;

  it("o motor recebe os tipos recentes, os assuntos esgotados e as fórmulas bloqueadas (sem texto de outra conta)", async () => {
    const s = createAprendizadoService(repo(["cliente-chorou"]), deps as never);
    const a = await s.paraMotor(scope, "tema", { dominio: "minha-marca.com.br" });
    expect(a.historico_marca).toEqual({
      tipos_recentes: ["caso", "tutorial"],
      assuntos_esgotados: ["acidez do solo"],
      formulas_bloqueadas: ["quase-fechei", "cliente-chorou"],
    });
  });
});

describe("post recente lido da análise salva", () => {
  it("leva gancho, assunto, tipo e o texto da rede do post; post sem gancho fica de fora", async () => {
    const { postRecenteDoSalvo, formulasDasAnalises } = await import("@/lib/aprendizado");
    const salvo = { gancho: "Quase fechei", assunto: "caixa", tipo_pauta: "caso", rede_principal: "instagram", slides: [{ titulo: "Um", texto: "Dois" }], legendas: { instagram: "Legenda IG", linkedin: "Legenda LI" } };
    expect(postRecenteDoSalvo(salvo)).toEqual({ gancho: "Quase fechei", assunto: "caixa", tipo_pauta: "caso", texto: "Quase fechei\nUm\nDois\nLegenda IG" });
    expect(postRecenteDoSalvo({ slides: [] })).toBeNull();
    // As outras marcas da semana: só os ids das fórmulas, sem a marca de quem pede.
    const analises = [
      { dominio: "outra.com.br", posts: [{ gancho: "Uma cliente chorou na maca", slides: [], legendas: {} }] },
      { dominio: "minha.com.br", posts: [{ gancho: "Quase fechei a loja", slides: [], legendas: {} }] },
    ];
    expect(formulasDasAnalises(analises, "minha.com.br")).toEqual(["cliente-chorou"]);
  });
});

describe("o histórico chega ao pedido de cada post e à saída", () => {
  it("o pedido lista os assuntos esgotados e as fórmulas bloqueadas", async () => {
    const { DEMOS } = await import("@/lib/engine/demo");
    const { preferenciasSchema } = await import("@/lib/motor/contrato");
    const { montarContexto } = await import("@/lib/motor/contexto");
    const { pautaDoLote, pedidoDoPost } = await import("@/lib/motor/paralelo");
    const cora = DEMOS.find((d) => d.brand.dominio === "cora.com.br")!.brand;
    const pref = preferenciasSchema.parse({ perfil_alvo: "founder", objetivos: ["gerar_clientes"], publico_alvo: "Donas de loja de bairro" });
    const pauta = pautaDoLote(montarContexto(cora, pref, {}), 2, null, { assuntos_esgotados: ["acidez do solo"], formulas_bloqueadas: ["quase-fechei"] });
    const pedido = pedidoDoPost(pauta, 0);
    expect(pedido).toMatch(/assuntos que já saíram 2 vezes[^\n]*"acidez do solo"/);
    expect(pedido).toMatch(/fórmulas bloqueadas[^\n]*"quase fechei"/);
    expect(pedido).toMatch(/"assunto"/);
  });

  it("o assunto do modelo chega ao post", async () => {
    const { DEMOS } = await import("@/lib/engine/demo");
    const { contextoDosPosts, postDoMotor, postMotorSchema } = await import("@/lib/motor/saida");
    const cora = DEMOS.find((d) => d.brand.dominio === "cora.com.br")!.brand;
    const c = contextoDosPosts({ brand: cora, palpite: "agro", quantidade: 1, redes: ["instagram"] });
    const p = postMotorSchema.parse({ post_id: "p1", rede: "instagram", formato: "carrossel", template: "capa-gancho", gancho: "Solo ácido", slides_ou_arte: [{ titulo: "Solo ácido", texto: "" }], legenda: "Legenda.", assunto: "acidez do solo" });
    expect(postDoMotor(p, 0, [], c).extras.assunto).toBe("acidez do solo");
  });
});

describe("registro local das fórmulas da semana (lotes do mesmo processo, sem conta)", () => {
  it("o lote que terminou bloqueia a fórmula para outra marca, não para a própria", async () => {
    const { registrarFormulasDoLote, formulasLocaisDaSemana, limparRegistroLocal } = await import("@/lib/qualidade/repeticao");
    limparRegistroLocal();
    registrarFormulasDoLote("padaria.com.br", ["Quase fechei a padaria em 2019.", "Pão bom é pão descansado."], new Date("2026-10-01T10:00:00Z"));
    expect(formulasLocaisDaSemana("academia.com.br", new Date("2026-10-02T10:00:00Z"))).toEqual(["quase-fechei"]);
    expect(formulasLocaisDaSemana("padaria.com.br", new Date("2026-10-02T10:00:00Z"))).toEqual([]);
    // Depois de 7 dias, não bloqueia mais.
    expect(formulasLocaisDaSemana("academia.com.br", new Date("2026-10-09T11:00:00Z"))).toEqual([]);
  });
});
