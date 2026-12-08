// Rodada 15 (Forja): o estrategista do lote, o pedido do post com a estratégia, o carrossel de prints (fio), o placar
// do gancho com "sente na pele" e "mistério" (sem prêmio para gancho de dado) e os portões novos (sigla, lâminas demais,
// lâmina longa). Regras gerais: nenhum caso, nicho ou frase do feedback fixos no código.
import { describe, expect, it } from "vitest";
import { DEMOS } from "@/lib/engine/demo";
import { preferenciasSchema } from "@/lib/motor/contrato";
import { montarContexto } from "@/lib/motor/contexto";
import { pautaDoLote, pedidoDoPost } from "@/lib/motor/paralelo";
import { candidatosDoEstrategista, lerEstrategia, pautaComEstrategia, pedidoDoEstrategista, pedirEstrategia, SISTEMA_ESTRATEGISTA, type EntradaEstrategista } from "@/lib/motor/estrategista";
const SISTEMA_ESTRATEGISTA_TEXTO = () => SISTEMA_ESTRATEGISTA;
import { postMotorSchema, postDoMotor, contextoDosPosts } from "@/lib/motor/saida";
import { placarDoGancho, NOTA_MINIMA_GANCHO } from "@/lib/qualidade/marcas-ia";
import { portao } from "@/lib/qualidade/portao";
import { tweetSemContraste } from "@/lib/qualidade/leitura-fria";
import { blocoDosConcorrentes, escritaHumanaDoLote, postsDosConcorrentes, tipoDeContaDaEmpresa, type ConcorrentesAnalisados } from "@/lib/acervo/no-motor";
import type { Acervo } from "@/lib/acervo/referencias";
import type { MemoriaMotor } from "@/lib/memoria/contrato";
import type { ViraisDoLote } from "@/lib/radar/origem";
import type { LLM } from "@/lib/llm";
import type { PostGerado } from "@/lib/types";
import { viral } from "./fixtures-r13";

const cora = DEMOS.find((d) => d.brand.dominio === "cora.com.br")!.brand;
const pref = preferenciasSchema.parse({ perfil_alvo: "founder", objetivos: ["gerar_clientes"], publico_alvo: "Donos de pequenas empresas" });
const id = (k: number) => `aaaaaaaa-aaaa-4aaa-8aaa-${String(k).padStart(12, "0")}`;
const memoria: MemoriaMotor = {
  itens: [
    { id: id(1), perfil: "founder", tipo: "cliente", texto: "Uma cliente perdeu R$ 11 mil em 3 meses com boleto atrasado.", fonte: "manual", usado_em_posts: 0, similaridade: null },
    { id: id(2), perfil: "founder", tipo: "historia", texto: "Abri a empresa depois de fechar o caixa no papel por 5 anos.", fonte: "manual", usado_em_posts: 0, similaridade: null },
    { id: id(3), perfil: "founder", tipo: "dado", texto: "A taxa de cancelamento caiu de 14% para 9%.", fonte: "manual", usado_em_posts: 0, similaridade: null },
  ] as MemoriaMotor["itens"],
  estilo: {},
};
const ctx = montarContexto(cora, pref, { memoria });
const virais: ViraisDoLote = {
  nicho: "fintech",
  posts: [
    viral("car", { multiplo: 12, layout: "so-tipografia" }),
    viral("car2", { multiplo: 9, layout: "foto-cheia", tipo: "contraintuitivo" }),
    viral("pr", { formato: "print-tweet", multiplo: 8, layout: "print", laminas: 1 }),
    viral("fora", { nicho: "contabilidade", multiplo: 40, layout: "foto-cheia" }),
    viral("longe", { nicho: "pets", multiplo: 50, layout: "foto-cheia" }),
  ].map((v) => ({ viral: v as never, emprestado: v.nicho !== "fintech" })),
  videos: [],
};
const pauta0 = pautaDoLote(ctx, 3, null, {}, virais);
const concorrentes: ConcorrentesAnalisados = {
  funciona: "humor de identificação",
  lacuna: "ninguém mostra o dono cobrando",
  concorrentes: [
    { usuario: "rival.a", voz: "frases curtas", acima_da_media: [{ multiplo: 4.1, formato: "imagem", assunto: "meme do boleto", gancho: "Quando o cliente some no dia do boleto", por_que: "identificação" }, { multiplo: 0.9, formato: "video", assunto: "evento", gancho: "Vem aí", por_que: "" }] },
    { usuario: "rival.b", voz: "tom de marca", acima_da_media: [{ multiplo: 2.2, formato: "carrossel", assunto: "passo a passo de cobrança", gancho: "Cobrar sem constrangimento", por_que: "salvável" }] },
  ],
};

function entrada(): EntradaEstrategista {
  const { candidatos, servem } = candidatosDoEstrategista(ctx, pauta0, virais, {}, { tipos: ["founder_pessoal"] });
  return { ctx, pauta: pauta0, candidatos, servem, concorrentes: postsDosConcorrentes(concorrentes) };
}

const resposta = (vagas: unknown[]) => JSON.stringify({ o_que_funciona: ["humor de identificação"], descartados: "", vagas });
const vaga = (v: string, extra: Record<string, unknown> = {}) => ({
  vaga: v,
  objetivo_do_post: "fazer o dono querer cobrar sem vergonha",
  leitor: "dono de loja pequena",
  o_que_o_leitor_sente: "vergonha de cobrar cliente antigo",
  teste_do_leitor: "ele perde dinheiro todo mês",
  assunto: `assunto ${v}`,
  fatos_que_sustentam: ["Uma cliente perdeu R$ 11 mil em 3 meses com boleto atrasado."],
  memoria_usada: [id(1)],
  forma: { id: "car", por_que: "pergunta que incomoda", o_que_seguir: "a conta que o dono evita", forma_copiavel: 9 },
  formato: "carrossel",
  ganchos: [
    { texto: "Por que eu tinha vergonha de cobrar?", tipo: "confissão", entende: 9, sente_na_pele: 9, misterio: 8, alguem_liga: 8 },
    { texto: "R$ 11 mil sumiram", tipo: "dado", entende: 8, sente_na_pele: 5, misterio: 4, alguem_liga: 5 },
  ],
  gancho_escolhido: "Por que eu tinha vergonha de cobrar?",
  por_que_este: "confissão que o dono reconhece",
  fora_por_anti_marketing: ["A taxa de cancelamento caiu de 14% para 9%."],
  o_que_o_leitor_pensa_da_marca: "eles me entendem",
  a_venda: "a empresa cobra por ele, sem constrangimento",
  ...extra,
});

describe("estrategista do lote", () => {
  it("o pedido leva a empresa, a memória com id, os concorrentes, os virais e as vagas", () => {
    const e = entrada();
    const pedido = pedidoDoEstrategista({ ...e, blocoConcorrentes: blocoDosConcorrentes(concorrentes), referencias: "1. @alguem\nLegenda: texto humano" });
    expect(pedido).toContain(id(1));
    expect(pedido).toContain("conc:rival.a:1");
    expect(pedido).toContain("car (do nicho");
    expect(pedido).toContain("p1:");
    expect(pedido).toContain("Textos humanos");
  });

  it("emprestado só entra com a mesma linguagem (pela ficha do acervo)", () => {
    const sem = candidatosDoEstrategista(ctx, pauta0, virais, {}, { tipos: ["founder_pessoal"] });
    expect(sem.candidatos.map((c) => c.viral.id)).not.toContain("fora");
    const com = candidatosDoEstrategista(ctx, pauta0, virais, { fora: { tipo_de_conta: "founder_pessoal", objetivo: "historia", emocao: "alivio", registro: "informal", serve: true } }, { tipos: ["founder_pessoal"] });
    expect(com.candidatos.map((c) => c.viral.id)).toContain("fora");
    // O do nicho vem antes do emprestado, mesmo com múltiplo menor.
    expect(com.candidatos.map((c) => c.viral.id).indexOf("fora")).toBeGreaterThan(com.candidatos.map((c) => c.viral.id).indexOf("car"));
  });

  it("confere a resposta: viral que não serve, repetido ou inventado vira 'nenhum'; concorrente da lista vale", () => {
    const e = entrada();
    const lido = lerEstrategia(resposta([
      vaga("p1"),
      vaga("p2", { forma: { id: "car", por_que: "", o_que_seguir: "", forma_copiavel: 5 }, memoria_usada: [id(1), id(2)] }),
      vaga("p3", { forma: { id: "conc:rival.a:1", por_que: "meme", o_que_seguir: "a cena", forma_copiavel: 8 }, memoria_usada: ["inventado"] }),
    ]), e)!;
    expect(lido.vagas.get("p1")!.viral).toMatchObject({ tipo: "radar", id: "car" });
    expect(lido.vagas.get("p2")!.viral.tipo).toBe("nenhum");
    // O item da memória não repete no lote; id inventado sai.
    expect(lido.vagas.get("p2")!.memoria_usada).toEqual([id(2)]);
    expect(lido.vagas.get("p3")!.viral).toMatchObject({ tipo: "concorrente", id: "conc:rival.a:1" });
    expect(lido.vagas.get("p3")!.viral.referencia).toContain("rival.a");
    expect(lido.vagas.get("p3")!.memoria_usada).toEqual([]);
  });

  it("forma de print pode virar fio; formato fora do permitido vira carrossel", () => {
    const e = entrada();
    const lido = lerEstrategia(resposta([
      vaga("p1", { forma: { id: "pr", por_que: "", o_que_seguir: "", forma_copiavel: 9 }, formato: "fio" }),
      vaga("p2", { forma: { id: "", por_que: "", o_que_seguir: "", forma_copiavel: 0 }, formato: "noticia_comentada" }),
    ]), e)!;
    expect(lido.vagas.get("p1")!.formato).toBe("fio");
    expect(lido.vagas.get("p2")!.formato).toBe("carrossel");
  });

  it("resposta fora do formato ou sem gancho e assunto: sem estratégia", () => {
    const e = entrada();
    expect(lerEstrategia("não sei", e)).toBeNull();
    expect(lerEstrategia(resposta([vaga("p1", { assunto: "", gancho_escolhido: "", ganchos: [] })]), e)).toBeNull();
  });

  it("a pauta com a estratégia: sem caso forçado, a memória e o viral da estratégia, o fio marcado", () => {
    const e = entrada();
    const lido = lerEstrategia(resposta([vaga("p1", { forma: { id: "pr", por_que: "", o_que_seguir: "", forma_copiavel: 9 }, formato: "fio" }), vaga("p2", { forma: { id: "car", por_que: "x", o_que_seguir: "y", forma_copiavel: 8 }, memoria_usada: [id(2)] })]), e)!;
    const pauta = pautaComEstrategia(ctx, pauta0, lido, e.candidatos, null, {}, virais);
    expect(pauta[0].fio).toBe(true);
    expect(pauta[0].formato_preferido).toBe("print_de_tweet");
    expect(pauta[0].origem?.viral.id).toBe("pr");
    expect(pauta[0].memoria.map((m) => m.id)).toEqual([id(1)]);
    expect(pauta[0].caso_com_numero).toBeUndefined();
    expect(pauta[0].tipo_pauta).toBeUndefined();
    expect(pauta[1].origem?.viral.id).toBe("car");
    expect(pauta[1].estrategia?.gancho).toBe("Por que eu tinha vergonha de cobrar?");
    // A vaga sem estratégia fica como veio.
    expect(pauta[2].estrategia).toBeUndefined();
  });

  it("o pedido do post leva a estratégia (gancho, o que fica fora, costura) e não o tipo nem o caso forçado", () => {
    const e = entrada();
    const lido = lerEstrategia(resposta([vaga("p1", { forma: { id: "pr", por_que: "", o_que_seguir: "", forma_copiavel: 9 }, formato: "fio" }), vaga("p2")]), e)!;
    const pauta = pautaComEstrategia(ctx, pauta0, lido, e.candidatos, null, {}, virais);
    const p1 = pedidoDoPost(pauta, 0);
    expect(p1).toContain("ESTRATÉGIA DESTE POST");
    expect(p1).toContain("Por que eu tinha vergonha de cobrar?");
    expect(p1).toContain("A taxa de cancelamento caiu de 14% para 9%.");
    expect(p1).toContain("CARROSSEL DE PRINTS");
    expect(p1).toContain("frases corridas");
    expect(p1).not.toContain("tipo de pauta:");
    expect(p1).not.toContain("ele é o centro do post");
    const p2 = pedidoDoPost(pauta, 1);
    expect(p2).not.toContain("CARROSSEL DE PRINTS");
    expect(p2).not.toMatch(/título até \d+ palavras, texto até \d+\b[^;]*; .*lâmina 2/);
  });

  it("a chamada: com resposta boa devolve a pauta nova; com erro ou prazo, a de antes", async () => {
    const llm = (r: string | Error | "nunca"): LLM => ({ nome: "falso", gerar: async () => (r === "nunca" ? new Promise<string>(() => undefined) : r instanceof Error ? Promise.reject(r) : r) });
    const e = entrada();
    const ok = await pedirEstrategia(llm(resposta([vaga("p1")])), e);
    expect(ok.estrategia?.vagas.size).toBe(1);
    expect(ok.pauta[0].estrategia).toBeDefined();
    const erro = await pedirEstrategia(llm(new Error("500")), e);
    expect(erro.estrategia).toBeNull();
    expect(erro.pauta).toBe(pauta0);
    const prazo = await pedirEstrategia(llm("nunca"), { ...e, prazoMs: 20 });
    expect(prazo.erro).toBe("prazo");
  });
});

