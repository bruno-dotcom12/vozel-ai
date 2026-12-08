// Rodada 13, pauta de verificação (serviços locais, data/qualidade/r13/verificacao): três defeitos gerais.
// 1. O "Por que este post" e o motivo descreviam o post de antes da reescrita ("R$ 150 contra R$ 900" num post que
//    passou a contar como a empresa começou). Toda reescrita devolve o porquê novo; no fim, uma checagem sem IA tira a
//    frase que cita número ou nome que o post final não tem; o motivo do casamento vira insumo (o founder lê o porquê).
// 2. Aderência ao esqueleto do viral (e o resto da régua interna) virava "Não passou na conferência de qualidade" para
//    o founder. Agora é métrica interna: tenta uma reescrita e segue sem aviso; o log conta.
// 3. Slide "O que perguntar antes de aprovar" sem nenhuma pergunta: o pedido deixa claro que só a legenda não termina
//    em lista, e o portão cobra o slide que promete itens (com conserto em código puxando os itens da legenda).
import { afterEach, describe, expect, it, vi } from "vitest";
import type { LLM } from "@/lib/llm";
import type { PostGerado, Rede } from "@/lib/types";
import { cabeNoPost, termosConcretos } from "@/lib/motor/coerencia";
import { comPorQueDoPostFinal, fraseDaOrigem, fraseDeReserva } from "@/lib/radar/motor";
import { viralOrigemDe, type CandidatoOrigem } from "@/lib/radar/origem";
import { corrigirTiques, SISTEMA_TIQUES } from "@/lib/aprendizado/tiques";
import { CLASSE_DO_CODIGO, codigoParaFounder, marcarPortao, portao, PREFIXO_PORTAO, PREFIXO_PORTAO_ANTIGO, type CodigoPortao } from "@/lib/qualidade/portao";
import { consertosDeCodigo } from "@/lib/qualidade/portao-consertos";
import { aplicarPortaoComIa } from "@/lib/qualidade/portao-ia";
import { nivelDoItem } from "@/lib/motor/revisao";
import { textoDoPost } from "@/lib/qualidade/checagem-ia";
import { blocoDaOrigem, pedidoDeRoteirosNovos } from "@/lib/motor/paralelo";
import { receita, viral } from "./fixtures-r13";

afterEach(() => vi.restoreAllMocks());

const LEGENDA = "Em 2013 eu dormia com o celular no peito.\n\nAbri a empresa com o Dênis e uma Fiorino usada.";
const post = (extra: Partial<PostGerado> = {}): PostGerado => ({
  id: "p3", rede_principal: "instagram", formato: "carrossel", template: "capa-gancho", gancho: "Em 2013 eu dormia com o celular no peito",
  slides: [
    { titulo: "Em 2013 eu dormia com o celular no peito", texto: "" },
    { titulo: "Uma Fiorino usada e um amigo", texto: "Abri a empresa com o Dênis.", visual: { tipo: "numero", destaque: "R$ 150", legenda: "limpeza com o aparelho ainda gelando" } },
    { titulo: "12 anos depois", texto: "Hoje são 9 funcionários." },
  ],
  legendas: { instagram: LEGENDA } as Record<Rede, string>, hashtags: [], padrao_inspirador: "carrossel--pergunta",
  por_que: "Segue o mecanismo: o momento certo de gastar menos, com a conta R$ 150 contra R$ 900.",
  leitor: "cliente_final", ...extra,
});
const origem = (emprestado = true) => viralOrigemDe({ viral: viral("orig", { multiplo: 9.2 }), emprestado, motivo: "Leva a uma conta simples: limpar antes sai mais barato." } as CandidatoOrigem);

// ---------- 1. O porquê descreve o post final ----------

describe("1. termos concretos do porquê", () => {
  it("números e nomes próprios (fora do começo da frase) contam; palavra comum não", () => {
    expect(termosConcretos("Mostra a conta que você faz, R$ 150 contra R$ 900, e dá motivo para chamar.")).toEqual(expect.arrayContaining(["150", "900"]));
    expect(termosConcretos("Leva à história do Reginaldo como ajudante.")).toContain("reginaldo");
    expect(termosConcretos("Traz a frase do seu primeiro mestre, que faz o cliente se reconhecer.")).toEqual([]);
  });
  it("cabeNoPost: todo termo concreto aparece no texto final do post (visual conta)", () => {
    expect(cabeNoPost("Conta como começou com a Fiorino e o Dênis.", post())).toBe(true);
    expect(cabeNoPost("Mostra a conta que você faz, R$ 150 contra R$ 900.", post())).toBe(false);
    expect(cabeNoPost("Mostra a limpeza de R$ 150.", post())).toBe(true);
  });
});

