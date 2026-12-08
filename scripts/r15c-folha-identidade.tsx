// Rodada 15C, Fase 2 (Vitral, prova sem custo): folha com 3 marcas de nichos diferentes, antes (o desenho de antes,
// igual para todas) e depois (a identidade que nasce das fichas das referências do Bruno, uma marca de cada vez, com a
// distância mínima entre elas), e a régua de legibilidade de cada lâmina. Sem IA e sem gerar imagem: as fotos são as que
// a amostra da R15 já tem (data/qualidade/r15/amostra/imagens), só para mostrar o desenho com foto.
//
//   npx tsx scripts/r15c-folha-identidade.tsx   →  data/qualidade/r15c/identidade/
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import React from "react";
import { ImageResponse } from "next/og";
import sharp from "sharp";
import { contrastRatio } from "@/lib/color";
import { Arte } from "@/lib/render/templates";
import { temaDaMarca, TAMANHOS } from "@/lib/render/tema";
import { fontesDaMarca } from "@/lib/render/fonts";
import { PISO_CORPO, contarPalavras } from "@/lib/render/caixas";
import { afastadasEntreSi, distancia, gerarIdentidade, type IdentidadeVisual } from "@/lib/render/identidade";
import { FICHAS } from "@/lib/render/fichas-design";
import { mede } from "@/lib/render/mede";
import type { BrandProfile, PostGerado } from "@/lib/types";

const RAIZ = process.cwd();
const PASTA = path.join(RAIZ, "data/qualidade/r15c/identidade");
const IMG = path.join(RAIZ, "data/qualidade/r15/amostra/imagens/ia");
const MARCAS = [
  { nicho: "saas-b2b", id: "r15-ab5cee9758", foto: "saas-b2b/d17bf1798cf1ea68e5ec206e8ed85290.jpg" },
  { nicho: "imobiliario", id: "r15-f7a5ac0381", foto: "imobiliario/571fb0e16058f895ac9ab08ac98885bd.jpg" },
  { nicho: "pets", id: "r15-1f29a463b0", foto: "pets/501d5a9beada07b5a15b592d2a84de1c.jpg" },
];
const LADO = { w: 300, h: 375 };
const hash = (s: string) => createHash("sha1").update(s).digest("hex").slice(0, 10);

async function desenhar(post: PostGerado, brand: BrandProfile, slide: number, foto: string | null, fotos: Record<string, string>): Promise<Buffer> {
  const { w, h } = TAMANHOS.feed;
  const fonts = await fontesDaMarca(brand.fontes.titulo, brand.fontes.corpo, "", brand.identidade);
  const r = new ImageResponse(<Arte post={post} template={post.template} slide={slide} brand={brand} tema={temaDaMarca(brand)} w={w} h={h} logo={null} foto={slide === 0 ? foto : null} fotos={fotos} />, { width: w, height: h, fonts });
  return Buffer.from(await r.arrayBuffer());
}

