// Rodada 22: o rosto por quadro. O detector (rosto-detector.ts: Apple Vision no Mac, YuNet em ONNX no Linux) devolve, por amostra do vídeo ORIGINAL, a caixa do rosto, a dos olhos (com as
// sobrancelhas) e a da boca, normalizadas (0 a 1). Aqui elas viram pixels do quadro FINAL de 1080x1920 (recorte "cobrir", o zoom do plano e os cortes), que é onde imagens e
// elementos são desenhados. Puro: o detector só entra em medirRostos.
import type { Trecho } from "./contrato";
import { RENDER } from "./contrato";
import type { Retangulo } from "./broll/elementos";
import type { CaixaNormalizada, RostoAmostra, RostoDetectado } from "./rosto-onnx";
export type { CaixaNormalizada, RostoAmostra, RostoDetectado } from "./rosto-onnx";
import { escolherDetector, type DetectorRosto } from "./rosto-detector";

export interface RostoEmPixels {
  rosto: Retangulo;
  olhos: Retangulo | null;
  boca: Retangulo | null;
}
export interface RostosNoFinal {
  /** Tempo no vídeo FINAL (ms). */
  t_ms: number;
  rostos: RostoEmPixels[];
}

const L = RENDER.largura;
const A = RENDER.altura;

/** A caixa normalizada do quadro original no quadro final: o "cobrir" amplia até preencher e corta o excesso, centrado. */
export function projetarNoQuadro(c: CaixaNormalizada, origemW: number, origemH: number): Retangulo {
  const escala = Math.max(L / origemW, A / origemH);
  const w = origemW * escala;
  const h = origemH * escala;
  const dx = (w - L) / 2;
  const dy = (h - A) / 2;
  return { x: c.x * w - dx, y: c.y * h - dy, w: c.w * w, h: c.h * h };
}

/** Onde o punch-in (zoompan do render: crop centrado na largura e a 35% da sobra na altura) leva o retângulo. */
export function comZoom(r: Retangulo, escala: number): Retangulo {
  if (escala <= 1) return r;
  const x0 = (L - L / escala) / 2;
  const y0 = 0.35 * (A - A / escala);
  return { x: (r.x - x0) * escala, y: (r.y - y0) * escala, w: r.w * escala, h: r.h * escala };
}

const emPixels = (r: RostoDetectado, w: number, h: number): RostoEmPixels => ({
  rosto: projetarNoQuadro(r.rosto, w, h),
  olhos: r.olhos ? projetarNoQuadro(r.olhos, w, h) : null,
  boca: r.boca ? projetarNoQuadro(r.boca, w, h) : null,
});

/**
 * As amostras do original no relógio do vídeo FINAL: só as dos trechos que ficam, com o tempo emendado, e o zoom aplicado quando `zoomEm(t_final)` devolve a escala.
 */
export function rostosNoRelogioFinal(amostras: readonly RostoAmostra[], trechos: readonly Trecho[], origem: { largura: number; altura: number }, zoomEm: (t_final_ms: number) => number = () => 1): RostosNoFinal[] {
  const out: RostosNoFinal[] = [];
  let base = 0;
  for (const t of trechos) {
    for (const a of amostras) {
      if (a.t_ms < t.ini_ms || a.t_ms >= t.fim_ms) continue;
      const tf = base + (a.t_ms - t.ini_ms);
      const z = zoomEm(tf);
      out.push({
        t_ms: tf,
        rostos: a.rostos.map((r) => {
          const p = emPixels(r, origem.largura, origem.altura);
          return { rosto: comZoom(p.rosto, z), olhos: p.olhos ? comZoom(p.olhos, z) : null, boca: p.boca ? comZoom(p.boca, z) : null };
        }),
      });
    }
    base += t.fim_ms - t.ini_ms;
  }
  return out.sort((a, b) => a.t_ms - b.t_ms);
}

/** Os rostos de um intervalo do vídeo final (todas as amostras que caem nele; se nenhuma, a mais próxima antes). */
export function rostosNoIntervalo(r: readonly RostosNoFinal[], ini_ms: number, fim_ms: number): RostoEmPixels[] {
  const dentro = r.filter((x) => x.t_ms >= ini_ms - 120 && x.t_ms <= fim_ms + 120);
  const usadas = dentro.length ? dentro : r.filter((x) => x.t_ms <= ini_ms).slice(-1);
  return usadas.flatMap((x) => x.rostos);
}

/** Roda o detector do ambiente (Apple Vision no Mac, ONNX no Linux; ver rosto-detector.ts) e devolve as amostras. Sem detector pronto ou sem rosto em nenhum quadro: lista vazia (o layout cai na tela cheia, que nunca cobre o rosto). */
export async function medirRostos(arquivo: string, op: { binario?: string; quadros_por_segundo?: number; detector?: DetectorRosto } = {}): Promise<RostoAmostra[]> {
  return (op.detector ?? escolherDetector({ binario: op.binario })).medir(arquivo, op.quadros_por_segundo ?? 5);
}
