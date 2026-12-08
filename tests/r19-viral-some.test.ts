// Rodada 19 (Prisma, item 7): o viral não some em silêncio. O funil do pool diz quantos virais sobram em cada etapa, o post
// guarda por que ficou sem viral, e a falta de foto do founder não corta mais o viral. Sem IA paga.
import { describe, expect, it } from "vitest";
import type { FiltroRadarEntrada, ViralRadar } from "@/lib/radar/contrato";
import type { DnaVisual } from "@/lib/radar/dna-contrato";
import { planejarImagens, type PostDoPlano } from "@/lib/imagem/dna";
import {
  MIN_MODELOS_LOTE,
  escolherOrigens,
  faltasDoViral,
  motivoDeMaterial,
  pedidosDeMaterial,
  serveAoMaterial,
  viraisParaOLote,
  type CandidatoOrigem,
  type ViralComReceita,
} from "@/lib/radar/origem";
import { escolherComMotivo } from "@/lib/radar/origem";
import { semViralDaVaga, type FunilDoLote, type SemViral } from "@/lib/radar/sem-viral";
import { DEMOS } from "@/lib/engine/demo";
import { preferenciasSchema } from "@/lib/motor/contrato";
import { montarContexto } from "@/lib/motor/contexto";
import { pautaDoLote, origemDaPauta } from "@/lib/motor/paralelo";
import { casarViraisComPauta } from "@/lib/motor/casamento";
import { pautaComEstrategia } from "@/lib/motor/estrategista";
import { saidaMotorSchema, saidaParaAnaliseIA, type PautaDoPost } from "@/lib/motor/saida";
import { AGORA_R13, viral } from "./fixtures-r13";

const cand = (v: ViralRadar, extra: Partial<CandidatoOrigem> = {}) => ({ viral: v as ViralComReceita, emprestado: false, ...extra }) as CandidatoOrigem;
const dna = (exige: DnaVisual["exige"] = [], n = 3): DnaVisual => ({
  versao: 1,
  quadro: "4:5",
  identidade: { cores: { fundo: "#111111", texto: "#ffffff", destaque: "#ffcc00", apoio: null }, tom_fundo: "foto", cores_fortes: 2, fonte_titulo: { estilo: "sans-condensada", peso: "black" }, fonte_corpo: { estilo: "sans-grotesca", peso: "regular" }, textura: "foto" },
  moldura: { cabecalho: "nenhum", rodape: "nenhum", seta_deslize: false, numeracao: false, borda: "nenhuma" },
  motivo_recorrente: null,
  laminas: Array.from({ length: n }, (_, k) => ({
    n: k + 1,
    papel: k === 0 ? "capa" : "miolo",
    composicao: "texto-sobre-foto",
    texto: { posicao: "base", alinhamento: "esquerda", tamanho_titulo: "grande", palavras_titulo: 7, palavras_corpo: 18, caixa_alta: false, grifo: "nenhum", onde_grifo: "" },
    imagem: { tipo: "pessoa", quem: "criador", enquadramento: "meio-corpo", ocupa: "cheia", descricao: "pessoa no balcão" },
    proporcao: "mais-imagem",
    funcao: `função ${k + 1}`,
    texto_visivel: "",
  })),
  ritmo: "capa com foto e texto embaixo",
  exige,
});

/** Banco falso: devolve os virais do nicho pedido dentro do período. */
const banco = (virais: ViralRadar[]) => async (f: FiltroRadarEntrada) =>
  virais.filter((v) => (!f.nicho || v.nicho === f.nicho) && AGORA_R13 - Date.parse(v.publicado_em!) <= (f.periodo_dias ?? 90) * 86_400_000);

const sobra = (funil: { passos: { passo: string; restam: number }[] } | undefined, passo: string) => funil?.passos.find((p) => p.passo === passo)?.restam;

