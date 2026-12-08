// Rodada 22: uma interface só para o detector de rosto por quadro. Duas implementações: "apple" (Vision, só no Mac, para desenvolver) e "onnx" (YuNet, Linux e Mac, é a do servidor de render).
// ROSTO_DETECTOR=apple|onnx força uma; sem ele, vale o Apple Vision se o binário existe (Mac) e o ONNX nos demais casos.
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { promisify } from "node:util";
import type { RostoAmostra, RostoDetectado } from "./rosto-quadros";
import { medirRostosOnnx, rostoOnnxPronto } from "./rosto-onnx";

const executar = promisify(execFile);

export interface DetectorRosto {
  nome: "apple" | "onnx";
  /** Pronto para uso aqui (binário, biblioteca e modelo presentes e funcionando). */
  pronto(): Promise<{ ok: boolean; faltam: string[] }>;
  /** Caixa do rosto (e olhos e boca, se houver) por amostra do vídeo ORIGINAL, em coordenadas normalizadas. Falha ou nenhum rosto: lista vazia, nunca erro. */
  medir(arquivo: string, quadrosPorSegundo?: number): Promise<RostoAmostra[]>;
}

const binarioApple = (op?: { binario?: string }) => op?.binario ?? process.env.ROSTO_VISION_BIN ?? "/tmp/rosto-vision";

export function detectorApple(op: { binario?: string } = {}): DetectorRosto {
  return {
    nome: "apple",
    async pronto() {
      return existsSync(binarioApple(op)) ? { ok: true, faltam: [] } : { ok: false, faltam: ["rosto-vision"] };
    },
    async medir(arquivo, fps = 5) {
      const bin = binarioApple(op);
      if (!existsSync(bin)) return [];
      try {
        const { stdout } = await executar(bin, [arquivo, String(fps)], { maxBuffer: 64_000_000, timeout: 240_000 });
        const j = JSON.parse(stdout) as { amostras?: { t_ms: number; rostos: RostoDetectado[] }[] };
        return (j.amostras ?? []).map((a) => ({ t_ms: a.t_ms, rostos: a.rostos.map((r) => ({ rosto: r.rosto, olhos: r.olhos ?? null, boca: r.boca ?? null })) }));
      } catch {
        return [];
      }
    },
  };
}

export function detectorOnnx(): DetectorRosto {
  return {
    nome: "onnx",
    pronto: rostoOnnxPronto,
    async medir(arquivo, fps = 5) {
      try {
        return await medirRostosOnnx(arquivo, fps);
      } catch {
        return [];
      }
    },
  };
}

/** O detector do ambiente: o forçado por ROSTO_DETECTOR, senão o Apple Vision se existe (Mac), senão o ONNX. */
export function escolherDetector(op: { binario?: string; env?: Record<string, string | undefined> } = {}): DetectorRosto {
  const env = op.env ?? process.env;
  const forca = env.ROSTO_DETECTOR?.trim().toLowerCase();
  if (forca === "apple") return detectorApple(op);
  if (forca === "onnx") return detectorOnnx();
  return existsSync(binarioApple(op)) ? detectorApple(op) : detectorOnnx();
}
