// Rodada 15C (Fase 2): a chamada do avaliador ao Claude Sonnet 5.5, separada da que escreveu o post. Sistema com cache
// (a rubrica), blocos de texto e imagem na mensagem (o primeiro pedaço, as âncoras, também com cache), saída em JSON
// com esquema. Custo pela tabela de preços (llm/custo.ts) e linha de uso no livro de custos (medidor).
import Anthropic from "@anthropic-ai/sdk";
import { BETA_FALLBACK, haiku55, linhaUso, maxTokensDoPedido, MODELO_SONNET, temFallbackDoServidor } from "@/lib/llm";
import { dolaresDeTexto } from "@/lib/llm/custo";
import { registrarLinhaIa } from "@/lib/llm/medidor";
import { extrairJson } from "@/lib/engine/schema";
import type { ImagemPeca } from "./tipos";

export const MODELO_AVALIADOR = process.env.ANTHROPIC_MODEL_AVALIADOR || MODELO_SONNET;
type Esforco = "low" | "medium" | "high";
export const esforcoDoAvaliador = (): Esforco => {
  const e = process.env.AVALIADOR_ESFORCO;
  return e === "medium" || e === "high" ? e : "low";
};

export type BlocoAvaliador =
  | { type: "text"; text: string; cache_control?: { type: "ephemeral" } }
  | { type: "image"; source: { type: "base64"; media_type: ImagemPeca["media_type"]; data: string }; cache_control?: { type: "ephemeral" } };

/** Uma imagem da peça como bloco da mensagem. */
export const blocoDeImagem = (i: ImagemPeca): BlocoAvaliador => ({ type: "image", source: { type: "base64", media_type: i.media_type, data: i.data } });

let cliente: Anthropic | null = null;
/** O cliente guardado vale para o modelo que o criou: com a troca do modelo (testes e medições), cria outro. */
let clienteDoModelo = "";

export function dolaresDoUso(modelo: string, u: Anthropic.Usage): number {
  const umaHora = u.cache_creation?.ephemeral_1h_input_tokens ?? 0;
  return dolaresDeTexto(modelo, {
    entrada: u.input_tokens,
    saida: u.output_tokens,
    cacheLeitura: u.cache_read_input_tokens ?? 0,
    cacheEscrita: Math.max(0, (u.cache_creation_input_tokens ?? 0) - umaHora),
    cacheEscrita1h: umaHora,
  }).dolares;
}

/**
 * Uma chamada: `fixos` (âncoras) vão primeiro e com cache; `blocos` são a peça e o pedido. Lança em recusa, corte por
 * tamanho ou sem chave; quem chama decide a reserva.
 */
export async function chamarAvaliador(
  sistema: string,
  fixos: BlocoAvaliador[],
  blocos: BlocoAvaliador[],
  schema: object,
  rotulo: string,
  maxTokens = 8000,
): Promise<{ json: unknown; dolares: number }> {
  const chave = process.env.ANTHROPIC_API_KEY;
  if (!chave) throw new Error("Sem ANTHROPIC_API_KEY para o avaliador.");
  const modelo = MODELO_AVALIADOR;
  // O fallback do servidor (cabeçalho beta e `fallbacks`) existe no Sonnet 5.5; o Haiku 5.5 não tem e o recusa de verdade.
  const comFallback = temFallbackDoServidor(modelo);
  if (!cliente || clienteDoModelo !== modelo) {
    cliente = new Anthropic({ apiKey: chave, timeout: 120_000, maxRetries: 1, ...(comFallback ? { defaultHeaders: { "anthropic-beta": BETA_FALLBACK } } : {}) });
    clienteDoModelo = modelo;
  }
  const comCache = fixos.map((b, i) => (i === fixos.length - 1 ? { ...b, cache_control: { type: "ephemeral" as const } } : b));
  const esforco = esforcoDoAvaliador();
  const pedido = {
    model: modelo,
    // No Haiku 5.5 o raciocínio conta no max_tokens e o tokenizador gasta 30% mais: o limite ganha o espaço.
    max_tokens: maxTokensDoPedido(modelo, maxTokens, { esforco }),
    system: [{ type: "text" as const, text: sistema, cache_control: { type: "ephemeral" as const } }],
    messages: [{ role: "user" as const, content: [...comCache, ...blocos] }],
    output_config: { effort: esforco, format: { type: "json_schema", schema } },
    ...(comFallback ? { fallbacks: "default" } : {}),
  };
  const inicio = Date.now();
  const msg = await cliente.messages.create(pedido as unknown as Anthropic.MessageCreateParamsNonStreaming);
  registrarLinhaIa(linhaUso(msg.model || modelo, rotulo, msg.usage, Date.now() - inicio));
  const dolares = dolaresDoUso(msg.model || modelo, msg.usage);
  if (msg.stop_reason === "refusal") throw new Error(`O avaliador recusou a peça${haiku55(modelo) ? " (o Haiku 5.5 não tem fallback do servidor)" : ""}.`);
  if (msg.stop_reason === "max_tokens") throw new Error("O avaliador parou no limite de tamanho da resposta.");
  return { json: extrairJson(msg.content.map((b) => (b.type === "text" ? b.text : "")).join("")), dolares };
}