describe("o funil do pool de virais do lote", () => {
  it("conta quantos posts sobram em cada etapa: lidos, com receita, do nicho e emprestados", async () => {
    const proprios = Array.from({ length: MIN_MODELOS_LOTE }, (_, i) => viral(`f${i}`));
    const extras = [viral("sem-receita", { receita: null }), viral("nao-modelo", { modelo: false }), viral("reel", { formato: "video" })];
    const r = await viraisParaOLote("fintech", { buscar: banco([...proprios, ...extras]), agora: AGORA_R13, embeddador: null, dnas: async () => new Map() });
    expect(r.funil).toBeDefined();
    // Lidos: só posts (o Reels não entra na conta dos posts).
    expect(sobra(r.funil, "radar")).toBe(MIN_MODELOS_LOTE + 2);
    expect(sobra(r.funil, "receita")).toBe(MIN_MODELOS_LOTE);
    expect(sobra(r.funil, "nicho_e_vizinhos")).toBe(MIN_MODELOS_LOTE);
    expect(sobra(r.funil, "referencia")).toBe(MIN_MODELOS_LOTE);
  });

  it("radar sem nada do nicho e sem emprestado que sirva: zera na etapa certa", async () => {
    const r = await viraisParaOLote("fintech", { buscar: banco([]), agora: AGORA_R13, embeddador: null, dnas: async () => new Map() });
    expect(r.posts).toEqual([]);
    expect(sobra(r.funil, "radar")).toBe(0);
  });

  it("os posts lidos sem receita: zera na etapa da receita", async () => {
    const r = await viraisParaOLote("fintech", { buscar: banco([viral("a", { receita: null }), viral("b", { modelo: false })]), agora: AGORA_R13, embeddador: null, dnas: async () => new Map() });
    expect(sobra(r.funil, "radar")).toBe(2);
    expect(sobra(r.funil, "receita")).toBe(0);
  });

  it("banco fora do ar: o funil diz que a leitura falhou", async () => {
    const r = await viraisParaOLote("fintech", { buscar: async () => { throw new Error("caiu"); }, agora: AGORA_R13 });
    expect(r.posts).toEqual([]);
    expect(r.funil?.leitura_falhou).toBe(true);
  });
});

describe("a foto do founder não corta mais o viral", () => {
  const selfie = cand(viral("selfie", { multiplo: 30 }), { dna: dna(["foto-founder"]) });
  const livre = cand(viral("texto", { multiplo: 5 }));
  const semFoto = { fotosReais: 0, temNumero: true, bastidores: 0, tem: { "foto-founder": false } };

  it("o viral que mostra o criador entra na escolha da vaga do founder mesmo sem foto dele", () => {
    expect(faltasDoViral(selfie, semFoto)).toEqual([]);
    expect(motivoDeMaterial(selfie, { material: semFoto, trilhos: ["founder"] }, 0)).toBeNull();
    expect(serveAoMaterial(selfie, { material: semFoto, trilhos: ["founder"] }, 0)).toBe(true);
    const [o] = escolherOrigens([selfie, livre], 1, { material: semFoto, trilhos: ["founder"] });
    expect(o!.viral.id).toBe("selfie");
  });

  it("o pedido da foto continua (é o rosto dele que entra nas imagens), com o texto de quem não perdeu o viral", () => {
    const [pedido] = pedidosDeMaterial([selfie, livre], semFoto);
    expect(pedido).toMatch(/foto sua/);
    expect(pedido).toMatch(/sem o seu rosto/);
    // Com a foto, não há o que pedir.
    expect(pedidosDeMaterial([selfie], { ...semFoto, tem: { "foto-founder": true } })).toEqual([]);
  });

  it("a prova que a IA não pode fingir continua cortando: cliente, antes e depois, print e produto", () => {
    for (const exige of ["foto-cliente", "antes-depois-real", "print-real", "produto-fisico"] as const) {
      const c = cand(viral(`prova-${exige}`, { multiplo: 30 }), { dna: dna([exige]) });
      expect(faltasDoViral(c, { ...semFoto, tem: { [exige]: false } }), exige).toEqual([exige]);
      expect(motivoDeMaterial(c, { material: { ...semFoto, tem: { [exige]: false } } }, 0), exige).toBe("falta_prova");
    }
  });

  it("a imagem desse viral, sem foto do founder, sai sem rosto e pede a foto: nada de rosto inventado no lugar dele", () => {
    const post = {
      id: "p1",
      gancho: "Quem plantou a erva que você toma?",
      slides: Array.from({ length: 6 }, (_, k) => ({ titulo: `Lâmina ${k + 1}`, texto: `texto ${k + 1}` })),
      formato: "carrossel",
      rede_principal: "instagram",
      template: "capa-gancho",
      trilho: "founder",
      viral_origem: { id: "selfie", nicho: "fintech", capa: selfie.viral.receita.capa, dna: dna(["foto-founder"], 3) },
    } as unknown as PostDoPlano;
    const plano = planejarImagens(post, { fotosFounder: [] })!;
    const gente = plano.itens.filter((x) => x.fonte === "gerar");
    expect(gente.length).toBeGreaterThan(0);
    expect(gente.every((x) => x.fonte === "gerar" && x.gente === "sem-rosto")).toBe(true);
    expect(plano.pedirFoto).toBe(true);
  });
});

