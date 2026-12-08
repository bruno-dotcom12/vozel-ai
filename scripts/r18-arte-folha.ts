// Rodada 18 (Vitral, pedido-arte-notas-vitral.md): a folha de antes e depois das artes da amostra para o Bruno. Sem IA, só sharp.
//
//   npx tsx --tsconfig tsconfig.json scripts/r18-arte-folha.ts --antes <pasta de artes> --depois <pasta de artes> --saida <pasta> [--escolhidos <escolhidos.json>]
//
// Gera, em <saida>: uma folha por post (folha-<nicho>.jpg: a linha "ANTES" em cima e a "DEPOIS" embaixo, uma coluna por lâmina) e
// folha-o-que-mudou.jpg (só as lâminas em que o desenho mudou de verdade, mais de 3% dos pixels; o contador maior, que mexe em todas, não
// conta), antes e depois lado a lado. As pastas de artes têm <id>-s<n>.png. Nada daqui vai
// para o git (a pasta de saída é ignorada: a NOZ tem o rosto da founder).
import { existsSync, mkdirSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import sharp, { type OverlayOptions } from "sharp";

const opc = (n: string) => (process.argv.includes(n) ? process.argv[process.argv.indexOf(n) + 1] : undefined);
const antes = opc("--antes");
const depois = opc("--depois");
const saida = opc("--saida");
if (!antes || !depois || !saida) {
  console.error("Uso: --antes <pasta> --depois <pasta> --saida <pasta> [--escolhidos <escolhidos.json>]");
  process.exit(1);
}

const LARGURA = 270;
const FOLGA = 8;
const FAIXA = 34;
const FUNDO = "#ffffff";
/** Fração de pixels diferentes (em miniatura) acima da qual a lâmina "mudou de verdade". */
const MUDOU_DE_VERDADE = 0.03;

/** As lâminas de um post numa pasta, em ordem: <id>-s1.png, <id>-s2.png... */
function laminas(pasta: string, id: string): string[] {
  return readdirSync(pasta)
    .filter((f) => f.startsWith(`${id}-s`) && f.endsWith(".png"))
    .sort((a, b) => parseInt(a.split("-s")[1]) - parseInt(b.split("-s")[1]))
    .map((f) => path.join(pasta, f));
}

/** O nome de cada post (o nicho), do escolhidos.json da amostra; sem ele, o id. */
function nomes(): Map<string, string> {
  const arq = opc("--escolhidos");
  const m = new Map<string, string>();
  if (arq && existsSync(arq)) for (const e of (JSON.parse(readFileSync(arq, "utf8")) as { escolhidos: { id: string; nicho: string }[] }).escolhidos) m.set(e.id, e.nicho);
  return m;
}

const miniatura = async (arq: string) => {
  const buf = await sharp(arq).resize({ width: LARGURA }).png().toBuffer();
  const { height = LARGURA } = await sharp(buf).metadata();
  return { buf, h: height };
};
/** A fração de pixels que mudaram entre duas lâminas (em miniatura de 135 px de largura). */
async function fracaoDiferente(a: string, d: string): Promise<number> {
  const [x, y] = await Promise.all([a, d].map((f) => sharp(f).resize({ width: 135, height: 169, fit: "fill" }).removeAlpha().raw().toBuffer()));
  let n = 0;
  for (let k = 0; k < x.length; k += 3) if (Math.abs(x[k] - y[k]) + Math.abs(x[k + 1] - y[k + 1]) + Math.abs(x[k + 2] - y[k + 2]) > 60) n++;
  return n / (x.length / 3);
}
const rotulo = (texto: string, largura: number) =>
  Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${largura}" height="${FAIXA}"><text x="4" y="24" font-family="Helvetica, Arial, sans-serif" font-size="22" font-weight="700" fill="#16130f">${texto.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</text></svg>`);

async function main() {
  mkdirSync(saida!, { recursive: true });
  const nome = nomes();
  const ids = [...new Set(readdirSync(depois!).filter((f) => f.endsWith(".png")).map((f) => f.replace(/-s\d+\.png$/, "")))].sort();
  const mudou: { id: string; n: number; a: string; d: string }[] = [];
  for (const id of ids) {
    const a = laminas(antes!, id);
    const d = laminas(depois!, id);
    const colunas = Math.max(a.length, d.length);
    const [ma, md] = [await Promise.all(a.map(miniatura)), await Promise.all(d.map(miniatura))];
    const alturaA = Math.max(...ma.map((x) => x.h), 0);
    const alturaD = Math.max(...md.map((x) => x.h), 0);
    const comps: OverlayOptions[] = [];
    const larguraFolha = colunas * (LARGURA + FOLGA);
    comps.push({ input: rotulo(`ANTES · ${nome.get(id) ?? id}`, Math.min(600, larguraFolha)), left: 0, top: 0 }, { input: rotulo("DEPOIS", Math.min(300, larguraFolha)), left: 0, top: FAIXA + alturaA + FOLGA });
    ma.forEach((x, k) => comps.push({ input: x.buf, left: k * (LARGURA + FOLGA), top: FAIXA }));
    md.forEach((x, k) => comps.push({ input: x.buf, left: k * (LARGURA + FOLGA), top: 2 * FAIXA + alturaA + FOLGA }));
    await sharp({ create: { width: colunas * (LARGURA + FOLGA), height: 2 * FAIXA + alturaA + alturaD + FOLGA, channels: 3, background: FUNDO } })
      .composite(comps)
      .jpeg({ quality: 84 })
      .toFile(path.join(saida!, `folha-${nome.get(id) ?? id}.jpg`));
    for (const [k, arq] of d.entries()) if (!a[k] || (await fracaoDiferente(a[k], arq)) > MUDOU_DE_VERDADE) mudou.push({ id, n: k + 1, a: a[k] ?? "", d: arq });
    console.log(`${nome.get(id) ?? id}: ${a.length} lâminas antes, ${d.length} depois, ${mudou.filter((x) => x.id === id).length} mudaram`);
  }
  // Só o que mudou: antes e depois lado a lado, 3 pares por linha.
  const POR_LINHA = 3;
  const celulas = await Promise.all(
    mudou.map(async (x) => ({ ...x, ma: x.a ? await miniatura(x.a) : null, md: await miniatura(x.d) })),
  );
  const alturaCelula = FAIXA + Math.max(...celulas.map((c) => Math.max(c.ma?.h ?? 0, c.md.h)), 0) + FOLGA * 2;
  const larguraCelula = 2 * LARGURA + 3 * FOLGA;
  const linhas = Math.ceil(celulas.length / POR_LINHA);
  const comps: OverlayOptions[] = [];
  celulas.forEach((c, k) => {
    const [col, lin] = [k % POR_LINHA, Math.floor(k / POR_LINHA)];
    const x0 = col * larguraCelula;
    const y0 = lin * alturaCelula;
    comps.push({ input: rotulo(`${nome.get(c.id) ?? c.id} · lâmina ${c.n}`, larguraCelula), left: x0, top: y0 });
    if (c.ma) comps.push({ input: c.ma.buf, left: x0, top: y0 + FAIXA });
    comps.push({ input: c.md.buf, left: x0 + LARGURA + FOLGA, top: y0 + FAIXA });
  });
  if (celulas.length) {
    await sharp({ create: { width: POR_LINHA * larguraCelula, height: linhas * alturaCelula, channels: 3, background: FUNDO } }).composite(comps).jpeg({ quality: 84 }).toFile(path.join(saida!, "folha-o-que-mudou.jpg"));
  }
  console.log(`folha-o-que-mudou: ${celulas.length} lâminas mudaram de ${ids.reduce((s, id) => s + laminas(depois!, id).length, 0)}; pasta ${saida}`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
