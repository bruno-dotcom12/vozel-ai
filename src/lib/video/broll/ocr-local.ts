// Rodada 22 (fechamento): OCR local para (a) achar a faixa da legenda queimada na origem (para borrar) e (b) detectar marca d'água/crédito nas imagens. No Mac há o binário `ocr` (Vision, scripts/r22/analisador-virais);
// no VPS Linux ele não existe: usa `tesseract` se estiver instalado (apt install tesseract-ocr tesseract-ocr-por) e, sem nenhum dos dois, devolve null: quem chama PULA o borrão e a detecção, registra no log e o render segue.
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import path from "node:path";
import type { CaixaDeTexto } from "./marca-dagua";

export type MotorDeOcr = "vision" | "tesseract" | null;
let avisado = false;

function temTesseract(): boolean {
  try { execFileSync("tesseract", ["--version"], { stdio: "ignore" }); return true; } catch { return false; }
}

/** Qual OCR existe nesta máquina (o binário do macOS tem prioridade). `binVision` = caminho do `ocr`. */
export function motorDeOcr(binVision: string): MotorDeOcr {
  if (existsSync(binVision)) return "vision";
  if (temTesseract()) return "tesseract";
  return null;
}

/** Registra UMA vez no log que o OCR não existe (o borrão da legenda queimada e a detecção de marca d'água ficam desligados). */
export function avisarSemOcr(onde: string): void {
  if (avisado) return;
  avisado = true;
  console.warn(`[ocr] sem OCR local (nem o binário do macOS nem tesseract): ${onde} pulado. No VPS Linux: apt install tesseract-ocr tesseract-ocr-por.`);
}

/** Lê todos os .jpg da pasta; coordenadas 0..1 (origem no canto superior esquerdo). null = sem OCR. */
export function lerPastaComOcr(pasta: string, binVision: string): Record<string, CaixaDeTexto[]> | null {
  const motor = motorDeOcr(binVision);
  if (!motor) return null;
  if (motor === "vision") return JSON.parse(execFileSync(binVision, [pasta], { maxBuffer: 1 << 27 }).toString()) as Record<string, CaixaDeTexto[]>;
  const out: Record<string, CaixaDeTexto[]> = {};
  for (const f of readdirSync(pasta).filter((x) => x.endsWith(".jpg")).sort()) {
    try {
      const tsv = execFileSync("tesseract", [path.join(pasta, f), "stdout", "-l", "por+eng", "--psm", "11", "tsv"], { maxBuffer: 1 << 26, stdio: ["ignore", "pipe", "ignore"] }).toString();
      out[f] = parseTsv(tsv);
    } catch { out[f] = []; }
  }
  return out;
}

/** O TSV do tesseract (level, ..., left, top, width, height, conf, text) → caixas por palavra normalizadas. */
export function parseTsv(tsv: string): CaixaDeTexto[] {
  const todas = tsv.split("\n").slice(1).map((l) => l.split("\t")).filter((c) => c.length >= 12);
  const pagina = todas.find((c) => c[0] === "1"); // a linha de nível 1 traz o tamanho da página em px
  const linhas = todas.filter((c) => c[0] === "5" && c[11].trim());
  if (!linhas.length) return [];
  const W = (pagina ? +pagina[8] : 0) || Math.max(...linhas.map((c) => +c[6] + +c[8])) || 1;
  const H = (pagina ? +pagina[9] : 0) || Math.max(...linhas.map((c) => +c[7] + +c[9])) || 1;
  return linhas.map((c) => ({ t: c[11].trim(), x: +c[6] / W, y: +c[7] / H, w: +c[8] / W, h: +c[9] / H, c: Math.max(0, +c[10]) / 100 }));
}