describe("pauta sem o caso forçado", () => {
  it("item com número na memória não força o tipo caso", () => {
    const pauta = pautaDoLote(ctx, 3, null, {}, null);
    expect(pauta.some((p) => p.caso_com_numero)).toBe(true);
    // O tipo segue a rotação (com memória, pode sair caso, mas não só porque o item tem número).
    const tipos = pauta.map((p) => p.tipo_pauta);
    expect(new Set(tipos).size).toBeGreaterThan(1);
  });
});

describe("o fio na saída", () => {
  it("print com várias lâminas e o fio na pauta vira carrossel de prints (fio: true), com a cena das lâminas", () => {
    const bruto = postMotorSchema.parse({
      post_id: "p1", rede: "instagram", formato: "print_de_tweet", template: "print-x", objetivo: "gerar_clientes",
      enderecamento: { objetivo: "gerar_clientes", publico: "dono de loja", gatilho_identificacao: "vergonha", acao_esperada: "seguir" },
      gancho: "Eu tinha vergonha de cobrar cliente.",
      slides_ou_arte: [
        { titulo: "", texto: "Eu tinha vergonha de cobrar cliente." },
        { titulo: "", texto: "Até que uma cliente sumiu com R$ 11 mil.", cena: "an empty shop counter at night" },
        { titulo: "", texto: "Foi aí que eu mudei o jeito de cobrar." },
      ],
      legenda: "Começou num boleto atrasado.", hashtags: ["cobranca"], chamada_final: "Me segue para a parte 2",
    });
    const c = contextoDosPosts({ brand: cora, palpite: "fintech", quantidade: 1, redes: ["instagram"], pautaPorPostId: new Map([["p1", { rede: "instagram", fio: true }]]) } as never);
    const { post, extras } = postDoMotor(bruto, 0, [], c);
    expect(post.formato).toBe("carrossel");
    expect(post.template).toBe("print-x");
    expect(extras.fio).toBe(true);
    expect(post.slides).toHaveLength(3);
    expect(post.slides[1].cena).toBe("an empty shop counter at night");
    expect(post.hashtags).toEqual([]);
  });
});

describe("placar do gancho (R15: sente na pele e mistério; sem prêmio para dado)", () => {
  it("gancho que bate no emocional e abre mistério ganha de gancho que narra um dado", () => {
    const mistério = placarDoGancho("Por que eu perdi 312 reais ontem?");
    const narra = placarDoGancho("Dois dias atrás descobri R$ 312 a menos no fechamento do caixa.");
    expect(mistério.nota).toBeGreaterThan(narra.nota);
    expect(mistério.sinais.misterio).toBeGreaterThan(narra.sinais.misterio);
  });
  it("gancho que só anuncia um dado fica abaixo do corte", () => {
    expect(placarDoGancho("97% das cobranças pagas em 3 dias").nota).toBeLessThan(NOTA_MINIMA_GANCHO);
  });
  it("confissão com perda e alguém tem nota alta", () => {
    const p = placarDoGancho("Perdi R$ 6 mil em uma sexta por um erro de conferência.");
    expect(p.nota).toBeGreaterThanOrEqual(70);
    expect(p.sinais.sente_na_pele).toBeGreaterThanOrEqual(70);
  });
});

const post = (op: Partial<PostGerado> = {}): PostGerado => ({
  id: "x-p1", rede_principal: "instagram", formato: "carrossel", template: "capa-gancho", gancho: "Por que eu tinha vergonha de cobrar?",
  slides: [{ titulo: "Por que eu tinha vergonha de cobrar?", texto: "" }, { titulo: "", texto: "Tudo começou numa terça." }, { titulo: "", texto: "E aí eu mudei." }],
  legendas: { instagram: "Por que eu tinha vergonha de cobrar? Conto aqui." } as never, hashtags: [], padrao_inspirador: "", por_que: "",
  ...op,
});

describe("portões novos (R15)", () => {
  const codigos = (p: PostGerado) => portao(p, { marca: { nome: "Cobra Fácil" } }).map((r) => r.codigo);
  it("sigla ou nome de sistema no gancho ou na lâmina reprova; as do dia a dia e a marca não", () => {
    expect(codigos(post({ gancho: "Seu ERP não fecha o caixa?", slides: [{ titulo: "Seu ERP não fecha o caixa?", texto: "" }] }))).toContain("sigla-na-tela");
    expect(codigos(post({ slides: [{ titulo: "Por que eu tinha vergonha de cobrar?", texto: "" }, { titulo: "", texto: "O TEF caiu de novo." }] }))).toContain("sigla-na-tela");
    expect(codigos(post({ slides: [{ titulo: "Por que eu tinha vergonha de cobrar?", texto: "" }, { titulo: "", texto: "Mandei o PIX na hora." }] }))).not.toContain("sigla-na-tela");
    expect(codigos(post({ gancho: "A COBRA FÁCIL me salvou" }))).not.toContain("sigla-na-tela");
  });
  it("carrossel com mais de 10 lâminas e lâmina com mais de ~45 palavras", () => {
    const muitas = Array.from({ length: 11 }, (_, i) => ({ titulo: "", texto: `Lâmina ${i + 1} conta um pedaço.` }));
    expect(codigos(post({ slides: muitas }))).toContain("laminas-demais");
    const longa = Array.from({ length: 50 }, () => "palavra").join(" ");
    expect(codigos(post({ slides: [{ titulo: "Por que eu tinha vergonha de cobrar?", texto: "" }, { titulo: "", texto: longa }] }))).toContain("lamina-longa");
  });
  it("o portão não cobra mais o número do caso no gancho", () => {
    const r = portao(post({ memoria_usada: [id(1)] }), { numerosDaMemoria: new Map([[id(1), ["11"]]]) });
    expect(r.map((x) => x.codigo)).not.toContain("caso-sem-numero");
  });
  it("print de uma linha que abre o mistério não precisa do contraste inteiro", () => {
    const p = post({ template: "print-x", formato: "print-tweet", gancho: "Perdi 312 reais ontem e só hoje descobri por quê.", slides: [{ titulo: "", texto: "Perdi 312 reais ontem e só hoje descobri por quê." }], legendas: { instagram: "Antes eram 500, hoje 312." } as never });
    expect(tweetSemContraste(p)).toEqual([]);
  });
});

describe("acervo no motor", () => {
  it("tipo de conta da empresa: founder fala como pessoa; o nicho decide o resto", () => {
    expect(tipoDeContaDaEmpresa("fintech", "founder")).toBe("founder_pessoal");
    expect(tipoDeContaDaEmpresa("ecommerce-dtc", "empresa")).toBe("marca_produto");
    expect(tipoDeContaDaEmpresa("saas-b2b", "empresa")).toBe("plataforma_saas");
    expect(tipoDeContaDaEmpresa("psicologia", "empresa")).toBe("criador_especialista");
  });
  it("posts dos concorrentes: só acima de 1,2x a média da conta deles, o mais forte primeiro", () => {
    const ps = postsDosConcorrentes(concorrentes);
    expect(ps.map((p) => p.id)).toEqual(["conc:rival.a:1", "conc:rival.b:1"]);
  });
  it("escrita humana do lote: referências do mesmo tipo de conta, sem repetir conta", () => {
    const ficha = (fid: string, tipo: string) => ({
      id: fid, versao: 1, tipo_de_conta: tipo, serve_de_referencia: true, motivo_referencia: "", gancho: "g", gancho_de: "legenda", molde: "", provoca: ["confissao"], pessoa: "eu",
      emocao: "alivio", objetivo: "desejo_produto", afirmacao: "", costura: { como: "liga com 'mas'", conectivos: ["mas"], exemplos: [] }, fecho: { tipo: "pergunta", texto: "" },
      registro: { nivel: "informal", oralidade: "alta", giria: false, pra: true, emoji: "pouco" }, tamanho: { palavras_legenda: 40, palavras_laminas: 0, laminas_com_texto: 0, frases: 4, palavras_por_frase: 10, paragrafos: 2 },
      legenda_x_arte: "sem_texto_na_arte", vicios: ["nenhum"], vicio_detalhe: "", descartados: [], modelo: "", lido_em: "",
    });
    const texto = (tid: string, usuario: string) => ({ id: tid, nicho: "fintech", usuario, formato: "carrossel", permalink: null, publicado_em: null, multiplo: 5, viral: true, curtidas: 1, comentarios: 1, visualizacoes: null, seguidores: 1, legenda: "Eu cobrava com medo de perder a cliente, e por isso deixava para depois. Mas um dia a cliente mais antiga pagou na hora, sem reclamar de nada, e eu entendi que o problema era o meu jeito de pedir. Então mudei a mensagem e hoje não tenho mais vergonha de cobrar ninguém.", laminas: [], fonte_laminas: null, radar: null });
    const acervo = { textos: [texto("t1", "ana"), texto("t2", "ana"), texto("t3", "bia")], fichas: [ficha("t1", "founder_pessoal"), ficha("t2", "founder_pessoal"), ficha("t3", "founder_pessoal")], perfis: [] } as unknown as Acervo;
    const r = escritaHumanaDoLote(acervo, { nicho: "fintech", objetivos: ["gerar_clientes"], trilho: "founder" })!;
    expect(r.referencias).toContain("@ana");
    expect(r.referencias).toContain("@bia");
    expect(r.ids).toHaveLength(2);
  });
});

