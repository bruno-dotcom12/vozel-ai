// Rodada 15: a chamada ao Gemini Flash do acervo (texto das lâminas e ficha de escrita). Mesmo modelo e mesmo jeito do
// DNA do radar (src/lib/radar/dna.ts): GEMINI_MODEL_RADAR, raciocínio "low", resposta JSON, temperatura 0. Nunca pelo
// LLM_PROVIDER. A linha de uso vai para o medidor antes de olhar a resposta (resposta vazia também foi cobrada).
import { custoGemini, type TokensGemini } from "@/lib/llm/gemini-video";
import { registrarLinhaIa } from "@/lib/llm/medidor";
/** O mesmo do DNA do radar (src/lib/radar/dna.ts, MODELO_DNA_PADRAO). */
const MODELO_DNA_PADRAO = "gemini-3.8-flash";

export interface FonteGemini {
  chave: string;
  modelo: string;
}

export function fonteGeminiAcervo(env: Record<string, string | undefined> = process.env): FonteGemini | null {
  const chave = env.GEMINI_API_KEY?.trim();
  if (!chave) return null;
  return { chave, modelo: env.GEMINI_MODEL_RADAR?.trim() || MODELO_DNA_PADRAO };
}

export interface RespostaGemini {
  texto: string;
  dolares: number;
  tokens: TokensGemini;
  ms: number;
}

const BASE = "https://generativelanguage.googleapis.com";

/** generateContent com raciocínio "low" e resposta JSON. Imagens vão depois do pedido. */
export async function gerarJsonGemini(
  sistema: string,
  pedido: string,
  imagens: { mime: "image/jpeg" | "image/png" | "image/webp"; base64: string }[],
  op: FonteGemini & { fetch?: typeof fetch; prazoMs?: number; maxSaida?: number; rotulo?: string },
): Promise<RespostaGemini> {
  const t0 = Date.now();
  const res = await (op.fetch ?? fetch)(`${BASE}/v1beta/models/${op.modelo}:generateContent`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-goog-api-key": op.chave },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: sistema }] },
      contents: [{ role: "user", parts: [{ text: pedido }, ...imagens.map((im) => ({ inlineData: { mimeType: im.mime, data: im.base64 } }))] }],
      generationConfig: { responseMimeType: "application/json", temperature: 0, maxOutputTokens: op.maxSaida ?? 16_000, thinkingConfig: { thinkingLevel: "low" } },
    }),
    signal: AbortSignal.timeout(op.prazoMs ?? 180_000),
  });
  if (!res.ok) throw new Error(`Gemini HTTP ${res.status}`);
  const data = (await res.json()) as {
    candidates?: { finishReason?: string; content?: { parts?: { text?: string; thought?: boolean }[] } }[];
    usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number };
  };
  const u = data.usageMetadata ?? {};
  const tokens: TokensGemini = { entrada: u.promptTokenCount ?? 0, saida: (u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0) };
  const dolares = custoGemini(op.modelo, tokens);
  registrarLinhaIa(`[ia] ${op.rotulo ?? "acervo"} ${op.modelo} entrada=${tokens.entrada} saida=${tokens.saida} ${Date.now() - t0}ms`);
  const c = data.candidates?.[0];
  const texto = c?.content?.parts?.filter((p) => !p.thought).map((p) => p.text ?? "").join("") ?? "";
  if (!texto) throw Object.assign(new Error(`Gemini sem resposta (${c?.finishReason ?? "?"})`), { dolares });
  return { texto, dolares, tokens, ms: Date.now() - t0 };
}
