// Rodada 22 (item novo do Bruno): a duração final contra a pedida pelo founder. Pictory e Lumen5 erraram isso no teste dos concorrentes. Fugindo mais que a tolerância, avisa com os
// números e oferece o ajuste (encurtar, que o servidor já faz frase por frase em encurtar.ts, ou devolver o que o corte automático tirou). Puro, sem IA.
import { duracaoFinalMs, type EdicaoVideo } from "./contrato";

/** 10% da pedida, no mínimo 3 s (nos 20 s a tolerância é 3 s; nos 45 s, 4,5 s). */
export const TOLERANCIA_DURACAO = { fracao: 0.1, min_s: 3 } as const;

export type AjusteDeDuracao = { tipo: "encurtar"; para_s: number } | { tipo: "devolver_trechos"; ate_s: number };

export interface ConferenciaDeDuracao {
  ok: boolean;
  final_s: number;
  pedida_s: number;
  /** Final menos pedida (positivo = passou). */
  desvio_s: number;
  tolerancia_s: number;
  direcao: "acima" | "abaixo" | null;
  aviso: string | null;
  ajuste: AjusteDeDuracao | null;
}

const r1 = (n: number) => Math.round(n * 10) / 10;
const fala = (n: number) => String(r1(n)).replace(".", ",");

/**
 * `pedida_s`: a duração que o founder pediu ("deixa com 45 segundos"). Sem ela, o alvo da edição é só o padrão: vale só o teto (vídeo mais curto que o alvo não é erro).
 */
export function conferirDuracao(e: Pick<EdicaoVideo, "trechos" | "aparar" | "duracao_alvo_s">, op: { pedida_s?: number | null; tolerancia_s?: number } = {}): ConferenciaDeDuracao {
  const final = duracaoFinalMs(e) / 1000;
  const explicita = typeof op.pedida_s === "number" && op.pedida_s > 0;
  const pedida = explicita ? (op.pedida_s as number) : e.duracao_alvo_s;
  const tol = op.tolerancia_s ?? Math.max(TOLERANCIA_DURACAO.min_s, pedida * TOLERANCIA_DURACAO.fracao);
  const desvio = final - pedida;
  // Margem de 1e-9 para a borda exata não depender do arredondamento de ponto flutuante.
  const acima = desvio > tol + 1e-9;
  const abaixo = explicita && -desvio > tol + 1e-9;
  const base = { final_s: r1(final), pedida_s: pedida, desvio_s: r1(desvio), tolerancia_s: tol };
  if (acima) {
    return { ok: false, ...base, direcao: "acima", aviso: `O vídeo ficou com ${fala(final)} s e você pediu ${fala(pedida)} s (passou ${fala(desvio)} s). Quer que eu encurte para ${fala(pedida)} s?`, ajuste: { tipo: "encurtar", para_s: pedida } };
  }
  if (abaixo) {
    return { ok: false, ...base, direcao: "abaixo", aviso: `O vídeo ficou com ${fala(final)} s e você pediu ${fala(pedida)} s (faltam ${fala(-desvio)} s). Quer que eu devolva pausas e trechos cortados para chegar perto de ${fala(pedida)} s?`, ajuste: { tipo: "devolver_trechos", ate_s: pedida } };
  }
  return { ok: true, ...base, direcao: null, aviso: null, ajuste: null };
}
