// Rodada 18 (Vitral; decisão do Bruno, opção A do item 5 das notas de arte): as imagens internas do post (no máximo 5, o teto
// de IMAGEM_INTERNAS_MAX) deixam de ir nas PRIMEIRAS lâminas e se espalham pelo post inteiro, para o post não ficar "só texto"
// depois da lâmina 4. Custo zero: o mesmo número de imagens. E a imagem só vai para a lâmina que a mostra (o checklist e o antes e
// depois desenham sem foto: gerar ali era pagar à toa). Sem IA: é só o plano.
import { describe, expect, it } from "vitest";
import { espalharInternas, planoSemDna } from "@/lib/imagem/dna";

type Slide = { titulo: string; texto: string; visual?: unknown; continua?: true };
const slide = (i: number, extra: Partial<Slide> = {}): Slide => ({ titulo: `Título ${i}`, texto: `Texto da lâmina ${i} com uma frase curta.`, ...extra });
const post = (slides: Slide[], extra: Record<string, unknown> = {}) =>
  ({ id: "p", gancho: "Gancho", slides, formato: "carrossel", rede_principal: "instagram", template: "capa-gancho", ...extra }) as unknown as Parameters<typeof planoSemDna>[0];
/** As lâminas internas (de 2 em diante) que o plano manda gerar. */
const geradas = (p: Parameters<typeof planoSemDna>[0], teto = 5, gente = {}) =>
  planoSemDna(p, gente, teto)!.itens.filter((x) => x.i > 0 && x.fonte === "gerar").map((x) => x.i);
const lisos = (n: number) => Array.from({ length: n }, (_, i) => slide(i));

describe("as imagens internas se espalham pelo post", () => {
  it("post de 9 lâminas com teto 5: as cinco ficam espalhadas, da segunda à penúltima (não nas cinco primeiras)", () => {
    expect(geradas(post(lisos(9)))).toEqual([1, 3, 4, 6, 7]);
  });

  it("nunca há um buraco maior que uma lâmina entre duas imagens, e a última imagem cai na segunda metade do post", () => {
    const g = geradas(post(lisos(12)));
    expect(g).toHaveLength(5);
    for (let k = 1; k < g.length; k++) expect(g[k] - g[k - 1]).toBeLessThanOrEqual(3);
    expect(g[g.length - 1]).toBeGreaterThanOrEqual(8);
    expect(g[0]).toBe(1);
  });

  it("o teto menor também espalha: 3 imagens num post de 9 caem no começo, no meio e no fim", () => {
    expect(geradas(post(lisos(9)), 3)).toEqual([1, 4, 7]);
  });

  it("cabendo tudo no teto, é o de sempre: toda lâmina do meio ganha a sua", () => {
    expect(geradas(post(lisos(5)))).toEqual([1, 2, 3]);
    expect(geradas(post(lisos(7)))).toEqual([1, 2, 3, 4, 5]);
  });

  it("teto 1 vai na primeira lâmina do meio; teto 0 desliga", () => {
    expect(geradas(post(lisos(9)), 1)).toEqual([1]);
    expect(geradas(post(lisos(9)), 0)).toEqual([]);
  });

  it("custo zero: nunca mais imagens que o teto, em qualquer tamanho de post e teto", () => {
    for (let n = 2; n <= 12; n++) for (let teto = 0; teto <= 9; teto++) expect(geradas(post(lisos(n)), teto).length, `${n} lâminas, teto ${teto}`).toBeLessThanOrEqual(Math.min(teto, n - 2 < 0 ? 0 : n - 2));
  });

  it("a capa e a chamada final seguem como estavam: a capa gera, a última não", () => {
    const itens = planoSemDna(post(lisos(9)), {}, 5)!.itens;
    expect(itens.find((x) => x.i === 0)?.fonte).toBe("gerar");
    expect(itens.find((x) => x.i === 8)?.fonte).not.toBe("gerar");
  });

  it("com o rosto de quem conta na chamada final, ela leva a foto dele e as internas seguem espalhadas", () => {
    const itens = planoSemDna(post(lisos(9)), { rostoDoPost: { fecho: { src: "midia:aaaaaaaa-aaaa-4aaa-8aaa-000000000001" } } as never }, 5)!.itens;
    expect(itens.find((x) => x.i === 8)?.fonte).toBe("founder");
    expect(itens.filter((x) => x.i > 0 && x.fonte === "gerar").map((x) => x.i)).toEqual([1, 3, 4, 6, 7]);
  });

  it("as lâminas que não levam imagem de IA não entram na conta: a continuação do divisor e a foto real do founder", () => {
    const slides = lisos(9);
    slides[2] = slide(2, { continua: true });
    slides[4] = slide(4, { visual: { tipo: "foto", midia_id: "m1" } });
    const g = geradas(post(slides));
    expect(g).not.toContain(2);
    expect(g).not.toContain(4);
    expect(g).toHaveLength(5);
  });

  it("só vai imagem para a lâmina que a desenha: o checklist e o antes e depois ficam de fora (pagar imagem que a arte ignora)", () => {
    const slides = lisos(9);
    slides[3] = slide(3, { visual: { tipo: "checklist", itens: ["a", "b", "c"] } });
    slides[5] = slide(5, { visual: { tipo: "comparacao", antes: "Antes: A", depois: "Depois: B" } });
    const g = geradas(post(slides));
    expect(g).not.toContain(3);
    expect(g).not.toContain(5);
    expect(g.length).toBeLessThanOrEqual(5);
    expect(g.length).toBeGreaterThanOrEqual(4);
  });

  it("com uma forma de foto atrás (frase sobre foto), toda lâmina mostra a foto: o checklist também entra", () => {
    const slides = lisos(9);
    slides[3] = slide(3, { visual: { tipo: "checklist", itens: ["a", "b", "c"] } });
    expect(geradas(post(slides, { forma: "frase_sobre_foto" }))).toContain(3);
  });

  it("post de prova (sem IA) segue sem imagem interna, como antes", () => {
    const p = post(lisos(9), { tipo_pauta: "prova" });
    expect(geradas(p)).toEqual([]);
    expect(planoSemDna(p, {}, 5)!.itens.filter((x) => x.i > 0).every((x) => x.fonte === "sem-foto")).toBe(true);
  });

  it("é determinístico: o mesmo post dá o mesmo plano", () => {
    expect(geradas(post(lisos(9)))).toEqual(geradas(post(lisos(9))));
  });
});

describe("espalharInternas: a escolha pura", () => {
  it("de ponta a ponta, a passos iguais, sem repetir", () => {
    expect(espalharInternas([1, 2, 3, 4, 5, 6, 7], 5)).toEqual([1, 3, 4, 6, 7]);
    expect(espalharInternas([1, 2, 3, 4, 5, 6], 5)).toEqual([1, 2, 4, 5, 6]);
    expect(espalharInternas([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 3)).toEqual([1, 6, 10]);
    for (let n = 2; n <= 20; n++) for (let t = 2; t < n; t++) expect(new Set(espalharInternas(Array.from({ length: n }, (_, i) => i + 1), t)).size, `${n}/${t}`).toBe(t);
  });
  it("as bordas e o vazio", () => {
    expect(espalharInternas([], 5)).toEqual([]);
    expect(espalharInternas([4, 6], 5)).toEqual([4, 6]);
    expect(espalharInternas([1, 2, 3], 0)).toEqual([]);
    expect(espalharInternas([1, 2, 3], 1)).toEqual([1]);
  });
});