describe("1. comPorQueDoPostFinal", () => {
  it("frase que cita o que o post final não tem: sai, entra a de reserva consciente de emprestado; o por_que também", () => {
    const p = post({ viral_origem: origem(true), por_que_este: { frase: "Mostra a conta que você faz, R$ 150 contra R$ 900, e dá motivo para guardar." } });
    const r = comPorQueDoPostFinal(p, []);
    expect(r.por_que_este?.frase).toBe(fraseDaOrigem(true));
    expect(r.por_que).not.toMatch(/900/);
  });
  it("com o padrão nas referências, a reserva é a do padrão", () => {
    const ref = { padrao: { id: "carrossel--pergunta", formato: "carrossel", tipo_gancho: "pergunta" }, exemplos: [], vivos: [] } as never;
    const p = post({ por_que_este: { frase: "Conta o caso do Seu Valdeir e a foto do filtro antes e depois." } });
    expect(comPorQueDoPostFinal(p, [ref]).por_que_este?.frase).toBe(fraseDeReserva(ref));
  });
  it("frase coerente fica (mesmo objeto)", () => {
    const p = post({ viral_origem: origem(), por_que_este: { frase: "Conta como a empresa começou com a Fiorino usada e o que veio depois." }, por_que: "" });
    expect(comPorQueDoPostFinal(p, [])).toBe(p);
  });
});

describe("1. a reescrita devolve o porquê do post novo", () => {
  const pedido = (texto: string) => ({ id: "p3", gancho: "Em 2013 eu dormia com o celular no peito", slides: [{ titulo: "a", texto: "b" }, { titulo: "c", texto: texto, visual: null }, { titulo: "e", texto: "f" }], legendas: { instagram: LEGENDA }, por_que_este: "Conta como a empresa começou com uma Fiorino usada e o que veio depois." });
  it("o sistema pede o por_que_este e o visual coerente; o pedido leva o porquê atual", async () => {
    expect(SISTEMA_TIQUES).toMatch(/por_que_este/);
    expect(SISTEMA_TIQUES).toMatch(/"visual": null/);
    let visto = "";
    const llm: LLM = { nome: "f", gerar: async (_s: string, u: string) => ((visto = u), JSON.stringify({ posts: [pedido("Abri com o Dênis.")] })) };
    const p = post({ gancho: "velho", por_que_este: { frase: "Mostra a conta R$ 150 contra R$ 900." } });
    const r = await corrigirTiques([p], llm, { soSaude: true, alemDisso: (x) => (x.gancho === "velho" ? [{ corrigir: "reescreva a partir de outro fato", aviso: "história repetida" }] : []), voltas: 1 });
    expect(visto).toContain("R$ 150 contra R$ 900");
    expect(r.posts[0].por_que_este?.frase).toBe("Conta como a empresa começou com uma Fiorino usada e o que veio depois.");
    // "visual": null tira o visual que não serve mais; sem o campo, fica o de antes.
    expect(r.posts[0].slides[1].visual).toBeUndefined();
  });
});

// ---------- 2. Aderência ao esqueleto é métrica interna ----------