describe("checagem barata por IA: costura e anti-marketing (sempre aviso, uma reescrita)", () => {
  it("costura e anti-marketing viram sugestão mesmo quando a IA diz bloqueio", async () => {
    const { lerChecagem } = await import("@/lib/qualidade/checagem-ia");
    const p = post({ slides: [{ titulo: "Por que eu tinha vergonha de cobrar?", texto: "" }, { titulo: "", texto: "Atrasamos 3 semanas a entrega." }, { titulo: "", texto: "E aí eu mudei." }] });
    const r = lerChecagem(JSON.stringify({ problemas: [
      { tipo: "anti_marketing", gravidade: "bloqueio", onde: "slide 2", trecho: "Atrasamos 3 semanas a entrega.", motivo: "deixa a marca menor", corrigir: "tire o atraso" },
      { tipo: "costura", gravidade: "bloqueio", onde: "slide 3", trecho: "E aí eu mudei.", motivo: "pula da dor para a solução", corrigir: "ligue as lâminas" },
    ] }), p, {});
    expect(r.map((x) => [x.tipo, x.gravidade])).toEqual([["anti_marketing", "sugestao"], ["costura", "sugestao"]]);
  });
  it("o portão manda costura e anti-marketing para uma reescrita e não deixa item para o founder", async () => {
    const { aplicarPortaoComIa } = await import("@/lib/qualidade/portao-ia");
    const p = post();
    const pedidos: string[] = [];
    const llm: LLM = { nome: "falso", gerar: async (_s: string, pedido: string) => (pedidos.push(pedido), JSON.stringify({ posts: [] })) };
    const r = await aplicarPortaoComIa([p], llm, {}, {
      checar: async (ps) => ps.map((x) => ({ post_id: x.id, status: "ok" as const, ms: 1, problemas: [{ tipo: "costura" as const, gravidade: "sugestao" as const, onde: "slide 3", trecho: "E aí eu mudei.", motivo: "pula da dor para a solução", corrigir: "ligue as lâminas" }] })),
    });
    expect(pedidos.join("\n")).toContain("ligue as lâminas");
    expect((r.posts[0].precisa_revisao ?? []).join(" ")).not.toContain("pula da dor");
  });
});

describe("emprestado só com a mesma linguagem", () => {
  it("o do nicho fica; o emprestado só com ficha de tipo de conta da mesma linguagem", async () => {
    const { soLinguagemIgual } = await import("@/lib/motor/estrategista");
    const { tiposDaMesmaLinguagem } = await import("@/lib/acervo/no-motor");
    const tipos = tiposDaMesmaLinguagem("ecommerce-dtc", "empresa");
    expect(tipos).toEqual(["marca_produto", "founder_pessoal"]);
    const f = soLinguagemIgual(virais, { fora: { tipo_de_conta: "plataforma_saas", objetivo: "educar", emocao: "curiosidade", registro: "neutro", serve: true } }, { tipos });
    expect(f.posts.map((c) => c.viral.id)).toEqual(["car", "car2", "pr"]);
    const ficha = { tipo_de_conta: "founder_pessoal" as const, objetivo: "historia" as const, emocao: "alivio", registro: "informal" as const, serve: true };
    const g = soLinguagemIgual(virais, { fora: ficha, longe: ficha }, { tipos });
    // Volta final: nicho muito próximo (contabilidade é vizinho de fintech) entra; distante (pets) nunca.
    expect(g.posts.map((c) => c.viral.id)).toContain("fora");
    expect(g.posts.map((c) => c.viral.id)).not.toContain("longe");
  });
});

describe("pontas da prova (04/10)", () => {
  it("número por extenso na fonte vale para o algarismo no texto", async () => {
    const { numerosDasFontes, trocarNumerosSemFonte } = await import("@/lib/motor/checar-numeros");
    const f = numerosDasFontes(["Perdia quatro horas por semana conferindo extrato."]);
    expect(trocarNumerosSemFonte("4 horas por semana no extrato.", f).trocados).toBe(0);
    expect(trocarNumerosSemFonte("6 horas por semana no extrato.", f).trocados).toBe(1);
  });
  it("post que não é o material salvável do lote fica com a chamada da escrita (volta 2: decisão do Bruno)", async () => {
    const { comChamadaDoMaterial } = await import("@/lib/motor/chamada-material");
    const p = post({ template: "capa-gancho", gatilho_salvar: "checklist", legendas: { instagram: "Três perguntas antes de cobrar.\n\nManda este post para quem cobra no seu negócio." } as never });
    expect(comChamadaDoMaterial(p).legendas.instagram).not.toMatch(/Comenta/);
  });
  it("a medida da costura conta frases ligadas", async () => {
    const { medirCostura } = await import("@/lib/motor/costura");
    const m = medirCostura({ gancho: "Eu tinha vergonha de cobrar.", slides: [{ titulo: "", texto: "Só que um dia a cliente sumiu. Então mudei o jeito." }] });
    expect(m.frases).toBe(3);
    expect(m.ligadas).toBeCloseTo(0.67, 1);
  });
});

describe("pontas da prova 2 (04/10)", () => {
  it("o gancho que só anuncia um dado é trocado pelo melhor gancho da lista que passa no placar", () => {
    const e = entrada();
    const lido = lerEstrategia(resposta([vaga("p1", {
      gancho_escolhido: "97% das cobranças pagas em 3 dias",
      ganchos: [
        { texto: "97% das cobranças pagas em 3 dias", tipo: "dado", entende: 9, sente_na_pele: 9, misterio: 9, alguem_liga: 9 },
        { texto: "Por que eu tinha vergonha de cobrar?", tipo: "confissão", entende: 8, sente_na_pele: 8, misterio: 8, alguem_liga: 7 },
      ],
    })]), e)!;
    expect(lido.vagas.get("p1")!.gancho).toBe("Por que eu tinha vergonha de cobrar?");
  });
  it("o gancho longo cortado guarda o resto no texto da capa (o mistério fica)", async () => {
    const { consertarPost } = await import("@/lib/qualidade/portao-consertos");
    const g = "Nunca foi tão fácil receber. E nunca foi tão difícil saber quem não pagou no fim do mês.";
    const p = consertarPost(post({ gancho: g, slides: [{ titulo: g, texto: "" }, { titulo: "", texto: "A planilha." }] }), ["gancho-longo"]);
    expect(p.gancho).toBe("Nunca foi tão fácil receber.");
    expect(p.slides[0]).toMatchObject({ titulo: "Nunca foi tão fácil receber.", texto: "E nunca foi tão difícil saber quem não pagou no fim do mês." });
  });
  it("post da estratégia que não salva por lista não ganha lista colada para ter o que salvar", () => {
    const base = post({ formato: "citacao", template: "citacao", slides: [{ titulo: "Erva & Cuia", texto: "O cheiro da erva lembra a casa da avó." }] });
    expect(portao(base, {}).map((r) => r.codigo)).toContain("sem-item-salvavel");
    expect(portao({ ...base, estrategia_assunto: "a saudade de casa" }, {}).map((r) => r.codigo)).not.toContain("sem-item-salvavel");
  });
});

describe("revisão independente (04/10)", () => {
  it("caixa alta de ênfase não é sigla; sigla de sistema é", async () => {
    const { siglaNaTela } = await import("@/lib/qualidade/portao");
    expect(siglaNaTela([{ onde: "no gancho", texto: "Eu NUNCA cobrei ISSO de ninguém" }])).toBeNull();
    expect(siglaNaTela([{ onde: "no gancho", texto: "O ERP travou de novo" }])).toMatch(/ERP/);
  });
  it("vaga sem estratégia não repete o viral nem a memória da estratégia; a memória recente fica marcada", () => {
    const e = entrada();
    const lido = lerEstrategia(resposta([vaga("p1", { forma: { id: pauta0[1].origem?.viral.id ?? "car", por_que: "", o_que_seguir: "", forma_copiavel: 8 }, memoria_usada: pauta0[1].memoria.map((m) => m.id) })]), e)!;
    const pauta = pautaComEstrategia(ctx, pauta0, lido, e.candidatos, null, {}, virais);
    const ids = pauta.map((p) => p.origem?.viral.id).filter(Boolean);
    expect(new Set(ids).size).toBe(ids.length);
    const mem = pauta.flatMap((p) => p.memoria.map((m) => m.id));
    expect(new Set(mem).size).toBe(mem.length);
  });
  it("uma vaga mal escrita na resposta não derruba o lote", () => {
    const e = entrada();
    const lido = lerEstrategia(resposta([{ ...vaga("p1"), vaga: 7 }, vaga("p2")]), e);
    expect(lido?.vagas.has("p2")).toBe(true);
  });
  it("no fio, o gancho longo encurta a lâmina 1 e o gancho segue ela", async () => {
    const { consertarPost, comGanchoDoFio } = await import("@/lib/qualidade/portao-consertos");
    const longo = "Meu cunhado passou a sexta inteira conferindo extrato. E mesmo assim perdeu dinheiro sem saber para quem.";
    const fio = post({ template: "print-x", fio: true, gancho: longo, slides: [{ titulo: "", texto: longo }, { titulo: "", texto: "Ele tem uma oficina." }] });
    const r = consertarPost(fio, ["gancho-longo"]);
    expect(r.gancho).toBe(r.slides[0].texto);
    expect(r.slides[1].texto).toMatch(/^E mesmo assim perdeu dinheiro/);
    expect(comGanchoDoFio({ ...fio, gancho: "outro" }).gancho).toBe(longo);
  });
  it("acervo do banco sem a lista de concorrentes não quebra", () => {
    expect(postsDosConcorrentes({} as never)).toEqual([]);
    expect(blocoDosConcorrentes({ concorrentes: [{ usuario: "x", voz: "" } as never] })).toContain("@x");
  });
});

