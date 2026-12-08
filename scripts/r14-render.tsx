// Rodada 14: prova visual da arte pelo DNA. Pega peças reais da amostra r13 (data/qualidade/amostra-notas.json), põe o
// DNA REAL do viral lido pelo radar (data/radar/dna/<viral>.json; sem ele, o DNA escrito à mão da fixture em
// data/qualidade/r14/fixtures/<peça>.json), desenha todas as lâminas no Satori e monta a folha VIRAL x R14 x SEM FOTO x
// EDITOR x R13 (antes). Sem IA, sem API paga; as fontes vêm de assets/fonts (ou do Google Fonts).
// Uso:
//   nice -n 10 npx tsx --tsconfig tsconfig.json scripts/r14-render.tsx [peça ...] [--fixture]
// Variáveis: R14_VIRAIS (pasta das lâminas dos virais, <peça>--viral-l<n>.jpg), R14_ANTES (artes r13, <peça>-s<n>.png),
// R14_DNA (pasta dos DNAs do radar) e R14_PNG (onde ficam os PNG de cada lâmina; só as folhas .jpg ficam no repo).
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { ImageResponse } from "next/og";
import sharp from "sharp";
import { dnaVisualSchema, type DnaVisual } from "../src/lib/radar/dna-contrato";
import { fontesDaArte, fontesDaCena } from "../src/lib/render/fonts";
import { cenaDoModelo } from "../src/lib/editor/do-modelo";
import { fontesUsadas, imagensUsadas } from "../src/lib/editor/desenhar";
import { comoDataUri } from "../src/lib/render/imagens";
import { LaminaCena } from "../src/lib/editor/LaminaCena";
import type { AutorPost } from "../src/lib/render/planta";
import { temaDaMarca, TAMANHOS, tamanhoPadrao } from "../src/lib/render/tema";
import { Arte, totalDeImagens, type ArteProps } from "../src/lib/render/templates";
import type { BrandProfile, PostGerado } from "../src/lib/types";

const FIX = "data/qualidade/r14/fixtures";
const SAIDA = "data/qualidade/r14/render-teste";
const PNGS = process.env.R14_PNG ?? "/private/tmp/claude-501/-Users-brunoarantes-Hackton-Ai-social-Ai-1/45cdaa9a-3afa-4c14-8e1d-3da877d35287/scratchpad/r14-render-teste";
const DNAS = process.env.R14_DNA ?? "data/radar/dna";
const SO_FIXTURE = process.argv.includes("--fixture");
const VIRAIS = process.env.R14_VIRAIS ?? "/private/tmp/claude-501/-Users-brunoarantes-Hackton-Ai-social-Ai-1/45cdaa9a-3afa-4c14-8e1d-3da877d35287/scratchpad/virais";
const ANTES = process.env.R14_ANTES ?? "/Users/brunoarantes/Hackton-Ai/social.Ai-1/data/qualidade/r13/amostra/artes";
mkdirSync(SAIDA, { recursive: true });
mkdirSync(PNGS, { recursive: true });

/** O DNA real do viral (radar), validado; null sem arquivo ou fora do contrato. */
function dnaReal(viral: string): DnaVisual | null {
  const arq = path.join(DNAS, `${viral}.json`);
  if (SO_FIXTURE || !existsSync(arq)) return null;
  const r = dnaVisualSchema.safeParse((JSON.parse(readFileSync(arq, "utf8")) as { dna?: unknown }).dna);
  return r.success ? r.data : null;
}

interface Fixture {
  peca: string;
  viral: string;
  autor?: AutorPost;
  fotos: Record<string, string>;
  dna: DnaVisual;
}
type Item = { id: string; arte?: { post: PostGerado; brand: BrandProfile } };
const AMOSTRA = JSON.parse(readFileSync("data/qualidade/amostra-notas.json", "utf8")) as { itens: Item[] };

async function dataUri(arq: string): Promise<string> {
  const buf = await sharp(arq).resize(1400, 1400, { fit: "inside", withoutEnlargement: true }).jpeg({ quality: 84 }).toBuffer();
  return `data:image/jpeg;base64,${buf.toString("base64")}`;
}

