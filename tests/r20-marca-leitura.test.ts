// Rodada 20, onda 1: peças da leitura de marca, cada uma isolada. A bateria fixa (marca-bateria.test.ts) cobre os sites
// de verdade; aqui ficam os casos pequenos que explicam cada regra.
import { describe, expect, it } from "vitest";
import sharp from "sharp";
import { lerCss, papelDoNome, resolverVar } from "@/lib/brand/papeis";
import { escolherFontes, montarPaleta, novoVotos, votarCss, votarExtra } from "@/lib/brand/paleta";
import { fonteSuportada, normalizarFonte } from "@/lib/brand/fonts";
import { extractFromHtml } from "@/lib/brand/html";
import { coresDeImagens, fotoEhMarca, tomDePele } from "@/lib/brand/cores-feed";
import { readBrand, escolherFolhas } from "@/lib/brand";
import { FetchError, type Buscar } from "@/lib/brand/fetch";
import { colorDistance } from "@/lib/color";

const paletaDe = (css: string, classes: Parameters<typeof lerCss>[1] = {}) => {
  const leitura = lerCss([css], classes);
  const votos = novoVotos();
  votarCss(votos, leitura);
  return { ...montarPaleta(votos, { fundo: leitura.fundoPagina, texto: leitura.textoPagina }), leitura };
};

describe("variáveis do CSS", () => {
  const vars = new Map([
    ["--azul", "#3d3bd9"],
    ["--botao", "var(--azul)"],
    ["--botao-hover", "var(--nao-existe, #2a28a8)"],
  ]);
  it("resolve cadeia de dois níveis e guarda os nomes percorridos", () => {
    expect(resolverVar("var(--botao)", vars)).toEqual({ texto: "#3d3bd9", nomes: ["--botao", "--azul"] });
  });
  it("usa o fallback quando a variável não existe", () => {
    expect(resolverVar("var(--botao-hover)", vars).texto).toBe("#2a28a8");
    expect(resolverVar("1px solid var(--x, rgb(0, 0, 0))", vars).texto).toBe("1px solid rgb(0, 0, 0)");
  });
  it("dá papel pelo nome da variável", () => {
    expect(papelDoNome("--button-primary-background")).toBe("cta");
    expect(papelDoNome("--button-primary-background-hover")).toBe("acao");
    expect(papelDoNome("--color-success")).toBe("estado");
    expect(papelDoNome("--ok-bg")).toBe("estado");
    expect(papelDoNome("--surface-muted")).toBe("superficie");
    expect(papelDoNome("--campaign-launch-blue")).toBe("escala");
  });
});

