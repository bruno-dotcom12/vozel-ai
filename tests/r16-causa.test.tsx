// @vitest-environment jsdom
// Rodada 16, Fase 2 (Vitral, item 4; decisão do Bruno, 06/10): a lâmina da causa vai até 25 palavras e cabe com a letra
// grande em cada forma; se não couber, o divisor parte em duas antes de a arte encolher a letra.
import React from "react";
import { beforeAll, describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import sharp from "sharp";
import { FORMAS_APROVADAS } from "@/lib/render/formas";
import { gerarIdentidade } from "@/lib/render/identidade";
import { PISO_CORPO } from "@/lib/render/caixas";
import { Arte } from "@/lib/render/templates";
import { TAMANHOS, temaDaMarca } from "@/lib/render/tema";
import { LETRA_GRANDE_CORPO, causaCabeComLetraGrande, ehLaminaDaCausa } from "@/lib/render/causa";
import { dividirLaminas } from "@/lib/motor/divisor";
import { MAX_PALAVRAS_CAUSA } from "@/lib/motor/regua";
import { palavrasDe } from "@/lib/qualidade/medidas";
import { DEMOS } from "@/lib/engine/demo";
import type { BrandProfile, PostGerado } from "@/lib/types";

let FOTO = "";
beforeAll(async () => {
  FOTO = `data:image/jpeg;base64,${(await sharp({ create: { width: 64, height: 80, channels: 3, background: "#3366aa" } }).jpeg().toBuffer()).toString("base64")}`;
});

/**
 * 25 palavras numa frase só. Rodada 16, texto claro (decisão do Bruno, Forja): o teto da causa passou a 20 e o divisor
 * não corta a frase única; a causa de 25 numa frase vai à reescrita, e a arte segue cabendo 25 com a letra grande
 * enquanto ela não volta.
 */
const CAUSA_25 = "A erva amargou porque a água entrou fervendo, perto de cem graus, e queimou a folha; abaixo de oitenta, o mate fica doce até acabar.";
/** 20 palavras em duas frases: o teto da causa no texto claro. */
const CAUSA_20 = "A erva amargou porque a água entrou fervendo e queimou a folha. Abaixo de oitenta graus, o mate fica doce.";
/** 25 palavras compridas, em duas frases: não cabem com a letra grande em toda composição. */
const LONGAS = ["responsabilidades", "administrativamente", "inconstitucionalmente", "desproporcionalmente", "extraordinariamente"];
const CAUSA_LONGA = `${Array.from({ length: 12 }, (_, k) => LONGAS[k % 5]).join(" ")}. Extraordinariamente ${Array.from({ length: 12 }, (_, k) => LONGAS[(k + 2) % 5]).join(" ")}.`;

const b = { ...DEMOS[0].brand, fontes: { titulo: "Inter", corpo: "Inter" } } as BrandProfile;
const marcas = {
  "foto na faixa": { ...b, identidade: { ...gerarIdentidade(b, "erva-mate"), composicao: "foto_faixa" } } as BrandProfile,
  "foto atrás": { ...b, identidade: { ...gerarIdentidade(b, "erva-mate"), composicao: "foto_atras" } } as BrandProfile,
};
const slides = (texto: string, papel: "causa" | null) => [
  { titulo: "A cuia amargou no segundo gole", texto: "" },
  { titulo: "Ela trocou a erva três vezes", texto: "E nada." },
  // Conserto cirúrgico da Forja (item 6): a lâmina da causa conta título e texto; sem título, as N palavras do texto
  // são as N da lâmina, e a régua de 20, 25 e 26 segue a mesma.
  { titulo: "", texto, ...(papel ? { papel } : {}) },
  { titulo: "Teste amanhã", texto: "Água a 75 graus, a chaleira desligada no primeiro chiado." },
  { titulo: "Conta como ficou", texto: "Manda a foto da cuia." },
];
const post = (forma: string, texto = CAUSA_25, papel: "causa" | null = "causa") => ({ ...DEMOS[0].posts[0], template: "capa-gancho", forma, gancho: "A cuia amargou no segundo gole", slides: slides(texto, papel) }) as unknown as PostGerado;

/** O tamanho da letra do corpo da lâmina (o trecho que tem "amargou porque"). */
function letraDoCorpo(html: string): number {
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, "text/html");
  const andar = doc.createTreeWalker(doc.body, 4);
  for (let n = andar.nextNode(); n; n = andar.nextNode()) {
    if (!/amargou|porque|fervendo/.test(n.textContent ?? "")) continue;
    for (let el = n.parentElement; el; el = el.parentElement) {
      const fs = (el.getAttribute("style") ?? "").match(/font-size:([\d.]+)px/)?.[1];
      if (fs) return Number(fs);
    }
  }
  throw new Error("corpo da causa não apareceu");
}

