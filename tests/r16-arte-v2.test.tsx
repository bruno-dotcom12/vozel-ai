// @vitest-environment jsdom
// Rodada 16, consertos da amostra v2 (Vitral; notas do Bruno em data/referencias-bruno/avaliacoes-amostra-r16-v2.json):
// 1. uma frase, uma fonte: o título que começa a frase que o texto termina vira uma frase só, num estilo só (a lâmina 3
//    da erva, "Por que a erva queima" / "a minha boca?");
// 2. piso de fonte com personalidade: a fonte da identidade da marca vale também na arte pelo DNA (pets e fitness saíram
//    na serifa de texto do par editorial, "simples demais"), e a identidade nunca escolhe fonte sem personalidade;
// 3. capa sempre com foto atrás do gancho (o imobiliário e a fintech saíram com a capa só de texto) e o fio de tweets
//    com imagem em todo tweet, o primeiro também.
// A prova é feita nos textos que o Bruno leu: os 7 posts da v2 (congelados em tests/__fixtures__/r16-arte-v2).
import React from "react";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { fraseInteira, laminaParaDesenho, tituloCortado, PALAVRAS_TITULO_INTEIRO } from "@/lib/render/caixas";
import { FONTES_SEM_PERSONALIDADE, fonteComPersonalidade } from "@/lib/render/familia";
import { FONTES_POR_TOM, gerarIdentidade } from "@/lib/render/identidade";
import { conteudoDaLamina, fontesDaPlanta, laminaDaCena, mapaDeLaminas, marcaDoBrand, parDaPeca, plantaDoPost, dnaDoPost, type PostDaPlanta } from "@/lib/render/planta";
import { planejarImagens } from "@/lib/imagem/dna";
import { BICHO_NATURAL_EN, danoNaCena, emocaoNoBicho, problemasDeCena, REGRAS_DA_CENA } from "@/lib/imagem/cena";
import { SISTEMA_CONFERIR, SISTEMA_CONFERIR_COM_GENTE } from "@/lib/imagem/conferir";
import { Arte, fotoDaCapa } from "@/lib/render/templates";
import { temaDaMarca } from "@/lib/render/tema";
import { NICHOS, type BrandProfile, type PostGerado } from "@/lib/types";

const PAUTAS = path.join(process.cwd(), "tests/__fixtures__/r16-arte-v2");
const ESCOLHIDOS = JSON.parse(readFileSync(path.join(process.cwd(), "tests/__fixtures__/r16-arte-v2/escolhidos.json"), "utf8")).escolhidos as { nicho: string; gancho: string; formato: string }[];
interface Pauta {
  analise: { brand: BrandProfile; posts: PostGerado[] };
}
const pauta = (nicho: string) => JSON.parse(readFileSync(path.join(PAUTAS, `${nicho}.json`), "utf8")) as Pauta;
/** Os 7 posts da v2 que o Bruno viu com arte (o roteiro fica de fora). */
const V2 = ESCOLHIDOS.filter((e) => e.formato !== "roteiro").map((e) => {
  const p = pauta(e.nicho);
  return { nicho: e.nicho, brand: p.analise.brand, post: p.analise.posts.find((x) => x.gancho === e.gancho)! };
});
const FOTO = "data:image/jpeg;base64,AAAA";

