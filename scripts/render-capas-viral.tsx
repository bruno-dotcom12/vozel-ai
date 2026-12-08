// Rodada 13: desenha as capas pelo viral de origem (cada layout da receita, com e sem foto) com posts reais da amostra
// r10 (data/qualidade/amostra-notas.json), na arte (Satori) e no editor (cena + LaminaCena), lado a lado. Sem IA e sem
// rede. Uso:
//   npx tsx --tsconfig tsconfig.json scripts/render-capas-viral.tsx data/qualidade/r13/capas [foto.jpg] [foto2.jpg]
// Sem foto na linha de comando, a foto é um degradê gerado aqui.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { ImageResponse } from "next/og";
import sharp from "sharp";
import { cenaDoModelo } from "../src/lib/editor/do-modelo";
import { LaminaCena } from "../src/lib/editor/LaminaCena";
import type { CapaReceita } from "../src/lib/radar/analise-contrato";
import { Arte, handleDe, totalDeImagens, type ArteProps } from "../src/lib/render/templates";
import { fontesDaCena, fontesDaMarca } from "../src/lib/render/fonts";
import { temaDaMarca, TAMANHOS, tamanhoPadrao } from "../src/lib/render/tema";
import type { ViralOrigem } from "../src/lib/motor/contrato";
import type { BrandProfile, PostGerado, TemplateId } from "../src/lib/types";

const [saida = "data/qualidade/r13/capas", fotoArq, fotoArq2] = process.argv.slice(2);
mkdirSync(saida, { recursive: true });

type Item = { id: string; marca: string; arte?: { post: PostGerado; brand: BrandProfile } };
const AMOSTRA = JSON.parse(readFileSync("data/qualidade/amostra-notas.json", "utf8")) as { itens: Item[] };
const item = (id: string) => {
  const a = AMOSTRA.itens.find((i) => i.id === id)!.arte!;
  return { post: { ...a.post, legendas: { instagram: "", linkedin: "", x: "", facebook: "" } } as PostGerado, brand: { ...a.brand, paleta: { ...a.brand.paleta, todas: [] } } as unknown as BrandProfile };
};

async function fotoDe(arq: string | undefined, cor: string): Promise<string> {
  const buf = arq && existsSync(arq) ? await sharp(arq).resize(1200, 1500, { fit: "cover" }).jpeg({ quality: 82 }).toBuffer() : await sharp({ create: { width: 900, height: 1100, channels: 3, background: cor } }).jpeg().toBuffer();
  return `data:image/jpeg;base64,${buf.toString("base64")}`;
}

const receita = (layout: CapaReceita["layout"], c: Partial<CapaReceita> = {}): CapaReceita => ({
  layout,
  posicao_texto: "base",
  tamanho_texto: "grande",
  caixa_alta: false,
  destaque: "marca-texto",
  fundo: layout === "foto-cheia" || layout === "pessoa-falando" || layout === "objeto" ? "foto" : "escuro",
  elementos: [],
  palavras: 8,
  ...c,
});
const origem = (capa: CapaReceita): ViralOrigem => ({ id: "x", nicho: "saas-b2b", emprestado: false, formato: "carrossel", capa, numero: "7x o normal do perfil", miniatura: null, publicado_em: null });

interface Caso {
  nome: string;
  id: string;
  template?: TemplateId;
  capa: CapaReceita;
  foto: 0 | 1 | 2;
  rosto?: boolean;
  destaque?: string;
}