describe("a lâmina da causa (R16, item 4)", () => {
  it("os textos de teste têm 25 palavras e 20, o teto", () => {
    expect(palavrasDe(CAUSA_25)).toHaveLength(25);
    expect(palavrasDe(CAUSA_20)).toHaveLength(MAX_PALAVRAS_CAUSA);
    expect(palavrasDe(CAUSA_LONGA)).toHaveLength(25);
  });

  for (const tamanho of ["feed", "quadrado"] as const) {
    for (const [nomeMarca, brand] of Object.entries(marcas)) {
      for (const forma of FORMAS_APROVADAS.filter((f) => f !== "serie_de_tweets_com_foto")) {
        for (const comFoto of [true, false]) {
          it(`${forma}, ${nomeMarca}, ${tamanho}, ${comFoto ? "com foto" : "sem foto"}: 25 palavras com a letra grande`, () => {
            const { w, h } = TAMANHOS[tamanho];
            const html = renderToStaticMarkup(<Arte post={post(forma)} template="capa-gancho" slide={2} brand={brand} tema={temaDaMarca(brand)} w={w} h={h} logo={null} foto={null} fotos={comFoto ? { "lamina:2": FOTO } : {}} />);
            expect(letraDoCorpo(html)).toBeGreaterThanOrEqual(LETRA_GRANDE_CORPO * (Math.min(w, h) / 1080));
          });
        }
      }
    }
  }

  // R19 (A1, Bruno no B1: "aumentaria a letra"): o piso do corpo subiu de 36 para 40 px, que é a letra grande da causa (LETRA_GRANDE_CORPO). Sem a marca, as
  // 25 palavras descem ao piso e param nele (eram 36 px, abaixo dos 40); a diferença que sobra é a caixa mais alta, que faz a causa caber nessa letra.
  it("sem a marca de causa, as mesmas 25 palavras descem ao piso do corpo (40 px, nunca abaixo); com a marca, a caixa mais alta as comporta", () => {
    const { w, h } = TAMANHOS.feed;
    const brand = marcas["foto na faixa"];
    const html = (papel?: "causa") => renderToStaticMarkup(<Arte post={post("cena_do_grupo_meme", CAUSA_25, papel ?? null)} template="capa-gancho" slide={2} brand={brand} tema={temaDaMarca(brand)} w={w} h={h} logo={null} foto={null} fotos={{ "lamina:2": FOTO }} />);
    expect(letraDoCorpo(html())).toBeLessThanOrEqual(LETRA_GRANDE_CORPO);
    expect(letraDoCorpo(html())).toBeGreaterThanOrEqual(PISO_CORPO * (w / 1080));
    expect(letraDoCorpo(html("causa"))).toBeGreaterThanOrEqual(LETRA_GRANDE_CORPO);
  });

  it("a conta do divisor: 25 palavras comuns cabem; 25 palavras compridas não", () => {
    expect(causaCabeComLetraGrande(CAUSA_25)).toBe(true);
    expect(causaCabeComLetraGrande(CAUSA_LONGA)).toBe(false);
  });

  it("o divisor deixa a causa de até 20 palavras inteira (a lâmina comum com o mesmo texto se divide)", () => {
    const causa = dividirLaminas(post("frase_sobre_foto", CAUSA_20));
    expect(causa.slides).toHaveLength(5);
    expect(ehLaminaDaCausa(causa.slides[2])).toBe(true);
    const comum = dividirLaminas(post("frase_sobre_foto", CAUSA_20, null));
    expect(comum.slides.length).toBeGreaterThan(5);
    // A frase única, mesmo acima de 20, não se corta no meio (fica para a reescrita).
    expect(dividirLaminas(post("frase_sobre_foto")).slides).toHaveLength(5);
  });

  it("acima de 20 palavras, a causa vira duas lâminas: a primeira segue causa, a outra é continuação", () => {
    const longa = `${CAUSA_20} Na chaleira elétrica, desligue no primeiro chiado e espere um minuto.`;
    expect(palavrasDe(longa).length).toBeGreaterThan(MAX_PALAVRAS_CAUSA);
    const p = dividirLaminas(post("frase_sobre_foto", longa));
    expect(p.slides).toHaveLength(6);
    const [a, c] = [p.slides[2], p.slides[3]] as { papel?: string; continua?: true; texto: string; titulo: string }[];
    expect(a.papel).toBe("causa");
    expect(c.papel).toBeUndefined();
    expect(c.continua).toBe(true);
    expect(c.titulo).toBe(a.titulo);
    for (const s of [a, c]) expect(palavrasDe(s.texto).length).toBeLessThanOrEqual(MAX_PALAVRAS_CAUSA);
    // Idempotente: dividir de novo não muda nada (a continuação mede pelo teto da causa).
    expect(dividirLaminas(p)).toEqual(p);
    // A continuação também tem o corpo da causa na arte: a letra grande no meme, o quadro mais apertado.
    const brand = marcas["foto na faixa"];
    const meme = { ...p, forma: "cena_do_grupo_meme", slides: p.slides.map((s, k) => (k === 3 ? { ...s, texto: "Porque fervendo " + s.texto } : s)) } as PostGerado;
    const html = renderToStaticMarkup(<Arte post={meme} template="capa-gancho" slide={3} brand={brand} tema={temaDaMarca(brand)} w={1080} h={1350} logo={null} foto={null} fotos={{ "lamina:3": FOTO }} />);
    expect(letraDoCorpo(html)).toBeGreaterThanOrEqual(LETRA_GRANDE_CORPO);
  });

  it("25 palavras que não cabem com a letra grande: o divisor parte em duas antes de a letra encolher", () => {
    const p = dividirLaminas(post("frase_sobre_foto", CAUSA_LONGA));
    expect(p.slides).toHaveLength(6);
    expect((p.slides[2] as { papel?: string }).papel).toBe("causa");
    expect(p.slides[3].continua).toBe(true);
  });
});
