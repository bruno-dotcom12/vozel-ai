// Rodada 22: detector de rosto portável (Linux e Mac, sem GPU). YuNet (OpenCV Zoo, licença MIT) em ONNX, rodado por onnxruntime-node (MIT); o ffmpeg só entrega os quadros.
// Devolve o mesmo contrato do Apple Vision (RostoAmostra): caixa do rosto, dos olhos e da boca, normalizadas no quadro original. O YuNet dá 5 pontos (olhos, nariz, cantos da boca);
// as caixas dos olhos e da boca saem deles com as proporções e a calibração abaixo, medidas contra o Apple Vision (scripts/r22-rosto-equivalencia.ts).
import { existsSync } from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";

// O contrato do detector mora aqui (e rosto-quadros.ts o reexporta): este arquivo vai sozinho para o servidor de render, sem os vizinhos de src/lib/video.
export interface CaixaNormalizada {
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface RostoDetectado {
  rosto: CaixaNormalizada;
  olhos: CaixaNormalizada | null;
  boca: CaixaNormalizada | null;
}
export interface RostoAmostra {
  /** Tempo no vídeo ORIGINAL (ms). */
  t_ms: number;
  rostos: RostoDetectado[];
}

/** ffmpeg e ffprobe: os de transcricao.ts quando o arquivo existe (site e Mac, com o pacote estático); no servidor de render (que não leva esse arquivo) valem FFMPEG_PATH/FFPROBE_PATH ou o PATH. */
const OUTRO_ARQUIVO = "./transcricao";
async function binarios(): Promise<{ ffmpeg: string; ffprobe: string }> {
  try {
    const m = (await import(/* webpackIgnore: true */ OUTRO_ARQUIVO)) as { caminhoFfmpeg: () => string; caminhoFfprobe: () => string };
    return { ffmpeg: m.caminhoFfmpeg(), ffprobe: m.caminhoFfprobe() };
  } catch {
    return { ffmpeg: process.env.FFMPEG_PATH?.trim() || "ffmpeg", ffprobe: process.env.FFPROBE_PATH?.trim() || "ffprobe" };
  }
}

const TAM = 640;
const STRIDES = [8, 16, 32] as const;
const LIMIAR_SCORE = 0.6;
const LIMIAR_NMS = 0.3;

export interface Ponto {
  x: number;
  y: number;
}
export interface DeteccaoBruta {
  /** Caixa em pixels do tensor 640x640. */
  x: number;
  y: number;
  w: number;
  h: number;
  score: number;
  /** olho direito, olho esquerdo, nariz, canto direito da boca, canto esquerdo da boca (pixels do tensor). */
  pontos: Ponto[];
}

type Tensor = { data: Float32Array | number[] };

/** Decodifica as 12 saídas do YuNet (cls, obj, bbox, kps em 3 escalas) em detecções, como o FaceDetectorYN do OpenCV. */
export function decodificarYunet(saidas: Record<string, Tensor>): DeteccaoBruta[] {
  const out: DeteccaoBruta[] = [];
  for (const s of STRIDES) {
    const cls = saidas[`cls_${s}`].data, obj = saidas[`obj_${s}`].data, bbox = saidas[`bbox_${s}`].data, kps = saidas[`kps_${s}`].data;
    const cols = TAM / s;
    for (let i = 0; i < cols * cols; i++) {
      const c = Math.min(1, Math.max(0, cls[i])), o = Math.min(1, Math.max(0, obj[i]));
      const score = Math.sqrt(c * o);
      if (score < LIMIAR_SCORE) continue;
      const col = i % cols, lin = Math.floor(i / cols);
      const cx = (col + bbox[i * 4]) * s, cy = (lin + bbox[i * 4 + 1]) * s;
      const w = Math.exp(bbox[i * 4 + 2]) * s, h = Math.exp(bbox[i * 4 + 3]) * s;
      const pontos: Ponto[] = [];
      for (let n = 0; n < 5; n++) pontos.push({ x: (kps[i * 10 + 2 * n] + col) * s, y: (kps[i * 10 + 2 * n + 1] + lin) * s });
      out.push({ x: cx - w / 2, y: cy - h / 2, w, h, score, pontos });
    }
  }
  return nms(out);
}

function iou(a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }): number {
  const x0 = Math.max(a.x, b.x), y0 = Math.max(a.y, b.y), x1 = Math.min(a.x + a.w, b.x + b.w), y1 = Math.min(a.y + a.h, b.y + b.h);
  const inter = Math.max(0, x1 - x0) * Math.max(0, y1 - y0);
  const uniao = a.w * a.h + b.w * b.h - inter;
  return uniao > 0 ? inter / uniao : 0;
}

