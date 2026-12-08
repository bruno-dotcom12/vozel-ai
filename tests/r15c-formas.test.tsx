// Rodada 15C, Fase 3 (mudança do Bruno, 05/10 à noite): cada forma aprovada (data/referencias-bruno/formas-aprovadas.json)
// tem desenho na arte, com os tokens da identidade da marca.
import React from "react";
import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { ImageResponse } from "next/og";
import sharp from "sharp";
import { FORMAS_APROVADAS, desenhoDaForma, formaDoPost } from "@/lib/render/formas";
import { gerarIdentidade, type IdentidadeVisual } from "@/lib/render/identidade";
import { Arte } from "@/lib/render/templates";
import { temaDaMarca, TAMANHOS } from "@/lib/render/tema";
import { fontesDaMarca } from "@/lib/render/fonts";
import { DEMOS } from "@/lib/engine/demo";
import type { BrandProfile, PostGerado } from "@/lib/types";

let FOTO = "";
beforeAll(async () => {
  FOTO = `data:image/jpeg;base64,${(await sharp({ create: { width: 64, height: 80, channels: 3, background: "#3366aa" } }).jpeg().toBuffer()).toString("base64")}`;
});

const b = { ...DEMOS[0].brand, dominio: "patamansa.com.br", fontes: { ...DEMOS[0].brand.fontes, titulo: "Inter" } } as BrandProfile;
const marca = (extra: Partial<IdentidadeVisual> = {}) => ({ ...b, identidade: { ...gerarIdentidade(b, "pets"), composicao: "foto_faixa", ...extra } }) as BrandProfile;
const post = (forma: string | undefined, slides = [
  { titulo: "Tutor: ele não faz nada", texto: "" },
  { titulo: "Passo 2: leve a guia curta", texto: "Ela segura sem puxar o pescoço" },
  { titulo: "Manda para quem passeia todo dia", texto: "" },
]) => ({ ...DEMOS[0].posts[0], template: "capa-gancho", gancho: slides[0].titulo, slides, forma }) as unknown as PostGerado;
const html = (p: PostGerado, slide: number, brand = marca(), fotos: Record<string, string> = {}) =>
  renderToStaticMarkup(<Arte post={p} template="capa-gancho" slide={slide} brand={brand} tema={temaDaMarca(brand)} w={1080} h={1350} logo={null} foto={slide === 0 ? FOTO : null} fotos={fotos} />);
const fotoCheia = /width:1080px;height:1350px;object-fit:cover/;

describe("as formas aprovadas na arte", () => {
  it("os 7 ids do arquivo do Bruno são os mesmos da arte; forma desconhecida não muda nada", () => {
    const arquivo = JSON.parse(readFileSync(path.join(process.cwd(), "data/referencias-bruno/formas-aprovadas.json"), "utf8")) as { formas: { id: string }[] };
    expect([...FORMAS_APROVADAS].sort()).toEqual(arquivo.formas.map((f) => f.id).sort());
    expect(formaDoPost({ forma: "outra" })).toBeNull();
    expect(desenhoDaForma({})).toEqual({ composicao: null, passoGrande: false });
  });

  it("meme: a situação em cima, numa faixa lisa, e a foto embaixo, na capa e no miolo", () => {
    const capa = html(post("cena_do_grupo_meme"), 0);
    expect(capa).toMatch(/object-fit:cover/);
    expect(capa).not.toMatch(fotoCheia);
    expect(capa).toMatch(/>faz<\/div>/);
    const meio = html(post("cena_do_grupo_meme"), 1, marca(), { "lamina:1": FOTO });
    expect(meio).toMatch(/object-fit:cover/);
    expect(meio).toContain("Ela segura sem puxar o pescoço");
  });

  it("frase sobre foto: a foto inteira atrás do texto, mesmo com identidade de foto na faixa", () => {
    // R16 (Bruno, amostra v2: "a frase com imagem no fundo, como nos outros"): toda capa com foto, com ou sem forma.
    expect(html(post(undefined), 0)).toMatch(fotoCheia);
    expect(html(post("frase_sobre_foto"), 0)).toMatch(fotoCheia);
  });

  it("emoção em série: a frase no meio da foto, com véu leve por igual (até 55%)", () => {
    const h = html(post("emocao_em_serie"), 0);
    expect(h).toMatch(fotoCheia);
    const veu = h.match(/linear-gradient\(to top,[^;"]*/)?.[0] ?? "";
    const alfas = [...veu.matchAll(/rgba\(\d+, ?\d+, ?\d+, ?(0?\.\d+|0|1)\)/g)].map((m) => Number(m[1]));
    expect(alfas.length).toBeGreaterThanOrEqual(4);
    expect(Math.max(...alfas)).toBeLessThanOrEqual(0.55);
    expect(Math.min(...alfas)).toBeGreaterThan(0.3);
  });

  it("passo a passo com imagem: o número do passo grande; sem a forma, o rótulo pequeno de antes", () => {
    const com = html(post("passo_a_passo_com_imagem"), 1, marca(), { "lamina:1": FOTO });
    expect(com).toMatch(/font-size:150px[^"]*">02<\/div>/);
    const sem = html(post(undefined), 1, marca(), { "lamina:1": FOTO });
    expect(sem).toContain("PASSO 2");
  });

  it("toda forma desenha a capa e o miolo com foto sem erro, com a fonte da marca", async () => {
    const { w, h } = TAMANHOS.feed;
    for (const forma of FORMAS_APROVADAS) {
      const m = marca({ fonte_titulo: "Archivo Black" });
      const fonts = await fontesDaMarca("Inter", "Inter", "", m.identidade);
      for (const slide of [0, 1]) {
        const r = new ImageResponse(<Arte post={post(forma)} template="capa-gancho" slide={slide} brand={m} tema={temaDaMarca(m)} w={w} h={h} logo={null} foto={slide === 0 ? FOTO : null} fotos={{ "lamina:1": FOTO }} />, { width: w, height: h, fonts });
        expect((await r.arrayBuffer()).byteLength, `${forma} ${slide}`).toBeGreaterThan(1000);
      }
    }
  }, 120_000);
});