const CASOS: Caso[] = [
  // Carrossel (Conciliaí e Clima Certo), cada layout da receita.
  { nome: "carrossel-foto-cheia-base", id: "r10-18de6e78d6", capa: receita("foto-cheia"), foto: 1 },
  { nome: "carrossel-foto-cheia-topo-caixa-alta", id: "r10-82976204ac", capa: receita("foto-cheia", { posicao_texto: "topo", caixa_alta: true, destaque: "caixa", tamanho_texto: "enorme" }), foto: 2, destaque: "R$ 220" },
  { nome: "carrossel-foto-cheia-centro-cor", id: "r10-c6df48c4d8", capa: receita("foto-cheia", { posicao_texto: "centro", destaque: "cor" }), foto: 1, destaque: "dois dias" },
  { nome: "carrossel-foto-metade", id: "r10-18de6e78d6", capa: receita("foto-metade", { destaque: "sublinhado" }), foto: 1 },
  { nome: "carrossel-foto-metade-texto-em-cima", id: "r10-8bb71e3e19", capa: receita("foto-metade", { posicao_texto: "topo", destaque: "marca-texto" }), foto: 2, destaque: "O latido parou" },
  { nome: "carrossel-so-tipografia-escuro", id: "r10-82976204ac", capa: receita("so-tipografia", { fundo: "escuro", tamanho_texto: "enorme", destaque: "cor" }), foto: 0, destaque: "R$ 220" },
  { nome: "carrossel-so-tipografia-claro-centro", id: "r10-b1af45e855", capa: receita("so-tipografia", { fundo: "claro", posicao_texto: "centro", caixa_alta: true, destaque: "marca-texto" }), foto: 0, destaque: "um infarto" },
  { nome: "carrossel-so-tipografia-cor-viva-topo", id: "r10-a1663839e6", capa: receita("so-tipografia", { fundo: "cor-viva", posicao_texto: "topo", destaque: "sublinhado" }), foto: 0, destaque: "uma penhora" },
  { nome: "carrossel-numero-gigante", id: "r10-18de6e78d6", capa: receita("numero-gigante", { fundo: "claro" }), foto: 0 },
  { nome: "carrossel-numero-gigante-escuro", id: "r10-13fcbd4c88", capa: receita("numero-gigante", { fundo: "escuro", posicao_texto: "centro" }), foto: 0 },
  { nome: "carrossel-print-claro", id: "r10-c6df48c4d8", capa: receita("print", { fundo: "claro" }), foto: 0, destaque: "dois dias" },
  { nome: "carrossel-pessoa-falando", id: "r10-eb13af2d71", capa: receita("pessoa-falando", { destaque: "caixa" }), foto: 2, rosto: true, destaque: "outra coisa" },
  { nome: "carrossel-pessoa-falando-sem-rosto", id: "r10-eb13af2d71", capa: receita("pessoa-falando"), foto: 2 },
  { nome: "carrossel-colagem-com-foto", id: "r10-1fa2f225c6", capa: receita("colagem", { fundo: "claro" }), foto: 1 },
  { nome: "carrossel-objeto-sem-foto", id: "r10-d7291ff889", capa: receita("objeto"), foto: 0 },
  // Imagem única.
  { nome: "dado-foto-cheia", id: "r10-49daa89247", capa: receita("foto-cheia"), foto: 1 },
  { nome: "dado-tipografia-cor-viva", id: "r10-49daa89247", capa: receita("so-tipografia", { fundo: "cor-viva" }), foto: 0 },
  { nome: "dado-numero-claro", id: "r10-63102454a9", capa: receita("numero-gigante", { fundo: "claro", posicao_texto: "centro" }), foto: 0 },
  { nome: "citacao-foto-cheia", id: "r10-2170963acc", capa: receita("foto-cheia", { destaque: "marca-texto" }), foto: 2, destaque: "não tinha cheiro algum" },
  { nome: "citacao-tipografia-claro", id: "r10-2170963acc", capa: receita("so-tipografia", { fundo: "claro", posicao_texto: "centro" }), foto: 0, destaque: "não tinha cheiro algum" },
  { nome: "citacao-print", id: "r10-2170963acc", capa: receita("print", { fundo: "escuro" }), foto: 0, destaque: "não tinha cheiro algum" },
  { nome: "bastidor-foto-cheia", id: "r10-a1663839e6", template: "bastidor", capa: receita("foto-cheia", { posicao_texto: "base" }), foto: 1 },
  { nome: "bastidor-foto-metade", id: "r10-a1663839e6", template: "bastidor", capa: receita("foto-metade"), foto: 2 },
  // Print de post (Bruno: 0 nos dois prints da r10).
  { nome: "print-claro", id: "r10-281db5953b", capa: receita("print", { fundo: "claro" }), foto: 0, destaque: "ninguém lembra do conserto" },
  { nome: "print-escuro", id: "r10-99680f6df1", capa: receita("print", { fundo: "escuro" }), foto: 0, destaque: "não é coisa de quem passou dos 60" },
  { nome: "print-cor-viva", id: "r10-8184c6f443", capa: receita("print", { fundo: "cor-viva", destaque: "caixa" }), foto: 0, destaque: "chega tarde" },
  { nome: "print-sobre-foto", id: "r10-281db5953b", capa: receita("print", { fundo: "foto", destaque: "sublinhado" }), foto: 1, destaque: "ninguém lembra do conserto" },
];

