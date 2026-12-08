import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { extrairFotosDoSite, reunirFotosDoSite, urlFotoDoSite } from "@/lib/brand/fotos-site";
import { extractFromHtml } from "@/lib/brand/html";
import { lerPaginasInternas } from "@/lib/brand/paginas";
import { readBrand } from "@/lib/brand";

const pagina = "https://empresa.test/produtos/";
const html = `<main><figure class="product"><img src="data:image/png;base64,xxx" data-src="/caneta.jpg" alt="Caneta personalizada" width="1200" height="900"><figcaption>Caneta de madeira, coleção do site</figcaption></figure><article><h2>Cardápio</h2><img srcset="/prato-300.jpg 300w, /prato-1200.jpg 1200w" alt="Prato de carne da casa" width="1200" height="800"></article></main>`;
describe("R20 candidatos de fotos do próprio site, sem IA/rede adicional", () => {
  beforeEach(() => vi.stubEnv("DECISOES_BRUNO_R20", "1"));
  afterEach(() => vi.unstubAllEnvs());
  it("captura lazy/srcset, produto/prato e origem literal sem certificar fotografia", () => {
    const fotos = extrairFotosDoSite(html, pagina);
    expect(fotos).toHaveLength(2);
    expect(fotos.find((f) => f.tipo === "produto")).toMatchObject({ url: "https://empresa.test/caneta.jpg", pagina, alt: "Caneta personalizada", legenda: "Caneta de madeira, coleção do site", origem: "img", natureza: "nao_rotulada" });
    expect(fotos.find((f) => f.tipo === "prato")?.url).toBe("https://empresa.test/prato-1200.jpg");
    expect(fotos.every((f) => !Object.hasOwn(f, "real"))).toBe(true);
  });
  it("não escolhe logos, placeholders, vetor, pixel pequeno nem exemplo ilustrativo", () => {
    const markup = `<img src="/logo.jpg"><img src="/a81d9.png" class="brand-logo"><img src="/arte.svg" alt="Produto"><img src="/tracking.jpg"><img src="/foto.jpg" width="1" height="1"><figure><img src="/realista.jpg" alt="Caneta"><figcaption>Imagem ilustrativa</figcaption></figure><figure><img src="/ok.jpg" alt="Caderno feito à mão"></figure>`;
    expect(extrairFotosDoSite(markup, pagina).map((f) => f.url)).toEqual(["https://empresa.test/ok.jpg"]);
  });
  it("Produto estruturado e cardápio entram; logo Organization não", () => {
    const markup = `<script type="application/ld+json">${JSON.stringify({ "@graph": [{ "@type": "Organization", name: "Marca", image: "/brand.jpg" }, { "@type": "Product", name: "Caderno azul", description: "Caderno costurado à mão", image: { contentUrl: "/caderno.webp", caption: "Caderno azul" } }, { "@type": "MenuItem", name: "Baião", image: "/baiao.jpg" }] })}</script>`;
    expect(extrairFotosDoSite(markup, pagina).map((f) => [f.tipo, f.url])).toEqual([["produto", "https://empresa.test/caderno.webp"], ["prato", "https://empresa.test/baiao.jpg"]]);
  });
  it("aceita background inline de contexto, mas exclui ilustração e ruído", () => {
    const markup = `<figure><div aria-label="Ambiente do restaurante" style="background-image:url('/sala.jpg')"></div></figure><div style="background-image:url('/ilustracao.svg')"></div>`;
    expect(extrairFotosDoSite(markup, pagina)).toMatchObject([{ origem: "background", tipo: "ambiente", url: "https://empresa.test/sala.jpg" }]);
  });
  it("URL privada ou protocolo não HTTP não chega ao acervo", () => {
    for (const raw of ["http://127.0.0.1/foto.jpg", "http://169.254.169.254/latest", "http://[::1]/foto.jpg", "http://interno.local/foto.jpg", "javascript:alert(1)", "data:image/png;base64,x", "https://user:senha@cdn.test/foto.jpg"]) expect(urlFotoDoSite(raw, pagina)).toBeNull();
    expect(urlFotoDoSite("//cdn.test/foto.jpg", pagina)).toBe("https://cdn.test/foto.jpg");
  });
  it("deduplica entre páginas, prioriza contexto de produto e limita a12", () => {
    const fotos = extrairFotosDoSite(Array.from({ length: 30 }, (_, i) => `<figure class="product"><img src="/${i}.jpg" alt="Produto ${i}"></figure>`).join(""), pagina);
    expect(fotos).toHaveLength(12);
    expect(reunirFotosDoSite(fotos, fotos)).toHaveLength(12);
  });
  it("OFF mantém extractFromHtml sem campo novo, mesmo havendo fotos", () => {
    vi.stubEnv("DECISOES_BRUNO_R20", "0");
    expect(extrairFotosDoSite(html, pagina)).toEqual([]);
    expect(extractFromHtml(html, pagina)).not.toHaveProperty("fotos_site");
  });
  it("nenhuma extração depende da marca ou do domínio de um caso conhecido", () => {
    const a = extrairFotosDoSite(html, pagina);
    const b = extrairFotosDoSite(html, "https://outra-empresa.test/catalogo/");
    expect(a.map(({ url, pagina: origem, ...resto }) => resto)).toEqual(b.map(({ url, pagina: origem, ...resto }) => resto));
    expect(b[0].pagina).toBe("https://outra-empresa.test/catalogo/");
  });
  it("página interna só com mídia conserva candidatos e URL final, sem chamadas extras", async () => {
    const buscar = vi.fn(async () => ({ body: Buffer.from(`<figure><img src="/item.jpg" alt="Produto físico"></figure>`), finalUrl: pagina }));
    const paginas = await lerPaginasInternas([pagina], buscar);
    expect(buscar).toHaveBeenCalledTimes(1);
    expect(paginas[0]?.fotos_site?.[0]?.pagina).toBe(pagina);
    vi.stubEnv("DECISOES_BRUNO_R20", "0");
    expect(await lerPaginasInternas([pagina], buscar)).toEqual([]);
  });
  it("readBrand agrega home e internas pelo caminho existente, não baixa fotos adicionais", async () => {
    const urls: string[] = [];
    const buscar = vi.fn(async (url: string) => {
      urls.push(url);
      const body = url.endsWith("/produtos") ? `<h1>Produtos</h1>${html}` : `<title>Empresa</title><h1>Empresa</h1><p>${"Criamos produtos personalizados para a rotina. ".repeat(8)}</p><a href="/produtos">Produtos</a><figure><img src="/sala.jpg" alt="Ambiente da loja"></figure>`;
      if (url.endsWith("favicon.ico")) throw new Error("sem favicon");
      return { body: Buffer.from(body), finalUrl: url, contentType: "text/html" };
    });
    const brand = await readBrand({ url: "https://empresa.test/" }, { buscar });
    expect(brand.fotos_site?.some((f) => f.tipo === "produto")).toBe(true);
    expect(brand.fotos_site?.some((f) => f.url.endsWith("/sala.jpg"))).toBe(true);
    expect(urls.some((u) => /\.(jpg|webp)$/.test(u))).toBe(false);
    vi.stubEnv("DECISOES_BRUNO_R20", "0");
    const off = await readBrand({ url: "https://empresa.test/" }, { buscar });
    expect(off).not.toHaveProperty("fotos_site");
  });
});