function nms(d: DeteccaoBruta[]): DeteccaoBruta[] {
  const ord = [...d].sort((a, b) => b.score - a.score);
  const ficam: DeteccaoBruta[] = [];
  for (const x of ord) if (ficam.every((f) => iou(f, x) <= LIMIAR_NMS)) ficam.push(x);
  return ficam;
}

/** Proporções (medidas contra o Apple Vision) que levam os pontos do YuNet às caixas dos olhos (com sobrancelhas) e da boca. */
export const PROPORCOES = { olhosLargura: 1.6, olhosAltura: 0.55, olhosCentroY: -0.12, bocaLargura: 1.25, bocaAltura: 0.6 };

/**
 * Calibração contra o Apple Vision (mediana de 1.240 quadros dos 5 vídeos da banca): as caixas do YuNet e as derivadas dos pontos têm outra largura, altura e posição que as do Apple.
 * rw/rh: razão Apple/YuNet; dx/dy: deslocamento do centro, em frações da largura/altura da caixa do YuNet.
 */
export const CALIBRACAO = {
  rosto: { rw: 1.219, rh: 0.874, dx: 0.009, dy: 0.068 },
  olhos: { rw: 1.113, rh: 1.055, dx: 0.012, dy: -0.103 },
  boca: { rw: 0.735, rh: 0.664, dx: 0.03, dy: 0.1 },
};

function calibrar(x: number, y: number, w: number, h: number, c: { rw: number; rh: number; dx: number; dy: number }): [number, number, number, number] {
  const nw = w * c.rw, nh = h * c.rh;
  return [x + w / 2 + c.dx * w - nw / 2, y + h / 2 + c.dy * h - nh / 2, nw, nh];
}

/** Uma detecção do tensor 640x640 (com tarja) vira o contrato normalizado do quadro original. `escala`/`dx`/`dy`: tamanho do quadro dentro do tensor. */
export function paraRostoDetectado(d: DeteccaoBruta, lay: { w: number; h: number; dx: number; dy: number }): RostoDetectado {
  const nx = (px: number) => Math.min(1, Math.max(0, (px - lay.dx) / lay.w));
  const ny = (py: number) => Math.min(1, Math.max(0, (py - lay.dy) / lay.h));
  const caixa = (x: number, y: number, w: number, h: number): CaixaNormalizada => {
    const x0 = nx(x), y0 = ny(y), x1 = nx(x + w), y1 = ny(y + h);
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  };
  const [od, oe, , bd, be] = d.pontos;
  const dist = Math.hypot(oe.x - od.x, oe.y - od.y);
  const ocx = (od.x + oe.x) / 2, ocy = (od.y + oe.y) / 2 + PROPORCOES.olhosCentroY * dist;
  const ow = dist * PROPORCOES.olhosLargura, oh = dist * PROPORCOES.olhosAltura;
  const bcx = (bd.x + be.x) / 2, bcy = (bd.y + be.y) / 2;
  const bw = Math.max(Math.hypot(be.x - bd.x, be.y - bd.y) * PROPORCOES.bocaLargura, 1), bh = bw * PROPORCOES.bocaAltura;
  return { rosto: caixa(...calibrar(d.x, d.y, d.w, d.h, CALIBRACAO.rosto)), olhos: caixa(...calibrar(ocx - ow / 2, ocy - oh / 2, ow, oh, CALIBRACAO.olhos)), boca: caixa(...calibrar(bcx - bw / 2, bcy - bh / 2, bw, bh, CALIBRACAO.boca)) };
}

function rodarTexto(bin: string, args: string[]): Promise<string> {
  return new Promise((ok, falha) => {
    const p = spawn(bin, args);
    let out = "";
    p.stdout.on("data", (b) => (out += b));
    p.on("error", falha);
    p.on("close", (c) => (c === 0 ? ok(out) : falha(new Error(`${bin} saiu com ${c}`))));
  });
}

