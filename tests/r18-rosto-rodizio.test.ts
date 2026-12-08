// Rodada 18, Frente C (Lente): rodízio de expressão e pose nas capas do lote (src/lib/rosto/no-post.ts).
// Banca cega da R17: na grade do perfil o mesmo rosto, o mesmo sorriso e quase a mesma pose apareciam em capas seguidas.
// Regra por princípio: foto que ainda não apareceu no lote primeiro; entre as livres, a que não repete a expressão nem a pose
// das capas vizinhas na grade; o texto que pergunta ainda pede rosto sem sorriso aberto. Zero custo, sem chamada de IA.
import { describe, expect, it } from "vitest";
import type { MidiaGuardada } from "@/lib/midias/contrato";
import { atribuirRosto, novoEstadoDoLote, poolDoRosto, proximoRosto, type PostParaRosto } from "@/lib/rosto/no-post";

type Expressao = "sorriso" | "neutra" | "outra";
type Angulo = "frente" | "tres_quartos" | "perfil";

let n = 0;
/** Foto do founder com expressão, ângulo e tamanho do rosto lidos pela análise (h: altura do rosto na foto). */
function foto(o: { expressao?: Expressao; angulo?: Angulo; h?: number; ia?: boolean } = {}): MidiaGuardada {
  const id = `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;
  return {
    id, origem: o.ia ? "gerada_ia" : "upload", caminho: `midias/w/${id}.jpg`, url_origem: null, largura: 1200, altura: 1600, status: "analisada", erro: null,
    analise: {
      pessoas: "founder", quantas_pessoas: 1, ambiente: "", marca_visivel: false, clima: "", descricao: "d", rosto: { x: 0.3, y: 0.1, w: 0.3, h: o.h ?? 0.45 }, foco: { x: 0.5, y: 0.3 },
      serve_para: ["capa"], qualidade: 4, texto_na_imagem: null, ideia_de_post: "", ...(o.expressao ? { expressao: o.expressao } : {}), ...(o.angulo ? { angulo: o.angulo } : {}),
    } as never,
    marcacao: o.ia ? null : "founder", usada_em: 0, ultimo_uso: null, criado_em: "2026-10-07T00:00:00Z",
  } as MidiaGuardada;
}

const post = (p: Partial<PostParaRosto> = {}): PostParaRosto => ({ template: "capa-gancho", trilho: "founder", gancho: "Todo dono de empresa adia esta conversa", ...p });

describe("rodízio: capas seguidas não repetem expressão nem pose", () => {
  it("a segunda capa pega a foto que muda a expressão e a pose da primeira, em vez da próxima da fila", () => {
    const a = foto({ expressao: "sorriso", angulo: "frente" });
    const b = foto({ expressao: "sorriso", angulo: "frente" });
    const c = foto({ expressao: "neutra", angulo: "perfil" });
    const pool = poolDoRosto([a, b, c], { consentimentoIA: true });
    const estado = novoEstadoDoLote();
    const capas = [0, 1].map((k) => atribuirRosto(post(), k, "eu", pool, estado, { total: 1 }).capa);
    expect(capas).toEqual([a.id, c.id]);
  });

  it("vale a vizinha na grade, não a ordem em que as prévias chegam: o post 1 pode ser decidido antes do 0", () => {
    const a = foto({ expressao: "sorriso", angulo: "frente" });
    const b = foto({ expressao: "sorriso", angulo: "frente" });
    const c = foto({ expressao: "neutra", angulo: "perfil" });
    const pool = poolDoRosto([a, b, c], { consentimentoIA: true });
    const estado = novoEstadoDoLote();
    const um = atribuirRosto(post(), 1, "eu", pool, estado, { total: 1 }).capa;
    const zero = atribuirRosto(post(), 0, "eu", pool, estado, { total: 1 }).capa;
    expect(um).toBe(a.id);
    expect(zero).toBe(c.id);
  });

  it("com a mesma expressão, a pose decide: de perfil depois de frente", () => {
    const a = foto({ expressao: "sorriso", angulo: "frente" });
    const b = foto({ expressao: "sorriso", angulo: "frente" });
    const c = foto({ expressao: "sorriso", angulo: "perfil" });
    const pool = poolDoRosto([a, b, c], { consentimentoIA: true });
    const estado = novoEstadoDoLote();
    expect([0, 1].map((k) => atribuirRosto(post(), k, "eu", pool, estado, { total: 1 }).capa)).toEqual([a.id, c.id]);
  });

  it("a pose também muda com o plano: retrato de perto e meio corpo não são a mesma pose", () => {
    const a = foto({ expressao: "sorriso", angulo: "frente", h: 0.5 });
    const b = foto({ expressao: "neutra", angulo: "frente", h: 0.5 });
    const c = foto({ expressao: "neutra", angulo: "frente", h: 0.2 });
    const pool = poolDoRosto([a, b, c], { consentimentoIA: true });
    expect(pool.reais.map((f) => f.plano)).toEqual(["perto", "perto", "meio"]);
    const estado = novoEstadoDoLote();
    // a (sorriso, perto) abre; b repete só a pose, c repete nada de a em expressão e muda o plano: c vem antes de b
    expect([0, 1].map((k) => atribuirRosto(post(), k, "eu", pool, estado, { total: 1 }).capa)).toEqual([a.id, c.id]);
  });

  it("o plano de retrato começa em 35% da altura da foto: abaixo disso é meio corpo", () => {
    const quase = foto({ h: 0.34 });
    const retrato = foto({ h: 0.35 });
    const pool = poolDoRosto([quase, retrato], { consentimentoIA: true });
    expect(pool.reais.find((f) => f.id === quase.id)?.plano).toBe("meio");
    expect(pool.reais.find((f) => f.id === retrato.id)?.plano).toBe("perto");
  });

  it("nunca a mesma foto duas vezes enquanto houver outra, mesmo que a outra repita a expressão", () => {
    const a = foto({ expressao: "sorriso", angulo: "frente" });
    const b = foto({ expressao: "sorriso", angulo: "frente" });
    const pool = poolDoRosto([a, b], { consentimentoIA: true });
    const estado = novoEstadoDoLote();
    expect([0, 1].map((k) => atribuirRosto(post(), k, "eu", pool, estado, { total: 1 }).capa)).toEqual([a.id, b.id]);
  });

  it("acabadas as fotos, repete a menos usada e ainda escolhe a que muda a expressão da vizinha", () => {
    const a = foto({ expressao: "sorriso", angulo: "frente" });
    const b = foto({ expressao: "neutra", angulo: "perfil" });
    const pool = poolDoRosto([a, b], { consentimentoIA: true });
    const estado = novoEstadoDoLote();
    const capas = [0, 1, 2, 3].map((k) => atribuirRosto(post(), k, "eu", pool, estado, { total: 1 }).capa);
    // cada par seguido é diferente
    capas.slice(1).forEach((id, k) => expect(id).not.toBe(capas[k]));
  });

  it("a vizinha da linha de baixo e a da mesma linha duas casas adiante também contam, com peso menor que a ao lado", () => {
    const a = foto({ expressao: "sorriso", angulo: "frente" });
    const c = foto({ expressao: "sorriso", angulo: "frente" });
    const b = foto({ expressao: "neutra", angulo: "perfil" });
    const d = foto({ expressao: "outra", angulo: "tres_quartos" });
    const pool = poolDoRosto([a, c, b, d], { consentimentoIA: true });
    const estado = novoEstadoDoLote();
    // fila a, c, b, d. Posição 0 = a; posição 3 (embaixo de 0): c repete a, então vem b, que vinha depois na fila
    atribuirRosto(post(), 0, "eu", pool, estado, { total: 1 });
    const tres = atribuirRosto(post(), 3, "eu", pool, estado, { total: 1 }).capa;
    expect(tres).toBe(b.id);
  });

  it("foto sem leitura de expressão ou ângulo nunca conta como repetida: a ordem da fila segue", () => {
    const a = foto();
    const b = foto();
    const c = foto({ expressao: "neutra", angulo: "perfil" });
    const pool = poolDoRosto([a, b, c], { consentimentoIA: true });
    const estado = novoEstadoDoLote();
    expect([0, 1].map((k) => atribuirRosto(post(), k, "eu", pool, estado, { total: 1 }).capa)).toEqual([a.id, b.id]);
  });
});

describe("rodízio: o texto e a origem da foto", () => {
  it("texto que pergunta ainda pede a foto sem sorriso aberto, mesmo que a vizinha seja séria também", () => {
    const serioA = foto({ expressao: "neutra", angulo: "frente" });
    const serioB = foto({ expressao: "neutra", angulo: "frente" });
    const risada = foto({ expressao: "sorriso", angulo: "perfil" });
    const pool = poolDoRosto([serioA, serioB, risada], { consentimentoIA: true });
    const estado = novoEstadoDoLote();
    atribuirRosto(post(), 0, "eu", pool, estado, { total: 1 });
    const pergunta = atribuirRosto(post({ gancho: "Você sabe quanto custa adiar isso?" }), 1, "eu", pool, estado, { total: 1 }).capa;
    expect(pergunta).toBe(serioB.id);
  });

  it("sem pergunta, a foto séria ao lado de outra séria dá lugar à que muda", () => {
    const serioA = foto({ expressao: "neutra", angulo: "frente" });
    const serioB = foto({ expressao: "neutra", angulo: "frente" });
    const risada = foto({ expressao: "sorriso", angulo: "perfil" });
    const pool = poolDoRosto([serioA, serioB, risada], { consentimentoIA: true });
    const estado = novoEstadoDoLote();
    expect([0, 1].map((k) => atribuirRosto(post(), k, "eu", pool, estado, { total: 1 }).capa)).toEqual([serioA.id, risada.id]);
  });

  it("a real vem antes da de IA quando as duas dão a mesma variedade", () => {
    const abre = foto({ expressao: "sorriso", angulo: "frente" });
    const real = foto({ expressao: "neutra", angulo: "perfil" });
    const criada = foto({ expressao: "neutra", angulo: "perfil", ia: true });
    const pool = poolDoRosto([abre, criada, real], { consentimentoIA: true });
    const estado = novoEstadoDoLote();
    expect([0, 1].map((k) => atribuirRosto(post(), k, "eu", pool, estado, { total: 1 }).capa)).toEqual([abre.id, real.id]);
  });

  it("a de IA que muda a expressão ganha da real que repete: o feed não vira o mesmo sorriso", () => {
    const abre = foto({ expressao: "sorriso", angulo: "frente" });
    const realIgual = foto({ expressao: "sorriso", angulo: "frente" });
    const criada = foto({ expressao: "neutra", angulo: "perfil", ia: true });
    const pool = poolDoRosto([abre, realIgual, criada], { consentimentoIA: true });
    const estado = novoEstadoDoLote();
    expect([0, 1].map((k) => atribuirRosto(post(), k, "eu", pool, estado, { total: 1 }).capa)).toEqual([abre.id, criada.id]);
  });

  it("gancho de prova continua só com foto real, mesmo que a de IA desse mais variedade", () => {
    const abre = foto({ expressao: "sorriso", angulo: "frente" });
    const realIgual = foto({ expressao: "sorriso", angulo: "frente" });
    const criada = foto({ expressao: "neutra", angulo: "perfil", ia: true });
    const pool = poolDoRosto([abre, realIgual, criada], { consentimentoIA: true });
    const estado = novoEstadoDoLote();
    const prova = post({ gancho: "O resultado do cliente em 30 dias" });
    expect([0, 1].map((k) => atribuirRosto(prova, k, "eu", pool, estado, { total: 1 }).capa)).toEqual([abre.id, realIgual.id]);
  });
});

describe("rodízio: 'Trocar foto' e a chamada final", () => {
  it("'Trocar foto' prefere, entre as que nenhum post mostra, a que muda o que os outros posts já mostram", () => {
    const outroPost = foto({ expressao: "sorriso", angulo: "frente" });
    const igual = foto({ expressao: "sorriso", angulo: "frente" });
    const diferente = foto({ expressao: "neutra", angulo: "perfil" });
    const atual = foto({ expressao: "outra", angulo: "tres_quartos" });
    const pool = poolDoRosto([outroPost, igual, diferente, atual], { consentimentoIA: true });
    // a fila anda a partir da atual e dá a volta: outroPost, igual, diferente. O lote mostra outroPost.
    expect(proximoRosto(pool, false, [outroPost.id], atual.id)?.id).toBe(diferente.id);
  });

  it("a chamada final do post não repete a expressão nem a pose da própria capa quando há outra foto livre", () => {
    const abre = foto({ expressao: "sorriso", angulo: "frente" });
    const outra = foto({ expressao: "neutra", angulo: "tres_quartos" });
    const igual = foto({ expressao: "sorriso", angulo: "frente" });
    const pool = poolDoRosto([abre, outra, igual], { consentimentoIA: true });
    // a chamada final sai do fim da fila: sem o rodízio, seria a que repete a capa
    const a = atribuirRosto(post(), 0, "eu", pool, novoEstadoDoLote(), { total: 6 });
    expect(a.capa).toBe(abre.id);
    expect(a.fecho).toBe(outra.id);
  });
});