async function main() {
  const fotos = ["", await fotoDe(fotoArq, "#7a6a55"), await fotoDe(fotoArq2 ?? fotoArq, "#557a6a")];
  // Folhas de comparação (arte à esquerda, editor à direita), 4 casos por folha.
  const LADO = 360, VAO = 16, POR_FOLHA = 4;
  const pares: [Buffer, Buffer][] = [];
  for (const caso of CASOS) {
    const { post: base, brand } = item(caso.id);
    const template = caso.template ?? base.template;
    const post: PostGerado = { ...base, template, viral_origem: origem(caso.capa), ...(caso.destaque ? { destaque: caso.destaque } : {}) };
    const foto = caso.foto ? fotos[caso.foto] : null;
    const fotoInfo = caso.rosto ? { largura: 1200, altura: 1500, rosto: { x: 0.35, y: 0.15, w: 0.3, h: 0.25 }, foco: { x: 0.5, y: 0.3 } } : null;
    const { w, h } = TAMANHOS[tamanhoPadrao(post.rede_principal, template === "capa-gancho")];
    const tema = temaDaMarca(brand);
    const fonts = await fontesDaMarca(brand.fontes.titulo, brand.fontes.corpo, "");
    const props: ArteProps = { post, template, slide: 0, brand, tema, w, h, logo: null, foto, fotoInfo };
    const arte = Buffer.from(await new ImageResponse(createElement(Arte, props), { width: w, height: h, fonts }).arrayBuffer());
    writeFileSync(path.join(saida, `${caso.nome}-arte.png`), arte);
    // Editor: a mesma capa como cena, desenhada pelo LaminaCena.
    const cena = cenaDoModelo(post, brand, template, undefined, foto ? "https://exemplo.local/foto.jpg" : null, { fotoInfo });
    const familias = [cena.fontes.titulo, cena.fontes.corpo].map((f) => ({ familia: f, pesos: [400, 700, 800] }));
    const fontesCena = await fontesDaCena(familias);
    const marca = { nome: brand.nome, handle: handleDe(brand, post), logo: null, dominio: brand.dominio };
    const editor = Buffer.from(
      await new ImageResponse(createElement(LaminaCena, { cena, lamina: 0, largura: w, marca, resolverMidia: (src: string) => (src.startsWith("https://exemplo.local") ? foto : src) }), { width: w, height: h, fonts: fontesCena }).arrayBuffer(),
    );
    writeFileSync(path.join(saida, `${caso.nome}-editor.png`), editor);
    pares.push([arte, editor]);
    console.log(`${caso.nome}: ${template}, ${totalDeImagens(template, post)} lâmina(s)`);
  }
  const alto = Math.round((LADO * 1350) / 1080);
  for (let f = 0; f * POR_FOLHA < pares.length; f++) {
    const lote = pares.slice(f * POR_FOLHA, (f + 1) * POR_FOLHA);
    const comp = (
      await Promise.all(
        lote.map(async ([a, e], k) => [
          { input: await sharp(a).resize(LADO, alto, { fit: "contain", background: "#e9e7e2" }).toBuffer(), left: VAO + k * (2 * LADO + 3 * VAO), top: VAO },
          { input: await sharp(e).resize(LADO, alto, { fit: "contain", background: "#e9e7e2" }).toBuffer(), left: 2 * VAO + LADO + k * (2 * LADO + 3 * VAO), top: VAO },
        ]),
      )
    ).flat();
    await sharp({ create: { width: POR_FOLHA * (2 * LADO + 3 * VAO), height: alto + 2 * VAO, channels: 3, background: "#e9e7e2" } }).composite(comp).png().toFile(path.join(saida, `folha-${f + 1}.png`));
  }
}
main();