const rotulo = (texto: string, w: number, h: number, fs = 22) =>
  Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="100%" height="100%" fill="#ffffff"/><text x="12" y="${h / 2 + fs / 3}" font-family="Helvetica, Arial" font-size="${fs}" font-weight="700" fill="#16130f">${texto.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</text></svg>`);

async function principal() {
  mkdirSync(PASTA, { recursive: true });
  const linhas: { nome: string; descricao: string; antes: Buffer[]; depois: Buffer[] }[] = [];
  const resumo: Record<string, unknown>[] = [];
  const regua: string[] = ["# Régua de legibilidade (R15C, Fase 2)", "", `Piso do corpo: ${PISO_CORPO} px em 1080 de largura. Contraste: o menor par texto e fundo do tema da marca (4,5 é o mínimo para corpo).`, ""];
  const feitas: IdentidadeVisual[] = [];
  for (const m of MARCAS) {
    const pauta = JSON.parse(readFileSync(path.join(RAIZ, "data/qualidade/r15/amostra/pautas", `${m.nicho}.json`), "utf8"));
    const a = pauta.analise;
    const post = (a.posts as PostGerado[]).find((p) => `r15-${hash(`${m.nicho}|${p.id}`)}` === m.id)!;
    const base = { ...a.brand, paleta: { ...a.brand.paleta, todas: [] }, fontes: { ...a.brand.fontes, titulo: a.brand.fontes?.titulo || "Inter", corpo: a.brand.fontes?.corpo || "Inter" } } as BrandProfile;
    const antes = { ...base, identidade: undefined } as BrandProfile;
    const id = gerarIdentidade(base, m.nicho, feitas);
    feitas.push(id);
    const depois = { ...base, identidade: id } as BrandProfile;
    const foto = `data:image/jpeg;base64,${(await sharp(path.join(IMG, m.foto)).resize(1080, 1350, { fit: "cover" }).jpeg({ quality: 86 }).toBuffer()).toString("base64")}`;
    // A lâmina 2 com foto (a mesma da capa, só para mostrar o desenho do miolo com imagem).
    const fotos = { "lamina:1": foto };
    const slides = [0, 1, post.slides.length - 1];
    const refs = id.referencias.map((r) => `@${FICHAS.find((f) => f.ref_id === r)?.usuario ?? r}`).join(", ");
    const descricao = `${id.fonte_titulo} · ${id.composicao === "foto_atras" ? "foto atrás" : "foto na faixa"} · grifo ${id.grifo} · ${id.assinatura} · ${id.alinhamento}`;
    resumo.push({ marca: base.nome, nicho: m.nicho, post: m.id, identidade: id, fichas: refs });
    const lin = { nome: `${base.nome} (${m.nicho})`, descricao, antes: [] as Buffer[], depois: [] as Buffer[] };
    for (const s of slides) {
      const [x, y] = await Promise.all([desenhar(post, antes, s, foto, {}), desenhar(post, depois, s, foto, fotos)]);
      writeFileSync(path.join(PASTA, `${m.id}-antes-s${s + 1}.png`), x);
      writeFileSync(path.join(PASTA, `${m.id}-depois-s${s + 1}.png`), y);
      lin.antes.push(await sharp(x).resize(LADO.w, LADO.h).png().toBuffer());
      lin.depois.push(await sharp(y).resize(LADO.w, LADO.h).png().toBuffer());
    }
    linhas.push(lin);
    // A régua: palavras de corpo por lâmina, o que a medição acusa e o contraste mínimo do tema.
    const t = temaDaMarca(depois);
    const pares: [string, string, string][] = [["tinta no papel", t.tintaNoPapel, t.papel], ["apoio no papel", t.mutedNoPapel, t.papel], ["texto na cor", t.naPrimaria, t.primaria], ["apoio na cor", t.mutedNaPrimaria, t.primaria]];
    const estouros = mede(post as never, post.template);
    regua.push(`## ${base.nome} (${m.nicho})`, "", `Identidade: ${descricao}. Nasceu das fichas de ${refs}.`, "");
    regua.push("| Lâmina | Palavras de corpo | Medição |", "|---|---|---|");
    post.slides.forEach((sl, k) => {
      const e = estouros.filter((x) => x.slide === k).map((x) => x.aviso);
      regua.push(`| ${k + 1} | ${contarPalavras(sl.texto)} | ${e.length ? e.join("; ") : "cabe com corpo de 36 px ou mais"} |`);
    });
    regua.push("", `Contraste mínimo: ${pares.map(([n, a1, b1]) => `${n} ${contrastRatio(a1, b1).toFixed(1)}`).join(", ")}.`, "");
    console.log(`${base.nome}: ${descricao} (fichas ${refs})`);
  }
  regua.push(`Distância entre as três (campos de categoria diferentes, mínimo 3, um deles visível de longe: fonte, grifo ou composição): ${feitas.map((x, i) => feitas.slice(i + 1).map((y, j) => `${i + 1}x${i + j + 2} = ${distancia(x, y)}${afastadasEntreSi(x, y) ? "" : " (sem campo visível)"}`)).flat().join(", ")}.`);
  const gap = 14;
  const topo = 52;
  const legenda = 38;
  const colW = 3 * LADO.w + 2 * gap;
  const W = 2 * colW + 3 * gap + 40;
  const H = topo + linhas.length * (legenda + LADO.h + gap) + gap;
  const camadas: import("sharp").OverlayOptions[] = [
    { input: rotulo("ANTES: o mesmo desenho para todas as marcas", colW, topo, 24), left: gap, top: 0 },
    { input: rotulo("DEPOIS: a identidade nasce das fichas do Bruno", colW, topo, 24), left: colW + 2 * gap + 40, top: 0 },
  ];
  linhas.forEach((l, k) => {
    const y = topo + k * (legenda + LADO.h + gap);
    camadas.push({ input: rotulo(l.nome, colW, legenda, 20), left: gap, top: y });
    camadas.push({ input: rotulo(l.descricao, colW, legenda, 16), left: colW + 2 * gap + 40, top: y });
    l.antes.forEach((b, j) => camadas.push({ input: b, left: gap + j * (LADO.w + gap), top: y + legenda }));
    l.depois.forEach((b, j) => camadas.push({ input: b, left: colW + 2 * gap + 40 + j * (LADO.w + gap), top: y + legenda }));
  });
  await sharp({ create: { width: W, height: H, channels: 3, background: "#ffffff" } }).composite(camadas).png().toFile(path.join(PASTA, "folha.png"));
  writeFileSync(path.join(PASTA, "identidades.json"), JSON.stringify(resumo, null, 1) + "\n");
  writeFileSync(path.join(PASTA, "regua.md"), regua.join("\n") + "\n");
  console.log(`folha e régua em ${path.relative(RAIZ, PASTA)}`);
}

principal().catch((e) => {
  console.error(e);
  process.exit(1);
});