describe("2. códigos internos x para o founder", () => {
  it("toda regra do portão tem classe, com critério: o founder só vê o que precisa agir ou o defeito que quem lê vê", () => {
    const internos: CodigoPortao[] = ["esqueleto-diferente", "gancho-longo", "caso-sem-numero", "formula-repetida", "lista-repetida-no-lote", "sem-item-salvavel", "tique", "capa-rodape-longo"];
    const doFounder: CodigoPortao[] = ["placeholder", "aponta-sem-foto", "nome-inventado", "cenario-inventado", "paciente-identificavel", "promessa-contavel", "slide-promete", "checagem-ia", "concorrente-citado", "cortado", "estouro-card"];
    for (const c of internos) expect(codigoParaFounder(c), c).toBe(false);
    for (const c of doFounder) expect(codigoParaFounder(c), c).toBe(true);
    expect(Object.values(CLASSE_DO_CODIGO).every((x) => x === "interno" || x === "founder")).toBe(true);
  });

  const comEsqueleto = (n: number) => {
    const vo = viralOrigemDe({ viral: viral("v8", { laminas: 8 }), emprestado: false } as CandidatoOrigem);
    const slides = Array.from({ length: n }, (_, i) => ({ titulo: i === 0 ? "Você sabe quanto cada boleto custa?" : `Slide ${i + 1} conta um pedaço`, texto: "" }));
    return post({ id: "p1", gancho: "Você sabe quanto cada boleto custa?", slides, legendas: { instagram: "Uma cliente perdeu o controle do caixa.\n\nHoje fecha o mês em 2 dias." } as Record<Rede, string>, viral_origem: vo, por_que: "" });
  };
  const ctx = { receitaDe: () => receita({ laminas: 8 }) };

  it("esqueleto fora depois da reescrita: o post segue sem aviso e o log conta", () => {
    const p = comEsqueleto(3);
    expect(portao(p, ctx).map((x) => x.codigo)).toContain("esqueleto-diferente");
    const log = vi.spyOn(console, "info").mockImplementation(() => {});
    const [m] = marcarPortao([p], ctx);
    expect(m.precisa_revisao ?? []).toEqual([]);
    expect(log.mock.calls.flat().join(" ")).toMatch(/esqueleto_fora_apos_reescrita/);
  });

  it("aplicarPortaoComIa: a reescrita não acertou o esqueleto, nenhum item para o founder", async () => {
    vi.spyOn(console, "info").mockImplementation(() => {});
    const p = comEsqueleto(3);
    const llm: LLM = { nome: "f", gerar: async () => JSON.stringify({ posts: [{ id: "p1", gancho: p.gancho, slides: p.slides.map((s) => ({ titulo: s.titulo, texto: "outro" })), legendas: p.legendas }] }) };
    const r = await aplicarPortaoComIa([p], llm, ctx, { checar: async () => [] });
    expect(r.posts[0].precisa_revisao ?? []).toEqual([]);
  });

  it("o que fica para o founder sai em português simples e bloqueia; o prefixo antigo continua valendo nas pautas guardadas", () => {
    const [m] = marcarPortao([post({ gancho: "Olha esta foto do filtro", por_que: "" })], { fotosReais: new Set() });
    const item = (m.precisa_revisao ?? []).find((x) => x.startsWith(PREFIXO_PORTAO))!;
    expect(item).toBeTruthy();
    expect(item).not.toMatch(/conferência de qualidade|em que se inspirou|sequência/i);
    expect(nivelDoItem(item, false)).toBe("bloqueia");
    expect(nivelDoItem(`${PREFIXO_PORTAO_ANTIGO} (o gancho passa de 12 palavras).`, false)).toBe("bloqueia");
  });
});

// ---------- 3. Slide que promete itens entrega os itens ----------

describe("3. slide que promete itens", () => {
  const LEG = "Disseram que era a placa. Era um dreno entupido.\n\nAntes de aprovar, pergunte:\nQual peça está com defeito?\nComo você chegou a essa conclusão?\nTem foto do problema?\n\nChame a gente no direct.";
  const comSlide = (s: PostGerado["slides"][number]) =>
    post({ gancho: "Disseram que era a placa. Era um dreno.", slides: [{ titulo: "Disseram que era a placa. Era um dreno.", texto: "" }, { titulo: "O Jorge achou o problema", texto: "Dreno entupido." }, s, { titulo: "Manda a foto do orçamento", texto: "A gente olha com você." }], legendas: { instagram: LEG } as Record<Rede, string>, por_que: "" });

  it("título que promete perguntas sem nenhuma reprova (slide-promete)", () => {
    const p = comSlide({ titulo: "O que perguntar antes de aprovar", texto: "Guarde para a próxima vez que o ar parar." });
    expect(portao(p).map((x) => x.codigo)).toContain("slide-promete");
  });
  it("com os itens no visual (checklist) ou no texto, passa", () => {
    const comVisual = comSlide({ titulo: "O que perguntar antes de aprovar", texto: "", visual: { tipo: "checklist", itens: ["Qual peça está com defeito?", "Tem foto do problema?"] } });
    const noTexto = comSlide({ titulo: "O que perguntar antes de aprovar", texto: "Qual peça está com defeito? Tem foto do problema?" });
    const como = comSlide({ titulo: "Como o Jorge achou", texto: "Abriu o aparelho e olhou o dreno primeiro." });
    expect(portao(comVisual).map((x) => x.codigo)).not.toContain("slide-promete");
    expect(portao(noTexto).map((x) => x.codigo)).not.toContain("slide-promete");
    expect(portao(como).map((x) => x.codigo)).not.toContain("slide-promete");
  });
  it("'3 passos' e 'checklist' vazios reprovam; 'como' vazio também", () => {
    expect(portao(comSlide({ titulo: "3 passos antes de chamar o técnico", texto: "" })).map((x) => x.codigo)).toContain("slide-promete");
    expect(portao(comSlide({ titulo: "Checklist da manutenção", texto: "Guarde." })).map((x) => x.codigo)).toContain("slide-promete");
    expect(portao(comSlide({ titulo: "Como saber se o filtro está sujo", texto: "" })).map((x) => x.codigo)).toContain("slide-promete");
  });
  it("conserto em código: os itens saem da legenda para o slide, sem reescrita", () => {
    const p = comSlide({ titulo: "O que perguntar antes de aprovar", texto: "Guarde para a próxima vez que o ar parar." });
    const c = consertosDeCodigo(p);
    expect(c.slides[2].visual).toEqual({ tipo: "checklist", itens: ["Qual peça está com defeito?", "Como você chegou a essa conclusão?", "Tem foto do problema?"] });
    expect(portao(c).map((x) => x.codigo)).not.toContain("slide-promete");
  });
  it("a checagem por IA lê os itens do visual (antes acusava 'nenhuma pergunta' com o checklist no slide)", () => {
    const p = comSlide({ titulo: "O que perguntar antes de aprovar", texto: "", visual: { tipo: "checklist", itens: ["Já checou o dreno?", "O orçamento vem por escrito?"] } });
    expect(textoDoPost(p)).toContain("Já checou o dreno?");
    expect(textoDoPost(p)).toContain("O orçamento vem por escrito?");
  });
  it("o pedido: sem lista numerada vale só para o fim da legenda; slide que promete itens entrega os itens", () => {
    const c = { viral: viral("v1", { salvar: "nenhum", compartilhar: "identidade" }), emprestado: false } as CandidatoOrigem;
    const texto = blocoDaOrigem(c, "post").join("\n");
    expect(texto).toMatch(/só o fim da legenda/);
    expect(texto).toMatch(/slide que promete .*entrega/i);
    expect(texto).toMatch(/por_que_este/);
  });
});

