// Rodada 15 (arte): as folhas que o Bruno vê. Para cada peça da amostra r14 v1 (data/qualidade/r14/amostra-v1/
// escolhidos.json), três linhas: VIRAL (as lâminas do post real), R14 (a arte reprovada) e R15 (a mesma peça, com o MESMO
// texto, só a arte nova). Também a folha da régua de gosto (os 10 virais escolhidos). Sem IA.
//   npx tsx --tsconfig tsconfig.json scripts/r15-arte-folhas.ts [--regua | --final]
// Variáveis: R15_RADAR (pasta .radar-midia do repositório principal, com as lâminas dos virais).
import { existsSync, mkdirSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import sharp, { type OverlayOptions } from "sharp";

const RAIZ = process.cwd();
const RADAR = process.env.R15_RADAR ?? path.resolve(RAIZ, "../social.Ai-1/.radar-midia");
const AMOSTRA = path.join(RAIZ, "data/qualidade/r14/amostra-v1");
const R15 = path.join(RAIZ, "data/qualidade/r15/arte");
const SAIDA = path.join(R15, "folhas");
mkdirSync(SAIDA, { recursive: true });

interface Escolhido {
  id: string;
  tela_r13: number;
  nicho: string;
  formato: string;
  viral: string | null;
}

/** As lâminas do viral (l1, l2... ou a capa do vídeo), em qualquer pasta de nicho do radar. */
function laminasDoViral(id: string | null): string[] {
  if (!id || !existsSync(RADAR)) return [];
  for (const nicho of readdirSync(RADAR)) {
    const dir = path.join(RADAR, nicho, id);
    if (!existsSync(dir)) continue;
    const ls = readdirSync(dir).filter((f) => /^l\d+\.jpg$/.test(f)).sort((a, b) => Number(a.slice(1, -4)) - Number(b.slice(1, -4)));
    if (ls.length) return ls.map((f) => path.join(dir, f));
    if (existsSync(path.join(dir, "capa.jpg"))) return [path.join(dir, "capa.jpg")];
  }
  return [];
}

const artes = (dir: string, id: string) =>
  existsSync(dir)
    ? readdirSync(dir)
        .filter((f) => f.startsWith(`${id}-s`) && f.endsWith(".png"))
        .sort((a, b) => Number(a.match(/-s(\d+)/)![1]) - Number(b.match(/-s(\d+)/)![1]))
        .map((f) => path.join(dir, f))
    : [];

const rotuloSvg = (linhas: string[], w: number, h: number, tam = 22) =>
  Buffer.from(
    `<svg width="${w}" height="${h}" xmlns="http://www.w3.org/2000/svg">${linhas
      .map((p, k) => `<text x="10" y="${32 + k * (tam + 8)}" font-family="Helvetica" font-size="${tam}" font-weight="700" fill="${k ? "#d9d9d9" : "#f5d90a"}">${p.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</text>`)
      .join("")}</svg>`,
  );

/** --final (volta final da R15): a amostra v1 do Bruno (data/qualidade/r15/amostra) com o MESMO texto e a arte final. */
const FINAL = process.argv.includes("--final");
const AMOSTRA_V1 = path.join(RAIZ, "data/qualidade/r15/amostra");
const SAIDA_FINAL = path.join(R15, "folhas-final");

async function folhaDaPeca(e: Escolhido, ordem: number) {
  const linhas = FINAL
    ? [
        { rotulo: ["VIRAL"], imgs: laminasDoViral(e.viral) },
        { rotulo: ["V1", "o que o", "Bruno viu"], imgs: artes(path.join(AMOSTRA_V1, "artes"), e.id) },
        { rotulo: ["FINAL", "mesmo texto,", "arte nova"], imgs: artes(path.join(R15, "artes-final"), e.id) },
      ]
    : [
        { rotulo: ["VIRAL"], imgs: laminasDoViral(e.viral) },
        { rotulo: ["R14", "reprovada"], imgs: artes(path.join(AMOSTRA, "artes"), e.id) },
        { rotulo: ["R15", "arte nova,", "mesmo texto"], imgs: artes(path.join(R15, "artes"), e.id) },
      ];
  if (!linhas[2].imgs.length) return null;
  const L = 360, A = 450, V = 12, ROT = 150, TOPO = 56;
  const col = Math.max(...linhas.map((l) => l.imgs.length));
  const W = ROT + col * (L + V) + V;
  const H = TOPO + linhas.length * (A + V) + V;
  const comp: OverlayOptions[] = [{ input: rotuloSvg([`${String(ordem).padStart(2, "0")} · ${e.nicho} · ${e.formato} · ${e.id}`], W, TOPO, 26), left: 0, top: 6 }];
  for (const [r, l] of linhas.entries()) {
    const top = TOPO + r * (A + V);
    comp.push({ input: rotuloSvg(l.rotulo, ROT, A), left: 0, top });
    for (const [k, img] of l.imgs.entries()) comp.push({ input: await sharp(img).resize(L, A, { fit: "contain", background: "#1b1b1b" }).toBuffer(), left: ROT + k * (L + V), top });
  }
  const arq = path.join(FINAL ? SAIDA_FINAL : SAIDA, `${String(ordem).padStart(2, "0")}-${e.id}.jpg`);
  await sharp({ create: { width: W, height: H, channels: 3, background: "#1b1b1b" } }).composite(comp).jpeg({ quality: 84 }).toFile(arq);
  return arq;
}

/** A régua de gosto: os 10 virais com o número e o porquê, numa folha só. */
async function regua() {
  const lista = JSON.parse(readFileSync(path.join(R15, "regua/regua-10.json"), "utf8")) as { n: number; post_id: string; nicho: string; porque: string }[];
  const L = 432, A = 540, V = 16, TX = 150, POR = 5;
  const comp: OverlayOptions[] = [];
  for (const [k, v] of lista.entries()) {
    const img = laminasDoViral(v.post_id)[0];
    if (!img) continue;
    const x = V + (k % POR) * (L + V);
    const y = V + Math.floor(k / POR) * (A + TX + V);
    comp.push({ input: await sharp(img).resize(L, A, { fit: "cover", position: "top" }).toBuffer(), left: x, top: y });
    const palavras = `${v.n}. ${v.porque}`.split(" ");
    const ls: string[] = [];
    for (const p of palavras) {
      const ult = ls[ls.length - 1];
      if (ult && (ult + " " + p).length <= 44) ls[ls.length - 1] = ult + " " + p;
      else ls.push(p);
    }
    const svg = `<svg width="${L}" height="${TX}" xmlns="http://www.w3.org/2000/svg">${ls
      .slice(0, 5)
      .map((t, j) => `<text x="0" y="${26 + j * 26}" font-family="Helvetica" font-size="20" font-weight="${j ? 400 : 700}" fill="#f2f2f2">${t.replace(/&/g, "&amp;")}</text>`)
      .join("")}</svg>`;
    comp.push({ input: Buffer.from(svg), left: x, top: y + A + 8 });
  }
  const linhas = Math.ceil(lista.length / POR);
  const arq = path.join(SAIDA, "regua-de-gosto.png");
  await sharp({ create: { width: POR * (L + V) + V, height: linhas * (A + TX + V) + V, channels: 3, background: "#1b1b1b" } }).composite(comp).png().toFile(arq);
  console.log(path.relative(RAIZ, arq));
}

async function main() {
  if (process.argv.includes("--regua")) return regua();
  if (FINAL) mkdirSync(SAIDA_FINAL, { recursive: true });
  const { escolhidos } = JSON.parse(readFileSync(path.join(FINAL ? AMOSTRA_V1 : AMOSTRA, "escolhidos.json"), "utf8")) as { escolhidos: Escolhido[] };
  for (const [k, e] of escolhidos.entries()) {
    const arq = await folhaDaPeca(e, k + 1);
    console.log(arq ? path.relative(RAIZ, arq) : `${e.id} (${e.formato}): sem arte (roteiro de vídeo)`);
  }
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
