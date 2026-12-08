// Rodada 14: folhas lado a lado da amostra (linha 1: o viral de origem; linha 2: a peça r14; linha 3: a peça r13 da
// mesma vaga). Sem IA. Saída: data/qualidade/r14/<pasta>/folhas/<vaga>-<id>.jpg (--pasta, padrão "amostra").
import { existsSync, mkdirSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";

const RAIZ = process.cwd();
const PASTA = process.argv.includes("--pasta") ? process.argv[process.argv.indexOf("--pasta") + 1] : "amostra";
const BASE = path.join(RAIZ, "data/qualidade/r14", PASTA);
const SAIDA = path.join(BASE, "folhas");
const MIDIA = path.join(RAIZ, ".radar-midia");
const LADO = 300;
const num = (f: string) => Number(/-s(\d+)\.png$/.exec(f)?.[1] ?? /l(\d+)\./.exec(f)?.[1] ?? 0);

function laminas(dir: string, prefixo: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((f) => f.startsWith(prefixo)).sort((a, b) => num(a) - num(b)).map((f) => path.join(dir, f));
}
function doViral(id: string): string[] {
  for (const n of readdirSync(MIDIA)) {
    const d = path.join(MIDIA, n, id);
    if (!existsSync(d)) continue;
    const fs = readdirSync(d).filter((f) => /\.(jpe?g|png|webp)$/.test(f));
    const l = fs.filter((f) => /^l\d+\./.test(f)).sort((a, b) => num(a) - num(b));
    return (l.length ? l : fs.filter((f) => f.startsWith("capa"))).map((f) => path.join(d, f));
  }
  return [];
}
async function linha(arqs: string[], rotulo: string, colunas: number) {
  const tiles = await Promise.all(arqs.slice(0, colunas).map((a) => sharp(readFileSync(a)).resize(LADO, Math.round(LADO * 1.25), { fit: "contain", background: "#222" }).toBuffer()));
  const w = 90 + colunas * (LADO + 6);
  const h = Math.round(LADO * 1.25) + 6;
  const fundo = sharp({ create: { width: w, height: h, channels: 3, background: "#222" } });
  const txt = Buffer.from(`<svg width="90" height="${h}"><text x="6" y="24" font-family="Helvetica" font-size="18" font-weight="700" fill="#ffd400">${rotulo}</text></svg>`);
  return fundo.composite([{ input: txt, left: 0, top: 0 }, ...tiles.map((t, i) => ({ input: t, left: 90 + i * (LADO + 6), top: 3 }))]).png().toBuffer();
}

(async () => {
  mkdirSync(SAIDA, { recursive: true });
  const esc = JSON.parse(readFileSync(path.join(BASE, "escolhidos.json"), "utf8")).escolhidos as { id: string; tela_r13: number; r13: string; viral: string | null }[];
  for (const x of esc) {
    const r14 = laminas(path.join(BASE, "artes"), `${x.id}-s`);
    const r13 = laminas(path.join(RAIZ, "data/qualidade/r13/amostra/artes"), `${x.r13}-s`);
    const viral = x.viral ? doViral(x.viral) : [];
    const col = Math.max(1, r14.length, r13.length, Math.min(10, viral.length));
    const linhas = [];
    if (viral.length) linhas.push(await linha(viral, "VIRAL", col));
    if (r14.length) linhas.push(await linha(r14, "R14", col));
    if (r13.length) linhas.push(await linha(r13, "R13", col));
    if (!linhas.length) continue;
    const metas = await Promise.all(linhas.map((b) => sharp(b).metadata()));
    const w = Math.max(...metas.map((m) => m.width ?? 0));
    const h = metas.reduce((s, m) => s + (m.height ?? 0), 0);
    let y = 0;
    const comp = linhas.map((b, i) => {
      const r = { input: b, left: 0, top: y };
      y += metas[i].height ?? 0;
      return r;
    });
    const arq = path.join(SAIDA, `${String(x.tela_r13).padStart(2, "0")}-${x.id}.jpg`);
    await sharp({ create: { width: w, height: h, channels: 3, background: "#222" } }).composite(comp).jpeg({ quality: 72 }).toFile(arq);
    console.log(path.relative(RAIZ, arq));
  }
})();