describe("volta 2: o gancho do estrategista é protegido", () => {
  // O viral de origem com capa curta (4 palavras): o teto pelo DNA seria 5.
  const viralCurto = { dna: { laminas: [{ composicao: "texto-sobre-foto", texto: { palavras_titulo: 4, palavras_corpo: 0 } }] } } as never;
  const pares = [
    // Rodada 15B (decisão do Bruno, opção B): o gancho do estrategista vai até 12 palavras em até 2 batidas.
    ["A mensagem que você tem vergonha de mandar segura o cliente.", "Cobrar sem vergonha. Cliente fica."],
    ["Quando dizem que agência não funciona, eu respondo: você tem razão", "Agência falhou? Razão sua"],
    ["Teu amigo gaúcho jura que é bom. Tu achou horrível.", "Tu achou horrível. Gaúcho jura."],
    ["A diferença no seu caixa quase nunca é erro de alguém.", "Caixa não fecha?"],
  ];
  it.each(pares)("o gancho escolhido não vira telegrama: %s", async (longo) => {
    const { consertarPost } = await import("@/lib/qualidade/portao-consertos");
    const base = post({ gancho: longo, slides: [{ titulo: longo, texto: "" }, { titulo: "", texto: "A história." }], viral_origem: viralCurto });
    // Sem estratégia, o teto é o do viral (o portão pede o corte).
    expect(portao(base, {}).map((r) => r.codigo)).toContain("gancho-longo");
    // Com estratégia, a reserva geral (até 12 palavras em até 2 frases): nada de corte.
    const comEstrategia = { ...base, estrategia_assunto: "o assunto" };
    expect(portao(comEstrategia, {}).map((r) => r.codigo)).not.toContain("gancho-longo");
    expect(consertarPost(comEstrategia, ["gancho-longo"]).gancho).toBe(longo);
  });
  it("o pedido do post com estratégia não pede o teto do viral", () => {
    const e = entrada();
    const lido = lerEstrategia(resposta([vaga("p1", { forma: { id: "car", por_que: "", o_que_seguir: "", forma_copiavel: 8 } })]), e)!;
    const pauta = pautaComEstrategia(ctx, pauta0, lido, e.candidatos, null, {}, virais);
    expect(pedidoDoPost(pauta, 0)).toMatch(/até 12 palavras, em até 2 frases curtas/);
    expect(pedidoDoPost(pauta, 0)).toMatch(/nunca encurte cortando palavras até virar telegrama/);
  });
});

describe("volta 2: roteiros no estrategista", () => {
  const videos = [viral("r1", { formato: "video", multiplo: 9, laminas: 3 }), viral("r2", { formato: "video", multiplo: 5, laminas: 3, tipo: "historia-pessoal" })].map((v) => ({ viral: v as never, emprestado: false }));
  const roteiros0 = [{ indice: 0, memoria: [] }, { indice: 1, memoria: [] }];
  const entradaComVideo = (): EntradaEstrategista => ({ ...entrada(), roteiros: roteiros0, candidatosVideo: videos });
  it("o pedido leva as vagas de vídeo e os Reels; a leitura aceita v1 com Reels da lista e formato roteiro", async () => {
    const e = entradaComVideo();
    expect(pedidoDoEstrategista(e)).toContain("v1: roteiro de Reels");
    expect(pedidoDoEstrategista(e)).toContain("# Reels do radar");
    const lido = lerEstrategia(resposta([vaga("p1"), vaga("v1", { forma: { id: "r2", por_que: "", o_que_seguir: "a confissão no começo", forma_copiavel: 9 }, memoria_usada: [id(2)] }), vaga("v2", { forma: { id: "car", por_que: "", o_que_seguir: "", forma_copiavel: 5 } })]), e)!;
    expect(lido.vagas.get("v1")).toMatchObject({ formato: "roteiro", viral: { tipo: "radar", id: "r2" } });
    // Um viral de post não serve ao vídeo.
    expect(lido.vagas.get("v2")!.viral.tipo).toBe("nenhum");
    const { roteirosComEstrategia } = await import("@/lib/motor/estrategista");
    const rs = roteirosComEstrategia(ctx, roteiros0 as never, lido, videos as never);
    expect(rs[0].origem?.viral.id).toBe("r2");
    expect(rs[0].memoria.map((m) => m.id)).toEqual([id(2)]);
    expect(rs[1].origem).toBeUndefined();
    const { pedidoDoRoteiro } = await import("@/lib/motor/paralelo");
    const p = pedidoDoRoteiro(pauta0, rs, 0);
    expect(p).toContain("ESTRATÉGIA DESTE VÍDEO");
    expect(p).toContain("a primeira fala, olhando para a câmera");
    expect(p).not.toContain("COMO ESCREVER (vale acima");
  });
  it("a primeira fala da estratégia é protegida no portão do roteiro", async () => {
    const { portaoRoteiro } = await import("@/lib/qualidade/portao-roteiro");
    const r = { id: "r", titulo: "x", rede: "instagram", duracao_seg: 40, gancho: "Eu tinha vergonha de cobrar meus alunos. Até que um deles me ensinou uma coisa.", gancho_tela: "Eu tinha vergonha de cobrar", cenas: [{ fala: "Tudo começou numa terça." }, { fala: "E aí mudei o jeito." }], chamada_final: "Me chama no direct.", legenda: "A história." };
    expect(portaoRoteiro(r as never).map((x) => x.codigo)).toContain("gancho-longo");
    // Rodada 15B (Lente): a primeira fala da estratégia segue o teto da capa (12 palavras em até 2 batidas), não mais 18.
    expect(portaoRoteiro({ ...r, estrategia_assunto: "cobrar sem vergonha" } as never).map((x) => x.codigo)).toContain("gancho-longo");
    expect(portaoRoteiro({ ...r, gancho: "Eu tinha vergonha de cobrar meus alunos.\nUm deles me ensinou.", estrategia_assunto: "cobrar sem vergonha" } as never).map((x) => x.codigo)).not.toContain("gancho-longo");
  });
});

describe("volta 2: a chamada do material", () => {
  const salvavel = (op: Partial<PostGerado> = {}) => post({
    template: "capa-gancho", gatilho_salvar: "checklist", pode_lista: true,
    slides: [{ titulo: "Três perguntas antes de cobrar", texto: "" }, { titulo: "", texto: "", visual: { tipo: "checklist", itens: ["Quem atrasou?", "Quanto?", "Desde quando?"] } }, { titulo: "", texto: "", visual: { tipo: "checklist", itens: ["Mandei aviso?", "Mandei link?", "Liguei?"] } }, { titulo: "Fim", texto: "Pronto." }],
    legendas: { instagram: "Três perguntas antes de cobrar.\n\nManda este post para quem cobra no seu negócio. Pode ser o mês mais leve dele." } as never,
    ...op,
  });
  it("só no post salvável do Instagram que a pauta marcou, e ela substitui a outra chamada", async () => {
    const { comChamadaDoMaterial } = await import("@/lib/motor/chamada-material");
    const r = comChamadaDoMaterial(salvavel()).legendas.instagram ?? "";
    expect(r).toMatch(/Comenta/);
    expect(r).not.toMatch(/Manda este post/);
    expect(comChamadaDoMaterial(salvavel({ pode_lista: undefined }))).toEqual(salvavel({ pode_lista: undefined }));
    expect(comChamadaDoMaterial(salvavel({ rede_principal: "linkedin" })).legendas.instagram).not.toMatch(/Comenta/);
  });
  it("no lote do estrategista, pedir comentário fora do post do material vai para a reescrita", () => {
    const p = post({ estrategia_assunto: "x", legendas: { instagram: "A história.\n\nComenta COBRAR que eu te mando o PDF." } as never });
    expect(portao(p, {}).map((r) => r.codigo)).toContain("isca-fora-do-material");
  });
});

describe("volta 2: o texto da capa que repete o título", () => {
  it("repete: sai em código; completa: fica", async () => {
    const { capaRepeteTitulo } = await import("@/lib/qualidade/portao");
    const { consertosDeCodigo } = await import("@/lib/qualidade/portao-consertos");
    expect(capaRepeteTitulo("Onde está a diferença?", "Onde procurar a diferença do caixa")).toBe(true);
    expect(capaRepeteTitulo("Receber ficou fácil.", "Saber quem pagou ficou difícil.")).toBe(false);
    const p = post({ slides: [{ titulo: "Onde está a diferença?", texto: "Onde procurar a diferença do caixa" }, { titulo: "", texto: "A história." }] });
    expect(consertosDeCodigo(p).slides[0].texto).toBe("");
  });
});

describe("volta 2: gancho com sigla não passa na conferência do estrategista", () => {
  it("troca pelo melhor gancho da lista sem sigla", () => {
    const e = entrada();
    const lido = lerEstrategia(resposta([vaga("p1", {
      gancho_escolhido: "Seu ERP está mentindo pra você, e não é culpa dele.",
      ganchos: [
        { texto: "Seu ERP está mentindo pra você, e não é culpa dele.", tipo: "contradição", entende: 9, sente_na_pele: 9, misterio: 9, alguem_liga: 9 },
        { texto: "O saldo do seu sistema pode estar errado, e a culpa não é dele.", tipo: "contradição", entende: 8, sente_na_pele: 8, misterio: 8, alguem_liga: 8 },
      ],
    })]), e)!;
    expect(lido.vagas.get("p1")!.gancho).toBe("O saldo do seu sistema pode estar errado, e a culpa não é dele.");
  });
});