describe("o motivo de um viral não servir a uma vaga", () => {
  const base = { fotosReais: 2, temNumero: true, bastidores: 1 };
  it("diz o primeiro motivo, na ordem em que o código confere", () => {
    const car = cand(viral("car"));
    expect(motivoDeMaterial(car, { material: base, excluir: [new Set(["car"])] }, 0)).toBe("recusado_na_vaga");
    expect(motivoDeMaterial(cand(viral("print", { formato: "print-tweet" })), { material: base, permitidos: ["carrossel"] }, 0)).toBe("formato_nao_liberado");
    expect(motivoDeMaterial(cand(viral("print", { formato: "print-tweet" })), { material: base, recusados: ["print_de_tweet"] }, 0)).toBe("formato_recusado");
    expect(motivoDeMaterial(cand(viral("ad", { formato: "antes-depois" })), { material: { ...base, fotosReais: 1 } }, 0)).toBe("sem_fotos_antes_depois");
    expect(motivoDeMaterial(cand(viral("num", { formato: "dado-impacto" })), { material: { ...base, temNumero: false } }, 0)).toBe("sem_numero");
    expect(motivoDeMaterial(cand(viral("bast", { formato: "bastidor-founder" })), { material: { ...base, bastidores: 0 } }, 0)).toBe("sem_bastidor");
    expect(motivoDeMaterial(cand(viral("bast", { formato: "bastidor-founder" })), { material: base, trilhos: ["empresa"] }, 0)).toBe("sem_bastidor");
    expect(motivoDeMaterial(cand(viral("reel", { formato: "video" })), { material: base }, 0)).toBe("sem_formato");
    expect(motivoDeMaterial(car, { material: base }, 0)).toBeNull();
  });

  it("serveAoMaterial é só 'sem motivo' (as duas respostas nunca divergem)", () => {
    const casos: [CandidatoOrigem, Parameters<typeof serveAoMaterial>[1]][] = [
      [cand(viral("a")), { material: base }],
      [cand(viral("b", { formato: "print-tweet" })), { material: base, permitidos: ["carrossel"] }],
      [cand(viral("c", { formato: "dado-impacto" })), { material: { ...base, temNumero: false } }],
      [cand(viral("d", { formato: "video" })), { material: base }],
      [cand(viral("e", { formato: "video" })), { material: base, video: true }],
    ];
    for (const [c, op] of casos) expect(serveAoMaterial(c, op, 0)).toBe(motivoDeMaterial(c, op, 0) === null);
  });
});

// ---------- o post sem viral guarda por que ----------

const funil = (restam: Partial<Record<"radar" | "receita" | "nicho_e_vizinhos" | "referencia" | "linguagem", number>> = {}): FunilDoLote => ({
  passos: (["radar", "receita", "nicho_e_vizinhos", "referencia", "linguagem"] as const).map((passo) => ({ passo, restam: restam[passo] ?? 12 })),
  do_nicho: 3,
  emprestaveis: 80,
});
const semNada = (v: SemViral | null | undefined) => v?.porque ?? "";

