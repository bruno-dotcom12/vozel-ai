// Rodada 17, Frente C (Lente): o plano de imagens aplica o rosto de quem conta na capa e na chamada final
// (planejarImagens com DNA e planoSemDna). Decisões do Bruno: docs/rodada-17/decisoes-rosto-bruno.md.
import { describe, expect, it } from "vitest";
import { planejarImagens, planoSemDna, type ItemPlano, type PostDoPlano } from "@/lib/imagem/dna";
import type { DnaVisual, LaminaDna } from "@/lib/radar/dna-contrato";

const R1 = "midia:00000000-0000-4000-8000-000000000001";
const R2 = "midia:00000000-0000-4000-8000-000000000002";
const R3 = "midia:00000000-0000-4000-8000-000000000003";
const X = "midia:00000000-0000-4000-8000-000000000099";

// ---------- carrossel sem DNA ----------
const slides = [
  { titulo: "Todo dono adia esta conversa", texto: "E paga caro por isso" },
  { titulo: "Três óticas e uma suspeita", texto: "Ela achava que a maquininha cobrava demais" },
  { titulo: "O extrato contou outra história", texto: "Cada venda tinha a sua taxa" },
  { titulo: "Manda para quem tem maquininha", texto: "" },
];
const semDna = (extra: object = {}) => ({ id: "p", gancho: slides[0].titulo, slides, template: "capa-gancho", formato: "carrossel", rede_principal: "instagram", trilho: "founder", ...extra }) as never;
const por = (p: { itens: ItemPlano[] } | null, i: number) => p!.itens.find((x) => x.i === i);

describe("planoSemDna com o rosto de quem conta", () => {
  it("a capa é a foto do founder (sem gerar) e a chamada final leva outra foto cheia; o miolo segue com a cena", () => {
    const p = planoSemDna(semDna(), { rostoDoPost: { capa: { src: R1 }, fecho: { src: R2 } } })!;
    expect(por(p, 0)).toMatchObject({ fonte: "founder", src: R1 });
    expect(por(p, 3)).toMatchObject({ fonte: "founder", src: R2 });
    expect(p.itens.filter((x) => x.fonte === "gerar").map((x) => x.i)).toEqual([1, 2]);
    expect(p.estilo).toBe("foto_real");
  });

  it("foto de IA do founder conta como foto de IA no estilo do post", () => {
    const p = planoSemDna(semDna(), { rostoDoPost: { capa: { src: X, gerada_ia: true } } })!;
    expect(por(p, 0)).toMatchObject({ fonte: "founder", src: X });
    expect(p.estilo).toBe("foto_ia_realista");
  });

  it("só a chamada final (o freio tirou o rosto da capa): a capa segue com a cena", () => {
    const p = planoSemDna(semDna(), { rostoDoPost: { fecho: { src: R2 } } })!;
    expect(por(p, 0)).toMatchObject({ fonte: "gerar", gente: "generica" });
    expect(por(p, 3)).toMatchObject({ fonte: "founder", src: R2 });
  });

  it("sem foto que sirva ou com o rosto tirado do post: a capa sai com a cena sem rosto, nunca pessoa inventada; o miolo segue", () => {
    const p = planoSemDna(semDna(), { rostoDoPost: { semRosto: true } })!;
    expect(por(p, 0)).toMatchObject({ fonte: "gerar", gente: "sem-rosto" });
    expect(por(p, 1)).toMatchObject({ fonte: "gerar", gente: "generica" });
  });

  it("sem o campo novo, nada muda (posts antigos e visitante)", () => {
    const p = planoSemDna(semDna())!;
    expect(por(p, 0)).toMatchObject({ fonte: "gerar", gente: "generica" });
    expect(por(p, 3)).toBeUndefined();
  });

  it("a foto que o founder escolheu na lâmina e a continuação do divisor mandam mais que o rosto", () => {
    const comFoto = slides.map((s, i) => (i === 0 ? { ...s, visual: { tipo: "foto", midia_id: "00000000-0000-4000-8000-000000000009" } } : s));
    expect(por(planoSemDna(semDna({ slides: comFoto }), { rostoDoPost: { capa: { src: R1 } } }), 0)).toBeUndefined();
    const continua = slides.map((s, i) => (i === 3 ? { ...s, continua: true } : s));
    expect(por(planoSemDna(semDna({ slides: continua }), { rostoDoPost: { fecho: { src: R2 } } }), 3)).toBeUndefined();
  });

  it("post de prova ou bastidor não recebe rosto, mesmo que o pedido traga", () => {
    const p = planoSemDna(semDna({ tipo_pauta: "prova" }), { rostoDoPost: { capa: { src: R1 }, fecho: { src: R2 } } })!;
    expect(p.itens.some((x) => x.fonte === "founder" && x.src === R2)).toBe(false);
    expect(por(p, 0)).not.toMatchObject({ src: R1 });
  });
});

