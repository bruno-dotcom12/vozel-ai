// Rodada 19 (Forja, Onda 2b, item 2): as falas reais do founder como fonte. Decisão do Bruno (opção A): a fala vem LIGADA AO CASO a que pertence
// (a rebanca mostrou que a fala de outro caso vira atribuição errada) e traz "posso citar este cliente pelo nome" (padrão: não).
// O estrategista e o escritor só põem entre aspas fala literal dessa fonte, no caso dela; a fidelidade aceita essas aspas e barra as outras; o nome de
// quem falou só chega ao modelo com o campo marcado. Tudo atrás de ALTERNANCIA=1; o dado vive em Preferencias.falas_reais (sem migração).
import { afterEach, describe, expect, it, vi } from "vitest";
import { DEMOS } from "@/lib/engine/demo";
import { preferenciasSchema } from "@/lib/motor/contrato";
import { contextoContaSchema } from "@/lib/workspace/contexto";
import { montarContexto } from "@/lib/motor/contexto";
import { fontesRotuladas, textosDasFontes } from "@/lib/motor/checar-numeros";
import { pontosParaConferir } from "@/lib/qualidade/fidelidade";
import { pautaDoLote, pedidoDoPost } from "@/lib/motor/paralelo";
import { lerEstrategia, pautaComEstrategia, pedidoDoEstrategista, pedirEstrategia, SISTEMA_ESTRATEGISTA, type EntradaEstrategista } from "@/lib/motor/estrategista";
import { materialDasFontes, SISTEMA_ALTERNANCIA } from "@/lib/motor/alternancia";
import { blocoDasFalas, escolherFalasDoLote, falasDoMotor, linhasDasFalasDaVaga, MAX_FALAS_POR_VAGA, SISTEMA_FALAS, textoDaFalaComoFonte } from "@/lib/motor/falas";
import { saidaMotorSchema, saidaParaAnaliseIA } from "@/lib/motor/saida";
import type { MemoriaMotor } from "@/lib/memoria/contrato";
import type { LLM } from "@/lib/llm";
import type { PostGerado } from "@/lib/types";

afterEach(() => vi.unstubAllEnvs());

const cora = DEMOS.find((d) => d.brand.dominio === "cora.com.br")!.brand;
const FALAS_BRUTAS = [
  { caso: "a cliente que ia trocar o aparelho que pingava", fala: "Eu já ia comprar outro, achei que tinha acabado", quem: "uma cliente" },
  { caso: "o gestor que contratou a plataforma", fala: "Meu público vai mesmo usar mais um app?", quem: "o gestor", nome: "Marcos Tavares", pode_citar_nome: true },
  { caso: "o dono da loja de tintas", fala: "Eu não sabia que respirava aquilo", quem: "um cliente", nome: "Seu Valdeir" },
];
const pref = (extra: Record<string, unknown> = {}) => preferenciasSchema.parse({ perfil_alvo: "founder", objetivos: ["gerar_clientes"], publico_alvo: "Donos de pequenas empresas", ...extra });