describe("escolherComMotivo: por que a vaga ficou sem viral", () => {
  const base = { fotosReais: 2, temNumero: true, bastidores: 1 };
  const car = (id: string, o: Parameters<typeof viral>[1] = {}) => cand(viral(id, o));

  it("com viral que serve, não há motivo", () => {
    const r = escolherComMotivo([car("a")], 1, { material: base, funil: funil() });
    expect(r.origens[0]?.viral.id).toBe("a");
    expect(r.semViral[0]).toBeNull();
  });

  it("todos caem no material: a etapa é o material, com a contagem por motivo", () => {
    const vs = [car("p1", { formato: "print-tweet" }), car("p2", { formato: "print-tweet" }), car("ad", { formato: "antes-depois" })];
    const r = escolherComMotivo(vs, 1, { material: { ...base, fotosReais: 1 }, permitidos: ["carrossel"], funil: funil() });
    expect(r.origens[0]).toBeNull();
    expect(r.semViral[0]).toMatchObject({ etapa: "material", motivos: { formato_nao_liberado: 3 } });
    expect(semNada(r.semViral[0])).toMatch(/3 virais/);
    expect(semNada(r.semViral[0])).toMatch(/formato que você não liberou/);
  });

  it("os que serviam foram para outros posts do lote: a etapa é o lote", () => {
    const r = escolherComMotivo([car("a")], 2, { material: base, funil: funil() });
    expect(r.origens.map((o) => o?.viral.id ?? null)).toEqual(["a", null]);
    expect(r.semViral[0]).toBeNull();
    expect(r.semViral[1]).toMatchObject({ etapa: "lote" });
    expect(semNada(r.semViral[1])).toMatch(/outro post deste lote/);
  });

  it("sem candidatos: a primeira etapa do funil que zerou é a causa", () => {
    const r = escolherComMotivo([], 1, { material: base, funil: funil({ referencia: 7, linguagem: 0 }) });
    expect(r.semViral[0]).toMatchObject({ etapa: "linguagem" });
    expect(r.semViral[0]!.funil.map((p) => `${p.passo}=${p.restam}`)).toEqual(["radar=12", "receita=12", "nicho_e_vizinhos=12", "referencia=7", "linguagem=0"]);
    expect(semNada(r.semViral[0])).toMatch(/7 virais/);
    const semReceita = escolherComMotivo([], 1, { material: base, funil: funil({ radar: 310, receita: 0, nicho_e_vizinhos: 0, referencia: 0, linguagem: 0 }) });
    expect(semReceita.semViral[0]).toMatchObject({ etapa: "receita" });
    const semRadar = escolherComMotivo([], 1, { material: base, funil: { passos: [{ passo: "radar", restam: 0 }], do_nicho: 0, emprestaveis: 0, leitura_falhou: true } });
    expect(semRadar.semViral[0]).toMatchObject({ etapa: "radar" });
    expect(semNada(semRadar.semViral[0])).toMatch(/não deu para ler/i);
  });

  it("o casamento que deixou a vaga sem modelo é a causa quando havia o que servir", () => {
    const r = escolherComMotivo([car("a"), car("b")], 1, { material: base, funil: funil(), semModelo: [true] });
    expect(r.origens[0]).toBeNull();
    expect(r.semViral[0]).toMatchObject({ etapa: "casamento" });
    expect(semNada(r.semViral[0])).toMatch(/2 virais/);
  });

  it("os textos nunca trazem travessão, a palavra grátis nem jargão do motor", () => {
    const ex = [
      escolherComMotivo([], 1, { material: base, funil: funil({ radar: 0 }) }).semViral[0],
      escolherComMotivo([], 1, { material: base, funil: funil({ receita: 0 }) }).semViral[0],
      escolherComMotivo([], 1, { material: base, funil: funil({ nicho_e_vizinhos: 0 }) }).semViral[0],
      escolherComMotivo([], 1, { material: base, funil: funil({ referencia: 0 }) }).semViral[0],
      escolherComMotivo([], 1, { material: base, funil: funil({ linguagem: 0 }) }).semViral[0],
      escolherComMotivo([car("p", { formato: "print-tweet" })], 1, { material: base, permitidos: ["carrossel"] }).semViral[0],
      escolherComMotivo([car("a")], 2, { material: base }).semViral[1],
      escolherComMotivo([car("a")], 1, { material: base, semModelo: [true] }).semViral[0],
    ];
    for (const e of ex) {
      expect(e).toBeTruthy();
      expect(e!.porque).not.toMatch(/[—–]|grátis|gratuito|\bfree\b|undefined|null/i);
      expect(e!.porque.length).toBeGreaterThan(20);
    }
  });

  it("a redação concorda no singular e no plural e põe a contagem antes de cada motivo", () => {
    const um = semViralDaVaga(undefined, { total: 1, usadosPorOutraVaga: 0, motivos: { formato_nao_liberado: 1 } });
    expect(um.porque).toBe("1 viral que sobrava não serve a este post: 1 com formato que você não liberou.");
    const dois = semViralDaVaga(undefined, { total: 4, usadosPorOutraVaga: 0, motivos: { formato_nao_liberado: 3, falta_prova: 1 } });
    expect(dois.porque).toBe("4 virais que sobravam não servem a este post: 3 com formato que você não liberou; 1 com prova que a conta não tem (foto de cliente, antes e depois, print ou produto).");
    const lote = semViralDaVaga(undefined, { total: 1, usadosPorOutraVaga: 1, motivos: {} });
    expect(lote.porque).toBe("1 viral que serviu já foi para outro post deste lote.");
    const dosLote = semViralDaVaga(undefined, { total: 3, usadosPorOutraVaga: 2, motivos: {} });
    expect(dosLote.porque).toBe("3 virais que serviam já foram para outros posts deste lote.");
  });

  it("semViralDaVaga sem funil nem contagem ainda diz uma etapa (nunca fica mudo)", () => {
    const v = semViralDaVaga(undefined, { total: 0, usadosPorOutraVaga: 0, motivos: {} });
    expect(v.etapa).toBe("radar");
    expect(v.porque).toBeTruthy();
  });
});

