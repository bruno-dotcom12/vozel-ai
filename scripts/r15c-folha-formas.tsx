// Rodada 15C, Fase 3 (mudança do Bruno, 05/10 à noite; prova sem custo): uma lâmina de cada forma aprovada
// (data/referencias-bruno/formas-aprovadas.json), cada uma numa marca da amostra com a identidade dela (nascida das
// fichas, com a distância entre marcas). Sem IA e sem gerar imagem: as fotos são as que a amostra da R15 já tem e os textos
// são de exemplo, só para mostrar o desenho de cada forma.
//
//   npx tsx scripts/r15c-folha-formas.tsx   →  data/qualidade/r15c/formas/
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import React from "react";
import { ImageResponse } from "next/og";
import sharp from "sharp";
import { Arte } from "@/lib/render/templates";
import { temaDaMarca, TAMANHOS } from "@/lib/render/tema";
import { fontesDaArte } from "@/lib/render/fonts";
import { gerarIdentidade, type IdentidadeVisual } from "@/lib/render/identidade";
import type { BrandProfile, PostGerado, TemplateId } from "@/lib/types";

const RAIZ = process.cwd();
const PASTA = path.join(RAIZ, "data/qualidade/r15c/formas");
const IMG = path.join(RAIZ, "data/qualidade/r15/amostra/imagens/ia");
const LADO = { w: 300, h: 375 };

type Peca = { forma: string; nome: string; nicho: string; foto: string; slide: number; template?: TemplateId; post: Partial<PostGerado> & { slides: PostGerado["slides"] } & Record<string, unknown> };

const PECAS: Peca[] = [
  {
    forma: "cena_do_grupo_meme", nome: "Cena do grupo em meme", nicho: "pets", foto: "pets/501d5a9beada07b5a15b592d2a84de1c.jpg", slide: 0,
    post: { slides: [{ titulo: "Tutor: “ele não faz nada”", texto: "O cachorro:" }, { titulo: "Tutor: “foi do nada”", texto: "" }, { titulo: "Manda para o tutor que jura que foi do nada", texto: "" }] },
  },
  {
    forma: "frase_sobre_foto", nome: "Frase de impacto sobre foto", nicho: "imobiliario", foto: "imobiliario/571fb0e16058f895ac9ab08ac98885bd.jpg", slide: 0,
    post: { destaque: "primeiro aviso", slides: [{ titulo: "Barato demais para o bairro é o primeiro aviso", texto: "" }, { titulo: "Peça a matrícula antes do sinal", texto: "" }, { titulo: "Manda para quem está procurando apê", texto: "" }] },
  },
  {
    forma: "serie_de_tweets_com_foto", nome: "História em série de tweets com foto", nicho: "fintech", foto: "fintech/04a80d6d3282037c70677114ffc93d2a.jpg", slide: 1, template: "print-x",
    post: {
      fio: true, autor: { nome: "Vânia Rocha", arroba: "" },
      slides: [
        { titulo: "", texto: "Eu cobrava aluno atrasado com vergonha.\nMandava mensagem pedindo desculpa por cobrar" },
        { titulo: "", texto: "Um dia a mãe de um aluno me respondeu:\n“Professora, eu nem sabia que tinha vencido”", cena: "x" },
        { titulo: "", texto: "Ali eu entendi que avisar antes não é chato" },
      ],
    },
  },
  {
    forma: "passo_a_passo_com_imagem", nome: "Passo a passo com imagem", nicho: "fitness", foto: "fitness/1113eb3161a6830f600c8acee67ffbce.jpg", slide: 1,
    post: { slides: [{ titulo: "Três exercícios para subir a escada sem medo", texto: "" }, { titulo: "Passo 1: sentar e levantar da cadeira", texto: "Dez vezes, devagar, sem apoiar as mãos" }, { titulo: "Salva para fazer amanhã cedo", texto: "" }] },
  },
  {
    forma: "lista_de_identificacao", nome: "Lista em que o leitor se reconhece", nicho: "ecommerce-dtc", foto: "fitness/d90371778d7e9d41b97b17eda8c1d0cc.jpg", slide: 1,
    post: { slides: [{ titulo: "Coisas que quem toma chimarrão de verdade faz", texto: "" }, { titulo: "Cheira a erva antes de abrir o pacote", texto: "" }, { titulo: "Qual desses é você?", texto: "" }] },
  },
  {
    forma: "curiosidade_com_dado", nome: "Curiosidade com dado", nicho: "saas-b2b", foto: "saas-b2b/d17bf1798cf1ea68e5ec206e8ed85290.jpg", slide: 1,
    post: { slides: [{ titulo: "A taxa que ninguém confere", texto: "" }, { titulo: "Cada venda tem a sua taxa", texto: "E o total do mês esconde a que está errada", visual: { tipo: "grifo", trecho: "total do mês" } }, { titulo: "Manda para quem tem maquininha", texto: "" }] },
  },
  {
    forma: "emocao_em_serie", nome: "Emoção em série", nicho: "psicologia", foto: "fitness/d90371778d7e9d41b97b17eda8c1d0cc.jpg", slide: 0,
    post: { slides: [{ titulo: "Medo de pedir ajuda e parecer fraca", texto: "" }, { titulo: "Medo de começar e não dar conta", texto: "" }, { titulo: "Manda para quem está adiando", texto: "" }] },
  },
];

