// Rodada 22, banca 14 (Bruno gostou da "legenda que muda conforme a força da palavra" e "grande conforme o tom de voz"): o volume (RMS) de cada palavra falada, em relação à mediana da própria fala,
// vira um fator de escala da palavra na legenda (0,92 a 1,3). Sinal só da própria voz, nada de modelo. Puro (o PCM vem do ffmpeg, quem chama decodifica).
import type { PalavraFinal } from "./legenda";

export const ESCALA_MIN = 0.92;
export const ESCALA_MAX = 1.3;

/** RMS (dBFS) de cada palavra: `pcm` mono, `taxa` Hz, tempos da palavra no relógio do ARQUIVO de áudio. Janela sem amostra devolve null. */
export function rmsDasPalavras(pcm: ArrayLike<number>, taxa: number, janelas: readonly { ini_ms: number; fim_ms: number }[]): (number | null)[] {
  return janelas.map((j) => {
    const a = Math.max(0, Math.floor((j.ini_ms / 1000) * taxa)), b = Math.min(pcm.length, Math.ceil((j.fim_ms / 1000) * taxa));
    if (b - a < 16) return null;
    let s = 0;
    for (let i = a; i < b; i++) { const v = (pcm[i] as number) / 32768; s += v * v; }
    const rms = Math.sqrt(s / (b - a));
    return rms > 0 ? 20 * Math.log10(rms) : -90;
  });
}

const mediana = (v: number[]) => { const o = [...v].sort((a, b) => a - b); return o.length ? o[Math.floor(o.length / 2)] : 0; };

/**
 * O fator de escala por palavra a partir do RMS: +3 dB sobre a mediana começa a crescer, +9 dB ou mais chega ao teto; abaixo da mediana encolhe até -6 dB. Ligações (de, a, o...) e palavras sem
 * medida ficam em 1. Só cresce a palavra que se destaca de verdade: se a fala é toda no mesmo volume, nada muda.
 */
export function escalasPorForca(palavras: readonly PalavraFinal[], rmsDb: readonly (number | null)[], ehLigacao: (t: string) => boolean): Map<number, number> {
  const validos = rmsDb.filter((x): x is number => x !== null);
  const out = new Map<number, number>();
  if (validos.length < 8) return out;
  const m = mediana(validos);
  const espalhamento = Math.max(...validos) - Math.min(...validos);
  if (espalhamento < 6) return out;
  palavras.forEach((p, k) => {
    const r = rmsDb[k];
    if (r === null || r === undefined || ehLigacao(p.texto)) return;
    const d = r - m;
    let f = 1;
    if (d >= 3) f = 1 + Math.min(1, (d - 3) / 6) * (ESCALA_MAX - 1);
    else if (d <= -3) f = 1 - Math.min(1, (-d - 3) / 3) * (1 - ESCALA_MIN);
    if (Math.abs(f - 1) >= 0.04) out.set(p.indice, Math.round(f * 100) / 100);
  });
  return out;
}
