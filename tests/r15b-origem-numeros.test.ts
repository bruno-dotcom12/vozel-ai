import { describe, expect, it } from "vitest";
import type { BrandProfile, PostGerado } from "@/lib/types";
import type { Preferencias } from "@/lib/motor/contrato";
import { comOrigemDosNumeros, fontesRotuladas, origemDosNumeros, textosDasFontes, type FonteRotulada } from "@/lib/motor/checar-numeros";

const fontes: FonteRotulada[] = [
  { fonte: "site", texto: "A Casa Certa confere a matrícula de cada imóvel. Desde 2022 atendemos 140 famílias em Porto Alegre." },
  { fonte: "respostas", texto: "A faixa de comissão subiu de R$ 280 mil para R$ 340 mil no ano passado. Gasto quatro horas por semana conferindo papel." },
  { fonte: "memoria", texto: "14% dos alunos não pagavam a mensalidade em dia; metade deles era da turma da noite." },
];

describe("origem de cada número do post", () => {
  it("número que está na fonte leva a fonte e o trecho", () => {
    const [o] = origemDosNumeros(["Já são 140 famílias atendidas"], fontes);
    expect(o).toMatchObject({ numero: "140", fonte: "site" });
    expect(o.trecho).toContain("140 famílias");
    expect(o.trecho.length).toBeLessThanOrEqual(160);
    expect(o.conta).toBeUndefined();
  });

  it("porcentagem, R$ e número por extenso na fonte", () => {
    const o = origemDosNumeros(["14% não pagavam", "A comissão chegou a R$ 340 mil", "Eu gastava 4 horas por semana"], fontes);
    expect(o.map((x) => [x.numero, x.fonte])).toEqual([["14%", "memoria"], ["R$ 340 mil", "respostas"], ["4 horas", "respostas"]]);
    expect(o[2].trecho).toContain("quatro horas");
  });

  it("diferença, soma e porcentagem de dois números próximos da mesma fonte levam a conta", () => {
    const o = origemDosNumeros(["Foram R$ 60 mil a mais", "Somando, R$ 620 mil", "A faixa cresceu 21%"], fontes);
    expect(o.map((x) => [x.numero, x.fonte, x.conta])).toEqual([
      ["R$ 60 mil", "respostas", "diferenca"],
      ["R$ 620 mil", "respostas", "soma"],
      ["21%", "respostas", "porcentagem"],
    ]);
    expect(o[0].trecho).toContain("R$ 280 mil para R$ 340 mil");
  });

  it("quantidade por extenso (metade) também tem origem", () => {
    const o = origemDosNumeros(["Metade era da turma da noite"], fontes);
    expect(o).toEqual([expect.objectContaining({ numero: "Metade", fonte: "memoria" })]);
  });

  it("número que não está em fonte nenhuma fica sem origem; o mesmo número repetido entra uma vez", () => {
    const o = origemDosNumeros(["São 3.847 clientes", "140 famílias, 140 histórias"], fontes);
    expect(o.map((x) => x.numero)).toEqual(["140"]);
  });

  it("grava origem_numeros no post com o que ficou no texto visível", () => {
    const post = {
      id: "p1", formato: "carrossel", rede_principal: "instagram",
      gancho: "14% dos alunos não pagavam",
      slides: [{ titulo: "14% dos alunos não pagavam", texto: "" }, { titulo: "A virada", texto: "Em 2022 eram 140 famílias.", visual: { tipo: "numero", destaque: "R$ 340 mil" } }],
      legendas: { instagram: "Gasto 4 horas por semana nisso." },
    } as unknown as PostGerado;
    const r = comOrigemDosNumeros(post, fontes);
    expect(r.origem_numeros?.map((o) => o.numero)).toEqual(["14%", "2022", "140", "R$ 340 mil", "4 horas"]);
    // Sem número: o campo sai vazio, nunca ausente (o avaliador sabe que a checagem rodou).
    expect(comOrigemDosNumeros({ ...post, gancho: "Sem número", slides: [], legendas: { instagram: "" } } as unknown as PostGerado, fontes).origem_numeros).toEqual([]);
  });
});

describe("fontes rotuladas", () => {
  it("cobrem os mesmos textos de textosDasFontes, cada um com a fonte", () => {
    const brand = {
      nome: "Casa Certa", title: "Casa Certa", description: "Imóveis", og: { description: "og" }, headings: { h1: ["h1"], h2: ["h2"] }, paragrafos: ["p1"], provas: ["prova"],
      instagram: { bio: "bio", posts: [{ legenda: "legenda" }] },
    } as unknown as BrandProfile;
    const pref = {
      conhecimento_founder: { historia: "x" }, founder: { transcricao_audio: "audio" }, brand_book_texto: "livro", objetivo_livre: "obj", publico_alvo: "pub",
      noticias: [{ titulo: "n" }], pesquisa_mercado: { a: 1 }, contexto_empresa: { b: 2 },
    } as unknown as Preferencias;
    const rot = fontesRotuladas(brand, pref);
    expect(rot.map((f) => f.texto)).toEqual(textosDasFontes(brand, pref));
    const de = (t: string) => rot.find((f) => f.texto === t)?.fonte;
    expect([de("bio"), de("p1"), de("audio"), de("livro"), JSON.stringify([{ titulo: "n" }])].slice(0, 4)).toEqual(["conta_instagram", "site", "respostas", "materiais"]);
    expect(de(JSON.stringify([{ titulo: "n" }]))).toBe("noticias");
    expect(de(JSON.stringify({ a: 1 }))).toBe("pesquisa");
  });
});
