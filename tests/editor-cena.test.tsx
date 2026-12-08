// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { DEMOS } from "@/lib/engine/demo";
import { TEMPLATES } from "@/lib/engine/schema";
import { cenaSchema, type Cena, type CamadaTexto } from "@/lib/editor/cena";
import { cenaDoModelo } from "@/lib/editor/do-modelo";
import { alturaDaLamina, LaminaCena, palavrasComDestaque, type MarcaCena } from "@/lib/editor/LaminaCena";
import { adaptarSlides } from "@/lib/render/adaptar";
import { limpar, totalDeImagens } from "@/lib/render/templates";
import { TAMANHOS } from "@/lib/render/tema";
import type { PostGerado, TemplateId } from "@/lib/types";

const cora = DEMOS.find((d) => d.brand.dominio === "cora.com.br")!;
const brand = cora.brand;
const base: PostGerado = cora.posts.find((p) => p.template === "capa-gancho") ?? cora.posts[0];
const marca: MarcaCena = { nome: brand.nome, handle: "@cora", logo: null, dominio: brand.dominio };
const FOTO = "https://exemplo.supabase.co/storage/v1/object/public/posts/ia/capa.jpg";

/** O post no próprio modelo (com os slides que ele espera), para as caixas levarem vínculo. */
function postNo(template: TemplateId): PostGerado {
  const slides = template === base.template ? base.slides : adaptarSlides(base, template);
  return { ...base, template, slides, destaque: base.destaque };
}

function textos(c: Cena): CamadaTexto[] {
  return c.laminas.flatMap((l) => l.camadas.filter((x): x is CamadaTexto => x.tipo === "texto"));
}

/** Valor do campo do post que o vínculo aponta. */
function campo(post: PostGerado, vinculo: string): string {
  if (vinculo === "gancho") return post.gancho;
  const [, i, k] = vinculo.split(".");
  return post.slides[Number(i)]?.[k as "titulo" | "texto"] ?? "";
}

describe("cenaDoModelo", () => {
  for (const template of TEMPLATES) {
    for (const foto of [null, FOTO]) {
      it(`${template}${foto ? " com foto" : ""}: cena válida, lâminas certas e vínculos que batem com o post`, () => {
        const post = postNo(template);
        const cena = cenaDoModelo(post, brand, template, undefined, foto);
        expect(cenaSchema.safeParse(cena).success).toBe(true);
        expect(cena.laminas).toHaveLength(totalDeImagens(template, post));
        expect(cena.modelo).toBe(template);
        const vinculados = textos(cena).filter((t) => t.vinculo);
        expect(vinculados.length).toBeGreaterThan(0);
        for (const t of vinculados) {
          const valor = limpar(campo(post, t.vinculo!));
          // No carrossel, o número do slide sai do título ("1. Texto" vira "Texto"); na lista ele fica.
          expect(valor).toContain(t.texto.slice(0, 20));
        }
        // Ids únicos por lâmina e tudo dentro da lâmina (com a folga das formas decorativas).
        for (const l of cena.laminas) {
          const ids = l.camadas.map((c) => c.id);
          expect(new Set(ids).size).toBe(ids.length);
          for (const c of l.camadas) expect(c.y).toBeLessThan(1);
        }
      });
    }
  }

  it("capa com foto: a imagem ocupa a faixa de cima e o texto começa depois dela", () => {
    const cena = cenaDoModelo(base, brand, "capa-gancho", "feed", FOTO);
    const capa = cena.laminas[0];
    const img = capa.camadas.find((c) => c.tipo === "imagem")!;
    expect(img).toMatchObject({ x: 0, y: 0, w: 1, src: FOTO });
    expect(img.h).toBeCloseTo(0.5, 2);
    const titulo = textos({ ...cena, laminas: [capa] }).find((t) => t.fonte === "titulo" && t.vinculo)!;
    expect(titulo.y).toBeGreaterThan(0.5);
    expect(capa.fundo).toEqual({ tipo: "cor", cor: expect.any(String) });
  });

  it("gancho com destaque leva o trecho; outro modelo sai sem vínculo; tamanho paisagem vale", () => {
    const comDestaque = { ...base, destaque: base.slides[0].titulo.split(" ").slice(0, 2).join(" ") };
    const titulo = textos(cenaDoModelo(comDestaque, brand, "capa-gancho")).find((t) => t.destaque);
    expect(titulo?.destaque?.trecho).toBe(comDestaque.destaque);
    const outro = cenaDoModelo(base, brand, "citacao");
    expect(textos(outro).every((t) => t.vinculo === null)).toBe(true);
    const paisagem = cenaDoModelo(postNo("bastidor"), brand, "bastidor", "linkedin", FOTO);
    expect(paisagem.tamanho).toBe("linkedin");
    const img = paisagem.laminas[0].camadas.find((c) => c.tipo === "imagem")!;
    expect(img.w).toBeCloseTo(0.44, 2);
    expect(img.h).toBe(1);
  });

  it("fontes: título genérico vira display pelo tom, como na arte", () => {
    const generica = { ...brand, fontes: { ...brand.fontes, titulo: "Inter", corpo: "Inter" } };
    expect(cenaDoModelo(base, generica, "capa-gancho").fontes).toEqual({ titulo: "Schibsted Grotesk", corpo: "Inter" });
    expect(cenaDoModelo(base, generica, "capa-gancho", "feed", null, { tom: "acolhedor" }).fontes.titulo).toBe("DM Serif Display");
  });

  it("tamanho de fonte na referência de 1080: no LinkedIn (1200 de largura) diminui na mesma proporção", () => {
    const post = postNo("print-x");
    const feed = textos(cenaDoModelo(post, brand, "print-x", "quadrado")).find((t) => t.vinculo)!;
    // Rodada 10: print de tweet viral, letra grande (faixa 32 a 96 na referência de 1080).
    expect(feed.tamanho).toBeLessThanOrEqual(96);
    expect(feed.tamanho).toBeGreaterThanOrEqual(32);
  });
});

