// Rodada 19, Onda 5 (Vitral, A3): a imagem única (template "citacao"). Contabilidade no B1: "o texto está pequeno; talvez uma foto no fundo e o texto
// um pouco maior". Dois defeitos de arte: o gancho (o título do slide) saía como CRÉDITO de 30 px, e a foto ficava numa faixa de 42% mesmo com a forma
// "frase sobre foto" e a composição "foto atrás" da identidade. Princípio geral: o título que não é nome de pessoa ou da marca é a manchete; com a
// forma ou a identidade de foto atrás, a foto ocupa o quadro.
import React, { type ReactElement, type ReactNode } from "react";
import { describe, expect, it } from "vitest";
import { caixasDeUmaImagem, citacaoDaImagem, geometria, ehCredito } from "@/lib/render/caixas";
import { gerarIdentidade } from "@/lib/render/identidade";
import { Arte, type ArteProps } from "@/lib/render/templates";
import { temaDaMarca, TAMANHOS } from "@/lib/render/tema";
import type { BrandProfile, PostGerado } from "@/lib/types";

const FOTO = "data:image/jpeg;base64,AA==";
const MANCHETE = "O fornecedor sumiu e a cobrança chegou sem aviso";
const FRASE = "A cobrança é o papel que diz quanto a empresa deve e até quando pode pagar.";

const paleta = { primaria: "#1f3a5f", secundaria: "#c9a227", destaque: "#f4f1ea", fundo: "#f7f6f2", texto: "#16130f", todas: [] };
const marcaBase = { nome: "Escritório Exemplo", dominio: "exemplo.com.br", url: "https://exemplo.com.br", logo: null, handles: { instagram: "@exemplo" }, paleta, fontes: { titulo: "Inter", corpo: "Inter", encontradas: [], sugeridas: true } };
const brandCom = (composicao: "foto_atras" | "foto_faixa") =>
  ({ ...marcaBase, identidade: { ...gerarIdentidade(marcaBase as never, "contabilidade"), composicao, alinhamento: "esquerda" as const } }) as unknown as BrandProfile;
const post = (titulo: string, extra: Partial<PostGerado> = {}): PostGerado =>
  ({ id: "p1", rede_principal: "instagram", formato: "imagem-unica", template: "citacao", gancho: MANCHETE, hashtags: [], padrao_inspirador: "", por_que: "", legendas: {}, slides: [{ titulo, texto: FRASE }], ...extra }) as unknown as PostGerado;
const props = (b: BrandProfile, p: PostGerado, foto: string | null): ArteProps => {
  const { w, h } = TAMANHOS.feed;
  return { post: p, template: "citacao", slide: 0, brand: b, tema: temaDaMarca(b), w, h, logo: null, foto };
};

type No = { el: ReactElement<Record<string, unknown>>; texto: string };
function arvore(no: ReactNode, out: No[] = []): string {
  if (Array.isArray(no)) return no.map((n) => arvore(n, out)).join("");
  if (typeof no === "string" || typeof no === "number") return String(no);
  if (!React.isValidElement(no)) return "";
  const el = no as ReactElement<Record<string, unknown>>;
  if (typeof el.type === "function") return arvore((el.type as (p: unknown) => ReactNode)(el.props), out);
  const marca = out.length;
  out.push({ el, texto: "" });
  const t = arvore(el.props.children as ReactNode, out);
  out[marca].texto = t;
  return t;
}
const nos = (p: ArteProps) => {
  const out: No[] = [];
  arvore(<Arte {...p} />, out);
  return out;
};
const estilo = (n: No) => (n.el.props.style ?? {}) as React.CSSProperties;
const px = (v: unknown) => (typeof v === "number" ? v : typeof v === "string" ? parseFloat(v) : 0);
const semEspaco = (t: string) => t.replace(/\s+/g, "");
const tamanhoDe = (p: ArteProps, t: string) => Math.max(0, ...nos(p).filter((n) => semEspaco(n.texto) === semEspaco(t) && px(estilo(n).fontSize) > 0).map((n) => px(estilo(n).fontSize)));
const imagens = (p: ArteProps) => nos(p).filter((n) => n.el.type === "img");
const u = TAMANHOS.feed.w / 1080;