describe("a pauta guarda por que o post ficou sem viral", () => {
  const cora = DEMOS.find((d) => d.brand.dominio === "cora.com.br")!.brand;
  const pref = (extra: Record<string, unknown> = {}) => preferenciasSchema.parse({ perfil_alvo: "empresa", objetivos: ["gerar_clientes"], publico_alvo: "Donos de pequenas empresas", ...extra });
  const ctx = (extra: Record<string, unknown> = {}) => montarContexto(cora, pref(extra), {});
  const posts = ["a", "b", "c", "d"].map((x, i) => ({ viral: viral(x, { multiplo: 30 - i }), emprestado: false }) as CandidatoOrigem);

  it("lote que passa o pool inteiro: as vagas com viral não guardam motivo; as sem viral, sim", () => {
    const virais = { nicho: "fintech" as const, posts: posts.slice(0, 1), videos: [], funil: funil() };
    const pauta = pautaDoLote(ctx(), 2, null, {}, virais as never);
    expect(pauta[0].origem?.viral.id).toBe("a");
    expect(pauta[0].sem_viral).toBeUndefined();
    expect(pauta[1].origem).toBeUndefined();
    expect(pauta[1].sem_viral?.etapa).toBe("lote");
  });

  it("pool vazio na linguagem: o post guarda a etapa e o caminho (os números do funil)", () => {
    const virais = { nicho: "fintech" as const, posts: [], videos: [], funil: funil({ radar: 310, receita: 88, nicho_e_vizinhos: 21, referencia: 21, linguagem: 0 }) };
    const pauta = pautaDoLote(ctx(), 1, null, {}, virais as never);
    expect(pauta[0].sem_viral?.etapa).toBe("linguagem");
    expect(pauta[0].sem_viral?.funil.map((p) => p.restam)).toEqual([310, 88, 21, 21, 0]);
  });

  it("sem os virais do lote (leitura que nem voltou): o motivo é o radar", () => {
    const pauta = pautaDoLote(ctx(), 1, null, {}, null);
    expect(pauta[0].sem_viral?.etapa).toBe("radar");
  });

  it("o casamento 'nenhum cabe' fica registrado no post (e não é confundido com falta de viral)", async () => {
    const virais = { nicho: "fintech" as const, posts, videos: [], funil: funil() };
    const c = ctx({ perfil_alvo: "founder" });
    const pauta = pautaDoLote(c, 2, null, {}, virais as never);
    const casar = (resposta: unknown) => casarViraisComPauta({ nome: "falso", gerar: async () => JSON.stringify(resposta) }, { ctx: c, pauta, roteiros: [], virais: virais as never });
    const r = await casar({ escolhas: [{ vaga: "p1", viral_id: "", recusa: [] }, { vaga: "p2", viral_id: "c" }] });
    expect(r.pauta[0].origem).toBeUndefined();
    expect(r.pauta[0].sem_viral?.etapa).toBe("casamento");
    expect(r.pauta[1].origem?.viral.id).toBe("c");
    expect(r.pauta[1].sem_viral).toBeUndefined();
  });

  it("a estratégia que seguiu sem modelo de radar fica registrada, com o porquê dela; a que seguiu um viral, não", () => {
    const virais = { nicho: "fintech" as const, posts, videos: [], funil: funil() };
    const c = ctx();
    const pauta0 = pautaDoLote(c, 3, null, {}, virais as never);
    const vaga = (tipo: "radar" | "concorrente" | "nenhum", id: string, por_que: string) => ({
      objetivo: "o", leitor: "l", sente: "s", teste_do_leitor: "t", assunto: "um assunto da estratégia", fatos: [], memoria_usada: [], formato: "carrossel", ganchos: [], gancho: "Um gancho curto e concreto",
      viral: { tipo, id, por_que, o_que_seguir: "", forma_copiavel: 5 },
    });
    const estrategia = { o_que_funciona: [], vagas: new Map([["p1", vaga("nenhum", "", "os virais do nicho são de lista e o assunto é uma história")], ["p2", vaga("radar", "b", "serve")], ["p3", vaga("concorrente", "conc:rival.a:1", "a cena")]]) };
    const pauta = pautaComEstrategia(c, pauta0, estrategia as never, posts, null, {}, virais as never);
    expect(pauta[0].origem).toBeUndefined();
    expect(pauta[0].sem_viral?.etapa).toBe("estrategista");
    expect(pauta[0].sem_viral?.porque).toMatch(/os virais do nicho são de lista/);
    expect(pauta[1].origem?.viral.id).toBe("b");
    expect(pauta[1].sem_viral).toBeUndefined();
    expect(pauta[2].sem_viral?.etapa).toBe("estrategista");
    expect(pauta[2].sem_viral?.porque).toMatch(/concorrente/i);
  });

  it("o motivo do pool que já era vazio não vira 'estratégia': a causa de antes fica", () => {
    const virais = { nicho: "fintech" as const, posts: [], videos: [], funil: funil({ linguagem: 0 }) };
    const c = ctx();
    const pauta0 = pautaDoLote(c, 1, null, {}, virais as never);
    const vaga = { objetivo: "o", leitor: "l", sente: "s", teste_do_leitor: "t", assunto: "assunto", fatos: [], memoria_usada: [], formato: "carrossel", ganchos: [], gancho: "Um gancho curto", viral: { tipo: "nenhum", id: "", por_que: "", o_que_seguir: "", forma_copiavel: 0 } };
    const pauta = pautaComEstrategia(c, pauta0, { o_que_funciona: [], vagas: new Map([["p1", vaga]]) } as never, [], null, {}, virais as never);
    expect(pauta[0].sem_viral?.etapa).toBe("linguagem");
  });
});