describe("1c. o motivo do casamento é insumo; o founder lê o porquê escrito com o post final", () => {
  it("a origem mostra só o número, sem o motivo de antes do post", async () => {
    const { origemDoPost } = await import("@/components/estudio/PorQueEste");
    const o = origemDoPost(post({ viral_origem: origem(true) }))!;
    expect(o.frase).toBe("Nasceu de um post real de um negócio parecido com o seu que teve 9,2x o normal do perfil.");
  });
});

// ---------- Roteiro refeito não reconta a história ----------

describe("roteiro refeito", () => {
  it("o pedido leva as histórias já contadas e as livres, e o Reels refeito vai sem o ângulo da história que bateu", () => {
    const c = { viral: viral("reel", { formato: "video" }), emprestado: false, angulo: "A clínica do Setor Marista entra como a conversa de bastidor." } as CandidatoOrigem;
    const pauta = [{ indice: 0, post_id: "p1", trilho: "founder", rede: "instagram", formato_preferido: "carrossel", memoria: [] }] as never;
    const t = pedidoDeRoteirosNovos(pauta, 1, ["Seu ar já parou?"], null, [c], { usadas: ["Clínica no Setor Marista com 5 aparelhos"], livres: [{ id: "m7", texto: "O cliente da padaria que trocou o filtro" }] });
    expect(t).toContain("Clínica no Setor Marista com 5 aparelhos");
    expect(t).toContain("m7");
    expect(t).not.toContain("entra como a conversa de bastidor");
  });

  it("historiasDaPauta: as contadas (por post, roteiro ou memoria_usada) e as livres", async () => {
    const { historiasDaPauta } = await import("@/lib/motor/historias-do-lote");
    const itens = [
      { id: "m1", texto: "Clínica do Setor Marista com cinco aparelhos chamava técnico quando quebrava, emergências caíram" },
      { id: "m2", texto: "Loja de tintas do Seu Valdeir recebeu a foto do filtro sujo e fechou contrato" },
      { id: "m3", texto: "Padaria trocou o filtro antes do verão e economizou energia elétrica" },
    ];
    const p = post({ memoria_usada: ["m2"] });
    const rot = { id: "v2", titulo: "A clínica", gancho: "Seu ar já parou?", cenas: [{ fala: "Clínica do Setor Marista com cinco aparelhos chamava técnico quando quebrava; as emergências caíram." }], chamada_final: "", legenda: "" } as never;
    const h = historiasDaPauta([p], [rot], itens);
    expect(h.usadas).toEqual(expect.arrayContaining([itens[0].texto, itens[1].texto]));
    expect(h.livres.map((x) => x.id)).toEqual(["m3"]);
  });
});
