// Rodada 10 (Forja, C1): o entendimento lê páginas internas e o Instagram real, devolve a ficha da marca e não empresta
// nicho; a pesquisa separa o que a imprensa fala do setor do que as marcas do setor postam. Caso: apple.com (01/10).
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/store", () => ({ store: { buscarPesquisa: async () => null, salvarPesquisa: async () => undefined } }));

import { entenderEmpresa, SISTEMA_ENTENDER } from "@/lib/contexto/entender";
import { entendimentoSchema } from "@/lib/contexto/contrato";
import { buscarConcorrentes, lerPesquisaIA, SISTEMA_PESQUISA, SISTEMA_CONCORRENTES } from "@/lib/motor/concorrentes";
import { palpiteNicho } from "@/lib/engine/nicho";
import { pesquisaMercadoSchema } from "@/lib/motor/contrato";
import type { LLM } from "@/lib/llm";
import type { BrandProfile, PerfilInstagram } from "@/lib/types";

const instagram: PerfilInstagram = {
  usuario: "apple",
  nome: "Apple",
  bio: "Everyone has a story to tell.",
  seguidores: 34_000_000,
  total_posts: 1200,
  foto: null,
  posts: [
    { url: "https://www.instagram.com/p/A1/", legenda: "Shot on iPhone by @fulana. Uma manhã em Lisboa, sem filtro. " + "x".repeat(600), curtidas: 900_000, comentarios: 3000, data: "2026-09-20", formato: "imagem", imagem: null },
    { url: "https://www.instagram.com/p/A2/", legenda: "", curtidas: null, comentarios: null, data: null, formato: "video", imagem: null },
  ],
};

const apple = {
  url: "https://www.apple.com/br/",
  dominio: "apple.com",
  nome: "Apple",
  title: "Apple (Brasil)",
  description: "Descubra o mundo inovador da Apple e compre iPhone, iPad, Apple Watch, Mac e Apple TV.",
  og: { title: null, description: null, image: null },
  favicon: null,
  appleTouchIcon: null,
  logo: null,
  themeColor: null,
  headings: { h1: ["iPhone 17 Pro"], h2: ["Feito para a Apple Intelligence"] },
  paragrafos: [],
  redesEncontradas: {},
  handles: { instagram: "@apple" },
  paleta: { primaria: "#0071e3", secundaria: "#1d1d1f", destaque: "#2997ff", fundo: "#ffffff", texto: "#1d1d1f", todas: [] },
  fontes: { titulo: "Inter", corpo: "Inter", encontradas: [], sugeridas: true },
  avisos: [],
  lidoEm: "2026-10-01T00:00:00.000Z",
  paginas: [{ url: "https://www.apple.com/br/about/", titulo: "Sobre a Apple", texto: "A Apple revolucionou a tecnologia pessoal com o Macintosh em 1984." }],
  instagram,
} as BrandProfile;

const resposta = (extra: Record<string, unknown>) =>
  JSON.stringify({ negocio: "Fabricante de eletrônicos de consumo", segmento: "Tecnologia", publico: "Consumidores", nicho: "outro", evidencias: [], duvidas: [], fonte: "ia", ...extra });

function llmQueVe(ver: (prompt: Record<string, unknown>) => void, saida: string): LLM {
  return { nome: "teste", gerar: async (_s, prompt) => (ver(JSON.parse(prompt)), saida) };
}