describe("ehCredito: nome de pessoa ou da marca é crédito; frase é manchete", () => {
  it("nome de pessoa e nome da marca são crédito", () => {
    expect(ehCredito("Marina Costa", "Escritório Exemplo")).toBe(true);
    expect(ehCredito("Dona Cleide", "Escritório Exemplo")).toBe(true);
    expect(ehCredito("Escritório Exemplo", "Escritório Exemplo")).toBe(true);
  });
  it("uma frase não é crédito", () => {
    expect(ehCredito(MANCHETE, "Escritório Exemplo")).toBe(false);
    expect(ehCredito("Ela nunca voltou", "Escritório Exemplo")).toBe(false);
  });
});

// Prova do C1: a Forja passou a escrever a citação com o título como atribuição ("Dona de papelaria, Cambuí") e o texto como a frase do gancho. O desenho
// tratava toda atribuição com vírgula como manchete: "DONA DE PAPELARIA, CAMBUÍ" saía em 56 px e a frase em letra de apoio. Princípio geral: o campo que
// carrega o gancho é a manchete; o outro, quando é curto e não diz o gancho, é a atribuição.
describe("a atribuição não é manchete: o texto diz o gancho e o título não", () => {
  const GANCHO = "O boleto do imposto chega, e ninguém explica aquele valor";
  const ATRIBUICAO = "Dona de papelaria, Cambuí";
  const FRASE_DO_GANCHO = `${GANCHO}.`;

  it("atribuição com vírgula e papel (ofício, lugar) é crédito; a frase é a manchete", () => {
    expect(citacaoDaImagem({ titulo: ATRIBUICAO, texto: FRASE_DO_GANCHO }, GANCHO, "Escritório Exemplo")).toEqual({ manchete: null, credito: ATRIBUICAO, frase: FRASE_DO_GANCHO });
    const c = citacaoDaImagem({ titulo: "Raquel Drummond Quintela, fundadora do Conciliaí", texto: "A analista passou dois dias atrás de R$ 312, e ninguém tinha errado nada." }, "A analista passou dois dias atrás de R$ 312, e ninguém tinha errado nada", "Conciliaí");
    expect(c.manchete).toBeNull();
    expect(c.credito).toBe("Raquel Drummond Quintela, fundadora do Conciliaí");
  });

  it("o título que repete o gancho continua manchete (o B1: manchete no título, explicação no texto)", () => {
    const c = citacaoDaImagem({ titulo: "O contador sumiu e a carta da Receita chegou na oficina", texto: "A declaração é o papel que conta ao governo quanto a empresa faturou e pagou." }, "Contador sumiu e a Receita notificou o dono da oficina", "Escritório Exemplo");
    expect(c).toMatchObject({ manchete: "O contador sumiu e a carta da Receita chegou na oficina", credito: null });
  });

  it("um título que não diz o gancho, mas é uma frase longa, não vira crédito", () => {
    const c = citacaoDaImagem({ titulo: "Ninguém avisou que a conta chegava no fim do mês inteiro", texto: FRASE_DO_GANCHO }, GANCHO, "Escritório Exemplo");
    expect(c.manchete).not.toBeNull();
  });

  it("desenhado: a frase do gancho sai grande (60 px ou mais) e a atribuição bem menor; a medição mede só a frase", () => {
    const p = props(brandCom("foto_atras"), post(ATRIBUICAO, { gancho: GANCHO, slides: [{ titulo: ATRIBUICAO, texto: FRASE_DO_GANCHO }] } as never), FOTO);
    expect(tamanhoDe(p, FRASE_DO_GANCHO)).toBeGreaterThanOrEqual(60 * u);
    expect(tamanhoDe(p, ATRIBUICAO)).toBeLessThan(tamanhoDe(p, FRASE_DO_GANCHO) - 8 * u);
    const g = geometria(TAMANHOS.feed.w, TAMANHOS.feed.h);
    expect(caixasDeUmaImagem(g, { gancho: GANCHO, slides: [{ titulo: ATRIBUICAO, texto: FRASE_DO_GANCHO }] } as never, "citacao", true, "Escritório Exemplo").map((c) => c.campo)).toEqual(["texto"]);
  });
});

