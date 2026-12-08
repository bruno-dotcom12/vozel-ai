// @vitest-environment jsdom
// Rodada 16 (decisão do Bruno, prova 2, opção A): a continuação do divisor sai sem o título da lâmina de origem: só o
// corpo, seguindo a frase, na mesma letra do corpo; a foto se repete. Antes, a continuação repetia título e foto, e lia
// como lâmina duplicada (o imobiliário da r15c, lâminas 4 e 5 e 7 e 8; a prova do pets). Vale na arte (sem DNA e pelo
// DNA), na medição do portão e no editor.
import React from "react";
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { FORMAS_APROVADAS } from "@/lib/render/formas";
import { gerarIdentidade } from "@/lib/render/identidade";
import { Arte } from "@/lib/render/templates";
import { temaDaMarca } from "@/lib/render/tema";
import { tituloDaLamina } from "@/lib/render/caixas";
import { conteudoDaLamina } from "@/lib/render/planta";
import { mede } from "@/lib/render/mede";
import { cenaDoModelo } from "@/lib/editor/do-modelo";
import type { CamadaTexto } from "@/lib/editor/cena";
import { DEMOS } from "@/lib/engine/demo";
import type { BrandProfile, PostGerado } from "@/lib/types";

const FOTO = "data:image/jpeg;base64,AAAA";
const TITULO = "Um labrador num pátio cheio";
const slides = [
  { titulo: "Ele late o dia inteiro na creche errada", texto: "" },
  { titulo: TITULO, texto: "Perto do meio-dia, o barulho não para." },
  { titulo: TITULO, texto: "Ele corre de um canto para o outro sem descanso.", continua: true },
  { titulo: "Manda para quem tem um labrador", texto: "Conta como é o seu." },
];
const post = (forma?: string) => ({ ...DEMOS[0].posts[0], template: "capa-gancho", gancho: slides[0].titulo, slides, ...(forma ? { forma } : {}) }) as unknown as PostGerado;
const b = { ...DEMOS[0].brand, fontes: { titulo: "Inter", corpo: "Inter" } } as BrandProfile;
const marcas = {
  faixa: { ...b, identidade: { ...gerarIdentidade(b, "pets"), composicao: "foto_faixa" } } as BrandProfile,
  atras: { ...b, identidade: { ...gerarIdentidade(b, "pets"), composicao: "foto_atras" } } as BrandProfile,
};
/** O texto da lâmina sem espaços (cada palavra do título é um bloco do desenho, sem espaço entre eles no HTML). */
const textoDe = (html: string) => new DOMParser().parseFromString(`<body>${html}</body>`, "text/html").body.textContent?.replace(/\s+/g, "") ?? "";

describe("a continuação do divisor sem o título da origem (opção A do Bruno)", () => {
  it("a regra: a continuação com corpo fica sem título; a de origem e a continuação sem corpo seguem com ele", () => {
    expect(tituloDaLamina(slides[1])).toBe(TITULO);
    expect(tituloDaLamina(slides[2])).toBe("");
    expect(tituloDaLamina({ titulo: TITULO, texto: "", continua: true })).toBe(TITULO);
  });

  for (const forma of [undefined, ...FORMAS_APROVADAS.filter((f) => f !== "serie_de_tweets_com_foto")]) {
    for (const [nome, brand] of Object.entries(marcas)) {
      for (const comFoto of [true, false]) {
        it(`arte, ${forma ?? "sem forma"}, foto ${nome}, ${comFoto ? "com" : "sem"} foto: a continuação mostra só o corpo`, () => {
          const html = (i: number) => textoDe(renderToStaticMarkup(<Arte post={post(forma)} template="capa-gancho" slide={i} brand={brand} tema={temaDaMarca(brand)} w={1080} h={1350} logo={null} foto={null} fotos={comFoto ? { [`lamina:${i}`]: FOTO } : {}} />));
          expect(html(1)).toContain("labrador");
          const cont = html(2);
          expect(cont).not.toMatch(/labrador|pátio/);
          expect(cont).toMatch(/corredeumcanto/);
        });
      }
    }
  }

  it("arte pelo DNA (planta): o conteúdo da continuação vem sem título", () => {
    expect(conteudoDaLamina(post() as never, 1, "Patamansa").titulo).toBe(TITULO);
    expect(conteudoDaLamina(post() as never, 2, "Patamansa").titulo).toBe("");
    expect(conteudoDaLamina(post() as never, 2, "Patamansa").corpo).toMatch(/corre de um canto/);
  });

  it("medição do portão: o título longo da origem não estoura na continuação (ela não o desenha)", () => {
    const longo = "Um labrador enorme num pátio cheio de cachorros barulhentos perto do meio-dia de sábado com sol forte";
    const comLongo = { ...post(), slides: slides.map((s, i) => (i === 1 ? { ...s, titulo: "Curto" } : i === 2 ? { ...s, titulo: longo } : s)) } as PostGerado;
    expect(mede(comLongo, "capa-gancho").filter((e) => e.slide === 2 && e.campo === "titulo")).toEqual([]);
  });

  it("editor: a continuação não tem a camada do título", () => {
    const cena = cenaDoModelo(post(), marcas.faixa, "capa-gancho");
    const textos = (i: number) => cena.laminas[i].camadas.filter((c): c is CamadaTexto => c.tipo === "texto").map((c) => c.texto).join(" | ");
    expect(textos(1)).toContain("labrador");
    expect(textos(2)).not.toMatch(/labrador/);
    expect(textos(2)).toMatch(/corre de um canto/);
  });
});
