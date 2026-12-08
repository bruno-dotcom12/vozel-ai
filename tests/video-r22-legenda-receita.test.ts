// Rodada 22, banca 11: os 6 botões da legenda por contexto, veto das últimas 5 combinações e acento com contraste >= 4,5:1.
import { describe, expect, it } from "vitest";
import { ACENTOS_CORRIGIDOS, acentoLegivel, combinacao, contrasteDeCores, escolherReceita, TABELA, CONTEXTOS } from "@/lib/video/legenda-receita";

describe("acento legível sobre o escuro", () => {
  it("as três cores do vozel falham ou passam por pouco e ganham o tom da análise", () => {
    expect(acentoLegivel("#E4071C")).toMatchObject({ texto: "#FF4D5E", mudou: true });
    expect(acentoLegivel("#7C3AED")).toMatchObject({ texto: "#A78BFA", mudou: true });
    expect(contrasteDeCores("#E4071C", "#1A1A1A")).toBeLessThan(4.5);
    for (const c of ["#E4071C", "#7C3AED", "#E74B23"]) {
      const a = acentoLegivel(c);
      expect(contrasteDeCores(a.texto, "#1A1A1A")).toBeGreaterThanOrEqual(4.5);
      expect(contrasteDeCores(a.pilula.texto, a.pilula.fundo)).toBeGreaterThanOrEqual(4.5);
    }
    expect(acentoLegivel("#E74B23").texto).toBe("#FF7A30");
  });
  it("cor que já passa fica; cor desconhecida escura é clareada até passar", () => {
    expect(acentoLegivel("#FFD60A")).toMatchObject({ texto: "#FFD60A", mudou: false });
    const a = acentoLegivel("#1F3A93");
    expect(a.mudou).toBe(true);
    expect(contrasteDeCores(a.texto, "#1A1A1A")).toBeGreaterThanOrEqual(4.5);
    expect(Object.keys(ACENTOS_CORRIGIDOS)).toHaveLength(4);
  });
});

describe("escolherReceita", () => {
  it("só devolve o que o contexto permite", () => {
    for (const c of CONTEXTOS) {
      const { receita, contextoUsado } = escolherReceita(c, "pauta-1", []);
      expect(contextoUsado).toBe(c);
      expect(TABELA[c].posicoes).toContain(receita.posicao);
      expect(TABELA[c].entradas).toContain(receita.entrada);
      expect(TABELA[c].destaques).toContain(receita.destaque);
    }
  });
  it("determinística pela semente", () => {
    expect(escolherReceita("tutorial_tecnico", "x", [])).toEqual(escolherReceita("tutorial_tecnico", "x", []));
  });
  it("veta a combinação das últimas 5: o contexto com uma combinação só cai no vizinho (nunca a mesma legenda)", () => {
    const a = escolherReceita("entrevista_reflexao", "p", []);
    // todas as combinações do contexto vetadas (ele tem 2 posições possíveis)
    const todas = TABELA.entrevista_reflexao.posicoes.map((posicao) => combinacao({ posicao, escala: TABELA.entrevista_reflexao.escalas[0], entrada: TABELA.entrevista_reflexao.entradas[0], destaque: TABELA.entrevista_reflexao.destaques[0] }));
    const b = escolherReceita("entrevista_reflexao", "p", todas);
    expect(b.trocouDeContexto).toBe(true);
    expect(combinacao(b.receita)).not.toBe(combinacao(a.receita));
  });
  it("só as últimas 5 contam", () => {
    const a = escolherReceita("entrevista_reflexao", "p", []);
    const todas = TABELA.entrevista_reflexao.posicoes.map((posicao) => combinacao({ posicao, escala: TABELA.entrevista_reflexao.escalas[0], entrada: TABELA.entrevista_reflexao.entradas[0], destaque: TABELA.entrevista_reflexao.destaques[0] }));
    const antigas = [...todas, "x", "y", "z", "w", "v"]; // as duas vetadas ficaram para trás das últimas 5
    expect(escolherReceita("entrevista_reflexao", "p", antigas).trocouDeContexto).toBe(false);
    expect(a.receita).toBeTruthy();
  });
});
