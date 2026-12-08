// @vitest-environment jsdom
// Rodada 16, Fase 2 (Vitral, item 3; constituição v2, D10): a mesma família de letra do começo ao fim, em todas as
// formas. Bruno, 06/10, imobiliário: «formatação de fontes mudando ao longo dos posts». A causa era o grifo do corpo
// (negrito) desenhado com o arquivo da fonte do título: a palavra grifada trocava de letra no meio da frase.
import React from "react";
import { beforeAll, describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import sharp from "sharp";
import { FORMAS_APROVADAS } from "@/lib/render/formas";
import { gerarIdentidade } from "@/lib/render/identidade";
import { Arte } from "@/lib/render/templates";
import { temaDaMarca } from "@/lib/render/tema";
import { fontesDaArte, type FonteCarregada } from "@/lib/render/fonts";
import { DEMOS } from "@/lib/engine/demo";
import type { BrandProfile, PostGerado } from "@/lib/types";

let FOTO = "";
beforeAll(async () => {
  FOTO = `data:image/jpeg;base64,${(await sharp({ create: { width: 64, height: 80, channels: 3, background: "#3366aa" } }).jpeg().toBuffer()).toString("base64")}`;
});

const marca = (corpo: string) => {
  const b = { ...DEMOS[0].brand, fontes: { titulo: "Inter", corpo } } as BrandProfile;
  return { ...b, identidade: { ...gerarIdentidade(b, "imobiliario"), fonte_titulo: "Archivo Black" } } as BrandProfile;
};

/** Capa, lâmina com grifo no corpo, continuação do divisor, a lâmina da causa (24 palavras), passo e a chamada. */
const SLIDES = [
  { titulo: "Décimo apartamento e vocês ainda brigando no carro?", texto: "" },
  { titulo: "Quinze imóveis num sábado", texto: "Aí o quarto grande de um vira a varanda do outro.", visual: { tipo: "grifo", trecho: "varanda do outro" } },
  { titulo: "Quinze imóveis num sábado", texto: "No fim, ninguém mais sabe o que queria.", continua: true },
  { titulo: "Por que cansa", texto: "Sem saber quanto cabe no orçamento, cada visita vira sonho novo e o casal compara tudo com tudo, sem régua nenhuma.", papel: "causa", visual: { tipo: "grifo", trecho: "sem régua nenhuma" } },
  { titulo: "Passo 2: a conta antes da visita", texto: "A gente senta e fecha o teto do financiamento." },
  { titulo: "Me chama no direct", texto: "Me conta como está a busca de vocês." },
];

const postDa = (forma: string) =>
  forma === "serie_de_tweets_com_foto"
    ? ({ ...DEMOS[0].posts[0], template: "print-x", fio: true, forma, gancho: SLIDES[0].titulo, slides: SLIDES.map((s) => ({ ...s, titulo: "", texto: `${s.titulo}. ${s.texto}`.trim() })) } as unknown as PostGerado)
    : ({ ...DEMOS[0].posts[0], template: "capa-gancho", forma, gancho: SLIDES[0].titulo, slides: SLIDES } as unknown as PostGerado);

interface Letra {
  apelido: string;
  peso: number;
  fs: number;
  texto: string;
}

/** Cada trecho de texto da lâmina com a fonte que ele herda (família pedida, peso e tamanho). */
function letrasDaLamina(html: string): Letra[] {
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, "text/html");
  const out: Letra[] = [];
  const andar = doc.createTreeWalker(doc.body, 4);
  for (let n = andar.nextNode(); n; n = andar.nextNode()) {
    const texto = n.textContent?.trim();
    if (!texto) continue;
    let apelido = "";
    let peso = "";
    let fs = "";
    for (let el = n.parentElement; el; el = el.parentElement) {
      const s = el.getAttribute("style") ?? "";
      apelido ||= s.match(/font-family:([^;]+)/)?.[1]?.trim() ?? "";
      peso ||= s.match(/font-weight:(\d+)/)?.[1] ?? "";
      fs ||= s.match(/font-size:([\d.]+)px/)?.[1] ?? "";
    }
    out.push({ apelido, peso: Number(peso || 400), fs: Number(fs), texto });
  }
  return out;
}