describe("a saída leva o motivo para o post", () => {
  const cora = DEMOS.find((d) => d.brand.dominio === "cora.com.br")!;
  const post = (id: string, formato: string) => ({
    post_id: id, rede: "instagram", formato, template: "capa-gancho", objetivo: "gerar_clientes", gancho: "Você sabe quanto cada boleto atrasado custa?",
    slides_ou_arte: [{ titulo: "Você sabe quanto cada boleto atrasado custa?", texto: "" }, { titulo: "A conta", texto: "R$ 11 mil em 3 meses." }],
    legenda: "Você sabe quanto cada boleto atrasado custa?\n\nUma cliente perdeu R$ 11 mil.", hashtags: [], chamada_final: "", por_que_funciona: "",
    padrao_referencia: { nome: "Carrossel com gancho de curiosidade", fonte_url: "" }, gatilho_salvar: "checklist", gatilho_compartilhar: "",
  });
  const c = { viral: viral("orig", { multiplo: 9 }), emprestado: false } as unknown as CandidatoOrigem;
  const motivo: SemViral = { etapa: "linguagem", porque: "Os 7 virais que sobravam falam de um jeito diferente do seu tipo de conta.", funil: [{ passo: "radar", restam: 310 }, { passo: "linguagem", restam: 0 }] };
  const pautaPorPostId = new Map<string, PautaDoPost>([
    ["p1", { rede: "instagram", origem: origemDaPauta(c) }],
    ["p2", { rede: "instagram", origem: origemDaPauta(c) }],
    ["p3", { rede: "instagram", sem_viral: motivo }],
    ["p4", { rede: "instagram" }],
  ]);
  const r = saidaParaAnaliseIA(saidaMotorSchema.parse({ posts: [post("p1", "carrossel"), post("p2", "print_de_tweet"), post("p3", "carrossel"), post("p4", "carrossel")] }), {
    brand: cora.brand, palpite: "fintech", quantidade: 4, redes: ["instagram"], pautaPorPostId,
  });

  it("o post que seguiu o viral não guarda motivo", () => {
    expect(r.extrasPosts[0].viral_origem).toBeDefined();
    expect(r.extrasPosts[0].sem_viral).toBeUndefined();
  });
  it("o post que o modelo trocou de formato guarda 'formato' como a causa", () => {
    expect(r.extrasPosts[1].viral_origem).toBeUndefined();
    expect(r.extrasPosts[1].sem_viral?.etapa).toBe("formato");
    expect(r.extrasPosts[1].sem_viral?.porque).toMatch(/formato/);
  });
  it("o motivo da pauta chega ao post", () => {
    expect(r.extrasPosts[2].sem_viral).toEqual(motivo);
  });
  it("sem nada na pauta, nada é inventado", () => {
    expect(r.extrasPosts[3].sem_viral).toBeUndefined();
  });
});
