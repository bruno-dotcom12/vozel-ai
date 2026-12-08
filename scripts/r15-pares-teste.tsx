// Rodada 15 (arte): folha de teste dos pares de fonte candidatos, no Satori e no tamanho real (1080x1350). Cada linha é
// um par (título + corpo) em três lâminas: capa sobre foto, miolo tipográfico claro e frase só tipografia no escuro.
// Sem IA. As fontes candidatas vêm de R15_FONTES (TTF baixados do Google Fonts) ou de assets/fonts.
//   nice -n 10 npx tsx --tsconfig tsconfig.json scripts/r15-pares-teste.tsx
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { createElement as h } from "react";
import { ImageResponse } from "next/og";
import sharp from "sharp";

const CAND = process.env.R15_FONTES ?? "";
const SAIDA = process.env.R15_SAIDA ?? "data/qualidade/r15/arte/folhas";
const PNGS = process.env.R15_PNG ?? path.join(SAIDA, "..", "pngs");
mkdirSync(SAIDA, { recursive: true });
mkdirSync(PNGS, { recursive: true });

const arq = (nome: string) => [path.join(CAND, `${nome}.ttf`), path.join("assets/fonts", `${nome}.ttf`)].find(existsSync)!;
const ab = (nome: string) => {
  const b = readFileSync(arq(nome));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
};

interface Par {
  id: string;
  titulo: { arquivo: string; peso: number; caixaAlta?: boolean; lh: number; ls?: number };
  corpo: { arquivo: string; peso: number };
}

const PARES: Par[] = (process.env.R15_PARES ? JSON.parse(readFileSync(process.env.R15_PARES, "utf8")) : []) as Par[];

const FOTO = "data/qualidade/r10/kit/ecommerce-dtc/foto-1.jpg";
const TXT = {
  capa: "Perdi 312 reais no fechamento do mês. Sabe onde estavam?",
  titulo: "O erro estava numa taxa de cartão",
  corpo: "Duas vendas de terça. A maquininha cobrou antecipação e ninguém viu no extrato.",
  frase: "Ninguém lê o contrato inteiro.",
};

async function foto() {
  const b = await sharp(FOTO).resize(1080, 1350, { fit: "cover" }).jpeg({ quality: 85 }).toBuffer();
  return `data:image/jpeg;base64,${b.toString("base64")}`;
}

function laminas(p: Par, fotoUri: string) {
  const T = { fontFamily: "T", fontWeight: p.titulo.peso, lineHeight: p.titulo.lh, letterSpacing: p.titulo.ls ?? 0, textTransform: p.titulo.caixaAlta ? ("uppercase" as const) : ("none" as const) };
  const C = { fontFamily: "C", fontWeight: p.corpo.peso, lineHeight: 1.35 };
  const capa = h(
    "div",
    { style: { width: 1080, height: 1350, display: "flex", position: "relative" } },
    h("img", { src: fotoUri, width: 1080, height: 1350, style: { position: "absolute", top: 0, left: 0, objectFit: "cover" } }),
    h("div", { style: { position: "absolute", top: 0, left: 0, width: 1080, height: 1350, backgroundImage: "linear-gradient(to top, rgba(0,0,0,0.7) 0%, rgba(0,0,0,0.25) 45%, rgba(0,0,0,0) 70%)" } }),
    h("div", { style: { position: "absolute", left: 84, right: 84, bottom: 110, display: "flex", flexDirection: "column" } }, h("div", { style: { ...T, color: "#fff", fontSize: 104 } }, TXT.capa)),
  );
  const miolo = h(
    "div",
    { style: { width: 1080, height: 1350, display: "flex", flexDirection: "column", justifyContent: "center", padding: "0 96px", background: "#f4efe6" } },
    h("div", { style: { ...T, color: "#1a1714", fontSize: 96 } }, TXT.titulo),
    h("div", { style: { ...C, color: "#3d3833", fontSize: 44, marginTop: 40 } }, TXT.corpo),
  );
  const frase = h(
    "div",
    { style: { width: 1080, height: 1350, display: "flex", flexDirection: "column", justifyContent: "flex-end", padding: "0 90px 140px", background: "#111" } },
    h("div", { style: { ...T, color: "#fff", fontSize: 150 } }, TXT.frase),
  );
  return [capa, miolo, frase];
}

async function main() {
  const fotoUri = await foto();
  const linhas: { id: string; pngs: Buffer[] }[] = [];
  for (const p of PARES) {
    const fonts = [
      { name: "T", data: ab(p.titulo.arquivo), weight: p.titulo.peso as 400, style: "normal" as const },
      { name: "C", data: ab(p.corpo.arquivo), weight: p.corpo.peso as 400, style: "normal" as const },
    ];
    const pngs: Buffer[] = [];
    for (const [k, el] of laminas(p, fotoUri).entries()) {
      const png = Buffer.from(await new ImageResponse(el, { width: 1080, height: 1350, fonts }).arrayBuffer());
      writeFileSync(path.join(PNGS, `par-${p.id.replace(/[^\p{L}\p{N}-]+/gu, "_")}-${k + 1}.png`), png);
      pngs.push(png);
    }
    linhas.push({ id: p.id, pngs });
    console.log("par", p.id);
  }
  const L = 432, A = 540, V = 12, ROT = 300;
  const comp: { input: Buffer; left: number; top: number }[] = [];
  for (const [r, l] of linhas.entries()) {
    const svg = `<svg width="${ROT}" height="${A}" xmlns="http://www.w3.org/2000/svg">${l.id.split("|").map((p, k) => `<text x="12" y="${40 + k * 30}" font-family="Helvetica" font-size="24" font-weight="700" fill="#f5d90a">${p.replace(/&/g, "&amp;")}</text>`).join("")}</svg>`;
    comp.push({ input: Buffer.from(svg), left: 0, top: V + r * (A + V) });
    for (const [k, png] of l.pngs.entries()) comp.push({ input: await sharp(png).resize(L, A).toBuffer(), left: ROT + k * (L + V), top: V + r * (A + V) });
  }
  const nome = process.env.R15_NOME ?? "pares-candidatos";
  await sharp({ create: { width: ROT + 3 * (L + V), height: linhas.length * (A + V) + V, channels: 3, background: "#222222" } }).composite(comp).jpeg({ quality: 82 }).toFile(path.join(SAIDA, `${nome}.jpg`));
  console.log(path.join(SAIDA, `${nome}.jpg`));
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
