// Rodada 15C, Fase 3 (Vitral): folha de contato das 10 peças da amostra nova, uma linha por peça com todas as lâminas, para
// o Maestro e o Bruno verem a arte de uma vez. Sem IA: lê as artes que o `--render` gravou.
//
//   npx tsx scripts/r15c-folha-contato.ts [--pasta amostra]   →  data/qualidade/r15c/<pasta>/folha-contato.png
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";

const RAIZ = process.cwd();
const NOME = process.argv.includes("--pasta") ? process.argv[process.argv.indexOf("--pasta") + 1] : "amostra";
const PASTA = path.join(RAIZ, "data/qualidade/r15c", NOME);
const ARTES = path.join(PASTA, "artes");
const LADO = { w: 216, h: 270 };
const GAP = 10;
const ROTULO = 34;
const MAX = 10;

const rotulo = (texto: string, w: number, h: number, fs = 18) =>
  Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="100%" height="100%" fill="#ffffff"/><text x="6" y="${h / 2 + fs / 3}" font-family="Helvetica, Arial" font-size="${fs}" font-weight="700" fill="#16130f">${texto.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</text></svg>`);

async function principal() {
  const escolha = JSON.parse(readFileSync(path.join(PASTA, "escolhidos.json"), "utf8")) as { escolhidos: { id: string; nicho: string; formato: string; layout?: string }[] };
  const arquivos = existsSync(ARTES) ? readdirSync(ARTES) : [];
  const linhas = escolha.escolhidos.map((x) => ({
    x,
    laminas: arquivos.filter((f) => f.startsWith(`${x.id}-s`)).sort((a, b) => Number(a.match(/-s(\d+)\.png$/)![1]) - Number(b.match(/-s(\d+)\.png$/)![1])).slice(0, MAX),
  }));
  const W = GAP + MAX * (LADO.w + GAP);
  const H = GAP + linhas.length * (ROTULO + LADO.h + GAP);
  const camadas: import("sharp").OverlayOptions[] = [];
  for (const [k, l] of linhas.entries()) {
    const y = GAP + k * (ROTULO + LADO.h + GAP);
    camadas.push({ input: rotulo(`${k + 1}. ${l.x.nicho} · ${l.x.formato}${l.x.layout ? ` · ${l.x.layout}` : ""} · ${l.laminas.length} lâmina(s)`, W - 2 * GAP, ROTULO), left: GAP, top: y });
    for (const [j, f] of l.laminas.entries()) {
      camadas.push({ input: await sharp(path.join(ARTES, f)).resize(LADO.w, LADO.h, { fit: "contain", background: "#ffffff" }).png().toBuffer(), left: GAP + j * (LADO.w + GAP), top: y + ROTULO });
    }
  }
  const destino = path.join(PASTA, "folha-contato.png");
  await sharp({ create: { width: W, height: H, channels: 3, background: "#f2f2f2" } }).composite(camadas).png().toFile(destino);
  console.log(`folha de contato em ${path.relative(RAIZ, destino)} (${linhas.length} peças)`);
}

principal().catch((e) => {
  console.error(e);
  process.exit(1);
});