describe("plano de chamadas (o founder escolhe como o público responde)", () => {
  it("o contrato aceita o plano e a observação até 500 caracteres", () => {
    const ok = preferenciasSchema.parse({ plano_chamadas: { modo: "escolhido", chamadas: [{ tipo: "direct", quantidade: 2 }], observacao: "nada de pedir para seguir" } });
    expect(ok.plano_chamadas?.chamadas[0]).toEqual({ tipo: "direct", quantidade: 2 });
    expect(preferenciasSchema.safeParse({ plano_chamadas: { chamadas: [], observacao: "x".repeat(501) } }).success).toBe(false);
    expect(preferenciasSchema.safeParse({ plano_chamadas: { chamadas: [{ tipo: "seguir", quantidade: 1 }] } }).success).toBe(false);
  });
  it("o plano da pauta: escolha do founder aparada à quantidade, material no direct no máximo 1, o resto livre", async () => {
    const { planoDaPauta, planoPadrao } = await import("@/lib/motor/chamadas");
    const material = { tipo: "material" as const, descricao: "a planilha de cobrança que eu uso" };
    const r = planoDaPauta(4, { modo: "escolhido", chamadas: [{ tipo: "material_dm", quantidade: 2 }, { tipo: "compartilhar", quantidade: 1 }], oferta_direct: material }, planoPadrao(4, []));
    expect(r.chamadas).toEqual([{ tipo: "material_dm", quantidade: 1 }, { tipo: "compartilhar", quantidade: 1 }]);
    expect(r.livres).toBe(2);
    // Sem escolha: o recomendado, com a observação do founder se ele escreveu.
    const rec = planoDaPauta(3, { modo: "recomendado", chamadas: [], observacao: "quero que comentem a cidade", oferta_direct: material }, planoPadrao(3, ["gerar_clientes"], material));
    expect(rec.chamadas.map((c) => c.tipo)).toEqual(["material_dm", "compartilhar", "direct"]);
    expect(rec.observacao).toBe("quero que comentem a cidade");
    // Volta final: sem material descrito, nunca material no direct (vira o direct do produto, ou salvar).
    expect(planoPadrao(3, ["gerar_clientes"]).chamadas.map((c) => c.tipo)).not.toContain("material_dm");
    const semMaterial = planoDaPauta(3, { modo: "escolhido", chamadas: [{ tipo: "material_dm", quantidade: 1 }], oferta_direct: { tipo: "produto" } }, planoPadrao(3, []));
    expect(semMaterial.chamadas).toEqual([{ tipo: "direct", quantidade: 1 }]);
    expect(planoDaPauta(3, { modo: "escolhido", chamadas: [{ tipo: "material_dm", quantidade: 1 }] }, planoPadrao(3, [])).chamadas).toEqual([{ tipo: "salvar", quantidade: 1 }]);
  });
  it("sem estrategista, o código distribui: o material no post salvável do Instagram", async () => {
    const { aplicarPlano, planoDaPauta, planoPadrao } = await import("@/lib/motor/chamadas");
    const plano = planoDaPauta(3, { modo: "escolhido", chamadas: [{ tipo: "direct", quantidade: 1 }, { tipo: "material_dm", quantidade: 1 }, { tipo: "compartilhar", quantidade: 1 }], oferta_direct: { tipo: "material", descricao: "o guia de documentos" } }, planoPadrao(3, []));
    const pauta = [
      { post_id: "p1", rede: "linkedin", formato_preferido: "carrossel" },
      { post_id: "p2", rede: "instagram", formato_preferido: "estatico" },
      { post_id: "p3", rede: "instagram", formato_preferido: "carrossel", pode_lista: true },
    ];
    const r = aplicarPlano(pauta, plano);
    expect(r.find((p) => p.post_id === "p3")?.chamada).toBe("material_dm");
    expect(r.map((p) => p.chamada).sort()).toEqual(["compartilhar", "direct", "material_dm"]);
  });
  it("o estrategista recebe o plano e a conferência segue as quantidades", async () => {
    const { planoDaPauta, planoPadrao } = await import("@/lib/motor/chamadas");
    const plano = planoDaPauta(3, { modo: "escolhido", chamadas: [{ tipo: "direct", quantidade: 1 }, { tipo: "compartilhar", quantidade: 2 }], observacao: "nada de pedir para seguir" }, planoPadrao(3, []));
    const e = { ...entrada(), plano };
    expect(pedidoDoEstrategista(e)).toContain("plano de chamadas");
    expect(pedidoDoEstrategista(e)).toContain("nada de pedir para seguir");
    const lido = lerEstrategia(resposta([
      vaga("p1", { chamada: "direct" }),
      vaga("p2", { chamada: "direct", chamada_aviso: "não achei um assunto bom para mandar a alguém" }),
      vaga("p3", { chamada: "" }),
    ]), e)!;
    const tipos = ["p1", "p2", "p3"].map((v) => lido.vagas.get(v)!.chamada);
    expect(tipos.filter((t) => t === "direct")).toHaveLength(1);
    expect(tipos.filter((t) => t === "compartilhar")).toHaveLength(2);
    expect(lido.vagas.get("p2")!.chamada_aviso).toMatch(/mandar a alguém/);
  });
  it("o pedido do post leva a chamada da vaga e a observação, no lugar da chamada do leitor", () => {
    const pauta = pauta0.map((p, i) => (i === 0 ? { ...p, chamada: "compartilhar" as const, observacao_chamadas: "nada de pedir para seguir" } : p));
    const ped = pedidoDoPost(pauta, 0);
    expect(ped).toContain("chamada deste post (o founder escolheu este tipo): pedir para mandar o post");
    expect(ped).toContain("nada de pedir para seguir");
    expect(ped).not.toMatch(/- chamada final: uma só, no fim/);
  });
  it("o portão confere o tipo combinado", () => {
    const fim = (legenda: string, tipo: PostGerado["chamada_tipo"]) => portao(post({ chamada_tipo: tipo, legendas: { instagram: `A história.\n\n${legenda}` } as never }), {}).map((r) => r.codigo);
    expect(fim("Manda este post para quem cuida do financeiro.", "compartilhar")).not.toContain("chamada-fora-do-tipo");
    expect(fim("Me chama no direct e me conta como está o seu caixa.", "compartilhar")).toContain("chamada-fora-do-tipo");
    expect(fim("Me chama no direct e me conta como está o seu caixa.", "direct")).not.toContain("chamada-fora-do-tipo");
    expect(fim("Salva este post para a próxima vez.", "sem_chamada")).toContain("chamada-fora-do-tipo");
    expect(fim("Foi aí que ela parou de ter vergonha de cobrar.", "sem_chamada")).not.toContain("chamada-fora-do-tipo");
  });
  it("a Onda C segue o plano: só no post combinado como material no direct", async () => {
    const { comChamadaDoMaterial } = await import("@/lib/motor/chamada-material");
    const salv = (op: Partial<PostGerado>) => post({
      template: "capa-gancho", gatilho_salvar: "checklist",
      slides: [{ titulo: "Três perguntas antes de cobrar", texto: "" }, { titulo: "", texto: "", visual: { tipo: "checklist", itens: ["Quem atrasou?", "Quanto?", "Desde quando?"] } }, { titulo: "", texto: "", visual: { tipo: "checklist", itens: ["Mandei aviso?", "Mandei link?", "Liguei?"] } }, { titulo: "Fim", texto: "Pronto." }],
      legendas: { instagram: "Três perguntas antes de cobrar." } as never, ...op,
    });
    // Volta final: com o material descrito pelo founder, a chamada promete ele (nunca PDF); sem descrição, não há chamada.
    const com = comChamadaDoMaterial(salv({ chamada_tipo: "material_dm", material_descricao: "A planilha de cobrança que eu uso" })).legendas.instagram ?? "";
    expect(com).toMatch(/Comenta \S+ que eu te mando a planilha de cobrança que eu uso\./);
    expect(com).not.toMatch(/PDF/);
    expect(comChamadaDoMaterial(salv({ chamada_tipo: "material_dm" })).legendas.instagram).not.toMatch(/Comenta/);
    expect(comChamadaDoMaterial(salv({ chamada_tipo: "direct", pode_lista: true })).legendas.instagram).not.toMatch(/Comenta/);
  });
});

describe("plano de chamadas: rótulo do tipo não vira texto", () => {
  it("título de lâmina igual ao nome de um tipo sai em código", async () => {
    const { consertosDeCodigo } = await import("@/lib/qualidade/portao-consertos");
    const p = post({ slides: [{ titulo: "Por que eu tinha vergonha de cobrar?", texto: "" }, { titulo: "Chamar no direct", texto: "Me chama no direct e me conta." }] });
    expect(consertosDeCodigo(p).slides[1]).toMatchObject({ titulo: "", texto: "Me chama no direct e me conta." });
  });
});

describe("plano de chamadas: a recomendação do Ocre vira o plano do motor", () => {
  it("lê tipo e quantidade; vazia, a reserva", async () => {
    const { planoDoRecomendado, planoPadrao } = await import("@/lib/motor/chamadas");
    const r = { quantidade: 4, resumo: "", evidencia: [], chamadas: [{ tipo: "material_dm" as const, quantidade: 1, rotulo: "Material no direct", porque: "x", tende_a: "y" }, { tipo: "compartilhar" as const, quantidade: 0, rotulo: "", porque: "", tende_a: "" }] };
    expect(planoDoRecomendado(r, planoPadrao(4, [])).chamadas).toEqual([{ tipo: "material_dm", quantidade: 1 }]);
    expect(planoDoRecomendado(null, planoPadrao(4, ["comunidade"])).chamadas[0].tipo).toBe("comentar");
  });
});

describe("sigla no texto inteiro (pedido do Bruno: fale como o dono fala no balcão)", () => {
  const cod = (p: PostGerado) => portao(p, { marca: { nome: "Conciliaí" } }).map((r) => r.codigo);
  it("legenda e lâmina com sigla vão para a reescrita; explicada na mesma frase, marca e hashtag não", () => {
    expect(cod(post({ legendas: { instagram: "A história.\n\nO ERP mostra o que você lançou." } as never }))).toContain("sigla-na-tela");
    expect(cod(post({ slides: [{ titulo: "Por que eu tinha vergonha de cobrar?", texto: "" }, { titulo: "", texto: "O ERP mostra o que você lançou." }] }))).toContain("sigla-na-tela");
    expect(cod(post({ legendas: { instagram: "A história.\n\nO ERP (o sistema de gestão da empresa) mostra o que você lançou." } as never }))).not.toContain("sigla-na-tela");
    expect(cod(post({ legendas: { instagram: "A história.\n\nO ERP, o sistema de gestão, mostra o que você lançou." } as never }))).not.toContain("sigla-na-tela");
    expect(cod(post({ legendas: { instagram: "A história do Conciliaí.\n\n#erp #financeiro" } as never }))).not.toContain("sigla-na-tela");
  });
  it("no roteiro: fala, tela e legenda", async () => {
    const { portaoRoteiro } = await import("@/lib/qualidade/portao-roteiro");
    const r = { id: "r", titulo: "x", rede: "instagram", duracao_seg: 40, gancho: "Eu tinha vergonha de cobrar.", gancho_tela: "Eu tinha vergonha de cobrar", cenas: [{ fala: "O ERP não fecha com o banco." }, { fala: "E aí mudei o jeito." }], chamada_final: "Me chama no direct.", legenda: "A história." };
    expect(portaoRoteiro(r as never).map((x) => x.codigo)).toContain("sigla-na-tela");
    expect(portaoRoteiro({ ...r, cenas: [{ fala: "O sistema da empresa não fecha com o banco." }, { fala: "E aí mudei o jeito." }] } as never).map((x) => x.codigo)).not.toContain("sigla-na-tela");
  });
  it("o prompt pede a palavra do balcão no lugar do jargão, em todo o texto", async () => {
    const { SISTEMA_MOTOR } = await import("@/lib/llm/prompt-motor");
    expect(SISTEMA_MOTOR).toMatch(/Sigla e nome de sistema nunca, em nenhum lugar \(lâminas, fala, tela e legenda\)/);
    expect(SISTEMA_MOTOR).toMatch(/termo de contador, de banco, de sistema/);
  });
});

