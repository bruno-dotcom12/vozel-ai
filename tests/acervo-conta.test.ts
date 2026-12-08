import { describe, expect, it } from "vitest";
import { legendasDoCache, lerAnaliseConta, medirPosts, pedidoDaConta, resumirImagens, type PostDaConta } from "@/lib/acervo/perfil-da-conta";

const post = (n: number, curtidas: number | null, formato: PostDaConta["formato"] = "imagem", legenda = `Abertura do post ${n}. Depois vem o resto.`): PostDaConta => ({
  url: `https://www.instagram.com/p/p${n}/`, legenda, curtidas, comentarios: 0, data: "2026-10-01", formato,
});

describe("acervo: a conta lida como um analista lê", () => {
  it("mede cada post sobre a mediana da própria conta (do formato, com 3 ou mais; senão a geral)", () => {
    const ps = medirPosts([post(1, 100), post(2, 100), post(3, 300), post(4, 50, "video"), post(5, 100, "video"), post(6, 200, "video")]);
    // imagem: mediana 100; vídeo: mediana 100.
    expect(ps.map((p) => p.multiplo)).toEqual([1, 1, 3, 0.5, 1, 2]);
    // Carrossel sozinho usa a mediana geral (100).
    expect(medirPosts([post(1, 100), post(2, 100), post(3, 100), post(4, 150, "carrossel")])[3].multiplo).toBe(1.5);
    // Conta que esconde curtidas: sem múltiplo.
    expect(medirPosts([post(1, null), post(2, null), post(3, null)]).every((p) => p.multiplo === null)).toBe(true);
  });

  it("o pedido diz quais posts estão acima e abaixo da média", () => {
    const ps = medirPosts([post(1, 100), post(2, 100), post(3, 300), post(4, 20)]);
    const pedido = pedidoDaConta({ usuario: "marca", nome: "Marca", bio: "", seguidores: 1000, papel: "empresa" }, ps);
    expect(pedido).toContain("ACIMA DA MÉDIA (descreva todos em \"acima_da_media\"): https://www.instagram.com/p/p3/");
    expect(pedido).toContain("ABAIXO DA MÉDIA (descreva todos em \"abaixo_da_media\"): https://www.instagram.com/p/p4/");
  });

  it("lê a análise: quem foi bem é o número que decide; gancho inventado vira a 1ª frase real", () => {
    const ps = medirPosts([post(1, 100), post(2, 100), post(3, 300), post(4, 20)]);
    const bruto = {
      voz: { confianca: "media", resumo: "- fala em nós — sempre", nunca_faz: ["não usa travessão"] },
      acima_da_media: [
        { url: "https://www.instagram.com/p/p3/", assunto: "bastidor", gancho: "Frase que não existe", por_que: "gente real" },
        { url: "https://www.instagram.com/p/p1/", assunto: "na média, não entra", gancho: "x", por_que: "x" },
        { url: "https://www.instagram.com/p/inventado/", assunto: "x", gancho: "x", por_que: "x" },
      ],
      abaixo_da_media: [{ url: "https://www.instagram.com/p/p4/", assunto: "promo", por_que: "vaga" }],
      assuntos_cobertos: ["bastidor"],
      leitura_do_feed: "foto de gente",
      para_a_escrita: "- abrir com cena",
    };
    const a = lerAnaliseConta(bruto, { usuario: "marca", nome: "Marca", bio: "", seguidores: 1000, papel: "empresa", posts: ps, fontes: ["teste"], imagens: null, modelo: "x" })!;
    expect(a.acima_da_media).toEqual([{ url: "https://www.instagram.com/p/p3/", multiplo: 3, formato: "imagem", assunto: "bastidor", gancho: "Abertura do post 3.", por_que: "gente real" }]);
    expect(a.abaixo_da_media.map((x) => x.url)).toEqual(["https://www.instagram.com/p/p4/"]);
    expect(a.voz.resumo).not.toContain("—");
    expect(a.posts).toHaveLength(4);
    expect(a.jeito_do_feed.formatos).toEqual({ imagem: 4 });
    expect(lerAnaliseConta({ voz: {} }, { usuario: "m", nome: "m", bio: "", seguidores: null, papel: "empresa", posts: ps, fontes: [], imagens: null, modelo: "x" })).toBeNull();
  });

  it("lê as legendas salvas pela banca nos dois formatos", () => {
    const blocos = "# x\n\n## @marca\n\n### https://a (arte)\nPrimeira legenda com texto bastante.\n#tag\n\n### https://b\nSegunda legenda com texto bastante.\n\n## @founder (trechos)\n\n### https://c\nLegenda do founder com texto.";
    expect(legendasDoCache(blocos, "marca")).toEqual(["Primeira legenda com texto bastante.", "Segunda legenda com texto bastante."]);
    expect(legendasDoCache(blocos, "founder")).toEqual(["Legenda do founder com texto."]);
    const numerado = "# @marca: 12 posts\n1. [fixado, vídeo] Fui convidado para ser o embaixador do mês\n2. Curta\n3. Na loja você encontra variedade e preço bom";
    expect(legendasDoCache(numerado, "marca")).toEqual(["Fui convidado para ser o embaixador do mês", "Na loja você encontra variedade e preço bom"]);
  });

  it("o jeito do feed é contado no código; o modelo só descreve cada imagem", () => {
    const r = resumirImagens({ imagens: [
      { texto_na_arte: "muito", foco: "arte_grafica", rosto: false, cores: ["#FF0000", "#ffffff"] },
      { texto_na_arte: "nenhum", foco: "gente", rosto: true, cores: ["#ff0000"] },
      { texto_na_arte: "estranho", foco: "?", rosto: "sim", cores: ["vermelho"] },
    ] }, 3)!;
    expect(r).toEqual({ lidas: 3, texto_na_arte: { muito: 1, nenhum: 1, pouco: 1 }, foco: { arte_grafica: 1, gente: 1, outro: 1 }, rosto_de_gente: 1, cores: ["#ff0000", "#ffffff"] });
    expect(resumirImagens({ imagens: [] }, 3)).toBeNull();
  });
});
