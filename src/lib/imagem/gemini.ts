import sharp from "sharp";
import { registrarLinhaIa } from "@/lib/llm/medidor";
import { ErroImagem, MAX_BYTES, MSG_MODERACAO, MSG_OCUPADO, type ImagemGerada } from "./openai";

// Reserva da capa: imagem pelo Gemini (generateContent com saída de imagem), só quando o gpt-image-2 falha (sem
// crédito, fora do ar, tempo esgotado) e só com IMAGEM_RESERVA=gemini. Fora do provedor do motor: nunca passa por
// LLM_PROVIDER. A chave vai no cabeçalho x-goog-api-key, nunca na URL.
// Modelo padrão: gemini-3.1-flash-image (Nano Banana 2). Preço oficial conferido em 01/10/2026
// (ai.google.dev/gemini-api/docs/pricing): US$ 0,50 por milhão de entrada e 60 por milhão de saída; a imagem 1K sai
// com 1.120 tokens (US$ 0,067). Toda imagem leva a marca d'água invisível SynthID. Sai em JPEG 1536x1024, o mesmo
// formato da OpenAI, porque o Satori não lê WebP e a capa usa a faixa de cima.

export const MODELO_GEMINI_IMAGEM = "gemini-3.1-flash-image";
const BASE = "https://generativelanguage.googleapis.com";

/** A reserva está ligada (IMAGEM_RESERVA=gemini e a chave)? Devolve o modelo e a chave, ou null. */
export function reservaGemini(env: Record<string, string | undefined> = process.env): { modelo: string; chave: string } | null {
  const chave = env.GEMINI_API_KEY?.trim();
  if ((env.IMAGEM_RESERVA ?? "").trim().toLowerCase() !== "gemini" || !chave) return null;
  return { modelo: env.GEMINI_IMAGE_MODEL?.trim() || MODELO_GEMINI_IMAGEM, chave };
}

/** A falha do gpt-image-2 que chama a reserva: ocupado, sem crédito, fora do ar ou sem resposta (503). Recusa de conteúdo, não. */
export function falhaQuePedeReserva(e: unknown): boolean {
  return e instanceof ErroImagem && e.status === 503;
}

const RECUSA = /SAFETY|PROHIBITED|BLOCKLIST|RECITATION|IMAGE_OTHER/i;

/** Gera a imagem pelo Gemini. Registra só modelo, tokens e tempo; nunca a chave nem o prompt. */
export async function gerarImagemGemini(
  prompt: string,
  op: {
    chave: string;
    modelo?: string;
    timeoutMs?: number;
    fetch?: typeof fetch;
    /** Rodada 14: imagens de referência (a lâmina do viral, só quando não mostra pessoa), antes do texto do pedido. */
    referencias?: Buffer[];
    /** Rodada 14: proporção pedida ("4:5", "3:2", "2:3"...) e o tamanho final do JPEG. Padrão: a faixa da capa. */
    aspecto?: string;
    tamanho?: { largura: number; altura: number };
  },
): Promise<ImagemGerada> {
  const modelo = op.modelo ?? MODELO_GEMINI_IMAGEM;
  const inicio = Date.now();
  let res: Response;
  try {
    res = await (op.fetch ?? fetch)(`${BASE}/v1beta/models/${modelo}:generateContent`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": op.chave },
      body: JSON.stringify({
        contents: [{
          role: "user",
          parts: [...(op.referencias ?? []).map((b) => ({ inlineData: { mimeType: "image/jpeg", data: b.toString("base64") } })), { text: prompt }],
        }],
        generationConfig: { responseModalities: ["IMAGE"], imageConfig: { aspectRatio: op.aspecto ?? "3:2", imageSize: "1K" } },
      }),
      signal: AbortSignal.timeout(op.timeoutMs ?? 100_000),
    });
  } catch (e) {
    console.error("[imagem] gemini sem resposta", modelo, (e as Error).name);
    throw new ErroImagem(MSG_OCUPADO, 503);
  }
  if (!res.ok) {
    console.error(`[imagem] gemini HTTP ${res.status} ${modelo} ${Date.now() - inicio}ms`);
    if (res.status === 400 && RECUSA.test(await res.text().catch(() => ""))) throw new ErroImagem(MSG_MODERACAO, 422);
    if (res.status === 429 || res.status >= 500) throw new ErroImagem(MSG_OCUPADO, 503);
    throw new ErroImagem("Não deu para criar a imagem agora. Tente de novo.", 502);
  }
  const data = (await res.json()) as {
    candidates?: { finishReason?: string; content?: { parts?: { inlineData?: { mimeType?: string; data?: string }; thought?: boolean }[] } }[];
    promptFeedback?: { blockReason?: string };
    usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number };
  };
  const c = data.candidates?.[0];
  const b64 = c?.content?.parts?.find((p) => !p.thought && p.inlineData?.data)?.inlineData?.data;
  if (!b64) {
    const motivo = `${data.promptFeedback?.blockReason ?? ""} ${c?.finishReason ?? ""}`;
    console.error(`[imagem] gemini sem imagem (${motivo.trim() || "?"}) ${modelo}`);
    if (RECUSA.test(motivo)) throw new ErroImagem(MSG_MODERACAO, 422);
    throw new ErroImagem("O gerador de imagens respondeu vazio. Tente de novo.", 502);
  }
  // 3:2 em 1K sai menor que a capa: amplia e recorta para 1536x1024, como a da OpenAI.
  const t = op.tamanho ?? { largura: 1536, altura: 1024 };
  let bytes: Buffer = await sharp(Buffer.from(b64, "base64")).resize(t.largura, t.altura, { fit: "cover" }).jpeg({ quality: 85, mozjpeg: true }).toBuffer();
  for (const q of [78, 68, 58]) {
    if (bytes.length <= MAX_BYTES) break;
    bytes = await sharp(bytes).jpeg({ quality: q, mozjpeg: true }).toBuffer();
  }
  const u = data.usageMetadata ?? {};
  // Raciocínio é cobrado como saída.
  const uso = { entrada: u.promptTokenCount ?? 0, saida: (u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0) };
  registrarLinhaIa(`[imagem] gemini ${modelo} 1K entrada=${uso.entrada} saida=${uso.saida} ${Date.now() - inicio}ms ${Math.round(bytes.length / 1024)}KB${op.referencias?.length ? ` ref=${op.referencias.length}` : ""}`);
  return { bytes, tipo: "image/jpeg", uso };
}
