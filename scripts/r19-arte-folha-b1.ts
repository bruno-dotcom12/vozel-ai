// Rodada 19 (Vitral, arte do B1): a folha de contato de uma conta do B1 (sem IA, só sharp), para conferir de uma vez as imagens geradas (nenhuma
// cena pode trazer fato que o texto e as fontes não trazem) e as artes prontas. Uso:
//   npx tsx --tsconfig tsconfig.json scripts/r19-arte-folha-b1.ts <conta> <saida.png> [--artes]
// Sem --artes, as imagens crus de fotosLaminas (as da biblioteca da NOZ ficam de fora); com --artes, as artes em PNG (artes/<id>-s<n>.png).
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";

const B1 = process.env.B1 ?? "/Users/brunoarantes/Hackton-Ai/r19-motor/data/qualidade/r19/prova-lote/B1";
/** A pasta das artes dentro do lote (padrão artes; ARTES=artes-novo para uma rodada de render de conferência). */
const ARTES = process.env.ARTES ?? "artes";

async function main() {
  const [n, out] = process.argv.slice(2);
  const comArtes = process.argv.includes("--artes");
  if (!n || !out) throw new Error("Uso: <conta> <saida.png> [--artes]");
  const d = JSON.parse(readFileSync(`${B1}/pautas/${n}.json`, "utf8"));
  const post = d.analise.posts[0];
  let arquivos: { rotulo: string; arq: string }[];
  if (comArtes) {
    const id = (JSON.parse(readFileSync(`${B1}/escolhidos.json`, "utf8")).escolhidos as { id: string; nicho: string }[]).find((e) => e.nicho === n)!.id;
    arquivos = readdirSync(`${B1}/${ARTES}`)
      .filter((f) => f.startsWith(`${id}-s`) && f.endsWith(".png"))
      .sort((a, b) => parseInt(a.split("-s")[1]) - parseInt(b.split("-s")[1]))
      .map((f) => ({ rotulo: `arte ${parseInt(f.split("-s")[1])}`, arq: path.join(B1, ARTES, f) }));
  } else {
    const fotos = (d.fotosLaminas?.[post.id] ?? {}) as Record<string, string>;
    arquivos = Object.entries(fotos).filter(([, v]) => !v.startsWith("midia:")).map(([k, v]) => ({ rotulo: `lâmina ${Number(k) + 1}`, arq: v.replace(/^local:/, "") }));
  }
  const W = comArtes ? 270 : 300;
  const H = comArtes ? 338 : 300;
  const cel = await Promise.all(
    arquivos.map(async ({ rotulo, arq }) => {
      const img = await sharp(arq).resize(W, H, { fit: "contain", background: "#ffffff" }).toBuffer();
      const svg = Buffer.from(`<svg width="${W}" height="30" xmlns="http://www.w3.org/2000/svg"><rect width="100%" height="100%" fill="#fff"/><text x="6" y="21" font-family="Helvetica" font-size="18" font-weight="bold">${rotulo}</text></svg>`);
      return sharp({ create: { width: W, height: H + 30, channels: 3, background: "#fff" } }).composite([{ input: svg, top: 0, left: 0 }, { input: img, top: 30, left: 0 }]).png().toBuffer();
    }),
  );
  const cols = Math.min(comArtes ? 5 : 4, cel.length);
  const rows = Math.ceil(cel.length / cols);
  await sharp({ create: { width: cols * (W + 6), height: rows * (H + 36), channels: 3, background: "#ddd" } })
    .composite(cel.map((input, i) => ({ input, left: (i % cols) * (W + 6), top: Math.floor(i / cols) * (H + 36) })))
    .png()
    .toFile(out);
  console.log(`${out}: ${cel.length}`);
}
main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
