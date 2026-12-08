// Rodada 15: a chamada ao Claude do acervo (perfis de escrita e perfil da conta, método brand-voice). Sonnet 5.5 com
// esforço médio (o que venceu a banca cega do motor). O mesmo corpo de pedido do motor (parametrosDoPedido: cache do
// sistema grande, fallback) e a mesma linha de uso (medidor e livro de custos); devolve o texto e o custo em dólares.
import Anthropic from "@anthropic-ai/sdk";
import { itemDaLinha } from "@/lib/llm/custo";
import { BETA_FALLBACK, linhaUso, MODELO_SONNET, parametrosDoPedido, temFallbackDoServidor } from "@/lib/llm/index";
import { registrarLinhaIa } from "@/lib/llm/medidor";

export interface RespostaClaude {
  texto: string;
  dolares: number;
  modelo: string;
}

export async function gerarComClaude(
  sistema: string,
  prompt: string,
  op: { modelo?: string; maxTokens?: number; esforco?: "low" | "medium" | "high"; rotulo?: string; prazoMs?: number; cacheSistema?: boolean } = {},
): Promise<RespostaClaude> {
  const chave = process.env.ANTHROPIC_API_KEY;
  if (!chave) throw new Error("Sem ANTHROPIC_API_KEY.");
  const modelo = op.modelo ?? MODELO_SONNET;
  // O fallback do servidor (parametrosDoPedido) só vale com o cabeçalho beta, como no motor.
  const cliente = new Anthropic({ apiKey: chave, timeout: op.prazoMs ?? 240_000, ...(temFallbackDoServidor(modelo) ? { defaultHeaders: { "anthropic-beta": BETA_FALLBACK } } : {}) });
  const t0 = Date.now();
  const params = parametrosDoPedido(modelo, { maxTokens: op.maxTokens ?? 16_000, esforco: op.esforco ?? "medium" }, sistema, prompt);
  // Muitas chamadas com o mesmo sistema (as fichas): cache do sistema mesmo abaixo dos 6 mil caracteres do motor.
  if (op.cacheSistema) params.system = [{ type: "text" as const, text: sistema, cache_control: { type: "ephemeral" as const } }];
  const msg = await cliente.messages.create(params as Anthropic.MessageCreateParamsNonStreaming);
  const pensou = msg.content.some((b) => b.type === "thinking" || b.type === "redacted_thinking");
  const linha = linhaUso(modelo, op.rotulo ?? "acervo", msg.usage, Date.now() - t0, pensou);
  registrarLinhaIa(linha);
  const dolares = itemDaLinha(linha)?.dolares ?? 0;
  const texto = msg.content.map((b) => (b.type === "text" ? b.text : "")).join("");
  if (!texto) throw Object.assign(new Error(`Claude sem texto (${msg.stop_reason})`), { dolares });
  return { texto, dolares, modelo };
}