describe("volta final: texto por lâmina, ritmo de máquina e cópia de concorrente", () => {
  it("lâmina: título de até 8 palavras e até 2 frases curtas; item de lista não conta como frase", () => {
    // Rodada 15C: a lâmina do meio (a última, da chamada, não se divide); acima de 12 palavras o divisor reparte em fim de frase.
    const lam = (titulo: string, texto: string) => portao(post({ slides: [{ titulo: "Por que eu tinha vergonha de cobrar?", texto: "" }, { titulo, texto }, { titulo: "Salve para lembrar", texto: "Salve para conferir antes do vencimento." }] }), {}).map((r) => r.codigo);
    expect(lam("Um título que passa das oito palavras de tamanho", "Curto.")).toContain("lamina-longa");
    expect(lam("Curto", "Uma frase. Outra frase. Mais uma frase.")).toContain("lamina-longa");
    expect(lam("Curto", "Ela cobrava com vergonha, e o aluno sumia. Até que mudou o jeito de avisar.")).not.toContain("lamina-longa");
    expect(lam("O que conferir", "1. A data.\n2. O valor.\n3. O link.")).not.toContain("lamina-longa");
  });
  it("ritmo de máquina: ponto final em toda frase e tudo do mesmo tamanho; texto humano passa", async () => {
    const { ritmoDeIa } = await import("@/lib/qualidade/marcas-ia");
    expect(ritmoDeIa("Ela tinha uma escola pequena. Os alunos atrasavam sempre. Ela tinha vergonha de cobrar. Um dia mudou o aviso. Hoje recebe em dia.")).not.toBeNull();
    expect(ritmoDeIa("Sabe aquela vergonha de cobrar aluno? Eu tinha, e muito\nAté que um dia mandei o aviso três dias antes do vencimento, com o link junto, e a mensalidade caiu no mesmo dia!\nHoje nem penso nisso 😅\nE você, cobra antes ou depois?")).toBeNull();
  });
  it("6 palavras seguidas de um concorrente vão para a reescrita", async () => {
    const { textosDosConcorrentes } = await import("@/lib/acervo/no-motor");
    const fontes = textosDosConcorrentes(concorrentes).concat("Se eu sumir, já sabe onde me procurar com a cuia");
    const p = post({ legendas: { instagram: "A história.\n\nSe eu sumir, já sabe onde me procurar hoje." } as never });
    expect(portao(p, { textosDosConcorrentes: fontes }).map((r) => r.codigo)).toContain("copia-do-concorrente");
    expect(portao(post(), { textosDosConcorrentes: fontes }).map((r) => r.codigo)).not.toContain("copia-do-concorrente");
  });
  it("o pedido manda o viral do próprio nicho primeiro e o concorrente como forma, nunca cópia", () => {
    expect(SISTEMA_ESTRATEGISTA_TEXTO()).toMatch(/\(a\) um viral do PRÓPRIO nicho/);
    expect(SISTEMA_ESTRATEGISTA_TEXTO()).toMatch(/nunca como cópia/);
    expect(SISTEMA_ESTRATEGISTA_TEXTO()).toMatch(/Nunca de nicho distante/);
  });
});

describe("últimos consertos da R15", () => {
  it("1. a oração que só comenta a cena sai do gancho (com vírgula, mas ou ponto)", async () => {
    const { comentarioNoGancho } = await import("@/lib/qualidade/portao");
    const { consertosDeCodigo } = await import("@/lib/qualidade/portao-consertos");
    expect(comentarioNoGancho("Todo mundo queria tirar ele do grupo, mas eu fiquei olhando.")?.sem).toBe("Todo mundo queria tirar ele do grupo.");
    expect(comentarioNoGancho("Pedi um papel à cliente. E tudo mudou.")?.sem).toBe("Pedi um papel à cliente.");
    expect(comentarioNoGancho("Eu fiquei olhando o extrato e achei R$ 6 mil a menos.")).toBeNull();
    expect(comentarioNoGancho("Todo mundo queria tirar ele do grupo, mas a tutora insistiu.")).toBeNull();
    const g = "Todo mundo queria tirar ele do grupo, mas eu fiquei olhando.";
    const p = consertosDeCodigo(post({ gancho: g, slides: [{ titulo: g, texto: "" }, { titulo: "", texto: "A história." }], legendas: { instagram: `${g}\n\nA história.` } as never }));
    expect(p.gancho).toBe("Todo mundo queria tirar ele do grupo.");
    expect(p.slides[0].titulo).toBe("Todo mundo queria tirar ele do grupo.");
    expect(p.legendas.instagram).toMatch(/^Todo mundo queria tirar ele do grupo\.\n/);
  });
  it("2. o fio fecha com chamada; o recomendado nunca traz 'sem chamada'", async () => {
    const fio = (ultimo: string) => post({ template: "print-x", fio: true, chamada_tipo: "direct", gancho: "Meu cunhado perdeu R$ 6 mil numa sexta.", slides: [{ titulo: "", texto: "Meu cunhado perdeu R$ 6 mil numa sexta." }, { titulo: "", texto: "Ele conferia tudo na mão." }, { titulo: "", texto: ultimo }] });
    expect(portao(fio("A Cobra Fácil nasceu dali."), {}).map((r) => r.codigo)).toContain("fio-sem-chamada");
    expect(portao(fio("Se você confere extrato na mão, me chama no direct."), {}).map((r) => r.codigo)).not.toContain("fio-sem-chamada");
    const { planoDaPauta } = await import("@/lib/motor/chamadas");
    const rec = planoDaPauta(4, null, { modo: "recomendado", chamadas: [{ tipo: "salvar", quantidade: 1 }, { tipo: "sem_chamada", quantidade: 1 }] });
    expect(rec.chamadas.map((c) => c.tipo)).not.toContain("sem_chamada");
    // Escolhido de propósito pelo founder: fica.
    expect(planoDaPauta(4, { modo: "escolhido", chamadas: [{ tipo: "sem_chamada", quantidade: 1 }] }, rec).chamadas.map((c) => c.tipo)).toContain("sem_chamada");
  });
  it("2 e 3. termo do ramo e contradição viram aviso e uma reescrita pela checagem barata", async () => {
    const { lerChecagem } = await import("@/lib/qualidade/checagem-ia");
    const p = post({ legendas: { instagram: "Por que eu tinha vergonha de cobrar? Hoje a baixa automática resolve." } as never });
    const r = lerChecagem(JSON.stringify({ problemas: [
      { tipo: "termo", gravidade: "bloqueio", onde: "legenda instagram", trecho: "a baixa automática resolve", motivo: "quem lê não sabe o que é", corrigir: "explique em palavras simples" },
      { tipo: "contradicao", gravidade: "bloqueio", onde: "legenda instagram", trecho: "Hoje a baixa automática resolve", motivo: "diz o contrário das lâminas", corrigir: "alinhe com as lâminas" },
    ] }), p, {});
    expect(r.map((x) => [x.tipo, x.gravidade])).toEqual([["termo", "sugestao"], ["contradicao", "sugestao"]]);
  });
  it("3. a reescrita do negar para afirmar nunca apaga só o 'não'", async () => {
    const { COMO_CORRIGIR } = await import("@/lib/qualidade/marcas-ia");
    const { SISTEMA_TIQUES } = await import("@/lib/aprendizado/tiques");
    expect(COMO_CORRIGIR["nega-para-afirmar"]).toMatch(/nunca apague só o "não"/);
    expect(SISTEMA_TIQUES).toMatch(/Nunca apague só o "não"/);
  });
  it("4. lista parada é reconhecida (a escolha da amostra prefere história)", async () => {
    const { ehListaParada } = await import("@/lib/motor/costura");
    expect(ehListaParada({ gancho: "4 passos para cobrar sem vergonha", slides: [], template: "capa-gancho" })).toBe(true);
    expect(ehListaParada({ gancho: "x", template: "capa-gancho", slides: [{ titulo: "x", texto: "" }, { titulo: "Passo 1", texto: "" }, { titulo: "Passo 2", texto: "" }, { titulo: "Fim", texto: "" }] })).toBe(true);
    expect(ehListaParada({ gancho: "Uma cliente ficou brava comigo porque eu salvei o dinheiro dela.", template: "capa-gancho", slides: [{ titulo: "x", texto: "" }, { titulo: "Ela ligou chorando", texto: "" }, { titulo: "E aí eu expliquei", texto: "" }, { titulo: "Fim", texto: "" }] })).toBe(false);
  });
});