describe("entendimento com ficha da marca", () => {
  it("o pedido explica a ficha (porte, tom, idioma, nunca faria) e o nicho vizinho", () => {
    for (const termo of ["ficha", "posicionamento", "porte", "nunca_faria", "concorrentes", "idioma", "nicho_vizinho"]) expect(SISTEMA_ENTENDER).toContain(termo);
    // apple.com no teste real (01/10): a página da loja levou o nicho para ecommerce-dtc.
    expect(SISTEMA_ENTENDER).toMatch(/canal de venda/);
    expect(SISTEMA_ENTENDER).toMatch(/produtos mais conhecidos/);
    expect(SISTEMA_ENTENDER).toMatch(/grande marca/);
  });

  it("manda as páginas internas e o começo dos posts reais, separados do site", async () => {
    let visto: Record<string, unknown> = {};
    await entenderEmpresa({ brand: apple, founder: {}, materiais: [] }, llmQueVe((p) => (visto = p), resposta({})));
    expect(JSON.stringify(visto.paginas)).toContain("Macintosh em 1984");
    const posts = visto.posts_reais as string[];
    expect(posts).toHaveLength(1);
    expect(posts[0].startsWith("Shot on iPhone")).toBe(true);
    expect(posts[0].length).toBeLessThanOrEqual(300);
    expect(String(visto.site)).not.toContain("Shot on iPhone");
  });

  it("evidência tirada de página interna ou de post real fica", async () => {
    const r = await entenderEmpresa(
      { brand: apple, founder: {}, materiais: [] },
      llmQueVe(() => {}, resposta({ evidencias: [{ fonte: "paginas", trecho: "com o Macintosh em 1984" }, { fonte: "instagram", trecho: "Uma manhã em Lisboa" }] })),
    );
    expect(r.evidencias).toHaveLength(2);
  });

  it("devolve a ficha cortada; nicho vizinho só quando o nicho é outro", async () => {
    const ficha = { posicionamento: "Tecnologia premium", porte: "grande marca", tom: "sóbrio", idioma: "pt-BR", nunca_faria: ["citar concorrente", "promoção de preço"], concorrentes: ["Samsung", "Google"], cita_concorrente: true };
    const r = await entenderEmpresa({ brand: apple, founder: { objecao_cliente: "se é melhor que os concorrentes como Samsung" }, materiais: [] }, llmQueVe(() => {}, resposta({ ficha, nicho_vizinho: "ecommerce-dtc" })));
    expect(entendimentoSchema.safeParse(r).success).toBe(true);
    expect(r.ficha).toMatchObject({ porte: "grande marca", concorrentes: ["Samsung", "Google"] });
    // O modelo disse que pode citar, mas o founder só citou a Samsung numa dúvida: não pediu comparação.
    expect(r.ficha?.cita_concorrente).toBe(false);
    expect(r.nicho_vizinho).toBe("ecommerce-dtc");
    const comNicho = await entenderEmpresa({ brand: apple, founder: {}, materiais: [] }, llmQueVe(() => {}, resposta({ nicho: "saas-b2b", nicho_vizinho: "ecommerce-dtc" })));
    expect(comNicho.nicho_vizinho).toBeUndefined();
  });

  it("o founder que pede comparação por escrito libera a citação", async () => {
    const r = await entenderEmpresa(
      { brand: apple, founder: { diferencial: "Quero posts comparando a gente com a Samsung, pode citar o nome" }, materiais: [] },
      llmQueVe(() => {}, resposta({ ficha: { porte: "grande marca" } })),
    );
    expect(r.ficha?.cita_concorrente).toBe(true);
  });

  it("ficha fora do formato não derruba o entendimento", async () => {
    const r = await entenderEmpresa({ brand: apple, founder: {}, materiais: [] }, llmQueVe(() => {}, resposta({ ficha: "grande", nicho_vizinho: "mineracao" })));
    expect(r.negocio).toBe("Fabricante de eletrônicos de consumo");
    expect(r.ficha).toBeUndefined();
    expect(r.nicho_vizinho).toBeUndefined();
  });

  it("contexto salvo antes da ficha continua válido", () => {
    expect(entendimentoSchema.safeParse({ negocio: "x", segmento: "", publico: "", nicho: "outro", evidencias: [], duvidas: [], fonte: "ia" }).success).toBe(true);
  });
});

