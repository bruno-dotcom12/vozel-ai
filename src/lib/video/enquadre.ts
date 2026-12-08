// Rodada 22, banca 11: o enquadre aberto (o vídeo da pessoa encolhe dentro do quadro 1080x1920, sobre o próprio vídeo desfocado). O render faz o filtro (tarefa-midia.ts); aqui fica a conta que leva os
// retângulos do rosto (olhos, boca) para o quadro novo, para que legenda, gancho e elementos sigam o rosto onde ele realmente está. Puro.
import { RENDER } from "./contrato";
import type { RostoEmPixels, RostosNoFinal } from "./rosto-quadros";

export interface Enquadre { escala: number; y_pct: number }
export const ESCALA_MINIMA_DO_ENQUADRE = 0.66;

const par = (v: number) => Math.round(v / 2) * 2;
/** O retângulo que o vídeo da pessoa ocupa depois de encolher. */
export function retanguloDoEnquadre(e: Enquadre): { x: number; y: number; w: number; h: number } {
  const w = par(RENDER.largura * e.escala);
  const h = par(RENDER.altura * e.escala);
  return { x: Math.round((RENDER.largura - w) / 2), y: Math.round((RENDER.altura - h) * e.y_pct), w, h };
}

export function abrirRostos(rostos: readonly RostosNoFinal[], e: Enquadre): RostosNoFinal[] {
  if (e.escala >= 0.999) return rostos.map((r) => ({ ...r }));
  const r0 = retanguloDoEnquadre(e);
  const kx = r0.w / RENDER.largura;
  const ky = r0.h / RENDER.altura;
  const mapa = (p: { x: number; y: number; w: number; h: number } | null | undefined) => (p ? { x: r0.x + p.x * kx, y: r0.y + p.y * ky, w: p.w * kx, h: p.h * ky } : p ?? null);
  return rostos.map((a) => ({ ...a, rostos: a.rostos.map((r): RostoEmPixels => ({ rosto: mapa(r.rosto)!, olhos: mapa(r.olhos) as RostoEmPixels["olhos"], boca: mapa(r.boca) as RostoEmPixels["boca"] })) }));
}
