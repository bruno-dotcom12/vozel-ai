// Rodada 19 (Forja, Onda 1): a alternância na pauta e no estrategista. Com a chave (o histórico da alternância na pauta e
// a entrada "alternancia" no estrategista), cada vaga ganha a fonte da ideia do rodízio, a forma evita as recentes, o
// estrategista vê o histórico da marca e a resposta é conferida pelo código. Sem a chave: tests/r19-alternancia-igual.test.ts.
import { describe, expect, it } from "vitest";
import { DEMOS } from "@/lib/engine/demo";
import { preferenciasSchema } from "@/lib/motor/contrato";
import { montarContexto } from "@/lib/motor/contexto";
import { pautaDoLote } from "@/lib/motor/paralelo";
import { candidatosDoEstrategista, lerEstrategia, pautaComEstrategia, pedidoDoEstrategista, pedirEstrategia, SISTEMA_ESTRATEGISTA, type EntradaEstrategista } from "@/lib/motor/estrategista";
import { contextoDosPosts, postDoMotor, postMotorSchema } from "@/lib/motor/saida";
import { materialDasFontes, postsQueRenderam, SISTEMA_ALTERNANCIA, type HistoricoDaAlternancia, type FonteDaIdeia } from "@/lib/motor/alternancia";
import type { MemoriaMotor } from "@/lib/memoria/contrato";
import type { ViraisDoLote } from "@/lib/radar/origem";
import type { LLM } from "@/lib/llm";
import { viral } from "./fixtures-r13";

const cora = DEMOS.find((d) => d.brand.dominio === "cora.com.br")!.brand;
const noticias = [
  { titulo: "Regra nova muda o prazo", resumo: "O que mudou e quem sente", url: "https://exemplo.com/regra-nova", data: "2026-10-02" },
  { titulo: "Outro fato do setor", resumo: "Resumo do fato", url: "https://exemplo.com/outro-fato", data: "2026-10-03" },
];
const mkPref = (extra: Record<string, unknown> = {}) => preferenciasSchema.parse({ perfil_alvo: "founder", objetivos: ["gerar_clientes"], publico_alvo: "Donos de pequenas empresas", ...extra });
const id = (k: number) => `aaaaaaaa-aaaa-4aaa-8aaa-${String(k).padStart(12, "0")}`;
const memoria: MemoriaMotor = {
  itens: [
    { id: id(1), perfil: "founder", tipo: "cliente", texto: "Uma cliente perdeu R$ 11 mil em 3 meses com boleto atrasado.", fonte: "manual", usado_em_posts: 0, similaridade: null },
    { id: id(2), perfil: "founder", tipo: "historia", texto: "Abri a empresa depois de fechar o caixa no papel por 5 anos.", fonte: "manual", usado_em_posts: 0, similaridade: null },
    { id: id(3), perfil: "founder", tipo: "dado", texto: "A taxa de cancelamento caiu de 14% para 9%.", fonte: "manual", usado_em_posts: 0, similaridade: null },
  ] as MemoriaMotor["itens"],
  estilo: {},
};
const ctxSem = montarContexto(cora, mkPref(), { memoria });
const ctx = montarContexto(cora, mkPref({ noticias, conhecimento_founder: { crenca_contraria: "Cobrar em dia é cuidado com o cliente." } }), { memoria });
const virais: ViraisDoLote = {
  nicho: "fintech",
  posts: [
    viral("car", { multiplo: 12, layout: "so-tipografia" }),
    viral("car2", { multiplo: 9, layout: "foto-cheia", tipo: "contraintuitivo" }),
    viral("pr", { formato: "print-tweet", multiplo: 8, layout: "print", laminas: 1 }),
  ].map((v) => ({ viral: v as never, emprestado: false })),
  videos: [],
};
const conta = {
  usuario: "marca",
  voz: "direta",
  acima_da_media: [
    { multiplo: 3.1, formato: "carrossel", assunto: "o dia de fechar o caixa", gancho: "Segunda é dia de fechar o caixa", por_que: "rotina" },
    { multiplo: 2.2, formato: "imagem", assunto: "cobrança sem constrangimento", gancho: "Cobrar é cuidar", por_que: "dor" },
  ],
};
const queRenderam = postsQueRenderam({ conta } as never);
const hist = (extra: Partial<HistoricoDaAlternancia> = {}): HistoricoDaAlternancia => ({ fontes_recentes: [], formas_recentes: [], posts_que_renderam: queRenderam, ...extra });

