/** Banca local: somente texto congelado, fotos/fontes locais e renderer real. Nenhuma chamada de IA. */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createHash, randomBytes, randomInt } from "node:crypto";
import { pathToFileURL } from "node:url";
import path from "node:path";
import { createElement } from "react";
import { ImageResponse } from "next/og";
import { Arte, totalDeImagens } from "@/lib/render/templates";
import { temaDaMarca, TAMANHOS, tamanhoPadrao } from "@/lib/render/tema";
import { dnaDoPost, familiasDaPlanta, fontesDaPlanta, origemDaContinuacao } from "@/lib/render/planta";
import { FONTES_EMBUTIDAS, type FonteCarregada } from "@/lib/render/fonts";
import { familiaDoTitulo } from "@/lib/render/familia";
import { medirLuz } from "@/lib/render/fotos-arte";
import type { Analise, PostGerado } from "@/lib/types";

export type ParBanca = { codigo: string; marca: string; post: number; bracos: ["A" | "B", "A" | "B"] };
export function obterPar(pares: ParBanca[], marca: string, post: number): ParBanca {
  const existente = pares.find((p) => p.marca === marca && p.post === post);
  if (existente) return existente;
  const bracos: ParBanca["bracos"] = randomInt(2) ? ["A", "B"] : ["B", "A"];
  const novo = { codigo: `P-${randomBytes(4).toString("hex").toUpperCase()}`, marca, post, bracos };
  pares.push(novo); return novo;
}
export const escaparBanca = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
/** Lista permitida: não expõe avaliação, fidelidade, chaves, modelo, IDs ou custos por braço. */
export function textoParticipante(post: PostGerado) {
  return { gancho: post.gancho, slides: post.slides.map((s) => ({ titulo: s.titulo, texto: s.texto })), legendas: post.legendas, chamada_final: post.chamada_final };
}
const sha = (b: Buffer | string) => createHash("sha256").update(b).digest("hex");
const ab = (b: Buffer) => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
const json = (p: string) => JSON.parse(readFileSync(p, "utf8"));
const gravar = (p: string, x: unknown) => writeFileSync(p, JSON.stringify(x, null, 2) + "\n");
const chaves = ["FONTE_NATUREZA", "FIDELIDADE_BLOQUEANTE", "PRIMARIA_NA_ARTE", "DECISOES_BRUNO_R20"];

export function fontesBanca(post: PostGerado, analise: Analise): FonteCarregada[] {
  const dna = dnaDoPost(post);
  const familias = dna ? familiasDaPlanta({ fontes: fontesDaPlanta(dna, analise.brand) }) : [];
  if (!dna) familias.push({ familia: familiaDoTitulo(analise.brand.fontes.titulo, analise.tom_de_voz, analise.brand.identidade), pesos: [800] }, { familia: analise.brand.fontes.corpo, pesos: [400, 700] });
  const out: FonteCarregada[] = [];
  familias.forEach(({ familia, pesos }, grupo) => pesos.forEach((peso) => {
    const arquivos = FONTES_EMBUTIDAS[familia];
    const pesoLocal = arquivos && Object.keys(arquivos).map(Number).sort((a, b) => Math.abs(a - peso) - Math.abs(b - peso))[0];
    const arquivo = familia === "Outfit" ? `data/qualidade/r20/p0-c/fontes/Outfit-${peso}.ttf` : arquivos && pesoLocal ? `assets/fonts/${arquivos[pesoLocal as 400]}` : null;
    if (!arquivo) throw new Error(`Fonte não congelada: ${familia}/${peso}`);
    out.push({ name: dna ? familia : grupo === 0 ? "Titulo" : "Corpo", data: ab(readFileSync(arquivo)), weight: peso as FonteCarregada["weight"], style: "normal", familia });
  }));
  return out;
}

