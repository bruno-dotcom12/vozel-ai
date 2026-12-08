import { describe, expect, it } from "vitest";
import { VERSAO_FICHA, type FichaDeEscrita, type TextoDoCorpus } from "@/lib/acervo/contrato";
import { buscarReferencias, perfilDoPedido, pontuar, type Acervo, type PerfilDeEscrita } from "@/lib/acervo/referencias";

const LEGENDA_PT = "A gente torra o café toda semana porque o grão perde o cheiro rápido. Por isso cada pacote sai com a data, e você sente a diferença na primeira xícara.";

let n = 0;
function item(o: { t?: Partial<TextoDoCorpus>; f?: Partial<FichaDeEscrita> } = {}): { t: TextoDoCorpus; f: FichaDeEscrita } {
  const id = `p${++n}`;
  const t: TextoDoCorpus = {
    id, nicho: "alimentacao", usuario: `conta${n}`, formato: "carrossel", permalink: null, publicado_em: null, multiplo: 2, viral: true,
    curtidas: 500, comentarios: 20, visualizacoes: null, seguidores: 10_000, legenda: LEGENDA_PT, laminas: ["O café que você toma já perdeu o cheiro"], fonte_laminas: "dna", radar: null,
    ...o.t,
  };
  const f: FichaDeEscrita = {
    id, versao: VERSAO_FICHA, tipo_de_conta: "marca_produto", serve_de_referencia: true, motivo_referencia: "voz própria",
    gancho: "O café que você toma já perdeu o cheiro", gancho_de: "lamina", molde: "O [produto] que você [usa] já [perdeu algo]",
    provoca: ["contradicao", "voce"], pessoa: "nos", emocao: "desejo", objetivo: "desejo_produto", afirmacao: "Café fresco tem cheiro.",
    costura: { como: "explica com 'porque' e conclui com 'por isso'", conectivos: ["porque", "Por isso"], exemplos: [] },
    fecho: { tipo: "frase_de_efeito", texto: "" }, registro: { nivel: "informal", oralidade: "media", giria: false, pra: false, emoji: "nenhum" },
    tamanho: { palavras_legenda: 30, palavras_laminas: 8, laminas_com_texto: 1, frases: 3, palavras_por_frase: 12, paragrafos: 1 },
    legenda_x_arte: "legenda_aprofunda_arte", vicios: ["nenhum"], vicio_detalhe: "", descartados: [], modelo: "x", lido_em: "2026-10-04",
    ...o.f,
  };
  return { t, f };
}
const acervo = (xs: { t: TextoDoCorpus; f: FichaDeEscrita }[], perfis?: PerfilDeEscrita[]): Acervo => ({ textos: xs.map((x) => x.t), fichas: xs.map((x) => x.f), perfis });

const pedidoErva = { nicho: "alimentacao", objetivo: "desejo_produto" as const, formato: "carrossel" as const, tipo_de_conta: "marca_produto" as const, registro: "informal" as const };

describe("acervo: busca de referências", () => {
  it("nunca devolve notícia, vaga, texto fora de referência nem texto em inglês", () => {
    const xs = [
      item({ f: { tipo_de_conta: "midia_noticia" } }),
      item({ f: { tipo_de_conta: "vagas" } }),
      item({ f: { serve_de_referencia: false } }),
      item({ t: { legenda: "This is the coffee you drink and it already lost the smell, and you know why it is the case", laminas: ["The coffee you drink"] } }),
    ];
    for (const x of xs) expect(pontuar(x.f, x.t, pedidoErva)).toBeNull();
    expect(buscarReferencias(acervo(xs), pedidoErva).referencias).toEqual([]);
  });

  it("tipo de conta da empresa pesa mais que o nicho: marca de erva aprende com marca de consumo, não com plataforma", () => {
    const plataforma = item({ t: { nicho: "alimentacao" }, f: { tipo_de_conta: "plataforma_saas" } });
    const marcaOutroNicho = item({ t: { nicho: "pets" } });
    const r = buscarReferencias(acervo([plataforma, marcaOutroNicho]), pedidoErva);
    expect(r.referencias[0].id).toBe(marcaOutroNicho.t.id);
  });

  it("ordem: mesmo nicho e objetivo > objetivo e registro no grupo > só objetivo", () => {
    const soObjetivo = item({ t: { nicho: "saas-b2b" }, f: { registro: { nivel: "formal", oralidade: "baixa", giria: false, pra: false, emoji: "nenhum" } } });
    const grupo = item({ t: { nicho: "moda" } });
    const mesmo = item({ t: { nicho: "alimentacao" } });
    const r = buscarReferencias(acervo([soObjetivo, grupo, mesmo]), { ...pedidoErva, tipo_de_conta: null });
    expect(r.referencias.map((x) => x.id)).toEqual([mesmo.t.id, grupo.t.id, soObjetivo.t.id]);
    expect(r.referencias[0].casou).toContain("nicho+objetivo");
    expect(r.referencias[1].casou).toContain("objetivo+registro+grupo");
  });

  it("no máximo uma por conta, entre 3 e 5, e o bloco cabe no teto", () => {
    const longa = "Frase longa com bastante coisa pra dizer sobre o produto e o jeito de fazer. ".repeat(40);
    const xs = [item({ t: { usuario: "mesma" } }), item({ t: { usuario: "mesma" } }), ...Array.from({ length: 8 }, () => item({ t: { legenda: longa } }))];
    const r = buscarReferencias(acervo(xs), pedidoErva, { max: 9 });
    expect(r.referencias).toHaveLength(5);
    expect(new Set(r.referencias.map((x) => x.usuario)).size).toBe(5);
    expect(r.bloco.length).toBeLessThanOrEqual(2500);
    expect(buscarReferencias(acervo(xs), pedidoErva, { teto: 1200 }).bloco.length).toBeLessThanOrEqual(1200);
  });

  it("o bloco traz o texto humano e como ele funciona, com o vício que não se copia", () => {
    const x = item({ f: { vicios: ["comenta_palavra"], vicio_detalhe: "pede 'EU QUERO' nos comentários" } });
    const r = buscarReferencias(acervo([x]), pedidoErva);
    expect(r.bloco).toContain("O café que você toma já perdeu o cheiro");
    expect(r.bloco).toContain("Por isso cada pacote");
    expect(r.bloco).toContain("não copiar: pede 'EU QUERO'");
  });

  it("perfil: o do nicho, senão o do tipo de conta, senão o do objetivo", () => {
    const perfis: PerfilDeEscrita[] = [
      { chave: "desejo_produto", tipo: "objetivo", resumo: "o" },
      { chave: "marca_produto", tipo: "tipo_de_conta", resumo: "t" },
      { chave: "alimentacao", tipo: "nicho", resumo: "n" },
    ];
    expect(perfilDoPedido(perfis, pedidoErva)?.resumo).toBe("n");
    expect(perfilDoPedido(perfis, { ...pedidoErva, nicho: "pets" })?.resumo).toBe("t");
    expect(perfilDoPedido(perfis, { ...pedidoErva, nicho: "pets", tipo_de_conta: null })?.resumo).toBe("o");
    expect(perfilDoPedido([], pedidoErva)).toBeNull();
  });
});