/** Largura e altura do vídeo COMO É MOSTRADO (o ffmpeg já gira pela rotação do celular). */
async function dimensoes(arquivo: string, ffprobe: string): Promise<{ w: number; h: number }> {
  const j = JSON.parse(await rodarTexto(ffprobe, ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height:stream_side_data=rotation", "-of", "json", arquivo]));
  const s = j.streams?.[0];
  const rot = Math.abs(Number(s?.side_data_list?.find((x: { rotation?: number }) => x.rotation !== undefined)?.rotation ?? 0)) % 180;
  return rot === 90 ? { w: s.height, h: s.width } : { w: s.width, h: s.height };
}

/** Quadros do vídeo a `fps`, cada um num tensor 640x640 BGR (0 a 255, como o OpenCV alimenta o YuNet), com tarja preta centrada. */
async function* quadros(ffmpeg: string, arquivo: string, fps: number, lay: { w: number; h: number; dx: number; dy: number }): AsyncGenerator<Float32Array> {
  const tamQuadro = TAM * TAM * 3;
  const filtro = `fps=${fps},scale=${lay.w}:${lay.h}:flags=bilinear,pad=${TAM}:${TAM}:${lay.dx}:${lay.dy}:black`;
  const p = spawn(ffmpeg, ["-v", "error", "-i", arquivo, "-an", "-vf", filtro, "-f", "rawvideo", "-pix_fmt", "bgr24", "-"], { stdio: ["ignore", "pipe", "ignore"] });
  let resto: Buffer = Buffer.alloc(0);
  try {
    for await (const pedaco of p.stdout as AsyncIterable<Buffer>) {
      resto = resto.length ? Buffer.concat([resto, pedaco]) : pedaco;
      while (resto.length >= tamQuadro) {
        const f = new Float32Array(tamQuadro);
        // NCHW: o tensor quer os canais separados (B, G, R).
        const plano = TAM * TAM;
        for (let i = 0; i < plano; i++) {
          f[i] = resto[i * 3];
          f[plano + i] = resto[i * 3 + 1];
          f[2 * plano + i] = resto[i * 3 + 2];
        }
        resto = resto.subarray(tamQuadro);
        yield f;
      }
    }
  } finally {
    // Saiu antes do fim (prazo, erro): o ffmpeg não fica lendo o vídeo à toa.
    p.kill("SIGKILL");
  }
}

export function caminhoModeloRosto(env: NodeJS.ProcessEnv = process.env): string {
  if (env.ROSTO_ONNX_MODELO?.trim()) return env.ROSTO_ONNX_MODELO.trim();
  let aqui = process.cwd();
  try {
    aqui = path.dirname(new URL(import.meta.url).pathname);
  } catch {
    // tsx em CommonJS não tem import.meta.url: vale a pasta de trabalho (a raiz do repositório).
  }
  const candidatos = [path.join(aqui, "yunet.onnx"), path.join(aqui, "../../../tools/rosto-onnx/yunet.onnx"), path.join(process.cwd(), "tools/rosto-onnx/yunet.onnx")];
  return candidatos.find((c) => existsSync(c)) ?? candidatos[0];
}

/** O pedaço do onnxruntime-node que usamos. A biblioteca é dependência só do servidor de render (infra/render-vps/app/package.json), não do site: por isso o tipo é nosso e o import é por nome em variável. */
interface Ort {
  InferenceSession: { create(modelo: string, opcoes: object): Promise<Sessao> };
  Tensor: new (tipo: "float32", dados: Float32Array, forma: number[]) => unknown;
}
interface Sessao {
  run(entrada: Record<string, unknown>): Promise<unknown>;
}
const BIBLIOTECA = "onnxruntime-node";
let sessaoEmCache: Promise<{ ort: Ort; sessao: Sessao }> | null = null;
async function sessao() {
  sessaoEmCache ??= (async () => {
    const ort = (await import(/* webpackIgnore: true */ BIBLIOTECA)) as Ort;
    return { ort, sessao: await ort.InferenceSession.create(caminhoModeloRosto(), { executionProviders: ["cpu"], graphOptimizationLevel: "all", intraOpNumThreads: 2 }) };
  })();
  try {
    return await sessaoEmCache;
  } catch (e) {
    sessaoEmCache = null;
    throw e;
  }
}

/** O detector está pronto? Biblioteca carrega, modelo existe e uma imagem preta passa pelo modelo sem rosto. Usado pelo /saude do servidor de render. */
export async function rostoOnnxPronto(): Promise<{ ok: boolean; faltam: string[] }> {
  const faltam: string[] = [];
  if (!existsSync(caminhoModeloRosto())) faltam.push("modelo-yunet");
  try {
    const { ort, sessao: s } = await sessao();
    const r = await s.run({ input: new ort.Tensor("float32", new Float32Array(3 * TAM * TAM), [1, 3, TAM, TAM]) });
    if (decodificarYunet(r as Record<string, Tensor>).length !== 0) faltam.push("teste-preto");
  } catch {
    faltam.push("onnxruntime");
  }
  return { ok: faltam.length === 0, faltam };
}

export async function medirRostosOnnx(arquivo: string, quadrosPorSegundo = 5, sinal?: AbortSignal): Promise<RostoAmostra[]> {
  return (await medirRostosOnnxComOrigem(arquivo, quadrosPorSegundo, sinal)).amostras;
}

/** Igual a medirRostosOnnx, mais o tamanho do vídeo COMO É MOSTRADO (já com a rotação do celular): é nele que as caixas normalizadas viram pixels. */
export async function medirRostosOnnxComOrigem(arquivo: string, quadrosPorSegundo = 5, sinal?: AbortSignal): Promise<{ amostras: RostoAmostra[]; origem: { largura: number; altura: number } }> {
  const { ort, sessao: s } = await sessao();
  const bin = await binarios();
  const d = await dimensoes(arquivo, bin.ffprobe);
  const esc = Math.min(TAM / d.w, TAM / d.h);
  const w = Math.max(2, Math.round((d.w * esc) / 2) * 2), h = Math.max(2, Math.round((d.h * esc) / 2) * 2);
  const lay = { w, h, dx: Math.floor((TAM - w) / 2), dy: Math.floor((TAM - h) / 2) };
  const out: RostoAmostra[] = [];
  let i = 0;
  for await (const f of quadros(bin.ffmpeg, arquivo, quadrosPorSegundo, lay)) {
    if (sinal?.aborted) throw new Error("prazo do detector de rosto");
    const r = await s.run({ input: new ort.Tensor("float32", f, [1, 3, TAM, TAM]) });
    const dets = decodificarYunet(r as Record<string, Tensor>);
    out.push({ t_ms: Math.round((i * 1000) / quadrosPorSegundo), rostos: dets.map((x) => paraRostoDetectado(x, lay)) });
    i++;
  }
  return { amostras: out, origem: { largura: d.w, altura: d.h } };
}

const arred = (n: number) => Math.round(n * 10000) / 10000;
const arredCaixa = <T extends CaixaNormalizada | null>(c: T): T => (c ? ({ x: arred(c.x), y: arred(c.y), w: arred(c.w), h: arred(c.h) } as T) : c);

/**
 * O que o servidor de render devolve ao site: as amostras com 4 casas (o retorno viaja em JSON e fica guardado), no máximo 4 rostos por quadro. Falha do detector lança (o servidor devolve "rosto_falhou");
 * vídeo sem ninguém no quadro NÃO é falha: volta com todas as amostras vazias.
 */
export async function medirRostosParaTarefa(arquivo: string, quadrosPorSegundo: number, sinal?: AbortSignal): Promise<{ detector: "onnx"; quadros_por_segundo: number; origem: { largura: number; altura: number }; amostras: RostoAmostra[] }> {
  const { amostras: brutas, origem } = await medirRostosOnnxComOrigem(arquivo, quadrosPorSegundo, sinal);
  return {
    detector: "onnx",
    quadros_por_segundo: quadrosPorSegundo,
    origem,
    amostras: brutas.map((a) => ({
      t_ms: a.t_ms,
      rostos: [...a.rostos].sort((x, y) => y.rosto.w * y.rosto.h - x.rosto.w * x.rosto.h).slice(0, 4).map((r) => ({ rosto: arredCaixa(r.rosto), olhos: arredCaixa(r.olhos), boca: arredCaixa(r.boca) })),
    })),
  };
}
