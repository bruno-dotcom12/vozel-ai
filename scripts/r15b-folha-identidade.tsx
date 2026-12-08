// Rodada 15B, H (prova): folha com 3 marcas lado a lado, antes (o mesmo desenho para todas: faixa, "DESLIZE" e barra) e
// depois (a identidade visual gerada pelo nicho e pelas cores e gravada na marca). Sem IA, sem rede: os posts e as marcas
// da amostra da R15 (data/qualidade/r15/amostra/pautas), desenhados pela arte sem DNA.
//
//   npx tsx scripts/r15b-folha-identidade.tsx   →  data/qualidade/r15b/identidade/
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import React from "react";
import { ImageResponse } from "next/og";
import sharp from "sharp";
import { Arte } from "@/lib/render/templates";
import { temaDaMarca, TAMANHOS } from "@/lib/render/tema";
import { fontesDaMarca } from "@/lib/render/fonts";
import { comIdentidade } from "@/lib/render/identidade";
import type { BrandProfile, PostGerado } from "@/lib/types";

const RAIZ = process.cwd();
const PASTA = path.join(RAIZ, "data/qualidade/r15b/identidade");
const MARCAS = [
  { nicho: "saas-b2b", id: "r15-ab5cee9758" },
  { nicho: "imobiliario", id: "r15-f7a5ac0381" },
  { nicho: "pets", id: "r15-1f29a463b0" },
];
const LADO = { w: 360, h: 450 };

const hash = (s: string) => createHash("sha1").update(s).digest("hex").slice(0, 10);

async function desenhar(post: PostGerado, brand: BrandProfile, slide: number): Promise<Buffer> {
  const { w, h } = TAMANHOS.feed;
  const fonts = await fontesDaMarca(brand.fontes.titulo, brand.fontes.corpo, "", brand.identidade);
  const r = new ImageResponse(<Arte post={post} template={post.template} slide={slide} brand={brand} tema={temaDaMarca(brand)} w={w} h={h} logo={null} foto={null} />, { width: w, height: h, fonts });
  return Buffer.from(await r.arrayBuffer());
}

const rotulo = (texto: string, w: number, h: number, fs = 22) =>
  Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="100%" height="100%" fill="#ffffff"/><text x="12" y="${h / 2 + fs / 3}" font-family="Helvetica, Arial" font-size="${fs}" font-weight="700" fill="#16130f">${texto.replace(/&/g, "&amp;")}</text></svg>`);

async function principal() {
  mkdirSync(PASTA, { recursive: true });
  const linhas: { nome: string; descricao: string; antes: Buffer[]; depois: Buffer[] }[] = [];
  const resumo: Record<string, unknown>[] = [];
  for (const m of MARCAS) {
    const pauta = JSON.parse(readFileSync(path.join(RAIZ, "data/qualidade/r15/amostra/pautas", `${m.nicho}.json`), "utf8"));
    const a = pauta.analise;
    const post = (a.posts as PostGerado[]).find((p) => `r15-${hash(`${m.nicho}|${p.id}`)}` === m.id)!;
    const base = { ...a.brand, paleta: { ...a.brand.paleta, todas: [] }, fontes: { ...a.brand.fontes, titulo: a.brand.fontes?.titulo || "Inter", corpo: a.brand.fontes?.corpo || "Inter" } } as BrandProfile;
    const antes = { ...base, identidade: undefined } as BrandProfile;
    const depois = comIdentidade(base, m.nicho) as BrandProfile;
    const slides = [0, 1, post.slides.length - 1];
    const id = depois.identidade!;
    const descricao = `${id.fonte_titulo} · ${id.assinatura} · "${id.chamada}" · base ${id.base} · capa ${id.capa} · acento ${id.acento}`;
    resumo.push({ marca: base.nome, nicho: m.nicho, post: m.id, identidade: id });
    const lin = { nome: base.nome, descricao, antes: [] as Buffer[], depois: [] as Buffer[] };
    for (const s of slides) {
      const [x, y] = await Promise.all([desenhar(post, antes, s), desenhar(post, depois, s)]);
      writeFileSync(path.join(PASTA, `${m.id}-antes-s${s + 1}.png`), x);
      writeFileSync(path.join(PASTA, `${m.id}-depois-s${s + 1}.png`), y);
      lin.antes.push(await sharp(x).resize(LADO.w, LADO.h).png().toBuffer());
      lin.depois.push(await sharp(y).resize(LADO.w, LADO.h).png().toBuffer());
    }
    linhas.push(lin);
    console.log(`${base.nome}: ${descricao}`);
  }
  // A folha: uma linha por marca; à esquerda o antes (3 lâminas), à direita o depois (3 lâminas).
  const gap = 16;
  const topo = 56;
  const legenda = 40;
  const colW = 3 * LADO.w + 2 * gap;
  const W = 2 * colW + 3 * gap + 40;
  const H = topo + linhas.length * (legenda + LADO.h + gap) + gap;
  const camadas: import("sharp").OverlayOptions[] = [
    { input: rotulo("ANTES: o mesmo desenho para todas as marcas", colW, topo, 26), left: gap, top: 0 },
    { input: rotulo("DEPOIS: a identidade de cada marca (gravada)", colW, topo, 26), left: colW + 2 * gap + 40, top: 0 },
  ];
  linhas.forEach((l, k) => {
    const y = topo + k * (legenda + LADO.h + gap);
    camadas.push({ input: rotulo(l.nome, colW, legenda), left: gap, top: y });
    camadas.push({ input: rotulo(l.descricao, colW, legenda, 17), left: colW + 2 * gap + 40, top: y });
    l.antes.forEach((b, j) => camadas.push({ input: b, left: gap + j * (LADO.w + gap), top: y + legenda }));
    l.depois.forEach((b, j) => camadas.push({ input: b, left: colW + 2 * gap + 40 + j * (LADO.w + gap), top: y + legenda }));
  });
  await sharp({ create: { width: W, height: H, channels: 3, background: "#ffffff" } }).composite(camadas).png().toFile(path.join(PASTA, "folha.png"));
  writeFileSync(path.join(PASTA, "identidades.json"), JSON.stringify(resumo, null, 1) + "\n");
  console.log(`folha em ${path.relative(RAIZ, path.join(PASTA, "folha.png"))}`);
}

principal().catch((e) => {
  console.error(e);
  process.exit(1);
});