describe("pauta com a alternância", () => {
  it("cada vaga ganha a fonte da ideia, sem repetir no lote, com a notícia e o post do perfil em jogo", () => {
    const pauta = pautaDoLote(ctx, 5, null, { alternancia: hist() }, virais);
    const fontes = pauta.map((p) => p.fonte_ideia);
    expect(fontes.every(Boolean)).toBe(true);
    expect(new Set(fontes.map((f) => f!.tipo)).size).toBe(5);
    expect(fontes.find((f) => f!.tipo === "noticia")?.ref).toMatch(/^https:\/\/exemplo\.com\//);
    expect(fontes.find((f) => f!.tipo === "post_que_rendeu")?.ref).toMatch(/^conta:marca:/);
  });

  it("sem notícia, a fonte é pulada e a vaga registra de onde caiu", () => {
    const pauta = pautaDoLote(ctxSem, 4, null, { alternancia: hist() }, virais);
    expect(pauta.map((p) => p.fonte_ideia?.tipo)).not.toContain("noticia");
    expect(pauta.some((p) => p.fonte_ideia?.caiu_de?.includes("noticia"))).toBe(true);
  });

  it("o lote seguinte não começa pela fonte do último post nem pelas formas recentes", () => {
    const um = pautaDoLote(ctx, 3, null, { alternancia: hist() }, virais);
    const dois = pautaDoLote(
      ctx,
      3,
      null,
      { alternancia: hist({ fontes_recentes: um.map((p) => p.fonte_ideia!.tipo).reverse(), formas_recentes: um.map((p) => p.forma!).reverse() }) },
      virais,
    );
    expect(dois[0].fonte_ideia!.tipo).not.toBe(um[um.length - 1].fonte_ideia!.tipo);
    // A forma muda: a marca não repete nos 3 posts novos as que acabou de usar (há formas livres para o formato).
    const recentes = new Set(um.map((p) => p.forma));
    expect(dois.filter((p) => recentes.has(p.forma)).length).toBeLessThan(3);
  });

  it("a vaga de emprego não gasta uma fonte do rodízio", () => {
    const comVaga = montarContexto(cora, mkPref({ noticias, objetivos: ["contratar", "gerar_clientes"] }), { memoria, redes: ["linkedin", "instagram"] });
    const pauta = pautaDoLote(comVaga, 4, null, { alternancia: hist() }, virais);
    for (const p of pauta) expect(Boolean(p.fonte_ideia)).toBe(!p.vaga);
  });

  it("a pauta com a chave só ganha fonte_ideia e a marca da prevenção (Onda 2b): o resto fica igual", () => {
    const sem = pautaDoLote(ctx, 4, null, {}, virais);
    const com = pautaDoLote(ctx, 4, null, { alternancia: hist() }, virais);
    const semFonte = com.map(({ fonte_ideia: _f, prevencao: _v, ...p }) => (void [_f, _v], p));
    expect(semFonte).toEqual(sem);
  });
});

// ---------- O estrategista ----------

const pauta0 = pautaDoLote(ctx, 3, null, { alternancia: hist({ fontes_recentes: ["vivencia"] }) }, virais);
const material = materialDasFontes(ctx, virais, queRenderam);
const posts = [
  { gancho: "Toda segunda três boletos vencem", assunto: "boleto atrasado", forma: "lista_de_identificacao", fonte_ideia: "vivencia", arquetipo: "cena_do_grupo" },
  { gancho: "O erro que custa um mês", assunto: "erro de cobrança", forma: "emocao_em_serie", fonte_ideia: "crenca_contraria" },
];

function entrada(com = true, over: Partial<EntradaEstrategista> = {}): EntradaEstrategista {
  const { candidatos, servem } = candidatosDoEstrategista(ctx, pauta0, virais, {}, { tipos: ["founder_pessoal"] });
  return { ctx, pauta: pauta0, candidatos, servem, concorrentes: [], ...(com ? { alternancia: { material, posts } } : {}), ...over };
}

const gancho = (texto: string) => ({ texto, tipo: "cena", arquetipo: "confronto", entende: 8, sente_na_pele: 8, misterio: 8, alguem_liga: 8 });
const vaga = (v: string, extra: Record<string, unknown> = {}) => ({
  vaga: v, objetivo_do_post: "gerar_clientes", leitor: "Dono de empresa", o_que_o_leitor_sente: "vergonha de cobrar", assunto: `Assunto da vaga ${v}`, fatos_que_sustentam: [], memoria_usada: [],
  forma: { id: "", por_que: "", o_que_seguir: "", forma_copiavel: 0 }, formato: "carrossel", ganchos: [gancho(`Eu tinha vergonha de cobrar ${v}`)], gancho_escolhido: `Eu tinha vergonha de cobrar ${v}`, por_que_este: "cena", ...extra,
});
const resposta = (vagas: unknown[]) => JSON.stringify({ o_que_funciona: ["cena concreta"], vagas });

describe("pedido do estrategista com a alternância", () => {
  it("traz o histórico da marca, os posts que renderam, as notícias e a fonte de cada vaga", () => {
    const pedido = pedidoDoEstrategista(entrada());
    expect(pedido).toContain("# O que a marca já publicou");
    expect(pedido).toContain("Toda segunda três boletos vencem");
    expect(pedido).toContain("forma: lista_de_identificacao");
    expect(pedido).toContain("fonte da ideia: vivencia");
    expect(pedido).toContain("# Posts do perfil que mais renderam");
    expect(pedido).toContain("conta:marca:1");
    expect(pedido).toContain("# Notícias do momento");
    expect(pedido).toContain("https://exemplo.com/regra-nova");
    for (const p of pauta0) expect(pedido).toContain(`fonte da ideia desta vaga (rodízio da marca): ${p.fonte_ideia!.tipo}`);
  });

  it("sem a entrada da alternância, o pedido é o de antes (sem bloco nem linha de fonte)", () => {
    const pedido = pedidoDoEstrategista(entrada(false));
    expect(pedido).not.toContain("O que a marca já publicou");
    expect(pedido).not.toContain("fonte da ideia");
    expect(pedido).not.toContain("Posts do perfil que mais renderam");
  });

  it("o sistema ganha o complemento só com a alternância", async () => {
    const sistemas: string[] = [];
    const llm = { nome: "falso", gerar: async (s: string) => (sistemas.push(s), resposta([vaga("p1")])) } as unknown as LLM;
    await pedirEstrategia(llm, entrada(false));
    await pedirEstrategia(llm, entrada(true));
    expect(sistemas[0]).toBe(SISTEMA_ESTRATEGISTA);
    expect(sistemas[1]).toBe(`${SISTEMA_ESTRATEGISTA}\n\n${SISTEMA_ALTERNANCIA}`);
  });

  it("o complemento não traz travessão, 'grátis' nem caso fixo", () => {
    expect(SISTEMA_ALTERNANCIA).not.toMatch(/—|grátis|gratuito|\bfree\b/i);
  });
});

describe("a resposta do estrategista com a alternância, conferida pelo código", () => {
  const outraFonte = (usadas: (FonteDaIdeia | undefined)[]): FonteDaIdeia => (["vivencia", "post_que_rendeu", "noticia", "crenca_contraria", "viral_radar"] as const).find((t) => !usadas.includes(t))!;
  const atribuidas = pauta0.map((p) => p.fonte_ideia!.tipo);

  it("sem troca, a vaga fica com a fonte do rodízio, e o 'traz de novo' é guardado", () => {
    const lido = lerEstrategia(resposta([vaga("p1", { traz_de_novo: "mostra a rotina, que ainda não saiu" }), vaga("p2"), vaga("p3")]), entrada())!;
    expect(lido.vagas.get("p1")!.fonte?.tipo).toBe(atribuidas[0]);
    expect(lido.vagas.get("p1")!.traz_de_novo).toBe("mostra a rotina, que ainda não saiu");
    expect(lido.vagas.get("p2")!.traz_de_novo).toBeUndefined();
  });

  it("a troca vale com justificativa, material e sem repetir no lote", () => {
    const nova = outraFonte(atribuidas);
    const lido = lerEstrategia(resposta([vaga("p1", { fonte_da_ideia: { tipo: nova, ref: "", trocou_porque: "o assunto do rodízio não rende para esta marca" } }), vaga("p2"), vaga("p3")]), entrada())!;
    expect(lido.vagas.get("p1")!.fonte).toMatchObject({ tipo: nova, trocada: { de: atribuidas[0], porque: "o assunto do rodízio não rende para esta marca" } });
  });

  it("a troca sem motivo não vale", () => {
    const nova = outraFonte(atribuidas);
    const lido = lerEstrategia(resposta([vaga("p1", { fonte_da_ideia: { tipo: nova, ref: "", trocou_porque: "" } }), vaga("p2"), vaga("p3")]), entrada())!;
    expect(lido.vagas.get("p1")!.fonte?.tipo).toBe(atribuidas[0]);
    expect(lido.vagas.get("p1")!.fonte?.trocada).toBeUndefined();
  });

  it("a troca para a fonte de outra vaga do lote não vale", () => {
    const lido = lerEstrategia(resposta([vaga("p1", { fonte_da_ideia: { tipo: atribuidas[1], ref: "", trocou_porque: "gosto mais" } }), vaga("p2"), vaga("p3")]), entrada())!;
    expect(lido.vagas.get("p1")!.fonte?.tipo).toBe(atribuidas[0]);
  });

  it("a troca para fonte sem material não vale (notícia sem notícia)", () => {
    const semNoticia = { ...material, noticia: [] };
    const e = entrada(true, { alternancia: { material: semNoticia, posts } });
    const lido = lerEstrategia(resposta([vaga("p1", { fonte_da_ideia: { tipo: "noticia", ref: "https://exemplo.com/inventada", trocou_porque: "é fato do dia" } }), vaga("p2"), vaga("p3")]), e)!;
    expect(lido.vagas.get("p1")!.fonte?.tipo).toBe(atribuidas[0]);
  });

  it("a troca para notícia leva o link da lista; link inventado vira o primeiro da lista", () => {
    // Duas vagas e a marca sem usar crença nem viral: a notícia sobra no lote e pode ser a troca.
    const pauta = pautaDoLote(ctx, 2, null, { alternancia: hist({ fontes_recentes: ["vivencia", "post_que_rendeu", "noticia"] }) }, virais);
    expect(pauta.map((p) => p.fonte_ideia!.tipo)).not.toContain("noticia");
    const e = entrada(true, { pauta, servem: pauta.map(() => []), candidatos: [] });
    const troca = (ref: string) => lerEstrategia(resposta([vaga("p1", { fonte_da_ideia: { tipo: "noticia", ref, trocou_porque: "é fato do dia" } }), vaga("p2")]), e)!.vagas.get("p1")!.fonte;
    expect(troca("https://exemplo.com/outro-fato")).toMatchObject({ tipo: "noticia", ref: "https://exemplo.com/outro-fato" });
    expect(troca("https://inventado.com/x")).toMatchObject({ tipo: "noticia", ref: "https://exemplo.com/regra-nova" });
  });

  it("sem a alternância na entrada, o que o modelo mandar de fonte é ignorado: a estratégia é a de antes", () => {
    const lido = lerEstrategia(resposta([vaga("p1", { fonte_da_ideia: { tipo: "noticia", ref: "", trocou_porque: "x" }, traz_de_novo: "algo" }), vaga("p2"), vaga("p3")]), entrada(false))!;
    expect(lido.vagas.get("p1")).not.toHaveProperty("fonte");
    expect(lido.vagas.get("p1")).not.toHaveProperty("traz_de_novo");
  });

  it("a pauta refeita pela estratégia leva a fonte decidida (a trocada vale sobre a do rodízio)", () => {
    const nova = outraFonte(atribuidas);
    const e = entrada();
    const lido = lerEstrategia(resposta([vaga("p1", { fonte_da_ideia: { tipo: nova, ref: "", trocou_porque: "o assunto do rodízio não rende" } }), vaga("p2"), vaga("p3")]), e)!;
    const pauta = pautaComEstrategia(ctx, pauta0, lido, e.candidatos, null, { alternancia: hist({ fontes_recentes: ["vivencia"] }) }, virais);
    expect(pauta[0].fonte_ideia?.tipo).toBe(nova);
    expect(pauta[1].fonte_ideia?.tipo).toBe(atribuidas[1]);
  });
});

describe("o post guarda a fonte da ideia", () => {
  it("fonte_ideia e fonte_ref da pauta chegam ao post salvo (e a forma, que já chegava)", () => {
    const c = contextoDosPosts({ brand: cora, palpite: "fintech", quantidade: 1, redes: ["instagram"], pautaPorPostId: new Map([["p1", { rede: "instagram", forma: "lista_de_identificacao", fonte_ideia: "noticia" as const, fonte_ref: "https://exemplo.com/regra-nova" }]]) });
    const p = postMotorSchema.parse({ post_id: "p1", rede: "instagram", formato: "carrossel", template: "capa-gancho", gancho: "Boleto vence na segunda", slides_ou_arte: [{ titulo: "Boleto vence na segunda", texto: "" }], legenda: "Legenda." });
    const { extras } = postDoMotor(p, 0, [], c);
    expect(extras).toMatchObject({ forma: "lista_de_identificacao", fonte_ideia: "noticia", fonte_ref: "https://exemplo.com/regra-nova" });
  });

  it("sem fonte na pauta, o post não ganha o campo", () => {
    const c = contextoDosPosts({ brand: cora, palpite: "fintech", quantidade: 1, redes: ["instagram"], pautaPorPostId: new Map([["p1", { rede: "instagram" }]]) });
    const p = postMotorSchema.parse({ post_id: "p1", rede: "instagram", formato: "carrossel", template: "capa-gancho", gancho: "Boleto vence na segunda", slides_ou_arte: [{ titulo: "Boleto vence na segunda", texto: "" }], legenda: "Legenda." });
    expect(postDoMotor(p, 0, [], c).extras).not.toHaveProperty("fonte_ideia");
  });
});
