// "Deixa com N segundos" sem terminar no meio da frase (auditoria final da Rodada 7, A11). Puro, sem IA: o servidor
// usa com a ordem que o modelo deu (ajuste-ia.ts) e o vídeo de exemplo usa com a ordem padrão. Só sai frase inteira,
// a primeira frase do vídeo (o gancho falado) nunca sai, e a última (a chamada: "Comenta RETORNO...") só sai quando
// nada mais basta, com o aviso no resumo.
import type { Operacao } from "./ajuste";
import { DURACAO_ALVO_LIMITES_S, duracaoFinalMs, trechosFinais, type EdicaoVideo, type Transcricao } from "./contrato";

type Fala = Pick<Transcricao, "palavras">;

/**
 * As frases da fala, em índices de palavra. Com pontuação na transcrição (o whisper põe), só a pontuação fecha a
 * frase: uma pausa no meio ("testa isso | essa semana") não vira fim. Sem nenhuma pontuação, pausa acima de 700 ms.
 */
export function frasesDaFala(t: Fala): { ini: number; fim: number }[] {
  const fimDeFrase = (s: string) => /[.!?…]["”')]*$/.test(s.trim());
  const pontuada = t.palavras.some((p) => fimDeFrase(p.texto));
  const out: { ini: number; fim: number }[] = [];
  let ini = 0;
  t.palavras.forEach((p, i) => {
    const ultima = i === t.palavras.length - 1;
    if (ultima || (pontuada ? fimDeFrase(p.texto) : t.palavras[i + 1].ini_ms - p.fim_ms > 700)) {
      out.push({ ini, fim: i });
      ini = i + 1;
    }
  });
  return out;
}

/** Começo do corte antes da palavra #i: no meio da pausa com a anterior (ou 0). */
export function antesDa(t: Fala, i: number): number {
  const p = t.palavras[i];
  const ant = t.palavras[i - 1];
  return ant ? Math.round((Math.min(ant.fim_ms, p.ini_ms) + p.ini_ms) / 2) : 0;
}
/** Fim do corte depois da palavra #i: no meio da pausa com a seguinte (ou o fim do vídeo). */
export function depoisDa(t: Fala, i: number, duracaoMs: number): number {
  const p = t.palavras[i];
  const prox = t.palavras[i + 1];
  return prox ? Math.round((Math.max(p.fim_ms, p.ini_ms) + Math.max(prox.ini_ms, p.fim_ms)) / 2) : duracaoMs;
}

/** Quanto de [ini, fim) está hoje no vídeo final. */
export function noFinalMs(e: Pick<EdicaoVideo, "trechos" | "aparar">, ini: number, fim: number): number {
  return trechosFinais(e).reduce((soma, x) => soma + Math.max(0, Math.min(fim, x.fim_ms) - Math.max(ini, x.ini_ms)), 0);
}

/** Pedido de ação no fim do vídeo (PT e EN). */
const CONVITE =
  /\b(comenta|comente|comentem|segue|siga|sigam|salva|salve|salvem|compartilha|compartilhe|manda|mande|me chama|chama no|clica|clique|link na bio|direct|dm|inscreve|inscreva|marca (alguem|um|uma)|comment|follow|save|share|subscribe|tag (a|someone)|link in bio)\b/;
const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Corte menor que isso é sobra de frase que já saiu (a pausa em volta): não entra. */
const MENOR_CORTE_MS = 400;

export interface Encurtado {
  operacoes: Operacao[];
  /** Linhas a mais para o resumo (hoje: "Tirei o convite do fim" quando a chamada precisou sair). */
  resumo: string[];
}

/**
 * Corta frases inteiras até o vídeo final ficar em até N + 2 s, sem passar de N - 4 s (pula a frase que passaria).
 * Ordem: a que o modelo deu (números F, de 1), depois as frases do meio que sobraram na ordem padrão (as de contexto
 * do começo primeiro, as com número depois, a que vem antes da chamada por último). A primeira frase do vídeo fica
 * sempre; a última só sai quando o meio não basta e, sem ela, o vídeo chega em N + 2 s; aí o resumo avisa. Sempre marca
 * a duração alvo.
 */
export function encurtarPelasFrases(n: number, e: EdicaoVideo, t: Fala, duracaoMs: number, ordem: number[] = []): Encurtado {
  if (!(n > 0)) return { operacoes: [], resumo: [] };
  const alvo = Math.min(DURACAO_ALVO_LIMITES_S.max, Math.max(DURACAO_ALVO_LIMITES_S.min, Math.round(n)));
  const operacoes: Operacao[] = [{ tipo: "duracao_alvo", s: alvo }];
  const resumo: string[] = [];
  const frases = frasesDaFala(t).map((f, k) => {
    const ini = antesDa(t, f.ini);
    const fim = depoisDa(t, f.fim, duracaoMs);
    const texto = t.palavras.slice(f.ini, f.fim + 1).map((p) => p.texto).join(" ");
    return { k: k + 1, ini, fim, texto, ms: noFinalMs(e, ini, fim) };
  });
  const noVideo = frases.filter((f) => f.ms > 0);
  if (noVideo.length < 3) {
    if (duracaoFinalMs(e) > (n + 2) * 1000) resumo.push(`Não deu para chegar em ${Math.round(n)} s tirando só frases inteiras. Dá para aparar à mão.`);
    return { operacoes, resumo };
  }
  const abertura = noVideo[0].k;
  const chamada = noVideo[noVideo.length - 1];
  const meio = noVideo.slice(1, -1);
  const padrao = [
    ...meio.slice(0, -1).filter((f) => !/\d/.test(f.texto)),
    ...meio.slice(0, -1).filter((f) => /\d/.test(f.texto)),
    ...meio.slice(-1),
  ].map((f) => f.k);

  let atual = duracaoFinalMs(e);
  const teto = (n + 2) * 1000;
  const piso = (n - 4) * 1000;
  const vistas = new Set<number>([abertura, chamada.k]);
  for (const k of [...ordem, ...padrao]) {
    if (atual <= teto) break;
    const f = frases[k - 1];
    if (!f || vistas.has(k)) continue;
    vistas.add(k);
    // Sobra de frase que já saiu quase toda (0,1 s de pausa) não vale um corte; nem frase que passaria do piso.
    if (f.ms < MENOR_CORTE_MS || atual - f.ms < piso) continue;
    operacoes.push({ tipo: "cortar", ini_ms: f.ini, fim_ms: f.fim });
    atual -= f.ms;
  }
  // Nada do meio bastou: a chamada sai só se, sem ela, o vídeo chega na duração pedida; e o founder fica sabendo.
  // Tirar a chamada e continuar longo só estragaria o fim.
  if (atual > teto && atual - chamada.ms <= teto && atual - chamada.ms >= piso) {
    operacoes.push({ tipo: "cortar", ini_ms: chamada.ini, fim_ms: chamada.fim });
    resumo.push(CONVITE.test(semAcento(chamada.texto)) ? "Tirei o convite do fim" : "Tirei a última frase do fim");
    atual -= chamada.ms;
  }
  if (atual > teto) resumo.push(`Não deu para chegar em ${Math.round(n)} s tirando só frases inteiras: ficou com ${Math.round(atual / 1000)} s. Dá para aparar à mão.`);
  return { operacoes, resumo };
}
