// Rodada 15B (F): as regras do prompt do Bruno no portão, como princípio (nunca a frase de um caso).
import { describe, expect, it } from "vitest";
import type { PostGerado } from "@/lib/types";
import { frases, portao, tetosDoPost } from "@/lib/qualidade/portao";

const SLIDES_PADRAO = [
  { titulo: "Ele mordeu no terceiro dia", texto: "Hoje é o mascote da creche" },
  { titulo: "Todo mundo achou que era bravo", texto: "O Thor mordeu de leve outro cachorro\nA vontade era tirar ele do grupo." },
  { titulo: "Eu fiquei olhando", texto: "Ele só se estressava na brincadeira agitada, no calor." },
  { titulo: "Mande para quem precisa", texto: "Manda para o amigo que já ouviu que o cachorro dele é bravo." },
];
const post = (x: Partial<PostGerado> & { legenda?: string } = {}): PostGerado => {
  const { legenda, ...resto } = x;
  return {
    id: "p1", rede_principal: "instagram", formato: "carrossel", template: "capa-gancho",
    gancho: "Ele mordeu no terceiro dia\nHoje é o mascote da creche",
    slides: [
      { titulo: "Ele mordeu no terceiro dia", texto: "Hoje é o mascote da creche" },
      { titulo: "Todo mundo achou que era bravo", texto: "O Thor mordeu de leve outro cachorro\nA vontade era tirar ele do grupo." },
      { titulo: "Eu fiquei olhando", texto: "Ele só se estressava na brincadeira agitada, no calor." },
      { titulo: "Mande para quem precisa", texto: "Manda para o amigo que já ouviu que o cachorro dele é bravo." },
    ],
    legendas: { instagram: legenda ?? "Ele mordeu no terceiro dia. Hoje é o mascote da creche.\n\nManda para quem precisa." },
    hashtags: [], padrao_inspirador: "", por_que: "",
    ...resto,
    // A régua comum mede o gancho que aparece na capa: o gancho dado vira o título da capa.
    ...(resto.gancho && !resto.slides ? { slides: [{ titulo: resto.gancho, texto: "" }, ...SLIDES_PADRAO.slice(1)] } : {}),
  } as PostGerado;
};
const codigos = (p: PostGerado, ctx = {}) => portao(p, ctx).map((r) => r.codigo);

describe("teto do gancho (decisão do Bruno, opção B)", () => {
  it("gancho de capa e do estrategista: até 12 palavras e até 2 batidas", () => {
    expect(tetosDoPost({ estrategia_assunto: "x" })).toMatchObject({ gancho: 12, frases: 2 });
    expect(tetosDoPost({})).toMatchObject({ gancho: 12, frases: 2 });
    const longo = "A Solange tinha certeza de que perdia dinheiro na maquininha e nem sabia onde";
    expect(codigos(post({ gancho: longo, estrategia_assunto: "x" }))).toContain("gancho-longo");
  });

  it("print e fio: o primeiro tweet vai até 20 palavras", () => {
    const tweet = "Uma cliente ficou com raiva de mim no dia em que eu salvei o dinheiro dela";
    const print = post({ template: "print-x", gancho: tweet, slides: [{ titulo: "", texto: tweet }], estrategia_assunto: "x" });
    expect(codigos(print)).not.toContain("gancho-longo");
    const vinteEDuas = `${tweet} e ela nunca mais voltou a falar comigo desde`;
    expect(codigos({ ...print, gancho: vinteEDuas, slides: [{ titulo: "", texto: vinteEDuas }] })).toContain("gancho-longo");
  });

  it("a quebra de linha conta como fim de frase (batida)", () => {
    expect(frases("Ele mordeu no terceiro dia\nHoje é o mascote")).toBe(2);
    expect(frases("Um\nDois\nTrês")).toBe(3);
    expect(codigos(post({ gancho: "Ele mordeu\nNinguém esperava\nHoje é o mascote" }))).toContain("gancho-longo");
  });
});

describe("gancho sem palavra repetida e pergunta só curta", () => {
  it("palavra de conteúdo repetida no gancho reprova", () => {
    expect(codigos(post({ gancho: "Ela perdia dinheiro na maquininha\nE perdia sem saber" }))).toContain("gancho-repete-palavra");
    // Artigo, preposição e pronome não contam.
    expect(codigos(post())).not.toContain("gancho-repete-palavra");
  });

  it("pergunta longa no gancho reprova; curta passa", () => {
    expect(codigos(post({ gancho: "Você sabe quem na sua agência olhou o seu resultado essa semana?" }))).toContain("gancho-pergunta-longa");
    expect(codigos(post({ gancho: "Achou um apê barato direto com o dono?\nCalma antes do pix" }))).not.toContain("gancho-pergunta-longa");
  });
});

describe("a prova aparece numa lâmina", () => {
  it("número forte só na legenda reprova", () => {
    const p = post({ legenda: "Ele mordeu no terceiro dia.\n\nEm 2 meses as reclamações caíram 80% e o Wagner economizou R$ 1.200." });
    expect(codigos(p)).toContain("prova-so-na-legenda");
  });

  it("número que também está numa lâmina passa; legenda sem número passa", () => {
    const comLamina = post({ legenda: "Caiu 80% em dois meses." });
    comLamina.slides[2] = { titulo: "As reclamações caíram 80%", texto: "Em dois meses, o condomínio ficou em silêncio." };
    expect(codigos(comLamina)).not.toContain("prova-so-na-legenda");
    expect(codigos(post())).not.toContain("prova-so-na-legenda");
  });
});

