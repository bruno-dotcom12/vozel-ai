// Duração dos vídeos (Rodada 8, escolha do founder): o padrão é 45 a 60 s, com a opção "curto" (30 a 45 s). O motor
// recebe a escolha em preferencias.duracao_video; o aviso acima de 3 min é da tela de envio do vídeo.

export type DuracaoVideo = "padrao" | "curto";

export const DURACOES: { id: DuracaoVideo; nome: string; faixa: string }[] = [
  { id: "padrao", nome: "Padrão", faixa: "45 a 60 s" },
  { id: "curto", nome: "Curto", faixa: "30 a 45 s" },
];

/** Por que o padrão é 45 a 60 s, com a fonte, sem prometer alcance. */
export const PORQUE_DURACAO =
  "Para explicar algo, dá tempo de mostrar o problema e a saída. Num estudo com 6 milhões de Reels de marcas, os de 45 a 60 s tiveram o dobro de visualizações dos de menos de 30 s.";

/** Acima disso o Instagram não leva o Reels para quem ainda não segue a conta. */
export const LIMITE_DESCOBERTA_SEG = 180;

/** "4min10s" a partir de segundos. */
function minutos(seg: number): string {
  const m = Math.floor(seg / 60);
  const s = Math.round(seg % 60);
  return s ? `${m}min${String(s).padStart(2, "0")}s` : `${m} min`;
}

/** O aviso do vídeo longo, ou null quando cabe. */
export function avisoDeDuracao(seg: number | null | undefined): string | null {
  if (!seg || !Number.isFinite(seg) || seg <= LIMITE_DESCOBERTA_SEG) return null;
  return `Este vídeo tem ${minutos(seg)}. Acima de 3 minutos, o Instagram não mostra o Reels para quem ainda não te segue. Corte para menos de 3 minutos se quiser chegar em gente nova.`;
}

export const ehDuracao = (v: unknown): v is DuracaoVideo => v === "padrao" || v === "curto";