describe("LaminaCena", () => {
  const cena = cenaDoModelo(base, brand, "capa-gancho", "feed", FOTO);

  it("desenha a lâmina no tamanho pedido, com data-lamina e data-camada em cada camada", () => {
    const { container } = render(<LaminaCena cena={cena} lamina={0} largura={540} marca={marca} />);
    const raiz = container.querySelector("[data-lamina]") as HTMLElement;
    expect(raiz.dataset.lamina).toBe("l1");
    expect(raiz.style.width).toBe("540px");
    expect(raiz.style.height).toBe(`${alturaDaLamina(cena, 540)}px`);
    expect(alturaDaLamina(cena, 540)).toBe(Math.round((540 * TAMANHOS.feed.h) / TAMANHOS.feed.w));
    const ids = [...container.querySelectorAll("[data-camada]")].map((e) => (e as HTMLElement).dataset.camada);
    expect(ids).toEqual(cena.laminas[0].camadas.map((c) => c.id));
  });

  it("escala o tamanho da fonte pela largura e pinta o destaque", () => {
    const titulo = textos(cena).find((t) => t.fonte === "titulo" && t.vinculo)!;
    const comDestaque: Cena = {
      ...cena,
      laminas: [{ ...cena.laminas[0], camadas: [{ ...titulo, destaque: { trecho: titulo.texto.split(" ")[0], cor: "#ffcc00" } }] }],
    };
    const { container } = render(<LaminaCena cena={comDestaque} lamina={0} largura={540} marca={marca} />);
    const caixa = container.querySelector(`[data-camada="${titulo.id}"] > div`) as HTMLElement;
    expect(parseFloat(caixa.style.fontSize)).toBeCloseTo(titulo.tamanho / 2, 1);
    expect(container.innerHTML).toContain("rgb(255, 204, 0)");
    expect(caixa.style.fontFamily).toContain(cena.fontes.titulo);
  });

  it("midia: só desenha pelo resolvedor; ocultar esconde a camada", () => {
    const img = cena.laminas[0].camadas.find((c) => c.tipo === "imagem")!;
    const comMidia: Cena = { ...cena, laminas: [{ ...cena.laminas[0], camadas: [{ ...img, src: "midia:11111111-1111-4111-8111-111111111111" }] }] };
    const sem = render(<LaminaCena cena={comMidia} lamina={0} largura={300} marca={marca} />);
    expect(sem.container.querySelector("img")).toBeNull();
    const com = render(<LaminaCena cena={comMidia} lamina={0} largura={300} marca={marca} resolverMidia={(s) => (s.startsWith("midia:") ? "https://assinada.test/x.jpg" : s)} />);
    expect(com.container.querySelector("img")?.getAttribute("src")).toBe("https://assinada.test/x.jpg");
    const oculto = render(<LaminaCena cena={cena} lamina={0} largura={300} marca={marca} ocultar={[img.id]} />);
    expect(oculto.container.querySelector(`[data-camada="${img.id}"]`)).toBeNull();
  });

  it("blocos: progresso mostra a lâmina e o total; autor mostra nome e @", () => {
    const { container } = render(<LaminaCena cena={cena} lamina={1} largura={400} marca={marca} />);
    expect(container.textContent).toContain(`2 / ${cena.laminas.length}`);
    expect(container.textContent).toContain(brand.nome);
    expect(container.textContent).toContain("@cora");
  });

  it("destaque casa sem diferença de acento e caixa", () => {
    expect(palavrasComDestaque("Você perde vendas à noite", "voce PERDE").map((p) => p.marcada)).toEqual([true, true, false, false, false]);
    expect(palavrasComDestaque("Sem trecho", null).every((p) => !p.marcada)).toBe(true);
  });
});