describe("pesquisa: imprensa separada do que as marcas postam", () => {
  it("o pedido separa imprensa de marcas e deixa usar outro no nicho", () => {
    expect(SISTEMA_PESQUISA).toMatch(/"tipo"/);
    expect(SISTEMA_PESQUISA).toMatch(/imprensa/);
    expect(SISTEMA_PESQUISA).toMatch(/outro/);
    expect(SISTEMA_CONCORRENTES).toMatch(/outro/);
  });

  it("comparativo de portal vai para imprensa; post de marca fica em em_alta", () => {
    const r = lerPesquisaIA(
      JSON.stringify({
        mercado: "Eletrônicos premium",
        em_alta: [
          { tema: "iPhone 17 x Galaxy S25", gancho: "Qual vale mais?", por_que: "comparativo", quem: "TechTudo", url: "https://www.techtudo.com.br/guia/2026/09/iphone-17-vs-galaxy-s25.ghtml" },
          { tema: "Comparativo de câmeras", gancho: "Testamos", por_que: "", quem: "Oficina da Net", url: "https://www.oficinadanet.com.br/smartphones/12345-comparativo" },
          { tema: "Fotos noturnas", gancho: "Shot on iPhone", por_que: "prova real", quem: "Apple", url: "https://www.instagram.com/p/XYZ/", tipo: "marca" },
          { tema: "Mercado de celulares cresce", gancho: "", por_que: "", quem: "Valor", tipo: "imprensa" },
        ],
      }),
    );
    expect(r.em_alta.map((x) => x.tema)).toEqual(["Fotos noturnas"]);
    expect(r.imprensa?.map((x) => x.tema)).toEqual(["iPhone 17 x Galaxy S25", "Comparativo de câmeras", "Mercado de celulares cresce"]);
    expect(pesquisaMercadoSchema.safeParse({ ...r, concorrentes: [] }).success).toBe(true);
  });

  it("notícia com data no endereço é imprensa, mesmo marcada como marca (teste real da Apple, mixvale)", () => {
    const r = lerPesquisaIA(
      JSON.stringify({
        em_alta: [
          { tema: "Novo perfil Hello Apple", gancho: "x", por_que: "y", quem: "Apple", url: "https://www.mixvale.com.br/2026/03/12/apple-surpreende-e-lanca-perfil/", tipo: "marca" },
          { tema: "Carrossel de bastidor", gancho: "x", por_que: "y", quem: "Apple", url: "https://www.instagram.com/p/ABC/", tipo: "marca" },
        ],
      }),
    );
    expect(r.em_alta.map((x) => x.tema)).toEqual(["Carrossel de bastidor"]);
    expect(r.imprensa?.map((x) => x.tema)).toEqual(["Novo perfil Hello Apple"]);
  });

  it("nicho outro na resposta não vira nicho emprestado", () => {
    expect(lerPesquisaIA('{"nicho":"outro","mercado":"x"}').nicho).toBeUndefined();
  });
});

describe("pesquisa sem nicho emprestado", () => {
  it("a IA disse outro: o palpite por palavra-chave não vira o nicho da pesquisa", async () => {
    const loja = { ...apple, dominio: "lojateste.com.br", url: "https://lojateste.com.br/", description: "Loja virtual com frete para todo o Brasil: compre online, carrinho, checkout e e-commerce.", paginas: [], instagram: undefined } as BrandProfile;
    expect(palpiteNicho(loja).nicho).not.toBe("outro");
    const llm: LLM = {
      nome: "teste",
      gerar: async () => "",
      pesquisar: async () => JSON.stringify({ mercado: "Eletrônicos", nicho: "outro", concorrentes: [], em_alta: [{ tema: "Bastidor da fábrica", gancho: "x", por_que: "y", quem: "Marca", tipo: "marca" }], virais_ao_vivo: [] }),
    };
    const r = await buscarConcorrentes(loja, { llm, verificar: async () => true, fonteExiste: async () => true });
    expect(r.pesquisa?.em_alta).toHaveLength(1);
    expect(r.pesquisa?.nicho).toBeUndefined();
  });
});
