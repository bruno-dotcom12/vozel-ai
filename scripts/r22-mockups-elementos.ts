// Rodada 22: quadros de exemplo (PNG local, sem custo) das dúvidas visuais para o Bruno, antes de gerar vídeo (regra dele de 11/10). Monta cada opção sobre um quadro real
// (estado final do elemento, sem animação), tira o PNG com o Chrome do HyperFrames e junta as opções lado a lado com a letra de cada uma.
//   npx tsx --tsconfig tsconfig.json scripts/r22-mockups-elementos.ts <pasta de saída> <quadro.png> [<quadro2.png>]
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import sharp from "sharp";
import { cssDosElementos, elementoDeTela, type ElementoDeTela, type EstiloDeElemento, type Retangulo } from "../src/lib/video/broll/elementos";

const CHROME = path.join(homedir(), ".cache/hyperframes/chrome/chrome-headless-shell/mac_arm-152.0.7977.30/chrome-headless-shell-mac-arm64/chrome-headless-shell");
const [, , saida, quadro, quadro2] = process.argv;
const MARCA = { cor: "#7C3AED", fonte: "Montserrat" };
const FONTE = path.resolve("assets/fonts/Montserrat-700.ttf");

interface Camada { e: ElementoDeTela; r: Retangulo; estilo: EstiloDeElemento }
function pagina(fundo: string, camadas: Camada[], extra = ""): string {
  const blocos = camadas.map((c, i) => elementoDeTela(i, c.e, c.r, c.estilo, 0, 3).html).join("\n");
  return `<!doctype html><html><head><meta charset="utf-8"><style>
  @font-face { font-family: "Montserrat"; src: url("file://${FONTE}"); font-weight: 400 900; }
  html, body { margin: 0; width: 1080px; height: 1920px; overflow: hidden; background: #000 url("file://${path.resolve(fundo)}") center/cover; }
  ${cssDosElementos(MARCA)}
  </style></head><body>${extra}${blocos}</body></html>`;
}
function foto(nome: string, html: string): string {
  const arq = path.resolve(saida, `${nome}.html`);
  const png = path.resolve(saida, `${nome}.png`);
  writeFileSync(arq, html);
  const r = spawnSync(CHROME, ["--no-sandbox", "--hide-scrollbars", "--force-device-scale-factor=1", "--window-size=1080,1920", `--screenshot=${png}`, "--virtual-time-budget=1500", `file://${arq}`], { encoding: "utf8" });
  if (r.status !== 0) throw new Error(`Chrome falhou: ${r.stderr}`);
  return png;
}
async function folha(nome: string, titulo: string, opcoes: { letra: string; legenda: string; png: string }[]) {
  const w = 460, h = 818;
  const celulas = await Promise.all(opcoes.map(async (o, i) => ({
    input: await sharp(o.png).resize(w, h).png().toBuffer(), left: 20 + i * (w + 20), top: 120,
  })));
  const rotulos = opcoes.map((o, i) => `<text x="${20 + i * (w + 20) + w / 2}" y="${120 + h + 44}" font-size="28" font-family="Helvetica" font-weight="700" text-anchor="middle" fill="#111">${o.letra}) ${o.legenda}</text>`).join("");
  const largura = 20 + opcoes.length * (w + 20);
  const svg = `<svg width="${largura}" height="${120 + h + 80}" xmlns="http://www.w3.org/2000/svg"><rect width="100%" height="100%" fill="#f4f4f7"/><text x="20" y="64" font-size="34" font-family="Helvetica" font-weight="700" fill="#111">${titulo}</text>${rotulos}</svg>`;
  await sharp(Buffer.from(svg)).composite(celulas).png().toFile(path.resolve(saida, `${nome}.png`));
}

async function main() {
  mkdirSync(saida, { recursive: true });
  const duvida: ElementoDeTela = { modelo: "comentarios", texto: "Mas como isso funciona na prática?" };
  const topo: Retangulo = { x: 120, y: 260, w: 840, h: 300 };
  // 1. Estilo
  const q1 = (["app", "marca", "vidro"] as const).map((estilo, i) => ({ letra: "ABC"[i], legenda: { app: "claro, tipo app", marca: "cor da marca", vidro: "vidro escuro" }[estilo], png: foto(`q1-${estilo}`, pagina(quadro, [{ e: duvida, r: topo, estilo }])) }));
  await folha("q1-estilo", "1. Estilo dos elementos (aba de comentários, a mesma dúvida em cada estilo)", q1);
  // 2. Onde entra quando o rosto está no meio (sem área livre embaixo)
  const numero: ElementoDeTela = { modelo: "numero_sobe", valor: "30", unidade: "mil reais" };
  const interrog: ElementoDeTela = { modelo: "interrogacao" };
  const a = foto("q2-a", pagina(quadro, [{ e: duvida, r: topo, estilo: "app" }]));
  const b = foto("q2-b", pagina(quadro, [{ e: interrog, r: { x: 760, y: 780, w: 260, h: 260 }, estilo: "marca" }, { e: { modelo: "icone", icone: "dinheiro" }, r: { x: 60, y: 760, w: 200, h: 200 }, estilo: "marca" }]));
  const fundoCheio = `<div style="position:absolute;inset:0;background:linear-gradient(160deg,${MARCA.cor},#1b1233)"></div>`;
  const c = foto("q2-c", pagina(quadro, [{ e: numero, r: { x: 160, y: 760, w: 760, h: 330 }, estilo: "vidro" }], fundoCheio));
  await folha("q2-posicao", "2. Onde entra o elemento quando o rosto ocupa o meio da tela", [
    { letra: "A", legenda: "faixa acima da cabeça", png: a }, { letra: "B", legenda: "cantos, pequeno", png: b }, { letra: "C", legenda: "tela cheia (pessoa some)", png: c },
  ]);
  // 3. Quando o banco não casa com a frase: animação do HyperFrames
  const q3a = foto("q3-a", pagina(quadro2 ?? quadro, [{ e: { modelo: "icone", icone: "alvo" }, r: { x: 415, y: 640, w: 250, h: 250 }, estilo: "marca" }], `<div style="position:absolute;inset:0;background:linear-gradient(160deg,${MARCA.cor}cc,#0d0820ee)"></div>`));
  const q3b = foto("q3-b", pagina(quadro2 ?? quadro, [{ e: { modelo: "grafico" }, r: { x: 220, y: 760, w: 640, h: 380 }, estilo: "vidro" }], `<div style="position:absolute;inset:0;background:rgba(10,10,18,.78)"></div>`));
  const q3c = foto("q3-c", pagina(quadro2 ?? quadro, [{ e: { modelo: "check", texto: "Resolvido" }, r: { x: 260, y: 240, w: 560, h: 190 }, estilo: "app" }]));
  await folha("q3-sem-banco", "3. Quando o banco de vídeos não casa com a frase", [
    { letra: "A", legenda: "ícone animado, fundo da marca", png: q3a }, { letra: "B", legenda: "gráfico animado, fundo escuro", png: q3b }, { letra: "C", legenda: "só a pessoa + elemento pequeno", png: q3c },
  ]);
  console.log("PNGs em", saida);
}
void main();