describe("o contrato de dados: Preferencias.falas_reais", () => {
  it("cada fala tem o caso, a fala literal, quem disse (genérico), o nome (opcional) e pode_citar_nome (padrão: não)", () => {
    const p = pref({ falas_reais: FALAS_BRUTAS });
    expect(p.falas_reais).toHaveLength(3);
    expect(p.falas_reais![0]).toMatchObject({ caso: expect.any(String), fala: expect.any(String), quem: "uma cliente", pode_citar_nome: false });
    expect(p.falas_reais![1].pode_citar_nome).toBe(true);
    expect(p.falas_reais![2].pode_citar_nome).toBe(false);
  });

  it("recusa fala vazia ou curta demais, caso vazio e lista com mais de 30", () => {
    expect(() => pref({ falas_reais: [{ ...FALAS_BRUTAS[0], fala: "" }] })).toThrow();
    expect(() => pref({ falas_reais: [{ ...FALAS_BRUTAS[0], caso: "" }] })).toThrow();
    expect(() => pref({ falas_reais: Array.from({ length: 31 }, () => FALAS_BRUTAS[0]) })).toThrow();
  });

  it("sem falas, o objeto de preferências é o de antes (o campo nem existe)", () => {
    expect(pref()).not.toHaveProperty("falas_reais");
  });

  it("a conta guarda as falas pelo contexto salvo (contextoContaSchema), sem migração", () => {
    const salvo = contextoContaSchema.parse(pref({ falas_reais: FALAS_BRUTAS }));
    expect(salvo.falas_reais).toHaveLength(3);
  });

  it("o campo opcional memoria_id liga a fala a um item da memória (a tela preenche quando o founder escolhe a história)", () => {
    const p = pref({ falas_reais: [{ ...FALAS_BRUTAS[0], memoria_id: "aaaaaaaa-aaaa-4aaa-8aaa-000000000001" }] });
    expect(p.falas_reais![0].memoria_id).toBe("aaaaaaaa-aaaa-4aaa-8aaa-000000000001");
  });
});

describe("falasDoMotor: o que o modelo pode ver", () => {
  it("dá um id a cada fala; o nome só vai com o campo marcado", () => {
    const f = falasDoMotor(pref({ falas_reais: FALAS_BRUTAS }).falas_reais);
    expect(f.map((x) => x.id)).toEqual(["f1", "f2", "f3"]);
    expect(f[0]).not.toHaveProperty("nome");
    expect(f[1].nome).toBe("Marcos Tavares");
    expect(f[2]).not.toHaveProperty("nome");
    expect(JSON.stringify(f)).not.toContain("Valdeir");
  });

  it("a fala que traz o nome de quem falou, sem a marcação, fica de fora (não dá para citar sem o nome)", () => {
    const f = falasDoMotor(pref({ falas_reais: [{ caso: "a loja de tintas", fala: "Seu Valdeir disse que não sabia que respirava aquilo", quem: "um cliente", nome: "Seu Valdeir" }, FALAS_BRUTAS[0]] }).falas_reais);
    expect(f).toHaveLength(1);
    expect(f[0].fala).toMatch(/achei que tinha acabado/);
    // Com a marcação, a fala fica.
    const com = falasDoMotor(pref({ falas_reais: [{ caso: "a loja de tintas", fala: "Seu Valdeir disse que não sabia que respirava aquilo", quem: "um cliente", nome: "Seu Valdeir", pode_citar_nome: true }] }).falas_reais);
    expect(com).toHaveLength(1);
  });

  it("sem falas, lista vazia", () => {
    expect(falasDoMotor(undefined)).toEqual([]);
    expect(falasDoMotor([])).toEqual([]);
  });

  it("a fala como fonte diz que é fala real, de quem e de que caso; o nome só quando liberado", () => {
    const f = falasDoMotor(pref({ falas_reais: FALAS_BRUTAS }).falas_reais);
    expect(textoDaFalaComoFonte(f[0])).toBe('Fala real dita por uma cliente, no caso "a cliente que ia trocar o aparelho que pingava": "Eu já ia comprar outro, achei que tinha acabado"');
    expect(textoDaFalaComoFonte(f[1])).toContain("Marcos Tavares");
    expect(textoDaFalaComoFonte(f[2])).not.toContain("Valdeir");
  });
});