describe("papel da cor", () => {
  it("a cor do botão (por variável) ganha da cor de superfície mais repetida", () => {
    const css = `:root{--p:#3d3bd9;--surf:#e9e8ff;--ok:#17a673}
      .btn{background:var(--p);color:#fff}
      ${Array.from({ length: 40 }, (_, i) => `.card${i}{background:#f2c200}`).join("\n")}
      .badge-ok{background:var(--ok)}`;
    expect(paletaDe(css).paleta.primaria).toBe("#3d3bd9");
  });
  it("cor de estado (verde de ok, vermelho de erro) não vira primária só por aparecer", () => {
    const css = `.alert-success{background:#17a673}.alert-success{color:#17a673}.text-error{color:#e5484d}.toast{background:#e5484d}
      a{color:#0e53c0}`;
    expect(paletaDe(css).paleta.primaria).toBe("#0e53c0");
  });
  it("pastel nunca é primária, só fundo", () => {
    const css = `body{background:#f6f5fc}.btn{background:#c9c7ff}.btn-primary{background:#5b21b6}.hero{background:#e9e8ff}`;
    const { paleta } = paletaDe(css);
    expect(paleta.primaria).toBe("#5b21b6");
    expect(paleta.fundo).toBe("#f6f5fc");
  });
  it("o aviso de cookies não conta", () => {
    const css = `#onetrust-banner .accept{background:#e95b2d}.cookie-bar button{background:#e95b2d}h1{color:#640000}a{color:#640000}`;
    expect(paletaDe(css).paleta.primaria).toBe("#640000");
  });
  it("marca monocromática (botão preto, nenhuma cor viva com papel) fica com o neutro de ação", () => {
    const css = `body{background:#fff;color:#3d3d3d}.btn{background:#000;color:#fff}.button{background:#000}.promo-tag{background:#a0b2d0}`;
    const r = paletaDe(css);
    expect(r.paleta.primaria).toBe("#000000");
    expect(r.confianca).toBe("media");
  });
  it("tema de uma seção não redefine a cor da marca; a classe do <html> é global", () => {
    const css = `.base-theme{--button-primary-background:#0075de}
      .teal-theme{--button-primary-background:#126764}
      .btn-primary{background:var(--button-primary-background)}`;
    const { paleta } = paletaDe(css, { globais: new Set(["base-theme"]) });
    expect(paleta.primaria).toBe("#0075de");
  });
  it("cor padrão de framework (Bootstrap, Elementor) vale pouco", () => {
    const css = `.btn-primary{background:#337ab7}.btn-primary:hover{background:#286090}a{color:#337ab7}h2{color:#ee4c2d}`;
    expect(paletaDe(css).paleta.primaria).toBe("#ee4c2d");
  });
  it("sem cor nenhuma, a confiança é baixa", () => {
    expect(paletaDe("body{margin:0}").confianca).toBe("baixa");
  });
  it("logo que concorda com o botão dá confiança alta", () => {
    const leitura = lerCss([".btn{background:#8d0de3}"]);
    const votos = novoVotos();
    votarCss(votos, leitura);
    votarExtra(votos, "#830ad1", "logo", 8);
    expect(montarPaleta(votos).confianca).toBe("alta");
  });
});

describe("fontes", () => {
  it("lê o nome real e mapeia para a família suportada mais parecida", () => {
    expect(fonteSuportada("futura-lt-w01-book")).toEqual({ familia: "Outfit", aproximada: true });
    expect(fonteSuportada("NotionInter")).toEqual({ familia: "Inter", aproximada: false });
    expect(fonteSuportada("archivo-semi-condensed")).toEqual({ familia: "Archivo", aproximada: false });
    expect(fonteSuportada("GothamBold")).toEqual({ familia: "Montserrat", aproximada: true });
    expect(fonteSuportada("Roboto Slab")).toEqual({ familia: "Merriweather", aproximada: true });
    expect(fonteSuportada("nuSansDisplay")).toEqual({ familia: "Inter", aproximada: true });
    expect(fonteSuportada("Marca Própria", "serif")).toEqual({ familia: "Lora", aproximada: true });
    expect(fonteSuportada("Marca Própria")).toBeNull();
  });
  it("começo igual só vale para variação da mesma família", () => {
    expect(normalizarFonte("Inter Variable")).toBe("Inter");
    expect(normalizarFonte("Roboto Slab")).toBeNull();
  });
  it("a fonte do título vem da regra do título grande, não da mais repetida no corpo", () => {
    const css = `body{font-family:Lato,sans-serif}p,li,a,span{font-family:Lato}
      .hero-x{font-family:"Red Hat Display",sans-serif;font-size:100px}
      h2{font-family:Ubuntu,sans-serif;font-size:36px}`;
    const leitura = lerCss([css]);
    const { fontes, confianca } = escolherFontes(leitura, [], "#302784");
    expect(fontes.titulo).toBe("Red Hat Display");
    expect(fontes.corpo).toBe("Lato");
    expect(confianca).toBe("alta");
  });
  it("título com classe só do h1 (Elementor) conta como título", () => {
    const css = `.elementor-element-abc .elementor-heading-title{font-family:"Outfit";font-size:40px}.elementor-heading-title{font-family:Lato}`;
    const leitura = lerCss([css], { h1: new Set(["elementor-element-abc"]) });
    expect(escolherFontes(leitura, [], "#000").fontes.titulo).toBe("Outfit");
  });
  it("fonte de marca fora do Google Fonts: usa a mais parecida e guarda o nome original", () => {
    const leitura = lerCss([`h1{font-family:"Gilroy",sans-serif;font-size:56px}`]);
    const { fontes, confianca } = escolherFontes(leitura, [], "#000");
    expect(fontes).toMatchObject({ titulo: "Outfit", aproximada: true, sugeridas: false, original: { titulo: "Gilroy" } });
    expect(confianca).toBe("media");
  });
  it("a fonte pré-carregada ganha de título fraco", () => {
    const leitura = lerCss([`.card-title{font-family:"Berkeley Mono",monospace}`]);
    expect(escolherFontes(leitura, [], "#000", { precarregadas: ["Inter Variable"] }).fontes.titulo).toBe("Inter");
  });
  it("par sugerido só sem nada para ler, e marcado", () => {
    const r = escolherFontes(null, [], "#3d3bd9");
    expect(r.fontes.sugeridas).toBe(true);
    expect(r.confianca).toBe("baixa");
  });
});

describe("html: logo, boilerplate e folhas adiadas", () => {
  const html = `<!doctype html><html class="tema-base"><head><title>Acme | Contabilidade</title>
    <link rel="icon" href="/favicon.ico" sizes="16x16"><link rel="apple-touch-icon" href="/apple.png">
    <link rel="preload" href="/fonts/InterVariable.woff2" as="font">
    <noscript id="deferred"><link rel="stylesheet" href="/css/tema.css"></noscript></head><body>
    <header><a href="/"><img src="/img/acme-marca.svg" alt="Acme"></a></header>
    <main><h1 class="hero-title">Contabilidade sem dor para quem empreende no Brasil</h1>
    <section><p>Cuidamos de notas, impostos e folha para pequenas empresas, com um contador dedicado.</p>
    <img src="https://cdn.cliente.com/OpenAI-logo.svg" alt="OpenAI logo"></section></main>
    <footer><p>© 2026 Acme. Todos os direitos reservados. CNPJ 00.000.000/0001-00.</p>
    <div class="cookie-bar"><p>Usamos cookies para melhorar a sua experiência no nosso site, conforme a LGPD.</p><button>Aceitar</button></div></footer>
    </body></html>`;
  const ex = extractFromHtml(html, "https://acme.com.br/");
  it("logo é a imagem do cabeçalho que leva para a home, não o logo de cliente", () => {
    expect(ex.logo).toBe("https://acme.com.br/img/acme-marca.svg");
    expect(ex.logoOrigem).toBe("marcado");
  });
  it("sem logo marcado, usa o maior ícone", () => {
    const so = extractFromHtml(`<html><head><link rel="icon" href="/f.ico" sizes="16x16"><link rel="apple-touch-icon" href="/apple.png"></head><body><img src="/clientes/logo-banco.png"></body></html>`, "https://acme.com.br/");
    expect(so.logo).toBe("https://acme.com.br/apple.png");
    expect(so.logoOrigem).toBe("icone");
  });
  it("parágrafos sem rodapé legal nem aviso de cookies", () => {
    expect(ex.paragrafos).toEqual(["Cuidamos de notas, impostos e folha para pequenas empresas, com um contador dedicado."]);
  });
  it("lê folhas adiadas dentro de <noscript>, fontes pré-carregadas e classes globais", () => {
    expect(ex.stylesheets).toContain("https://acme.com.br/css/tema.css");
    expect(ex.fontesPrecarregadas).toEqual(["Inter Variable"]);
    expect(ex.classesGlobais).toEqual(["tema-base"]);
    expect(ex.classesDeH1).toContain("hero-title");
  });
  it("escolhe as folhas do tema e das cores antes das bibliotecas", () => {
    const folhas = ["https://a.com/wp-content/plugins/x/forms.css", "https://a.com/css/bootstrap-theme.min.css", "https://a.com/css/normalize.css", "https://a.com/assets/button.css", "https://a.com/css/style.css"];
    const escolhidas = escolherFolhas(folhas, "https://a.com/", 3);
    expect(escolhidas).toEqual(["https://a.com/assets/button.css", "https://a.com/css/style.css", "https://a.com/wp-content/plugins/x/forms.css"]);
  });
});

// Imagens sintéticas: nenhuma chamada à Meta. Um logo chapado roxo e fotos com tom de pele e cenário.
const png = (w: number, h: number, desenhar: (x: number, y: number) => [number, number, number]) => {
  const px = Buffer.alloc(w * h * 3);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) px.set(desenhar(x, y), (y * w + x) * 3);
  return sharp(px, { raw: { width: w, height: h, channels: 3 } }).png().toBuffer();
};
const logoRoxo = () => png(64, 64, (x, y) => ((x - 32) ** 2 + (y - 32) ** 2 < 600 ? [130, 10, 209] : [255, 255, 255]));
// Rosto: pele em degradê sobre parede bege, com uma camisa azul pequena.
const fotoDePessoa = (s: number) =>
  png(64, 64, (x, y) => (y > 52 && x > 20 && x < 44 ? [40, 80, 160] : (x - 32) ** 2 + (y - 26) ** 2 < 400 ? [224 - s, 172 - s, 140 - s] : [200, 170, 120]));

describe("Instagram: a cor vem do logo, nunca da pele", () => {
  it("reconhece tom de pele e logo chapado", async () => {
    expect(tomDePele("#e0ac8c")).toBe(true);
    expect(tomDePele("#820ad1")).toBe(false);
    expect(tomDePele("#640000")).toBe(false);
    expect(fotoEhMarca(await coresDeImagens([await logoRoxo()]))).toBe(true);
    expect(fotoEhMarca(await coresDeImagens([await fotoDePessoa(0)]))).toBe(false);
  });

  const embed = (fotos: string[]) =>
    `<script>window.x={"contextJSON":${JSON.stringify(
      JSON.stringify({
        context: {
          username: "lojateste",
          full_name: "Loja Teste",
          profile_pic_url: "https://cdn.teste/perfil.png",
          graphql_media: fotos.map((u, i) => ({ shortcode_media: { shortcode: `p${i}`, display_url: u, edge_media_to_caption: { edges: [{ node: { text: "post" } }] } } })),
        },
      }),
    )}}</script>`;

  const buscarCom = async (perfil: Buffer): Promise<Buscar> => {
    const arquivos = new Map<string, Buffer>([
      ["https://www.instagram.com/lojateste/embed/", Buffer.from(embed(["https://cdn.teste/1.png", "https://cdn.teste/2.png", "https://cdn.teste/3.png"]))],
      ["https://cdn.teste/perfil.png", perfil],
      ["https://cdn.teste/1.png", await fotoDePessoa(0)],
      ["https://cdn.teste/2.png", await fotoDePessoa(20)],
      ["https://cdn.teste/3.png", await fotoDePessoa(-20)],
    ]);
    return async (url) => {
      const body = arquivos.get(url);
      if (!body) throw new FetchError("não existe", "http", 404);
      return { body, finalUrl: url, contentType: url.endsWith("/") ? "text/html" : "image/png" };
    };
  };

  it("perfil com logo: a primária é a do logo, mesmo com o feed cheio de rostos", async () => {
    const b = await readBrand({ url: "instagram.com/lojateste" }, { buscar: await buscarCom(await logoRoxo()) });
    expect(colorDistance(b.paleta.primaria, "#820ad1")).toBeLessThan(40);
    expect(b.confianca?.logo).toBe("alta");
  });

  it("perfil com foto de pessoa: a primária não é tom de pele", async () => {
    const b = await readBrand({ url: "instagram.com/lojateste" }, { buscar: await buscarCom(await fotoDePessoa(10)) });
    expect(tomDePele(b.paleta.primaria)).toBe(false);
    expect(b.confianca?.cor).not.toBe("alta");
  });
});
