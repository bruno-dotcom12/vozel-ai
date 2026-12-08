// Os dois braços do teste Gemini x Claude (Rodada 7, 5b), com o mesmo pedido (pedido.ts) e a mesma conta de custo.
// Gemini: envia o vídeo pela File API (envio retomável), espera ficar ACTIVE, pede a análise e apaga o arquivo. A
// chave vai no cabeçalho x-goog-api-key, nunca na URL (não aparece em log). Claude: capa e quadros como imagens,
// cada uma precedida do seu tempo. Preços por milhão de tokens: confira na página de preço antes de rodar.
import Anthropic from "@anthropic-ai/sdk";
import type { ContentBlockParam } from "@anthropic-ai/sdk/resources/messages";
import { extrairJson } from "@/lib/engine/schema";
import { gerarComVideoGemini, PRECOS_GEMINI, type ArquivoGemini, type OpGeminiVideo } from "@/lib/llm/gemini-video";
import { analiseReelSchema, SISTEMA_ANALISE_REEL, type AnaliseReel } from "./pedido";

export interface ResultadoBraco {
  resposta: AnaliseReel;
  modelo: string;
  tokens: { entrada: number; saida: number; entrada_video?: number; entrada_audio?: number };
  dolares: number;
  ms: number;
}

/** US$ por milhão de tokens (conferido em 30/09/2026 em ai.google.dev/gemini-api/docs/pricing e na tabela do custo.ts). */
export const PRECOS: { re: RegExp; entrada: number; entrada_audio?: number; saida: number }[] = [
  ...PRECOS_GEMINI,
  { re: /^claude-haiku-4-5/, entrada: 1, saida: 5 },
  { re: /^claude-sonnet-5/, entrada: 2, saida: 10 },
  { re: /^claude-opus-5/, entrada: 5, saida: 25 },
];

export function custoEmDolares(modelo: string, t: ResultadoBraco["tokens"]): number {
  const p = PRECOS.find((x) => x.re.test(modelo));
  if (!p) throw new Error(`Sem preço para ${modelo}: acrescente em PRECOS antes de rodar.`);
  const audio = t.entrada_audio ?? 0;
  const resto = t.entrada - audio;
  return (resto * p.entrada + audio * (p.entrada_audio ?? p.entrada) + t.saida * p.saida) / 1e6;
}

function lerResposta(txt: string): AnaliseReel {
  const j = extrairJson(txt);
  // O Gemini Pro às vezes embrulha o objeto num array ([{...}]).
  return analiseReelSchema.parse(Array.isArray(j) && j.length === 1 ? j[0] : j);
}

// ---------- Gemini (vídeo inteiro, imagem e áudio): o cliente de src/lib/llm/gemini-video.ts ----------

export { apagarVideoGemini, enviarVideoGemini } from "@/lib/llm/gemini-video";
export type OpGemini = OpGeminiVideo;

export async function analisarComGemini(arquivo: ArquivoGemini, mime: string, pedido: string, op: OpGemini): Promise<ResultadoBraco> {
  const r = await gerarComVideoGemini(arquivo, mime, SISTEMA_ANALISE_REEL, pedido, op);
  return { resposta: lerResposta(r.texto), modelo: r.modelo, tokens: r.tokens, dolares: r.dolares, ms: r.ms };
}

// ---------- Claude (capa + quadros, sem áudio) ----------

export interface ImagemRotulada {
  rotulo: string;
  jpeg: Buffer;
}

export function blocosDoReel(pedido: string, imagens: ImagemRotulada[]): ContentBlockParam[] {
  return [
    { type: "text", text: pedido },
    ...imagens.flatMap((im): ContentBlockParam[] => [
      { type: "text", text: im.rotulo },
      { type: "image", source: { type: "base64", media_type: "image/jpeg", data: im.jpeg.toString("base64") } },
    ]),
  ];
}

export async function analisarComClaude(pedido: string, imagens: ImagemRotulada[], op: { chave: string; modelo: string; cliente?: Anthropic }): Promise<ResultadoBraco> {
  const t0 = Date.now();
  const cliente = op.cliente ?? new Anthropic({ apiKey: op.chave, maxRetries: 1 });
  const novo = /-5-5\b/.test(op.modelo);
  const msg = await cliente.messages.create(
    {
      model: op.modelo,
      max_tokens: 4000,
      system: SISTEMA_ANALISE_REEL,
      messages: [{ role: "user", content: blocosDoReel(pedido, imagens) }],
      // Temperatura 0 como a análise do radar; os modelos 5.5 vão sem ela, como no resto do app.
      ...(novo ? {} : { temperature: 0 }),
    },
    { timeout: 180_000 },
  );
  const txt = msg.content.map((b) => (b.type === "text" ? b.text : "")).join("");
  if (!txt) throw new Error(`Claude sem resposta (${msg.stop_reason})`);
  const u = msg.usage;
  const tokens = { entrada: u.input_tokens + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0), saida: u.output_tokens };
  return { resposta: lerResposta(txt), modelo: op.modelo, tokens, dolares: custoEmDolares(op.modelo, tokens), ms: Date.now() - t0 };
}