// ---------- carrossel com DNA ----------
function lamina(n: number, imagem: Partial<LaminaDna["imagem"]>, extra: Partial<LaminaDna> = {}): LaminaDna {
  return {
    n, papel: n === 1 ? "capa" : "miolo", composicao: "texto-sobre-foto",
    texto: { posicao: "base", alinhamento: "centro", tamanho_titulo: "grande", palavras_titulo: 8, palavras_corpo: 0, caixa_alta: false, grifo: "nenhum", onde_grifo: "" },
    imagem: { tipo: "produto", quem: "ninguem", enquadramento: "detalhe", ocupa: "cheia", descricao: "frasco sobre cajus, luz quente", ...imagem },
    proporcao: "mais-imagem", funcao: "mostra o produto", texto_visivel: "", ...extra,
  };
}
function dna(laminas: LaminaDna[]): DnaVisual {
  return {
    versao: 1, quadro: "4:5",
    identidade: { cores: { fundo: "#ffffff", texto: "#111111", destaque: "#ff6600", apoio: null }, tom_fundo: "foto", cores_fortes: 2, fonte_titulo: { estilo: "sans-grotesca", peso: "negrito" }, fonte_corpo: { estilo: "sans-grotesca", peso: "regular" }, textura: "foto" },
    moldura: { cabecalho: "nenhum", rodape: "nenhum", seta_deslize: false, numeracao: false, borda: "nenhuma" },
    motivo_recorrente: null, laminas, ritmo: "fotos cheias", exige: [],
  };
}
const capaFixa = { layout: "foto-cheia", posicao_texto: "base", tamanho_texto: "grande", caixa_alta: false, destaque: "nenhum", fundo: "foto", elementos: [], palavras: 8 };
const comDna = (laminas: LaminaDna[], extra: Partial<PostDoPlano> = {}): PostDoPlano => ({
  id: "p1", gancho: "Todo dono adia esta conversa", slides: laminas.map((_, k) => ({ titulo: `Lâmina ${k + 1}`, texto: `texto ${k + 1}` })),
  formato: "carrossel", rede_principal: "instagram", template: "capa-gancho", trilho: "founder",
  viral_origem: { id: "18006436280996532", nicho: "fotografia", capa: capaFixa, dna: dna(laminas) } as never, ...extra,
}) as never;

describe("planejarImagens com o rosto de quem conta", () => {
  it("a capa do viral sem gente (produto) vira a foto do founder, e a chamada final leva outra", () => {
    const ls = [lamina(1, { tipo: "produto" }), lamina(2, { tipo: "objeto" }), lamina(3, { tipo: "lugar" }, { papel: "fecho", composicao: "so-texto" })];
    const p = planejarImagens(comDna(ls), { rostoDoPost: { capa: { src: R1 }, fecho: { src: R2 } } })!;
    expect(por(p, 0)).toMatchObject({ fonte: "founder", src: R1 });
    expect(por(p, 2)).toMatchObject({ fonte: "founder", src: R2 });
    expect(por(p, 1)).toMatchObject({ fonte: "gerar" });
  });

  it("as lâminas do criador do viral usam as outras fotos, nunca a da capa nem a da chamada final", () => {
    const ls = [lamina(1, { tipo: "pessoa", quem: "criador" }), lamina(2, { tipo: "pessoa", quem: "criador" }), lamina(3, { tipo: "pessoa", quem: "criador" }, { papel: "fecho" })];
    const p = planejarImagens(comDna(ls), { fotosFounder: [{ src: R1 }, { src: R2 }, { src: R3 }], rostoDoPost: { capa: { src: R1 }, fecho: { src: R2 } } })!;
    expect(por(p, 0)).toMatchObject({ fonte: "founder", src: R1 });
    expect(por(p, 2)).toMatchObject({ fonte: "founder", src: R2 });
    expect(por(p, 1)).toMatchObject({ fonte: "founder", src: R3 });
  });

  it("sem foto que sirva: a capa de pessoa genérica do viral sai sem rosto, não com pessoa inventada", () => {
    const ls = [lamina(1, { tipo: "pessoa", quem: "pessoa-generica" }), lamina(2, { tipo: "objeto" })];
    expect(por(planejarImagens(comDna(ls)), 0)).toMatchObject({ fonte: "gerar", gente: "generica" });
    expect(por(planejarImagens(comDna(ls), { rostoDoPost: { semRosto: true } }), 0)).toMatchObject({ fonte: "gerar", gente: "sem-rosto" });
  });

  it("o rosto atribuído conta no estilo do post e a foto de IA fica marcada", () => {
    const ls = [lamina(1, { tipo: "produto" }), lamina(2, { tipo: "objeto" })];
    expect(planejarImagens(comDna(ls), { rostoDoPost: { capa: { src: X, gerada_ia: true } } })!.estilo).toBe("foto_ia_realista");
    expect(planejarImagens(comDna(ls), { rostoDoPost: { capa: { src: R1 } } })!.estilo).toBe("foto_real");
  });

  it("post de prova (DNA) ignora o rosto atribuído: a prova segue sem IA e sem rosto novo", () => {
    const ls = [lamina(1, { tipo: "produto" }), lamina(2, { tipo: "objeto" })];
    const p = planejarImagens(comDna(ls, { tipo_pauta: "prova" } as never), { rostoDoPost: { capa: { src: R1 }, fecho: { src: R2 } } })!;
    expect(p.itens.some((x) => x.fonte === "founder" && (x.src === R1 || x.src === R2) && x.motivo.startsWith("rosto de quem conta"))).toBe(false);
  });
});