async function renderPeca(fx: Fixture): Promise<{ arte: Buffer[]; semFoto: Buffer[]; editor: Buffer[]; real: boolean }> {
  const it = AMOSTRA.itens.find((i) => i.id === fx.peca)?.arte;
  if (!it) throw new Error(`peça ${fx.peca} não está na amostra`);
  const brand = { ...it.brand, paleta: { ...it.brand.paleta, todas: [] } } as unknown as BrandProfile;
  const real = dnaReal(fx.viral);
  const post = {
    ...it.post,
    legendas: { instagram: "", linkedin: "", x: "", facebook: "" },
    viral_origem: { ...(it.post.viral_origem ?? {}), dna: real ?? fx.dna },
    ...(fx.autor ? { autor: fx.autor } : {}),
  } as PostGerado;
  const template = post.template;
  const { w, h } = TAMANHOS[tamanhoPadrao(post.rede_principal, template === "capa-gancho")];
  const fonts = await fontesDaArte(post, brand, "");
  const tema = temaDaMarca(brand);
  const fotos: Record<string, string> = {};
  for (const [k, arq] of Object.entries(fx.fotos)) if (existsSync(arq)) fotos[`lamina:${k}`] = await dataUri(arq);
  const out: Buffer[] = [];
  const semFoto: Buffer[] = [];
  for (let s = 0; s < totalDeImagens(template, post); s++) {
    const props: ArteProps = { post, template, slide: s, brand, tema, w, h, logo: null, foto: null, fotos };
    const png = Buffer.from(await new ImageResponse(createElement(Arte, props), { width: w, height: h, fonts }).arrayBuffer());
    writeFileSync(path.join(PNGS, `${fx.peca}-s${s + 1}.png`), png);
    out.push(png);
    // A mesma lâmina sem nenhuma foto (a reserva tipográfica, A7).
    const vazio = Buffer.from(await new ImageResponse(createElement(Arte, { ...props, fotos: {} }), { width: w, height: h, fonts }).arrayBuffer());
    writeFileSync(path.join(PNGS, `${fx.peca}-semfoto-s${s + 1}.png`), vazio);
    semFoto.push(vazio);
  }
  // Editor: a cena do mesmo post (a que a publicação desenha), com as fotos por URL de mentira resolvidas aqui.
  const urls = Object.fromEntries(Object.keys(fx.fotos).map((k) => [k, `https://exemplo.local/l${k}.jpg`]));
  const porUrl = new Map<string, string | null>(Object.keys(fx.fotos).map((k) => [`https://exemplo.local/l${k}.jpg`, fotos[`lamina:${k}`] ?? null]));
  const postCena = { ...post, fotos_laminas: urls } as PostGerado;
  const cena = cenaDoModelo(postCena, brand, template, undefined, urls["0"] ?? null);
  const marca = { nome: brand.nome, handle: "@" + brand.nome.toLowerCase().replace(/[^a-z]/g, ""), logo: null, dominio: brand.dominio };
  const editor: Buffer[] = [];
  for (let s = 0; s < cena.laminas.length; s++) {
    const fontesCena = await fontesDaCena(fontesUsadas(cena, s));
    for (const src of imagensUsadas(cena, s)) if (!porUrl.has(src)) porUrl.set(src, await comoDataUri(src));
    const png = Buffer.from(
      await new ImageResponse(createElement(LaminaCena, { cena, lamina: s, largura: w, marca, resolverMidia: (src: string) => (porUrl.has(src) ? porUrl.get(src)! : src) }), { width: w, height: h, fonts: fontesCena }).arrayBuffer(),
    );
    writeFileSync(path.join(PNGS, `${fx.peca}-editor-s${s + 1}.png`), png);
    editor.push(png);
  }
  return { arte: out, semFoto, editor, real: !!real };
}