const rotulo = (texto: string, w: number, h: number, fs = 17) =>
  Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="100%" height="100%" fill="#ffffff"/><text x="4" y="${h / 2 + fs / 3}" font-family="Helvetica, Arial" font-size="${fs}" font-weight="700" fill="#16130f">${texto.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</text></svg>`);

async function principal() {
  mkdirSync(PASTA, { recursive: true });
  const feitas: IdentidadeVisual[] = [];
  const miniaturas: { rot: string; sub: string; img: Buffer }[] = [];
  for (const pc of PECAS) {
    const a = JSON.parse(readFileSync(path.join(RAIZ, "data/qualidade/r15/amostra/pautas", `${pc.nicho}.json`), "utf8")).analise;
    const base = { ...a.brand, paleta: { ...a.brand.paleta, todas: [] }, fontes: { ...a.brand.fontes, titulo: a.brand.fontes?.titulo || "Inter", corpo: a.brand.fontes?.corpo || "Inter" } } as BrandProfile;
    const id = gerarIdentidade(base, pc.nicho, feitas);
    feitas.push(id);
    const brand = { ...base, identidade: id } as BrandProfile;
    const foto = `data:image/jpeg;base64,${(await sharp(path.join(IMG, pc.foto)).resize(1080, 1350, { fit: "cover" }).jpeg({ quality: 86 }).toBuffer()).toString("base64")}`;
    const template = pc.template ?? "capa-gancho";
    const post = { id: `forma-${pc.forma}`, rede_principal: "instagram", formato: "carrossel", gancho: pc.post.slides[0].titulo || pc.post.slides[0].texto, hashtags: [], legendas: { instagram: "", linkedin: "", x: "", facebook: "" }, padrao_inspirador: "", por_que: "", ...pc.post, template, forma: pc.forma } as unknown as PostGerado;
    const { w, h } = TAMANHOS.feed;
    const fonts = await fontesDaArte(post, brand, "");
    const fotos = { [`lamina:${pc.slide}`]: foto };
    const r = new ImageResponse(<Arte post={post} template={template} slide={pc.slide} brand={brand} tema={temaDaMarca(brand)} w={w} h={h} logo={null} foto={pc.slide === 0 ? foto : null} fotos={fotos} />, { width: w, height: h, fonts });
    const png = Buffer.from(await r.arrayBuffer());
    writeFileSync(path.join(PASTA, `${pc.forma}.png`), png);
    miniaturas.push({ rot: pc.nome, sub: `${base.nome} · ${id.fonte_titulo} · grifo ${id.grifo}`, img: await sharp(png).resize(LADO.w, LADO.h).png().toBuffer() });
    console.log(`${pc.forma}: ${base.nome} (${id.fonte_titulo}, ${id.composicao}, grifo ${id.grifo}, ${id.assinatura})`);
  }
  const gap = 14;
  const cab = 50;
  const W = gap + miniaturas.length * (LADO.w + gap);
  const H = cab + LADO.h + gap;
  const camadas: import("sharp").OverlayOptions[] = [];
  miniaturas.forEach((m, k) => {
    const x = gap + k * (LADO.w + gap);
    camadas.push({ input: rotulo(m.rot, LADO.w, 26, 16), left: x, top: 0 });
    camadas.push({ input: rotulo(m.sub, LADO.w, 22, 12), left: x, top: 26 });
    camadas.push({ input: m.img, left: x, top: cab });
  });
  await sharp({ create: { width: W, height: H, channels: 3, background: "#ffffff" } }).composite(camadas).png().toFile(path.join(PASTA, "folha.png"));
  console.log(`folha em ${path.relative(RAIZ, path.join(PASTA, "folha.png"))}`);
}

principal().catch((e) => {
  console.error(e);
  process.exit(1);
});