describe("a fidelidade aceita a fala real e barra as outras", () => {
  const brand = cora;
  const post = (texto: string): PostGerado => ({
    id: "p1", rede_principal: "instagram", formato: "carrossel", template: "capa-gancho", gancho: "Gancho", slides: [{ titulo: "Gancho", texto: "" }, { titulo: texto, texto: "" }],
    legendas: { instagram: "Legenda" } as never, hashtags: [], padrao_inspirador: "", por_que: "",
  });
  const fontes = (p = pref({ falas_reais: FALAS_BRUTAS })) => textosDasFontes(brand, p);

  it("sem a chave, as falas não entram nas fontes (nada muda)", () => {
    expect(fontes().join("\n")).not.toContain("Fala real");
  });

  it("com a chave, as falas entram como fonte, sem o nome de quem não foi liberado", () => {
    vi.stubEnv("ALTERNANCIA", "1");
    const texto = fontes().join("\n");
    expect(texto).toContain("Fala real dita por uma cliente");
    expect(texto).toContain("Eu já ia comprar outro, achei que tinha acabado");
    expect(texto).toContain("Marcos Tavares");
    expect(texto).not.toContain("Valdeir");
    expect(fontesRotuladas(brand, pref({ falas_reais: FALAS_BRUTAS })).filter((f) => /Fala real/.test(f.texto ?? "")).every((f) => f.fonte === "respostas")).toBe(true);
  });

  it("a fala real literal no post não vira ponto a conferir; uma fala inventada vira", () => {
    vi.stubEnv("ALTERNANCIA", "1");
    const f = fontes();
    expect(pontosParaConferir(post('"Eu já ia comprar outro, achei que tinha acabado", disse uma cliente'), f).filter((x) => x.tipo === "fala")).toEqual([]);
    expect(pontosParaConferir(post('"Gastei com treinamento e ninguém nem abriu", pensa o gestor'), f).filter((x) => x.tipo === "fala")).toHaveLength(1);
  });

  it("o nome de quem falou, sem a marcação, continua sendo nome que as fontes não trazem (o ponto aparece); com a marcação, passa", () => {
    vi.stubEnv("ALTERNANCIA", "1");
    const f = fontes();
    expect(pontosParaConferir(post("Seu Valdeir me disse isso na semana passada"), f).some((x) => x.tipo === "nome" && /Valdeir/.test(x.detalhe))).toBe(true);
    expect(pontosParaConferir(post("Marcos Tavares me perguntou isso antes de contratar"), f).some((x) => x.tipo === "nome" && /Marcos/.test(x.detalhe))).toBe(false);
  });
});

describe("escolherFalasDoLote: a fala ligada ao caso, conferida em código", () => {
  const falas = falasDoMotor(pref({ falas_reais: [FALAS_BRUTAS[0], FALAS_BRUTAS[1], { ...FALAS_BRUTAS[2], pode_citar_nome: true }, { ...FALAS_BRUTAS[0], fala: "A mangueira estava toda entupida mesmo", memoria_id: "mem-1" }] }).falas_reais);
  const vagas = [{ id: "p1", memoria_usada: ["mem-1"] }, { id: "p2", memoria_usada: [] }, { id: "p3", memoria_usada: [] }];
  const ids = (m: ReturnType<typeof escolherFalasDoLote>, v: string) => (m.get(v) ?? []).map((x) => x.id);

  it("id desconhecido cai; duplicado na vaga cai; no máximo duas por vaga", () => {
    const m = escolherFalasDoLote(vagas, new Map([["p1", ["f1", "f1", "inventada", "f2", "f3"]]]), falas);
    expect(ids(m, "p1")).toEqual(["f1", "f2"]);
    expect(MAX_FALAS_POR_VAGA).toBe(2);
  });

  it("a mesma fala não vai a duas vagas do lote (a primeira fica)", () => {
    const m = escolherFalasDoLote(vagas, new Map([["p1", ["f1"]], ["p2", ["f1", "f2"]]]), falas);
    expect(ids(m, "p1")).toEqual(["f1"]);
    expect(ids(m, "p2")).toEqual(["f2"]);
  });

  it("a fala ligada a um item da memória só vale na vaga que usa esse item", () => {
    const m = escolherFalasDoLote(vagas, new Map([["p1", ["f4"]], ["p2", ["f4"]]]), falas);
    expect(ids(m, "p1")).toEqual(["f4"]);
    expect(ids(m, "p2")).toEqual([]);
  });

  it("vaga que não pediu nada fica com lista vazia", () => {
    expect(ids(escolherFalasDoLote(vagas, new Map(), falas), "p3")).toEqual([]);
  });
});

// ---------- O estrategista e o escritor ----------