describe("uma frase, uma fonte (lâmina 3 da erva)", () => {
  it("a frase partida sobe para o título até o fim da primeira frase; o resto fica no texto", () => {
    const erva = { titulo: 'Ele escreveu: "Por que a erva queima', texto: 'a minha boca?" Todo mundo ama isso e ele achou horrível.' };
    expect(tituloCortado(erva.titulo, erva.texto)).toBe(true);
    expect(fraseInteira(erva)).toEqual({ titulo: 'Ele escreveu: "Por que a erva queima a minha boca?"', texto: "Todo mundo ama isso e ele achou horrível." });
    // A continuação em minúscula (a lâmina 4 da fitness) e o título que termina em vírgula.
    expect(fraseInteira({ titulo: "Eu parei com ela por 40 minutos", texto: "e ensinei só a levantar de uma cadeira, com controle." }).texto).toBe("");
    // Regra única com o motor (auditoria, M1): depois da vírgula, a frase continua em minúscula; com maiúscula é a
    // frase cortada sem sentido, que o motor barra e a arte deixa separada.
    expect(fraseInteira({ titulo: "Antes de achar o pão caro,", texto: "conte quanto vai pro lixo." }).titulo).toBe("Antes de achar o pão caro, conte quanto vai pro lixo.");
    expect(fraseInteira({ titulo: "Antes de achar o pão caro,", texto: "Conte quanto vai pro lixo." }).titulo).toBe("Antes de achar o pão caro,");
    // A quebra de linha fecha a frase (o texto da lista segue embaixo).
    expect(fraseInteira({ titulo: "Expliquei os 75 graus: bolhinhas no fundo", texto: "da chaleira, antes de ferver\nTire do fogo nesse ponto." })).toEqual({ titulo: "Expliquei os 75 graus: bolhinhas no fundo da chaleira, antes de ferver", texto: "Tire do fogo nesse ponto." });
  });

  it("frase inteira no título, rótulo com dois-pontos e o termo explicado (aposto) ficam como estão", () => {
    for (const s of [
      { titulo: "Penhora é dívida do dono.", texto: "se eu compro, posso herdar." },
      { titulo: "O que eu confiro:", texto: "Matrícula atualizada" },
      { titulo: "Esse preço é a multa de rescisão", texto: "o valor pago pra encerrar o contrato antes do fim." },
      { titulo: "Três meses depois ela comprou outro", texto: "Peça a matrícula atualizada." },
      { titulo: "", texto: "e seguiu." },
    ]) {
      expect(tituloCortado(s.titulo, s.texto), s.titulo).toBe(false);
      expect(fraseInteira(s)).toBe(s);
    }
  });

  it("a frase longa vai na letra do título; só o parágrafo vai inteiro para o texto (uma letra)", () => {
    // A frase de 19 palavras do pets da v2 fica no título (menor); só o parágrafo vai para o texto.
    expect(fraseInteira({ titulo: "No terceiro dia, o Thor, um labrador, mordeu de leve outro cachorro", texto: "e todo mundo queria tirar ele do grupo." }).texto).toBe("");
    const s = { titulo: "No terceiro dia, o Thor, um labrador de três anos que chegou à creche na segunda, mordeu de leve outro cachorro", texto: "e todo mundo que estava no pátio naquela hora queria tirar ele do grupo dos grandes." };
    const f = fraseInteira(s);
    expect(f.titulo).toBe("");
    expect(f.texto).toBe(`${s.titulo} ${s.texto}`);
    expect(f.texto.split(" ").length).toBeGreaterThan(PALAVRAS_TITULO_INTEIRO);
  });

  it("nos 7 posts da v2, nenhuma lâmina desenhada fica com a frase partida (sem DNA, pelo DNA e na capa)", () => {
    let cortadas = 0;
    for (const { post } of V2) {
      post.slides.forEach((s, i) => {
        if (tituloCortado(s.titulo, s.texto)) cortadas++;
        const d = laminaParaDesenho(s);
        expect(tituloCortado(d.titulo, d.texto), `${post.gancho} L${i + 1}`).toBe(false);
        const c = conteudoDaLamina(post as PostDaPlanta, i, "Marca");
        if (post.template === "capa-gancho") expect(tituloCortado(c.titulo, c.corpo), `planta ${post.gancho} L${i + 1}`).toBe(false);
      });
    }
    // A v2 tinha a frase partida em boa parte das lâminas (21 de 119 no lote; nos 7 escolhidos, mais de 10).
    expect(cortadas).toBeGreaterThan(10);
  });

  it("na arte, a frase da erva sai num bloco só: uma família e um tamanho", () => {
    const { brand, post } = V2.find((x) => x.nicho === "ecommerce-dtc")!;
    const html = renderToStaticMarkup(<Arte post={post} template={post.template} slide={2} brand={brand} tema={temaDaMarca(brand)} w={1080} h={1350} logo={null} foto={null} fotos={{}} />);
    const doc = new DOMParser().parseFromString(`<body>${html}</body>`, "text/html");
    const alvo = "Porqueaervaqueimaaminhaboca";
    const semEspaco = (e: Element) => (e.textContent ?? "").replace(/\s+/g, "");
    const todos = [...doc.body.querySelectorAll("div")].filter((e) => semEspaco(e).includes(alvo));
    // O menor bloco que tem a frase inteira: dentro dele, uma família e um tamanho de letra só.
    const bloco = todos.sort((a, b) => semEspaco(a).length - semEspaco(b).length)[0];
    expect(bloco).toBeTruthy();
    const estilos = [bloco, ...bloco.querySelectorAll("div")].map((e) => (e as HTMLElement).style);
    expect(new Set(estilos.map((s) => s.fontFamily).filter(Boolean)).size).toBe(1);
    expect(new Set(estilos.map((s) => s.fontSize).filter(Boolean)).size).toBe(1);
  });
});