/** Folha: linha VIRAL (todas as lâminas), R14 (a peça nova), SEM FOTO (a reserva), EDITOR e R13 (a peça de antes). */
async function folha(fx: Fixture, novas: Buffer[], semFoto: Buffer[], editor: Buffer[], real: boolean) {
  const virais = readdirSync(VIRAIS)
    .filter((f) => f.startsWith(`${fx.peca}--viral-l`) && f.endsWith(".jpg"))
    .sort((a, b) => Number(a.match(/-l(\d+)/)![1]) - Number(b.match(/-l(\d+)/)![1]))
    .map((f) => path.join(VIRAIS, f));
  const antes = Array.from({ length: 10 }, (_, k) => path.join(ANTES, `${fx.peca}-s${k + 1}.png`)).filter(existsSync);
  const L = 300, A = 375, V = 10, ROT = 96;
  const linhas: { rotulo: string; imgs: (string | Buffer)[] }[] = [
    { rotulo: "VIRAL", imgs: virais },
    { rotulo: real ? "R14 dna real" : "R14 fixture", imgs: novas },
    { rotulo: "SEM FOTO", imgs: semFoto },
    { rotulo: "EDITOR", imgs: editor },
    { rotulo: "R13", imgs: antes },
  ];
  const col = Math.max(...linhas.map((l) => l.imgs.length));
  const W = ROT + col * (L + V) + V;
  const H = linhas.length * (A + V) + V;
  const comp: { input: Buffer; left: number; top: number }[] = [];
  for (const [r, l] of linhas.entries()) {
    const svg = `<svg width="${ROT}" height="${A}" xmlns="http://www.w3.org/2000/svg">${l.rotulo.split(" ").map((p, k) => `<text x="8" y="${28 + k * 24}" font-family="Helvetica" font-size="20" font-weight="700" fill="#f5d90a">${p}</text>`).join("")}</svg>`;
    comp.push({ input: Buffer.from(svg), left: 0, top: V + r * (A + V) });
    for (const [k, img] of l.imgs.entries()) {
      comp.push({ input: await sharp(img).resize(L, A, { fit: "contain", background: "#222222" }).toBuffer(), left: ROT + V + k * (L + V), top: V + r * (A + V) });
    }
  }
  const arq = path.join(SAIDA, `folha-${fx.peca}.jpg`);
  await sharp({ create: { width: W, height: H, channels: 3, background: "#222222" } }).composite(comp).jpeg({ quality: 82 }).toFile(arq);
  console.log(`folha: ${arq}`);
}

// ---------------------------------------------------------------- galeria: uma lâmina por composição do contrato

const COMPOSICOES_GALERIA: { composicao: string; titulo: string; texto: string; posicao?: string; grifo?: string; foto?: boolean; tom?: string; visual?: unknown }[] = [
  { composicao: "texto-sobre-foto", titulo: "O papel que ninguém leu", texto: "Uma matrícula atualizada mostrou o que o vendedor não falou.", posicao: "base", foto: true },
  { composicao: "foto-topo-texto-base", titulo: "Antes de assinar", texto: "Peça a matrícula atualizada e leia junto com quem entende.", foto: true, grifo: "marca-texto" },
  { composicao: "texto-topo-foto-base", titulo: "Dois dias depois", texto: "O papel chegou e o problema apareceu: R$ 312 de dívida de condomínio.", grifo: "sublinhado" },
  { composicao: "foto-lado-texto", titulo: "O que mudou", texto: "Hoje a conferência leva 15 minutos e cabe numa folha.", foto: true },
  { composicao: "so-texto", titulo: "Ninguém lê o contrato inteiro", texto: "A gente sabe. Por isso a gente lê por você.", posicao: "centro", grifo: "circulo" },
  { composicao: "cartao", titulo: "Opção 1: tom amigável", texto: "Soa como conversa de balcão. Cliente se sente lembrado, não cobrado.", posicao: "base", grifo: "cor" },
  { composicao: "numero-gigante", titulo: "R$ 312 por mês em taxa esquecida", texto: "É o que a média dos clientes descobre na primeira conferência.", visual: { tipo: "numero", destaque: "R$ 312" } },
  { composicao: "lista", titulo: "O que conferir", texto: "", visual: { tipo: "checklist", itens: ["Matrícula atualizada", "Certidões do vendedor", "Dívida de condomínio", "IPTU do ano"] } },
  { composicao: "comparacao", titulo: "Dois tons de cobrança", texto: "", visual: { tipo: "comparacao", antes: "Tom amigável: lembra sem pressionar", depois: "Tom firme: valor, data e como pagar" } },
  { composicao: "print-post", titulo: "meu cunhado conferia o extrato na mão", texto: "perdeu R$ 6 mil num mês\n\nnão foi falta de atenção. foi falta de sistema", tom: "claro" },
  { composicao: "print-conversa", titulo: "Cliente: oi, vi que caiu a cobrança de novo", texto: "Cliente: já paguei semana passada\nEu: vou conferir agora e te mando o comprovante\nCliente: obrigado!", tom: "claro" },
  { composicao: "ilustracao-com-texto", titulo: "Simples Nacional na reforma", texto: "O que muda para quem fatura até R$ 4,8 milhões.", posicao: "base", grifo: "caixa" },
  { composicao: "grafico", titulo: "Inadimplência caiu", texto: "Em janeiro eram 18%, em março 11% e em junho 6%.", grifo: "nenhum" },
  { composicao: "colagem", titulo: "Um dia na loja", texto: "Do pedido à entrega, tudo passa por aqui.", foto: true, posicao: "base" },
  { composicao: "foto-sem-texto", titulo: "", texto: "", foto: true },
  { composicao: "citacao", titulo: "Reforço que cobra e some não é reforço.", texto: "", posicao: "centro", grifo: "negrito" },
];