describe("R15, consertos do imobiliário: número derivado, [PREENCHER] fora da tela e lâmina sem título", () => {
  it("1. diferença, soma e porcentagem simples de números próximos na mesma fonte contam como fato", async () => {
    const { numerosDasFontes, trocarNumerosSemFonte } = await import("@/lib/motor/checar-numeros");
    const fontes = numerosDasFontes(["Achavam que podiam financiar até R$ 280 mil. Refizemos a simulação e a faixa subiu para R$ 340 mil."]);
    expect(trocarNumerosSemFonte("Eram R$ 60 mil a mais para escolher.", fontes).trocados).toBe(0);
    expect(trocarNumerosSemFonte("Juntos, R$ 620 mil.", fontes).trocados).toBe(0);
    expect(trocarNumerosSemFonte("A faixa subiu 21%.", fontes).trocados).toBe(0);
    // Número que não sai de conta nenhuma continua sem fonte.
    expect(trocarNumerosSemFonte("Eram R$ 75 mil a mais.", fontes).trocados).toBe(1);
    // Números longe um do outro (ou em fontes diferentes) não se combinam.
    const longe = numerosDasFontes([`Custava R$ 280 mil. ${"x ".repeat(400)} Hoje custa R$ 340 mil.`, "Atendemos 12 bairros.", "Desde 2009."]);
    expect(trocarNumerosSemFonte("Eram R$ 60 mil a mais.", longe).trocados).toBe(1);
    expect(trocarNumerosSemFonte("São 21 clientes por mês.", longe).trocados).toBe(1);
  });
  it("2. nenhum [PREENCHER] fica no texto visível: a frase sai; o do registro profissional fica", async () => {
    const { semPreencherEmTitulo, semFrasesComPreencher } = await import("@/lib/motor/acabamento");
    expect(semFrasesComPreencher("A faixa subiu. Eram R$ [PREENCHER: número real] mil a mais para escolher. E eles compraram.")).toBe("A faixa subiu. E eles compraram.");
    expect(semFrasesComPreencher("Primeira linha.\n\nSegunda com [PREENCHER: quanto cresceu] aqui. Fica esta.")).toBe("Primeira linha.\n\nFica esta.");
    const registro = "Corretora Ana, CRECI [PREENCHER: seu número do CRECI].";
    expect(semFrasesComPreencher(registro)).toBe(registro);
    const p = post({
      slides: [
        { titulo: "Capa", texto: "" },
        { titulo: "A faixa subiu", texto: "Eram R$ [PREENCHER: número real] mil a mais. Deu para escolher outro bairro." },
        { titulo: "Fim", texto: "Salve para lembrar." },
      ],
      legendas: { instagram: `Foram R$ [PREENCHER: número real] a mais.\n\nA conversa mudou tudo.\n\n${registro}` } as never,
    });
    const [limpo] = semPreencherEmTitulo([p], undefined).posts;
    const visivel = JSON.stringify([limpo.gancho, limpo.slides, limpo.legendas]);
    expect(visivel).not.toMatch(/\[PREENCHER: (número|quanto)/);
    expect(limpo.slides[1].texto).toBe("Deu para escolher outro bairro.");
    expect(limpo.legendas.instagram).toContain("CRECI [PREENCHER");
    const { AVISO_NUMEROS } = await import("@/lib/motor/checar-numeros");
    expect(AVISO_NUMEROS).not.toContain("[PREENCHER");
  });
  it("2. roteiro: a legenda também perde a frase com [PREENCHER]", async () => {
    const { semPreencherEmTitulo } = await import("@/lib/motor/acabamento");
    const r = { titulo: "A faixa", gancho: "Achei que não dava.", cenas: [{ fala: "Refizemos a conta juntos." }], chamada_final: "Salve este vídeo.", legenda: "A faixa subiu R$ [PREENCHER: número real]. Conta a sua história.", duracao_seg: 20 } as never;
    const [novo] = semPreencherEmTitulo([], [r]).roteiros!;
    expect(novo.legenda).toBe("Conta a sua história.");
  });
  it("3. lâmina do meio sem título: portão interno e conserto com a primeira frase curta do texto", async () => {
    const { comTituloNasLaminas, consertosDeCodigo } = await import("@/lib/qualidade/portao-consertos");
    const p = post({
      template: "capa-gancho",
      slides: [
        { titulo: "Capa", texto: "" },
        { titulo: "", texto: "Eles tinham R$ 280 mil na cabeça. Cada apartamento parecia longe." },
        { titulo: "A conta mudou", texto: "Com o FGTS dos dois, a faixa subiu." },
        { titulo: "Fim", texto: "Salve para lembrar." },
      ],
    });
    expect(portao(p, {}).map((r) => r.codigo)).toContain("lamina-sem-titulo");
    const c = comTituloNasLaminas(p);
    expect(c.slides[1]).toMatchObject({ titulo: "Eles tinham R$ 280 mil na cabeça.", texto: "Cada apartamento parecia longe." });
    // O fio (prints sem título) e o carrossel sem título em nenhuma lâmina do meio ficam de fora.
    expect(portao({ ...p, fio: { autor: { nome: "Ana", usuario: "ana" } } } as never, {}).map((r) => r.codigo)).not.toContain("lamina-sem-titulo");
    expect(portao({ ...p, slides: p.slides.map((s, i) => (i === 2 ? { ...s, titulo: "" } : s)) }, {}).map((r) => r.codigo)).not.toContain("lamina-sem-titulo");
    // O rótulo que repete o número em destaque: sai o destaque, o título fica.
    const repete = post({
      template: "capa-gancho",
      slides: [
        { titulo: "Capa", texto: "" },
        { titulo: "Eles achavam que eram R$ 280 mil", texto: "Cada apartamento parecia longe.", visual: { tipo: "numero", destaque: "R$ 280 mil" } },
        { titulo: "A conta mudou", texto: "Com o FGTS dos dois, a faixa subiu." },
        { titulo: "Fim", texto: "Salve para lembrar." },
      ],
    });
    const consertado = consertosDeCodigo(repete);
    expect(consertado.slides[1].titulo).toBe("Eles achavam que eram R$ 280 mil");
    expect(consertado.slides[1].visual).toBeUndefined();
  });
});

describe("R15, juiz da amostra final: chamada no fim, termo do ramo, bastidor, grifo e quem assina o print", () => {
  const carrossel = (ultimo: string, legenda: string, op: Partial<PostGerado> = {}) => post({
    template: "capa-gancho",
    slides: [
      { titulo: "Em 2018 eu vi uma mulher chorar por causa de uma cadeira.", texto: "" },
      { titulo: "Ela tinha vergonha de perguntar", texto: "Ficava parada no meio da sala." },
      { titulo: "Naquela noite eu decidi abrir o meu espaço", texto: ultimo },
    ],
    legendas: { instagram: legenda } as never,
    ...op,
  });
  it("1. sem chamada na última lâmina ou na legenda: portão interno; o conserto leva a chamada que existe e, sem nenhuma, a simples do tipo", async () => {
    const { comChamadaNoFim } = await import("@/lib/qualidade/portao-consertos");
    const sem = carrossel("A turma tem no máximo 6 pessoas.", "A dona Lourdes tinha 58 anos.\n\nHoje a turma tem no máximo 6 pessoas.\n\n#treino", { chamada_tipo: "direct", trilho: "founder" } as never);
    expect(portao(sem, {}).map((r) => r.codigo)).toContain("fim-sem-chamada");
    // Com a chamada final pronta, ela vai para a última lâmina e para a legenda (antes das hashtags).
    const comFinal = comChamadaNoFim({ ...sem, chamada_final: "Me chama no direct e marca a sua aula experimental." }).post;
    expect(comFinal.slides.at(-1)!.texto).toContain("Me chama no direct");
    expect(comFinal.legendas.instagram).toMatch(/Me chama no direct e marca a sua aula experimental\.\n\n#treino$/);
    expect(portao(comFinal, {}).map((r) => r.codigo)).not.toContain("fim-sem-chamada");
    // Sem nenhuma: só a rede final (reserva) escreve a chamada simples do tipo, com a sugestão para o founder.
    expect(comChamadaNoFim(sem).reservou).toBe(false);
    const r = comChamadaNoFim(sem, true);
    expect(r.reservou).toBe(true);
    expect(r.post.legendas.instagram).toContain("me chama no direct");
    expect((r.post as { precisa_revisao?: string[] }).precisa_revisao?.join(" ")).toMatch(/chamada simples/);
    // "Sem chamada" escolhido pelo founder fica sem.
    expect(portao({ ...sem, chamada_tipo: "sem_chamada" } as never, {}).map((x) => x.codigo)).not.toContain("fim-sem-chamada");
    // Chamada na lâmina e na legenda: passa.
    const ok = carrossel("Me chama no direct que eu te mostro a turma.", "A dona Lourdes tinha 58 anos.\n\nMe chama no direct que eu te mostro a turma.", { chamada_tipo: "direct" } as never);
    expect(portao(ok, {}).map((x) => x.codigo)).not.toContain("fim-sem-chamada");
  });
  it("2. termo do ramo com o mesmo peso na lâmina, na legenda e na fala, mesmo explicado em outra frase; explicado na mesma frase, fica", async () => {
    const { siglaNaTela, siglaNoRoteiro, termoDoRamo } = await import("@/lib/qualidade/portao");
    expect(siglaNaTela([{ onde: "na legenda", texto: "Na Cobra Fácil, a baixa é automática e o painel mostra quem pagou." }])).toMatch(/baixa e automatica.*marcar como pago/);
    expect(siglaNaTela([{ onde: "na lâmina 6", texto: "Ela levou o número para a adquirente" }])).toMatch(/adquirente.*maquininha/);
    expect(siglaNaTela([{ onde: "na lâmina 3", texto: "A inadimplência da escola chegou a 14%." }])).toMatch(/inadimplencia/);
    expect(siglaNoRoteiro({ gancho: "Você confia no seu sistema?", cenas: [{ fala: "A conciliação é a ponte entre o banco e o sistema." }], chamada_final: "Salva este vídeo.", legenda: "" } as never)).toMatch(/conciliacao/);
    expect(termoDoRamo("A inadimplência (quem atrasa o pagamento) caiu.")).toBeNull();
    // Palavras do dia a dia que parecem termo não contam.
    for (const f of ["Ela consegue conciliar trabalho e família.", "Famílias de baixa renda.", "A integração da equipe nova foi boa."]) expect(termoDoRamo(f)).toBeNull();
    const p = post({ legendas: { instagram: "A inadimplência caiu de 14% para 8%." } as never });
    expect(portao(p, {}).map((r) => r.codigo)).toContain("sigla-na-tela");
  });
  it("3. frase do bastidor da máquina não fica na tela", async () => {
    const { semBastidor } = await import("@/lib/qualidade/portao-consertos");
    const p = carrossel("Me chama no direct.", "Me chama no direct.", { slides: [{ titulo: "O que mudou na escola da Vânia?", texto: "Quatro meses de diferença, um item por lâmina." }, { titulo: "A semana dela", texto: "Tinha sexta de extrato." }, { titulo: "Fim", texto: "Me chama no direct." }] });
    expect(portao(p, {}).map((r) => r.codigo)).toContain("bastidor-na-tela");
    expect(semBastidor(p).slides[0].texto).toBe("");
    expect(portao(post({ legendas: { instagram: "Arrasta para o lado e vê como ficou." } as never }), {}).map((r) => r.codigo)).not.toContain("bastidor-na-tela");
  });
  it("4. grifo que corta um nome: portão, conserto e a arte nunca escolhe o começo do texto cortado", async () => {
    const { grifoCortaNome } = await import("@/lib/qualidade/portao");
    const { semGrifoCortado } = await import("@/lib/qualidade/portao-consertos");
    const { trechoParaGrifo } = await import("@/lib/render/visual");
    const texto = "Desde 2022, todo cliente da Casa Certa recebe um checklist de documentos antes da proposta, para não descobrir o problema depois de assinar.";
    expect(grifoCortaNome(texto, "Desde 2022, todo cliente da Casa")).toBe(true);
    expect(grifoCortaNome(texto, "todo cliente da Casa Certa")).toBe(false);
    expect(grifoCortaNome("Fazia 2 anos que a dona Lourdes não levantava", "2 anos")).toBe(false);
    const p = post({ template: "capa-gancho", slides: [{ titulo: "Capa", texto: "" }, { titulo: "Quem confere é o nosso trabalho", texto, visual: { tipo: "grifo", trecho: "Desde 2022, todo cliente da Casa" } }, { titulo: "Fim", texto: "Pegue no link da bio." }] });
    expect(portao(p, {}).map((r) => r.codigo)).toContain("grifo-corta-nome");
    expect(semGrifoCortado(p).slides[1].visual).toBeUndefined();
    const t = trechoParaGrifo(texto);
    expect(t).not.toMatch(/^Desde 2022/);
    if (t) expect(grifoCortaNome(texto, t)).toBe(false);
  });
  it("5. o print em 1ª pessoa: sem autor, o portão pede a voz da empresa; com autor, a arte assina com a pessoa", async () => {
    const print = post({ template: "print-x", formato: "estatico" as never, gancho: "Já vi seis abas abertas e eu nem culpo o dono.", slides: [{ titulo: "", texto: "Já vi seis abas abertas e eu nem culpo o dono." }] });
    expect(portao(print, {}).map((r) => r.codigo)).toContain("eu-sem-autor");
    const assinado = { ...print, autor: { nome: "Rodrigo Teixeira", arroba: "" } } as PostGerado;
    expect(portao(assinado, {}).map((r) => r.codigo)).not.toContain("eu-sem-autor");
    const { renderToStaticMarkup } = await import("react-dom/server");
    const { Arte } = await import("@/lib/render/templates");
    const { temaDaMarca } = await import("@/lib/render/tema");
    const html = renderToStaticMarkup(Arte({ post: assinado, template: "print-x", slide: 0, brand: cora, tema: temaDaMarca(cora), w: 1080, h: 1350, logo: null, foto: null } as never));
    expect(html).toContain("Rodrigo Teixeira");
    expect(html).not.toContain(cora.nome);
  });
});

describe("Rodada 15B: o gancho do estrategista acima de 12 palavras", () => {
  it("reprova por gancho-longo (opção B do Bruno)", () => {
    const longo = "A mensagem que você tem vergonha de mandar é a que segura o cliente.";
    const p = post({ gancho: longo, slides: [{ titulo: longo, texto: "" }, { titulo: "", texto: "A história." }], estrategia_assunto: "o assunto" });
    expect(portao(p, {}).map((r) => r.codigo)).toContain("gancho-longo");
  });
});

describe("Rodada 15B: o estrategista fica com um gancho que cabe em 12 palavras", () => {
  it("o escolhido acima de 12 dá lugar ao melhor da lista que cabe", () => {
    const longo = "A mensagem que você tem vergonha de mandar para o cliente antigo é a que segura ele";
    const curto = "Eu tinha vergonha de cobrar cliente antigo\nHoje ele paga no dia";
    const r = lerEstrategia(resposta([vaga("p1", {
      gancho_escolhido: longo,
      ganchos: [
        { texto: longo, tipo: "confissão", entende: 9, sente_na_pele: 9, misterio: 9, alguem_liga: 9 },
        { texto: curto, tipo: "cena", entende: 8, sente_na_pele: 8, misterio: 7, alguem_liga: 8 },
      ],
    })]), entrada())!;
    // A batida da quebra de linha vira frase (a pontuação do fim da cadeia põe cada uma na sua linha).
    expect(r.vagas.get("p1")?.gancho).toBe("Eu tinha vergonha de cobrar cliente antigo. Hoje ele paga no dia");
  });
});

describe("Rodada 15B (E): o estrategista com o ciclo (modelo simulado, sem rede)", () => {
  const gancho = (texto: string, arquetipo: string) => ({ texto, tipo: "cena", arquetipo, entende: 8, sente_na_pele: 8, misterio: 8, alguem_liga: 8 });
  const vagaCom = (v: string, ganchos: ReturnType<typeof gancho>[]) => vaga(v, { ganchos, gancho_escolhido: ganchos[0].texto, memoria_usada: [] });

  it("a pauta diz os arquétipos possíveis de cada vaga e o pedido os mostra", () => {
    expect(pauta0[0].arquetipos_possiveis?.[0]).toBe(pauta0[0].arquetipo);
    expect(pedidoDoEstrategista(entrada())).toMatch(/arquétipos possíveis \(o primeiro é o da rotação da marca\): /);
    expect(SISTEMA_ESTRATEGISTA_TEXTO()).toMatch(/escreva 5 ganchos de arquétipos diferentes/);
  });

  it("lê o arquétipo de cada gancho e do escolhido", () => {
    const lido = lerEstrategia(resposta([vagaCom("p1", [gancho("Eu tinha vergonha de cobrar", "confronto"), gancho("Ela pagava taxa a mais", "erro_comum")])]), entrada())!;
    expect(lido.vagas.get("p1")).toMatchObject({ gancho: "Eu tinha vergonha de cobrar", arquetipo: "confronto" });
    expect(lido.vagas.get("p1")!.ganchos.map((g) => g.arquetipo)).toEqual(["confronto", "erro_comum"]);
  });

  it("com o avaliador, fica o melhor gancho de cada vaga sem repetir o arquétipo da anterior, e a pauta leva o arquétipo", async () => {
    const texto = resposta([
      vagaCom("p1", [gancho("Eu tinha vergonha de cobrar", "confronto"), gancho("Ela pagava taxa a mais na maquininha", "erro_comum")]),
      vagaCom("p2", [gancho("Você confia no número do banco?", "confronto"), gancho("Toda segunda três boletos vencem", "erro_comum")]),
    ]);
    const llm: LLM = { nome: "falso", gerar: async () => texto };
    const notas: Record<string, number> = { "Eu tinha vergonha de cobrar": 20, "Ela pagava taxa a mais na maquininha": 15, "Você confia no número do banco?": 24, "Toda segunda três boletos vencem": 12 };
    const chamadas: string[][] = [];
    const avaliarGanchos = async (gs: { texto: string; arquetipo: import("@/lib/qualidade/avaliador/tipos").Arquetipo }[]) => {
      chamadas.push(gs.map((g) => g.texto));
      return gs.map((g) => ({ texto: g.texto, arquetipo: g.arquetipo, nota: notas[g.texto], motivos: [] }));
    };
    const e = entrada();
    const r = await pedirEstrategia(llm, { ...e, historico: { arquetipos_recentes: ["erro_comum"] }, avaliarGanchos });
    expect(chamadas).toHaveLength(2);
    // p1: confronto (20) ganha; p2: confronto repetiria p1, fica erro comum (12).
    expect(r.estrategia!.vagas.get("p1")).toMatchObject({ gancho: "Eu tinha vergonha de cobrar", arquetipo: "confronto", nota_gancho: 20 });
    expect(r.estrategia!.vagas.get("p2")).toMatchObject({ gancho: "Toda segunda três boletos vencem", arquetipo: "erro_comum", nota_gancho: 12 });
    expect(r.pauta[0].arquetipo).toBe("confronto");
    expect(r.pauta[1].arquetipo).toBe("erro_comum");
    for (let i = 1; i < r.pauta.length; i++) expect(r.pauta[i].arquetipo).not.toBe(r.pauta[i - 1].arquetipo);
  });

  it("sem o avaliador (ciclo desligado), vale a escolha do estrategista e a rotação confere", async () => {
    const texto = resposta([vagaCom("p1", [gancho("Eu tinha vergonha de cobrar", "confronto")]), vagaCom("p2", [gancho("Você confia no número do banco?", "confronto")])]);
    const r = await pedirEstrategia({ nome: "falso", gerar: async () => texto }, { ...entrada(), historico: { arquetipos_recentes: ["erro_comum"] } });
    expect(r.pauta[0].arquetipo).toBe("confronto");
    expect(r.pauta[1].arquetipo).not.toBe("confronto");
  });
});

describe("Revisão da Prisma: batidas e imagem no estrategista", () => {
  it("quebra de linha depois de vírgula ou dois-pontos não vira ponto", async () => {
    const { comBatidas } = await import("@/lib/motor/estrategista");
    expect(comBatidas("Era barato,\ne ninguém comprava")).toBe("Era barato, e ninguém comprava");
    expect(comBatidas("Olha só:\nTrês boletos")).toBe("Olha só: Três boletos");
    expect(comBatidas("Ela pagava a mais\nE nem sabia")).toBe("Ela pagava a mais. E nem sabia");
  });

  it("sem foto real, o pedido fala de foto realista, nunca de ilustração", () => {
    const pedido = pedidoDoEstrategista(entrada());
    expect(pedido).not.toMatch(/ilustração/);
    expect(pedido).toMatch(/foto realista gerada pela cena da lâmina/);
  });
});

describe("Rodada 15C (item 4): para quem o leitor mandaria o post", () => {
  const gancho = (texto: string, mandaria: number) => ({ texto, tipo: "cena", arquetipo: "confronto", entende: 8, sente_na_pele: 8, misterio: 8, alguem_liga: 8, mandaria });

  it("o sistema pede o destinatário concreto e a nota 'mandaria' em cada gancho", () => {
    expect(SISTEMA_ESTRATEGISTA_TEXTO()).toMatch(/para quem o leitor mandaria este post e por quê/);
    expect(SISTEMA_ESTRATEGISTA_TEXTO()).toMatch(/"destinatario": \{"quem": "", "por_que": ""\}/);
    expect(SISTEMA_ESTRATEGISTA_TEXTO()).toMatch(/"mandaria": 0/);
  });

  it("lê o destinatário; genérico ('amigos', 'quem precisa') não conta", () => {
    const e = entrada();
    const com = lerEstrategia(resposta([vaga("p1", { destinatario: { quem: "a sócia que cuida do caixa", por_que: "ela confere os boletos toda segunda" } })]), e)!;
    expect(com.vagas.get("p1")?.destinatario).toEqual({ quem: "a sócia que cuida do caixa", por_que: "ela confere os boletos toda segunda" });
    for (const quem of ["amigos", "quem precisa", "alguém", ""]) {
      const sem = lerEstrategia(resposta([vaga("p1", { destinatario: { quem, por_que: "" } })]), e)!;
      expect(sem.vagas.get("p1")?.destinatario).toBeUndefined();
    }
  });

  it("a nota 'mandaria' entra na escolha do gancho; sem destinatário, ela não conta (a vaga perde nota)", () => {
    const e = entrada();
    const ganchos = [gancho("Eu tinha vergonha de cobrar", 2), gancho("Eu cobrava com vergonha do cliente antigo", 9)];
    const com = lerEstrategia(resposta([vaga("p1", { gancho_escolhido: "", ganchos, destinatario: { quem: "o sócio que cuida do caixa", por_que: "ele paga as taxas" } })]), e)!;
    expect(com.vagas.get("p1")?.gancho).toBe("Eu cobrava com vergonha do cliente antigo");
    expect(com.vagas.get("p1")?.nota_estrategia).toBe(8 * 4 + 9);
    const sem = lerEstrategia(resposta([vaga("p1", { gancho_escolhido: "", ganchos })]), e)!;
    expect(sem.vagas.get("p1")?.nota_estrategia).toBe(8 * 4);
  });

  it("o pedido do post leva o destinatário para a chamada de mandar", () => {
    const e = entrada();
    const lido = lerEstrategia(resposta([vaga("p1", { destinatario: { quem: "a sócia que cuida do caixa", por_que: "ela confere os boletos" } })]), e)!;
    const pauta = pautaComEstrategia(ctx, pauta0, lido, e.candidatos, null, {}, virais);
    expect(pedidoDoPost(pauta, 0)).toMatch(/- para quem o leitor mandaria este post: a sócia que cuida do caixa \(ela confere os boletos\)/);
  });
});