describe("piso de fonte com personalidade", () => {
  it("a lista dos títulos sem personalidade tem a serifa de texto do pets e da fitness; os da alimentação e da advocacia passam", () => {
    for (const f of ["Newsreader", "Instrument Serif", "Source Serif 4", "Instrument Sans", "Inter"]) expect(fonteComPersonalidade(f), f).toBe(false);
    for (const f of ["Montserrat", "Archivo Black", "Oswald", "Bebas Neue", "DM Serif Display", "Fraunces", "Bricolage Grotesque"]) expect(fonteComPersonalidade(f), f).toBe(true);
    for (const lista of Object.values(FONTES_POR_TOM)) for (const f of lista) expect(FONTES_SEM_PERSONALIDADE.test(f), f).toBe(false);
  });

  it("a identidade gerada nunca cai num título sem personalidade, em nenhum nicho", () => {
    for (const { id } of NICHOS) {
      for (const dominio of ["a.com.br", "loja-b.com", "casa-c.com.br"]) {
        const brand = { nome: `Marca ${id}`, dominio, paleta: { primaria: "#1f4b3f", secundaria: "#f2b84b", destaque: "#e2553a" }, fontes: { titulo: "Inter" } };
        const f = gerarIdentidade(brand, id).fonte_titulo;
        expect(fonteComPersonalidade(f), `${id} ${dominio}: ${f}`).toBe(true);
      }
    }
  });

  it("pelo DNA, o título é a fonte da identidade da marca (pets: Montserrat, fitness: Oswald), nunca a serifa de texto", () => {
    for (const nicho of ["pets", "fitness"]) {
      const { brand, post } = V2.find((x) => x.nicho === nicho)!;
      const dna = dnaDoPost(post)!;
      expect(dna).toBeTruthy();
      const id = gerarIdentidade(brand, nicho);
      const marca = marcaDoBrand({ ...brand, identidade: id } as never, "instagram", false);
      expect(parDaPeca(dna, marca).origem).toBe("identidade");
      const f = fontesDaPlanta(dna, marca);
      expect(f.titulo.familia).toBe(id.fonte_titulo);
      expect(fonteComPersonalidade(f.titulo.familia)).toBe(true);
    }
  });

  it("pelo DNA, sem fonte própria nem identidade, o viral de serifa dá a serifa de display (nunca a Newsreader)", () => {
    const { brand, post } = V2.find((x) => x.nicho === "fitness")!;
    const marca = marcaDoBrand({ ...brand, identidade: null } as never, "instagram", false);
    expect(fontesDaPlanta(dnaDoPost(post)!, marca).titulo.familia).toBe("DM Serif Display");
    // A identidade antiga que gravou uma serifa de texto não vale: o título também vai para a de display.
    const antiga = marcaDoBrand({ ...brand, identidade: { fonte_titulo: "Instrument Serif" } } as never, "instagram", false);
    expect(fontesDaPlanta(dnaDoPost(post)!, antiga).titulo.familia).toBe("DM Serif Display");
  });

  it("nos 7 posts da v2, o título de cada um tem personalidade", () => {
    for (const { nicho, brand, post } of V2) {
      const id = gerarIdentidade(brand, nicho);
      const dna = dnaDoPost(post);
      const titulo = dna ? fontesDaPlanta(dna, marcaDoBrand({ ...brand, identidade: id } as never, "instagram", false)).titulo.familia : id.fonte_titulo;
      // O fio desenha os tweets na letra do app (a fonte de sistema dos prints); o título dele não aparece.
      if (dna && post.template === "print-x") continue;
      expect(fonteComPersonalidade(titulo), `${nicho}: ${titulo}`).toBe(true);
    }
  });
});

