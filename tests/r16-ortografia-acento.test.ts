// Rodada 16 (amostra v2, imobiliário): a legenda saiu com "Elá ficou brava comigo". A ortografia em código só via
// palavra repetida, hífen repetido e hashtag; o acento ficava só com a revisão de português por IA (a legenda vai ao
// modelo rápido), que deixou passar. Aqui, em código: a palavra que nunca leva acento (pronome, artigo, preposição,
// advérbio comum) perde o acento que não existe. Palavra que existe com acento (está, já, más, Pará, pôr) fica.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { PostGerado } from "@/lib/types";
import { ortografia, semAcentoImpossivel } from "@/lib/qualidade/portao-consertos";

const NICHOS = ["pets", "fitness", "ecommerce-dtc", "imobiliario", "fintech", "alimentacao", "advocacia", "saas-b2b"];
const post = (n: string) => JSON.parse(readFileSync(`tests/__fixtures__/r16-arte-v2/${n}.json`, "utf8")).analise.posts[0] as PostGerado;

describe("acento impossível", () => {
  it("tira o acento de palavra que nunca leva, com a mesma caixa", () => {
    expect(semAcentoImpossivel("Elá ficou brava comigo na hora.")).toBe("Ela ficou brava comigo na hora.");
    expect(semAcentoImpossivel("ELÁ FICOU")).toBe("ELA FICOU");
    expect(semAcentoImpossivel("Eu disse a êle, e depois àquela hora com élas.")).toBe("Eu disse a ele, e depois àquela hora com elas.");
  });
  it("palavra que existe com acento fica", () => {
    const certo = "Ela está lá, já é tarde; as más notícias do Pará vão pôr tudo em dúvida, e ninguém vê.";
    expect(semAcentoImpossivel(certo)).toBe(certo);
  });
  it("o caso da amostra: a legenda do imobiliário sai certa pela ortografia do post", () => {
    const p = ortografia(post("imobiliario"));
    expect(p.legendas.instagram).toContain("Ela ficou brava comigo");
    expect(p.legendas.instagram).not.toMatch(/Elá/);
  });
  it("nos 8 textos da amostra, só o 'Elá' muda", () => {
    for (const n of NICHOS) {
      const antes = post(n);
      const depois = ortografia(antes);
      const t = (p: PostGerado) => JSON.stringify([p.gancho, p.slides.map((s) => [s.titulo, s.texto]), p.legendas]).replace(/Elá/g, "Ela");
      expect(t(depois), n).toBe(t(ortografia({ ...antes, legendas: JSON.parse(JSON.stringify(antes.legendas).replace(/Elá/g, "Ela")) })));
    }
  });
});
