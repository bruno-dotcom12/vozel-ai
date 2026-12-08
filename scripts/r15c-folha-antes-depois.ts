// R15C, correção de formatação (Bruno, 06/10): as lâminas que ele apontou, antes e depois, lado a lado. Sem IA: lê as
// artes guardadas em data/qualidade/r15c/formatacao/{antes,depois}.
//
//   npx tsx scripts/r15c-folha-antes-depois.ts   →  data/qualidade/r15c/formatacao/antes-e-depois.png
import { readdirSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";

const PASTA = path.join(process.cwd(), "data/qualidade/r15c/formatacao");
const LADO = { w: 288, h: 360 };
const GAP = 12;
const ROTULO = 30;
const ITENS: [string, string][] = [
  ["r15c-68d518b62d-s1", "1. Respiro: SaaS, lâmina 1 (meme)"],
  ["r15c-7475cb18df-s1", "1 e 3. Respiro e enquadramento: fintech 4, lâmina 1"],
  ["r15c-7475cb18df-s2", "1 e 3. Respiro e enquadramento: fintech 4, lâmina 2"],
  ["r15c-325928efe3-s4", "2. Fonte igual: imobiliário, lâmina 4"],
  ["r15c-325928efe3-s5", "2. Fonte igual: imobiliário, lâmina 5 (continuação)"],
  ["r15c-325928efe3-s6", "2. Fonte igual: imobiliário, lâmina 6"],
  ["r15c-cf0f554be7-s1", "3. Fio no centro, base da marca: lâmina 1"],
  ["r15c-cf0f554be7-s2", "3. Fio no centro, base da marca: lâmina 2"],
  ["r15c-cf0f554be7-s3", "3. Fio no centro, base da marca: lâmina 3"],
  ["r15c-7475cb18df-s6", "4. Chamada grande: fintech 4, final"],
  ["r15c-3e2d38fe88-s6", "4. Chamada grande: pets, final"],
];

const rotulo = (texto: string, w: number, h: number, fs = 15) =>
  Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="100%" height="100%" fill="#ffffff"/><text x="4" y="${h / 2 + fs / 3}" font-family="Helvetica, Arial" font-size="${fs}" font-weight="700" fill="#16130f">${texto.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</text></svg>`);

async function principal() {
  const tem = new Set(readdirSync(path.join(PASTA, "depois")));
  const itens = ITENS.filter(([id]) => tem.has(`${id}.png`));
  const colW = 2 * LADO.w + GAP;
  const porLinha = 3;
  const linhas = Math.ceil(itens.length / porLinha);
  const W = GAP + porLinha * (colW + 2 * GAP);
  const H = GAP + 24 + linhas * (ROTULO + 20 + LADO.h + GAP * 2);
  const camadas: import("sharp").OverlayOptions[] = [{ input: rotulo("Antes (esquerda) e depois (direita)", W - 2 * GAP, 24, 16), left: GAP, top: GAP / 2 }];
  for (const [k, [id, nome]] of itens.entries()) {
    const x = GAP + (k % porLinha) * (colW + 2 * GAP);
    const y = GAP + 24 + Math.floor(k / porLinha) * (ROTULO + 20 + LADO.h + GAP * 2);
    camadas.push({ input: rotulo(nome, colW, ROTULO, 14), left: x, top: y });
    for (const [j, lado] of (["antes", "depois"] as const).entries()) {
      camadas.push({ input: rotulo(lado, LADO.w, 20, 12), left: x + j * (LADO.w + GAP), top: y + ROTULO });
      camadas.push({ input: await sharp(path.join(PASTA, lado, `${id}.png`)).resize(LADO.w, LADO.h).png().toBuffer(), left: x + j * (LADO.w + GAP), top: y + ROTULO + 20 });
    }
  }
  const destino = path.join(PASTA, "antes-e-depois.png");
  await sharp({ create: { width: W, height: H, channels: 3, background: "#ececec" } }).composite(camadas).png().toFile(destino);
  console.log(`folha em ${path.relative(process.cwd(), destino)}`);
}

principal().catch((e) => {
  console.error(e);
  process.exit(1);
});
