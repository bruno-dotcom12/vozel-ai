// Capa do Reels com o rosto do founder de frente (Rodada 7, decisão do Bruno). O VPS tira quadros candidatos junto com
// o áudio; depois da edição automática, ficam os que caem nos trechos mantidos e o Haiku (visão) escolhe o melhor.
// Sem rosto bom (ou sem IA), fica o quadro do meio do primeiro trecho. O quadro escolhido é o fundo da capa, com o
// texto dela por cima, no render. Rodada 8: a mesma chamada diz se há marca d'água de outro app (TikTok, CapCut), que
// bloqueia o publicar (onda A4).
import { extrairJson } from "@/lib/engine/schema";
import type { LLM } from "@/lib/llm";

import { trechosFinais, type EdicaoVideo } from "./contrato";
import { comTarefa } from "@/lib/llm/medidor";

/** Quantos quadros a IA vê de uma vez. */
export const MAX_CANDIDATOS_CAPA = 12;

export interface QuadroCandidato {
  /** Posição na tarefa (a chave do arquivo no R2). */
  i: number;
  /** Tempo no original. */
  ms: number;
}

/**
 * Os quadros que caem nos trechos que ficaram (com 300 ms de folga das bordas), até 12, espalhados. Com 8, o momento
 * de frente caía entre dois candidatos no vídeo de teste (IMG_2601).
 */
export function candidatosDaCapa(quadros: QuadroCandidato[], edicao: Pick<EdicaoVideo, "trechos" | "aparar">, max = MAX_CANDIDATOS_CAPA): QuadroCandidato[] {
  const trechos = trechosFinais(edicao);
  const dentro = quadros.filter((q) => trechos.some((t) => q.ms >= t.ini_ms + 300 && q.ms <= t.fim_ms - 300));
  if (dentro.length <= max) return dentro;
  const passo = dentro.length / max;
  return Array.from({ length: max }, (_, k) => dentro[Math.floor(k * passo + passo / 2)]);
}

/**
 * Sem escolha da IA: o candidato do meio da lista (o meio do 1º trecho caiu na nuca de uma criança num vídeo sem
 * ninguém falando para a câmera). Sem candidatos, o meio do primeiro trecho.
 */
export function quadroPadrao(edicao: Pick<EdicaoVideo, "trechos" | "aparar">, candidatos: Pick<QuadroCandidato, "ms">[] = []): number {
  if (candidatos.length) return candidatos[Math.floor((candidatos.length - 1) / 2)].ms;
  const t = trechosFinais(edicao)[0];
  return t ? Math.round((t.ini_ms + t.fim_ms) / 2) : edicao.aparar.inicio_ms;
}

export const SISTEMA_CAPA = `Você escolhe a capa de um Reels a partir de quadros de um vídeo, quase sempre de uma pessoa falando para a câmera. Recebe os quadros numerados na ordem e devolve só JSON, sem nada fora dele. Escolha SEMPRE um quadro.

Primeiro, um quadro com rosto de frente. A melhor capa tem:
- o rosto de frente para a câmera (não de perfil, nunca de costas);
- os olhos abertos;
- a boca fechada ou falando com naturalidade (sem careta, sem boca muito aberta no meio de uma palavra);
- imagem nítida (sem borrão de movimento) e rosto bem iluminado;
- a pessoa inteira no quadro, sem a mão tapando o rosto.

Se nenhum quadro tiver rosto de frente, escolha o quadro mais nítido que mostra o assunto do vídeo. Nunca escolha nuca ou pessoa de costas, pessoa cortada pela borda, quadro borrado, escuro ou de transição.
Responda escolhido 0 só se TODOS os quadros forem assim. Não invente: olhe só o que está nos quadros.

Depois, em todos os quadros, procure marca d'água: logo ou @ de app de vídeo (TikTok, CapCut, Kwai, Snapchat, InShot) ou de banco de imagens (Shutterstock, Getty, iStock, Freepik) por cima do vídeo. Legenda, texto do vídeo e marca em roupa, placa, produto ou cenário não contam. "marca_dagua" é o nome do app, ou null se não há.

Formato:
{"escolhido": <número do quadro, ou 0>, "motivo": "<até 120 caracteres>", "marca_dagua": null}`;

/**
 * Pede ao modelo o melhor quadro. `imagens` na mesma ordem dos candidatos. Devolve o índice escolhido (0 a n-1) ou
 * null quando nenhum serve, o modelo falhou ou não há visão.
 */
export async function escolherQuadroDaCapa(llm: LLM | null, imagens: Uint8Array[]): Promise<{ indice: number | null; motivo: string; marca_dagua?: string | null }> {
  if (!llm?.gerarComAnexos || !imagens.length) return { indice: null, motivo: "" };
  try {
    const prompt = `São ${imagens.length} quadros, numerados de 1 a ${imagens.length} na ordem em que aparecem.`;
    const anexos = imagens.map((b) => ({ mime: "image/jpeg" as const, dadosBase64: Buffer.from(b).toString("base64") }));
    const j = extrairJson(await comTarefa("video_capa", () => llm.gerarComAnexos!(SISTEMA_CAPA, prompt, anexos, { temperatura: 0 }))) as { escolhido?: unknown; motivo?: unknown; marca_dagua?: unknown };
    const n = typeof j?.escolhido === "number" ? Math.trunc(j.escolhido) : Number.NaN;
    const motivo = typeof j?.motivo === "string" ? j.motivo.slice(0, 120) : "";
    // Rodada 8 (A4): a marca d'água vista na mesma chamada, sem custo a mais. "null" escrito também é nenhuma.
    const marca = typeof j?.marca_dagua === "string" && j.marca_dagua.trim() && !/^(null|nenhuma?|n[aã]o)$/i.test(j.marca_dagua.trim()) ? j.marca_dagua.trim().slice(0, 40) : null;
    const extra = marca ? { marca_dagua: marca } : {};
    return n >= 1 && n <= imagens.length ? { indice: n - 1, motivo, ...extra } : { indice: null, motivo, ...extra };
  } catch (e) {
    console.error(`[video] escolha da capa falhou ${e instanceof Error ? e.name : "erro"}`);
    return { indice: null, motivo: "" };
  }
}