describe("imagem única com foto: a manchete é grande e a foto fica atrás", () => {
  it("o gancho sai como título grande (60 px ou mais), não como crédito de 30 px", () => {
    const p = props(brandCom("foto_atras"), post(MANCHETE), FOTO);
    expect(tamanhoDe(p, MANCHETE)).toBeGreaterThanOrEqual(60 * u);
  });

  it("composição 'foto atrás' da identidade: a foto cobre o quadro inteiro", () => {
    const { w, h } = TAMANHOS.feed;
    const fotos = imagens(props(brandCom("foto_atras"), post(MANCHETE), FOTO));
    expect(fotos.some((n) => px(estilo(n).width) >= w && px(estilo(n).height) >= h)).toBe(true);
  });

  it("a forma 'frase sobre foto' manda, mesmo com a identidade em faixa", () => {
    const { w, h } = TAMANHOS.feed;
    const fotos = imagens(props(brandCom("foto_faixa"), post(MANCHETE, { forma: "frase_sobre_foto" } as never), FOTO));
    expect(fotos.some((n) => px(estilo(n).width) >= w && px(estilo(n).height) >= h)).toBe(true);
  });

  it("identidade em faixa e sem forma: a foto continua na faixa de cima", () => {
    const { h } = TAMANHOS.feed;
    const fotos = imagens(props(brandCom("foto_faixa"), post(MANCHETE), FOTO));
    expect(fotos.length).toBeGreaterThan(0);
    expect(fotos.every((n) => px(estilo(n).height) < h)).toBe(true);
  });

  it("a frase de apoio também aparece, em letra de leitura (44 px ou mais quando cabe)", () => {
    const p = props(brandCom("foto_atras"), post(MANCHETE), FOTO);
    expect(tamanhoDe(p, FRASE)).toBeGreaterThanOrEqual(40 * u);
  });

  it("não tem contador de lâmina ('01 / 01'): é uma imagem só", () => {
    const todo = nos(props(brandCom("foto_atras"), post(MANCHETE), FOTO)).map((n) => n.texto).join(" ");
    expect(todo).not.toMatch(/\b0?1\s*\/\s*0?1\b/);
  });
});

describe("o título que é nome continua crédito", () => {
  it("com foto atrás: a frase é a grande e o nome entra pequeno", () => {
    const p = props(brandCom("foto_atras"), post("Marina Costa"), FOTO);
    expect(tamanhoDe(p, FRASE)).toBeGreaterThanOrEqual(56 * u);
    expect(tamanhoDe(p, "Marina Costa")).toBeLessThan(56 * u);
  });
});

describe("sem foto: a manchete também é grande, com a frase como apoio", () => {
  it("manchete 56 px ou mais e a frase menor que ela", () => {
    const p = props(brandCom("foto_atras"), post(MANCHETE), null);
    const m = tamanhoDe(p, MANCHETE);
    const f = tamanhoDe(p, FRASE);
    expect(m).toBeGreaterThanOrEqual(56 * u);
    expect(f).toBeGreaterThan(0);
    expect(f).toBeLessThan(m);
  });
});

describe("a medição segue o desenho", () => {
  it("com manchete, mede o título e o texto; com nome, mede só a frase", () => {
    const g = geometria(TAMANHOS.feed.w, TAMANHOS.feed.h);
    const comManchete = caixasDeUmaImagem(g, { gancho: MANCHETE, slides: [{ titulo: MANCHETE, texto: FRASE }] } as never, "citacao", true, "Escritório Exemplo");
    expect(comManchete.map((c) => c.campo)).toEqual(["titulo", "texto"]);
    const comNome = caixasDeUmaImagem(g, { gancho: MANCHETE, slides: [{ titulo: "Marina Costa", texto: FRASE }] } as never, "citacao", true, "Escritório Exemplo");
    expect(comNome.map((c) => c.campo)).toEqual(["texto"]);
  });
});

describe("dado de impacto com foto atrás", () => {
  const dado = (extra: Partial<PostGerado> = {}) => ({ ...post("R$ 312"), template: "dado-impacto", slides: [{ titulo: "R$ 312", texto: "foi o que a diferença custou em dois dias de trabalho" }], ...extra }) as PostGerado;
  const com = (b: BrandProfile, p: PostGerado, foto: string | null): ArteProps => ({ ...props(b, p, foto), template: "dado-impacto" });
  it("o número sai grande sobre a foto inteira (identidade de foto atrás)", () => {
    const { w, h } = TAMANHOS.feed;
    const p = com(brandCom("foto_atras"), dado(), FOTO);
    expect(tamanhoDe(p, "R$ 312")).toBeGreaterThanOrEqual(150 * u);
    expect(imagens(p).some((n) => px(estilo(n).width) >= w && px(estilo(n).height) >= h)).toBe(true);
  });
  it("identidade em faixa e sem forma: o desenho de antes (foto na faixa)", () => {
    const { h } = TAMANHOS.feed;
    const fotos = imagens(com(brandCom("foto_faixa"), dado(), FOTO));
    expect(fotos.length).toBeGreaterThan(0);
    expect(fotos.every((n) => px(estilo(n).height) < h)).toBe(true);
  });
});