export async function renderizarBanca(base = "data/qualidade/r20/banca-09-10") {
  const publico = `${base}/participante`, privado = `${base}/coordenacao`;
  mkdirSync(`${publico}/imagens`, { recursive: true }); mkdirSync(`${publico}/textos`, { recursive: true }); mkdirSync(privado, { recursive: true });
  const gabaritoPath = `${privado}/gabarito.json`;
  const antigo = existsSync(gabaritoPath) ? json(gabaritoPath) : { pares: [] };
  const pares: ParBanca[] = antigo.pares;
  const registros: unknown[] = [], sections: string[] = [];
  const fetchOriginal = globalThis.fetch;
  const envOriginal = Object.fromEntries(chaves.map((k) => [k, process.env[k]]));
  globalThis.fetch = async () => { throw new Error("Banca R20: rede proibida durante render"); };
  try {
    for (const marca of ["recallo", "tecer-papel"]) {
      if (!["A", "B"].every((b) => existsSync(`${privado}/${marca}/${b}.json`))) continue;
      const analises = Object.fromEntries(["A", "B"].map((b) => [b, json(`${privado}/${marca}/${b}.json`).analise])) as Record<"A" | "B", Analise>;
      if (!analises.A?.posts?.length || analises.A.posts.length !== analises.B?.posts?.length) throw new Error(`Par incompleto: ${marca}`);
      const origem = `data/qualidade/r20/amostra/${marca}`;
      const original = json(`${origem}/analise.json`).analise as Analise;
      for (let index = 0; index < analises.A.posts.length; index++) {
        const par = obterPar(pares, marca, index);
        // Grava antes de renderizar: uma interrupção não muda a posição dos braços.
        gravar(gabaritoPath, { apenasCoordenador: true, criadoEm: antigo.criadoEm ?? new Date().toISOString(), pares });
        const imagens = json(`${origem}/imagens-${original.posts[index].id}.json`);
        // Revisão Bruno 10/10: peça sem foto sai da apresentação; originais ficam arquivados.
        if (!imagens.capa?.url && !Object.values(imagens.fotos_laminas ?? {}).some(Boolean)) continue;
        const mapa = { ...imagens.fotos_laminas, ...(imagens.capa?.url ? { "0": imagens.capa.url } : {}) };
        const fotosBase: Record<string, string> = {}, fotosManifesto: unknown[] = [];
        for (const [i, url] of Object.entries(mapa)) {
          if (typeof url !== "string" || !url.startsWith("local:") || !url.includes("data/qualidade/r20/amostra/")) throw new Error("Foto não congelada");
          const arquivo = url.slice(url.indexOf("data/qualidade/r20/amostra/"));
          const bytes = readFileSync(arquivo);
          fotosBase[`lamina:${i}`] = `data:image/jpeg;base64,${bytes.toString("base64")}`;
          fotosManifesto.push({ slide: Number(i), arquivo, sha256: sha(bytes) });
        }
        const lados: string[] = [];
        for (let lado = 0; lado < 2; lado++) {
          const braco = par.bracos[lado], analise = analises[braco], post = analise.posts[index];
          for (const chave of chaves) process.env[chave] = braco === "A" ? "0" : "1";
          const fotos = { ...fotosBase };
          post.slides.forEach((s, i) => { const o = s.continua ? origemDaContinuacao(post.slides, i) : i; if (o !== i && o > 0 && !fotos[`lamina:${i}`]) fotos[`lamina:${i}`] = fotos[`lamina:${o}`]; });
          const { w, h } = TAMANHOS[tamanhoPadrao(post.rede_principal, post.template === "capa-gancho", post.viral_origem?.dna?.quadro)];
          const foto = fotos["lamina:0"] ?? null, luz = await medirLuz(fotos, { w, h }, foto);
          const arquivos: string[] = [];
          for (let slide = 0; slide < totalDeImagens(post.template, post); slide++) {
            const arquivo = `imagens/${par.codigo}-${lado + 1}-s${slide + 1}.png`;
            const props = { post, template: post.template, slide, brand: analise.brand, tema: temaDaMarca(analise.brand), w, h, logo: null, foto: slide === 0 ? foto : null, fotos, luz };
            const png = Buffer.from(await new ImageResponse(createElement(Arte, props), { width: w, height: h, fonts: fontesBanca(post, analise) }).arrayBuffer());
            writeFileSync(`${publico}/${arquivo}`, png); arquivos.push(arquivo);
            registros.push({ codigo: par.codigo, lado: lado + 1, braco, marca, post: index, slide: slide + 1, arquivo, sha256: sha(png), w, h });
          }
          const texto = textoParticipante(post);
          gravar(`${publico}/textos/${par.codigo}-${lado + 1}.json`, texto);
          const legendas = Object.entries(texto.legendas ?? {}).map(([rede, legenda]) => `<h4>Legenda · ${escaparBanca(rede)}</h4><p>${escaparBanca(typeof legenda === "string" ? legenda : JSON.stringify(legenda))}</p>`).join("");
          lados.push(`<article><h3>Opção ${lado + 1}</h3><h4>Gancho</h4><p>${escaparBanca(texto.gancho ?? "")}</p>${arquivos.map((a) => `<a href="${a}"><img loading="lazy" src="${a}" alt="Lâmina da opção ${lado + 1}"></a>`).join("")}<details open><summary>Texto de todas as lâminas</summary>${texto.slides.map((s, i) => `<h4>Lâmina ${i + 1}</h4><p>${escaparBanca([s.titulo, s.texto].filter(Boolean).join("\n"))}</p>`).join("")}</details>${legendas}${texto.chamada_final ? `<h4>Chamada</h4><p>${escaparBanca(texto.chamada_final)}</p>` : ""}</article>`);
          registros.push({ codigo: par.codigo, lado: lado + 1, braco, fontesCongeladas: fotosManifesto, analiseSha256: sha(readFileSync(`${privado}/${marca}/${braco}.json`)), originalSha256: sha(readFileSync(`${origem}/analise.json`)), estadoFidelidade: post.fidelidade_publicacao, portao: post.avaliacao?.portao });
        }
        sections.push(`<section><h2>${par.codigo}</h2><div class="par">${lados.join("")}</div><p>Vote pela qualidade, clareza, fidelidade e identidade. Pode escolher empate ou nenhuma.</p></section>`);
      }
    }
    gravar(`${privado}/manifesto-render.json`, { ia_usd: 0, rede: false, logo: "Não congelado; omitido igualmente nos dois braços", limites: ["Fotos reutilizadas sem nova geração; texto alterado pode exigir outra cena.", "Estados de fidelidade ficam somente com a coordenação.", "Rascunhos bloqueados são materiais de avaliação, não saída publicada."], registros });
    writeFileSync(`${publico}/index.html`, `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Banca de posts</title><style>body{font:16px system-ui;margin:24px auto;max-width:1400px;color:#222;background:#fafafa}section{margin:40px 0;padding:20px;background:white}.par{display:grid;grid-template-columns:1fr 1fr;gap:24px}article{min-width:0}img{width:100%;height:auto}p{white-space:pre-wrap;line-height:1.5}h4{margin-bottom:4px}@media(max-width:700px){body{margin:12px}.par{grid-template-columns:1fr;gap:24px}section{padding:8px}h3{font-size:16px}}</style><h1>Banca de posts</h1><p>Materiais de avaliação não publicados. As duas opções usam as mesmas fontes e fotos congeladas; nenhuma preferência está indicada.</p>${sections.join("")}</html>`);
    console.log(`Banca local: ${sections.length} pares; IA US$ 0 no render.`);
  } finally {
    globalThis.fetch = fetchOriginal;
    for (const [k, v] of Object.entries(envOriginal)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) renderizarBanca(process.argv[2]).catch((e) => { console.error(e); process.exitCode = 1; });