describe("a lâmina do meio não repete em lista o que a anterior disse", () => {
  it("lista que repete a lâmina anterior reprova", () => {
    const p = post();
    p.slides = [
      p.slides[0],
      { titulo: "O que mudou", texto: "Colocamos o Thor num grupo menor, com pausa antes do meio-dia e água gelada." },
      { titulo: "Resumindo", texto: "", visual: { tipo: "checklist", itens: ["Grupo menor", "Pausa antes do meio-dia", "Água gelada"] } },
      p.slides[3],
    ];
    expect(codigos(p)).toContain("lista-repete-lamina");
  });

  it("lista com coisa nova passa", () => {
    const p = post();
    p.slides = [
      p.slides[0],
      { titulo: "O que mudou", texto: "Colocamos o Thor num grupo menor." },
      { titulo: "Os sinais de estresse", texto: "", visual: { tipo: "checklist", itens: ["Orelha para trás", "Rabo baixo", "Lambida no focinho"] } },
      p.slides[3],
    ];
    expect(codigos(p)).not.toContain("lista-repete-lamina");
  });
});

describe("regionalismo só configurado", () => {
  const gaucho = post({ legenda: "Toda segunda três pacotes decidem o teu mate. Bah, que mate.\n\nManda para quem mora no Sul." });

  it("sem regionalismo na marca, 'teu' e 'bah' reprovam", () => {
    expect(codigos(gaucho, { regionalismo: null })).toContain("regionalismo");
  });

  it("com regionalismo configurado passa, salvo quando a chamada fala com gente de fora da região", () => {
    expect(codigos(gaucho, { regionalismo: "gaúcho" })).not.toContain("regionalismo");
    const deFora = post({ legenda: "Toda segunda três pacotes decidem o teu mate.\n\nManda para quem procura erva boa fora do Sul." });
    expect(codigos(deFora, { regionalismo: "gaúcho" })).toContain("regionalismo");
  });

  it("sem a informação (undefined), a regra não roda", () => {
    expect(codigos(gaucho)).not.toContain("regionalismo");
  });
});

describe("Onda 3: regionalismo sem falso positivo", () => {
  it("'pia' de cozinha não é regional; 'piá' é", () => {
    const pia = post({ legenda: "A louça ficou na pia da cozinha.\n\nManda para quem precisa." });
    expect(portao(pia, { regionalismo: null }).map((r) => r.codigo)).not.toContain("regionalismo");
    const pia2 = post({ legenda: "O piá ficou em casa.\n\nManda para quem precisa." });
    expect(portao(pia2, { regionalismo: null }).map((r) => r.codigo)).toContain("regionalismo");
  });
});

describe("Último conserto: o portão na régua comum (qualidade/medidas.ts)", () => {
  const cod = (p: PostGerado, ctx = {}) => portao(p, ctx).map((r) => r.codigo);

  it("gancho-longo mede o que aparece na capa (título, mais o subtítulo quando é a 2ª batida)", () => {
    // O campo gancho é longo, mas a capa mostra só o título curto: passa.
    const capaCurta = post({ gancho: "Ele mordeu no terceiro dia e todo mundo achou que ele era bravo demais", slides: [{ titulo: "Ele mordeu no terceiro dia", texto: "" }, ...post().slides.slice(1)] });
    expect(cod(capaCurta)).not.toContain("gancho-longo");
    // Título e subtítulo formam o gancho de 3 batidas: reprova.
    const tresBatidas = post({ gancho: "Ele mordeu\nNinguém esperava\nHoje é o mascote", slides: [{ titulo: "Ele mordeu\nNinguém esperava", texto: "Hoje é o mascote" }, ...post().slides.slice(1)] });
    expect(cod(tresBatidas)).toContain("gancho-longo");
  });

  it("gancho-repete-palavra usa a lista comum de palavras vazias (verbo de apoio e número não contam)", () => {
    const comTem = post({ gancho: "Tem cliente que tem medo\nDo boleto", slides: [{ titulo: "Tem cliente que tem medo", texto: "Do boleto" }, ...post().slides.slice(1)] });
    expect(cod(comTem)).not.toContain("gancho-repete-palavra");
    const repete = post({ gancho: "Ela perdia dinheiro\nE perdia sem saber", slides: [{ titulo: "Ela perdia dinheiro", texto: "E perdia sem saber" }, ...post().slides.slice(1)] });
    expect(cod(repete)).toContain("gancho-repete-palavra");
  });

  it("prova-so-na-legenda vale também no post de uma lâmina", () => {
    const unico = post({ formato: "imagem-unica", template: "citacao", slides: [{ titulo: "Ele mordeu no terceiro dia", texto: "" }], legenda: "Em 2 meses as reclamações caíram 80%." });
    expect(cod(unico)).toContain("prova-so-na-legenda");
  });

  it("gancho sem nada concreto nas 7 primeiras palavras reprova; com número, nome, lugar ou objeto, passa", () => {
    // Uma batida só: com duas, medidas.temConcretoNoInicio toma a maiúscula da 2ª linha por nome (avisado à Prisma).
    const abstrato = post({ gancho: "O que realmente importa quase ninguém percebe", slides: [{ titulo: "O que realmente importa quase ninguém percebe", texto: "" }, ...post().slides.slice(1)] });
    expect(cod(abstrato)).toContain("gancho-abstrato");
    expect(cod(post())).not.toContain("gancho-abstrato");
    const comLugar = post({ gancho: "Achou um apê barato direto com o dono?\nCalma antes do pix", slides: [{ titulo: "Achou um apê barato direto com o dono?", texto: "Calma antes do pix" }, ...post().slides.slice(1)] });
    expect(cod(comLugar)).not.toContain("gancho-abstrato");
  });
});