describe("capa sempre com foto atrás do gancho", () => {
  const { brand, post } = V2.find((x) => x.nicho === "imobiliario")!;
  const b = { ...brand, identidade: { ...gerarIdentidade(brand, "imobiliario"), composicao: "foto_faixa" } } as BrandProfile;
  const capa = (fotos: Record<string, string>, foto: string | null = null) =>
    renderToStaticMarkup(<Arte post={post} template="capa-gancho" slide={0} brand={b} tema={temaDaMarca(b)} w={1080} h={1350} logo={null} foto={foto} fotos={fotos} />);
  const fotoCheia = /width:1080px;height:1350px;object-fit:cover/;

  it("sem a foto da capa, a capa leva a foto da primeira lâmina do meio que tem foto (o imobiliário da v2)", () => {
    expect(fotoDaCapa({ post, template: "capa-gancho", slide: 0, foto: null, fotos: { "lamina:3": "c", "lamina:1": "a" } })).toBe("a");
    expect(fotoDaCapa({ post, template: "capa-gancho", slide: 0, foto: null, fotos: { "lamina:0": "z", "lamina:1": "a" } })).toBeNull();
    expect(fotoDaCapa({ post, template: "capa-gancho", slide: 1, foto: null, fotos: { "lamina:1": "a" } })).toBeNull();
    expect(capa({ "lamina:1": FOTO })).toMatch(fotoCheia);
    // Sem foto nenhuma no post, a capa tipográfica de sempre.
    expect(capa({})).not.toMatch(fotoCheia);
  });

  it("a capa com foto vai sempre atrás do gancho, também na identidade de foto na faixa", () => {
    expect(capa({}, FOTO)).toMatch(fotoCheia);
  });

  it("pelo DNA, a capa só de tipografia vira foto atrás do gancho quando há foto", () => {
    const { brand: bp, post: pp } = V2.find((x) => x.nicho === "pets")!;
    const dna = dnaDoPost(pp)!;
    const soTexto = { ...dna, laminas: dna.laminas.map((l, i) => (i === 0 ? { ...l, composicao: "so-texto" as const } : l)) };
    const marca = marcaDoBrand({ ...bp, identidade: gerarIdentidade(bp, "pets") } as never, "instagram", false);
    const comFoto = plantaDoPost(pp as PostDaPlanta, soTexto, marca, { temFoto: (i) => i === 0, medidasDaFoto: () => ({ w: 1600, h: 2000 }) });
    expect(comFoto.laminas[0].composicao).toBe("texto-sobre-foto");
    const semFoto = plantaDoPost(pp as PostDaPlanta, soTexto, marca, { temFoto: () => false });
    expect(semFoto.laminas[0].composicao).not.toBe("texto-sobre-foto");
  });

  it("o fio de tweets (a fintech da v2) pede imagem para todo tweet, o primeiro também, e o primeiro desenha a imagem", () => {
    const { brand: bf, post: pf } = V2.find((x) => x.nicho === "fintech")!;
    const plano = planejarImagens(pf as never)!;
    const gerar = plano.itens.filter((x) => x.fonte === "gerar").map((x) => x.i);
    expect(gerar[0]).toBe(0);
    // Uma por tweet, acima do teto das internas do carrossel (5 por padrão); o teto zero ainda desliga.
    expect(gerar).toEqual(pf.slides.map((_, i) => i));
    expect(planejarImagens(pf as never, {}, 0)!.itens.filter((x) => x.fonte === "gerar")).toEqual([]);
    const marca = marcaDoBrand({ ...bf, identidade: gerarIdentidade(bf, "fintech") } as never, "instagram", false);
    const planta = plantaDoPost(pf as PostDaPlanta, dnaDoPost(pf)!, marca, { temFoto: () => true });
    expect(planta.laminas[0].imagem?.chave).toBe("lamina:0");
  });
});

