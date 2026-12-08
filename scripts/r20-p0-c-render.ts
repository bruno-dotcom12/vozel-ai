/** Comparação inteiramente local: rascunhos, fotos e fontes congelados, sem geração. */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { createElement } from "react";
import { ImageResponse } from "next/og";
import sharp from "sharp";
import { Arte, totalDeImagens } from "@/lib/render/templates";
import { temaDaMarca, TAMANHOS, tamanhoPadrao } from "@/lib/render/tema";
import { dnaDoPost, familiasDaPlanta, fontesDaPlanta, origemDaContinuacao } from "@/lib/render/planta";
import { FONTES_EMBUTIDAS, type FonteCarregada } from "@/lib/render/fonts";
import { medirLuz } from "@/lib/render/fotos-arte";
import type { Analise } from "@/lib/types";

const origem = "data/qualidade/r20/amostra/recallo";
const destino = "data/qualidade/r20/p0-c";
const analise = JSON.parse(readFileSync(`${origem}/analise.json`, "utf8")).analise as Analise;
const fonteDir = `${destino}/fontes`;
const ab = (b: Buffer) => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
const sha = (b: Buffer) => createHash("sha256").update(b).digest("hex");
// Qualquer tentativa de rede (incluindo fonte, logo ou modelo) é erro durante a comparação.
globalThis.fetch = async () => { throw new Error("Render P0-C: rede proibida"); };

function fonts(post: Analise["posts"][number]): FonteCarregada[] {
  const dna = dnaDoPost(post);
  const familias = dna ? familiasDaPlanta({ fontes: fontesDaPlanta(dna, analise.brand) })
    : [{ familia: "Outfit", pesos: [400, 500, 600, 700, 800, 900] }];
  const out: FonteCarregada[] = [];
  for (const { familia, pesos } of familias) for (const peso of pesos) {
    const arquivos = FONTES_EMBUTIDAS[familia];
    const pesoArquivo = arquivos && Object.keys(arquivos).map(Number).sort((a, b) => Math.abs(a - peso) - Math.abs(b - peso))[0];
    const arquivo = familia === "Outfit" ? `${fonteDir}/Outfit-${peso}.ttf`
      : arquivos && pesoArquivo ? `assets/fonts/${arquivos[pesoArquivo as 400]}` : null;
    if (!arquivo) throw new Error(`Fonte sem arquivo local: ${familia}/${peso}`);
    out.push({ name: familia, data: ab(readFileSync(arquivo)), weight: peso as FonteCarregada["weight"], style: "normal", familia });
  }
  // Aliases da arte sem DNA. Mesma Outfit real nos dois braços.
  if (!dna) for (const name of ["Titulo", "Corpo"]) for (const peso of [400, 500, 600, 700, 800, 900])
    out.push({ name, data: ab(readFileSync(`${fonteDir}/Outfit-${peso}.ttf`)), weight: peso as FonteCarregada["weight"], style: "normal", familia: "Outfit" });
  return out;
}

async function main() {
  const registros = [];
  for (const post of analise.posts) {
    const resultado = JSON.parse(readFileSync(`${origem}/imagens-${post.id}.json`, "utf8"));
    const mapa = { ...resultado.fotos_laminas, ...(resultado.capa?.url ? { "0": resultado.capa.url } : {}) };
    const fotos: Record<string, string> = {};
    for (const [i, url] of Object.entries(mapa)) {
      if (typeof url !== "string" || !url.startsWith("local:")) throw new Error("Foto não congelada");
      const rel = url.slice(url.indexOf("data/qualidade/r20/amostra/"));
      fotos[`lamina:${i}`] = `data:image/jpeg;base64,${readFileSync(rel).toString("base64")}`;
    }
    post.slides.forEach((s, i) => { const o = s.continua ? origemDaContinuacao(post.slides, i) : i; if (o !== i && o > 0 && !fotos[`lamina:${i}`]) fotos[`lamina:${i}`] = fotos[`lamina:${o}`]; });
    const { w, h } = TAMANHOS[tamanhoPadrao(post.rede_principal, post.template === "capa-gancho", post.viral_origem?.dna?.quadro)];
    const foto = fotos["lamina:0"] ?? null, luz = await medirLuz(fotos, { w, h }, foto);
    for (let slide = 0; slide < totalDeImagens(post.template, post); slide++) {
      const renders: Record<string, Buffer> = {};
      for (const [braco, chave] of [["ausente", ""], ["antes", "0"], ["depois", "1"]]) {
        if (braco === "ausente") delete process.env.PRIMARIA_NA_ARTE;
        else process.env.PRIMARIA_NA_ARTE = chave;
        const props = { post, template: post.template, slide, brand: analise.brand, tema: temaDaMarca(analise.brand), w, h, logo: null, foto: slide === 0 ? foto : null, fotos, luz };
        renders[braco] = Buffer.from(await new ImageResponse(createElement(Arte, props), { width: w, height: h, fonts: fonts(post) }).arrayBuffer());
        if (braco !== "ausente") { mkdirSync(`${destino}/${braco}`, { recursive: true }); writeFileSync(`${destino}/${braco}/${post.id}-s${slide + 1}.png`, renders[braco]); }
      }
      const raw0 = await sharp(renders.ausente).raw().toBuffer(), raw1 = await sharp(renders.antes).raw().toBuffer();
      if (!raw0.equals(raw1)) throw new Error("Chave ausente versus zero alterou pixels");
      registros.push({ post: post.id, slide: slide + 1, w, h, pixelsAusenteZeroIguais: true, antesSha256: sha(renders.antes), depoisSha256: sha(renders.depois), mudou: !renders.antes.equals(renders.depois) });
    }
  }
  writeFileSync(`${destino}/comparacao.json`, JSON.stringify({ custoIA: 0, analiseSha256: sha(readFileSync(`${origem}/analise.json`)), logo: "Não congelado; omitido igualmente nos dois braços", registros }, null, 2) + "\n");
  console.log(`P0-C: ${registros.length} lâminas antes/depois; ausente/zero pixel idêntico; IA US$0.`);
}
main().catch(e => { console.error(e); process.exitCode = 1; });
