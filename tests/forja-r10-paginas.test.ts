// Rodada 10 (Forja, C1): a leitura do site passa da home para a home em português e 2 a 3 páginas internas, e lê o
// Instagram público da marca quando há @. Caso: apple.com era lida só pela home, em inglês.
import { afterEach, describe, expect, it, vi } from "vitest";
import { extractFromHtml } from "@/lib/brand/html";
import { escolherPaginas, lerPaginasInternas, versaoEmPortugues } from "@/lib/brand/paginas";
import type { PerfilInstagram } from "@/lib/types";

const HOME_EN = `<html lang="en-US"><head><title>Apple</title>
<link rel="alternate" hreflang="en-US" href="https://www.apple.com/" />
<link rel="alternate" hreflang="pt-BR" href="https://www.apple.com/br/" />
<link rel="alternate" hreflang="pt-PT" href="https://www.apple.com/pt/" />
</head><body><h1>iPhone 17 Pro</h1><p>${"Designed to be loved by everyone, everywhere, every day of the year. ".repeat(2)}</p></body></html>`;

const HOME_BR = `<html lang="pt-BR"><head><title>Apple (Brasil)</title></head><body>
<nav><a href="/br/">Apple</a><a href="/br/store">Loja</a><a href="/br/mac/">Mac</a><a href="/br/iphone/">iPhone</a><a href="/br/watch/">Watch</a></nav>
<h1>iPhone 17 Pro</h1><p>${"Conheça o iPhone mais potente que a Apple já fez, com câmera de nível profissional. ".repeat(2)}</p>
<footer><a href="/br/privacy/">Privacidade</a><a href="/br/shop/bag">Sacola</a><a href="https://www.instagram.com/apple/">Instagram</a><a href="/br/newsroom/">Newsroom</a><a href="/br/about/">Sobre a Apple</a><a href="https://outra.com/sobre">Outro site</a><a href="/br/manual.pdf">Manual</a></footer>
</body></html>`;

const PAGINA = (titulo: string, texto: string) => `<html lang="pt-BR"><head><title>${titulo}</title></head><body><h1>${titulo}</h1><p>${texto}</p></body></html>`;

describe("home em português e links internos", () => {
  it("acha a versão pt-BR pelo hreflang; site já em português não troca", () => {
    const en = extractFromHtml(HOME_EN, "https://www.apple.com/");
    expect(en.idioma).toBe("en-US");
    expect(versaoEmPortugues(en, "https://www.apple.com/")).toBe("https://www.apple.com/br/");
    const br = extractFromHtml(HOME_BR, "https://www.apple.com/br/");
    expect(versaoEmPortugues(br, "https://www.apple.com/br/")).toBeNull();
  });

  it("guarda os links do mesmo site com o texto do link", () => {
    const br = extractFromHtml(HOME_BR, "https://www.apple.com/br/");
    expect(br.links).toContainEqual({ href: "https://www.apple.com/br/about/", texto: "Sobre a Apple" });
    expect(br.links.some((l) => l.href.includes("outra.com"))).toBe(false);
  });

  it("escolhe sobre, produtos e serviços; sem privacidade, sacola, notícia, pdf nem a própria home", () => {
    const br = extractFromHtml(HOME_BR, "https://www.apple.com/br/");
    const escolhidas = escolherPaginas(br.links, "https://www.apple.com/br/");
    expect(escolhidas[0]).toBe("https://www.apple.com/br/about/");
    expect(escolhidas.length).toBeGreaterThanOrEqual(2);
    expect(escolhidas.length).toBeLessThanOrEqual(3);
    for (const u of escolhidas) expect(u).not.toMatch(/privacy|bag|newsroom|\.pdf|\/br\/$/);
  });

  it("site de PME: quem somos, serviços e o que fazemos", () => {
    const links = [
      { href: "https://contabil.com.br/blog/dicas", texto: "Blog" },
      { href: "https://contabil.com.br/servicos", texto: "Serviços" },
      { href: "https://contabil.com.br/contato", texto: "Fale conosco" },
      { href: "https://contabil.com.br/quem-somos", texto: "Quem somos" },
      { href: "https://contabil.com.br/login", texto: "Área do cliente" },
      { href: "https://contabil.com.br/abrir-empresa", texto: "Abrir empresa" },
    ];
    const r = escolherPaginas(links, "https://contabil.com.br/");
    expect(r.slice(0, 2)).toEqual(["https://contabil.com.br/quem-somos", "https://contabil.com.br/servicos"]);
    expect(r).not.toContain("https://contabil.com.br/blog/dicas");
    expect(r).not.toContain("https://contabil.com.br/login");
  });
});

describe("artigo de blog não é página da marca", () => {
  it("soufisio.com.br: fica com áreas de atuação, sem dicas nem artigo de título longo", () => {
    const links = [
      { href: "https://www.soufisio.com.br/areas-de-atuacao/", texto: "Áreas de atuação" },
      { href: "https://www.soufisio.com.br/marketing-digital-para-fisioterapia-guia-completo-para-atrair-pacientes/", texto: "Marketing digital para fisioterapia" },
      { href: "https://www.soufisio.com.br/dicas/", texto: "Dicas" },
      { href: "https://www.soufisio.com.br/equipe/", texto: "Equipe" },
    ];
    const r = escolherPaginas(links, "https://www.soufisio.com.br/");
    expect(r[0]).toBe("https://www.soufisio.com.br/areas-de-atuacao/");
    expect(r.join(" ")).not.toMatch(/dicas|guia-completo/);
  });
});

