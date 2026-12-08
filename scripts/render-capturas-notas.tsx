// Desenha posts antigos das notas do Bruno (data/qualidade/notas-bruno-r8b.json) com os moldes de hoje e, se
// passar um templates.tsx antigo, também com ele, lado a lado. Sem IA e sem rede (fotos das capas vêm da cópia local).
// Uso:
//   mkdir -p node_modules/.cache/capturas
//   (echo 'import React from "react";'; git show HEAD:src/lib/render/templates.tsx | sed -e 's#from "\./#from "@/lib/render/#' \
//     -e "s#from \"@/#from \"$PWD/src/#") > node_modules/.cache/capturas/templates-antes.tsx
//   npx tsx --tsconfig tsconfig.json scripts/render-capturas-notas.tsx docs/pesquisa/capturas-r10 \
//     node_modules/.cache/capturas/templates-antes.tsx 39 61 56 47 40 88 68 52
// (a cópia antiga fica dentro do projeto para achar o react; os imports viram caminho absoluto do src.)
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { createElement, type ComponentType } from "react";
import { ImageResponse } from "next/og";
import sharp from "sharp";
import { Arte, totalDeImagens, type ArteProps } from "../src/lib/render/templates";
import { temaDaMarca, TAMANHOS, tamanhoPadrao } from "../src/lib/render/tema";
import { fontesDaMarca } from "../src/lib/render/fonts";
import { mede } from "../src/lib/render/mede";
import type { BrandProfile, PostGerado } from "../src/lib/types";

const [saida = "docs/pesquisa/capturas-r10", antigo, ...ids] = process.argv.slice(2);
mkdirSync(saida, { recursive: true });

type Nota = { id: number; nota: number; mudaria: string; item: { marca: string; arte?: { post: PostGerado; brand: BrandProfile; foto?: string } } };
const NOTAS = JSON.parse(readFileSync("data/qualidade/notas-bruno-r8b.json", "utf8")) as Nota[];

/** Foto da capa: o caminho r2:qualidade/notas-r8/retratos/x.jpg tem cópia local em founders-ficticios/fotos. */
function fotoLocal(chave?: string): string | null {
  const nome = chave?.match(/retratos\/([\w-]+\.jpg)$/)?.[1];
  const arq = nome && path.join("data/qualidade/founders-ficticios/fotos", nome);
  return arq && existsSync(arq) ? `data:image/jpeg;base64,${readFileSync(arq).toString("base64")}` : null;
}

const slug = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 24);

async function main() {
  const ArteAntiga = antigo ? ((await import(path.resolve(antigo))).Arte as ComponentType<ArteProps>) : null;
  const relatorio: string[] = [];
  for (const id of ids.map(Number)) {
    const nota = NOTAS.find((n) => n.id === id);
    if (!nota?.item.arte) continue;
    const { post } = nota.item.arte;
    const brand = { ...nota.item.arte.brand, paleta: { ...nota.item.arte.brand.paleta, todas: [] } } as unknown as BrandProfile;
    const foto = fotoLocal(nota.item.arte.foto);
    const fonts = await fontesDaMarca(brand.fontes.titulo, brand.fontes.corpo, "");
    const { w, h } = TAMANHOS[tamanhoPadrao(post.rede_principal, post.template === "capa-gancho")];
    const total = totalDeImagens(post.template, post);
    const base = `${id}-${slug(nota.item.marca)}-${post.template}`;
    const linhas: Buffer[][] = [];
    for (const [versao, Comp] of [["antes", ArteAntiga], ["depois", Arte]] as const) {
      if (!Comp) continue;
      const pngs: Buffer[] = [];
      for (let s = 0; s < total; s++) {
        const props: ArteProps = { post, template: post.template, slide: s, brand, tema: temaDaMarca(brand), w, h, logo: null, foto: s === 0 ? foto : null };
        const png = Buffer.from(await new ImageResponse(createElement(Comp, props), { width: w, height: h, fonts }).arrayBuffer());
        writeFileSync(path.join(saida, `${base}-${versao}-s${s + 1}.png`), png);
        pngs.push(png);
      }
      linhas.push(pngs);
    }
    // Folha de comparação: antes em cima, depois embaixo, cada lâmina a 360 px de largura.
    const lado = 360, alto = Math.round((lado * h) / w), vao = 16;
    const largura = total * lado + (total + 1) * vao, altura = linhas.length * alto + (linhas.length + 1) * vao;
    const composicao = await Promise.all(
      linhas.flatMap((pngs, l) => pngs.map(async (png, k) => ({ input: await sharp(png).resize(lado, alto).toBuffer(), left: vao + k * (lado + vao), top: vao + l * (alto + vao) }))),
    );
    await sharp({ create: { width: largura, height: altura, channels: 3, background: "#e9e7e2" } }).composite(composicao).png().toFile(path.join(saida, `${base}-comparativo.png`));
    const estouros = mede(post, post.template, { nome: brand.nome, arroba: brand.handles.x ?? brand.handles.instagram });
    relatorio.push(`- nota ${id}, ${nota.item.marca} (${post.template}, nota ${nota.nota}): ${base}-comparativo.png${estouros.length ? `; mede: ${estouros.map((e) => e.aviso).join("; ")}` : ""}`);
  }
  console.log(relatorio.join("\n"));
}
main();