async function galeria() {
  const base = AMOSTRA.itens.find((i) => i.id === "r13-d93644b691")!.arte!;
  const brand = { ...base.brand, paleta: { ...base.brand.paleta, todas: [] } } as unknown as BrandProfile;
  const foto = await dataUri("data/qualidade/r10/kit/fintech/foto-2.jpg");
  const foto2 = await dataUri("data/qualidade/r10/kit/fintech/foto-1.jpg");
  const pngs: Buffer[] = [];
  for (const g of COMPOSICOES_GALERIA) {
    const dna = JSON.parse(readFileSync(path.join(FIX, "r13-d93644b691.json"), "utf8")).dna as DnaVisual;
    const lamina = {
      ...dna.laminas[1],
      n: 1,
      papel: "capa" as const,
      composicao: g.composicao as DnaVisual["laminas"][number]["composicao"],
      texto: { ...dna.laminas[1].texto, posicao: (g.posicao ?? "topo") as "topo", tamanho_titulo: "medio" as const, palavras_titulo: 6, palavras_corpo: 30, grifo: (g.grifo ?? "negrito") as "negrito", onde_grifo: "a última frase" },
      imagem: { ...dna.laminas[1].imagem, tipo: g.composicao === "ilustracao-com-texto" ? ("ilustracao" as const) : ("lugar" as const) },
    };
    const dnaG: DnaVisual = { ...dna, identidade: { ...dna.identidade, tom_fundo: (g.tom ?? dna.identidade.tom_fundo) as "claro" }, moldura: { ...dna.moldura, cabecalho: "nenhum", rodape: "nenhum", borda: "nenhuma" }, laminas: [lamina] };
    const post = {
      ...base.post,
      template: "capa-gancho",
      slides: [{ titulo: g.titulo, texto: g.texto.replace(/\\n/g, "\n"), ...(g.visual ? { visual: g.visual } : {}) }],
      legendas: { instagram: "", linkedin: "", x: "", facebook: "" },
      viral_origem: { ...(base.post.viral_origem ?? {}), dna: dnaG },
      autor: { nome: "Rodrigo Teixeira", arroba: "@rodrigoteixeira", selo: true },
      destaque: undefined,
    } as unknown as PostGerado;
    const fonts = await fontesDaArte(post, brand, "");
    const fotos: Record<string, string> = g.foto ? { "lamina:0": foto, "lamina:1": foto2, autor: foto2 } : { autor: foto2 };
    const props: ArteProps = { post, template: "capa-gancho", slide: 0, brand, tema: temaDaMarca(brand), w: 1080, h: 1350, logo: null, foto: null, fotos };
    const png = Buffer.from(await new ImageResponse(createElement(Arte, props), { width: 1080, height: 1350, fonts }).arrayBuffer());
    writeFileSync(path.join(PNGS, `galeria-${g.composicao}.png`), png);
    pngs.push(png);
  }
  const L = 360, A = 450, V = 12, POR = 4;
  const comp: { input: Buffer; left: number; top: number }[] = [];
  for (const [k, p] of pngs.entries()) comp.push({ input: await sharp(p).resize(L, A).toBuffer(), left: V + (k % POR) * (L + V), top: V + Math.floor(k / POR) * (A + V) });
  await sharp({ create: { width: POR * (L + V) + V, height: Math.ceil(pngs.length / POR) * (A + V) + V, channels: 3, background: "#222222" } }).composite(comp).jpeg({ quality: 82 }).toFile(path.join(SAIDA, "folha-galeria.jpg"));
  console.log("galeria: data/qualidade/r14/render-teste/folha-galeria.jpg");
}

async function main() {
  if (process.argv.includes("--galeria")) return galeria();
  const pedidas = process.argv.slice(2);
  const arquivos = readdirSync(FIX).filter((f) => f.endsWith(".json") && (!pedidas.length || pedidas.some((p) => f.includes(p))));
  for (const f of arquivos) {
    const fx = JSON.parse(readFileSync(path.join(FIX, f), "utf8")) as Fixture;
    const { arte, semFoto, editor, real } = await renderPeca(fx);
    console.log(`${fx.peca}: ${arte.length} lâmina(s), DNA ${real ? "real do radar" : "da fixture"}`);
    await folha(fx, arte, semFoto, editor, real);
  }
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