const ctx = montarContexto(cora, pref(), { memoria: { itens: [{ id: "mem-1", perfil: "founder", tipo: "cliente", texto: "A dona do consultório ia trocar o aparelho.", fonte: "manual", usado_em_posts: 0, similaridade: null }] as MemoriaMotor["itens"], estilo: {} } });
const pauta0 = pautaDoLote(ctx, 3, null, { alternancia: { fontes_recentes: [], formas_recentes: [], posts_que_renderam: [] } });
const falas = falasDoMotor(pref({ falas_reais: FALAS_BRUTAS }).falas_reais);
const entrada = (com = true): EntradaEstrategista => ({ ctx, pauta: pauta0, candidatos: [], servem: pauta0.map(() => []), concorrentes: [], ...(com ? { falas, alternancia: { material: materialDasFontes(ctx, null, []), posts: [] } } : {}) });
const gancho = (texto: string) => ({ texto, tipo: "cena", arquetipo: "confronto", entende: 8, sente_na_pele: 8, misterio: 8, alguem_liga: 8 });
const vaga = (v: string, extra: Record<string, unknown> = {}) => ({
  vaga: v, objetivo_do_post: "gerar_clientes", leitor: "dono", o_que_o_leitor_sente: "vergonha", assunto: `assunto ${v}`, fatos_que_sustentam: [], memoria_usada: [],
  forma: { id: "", por_que: "", o_que_seguir: "", forma_copiavel: 0 }, formato: "carrossel", ganchos: [gancho(`Gancho ${v}`)], gancho_escolhido: `Gancho ${v}`, por_que_este: "cena", ...extra,
});
const resposta = (vagas: unknown[]) => JSON.stringify({ o_que_funciona: ["x"], vagas });

describe("o estrategista escolhe as falas por vaga", () => {
  it("o pedido traz a seção das falas, cada uma com o caso, só com as falas na entrada", () => {
    const pedido = pedidoDoEstrategista(entrada());
    expect(pedido).toContain("# Falas reais do founder");
    expect(pedido).toContain('f1 (uma cliente; caso: a cliente que ia trocar o aparelho que pingava): "Eu já ia comprar outro, achei que tinha acabado"');
    expect(pedido).toContain("nome autorizado: Marcos Tavares");
    expect(pedido).not.toContain("Valdeir");
    expect(pedidoDoEstrategista(entrada(false))).not.toContain("Falas reais do founder");
    expect(blocoDasFalas([])).toEqual([]);
  });

  it("o sistema ganha o complemento das falas só quando há falas", async () => {
    const sistemas: string[] = [];
    const llm = { nome: "falso", gerar: async (s: string) => (sistemas.push(s), resposta([vaga("p1")])) } as unknown as LLM;
    await pedirEstrategia(llm, entrada(false));
    await pedirEstrategia(llm, entrada(true));
    expect(sistemas[0]).toBe(SISTEMA_ESTRATEGISTA);
    expect(sistemas[1]).toBe(`${SISTEMA_ESTRATEGISTA}\n\n${SISTEMA_ALTERNANCIA}\n\n${SISTEMA_FALAS}`);
    expect(SISTEMA_FALAS).toMatch(/só essas falas podem ir entre aspas/i);
    expect(SISTEMA_FALAS).toMatch(/caso/i);
    expect(SISTEMA_FALAS).not.toMatch(/—|grátis|gratuito|\bfree\b/i);
  });

  it("guarda as falas escolhidas (objetos) por vaga, conferidas; sem falas na entrada, o que o modelo mandar é ignorado", () => {
    const lido = lerEstrategia(resposta([vaga("p1", { falas_da_vaga: ["f1", "inventada"] }), vaga("p2", { falas_da_vaga: ["f1", "f2"] }), vaga("p3")]), entrada())!;
    expect(lido.vagas.get("p1")!.falas?.map((f) => f.id)).toEqual(["f1"]);
    expect(lido.vagas.get("p2")!.falas?.map((f) => f.id)).toEqual(["f2"]);
    expect(lido.vagas.get("p3")!.falas).toEqual([]);
    const sem = lerEstrategia(resposta([vaga("p1", { falas_da_vaga: ["f1"] }), vaga("p2"), vaga("p3")]), entrada(false))!;
    expect(sem.vagas.get("p1")).not.toHaveProperty("falas");
  });

  it("a fala ligada a um item da memória só vale na vaga que usa o item", () => {
    const ligada = falasDoMotor(pref({ falas_reais: [{ ...FALAS_BRUTAS[0], memoria_id: "mem-1" }] }).falas_reais);
    const e = { ...entrada(), falas: ligada };
    const lido = lerEstrategia(resposta([vaga("p1", { falas_da_vaga: ["f1"] }), vaga("p2", { falas_da_vaga: ["f1"], memoria_usada: ["mem-1"] }), vaga("p3")]), e)!;
    expect(lido.vagas.get("p1")!.falas).toEqual([]);
    expect(lido.vagas.get("p2")!.falas?.map((f) => f.id)).toEqual(["f1"]);
  });

  it("a pauta refeita leva as falas da vaga; sem a entrada, o campo nem existe", () => {
    const e = entrada();
    const lido = lerEstrategia(resposta([vaga("p1", { falas_da_vaga: ["f1"] }), vaga("p2"), vaga("p3")]), e)!;
    const pauta = pautaComEstrategia(ctx, pauta0, lido, [], null, { alternancia: { fontes_recentes: [], formas_recentes: [], posts_que_renderam: [] } }, null);
    expect(pauta[0].falas?.map((f) => f.id)).toEqual(["f1"]);
    expect(pauta[1].falas).toEqual([]);
    const semE = lerEstrategia(resposta([vaga("p1"), vaga("p2"), vaga("p3")]), entrada(false))!;
    expect(pautaComEstrategia(ctx, pauta0, semE, [], null, {}, null).every((p) => !("falas" in p))).toBe(true);
  });
});

