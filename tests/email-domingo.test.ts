import { describe, expect, it } from "vitest";
import { diaDoPost, montarEmailDomingo, POSTS_NO_EMAIL, type EntradaEmailDomingo } from "@/lib/email/pauta-domingo";

const BASE = "https://vozel.ai";
const entrada = (x: Partial<EntradaEmailDomingo> = {}): EntradaEmailDomingo => ({
  nome: "Bruna Arantes",
  marca: "Método Claro",
  semana: "2026-10-05",
  posts: [
    { gancho: "Quanto mais forte a dor, mais rápido a pessoa decide", rede: "linkedin", dia: "2026-10-05", capaUrl: `${BASE}/capa/1.png` },
    { gancho: "Se eu tentasse resolver a saúde de todo mundo", rede: "instagram", dia: "2026-10-07", capaUrl: `${BASE}/capa/2.png` },
  ],
  linkRevisar: `${BASE}/app?url=metodo-claro.com&pauta=abc`,
  pergunta: { id: "p1", texto: "O que aconteceu de novo com o Método Claro esta semana?" },
  linkResponder: `${BASE}/app?url=metodo-claro.com&aba=memoria&pergunta=p1&gravar=1`,
  linkDescadastro: `${BASE}/descadastro?t=tok`,
  linkPreferencias: `${BASE}/app?url=metodo-claro.com&aba=memoria#pauta-domingo`,
  ...x,
});

describe("e-mail da pauta de domingo", () => {
  it("assunto chama pelo primeiro nome e diz quantos posts, sem artigo antes da marca", () => {
    const e = montarEmailDomingo(entrada());
    expect(e.assunto).toBe("Bruna, sua pauta da semana está pronta: 2 posts para Método Claro");
    expect(montarEmailDomingo(entrada({ nome: undefined, posts: entrada().posts.slice(0, 1) })).assunto).toBe("Sua pauta da semana está pronta: 1 post para Método Claro");
  });

  it("HTML e texto têm os posts, o Revisar e aprovar, a pergunta com Responder com um áudio e o descadastro", () => {
    const { html, texto, previa } = montarEmailDomingo(entrada());
    for (const saida of [html, texto]) {
      expect(saida).toContain("Quanto mais forte a dor");
      expect(saida).toContain("seg 05/10 · LinkedIn");
      expect(saida).toContain("qua 07/10 · Instagram");
      expect(saida).toContain("Revisar e aprovar");
      expect(saida).toContain("A pergunta da semana");
      expect(saida).toContain("Responder com um áudio");
      expect(saida).toContain("Parar de receber");
      expect(saida).toContain("Mudar o horário");
    }
    expect(html).toContain('href="https://vozel.ai/app?url=metodo-claro.com&amp;aba=memoria&amp;pergunta=p1&amp;gravar=1"');
    expect(html).toContain('href="https://vozel.ai/descadastro?t=tok"');
    expect(html).toContain('src="https://vozel.ai/capa/1.png"');
    expect(texto).toContain("Responder com um áudio: https://vozel.ai/app?url=metodo-claro.com&aba=memoria&pergunta=p1&gravar=1");
    expect(texto).toContain("Parar de receber: https://vozel.ai/descadastro?t=tok");
    expect(previa).toContain("O que aconteceu de novo");
    expect(html).toContain("semana de 5 de outubro");
  });

  it("Revisar e aprovar aparece logo depois da abertura (antes da lista) e de novo no fim", () => {
    const { html, texto } = montarEmailDomingo(entrada());
    for (const saida of [html, texto]) {
      const primeiro = saida.indexOf("Revisar e aprovar");
      expect(primeiro).toBeGreaterThan(saida.indexOf("Separamos"));
      expect(primeiro).toBeLessThan(saida.indexOf("Quanto mais forte a dor"));
      expect(saida.indexOf("Revisar e aprovar", primeiro + 1)).toBeGreaterThan(saida.indexOf("Se eu tentasse"));
    }
  });

  it("sem pergunta, o bloco some; com muitos posts, mostra os primeiros e diz quantos faltam", () => {
    const muitos = Array.from({ length: POSTS_NO_EMAIL + 2 }, (_, i) => ({ gancho: `Post ${i + 1}`, rede: "linkedin" as const, dia: "2026-10-06", capaUrl: `${BASE}/c${i}.png` }));
    const { html, texto } = montarEmailDomingo(entrada({ pergunta: null, posts: muitos }));
    expect(html).not.toContain("A pergunta da semana");
    expect(texto).not.toContain("Responder com um áudio");
    expect(html).toContain(`Post ${POSTS_NO_EMAIL}`);
    expect(html).not.toContain(`Post ${POSTS_NO_EMAIL + 1}<`);
    expect(texto).toContain("E mais 2 posts no painel.");
  });

  it("escapa o que vem do motor e do usuário; nada de grátis nem de travessão", () => {
    const { html, texto } = montarEmailDomingo(
      entrada({ marca: "A & B <Ltda>", posts: [{ gancho: '"Aspas" e <script>alert(1)</script>', rede: "x", dia: "2026-10-06", capaUrl: `${BASE}/c.png` }] }),
    );
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
    expect(html).toContain("A &amp; B &lt;Ltda&gt;");
    expect(texto).toContain('"Aspas" e <script>');
    for (const s of [html, texto]) expect(s).not.toMatch(/grátis|gratuit|free|—/i);
  });

  it("post sem capa entra com o quadro no lugar da imagem; o total conta todos os posts", () => {
    const posts = Array.from({ length: 8 }, (_, i) => ({ gancho: `Post ${i + 1}`, rede: "linkedin" as const, dia: "2026-10-06", capaUrl: i === 0 ? null : `${BASE}/c${i}.png` }));
    const { html, texto, assunto } = montarEmailDomingo(entrada({ posts }));
    expect(assunto).toContain("8 posts");
    expect(html).toContain("Post 1");
    expect(html).not.toContain('src="null"');
    expect(montarEmailDomingo(entrada({ posts, corMarca: "#ea1d63" })).html).toContain("background:#ea1d63");
    expect(montarEmailDomingo(entrada({ posts: [{ ...posts[0], capaUrl: "" }], corMarca: "url(x)" })).html).not.toContain("url(x)");
    expect(texto).toContain("E mais 2 posts no painel.");
  });

  it("data inválida não quebra", () => {
    expect(diaDoPost("qualquer")).toBe("");
    const { texto } = montarEmailDomingo(entrada({ semana: "x", posts: [{ gancho: "Oi", rede: "linkedin", dia: "x", capaUrl: `${BASE}/c.png` }] }));
    expect(texto).toContain("- LinkedIn: Oi");
    expect(texto).not.toContain("semana de");
  });
});