describe("opção A do Maestro (06/10): viral só tipográfico não tira a foto; a cena nunca pede o dano", () => {
  // O pets refeito pela Forja (congelado em pets-refeito.json): o viral tem a capa com foto e o fecho em print; o miolo
  // sairia todo em tipografia.
  const pa = pauta("pets-refeito").analise;
  const post = pa.posts[0];
  const dna = dnaDoPost(post)!;
  const marca = marcaDoBrand({ ...pa.brand, identidade: gerarIdentidade(pa.brand, "pets") } as never, "instagram", false);

  it("as lâminas da cena ganham foto no plano; lista, comparação e a chamada final ficam como estão", () => {
    const mapa = mapaDeLaminas(post.slides.length, dna.laminas);
    const daCena = mapa.map((l, i) => (laminaDaCena(post, i, l) ? i : -1)).filter((i) => i >= 0);
    expect(daCena.length).toBeGreaterThanOrEqual(2);
    for (const i of daCena) {
      expect(i > 0 && i < post.slides.length - 1).toBe(true);
      expect(["checklist", "comparacao", "numero", "passo"]).not.toContain(post.slides[i].visual?.tipo);
    }
    const gerar = planejarImagens(post)!.itens.filter((x) => x.fonte === "gerar").map((x) => x.i);
    expect(gerar[0]).toBe(0);
    expect(gerar).toEqual(expect.arrayContaining(daCena.slice(0, 4)));
  });

  it("com a foto, a planta desenha a lâmina da cena com o texto em cima e a foto embaixo; sem a foto, tipografia", () => {
    const com = plantaDoPost(post as PostDaPlanta, dna, marca, { temFoto: () => true, medidasDaFoto: () => ({ w: 1600, h: 2000 }) });
    const sem = plantaDoPost(post as PostDaPlanta, dna, marca, { temFoto: () => false });
    const daCena = mapaDeLaminas(post.slides.length, dna.laminas).map((l, i) => (laminaDaCena(post, i, l) ? i : -1)).filter((i) => i >= 0);
    for (const i of daCena) {
      expect(com.laminas[i].composicao).toBe("texto-topo-foto-base");
      expect(com.laminas[i].imagem?.chave).toBe(`lamina:${i}`);
      expect(sem.laminas[i].imagem).toBeNull();
    }
  });

  it("o fio, o post de prova e o carrossel sem DNA não mudam", () => {
    const { post: pf } = V2.find((x) => x.nicho === "fintech")!;
    const l = mapaDeLaminas(pf.slides.length, dnaDoPost(pf)!.laminas)[2];
    expect(laminaDaCena(pf, 2, l)).toBeNull();
  });

  it("a emoção fica em quem vive a situação, nunca pedida ao bicho (a capa do pets recusada 4 vezes)", () => {
    expect(emocaoNoBicho("a woman crouching to check a worried-looking dog at the gate")).toEqual(["worried-looking dog"]);
    expect(emocaoNoBicho("a labrador looking scared in the yard")).toEqual(["labrador looking scared"]);
    expect(emocaoNoBicho("a worried owner kneeling next to a calm dog")).toEqual([]);
    expect(emocaoNoBicho("a dog sniffing the grass")).toEqual([]);
    expect(problemasDeCena("a scared puppy alone at the gate").join(" ")).toMatch(/quem vive a situação/);
    expect(REGRAS_DA_CENA).toMatch(/nunca pedida ao bicho/);
    expect(BICHO_NATURAL_EN).toMatch(/never asked to show an emotion/);
    // A conferência não cobra do bicho a emoção que a cena não pede.
    for (const s of [SISTEMA_CONFERIR, SISTEMA_CONFERIR_COM_GENTE]) expect(s).toMatch(/o bicho, o objeto ou o lugar não precisa mostrá-la/);
  });

  it("a cena que pede o dano ou criança vai para a direção; a negada não conta", () => {
    expect(danoNaCena("A dog with a bitten ear and a scratch on the shoulder at the daycare gate")).toEqual(["bitten", "scratch on"]);
    expect(danoNaCena("A mother holding a baby in a bakery")).toEqual(["baby"]);
    expect(danoNaCena("A worried owner at the gate, no blood, no children")).toEqual([]);
    expect(danoNaCena("A scar-free wooden counter")).toEqual([]);
    expect(problemasDeCena("A labrador with blood on its fur in a daycare yard").join(" ")).toMatch(/emoção da situação/);
    expect(REGRAS_DA_CENA).toMatch(/ferimento, sangue, mordida/);
    // A conferência não recusa a foto por faltar o dano (a capa do pets foi recusada 4 vezes por isso).
    for (const s of [SISTEMA_CONFERIR, SISTEMA_CONFERIR_COM_GENTE]) expect(s).toMatch(/a falta do dano nunca é motivo/);
  });
});

it("as pautas da v2 estão no repositório (a prova usa os textos que o Bruno leu)", () => {
  expect(readdirSync(PAUTAS).length).toBeGreaterThanOrEqual(7);
  expect(V2).toHaveLength(7);
  expect(V2.every((x) => x.post)).toBe(true);
});
