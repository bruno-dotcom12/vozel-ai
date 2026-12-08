// Prévia do vídeo sem gerar arquivo: o que toca (trechos com o aparar), onde pular os cortes e que bloco da legenda
// aparece em cada instante. A prévia toca no tempo do original; os blocos (os mesmos do render, de
// src/lib/video/legenda.ts) e o gancho usam o tempo do vídeo final.
import { trechosFinais, type EdicaoVideo, type Transcricao, type Trecho } from "@/lib/video/contrato";
import type { BlocoLegenda } from "@/lib/video/legenda";

/** Tempo do original para o tempo do vídeo final. Cai num corte: o começo do próximo trecho. */
export function paraFinal(trechos: Trecho[], ms: number): number {
  let antes = 0;
  for (const t of trechos) {
    if (ms < t.ini_ms) return antes;
    if (ms < t.fim_ms) return antes + (ms - t.ini_ms);
    antes += t.fim_ms - t.ini_ms;
  }
  return antes;
}

/** Tempo do vídeo final para o tempo do original. */
export function paraOriginal(trechos: Trecho[], ms: number): number {
  let resto = Math.max(0, ms);
  for (const t of trechos) {
    const d = t.fim_ms - t.ini_ms;
    if (resto < d) return t.ini_ms + resto;
    resto -= d;
  }
  return trechos.at(-1)?.fim_ms ?? 0;
}

/**
 * Onde a prévia deve estar: dentro de um trecho, o próprio instante; num corte, o começo do trecho seguinte;
 * depois do último, null (acabou).
 */
export function instanteTocavel(trechos: Trecho[], ms: number): number | null {
  for (const t of trechos) {
    if (ms < t.ini_ms) return t.ini_ms;
    if (ms < t.fim_ms) return ms;
  }
  return null;
}

/** Palavra na lista de corrigir (tempo do original, para a prévia ir até ela). */
export interface PalavraDaLegenda {
  /** Posição na transcrição (o `indice` das correções). */
  indice: number;
  texto: string;
  ini_ms: number;
  fim_ms: number;
  corrigida: boolean;
  /** O provedor teve dúvida: vale conferir. */
  duvida: boolean;
}

/** Abaixo disso o provedor provavelmente errou a palavra. */
export const CONFIANCA_BAIXA = 0.6;
/**
 * As palavras da lista de corrigir: as que ficam no vídeo final (mesma regra do render: o meio da palavra cai num
 * trecho), com as correções do founder ("" apaga) e a marca de dúvida.
 */
export function palavrasDaLegenda(transcricao: Transcricao, edicao: Pick<EdicaoVideo, "trechos" | "aparar" | "legenda">): PalavraDaLegenda[] {
  const correcoes = new Map(edicao.legenda.correcoes.map((c) => [c.indice, c.texto]));
  const trechos = trechosFinais(edicao);
  // A palavra fica quando o meio dela cai num trecho que toca.
  const noFinal = (ini: number, fim: number) => trechos.some((t) => (ini + fim) / 2 >= t.ini_ms && (ini + fim) / 2 < t.fim_ms);
  const saida: PalavraDaLegenda[] = [];
  transcricao.palavras.forEach((p, indice) => {
    if (!noFinal(p.ini_ms, p.fim_ms)) return;
    const corrigida = correcoes.has(indice);
    const texto = corrigida ? correcoes.get(indice)! : p.texto;
    if (!texto.trim()) return;
    saida.push({ indice, texto, ini_ms: p.ini_ms, fim_ms: p.fim_ms, corrigida, duvida: !corrigida && p.confianca != null && p.confianca < CONFIANCA_BAIXA });
  });
  return saida;
}

/** Bloco na tela no instante do vídeo final e a palavra falada dentro dele (-1: nenhuma ainda). */
export function blocoNoInstante(blocos: BlocoLegenda[], finalMs: number): { bloco: BlocoLegenda; falada: number } | null {
  const bloco = blocos.find((b) => finalMs >= b.ini_ms && finalMs < b.fim_ms);
  if (!bloco) return null;
  let falada = -1;
  bloco.palavras.forEach((p, k) => {
    if (finalMs >= p.ini_ms) falada = k;
  });
  return { bloco, falada };
}