/** A família que o Satori usa: o arquivo registrado com o nome pedido e o peso mais perto. */
function familiaDe(l: Letra, fontes: FonteCarregada[]): string {
  const doNome = fontes.filter((f) => f.name === l.apelido);
  expect(doNome.length, `fonte "${l.apelido}" não registrada (${l.texto})`).toBeGreaterThan(0);
  const f = [...doNome].sort((a, b) => Math.abs(a.weight - l.peso) - Math.abs(b.weight - l.peso))[0];
  return f.familia ?? f.name;
}

const ehContador = (t: string) => /^\/?\s*\d{1,2}$|^\/ \d{2}$/.test(t);

describe("a mesma família de letra da capa ao fim, em cada forma (R16, D10)", () => {
  for (const corpo of ["Inter", "Instrument Sans"]) {
    for (const forma of FORMAS_APROVADAS) {
      it(`${forma}, corpo ${corpo}`, async () => {
        const brand = marca(corpo);
        const post = postDa(forma);
        const fontes = await fontesDaArte(post, brand);
        const porLamina = SLIDES.map((_, i) => {
          const html = renderToStaticMarkup(
            <Arte post={post} template={post.template} slide={i} brand={brand} tema={temaDaMarca(brand)} w={1080} h={1350} logo={null} foto={i === 0 ? FOTO : null} fotos={{ [`lamina:${i}`]: FOTO }} />,
          );
          return letrasDaLamina(html).map((l) => ({ ...l, familia: familiaDe(l, fontes) }));
        });
        const todas = porLamina.flat();
        expect(todas.length).toBeGreaterThan(10);

        // 1. O post inteiro usa no máximo duas famílias (a do título e a do corpo).
        const familias = new Set(todas.map((l) => l.familia));
        expect(familias.size, `${forma}: ${[...familias].join(", ")}`).toBeLessThanOrEqual(2);

        // 2. O corpo nunca troca de família no meio da frase: o grifo (negrito) é da mesma família do resto do texto.
        if (post.template !== "print-x") {
          const doCorpo = new Set(todas.filter((l) => l.apelido === "Corpo").map((l) => l.familia));
          expect([...doCorpo], forma).toEqual([corpo]);
          // R19 (A1, Bruno no B1: "Quem tem medo pensa" muito pequena, e o post mudava de família no meio): a frase grande do grifo sai inteira na letra do
          // título da marca (era a do corpo). O que a R16 impede continua impedido: a palavra grifada nunca troca de família no meio da frase. Por isso a
          // prova é a família do trecho grifado igual à do resto da MESMA frase, seja a do título ou a do corpo, e não mais "o grifo está em Corpo".
          // O meme não grifa o corpo (a faixa de cima é texto liso); as outras formas grifam.
          if (forma !== "cena_do_grupo_meme") {
            for (const { trecho, resto } of [{ trecho: /varanda/, resto: /quarto/ }, { trecho: /régua/, resto: /orçamento/ }]) {
              const grifo = todas.filter((l) => trecho.test(l.texto));
              const demais = todas.filter((l) => resto.test(l.texto));
              expect(grifo.length, `${forma}: o grifo do corpo apareceu (${trecho})`).toBeGreaterThan(0);
              expect(demais.length, `${forma}: o resto da frase apareceu (${resto})`).toBeGreaterThan(0);
              expect(new Set([...grifo, ...demais].map((l) => l.familia)).size, `${forma}: a frase do grifo troca de família no meio (${[...grifo, ...demais].map((l) => `${l.texto}:${l.familia}`).join(", ")})`).toBe(1);
            }
          }
        }

        // 3. A frase principal de cada lâmina (o maior texto, fora o contador) tem a mesma família da capa ao fim. A
        // continuação do divisor (lâmina 3) não tem título desde a opção A do Bruno (R16): o que ela mostra é o corpo, na
        // família do corpo das outras lâminas.
        const principal = porLamina.map((ls) => [...ls].filter((l) => !ehContador(l.texto)).sort((a, b) => b.fs - a.fs)[0]?.familia);
        const semContinuacao = principal.filter((_, i) => !SLIDES[i].continua);
        expect(new Set(semContinuacao).size, `${forma}: ${principal.join(" → ")}`).toBe(1);
        if (post.template !== "print-x") {
          const corpoDaContinuacao = porLamina[2].filter((l) => /ninguém|queria/.test(l.texto)).map((l) => l.familia);
          expect(corpoDaContinuacao.length, forma).toBeGreaterThan(0);
          expect(new Set(corpoDaContinuacao), forma).toEqual(new Set([corpo]));
        }
      });
    }
  }
});
