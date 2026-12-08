// Guardas de envio da caixa (Rodada 8, onda B5), do lado da Forja. As de conteúdo (promessa de preço, prazo ou
// resultado, saúde e jurídico, tique de IA, crítica e spam nunca sozinhos) são da Lente (src/lib/respostas/guardas.ts).
// Aqui: limite por hora e por dia de cada conta, espera variável antes de sair, texto repetido, tamanho e o portão do
// modo automático. Os limites valem no banco, na mesma transação da reserva (reservar_resposta_caixa).
import { createHash } from "node:crypto";
import { AUTOMATICO_LIBERADO } from "@/lib/respostas/contrato";
import type { TipoDaCaixa } from "./eventos";

/**
 * Limites por conta conectada. Padrão: 20 por hora e 100 por dia (a Meta deixa 750 respostas privadas por hora; quem
 * segura é a marca: muita resposta em pouco tempo parece robô). CAIXA_LIMITE_HORA e CAIXA_LIMITE_DIA mudam sem deploy.
 */
export function limitesDeEnvio(env: Record<string, string | undefined> = process.env): { hora: number; dia: number } {
  const n = (v: string | undefined, padrao: number, max: number) => {
    const x = Number.parseInt(v ?? "", 10);
    return Number.isInteger(x) && x >= 1 && x <= max ? x : padrao;
  };
  return { hora: n(env.CAIXA_LIMITE_HORA, 20, 1000), dia: n(env.CAIXA_LIMITE_DIA, 100, 10_000) };
}

/**
 * Espera antes de sair. Aprovada pelo founder: sai na hora (decisão do Bruno, 01/10). Automática: sorteada de 3 a
 * 12 min (nunca responder em 2 segundos).
 */
export function esperaMs(origem: "aprovada" | "automatica", sorteio: () => number = Math.random): number {
  if (origem === "aprovada") return 0;
  const [min, max] = [3 * 60_000, 12 * 60_000];
  return Math.round(min + (max - min) * Math.min(1, Math.max(0, sorteio())));
}

/** A linha que a tela mostra antes do toque em "Responder" numa DM (o Instagram não apaga DM pela API). */
export const AVISO_DM_SEM_DESFAZER = "DM sai na hora e não dá para desfazer depois.";

/** Tamanho máximo por tipo: comentário do Instagram 2.200; DM 1.000 (a Meta corta acima). */
export const MAX_RESPOSTA: Record<TipoDaCaixa, number> = { comentario: 2200, dm: 1000 };

/** O texto como o founder mandou, limpo de espaços sobrando. Vazio ou longo demais: o motivo, em português. */
export function textoDaResposta(bruto: unknown, tipo: TipoDaCaixa): { texto: string } | { erro: string } {
  const t = typeof bruto === "string" ? bruto.replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim() : "";
  if (!t) return { erro: "Escreva a resposta antes de mandar." };
  if (t.length > MAX_RESPOSTA[tipo]) return { erro: `A resposta passou de ${MAX_RESPOSTA[tipo]} caracteres. Encurte um pouco.` };
  return { texto: t };
}

/** Hash do texto normalizado (minúsculas, sem acento, sem pontuação e sem emoji): "Valeu!!" e "valeu" são o mesmo. */
export function hashDaResposta(texto: string): string {
  const n = texto.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  return createHash("sha256").update(n || texto).digest("hex").slice(0, 32);
}

/**
 * O automático só liga com as duas chaves: a constante da Lente (depois da banca cega de 30 respostas, decisão do
 * Bruno) e CAIXA_AUTOMATICO=1 no ambiente (para desligar na hora, sem deploy).
 */
export function automaticoLigado(env: Record<string, string | undefined> = process.env, liberado = AUTOMATICO_LIBERADO): boolean {
  return liberado && env.CAIXA_AUTOMATICO === "1";
}

/** Mensagem da tela para cada recusa da reserva. */
export const MOTIVO_DA_RECUSA: Record<string, string> = {
  limite_hora: "Você já respondeu muito nesta hora por esta conta. Espere alguns minutos para não parecer robô.",
  limite_dia: "O limite de respostas de hoje desta conta acabou. Amanhã libera de novo.",
  repetido: "Você já mandou essa mesma resposta por esta conta. Mude algumas palavras para não parecer robô.",
  ja_respondida: "Esta mensagem já tem uma resposta.",
  ignorada: "Esta mensagem foi dispensada. Traga de volta para responder.",
  nao_encontrada: "Mensagem não encontrada.",
};