describe("o pedido do post leva as falas da vaga", () => {
  it("lista as falas da vaga (literais, no caso a que pertencem), diz que o nome só onde liberado; sem falas na vaga, nada", () => {
    const comFalas = pauta0.map((p, i) => ({ ...p, falas: i === 0 ? falas.slice(0, 2) : [] }));
    const pedido = pedidoDoPost(comFalas, 0);
    expect(pedido).toContain("falas reais desta vaga");
    expect(pedido).toContain('"Eu já ia comprar outro, achei que tinha acabado"');
    expect(pedido).toContain("Marcos Tavares");
    expect(pedido).not.toContain("Valdeir");
    expect(pedidoDoPost(comFalas, 1)).not.toContain("falas reais desta vaga");
    expect(linhasDasFalasDaVaga([])).toEqual([]);
  });
});

describe("o post guarda quais falas reais usou", () => {
  it("falas_usadas da pauta chega ao post; sem falas, não ganha o campo", () => {
    const post = { post_id: "p1", rede: "instagram", formato: "carrossel", template: "capa-gancho", objetivo: "gerar_clientes", gancho: "Você sabe quanto custa?", slides_ou_arte: [{ titulo: "Você sabe quanto custa?", texto: "" }, { titulo: "A conta", texto: "R$ 11 mil." }], legenda: "Legenda.", hashtags: [], chamada_final: "", por_que_funciona: "" };
    const bruto = saidaMotorSchema.parse({ posts: [post], roteiros: [] });
    const base = { brand: cora, palpite: "fintech" as const, quantidade: 4, redes: ["instagram" as const] };
    expect(saidaParaAnaliseIA(bruto, { ...base, pautaPorPostId: new Map([["p1", { rede: "instagram", falas_usadas: ["f1"] }]]) }).extrasPosts[0].falas_usadas).toEqual(["f1"]);
    expect(saidaParaAnaliseIA(bruto, { ...base, pautaPorPostId: new Map([["p1", { rede: "instagram" }]]) }).extrasPosts[0]).not.toHaveProperty("falas_usadas");
  });
});
