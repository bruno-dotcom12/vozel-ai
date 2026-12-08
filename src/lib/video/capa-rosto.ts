// Onde está o rosto no quadro da capa, para o título da capa P2 não cobrir os olhos (banca da capa, 30/09: no
// demoday o rosto fica no alto e o título a 24% caía nos olhos). Sem detector de rosto no servidor: o Haiku mede
// sobre o quadro com uma régua desenhada (linhas a cada 10% da altura, numeradas). Sem a régua ele chuta (medido:
// olhos a 26% num quadro em que estão a 52%); com a régua, erra uns 5%. Custo ~US$ 0,001 por quadro.
import sharp from "sharp";
import { extrairJson } from "@/lib/engine/schema";
import type { LLM } from "@/lib/llm";
import type { RostoNaCapa } from "./estilos-legenda";

export const SISTEMA_ROSTO = `Você mede onde estão as coisas num quadro de vídeo vertical. O quadro tem linhas horizontais vermelhas numeradas de 10 a 90 (% da altura, de cima para baixo; o número fica logo acima da linha). Responda só JSON, sem nada fora dele:
{"topo_cabeca": <altura do topo da cabeça, contando o cabelo>, "olhos": <altura dos olhos>, "queixo": <altura do queixo>}
Números de 0 a 100. Sem pessoa de frente no quadro: {"topo_cabeca": null, "olhos": null, "queixo": null}.`;

/** A régua em SVG do tamanho do quadro: 9 linhas (10% a 90%) com o número em cima de cada uma. */
export function reguaSvg(largura: number, altura: number): string {
  const fonte = Math.max(12, Math.round(altura / 36));
  const linhas = Array.from({ length: 9 }, (_, k) => {
    const y = Math.round((altura * (k + 1)) / 10);
    return `<rect x="0" y="${y - 1}" width="${largura}" height="2" fill="red"/><rect x="2" y="${y - fonte - 4}" width="${fonte * 1.4}" height="${fonte + 2}" fill="white" fill-opacity="0.8"/><text x="4" y="${y - 5}" font-family="sans-serif" font-size="${fonte}" fill="red">${(k + 1) * 10}</text>`;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${largura}" height="${altura}">${linhas.join("")}</svg>`;
}

/** As medidas, se fizerem sentido (0 a 100, topo < olhos < queixo); senão null. */
export function rostoDaResposta(bruto: unknown): RostoNaCapa | null {
  const r = bruto as { topo_cabeca?: unknown; olhos?: unknown; queixo?: unknown } | null;
  const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 100 ? v : null);
  const topo = n(r?.topo_cabeca), olhos = n(r?.olhos), queixo = n(r?.queixo);
  if (topo === null || olhos === null || queixo === null || !(topo < olhos && olhos < queixo)) return null;
  return { topo_cabeca: topo, olhos, queixo };
}

/**
 * Mede o rosto no quadro (JPEG como o VPS grava: o vídeo inteiro na largura, sem o recorte da capa). null sem IA,
 * sem rosto ou em erro: a capa usa a posição padrão.
 */
export async function medirRostoNaCapa(llm: LLM | null, jpeg: Uint8Array): Promise<RostoNaCapa | null> {
  if (!llm?.gerarComAnexos) return null;
  try {
    const img = sharp(Buffer.from(jpeg));
    const { width, height } = await img.metadata();
    if (!width || !height) return null;
    const comRegua = await img.composite([{ input: Buffer.from(reguaSvg(width, height)), top: 0, left: 0 }]).jpeg({ quality: 80 }).toBuffer();
    const txt = await llm.gerarComAnexos(SISTEMA_ROSTO, "Meça no quadro.", [{ mime: "image/jpeg", dadosBase64: comRegua.toString("base64") }], { temperatura: 0 });
    return rostoDaResposta(extrairJson(txt));
  } catch {
    return null;
  }
}
