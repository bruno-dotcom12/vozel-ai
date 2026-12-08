// Rodada 17, Frente C (Lente): o pool de fotos e a atribuição por lote (src/lib/rosto/no-post.ts).
import { describe, expect, it } from "vitest";
import type { MidiaGuardada } from "@/lib/midias/contrato";
import { atribuirRosto, poolDoRosto, proximoRosto, trocarRosto, type EstadoDoLote, type PostParaRosto } from "@/lib/rosto/no-post";

let n = 0;
/** Uma foto da biblioteca, por padrão do founder, de frente, grande e com rosto legível. */
function foto(extra: Partial<MidiaGuardada> & { rosto?: { x: number; y: number; w: number; h: number } | null; qualidade?: number; cena?: string; marca_outra?: string | null } = {}): MidiaGuardada {
  const { rosto = { x: 0.3, y: 0.1, w: 0.3, h: 0.25 }, qualidade = 4, cena, marca_outra, ...resto } = extra;
  const id = `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;
  return {
    id, origem: "upload", caminho: `midias/w/${id}.jpg`, url_origem: null, largura: 1200, altura: 1600, status: "analisada", erro: null,
    analise: { pessoas: "founder", quantas_pessoas: 1, ambiente: "", marca_visivel: false, clima: "", descricao: "d", rosto, foco: { x: 0.5, y: 0.3 }, serve_para: ["capa"], qualidade, texto_na_imagem: null, ideia_de_post: "", ...(cena ? { cena } : {}), ...(marca_outra !== undefined ? { marca_outra } : {}) } as never,
    marcacao: "founder", usada_em: 0, ultimo_uso: null, criado_em: "2026-10-06T00:00:00Z", ...resto,
  } as MidiaGuardada;
}
const real = (extra = {}) => foto(extra);
const ia = (extra = {}) => foto({ origem: "gerada_ia", marcacao: null, largura: 1024, altura: 1536, ...extra });

const post = (p: Partial<PostParaRosto> = {}): PostParaRosto => ({ template: "capa-gancho", trilho: "founder", gancho: "Todo dono de empresa adia esta conversa", ...p });
const lote = (): EstadoDoLote => ({ usos: new Map(), usosFecho: new Map() });

describe("poolDoRosto: que fotos servem de capa", () => {
  it("separa as reais das de IA, cada grupo da menos usada para a mais usada, depois a de mais qualidade", () => {
    const a = real({ usada_em: 2 });
    const b = real({ usada_em: 0, qualidade: 3 });
    const c = real({ usada_em: 0, qualidade: 5 });
    const x = ia({ usada_em: 1 });
    const p = poolDoRosto([a, b, c, x], { consentimentoIA: true });
    expect(p.reais.map((f) => f.id)).toEqual([c.id, b.id, a.id]);
    expect(p.ia.map((f) => f.id)).toEqual([x.id]);
    expect(p.ia[0]).toMatchObject({ gerada_ia: true });
  });

  it("foto de IA só com o consentimento ativo", () => {
    const p = poolDoRosto([real(), ia()], { consentimentoIA: false });
    expect(p.ia).toEqual([]);
    expect(p.reais).toHaveLength(1);
  });

  it("fica de fora: não usar, qualidade baixa, sem rosto, lazer e viagem, marca de outra empresa, foto de outra pessoa", () => {
    const fora = [
      real({ marcacao: "nao_usar" }),
      real({ qualidade: 2 }),
      real({ rosto: null }),
      real({ cena: "pessoal" }),
      real({ marca_outra: "Outra Marca" }),
      real({ marcacao: "equipe" }),
    ];
    const p = poolDoRosto([...fora, real()], { consentimentoIA: true });
    expect(p.reais).toHaveLength(1);
  });

  it("rosto pequeno demais no quadro não serve de capa e é contado como foto pequena", () => {
    const p = poolDoRosto([real({ rosto: { x: 0.4, y: 0.4, w: 0.05, h: 0.08 } })], { consentimentoIA: true });
    expect(p.reais).toEqual([]);
    expect(p.pequenas).toBe(1);
  });

  it("captura de tela que exigiria ampliar mais de 1,4 vez para a capa cheia não serve; o quadro 9:16 pede mais altura", () => {
    const captura = real({ largura: 492, altura: 960 });
    expect(poolDoRosto([captura], { consentimentoIA: true })).toMatchObject({ reais: [], pequenas: 1 });
    const media = real({ largura: 1080, altura: 1100 });
    expect(poolDoRosto([media], { consentimentoIA: true }).reais).toHaveLength(1);
    expect(poolDoRosto([media], { consentimentoIA: true, quadro: { w: 1080, h: 1920 } }).reais).toHaveLength(0);
  });
});

describe("atribuirRosto: uma foto por capa, sem repetir no lote", () => {
  it("lote de 6 com 3 reais e 2 de IA: as 4 capas com rosto (o freio tira a 3ª e a 6ª) usam fotos diferentes, reais antes da IA", () => {
    const [r1, r2, r3] = [real(), real(), real()];
    const [i1, i2] = [ia(), ia()];
    const pool = poolDoRosto([r1, r2, r3, i1, i2], { consentimentoIA: true });
    const estado = lote();
    const capas = Array.from({ length: 6 }, (_, k) => atribuirRosto(post(), k, "automatico", pool, estado, { total: 6 }).capa);
    expect(capas).toEqual([r1.id, r2.id, undefined, r3.id, i1.id, undefined]);
  });

  it("acabaram as reais: a IA aprovada vem antes de repetir uma real (pergunta 3)", () => {
    const r = real();
    const [i1, i2] = [ia(), ia()];
    const pool = poolDoRosto([r, i1, i2], { consentimentoIA: true });
    const estado = lote();
    const ids = [0, 1, 3].map((k) => atribuirRosto(post(), k, "automatico", pool, estado, { total: 6 }).capa);
    expect(ids).toEqual([r.id, i1.id, i2.id]);
  });

  it("quando tudo já foi usado, repete a menos usada do lote (e só então)", () => {
    const [r1, r2] = [real(), real()];
    const pool = poolDoRosto([r1, r2], { consentimentoIA: true });
    const estado = lote();
    const capas = [0, 1, 3, 4].map((k) => atribuirRosto(post(), k, "automatico", pool, estado, { total: 6 }).capa);
    expect(capas).toEqual([r1.id, r2.id, r1.id, r2.id]);
  });

  it("gancho de resultado: só foto real, mesmo havendo IA aprovada", () => {
    const r = real();
    const pool = poolDoRosto([r, ia(), ia()], { consentimentoIA: true });
    const estado = lote();
    const gancho = "O resultado do cliente depois de 30 dias";
    expect(atribuirRosto(post({ gancho }), 0, "automatico", pool, estado, { total: 6 }).capa).toBe(r.id);
    expect(atribuirRosto(post({ gancho }), 1, "automatico", pool, estado, { total: 6 }).capa).toBe(r.id);
  });

  it("caso, prova e bastidor, citação e post da empresa: nada é atribuído e nada é consumido do lote", () => {
    const pool = poolDoRosto([real()], { consentimentoIA: true });
    const estado = lote();
    const caso = atribuirRosto(post({ tipo_pauta: "caso" }), 0, "automatico", pool, estado, { total: 6 });
    expect([caso.capa, caso.fecho, caso.pedido]).toEqual([undefined, undefined, undefined]);
    expect(atribuirRosto(post({ template: "citacao" }), 0, "automatico", pool, estado, { total: 6 }).capa).toBeUndefined();
    expect(atribuirRosto(post({ trilho: "empresa" }), 0, "automatico", pool, estado, { total: 6 }).capa).toBeUndefined();
    expect(estado.usos.size).toBe(0);
  });

  it("sem nenhuma foto do founder: pedido 'sem_foto'; com fotos pequenas demais: 'foto_pequena'", () => {
    const vazio = poolDoRosto([], { consentimentoIA: true });
    const a = atribuirRosto(post(), 0, "automatico", vazio, lote(), { total: 6 });
    expect([a.capa, a.pedido]).toEqual([undefined, "sem_foto"]);
    const pequeno = poolDoRosto([real({ largura: 492, altura: 960 })], { consentimentoIA: true });
    const b = atribuirRosto(post(), 0, "automatico", pequeno, lote(), { total: 6 });
    expect([b.capa, b.pedido]).toEqual([undefined, "foto_pequena"]);
  });

  it("só foto de IA e o post exige foto real: pedido 'sem_foto' (peça uma de verdade)", () => {
    const pool = poolDoRosto([ia()], { consentimentoIA: true });
    const gancho = "O resultado do cliente depois de 30 dias";
    const a = atribuirRosto(post({ gancho }), 0, "automatico", pool, lote(), { total: 6 });
    expect([a.capa, a.pedido]).toEqual([undefined, "sem_foto"]);
  });

  it("o post que o freio deixa sem rosto na capa ainda leva a foto na última lâmina", () => {
    const [r1, r2] = [real(), real()];
    const pool = poolDoRosto([r1, r2], { consentimentoIA: true });
    const a = atribuirRosto(post(), 2, "automatico", pool, lote(), { total: 6 });
    expect(a.capa).toBeUndefined();
    expect(a.fecho).toBe(r2.id);
    expect(a.pedido).toBeUndefined();
  });
});

describe("atribuirRosto: a foto cheia na chamada final (decisão do Bruno, pergunta 2)", () => {
  it("a última lâmina leva uma foto diferente da capa do mesmo post", () => {
    const [r1, r2] = [real(), real()];
    const pool = poolDoRosto([r1, r2], { consentimentoIA: true });
    const a = atribuirRosto(post(), 0, "automatico", pool, lote(), { total: 6 });
    expect(a.capa).toBe(r1.id);
    expect(a.fecho).toBe(r2.id);
  });

  it("as chamadas finais saem do fim da fila, longe das capas do lote (8 fotos, 4 posts: nenhuma repete)", () => {
    const fotos = [real(), real(), real(), real(), ia(), ia(), ia(), ia()];
    const pool = poolDoRosto(fotos, { consentimentoIA: true });
    const estado = lote();
    const usadas: string[] = [];
    for (const k of [0, 1, 3, 4]) {
      const a = atribuirRosto(post(), k, "automatico", pool, estado, { total: 6 });
      usadas.push(a.capa!, a.fecho!);
    }
    expect(new Set(usadas).size).toBe(8);
    // A capa é a mais prioritária (a real primeiro); a chamada final fica com as últimas da fila.
    expect(usadas.filter((_, i) => i % 2 === 0)).toEqual(pool.reais.map((f) => f.id));
  });

  it("com uma foto só, a capa fica com ela e a chamada final fica sem foto (o mesmo retrato duas vezes não entra)", () => {
    const pool = poolDoRosto([real()], { consentimentoIA: true });
    const a = atribuirRosto(post(), 0, "automatico", pool, lote(), { total: 6 });
    expect(a.capa).toBeTruthy();
    expect(a.fecho).toBeUndefined();
  });

  it("carrossel de uma lâmina só não tem chamada final", () => {
    const pool = poolDoRosto([real(), real()], { consentimentoIA: true });
    expect(atribuirRosto(post(), 0, "automatico", pool, lote(), { total: 1 }).fecho).toBeUndefined();
  });

  it("a foto de IA na chamada final segue a mesma trava: só real em gancho de resultado", () => {
    const [r1, r2] = [real(), real()];
    const pool = poolDoRosto([r1, r2, ia()], { consentimentoIA: true });
    const a = atribuirRosto(post({ gancho: "O resultado do cliente depois de 30 dias" }), 0, "automatico", pool, lote(), { total: 6 });
    expect([a.capa, a.fecho].sort()).toEqual([r1.id, r2.id].sort());
  });
});

describe("proximoRosto: 'Trocar foto'", () => {
  it("devolve a próxima da sequência que nenhum outro post do lote mostra", () => {
    const [r1, r2, r3] = [real(), real(), real()];
    const pool = poolDoRosto([r1, r2, r3], { consentimentoIA: true });
    expect(proximoRosto(pool, false, [r1.id, r2.id], r1.id)?.id).toBe(r3.id);
  });

  it("todas em uso: a menos recente que não é a atual", () => {
    const [r1, r2] = [real(), real()];
    const pool = poolDoRosto([r1, r2], { consentimentoIA: true });
    expect(proximoRosto(pool, false, [r1.id, r2.id], r1.id)?.id).toBe(r2.id);
  });

  it("só real quando o post exige; sem outra foto, devolve null", () => {
    const r = real();
    const pool = poolDoRosto([r, ia()], { consentimentoIA: true });
    expect(proximoRosto(pool, true, [r.id], r.id)).toBeNull();
    expect(proximoRosto(pool, false, [r.id], r.id)?.gerada_ia).toBe(true);
  });
});

describe("atribuirRosto: post que já tem a foto do assunto na capa (semCapa)", () => {
  it("não gasta capa de rosto nem a foto, mas ainda leva a chamada final (diferente da foto do assunto)", () => {
    const [r1, r2] = [real(), real()];
    const pool = poolDoRosto([r1, r2], { consentimentoIA: true });
    const estado = lote();
    const a = atribuirRosto(post(), 0, "automatico", pool, estado, { total: 6, semCapa: true, excluirDoFecho: r1.id });
    expect(a.capa).toBeUndefined();
    expect(a.fecho).toBe(r2.id);
    expect(estado.usos.size).toBe(0);
    expect(atribuirRosto(post(), 1, "automatico", pool, estado, { total: 6 }).capa).toBe(r1.id);
  });
});

describe("trocarRosto: o botão 'Trocar foto' do cartão, com a biblioteca que o cliente tem", () => {
  it("devolve a próxima foto que nenhum outro post mostra, com o aviso de IA", () => {
    const [r1, r2] = [real(), real()];
    const x = ia();
    const t = trocarRosto({ post: post(), posicao: 0, pref: "automatico", midias: [r1, r2, x], consentimentoIA: true, usadosNoLote: [r1.id], atual: r1.id });
    expect(t).toEqual({ id: r2.id, gerada_ia: false });
    const depois = trocarRosto({ post: post(), posicao: 0, pref: "automatico", midias: [r1, r2, x], consentimentoIA: true, usadosNoLote: [r1.id, r2.id], atual: r2.id });
    expect(depois).toEqual({ id: x.id, gerada_ia: true });
  });

  it("gancho de resultado e conta sem consentimento: só as reais; sem outra foto, null", () => {
    const [r1, x] = [real(), ia()];
    const gancho = "O resultado do cliente depois de 30 dias";
    expect(trocarRosto({ post: post({ gancho }), posicao: 0, pref: "automatico", midias: [r1, x], consentimentoIA: true, usadosNoLote: [], atual: r1.id })).toBeNull();
    expect(trocarRosto({ post: post(), posicao: 0, pref: "automatico", midias: [r1, x], consentimentoIA: false, usadosNoLote: [], atual: r1.id })).toBeNull();
  });

  it("o freio não barra a troca: a pessoa escolheu o rosto naquele post", () => {
    const [r1, r2] = [real(), real()];
    expect(trocarRosto({ post: post(), posicao: 2, pref: "automatico", midias: [r1, r2], consentimentoIA: true, usadosNoLote: [], atual: r1.id })?.id).toBe(r2.id);
  });
});

describe("a chamada final com foto cheia: o título fica na metade de baixo, então a foto não pode ter o rosto até ali", () => {
  const closeUp = { x: 0.2, y: 0.08, w: 0.5, h: 0.5 };
  const meioCorpo = { x: 0.3, y: 0.08, w: 0.3, h: 0.3 };

  it("prefere a foto cujo rosto termina na metade de cima, mesmo que a de plano fechado venha antes na fila do fim", () => {
    const a = ia({ rosto: meioCorpo, qualidade: 5 });
    const b = ia({ rosto: meioCorpo, qualidade: 4 });
    const c = ia({ rosto: closeUp, qualidade: 3 });
    const pool = poolDoRosto([a, b, c], { consentimentoIA: true });
    const r = atribuirRosto(post(), 0, "automatico", pool, lote(), { total: 4 });
    expect(r.capa).toBe(a.id);
    expect(r.fecho).toBe(b.id);
  });

  it("se todas são de plano fechado, não fica sem chamada final: usa a do fim da fila", () => {
    const a = ia({ rosto: closeUp, qualidade: 5 });
    const b = ia({ rosto: closeUp, qualidade: 4 });
    const pool = poolDoRosto([a, b], { consentimentoIA: true });
    const r = atribuirRosto(post(), 0, "automatico", pool, lote(), { total: 4 });
    expect(r.capa).toBe(a.id);
    expect(r.fecho).toBe(b.id);
  });
});

describe("a expressão combina com o texto: pergunta ou dúvida pede rosto sem sorriso aberto", () => {
  const comExpressao = (expressao: "sorriso" | "neutra" | "outra", extra: Record<string, unknown> = {}) => {
    const m = real(extra);
    (m.analise as { expressao?: string }).expressao = expressao;
    return m;
  };

  it("capa que é uma pergunta: entre as fotos igualmente livres, a que não sorri vai na frente", () => {
    const a = comExpressao("sorriso", { qualidade: 5 });
    const b = comExpressao("neutra", { qualidade: 4 });
    const pool = poolDoRosto([a, b], { consentimentoIA: false });
    expect(atribuirRosto(post({ gancho: "Alguém está ouvindo?" }), 0, "automatico", pool, lote(), { total: 4 }).capa).toBe(b.id);
    // Sem pergunta, a ordem de sempre: a de mais qualidade.
    expect(atribuirRosto(post({ gancho: "Todo dono adia esta conversa" }), 0, "automatico", pool, lote(), { total: 4 }).capa).toBe(a.id);
  });

  it("só a foto que sorri: usa mesmo assim, sem ficar sem rosto", () => {
    const a = comExpressao("sorriso");
    const pool = poolDoRosto([a], { consentimentoIA: false });
    expect(atribuirRosto(post({ gancho: "Será que dá certo?" }), 0, "automatico", pool, lote(), { total: 1 }).capa).toBe(a.id);
  });

  it("a chamada final que pergunta também evita o sorriso aberto", () => {
    const capa = comExpressao("neutra", { qualidade: 5 });
    const sorri = comExpressao("sorriso", { qualidade: 4 });
    const serio = comExpressao("outra", { qualidade: 3 });
    const pool = poolDoRosto([capa, sorri, serio], { consentimentoIA: false });
    const p = post({ slides: [{ titulo: "Abertura", texto: "" }, { titulo: "Seu público vai mesmo usar mais um app?", texto: "" }] });
    const r = atribuirRosto(p, 0, "automatico", pool, lote(), { total: 2 });
    expect(r.capa).toBe(capa.id);
    expect(r.fecho).toBe(serio.id);
  });

  it("'Trocar foto' respeita a mesma preferência", () => {
    const a = comExpressao("sorriso");
    const b = comExpressao("neutra");
    const c = comExpressao("sorriso");
    const pool = poolDoRosto([a, b, c], { consentimentoIA: false });
    const f = proximoRosto(pool, false, [], undefined, { evitarSorriso: true });
    expect(f?.id).toBe(b.id);
  });
});
