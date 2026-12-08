// Rodada 22: equivalência do detector ONNX (Linux) contra o Apple Vision (Mac) nos vídeos da banca. Por vídeo: quadros com rosto nos dois, só num deles, em nenhum,
// e o IoU médio da caixa do rosto, dos olhos e da boca (quadros com rosto nos dois). Uso: npx tsx scripts/r22-rosto-equivalencia.ts <video>... (precisa de /tmp/rosto-vision, ver tools/rosto-vision.swift)
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { detectorApple, detectorOnnx } from "../src/lib/video/rosto-detector";
import { partesSagradasReforcadas } from "../src/lib/video/layout-rosto";
import { projetarNoQuadro } from "../src/lib/video/rosto-quadros";
import type { CaixaNormalizada, RostoAmostra, RostoDetectado } from "../src/lib/video/rosto-quadros";

/** ROSTO_CACHE=<pasta>: guarda a saída de cada detector por vídeo e a reaproveita (a medida é lenta, a conferência não). */
async function medir(nome: "apple" | "onnx", arq: string): Promise<RostoAmostra[]> {
  const pasta = process.env.ROSTO_CACHE;
  const f = pasta ? path.join(pasta, `${arq.split("/").slice(-2, -1)[0]}.${nome}.json`) : null;
  if (f && existsSync(f)) return JSON.parse(readFileSync(f, "utf8"));
  const r = await (nome === "apple" ? detectorApple() : detectorOnnx()).medir(arq, 5);
  if (f) {
    mkdirSync(pasta!, { recursive: true });
    writeFileSync(f, JSON.stringify(r));
  }
  return r;
}

const iou = (a: CaixaNormalizada, b: CaixaNormalizada) => {
  const w = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)), h = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  const i = w * h;
  return i / (a.w * a.h + b.w * b.h - i || 1);
};
/** Fração da caixa `a` (Apple) que cai dentro de `b` (nossa, já com a folga relativa), em pixels do quadro de 1080x1920. */
const cobertura = (a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }) => {
  const w = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)), h = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  return (w * h) / (a.w * a.h || 1);
};
const pix = (c: CaixaNormalizada) => projetarNoQuadro(c, 1080, 1920);
/** Olhos e boca do Apple cobertos pelas partes sagradas reforçadas do ONNX: a que o layout usa. */
function coberturaDasPartes(fa: RostoDetectado, fo: RostoDetectado): { olhos: number; boca: number } | null {
  if (!fa.olhos || !fa.boca || !fo.olhos || !fo.boca) return null;
  const [o, b] = partesSagradasReforcadas({ rosto: pix(fo.rosto), olhos: pix(fo.olhos), boca: pix(fo.boca) });
  return { olhos: cobertura(pix(fa.olhos), o), boca: cobertura(pix(fa.boca), b) };
}
const maior = (r: RostoDetectado[]) => [...r].sort((a, b) => b.rosto.w * b.rosto.h - a.rosto.w * a.rosto.h)[0];
const acima = (v: number[], k: number) => (v.length ? v.filter((x) => x >= k).length / v.length : NaN);
const media = (v: number[]) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : NaN);

async function main() {
  const total = { ambos: 0, soApple: 0, soOnnx: 0, nenhum: 0, r: [] as number[], o: [] as number[], b: [] as number[], co: [] as number[], cb: [] as number[], ms: 0 };
  for (const arq of process.argv.slice(2)) {
    const t0 = Date.now();
    const [ap, on] = [await medir("apple", arq), await medir("onnx", arq)];
    const ms = Date.now() - t0;
    const c = { ambos: 0, soApple: 0, soOnnx: 0, nenhum: 0, r: [] as number[], o: [] as number[], b: [] as number[], co: [] as number[], cb: [] as number[] };
    for (const a of ap) {
      const o = on.reduce<typeof on[number] | undefined>((m, x) => (!m || Math.abs(x.t_ms - a.t_ms) < Math.abs(m.t_ms - a.t_ms) ? x : m), undefined);
      const fa = maior(a.rostos), fo = o && maior(o.rostos);
      if (fa && fo) {
        c.ambos++;
        c.r.push(iou(fa.rosto, fo.rosto));
        if (fa.olhos && fo.olhos) c.o.push(iou(fa.olhos, fo.olhos));
        if (fa.boca && fo.boca) c.b.push(iou(fa.boca, fo.boca));
      const cp = coberturaDasPartes(fa, fo);
      if (cp) {
        c.co.push(cp.olhos);
        c.cb.push(cp.boca);
      }
      } else if (fa) c.soApple++;
      else if (fo) c.soOnnx++;
      else c.nenhum++;
    }
    console.log(`${arq.split("/").slice(-2, -1)[0]}: ${ap.length} quadros (apple) / ${on.length} (onnx) | ambos ${c.ambos}, só Apple ${c.soApple}, só ONNX ${c.soOnnx}, nenhum ${c.nenhum} | IoU rosto ${media(c.r).toFixed(3)} olhos ${media(c.o).toFixed(3)} boca ${media(c.b).toFixed(3)} | cobertura com folga: boca ≥98% em ${(100 * acima(c.cb, 0.98)).toFixed(1)}%, olhos ≥98% em ${(100 * acima(c.co, 0.98)).toFixed(1)}% | ${ms} ms`);
    for (const k of ["ambos", "soApple", "soOnnx", "nenhum"] as const) total[k] += c[k];
    total.r.push(...c.r);
    total.o.push(...c.o);
    total.b.push(...c.b);
    total.co.push(...c.co);
    total.cb.push(...c.cb);
    total.ms += ms;
  }
  console.log(`TOTAL: ambos ${total.ambos}, só Apple ${total.soApple}, só ONNX ${total.soOnnx}, nenhum ${total.nenhum} | IoU rosto ${media(total.r).toFixed(3)} olhos ${media(total.o).toFixed(3)} boca ${media(total.b).toFixed(3)} | cobertura com folga: boca ≥98% em ${(100 * acima(total.cb, 0.98)).toFixed(1)}% (média ${media(total.cb).toFixed(3)}), olhos ≥98% em ${(100 * acima(total.co, 0.98)).toFixed(1)}% (média ${media(total.co).toFixed(3)}) | ${total.ms} ms`);

}
main();
