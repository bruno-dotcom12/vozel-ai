// Qual fonte a coleta automática usa. Padrão: a Business Discovery da Meta quando há token e conta; RADAR_FONTE=simulada
// liga a fonte simulada (dev e demo); sem nenhuma, o radar fica desligado e tudo segue com a base curada.
// A curadoria não passa por aqui: é lida em memória pela consulta (radar/consultas.ts).
import type { FonteRadar } from "../contrato";
import { fonteMeta } from "./meta";
import { fonteSimulada } from "./simulada";

let trocada: FonteRadar | null | undefined;
/** Troca a fonte (testes). null desliga; undefined volta ao padrão. */
export function definirFonteRadar(f: FonteRadar | null | undefined): void {
  trocada = f;
}

export function fonteDeColeta(): FonteRadar | null {
  if (trocada !== undefined) return trocada;
  if (process.env.RADAR_FONTE?.trim() === "simulada") return fonteSimulada();
  const meta = fonteMeta();
  return meta.disponivel().ok ? meta : null;
}

/** Coleta automática ligada (qualquer fonte de coleta disponível). */
export function radarLigado(): boolean {
  return fonteDeColeta() !== null;
}

/** Por que o radar está desligado, para o admin; null quando está ligado. */
export function motivoRadarDesligado(): string | null {
  if (fonteDeColeta()) return null;
  const d = fonteMeta().disponivel();
  return d.ok ? null : d.motivo;
}
