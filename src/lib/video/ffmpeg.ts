// Leituras do vídeo com ffmpeg/ffprobe que a edição automática e o teste dos Reels usam: duração, cortes de cena,
// silêncios e quadros. Só lê (nenhuma escrita além dos quadros pedidos). Os binários são os mesmos da transcrição
// (caminhoFfmpeg/caminhoFfprobe: FFMPEG_PATH, pacote estático ou PATH); o áudio mono sai por extrairAudio de lá. As
// funções que interpretam a saída são puras e testadas sem ffmpeg.
import { spawn } from "node:child_process";
import { argumentosEnergia, argumentosSilencios, lerEnergia, lerSilencios } from "./tarefa-midia";
import { caminhoFfmpeg, caminhoFfprobe } from "./transcricao";

// Silêncios e energia: os mesmos argumentos e leituras que o VPS de mídia roda (tarefa-midia.ts), para o site e o
// VPS darem o mesmo resultado.
export { lerEnergia, lerSilencios };

const FFMPEG = () => caminhoFfmpeg();
const FFPROBE = () => caminhoFfprobe();

export class ErroFfmpeg extends Error {}

/** Roda o binário e devolve stdout e stderr. Lança ErroFfmpeg com o fim do stderr quando sai com erro. */
export function rodar(bin: string, args: string[], op: { timeoutMs?: number } = {}): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const p = spawn(bin, args, { stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => p.kill("SIGKILL"), op.timeoutMs ?? 120_000);
    p.stdout.on("data", (d) => (stdout += d));
    p.stderr.on("data", (d) => (stderr += d));
    p.on("error", (e) => {
      clearTimeout(timer);
      reject(new ErroFfmpeg(`${bin}: ${e.message}`));
    });
    p.on("close", (codigo, sinal) => {
      clearTimeout(timer);
      if (codigo === 0) resolve({ stdout, stderr });
      else reject(new ErroFfmpeg(`${bin} saiu com ${codigo ?? sinal}: ${stderr.trim().split("\n").slice(-3).join(" | ").slice(0, 400)}`));
    });
  });
}

export interface InfoVideo {
  duracao_ms: number;
  largura: number | null;
  altura: number | null;
  fps: number | null;
  tem_audio: boolean;
}

/** Interpreta `ffprobe -of json -show_format -show_streams`. */
export function lerInfoFfprobe(json: string): InfoVideo {
  const d = JSON.parse(json) as { format?: { duration?: string }; streams?: { codec_type?: string; width?: number; height?: number; r_frame_rate?: string; duration?: string }[] };
  const v = d.streams?.find((s) => s.codec_type === "video");
  const [n, q] = (v?.r_frame_rate ?? "").split("/").map(Number);
  const dur = Number(d.format?.duration ?? v?.duration ?? 0);
  return {
    duracao_ms: Number.isFinite(dur) ? Math.round(dur * 1000) : 0,
    largura: v?.width ?? null,
    altura: v?.height ?? null,
    fps: n && q ? Math.round((n / q) * 100) / 100 : null,
    tem_audio: !!d.streams?.some((s) => s.codec_type === "audio"),
  };
}

export async function infoDoVideo(arquivo: string): Promise<InfoVideo> {
  const { stdout } = await rodar(FFPROBE(), ["-v", "error", "-of", "json", "-show_format", "-show_streams", arquivo], { timeoutMs: 30_000 });
  return lerInfoFfprobe(stdout);
}

/** Tempos (ms) em `lavfi.scd.time=` (filtro scdet), em ordem e sem repetição. */
export function lerCortesScdet(stderr: string): number[] {
  const tempos = [...stderr.matchAll(/lavfi\.scd\.time=([\d.]+)/g)].map((m) => Math.round(Number(m[1]) * 1000));
  return [...new Set(tempos)].filter(Number.isFinite).sort((a, b) => a - b);
}

/**
 * Cortes de cena (troca de plano) pelo scdet, em ms. `limiar` 0..100 (10 pega corte seco e deixa passar movimento de
 * câmera). Reduz a 180 px de largura: só a troca de imagem importa.
 */
export async function detectarCortes(arquivo: string, op: { limiar?: number } = {}): Promise<number[]> {
  const { stderr } = await rodar(FFMPEG(), [
    "-hide_banner", "-nostats", "-i", arquivo, "-an",
    "-vf", `scale=180:-2,scdet=threshold=${op.limiar ?? 10},metadata=mode=print:key=lavfi.scd.time`,
    "-f", "null", "-",
  ], { timeoutMs: 300_000 });
  return lerCortesScdet(stderr);
}

export interface Silencio {
  ini_ms: number;
  fim_ms: number;
}

/** Trechos em silêncio (abaixo de `ruidoDb` por pelo menos `minMs`). Confere a fala de verdade, além da transcrição. */
export async function detectarSilencios(arquivo: string, op: { ruidoDb?: number; minMs?: number; duracaoMs?: number } = {}): Promise<Silencio[]> {
  const { stderr } = await rodar(FFMPEG(), argumentosSilencios(arquivo, op.ruidoDb ?? -35, op.minMs ?? 400), { timeoutMs: 300_000 });
  return lerSilencios(stderr, op.duracaoMs).filter((x) => x.fim_ms > x.ini_ms);
}

/** Um quadro JPEG no tempo `ms`, com `largura` px (altura proporcional). */
export async function extrairQuadro(arquivo: string, ms: number, destino: string, op: { largura?: number; qualidade?: number } = {}): Promise<void> {
  await rodar(FFMPEG(), [
    "-hide_banner", "-loglevel", "error", "-y", "-ss", (ms / 1000).toFixed(3), "-i", arquivo,
    "-frames:v", "1", "-vf", `scale=${op.largura ?? 480}:-2`, "-q:v", String(op.qualidade ?? 4), destino,
  ], { timeoutMs: 30_000 });
}

export interface EnergiaAudio {
  /** Tamanho de cada janela, em ms. */
  passo_ms: number;
  /** Volume RMS de cada janela, em dB (silêncio digital = -120). */
  db: number[];
}

/**
 * Volume do áudio em janelas de `passoMs` (padrão 20 ms), para encostar os cortes no ponto mais quieto perto de
 * cada um (ajustarCortesAoSilencio). Áudio mono a 16 kHz: rápido mesmo em vídeo de 10 min.
 */
export async function medirEnergia(arquivo: string, op: { passoMs?: number } = {}): Promise<EnergiaAudio> {
  const passo = op.passoMs ?? 20;
  const { stderr } = await rodar(FFMPEG(), argumentosEnergia(arquivo, passo), { timeoutMs: 300_000 });
  return lerEnergia(stderr, passo);
}
