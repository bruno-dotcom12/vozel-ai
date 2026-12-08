/** TREINO visual: mesmos textos, fotos e fontes congelados. Sem rede ou geração. */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { createElement } from "react";
import { ImageResponse } from "next/og";
import sharp from "sharp";
import { Arte, totalDeImagens } from "@/lib/render/templates";
import { TAMANHOS, tamanhoPadrao, temaDaMarca } from "@/lib/render/tema";
import { origemDaContinuacao } from "@/lib/render/planta";
import { medirLuz } from "@/lib/render/fotos-arte";
import { fontesBanca, escaparBanca, textoParticipante } from "./r20-banca-render";
import type { Analise } from "@/lib/types";

const base = "data/qualidade/r20/banca-09-10";
const destino = `${base}/visual-offline`;
const sha = (b: Buffer | string) => createHash("sha256").update(b).digest("hex");
const ler = (p: string) => JSON.parse(readFileSync(p, "utf8"));
export function arquivoLocalCongelado(url: unknown): string {
  if (typeof url !== "string" || !url.startsWith("local:")) throw new Error("Foto exige arquivo congelado local");
  const rel = url.slice(url.indexOf("data/qualidade/r20/"));
  const absoluto = path.resolve(rel);
  if (!url.includes("data/qualidade/r20/") || !absoluto.startsWith(path.resolve("data/qualidade/r20") + path.sep) || !existsSync(absoluto)) throw new Error("Foto fora do acervo congelado");
  return rel;
}
export async function renderizarVisualOffline() {
  const filtro = process.env.R20_LAMINA;
  if (filtro && !/^[a-zA-Z0-9_-]+:[1-9]\d*$/.test(filtro)) throw new Error("R20_LAMINA exige post:numero-da-lamina");
  const antigoFetch = globalThis.fetch;
  const ambiente = { DECISOES_BRUNO_R20: process.env.DECISOES_BRUNO_R20, PRIMARIA_NA_ARTE: process.env.PRIMARIA_NA_ARTE };
  globalThis.fetch = async () => { throw new Error("Render visual offline: rede proibida"); };
  mkdirSync(destino, { recursive: true });
  const registros: Record<string, unknown>[] = [], blocos: string[] = [];
  const entradas = [
    { nome: "recallo", fonte: `${base}/coordenacao/recallo/B.json`, imagens: "data/qualidade/r20/amostra/recallo" },
    { nome: "tecer-papel", fonte: `${base}/coordenacao/tecer-papel/B.json`, imagens: "data/qualidade/r20/amostra/tecer-papel" },
    { nome: "mocoto-radar", fonte: `${base}/mocoto-radar/analise.json`, imagens: `${base}/mocoto-radar` },
  ];
  try {
    process.env.PRIMARIA_NA_ARTE = "1";
    for (const entrada of entradas) {
      const analise = ler(entrada.fonte).analise as Analise;
      const congelado = sha(readFileSync(entrada.fonte));
      for (const post of analise.posts) {
        if (filtro && filtro.split(":")[0] !== post.id) continue;
        const imagens = ler(`${entrada.imagens}/imagens-${post.id}.json`);
        const mapa = { ...imagens.fotos_laminas, ...(imagens.capa?.url ? { "0": imagens.capa.url } : {}) };
        if (!Object.values(mapa).some(Boolean)) { registros.push({ post: post.id, omitido: true, motivo: "Bruno reprovou a peça sem foto; originais preservados" }); continue; }
        const fotos: Record<string, string> = {}, arquivosFotos: unknown[] = [];
        for (const [i, url] of Object.entries(mapa)) {
          const arquivo = arquivoLocalCongelado(url), bytes = readFileSync(arquivo);
          fotos[`lamina:${i}`] = `data:image/jpeg;base64,${bytes.toString("base64")}`;
          arquivosFotos.push({ lamina: Number(i), arquivo, sha256: sha(bytes) });
        }
        post.slides.forEach((s, i) => { const o = s.continua ? origemDaContinuacao(post.slides, i) : i; if (o !== i && o > 0 && !fotos[`lamina:${i}`]) fotos[`lamina:${i}`] = fotos[`lamina:${o}`]; });
        const { w, h } = TAMANHOS[tamanhoPadrao(post.rede_principal, post.template === "capa-gancho", post.viral_origem?.dna?.quadro)];
        const foto = fotos["lamina:0"] ?? null, luz = await medirLuz(fotos, { w, h }, foto);
        const textoAntes = JSON.stringify(textoParticipante(post));
        const fontes = fontesBanca(post, analise);
        const manifestoFontes = fontes.map(f => ({ nome: f.name, familia: f.familia, peso: f.weight, sha256: sha(Buffer.from(f.data)) }));
        const lado: Record<string, string[]> = { antes: [], depois: [] };
        for (let slide = 0; slide < totalDeImagens(post.template, post); slide++) {
          if (filtro && Number(filtro.split(":")[1]) !== slide + 1) continue;
          const buffers: Record<string, Buffer> = {};
          for (const modo of ["ausente", "antes", "depois"]) {
            if (modo === "ausente") delete process.env.DECISOES_BRUNO_R20;
            else process.env.DECISOES_BRUNO_R20 = modo === "antes" ? "0" : "1";
            const props = { post, template: post.template, slide, brand: analise.brand, tema: temaDaMarca(analise.brand), w, h, logo: null, foto: slide === 0 ? foto : null, fotos, luz };
            buffers[modo] = Buffer.from(await new ImageResponse(createElement(Arte, props), { width: w, height: h, fonts: fontes }).arrayBuffer());
            if (modo !== "ausente") {
              const rel = `${modo}/${post.id}-s${slide + 1}.png`;
              mkdirSync(`${destino}/${modo}`, { recursive: true });
              writeFileSync(`${destino}/${rel}`, buffers[modo]); lado[modo].push(rel);
            }
          }
          const a = await sharp(buffers.ausente).raw().toBuffer(), b = await sharp(buffers.antes).raw().toBuffer();
          if (!a.equals(b)) throw new Error(`OFF divergente: ${post.id}/${slide}`);
          registros.push({ post: post.id, slide: slide + 1, w, h, ausenteZeroPixelsIguais: true, antes: sha(buffers.antes), depois: sha(buffers.depois), mudou: !buffers.antes.equals(buffers.depois), fonte: entrada.fonte, fonteSha256: congelado, fotos: arquivosFotos, fontes: manifestoFontes, textoSha256: sha(textoAntes) });
        }
        if (textoAntes !== JSON.stringify(textoParticipante(post)) || congelado !== sha(readFileSync(entrada.fonte))) throw new Error("Texto congelado alterado");
        writeFileSync(`${destino}/${post.id}-texto.json`, JSON.stringify(textoParticipante(post), null, 2) + "\n");
        const artigos = ["antes", "depois"].map(m => `<article><h3>${m === "antes" ? "Antes · chave OFF" : "Depois · chave ON"}</h3>${lado[m].map((src,i) => `<figure><a href="${src}"><img loading="lazy" src="${src}" alt="${escaparBanca(post.id)} · ${m} · lâmina ${i+1}"></a><figcaption>Lâmina ${i+1}</figcaption></figure>`).join("")}</article>`).join("");
        blocos.push(`<section><h2>${escaparBanca(entrada.nome)} · ${escaparBanca(post.id)}</h2><p class="aviso">Gancho congelado: ${escaparBanca(post.gancho ?? "")}</p><div class="par">${artigos}</div><details><summary>Texto original preservado</summary><pre>${escaparBanca(JSON.stringify(textoParticipante(post), null, 2))}</pre></details></section>`);
      }
    }
    const manifesto = { particao: "TREINO", ia_usd: 0, rede: false, chaves: { alterada: "DECISOES_BRUNO_R20", fixa: { PRIMARIA_NA_ARTE: "1" } }, limites: ["Sem gancho novo: textos reprovados permanecem congelados para avaliar a arte.", "OFF versus ON abrange todas as decisões visuais desta chave; não isola apenas as alterações de 10/10.", "Só fotos já disponíveis por lâmina; não inventa novas cenas nem completa ausência com foto aleatória.", "Sem logo congelado: omitido igualmente nos dois lados.", "Materiais bloqueados são rascunhos de avaliação, não publicados."], registros };
    if (filtro) {
      const antigo = ler(`${destino}/manifesto.json`);
      const substituicoes = new Map(registros.filter(r=>r.slide).map(r=>[`${r.post}:${r.slide}`, r]));
      manifesto.registros = antigo.registros.map((r: Record<string, unknown>)=>substituicoes.get(`${r.post}:${r.slide}`) ?? r);
      if (substituicoes.size !== 1) throw new Error("Lâmina selecionada não encontrada");
    }
    writeFileSync(`${destino}/manifesto.json`, JSON.stringify(manifesto, null, 2) + "\n");
    if (!filtro) writeFileSync(`${destino}/index.html`, `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>R20 · treino visual offline</title><style>body{font:16px system-ui;background:#f3f3f0;color:#222;max-width:1400px;margin:24px auto;padding:0 16px}.par{display:grid;grid-template-columns:1fr 1fr;gap:24px}article{min-width:0}section{margin:40px 0}figure{margin:0 0 20px}img{width:100%;height:auto}pre{white-space:pre-wrap;overflow-wrap:anywhere}.aviso{padding:16px;background:#fff}figcaption{font-size:14px}@media(max-width:700px){.par{grid-template-columns:1fr}}</style><h1>Treino visual · antes e depois</h1><p>Mesmos textos, fotos e fontes congelados. IA US$ 0. Esta é revisão das decisões do Bruno, não banca cega nem holdout. Ganchos reprovados ainda precisam de nova escrita autorizada.</p><p>Peça @ sem foto retirada da apresentação; originais preservados.</p>${blocos.join("")}</html>`);
    console.log(`Visual offline: ${blocos.length} posts; ${registros.filter(x=>!x.omitido).length} pares de lâminas; IA US$ 0.`);
  } finally {
    globalThis.fetch = antigoFetch;
    for (const [k,v] of Object.entries(ambiente)) { if(v === undefined) delete process.env[k]; else process.env[k] = v; }
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) renderizarVisualOffline().catch(e=>{console.error(e);process.exitCode=1;});