describe("leitura das páginas internas", () => {
  it("lê em paralelo, corta o texto e ignora a página que falha", async () => {
    const buscar = async (url: string) => {
      if (url.endsWith("/mac/")) throw new Error("timeout");
      return { body: Buffer.from(url.endsWith("/about/") ? PAGINA("Sobre a Apple", "A Apple revolucionou a tecnologia pessoal com o Macintosh em 1984. ".repeat(80)) : PAGINA("iPhone", "O iPhone 17 Pro tem câmera de 48 MP e chip A19 Pro, feito para durar muitos anos.")), finalUrl: url };
    };
    const paginas = await lerPaginasInternas(["https://www.apple.com/br/about/", "https://www.apple.com/br/mac/", "https://www.apple.com/br/iphone/"], buscar);
    expect(paginas.map((p) => p.url)).toEqual(["https://www.apple.com/br/about/", "https://www.apple.com/br/iphone/"]);
    expect(paginas[0].titulo).toBe("Sobre a Apple");
    expect(paginas[0].texto).toContain("Macintosh em 1984");
    expect(paginas[0].texto.length).toBeLessThanOrEqual(2500);
  });
});

describe("readBrand com páginas internas e Instagram", () => {
  afterEach(() => {
    vi.doUnmock("@/lib/brand/fetch");
    vi.doUnmock("@/lib/brand/instagram");
    vi.resetModules();
  });

  it("apple.com: lê a home em português, as páginas internas e o Instagram do @", async () => {
    const pedidos: string[] = [];
    const paginas: Record<string, string> = {
      "https://www.apple.com/": HOME_EN,
      "https://www.apple.com/br/": HOME_BR,
      "https://www.apple.com/br/about/": PAGINA("Sobre a Apple", "A Apple revolucionou a tecnologia pessoal com o Macintosh em 1984."),
    };
    const perfil: PerfilInstagram = { usuario: "apple", nome: "Apple", bio: "Everyone has a story.", seguidores: 1, total_posts: 1, foto: null, posts: [{ url: "https://www.instagram.com/p/A1/", legenda: "Shot on iPhone.", curtidas: 1, comentarios: 0, data: null, formato: "imagem", imagem: null }] };
    vi.resetModules();
    vi.doMock("@/lib/brand/fetch", async (orig) => ({
      ...(await orig<typeof import("@/lib/brand/fetch")>()),
      fetchLimited: vi.fn(async (url: string) => {
        pedidos.push(url);
        // apple.com redireciona para www.apple.com.
        const final = url === "https://apple.com/" ? "https://www.apple.com/" : url;
        const html = paginas[final] ?? PAGINA("Página", "Texto de produto com mais de quarenta caracteres para valer como parágrafo.");
        return { body: Buffer.from(html), finalUrl: final, contentType: "text/html" };
      }),
    }));
    const lerPerfil = vi.fn(async () => perfil);
    vi.doMock("@/lib/brand/instagram", async (orig) => ({ ...(await orig<typeof import("@/lib/brand/instagram")>()), lerPerfilInstagram: lerPerfil }));
    const { readBrand } = await import("@/lib/brand");
    const b = await readBrand({ url: "apple.com", instagram: "@apple" });
    expect(b.url).toBe("https://www.apple.com/br/");
    expect(b.dominio).toBe("apple.com");
    expect(b.title).toBe("Apple (Brasil)");
    expect(b.paginas?.[0]).toMatchObject({ url: "https://www.apple.com/br/about/", titulo: "Sobre a Apple" });
    expect(b.paginas!.length).toBeGreaterThanOrEqual(2);
    expect(lerPerfil).toHaveBeenCalledWith("apple", expect.any(Number), expect.any(Function));
    expect(b.instagram?.posts[0].legenda).toBe("Shot on iPhone.");
    expect(pedidos).not.toContain("https://www.apple.com/br/privacy/");
  });

  it("leitura simples (completa: false) é a de antes: sem trocar de idioma, sem páginas e sem Instagram", async () => {
    vi.resetModules();
    vi.doMock("@/lib/brand/fetch", async (orig) => ({
      ...(await orig<typeof import("@/lib/brand/fetch")>()),
      fetchLimited: vi.fn(async (url: string) => ({ body: Buffer.from(url === "https://www.apple.com/" ? HOME_EN : HOME_BR), finalUrl: url, contentType: "text/html" })),
    }));
    const lerPerfil = vi.fn();
    vi.doMock("@/lib/brand/instagram", async (orig) => ({ ...(await orig<typeof import("@/lib/brand/instagram")>()), lerPerfilInstagram: lerPerfil }));
    const { readBrand } = await import("@/lib/brand");
    const b = await readBrand({ url: "https://www.apple.com/", instagram: "@apple" }, { completa: false });
    expect(b.url).toBe("https://www.apple.com/");
    expect(b.paginas).toBeUndefined();
    expect(lerPerfil).not.toHaveBeenCalled();
  });

  it("Instagram que não abre não derruba a leitura do site", async () => {
    vi.resetModules();
    vi.doMock("@/lib/brand/fetch", async (orig) => ({
      ...(await orig<typeof import("@/lib/brand/fetch")>()),
      fetchLimited: vi.fn(async (url: string) => ({ body: Buffer.from(HOME_BR), finalUrl: url, contentType: "text/html" })),
    }));
    vi.doMock("@/lib/brand/instagram", async (orig) => ({ ...(await orig<typeof import("@/lib/brand/instagram")>()), lerPerfilInstagram: vi.fn(async () => { throw new Error("bloqueado"); }) }));
    const { readBrand } = await import("@/lib/brand");
    const b = await readBrand({ url: "https://www.apple.com/br/", instagram: "@apple" });
    expect(b.instagram).toBeUndefined();
    expect(b.nome).toBeTruthy();
  });
});
