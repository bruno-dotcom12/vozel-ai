// Rodada 22: PNG dos 3 elementos novos (lista de tópicos, palavra-chave grande, antes/depois) sobre um quadro REAL de um vídeo do Bruno, na cor real dele (#ff4a1c, Bricolage
// Grotesque) e com palavras que ele de fato disse (IMG_2280). Estado final, sem animação, sem custo de API. Só entram no plano depois do OK dele ao PNG.
//   npx tsx --tsconfig tsconfig.json scripts/r22-mockups-novos.ts <pasta de saída> <vídeo> <segundo do quadro>
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import sharp from "sharp";
import { cssDosElementos, elementoDeTela, TAMANHO_DO_ELEMENTO, type ElementoDeTela, type EstiloDeElemento } from "../src/lib/video/broll/elementos";
import { caminhoFfmpeg } from "../src/lib/video/transcricao";

const CHROME = path.join(homedir(), ".cache/hyperframes/chrome/chrome-headless-shell/mac_arm-152.0.7977.30/chrome-headless-shell-mac-arm64/chrome-headless-shell");
const [, , saida, video, segundo = "12"] = process.argv;
const MARCA = { cor: "#ff4a1c", fonte: "Bricolage Grotesque" };
const FONTE = path.resolve("assets/fonts/BricolageGrotesque-800.ttf");

const quadro = (() => {
  mkdirSync(saida, { recursive: true });
  const png = path.resolve(saida, "quadro.png");
  const r = spawnSync(caminhoFfmpeg(), ["-y", "-ss", segundo, "-i", video, "-frames:v", "1", "-vf", "scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920", png], { encoding: "utf8" });
  if (r.status !== 0) throw new Error(`ffmpeg falhou: ${r.stderr.slice(-300)}`);
  return png;
})();

function foto(nome: string, e: ElementoDeTela, estilo: EstiloDeElemento, y: number): string {
  const t = TAMANHO_DO_ELEMENTO[e.modelo];
  const bloco = elementoDeTela(0, e, { x: Math.round((1080 - t.w) / 2), y, ...t }, estilo, 0, 3).html;
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>
  @font-face { font-family: "Bricolage Grotesque"; src: url("file://${FONTE}"); font-weight: 200 900; }
  html, body { margin: 0; width: 1080px; height: 1920px; overflow: hidden; background: #000 url("file://${quadro}") center/cover; }
  ${cssDosElementos(MARCA)}
  </style></head><body>${bloco}</body></html>`;
  const arq = path.resolve(saida, `${nome}.html`);
  const png = path.resolve(saida, `${nome}.png`);
  writeFileSync(arq, html);
  const r = spawnSync(CHROME, ["--no-sandbox", "--hide-scrollbars", "--force-device-scale-factor=1", "--window-size=1080,1920", `--screenshot=${png}`, "--virtual-time-budget=1500", `file://${arq}`], { encoding: "utf8" });
  if (r.status !== 0) throw new Error(`Chrome falhou: ${r.stderr}`);
  return png;
}

async function main() {
  // Palavras ditas no vídeo IMG_2280: "faltas, aulas concluídas ... pagamento em dia"; "desengajar"; "desengajar" -> "recuperar".
  const opcoes = [
    { letra: "A", legenda: "lista dos tópicos que a fala cita", png: foto("lista", { modelo: "lista", itens: ["faltas", "aulas concluídas", "pagamento em dia"] }, "marca", 1010) },
    { letra: "B", legenda: "palavra-chave grande", png: foto("palavra-chave", { modelo: "palavra_chave", texto: "desengajar" }, "marca", 1080) },
    { letra: "C", legenda: "selo antes / depois", png: foto("antes-depois", { modelo: "antes_depois", itens: ["desengajar", "recuperar"] }, "marca", 1060) },
  ];
  const w = 460, h = 818;
  const celulas = await Promise.all(opcoes.map(async (o, i) => ({ input: await sharp(o.png).resize(w, h).png().toBuffer(), left: 20 + i * (w + 20), top: 120 })));
  const rotulos = opcoes.map((o, i) => `<text x="${20 + i * (w + 20) + w / 2}" y="${120 + h + 44}" font-size="26" font-family="Helvetica" font-weight="700" text-anchor="middle" fill="#111">${o.letra}) ${o.legenda}</text>`).join("");
  const largura = 20 + opcoes.length * (w + 20);
  const svg = `<svg width="${largura}" height="${120 + h + 80}" xmlns="http://www.w3.org/2000/svg"><rect width="100%" height="100%" fill="#f4f4f7"/><text x="20" y="56" font-size="30" font-family="Helvetica" font-weight="700" fill="#111">Elementos novos, na cor do vozel.ai (#ff4a1c), sobre um quadro do IMG_2280</text><text x="20" y="92" font-size="22" font-family="Helvetica" fill="#555">Texto só com palavras que o Bruno disse no vídeo. Estado final (no vídeo, entram animados).</text>${rotulos}</svg>`;
  await sharp(Buffer.from(svg)).composite(celulas).png().toFile(path.resolve(saida, "elementos-novos.png"));
  console.log("PNGs em", saida);
}
void main();
