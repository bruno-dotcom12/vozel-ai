// Gemini assistindo a um vídeo (imagem e áudio): usado só na análise dos Reels do radar (decisão do Bruno de 30/09,
// depois do teste Gemini x Claude, docs/pesquisa/teste-gemini-x-claude.md). Fora do provedor do motor: NUNCA passa
// por LLM_PROVIDER nem por provedorConfigurado. O vídeo sobe pela File API (envio retomável), a análise lê o arquivo e
// ele é apagado no fim. A chave vai no cabeçalho x-goog-api-key, nunca na URL (não aparece em log).
// Preços por milhão de tokens (ai.google.dev/gemini-api/docs/pricing, conferido em 30/09/2026; áudio no mesmo preço).
import { registrarLinhaIa } from "./medidor";

export const PRECOS_GEMINI: { re: RegExp; entrada: number; saida: number }[] = [
  // Promocional até 31/12/2026; a partir de 01/01/2027, 1,50 / 7,50.
  { re: /^gemini-3\.[678]-flash/, entrada: 0.75, saida: 3.75 },
  { re: /^gemini-3\.5-flash-lite/, entrada: 0.3, saida: 2.5 },
  { re: /^gemini-3\.5-flash/, entrada: 1.5, saida: 9 },
  { re: /^gemini-3\.1-pro/, entrada: 2, saida: 12 },
  { re: /^gemini-2\.5-pro/, entrada: 1.25, saida: 10 },
  { re: /^gemini-2\.5-flash/, entrada: 0.3, saida: 2.5 },
];

export interface TokensGemini {
  entrada: number;
  saida: number;
  entrada_video?: number;
  entrada_audio?: number;
}

/** US$ de uma chamada. Modelo sem preço na tabela: erro (não roda às cegas). */
export function custoGemini(modelo: string, t: TokensGemini): number {
  const p = PRECOS_GEMINI.find((x) => x.re.test(modelo));
  if (!p) throw new Error(`Sem preço para ${modelo}: acrescente em PRECOS_GEMINI antes de usar.`);
  return (t.entrada * p.entrada + t.saida * p.saida) / 1e6;
}

const BASE = "https://generativelanguage.googleapis.com";

export interface OpGeminiVideo {
  chave: string;
  modelo: string;
  /** Quadros por segundo que o Gemini amostra (padrão dele: 1). */
  fps?: number;
  resolucao?: "MEDIA_RESOLUTION_LOW" | "MEDIA_RESOLUTION_MEDIUM" | "MEDIA_RESOLUTION_HIGH";
  fetch?: typeof fetch;
  /** Quanto esperar o vídeo ficar ACTIVE depois do envio. */
  esperaMs?: number;
  /** Prazo da análise. */
  prazoMs?: number;
  /** Rodada 18: raciocínio "low" (thinkingLevel): em tarefa de classificação, ~8 s em vez de ~15 s e um terço do custo, com o mesmo acerto (memória gemini-raciocinio-low). Sem isto, o padrão do modelo (o radar segue como era). */
  raciocinio?: "low";
}

export interface ArquivoGemini {
  name: string;
  uri: string;
  state?: string;
}

export async function enviarVideoGemini(bytes: Buffer | Uint8Array, mime: string, nome: string, op: Pick<OpGeminiVideo, "chave"> & Partial<OpGeminiVideo>): Promise<ArquivoGemini> {
  const f = op.fetch ?? fetch;
  const inicio = await f(`${BASE}/upload/v1beta/files`, {
    method: "POST",
    headers: {
      "x-goog-api-key": op.chave,
      "X-Goog-Upload-Protocol": "resumable",
      "X-Goog-Upload-Command": "start",
      "X-Goog-Upload-Header-Content-Length": String(bytes.length),
      "X-Goog-Upload-Header-Content-Type": mime,
      "content-type": "application/json",
    },
    body: JSON.stringify({ file: { display_name: nome.slice(0, 120) } }),
  });
  const url = inicio.headers.get("x-goog-upload-url");
  if (!inicio.ok || !url) throw new Error(`Gemini: envio não começou (HTTP ${inicio.status})`);
  const fim = await f(url, {
    method: "POST",
    headers: { "Content-Length": String(bytes.length), "X-Goog-Upload-Offset": "0", "X-Goog-Upload-Command": "upload, finalize" },
    body: new Uint8Array(bytes),
  });
  if (!fim.ok) throw new Error(`Gemini: envio falhou (HTTP ${fim.status})`);
  let arquivo = ((await fim.json()) as { file: ArquivoGemini }).file;
  const limite = Date.now() + (op.esperaMs ?? 180_000);
  while (arquivo.state === "PROCESSING") {
    if (Date.now() > limite) throw new Error("Gemini: vídeo não ficou pronto a tempo");
    await new Promise((r) => setTimeout(r, 2000));
    const r = await f(`${BASE}/v1beta/${arquivo.name}`, { headers: { "x-goog-api-key": op.chave } });
    if (!r.ok) throw new Error(`Gemini: consulta do vídeo falhou (HTTP ${r.status})`);
    arquivo = (await r.json()) as ArquivoGemini;
  }
  if (arquivo.state && arquivo.state !== "ACTIVE") throw new Error(`Gemini: vídeo em estado ${arquivo.state}`);
  return arquivo;
}

/** Apaga o vídeo do Gemini (a File API guarda por 48 h). Nunca lança. */
export async function apagarVideoGemini(nome: string, op: Pick<OpGeminiVideo, "chave" | "fetch">): Promise<void> {
  await (op.fetch ?? fetch)(`${BASE}/v1beta/${nome}`, { method: "DELETE", headers: { "x-goog-api-key": op.chave } }).catch(() => undefined);
}

export interface RespostaGeminiVideo {
  texto: string;
  modelo: string;
  tokens: TokensGemini;
  dolares: number;
  ms: number;
}

/**
 * Pede ao Gemini uma resposta JSON sobre o vídeo já enviado, com imagens opcionais (a capa do Reels) antes do texto.
 * Temperatura 0 (é classificação).
 */
export async function gerarComVideoGemini(
  arquivo: ArquivoGemini,
  mime: string,
  sistema: string,
  pedido: string,
  op: OpGeminiVideo & { imagens?: { mime: "image/jpeg" | "image/png"; base64: string }[] },
): Promise<RespostaGeminiVideo> {
  const t0 = Date.now();
  const f = op.fetch ?? fetch;
  const res = await f(`${BASE}/v1beta/models/${op.modelo}:generateContent`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-goog-api-key": op.chave },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: sistema }] },
      contents: [{
        role: "user",
        parts: [
          { fileData: { mimeType: mime, fileUri: arquivo.uri }, ...(op.fps ? { videoMetadata: { fps: op.fps } } : {}) },
          ...(op.imagens ?? []).map((im) => ({ inlineData: { mimeType: im.mime, data: im.base64 } })),
          { text: pedido },
        ],
      }],
      generationConfig: { responseMimeType: "application/json", temperature: 0, maxOutputTokens: 8000, ...(op.resolucao ? { mediaResolution: op.resolucao } : {}), ...(op.raciocinio ? { thinkingConfig: { thinkingLevel: op.raciocinio } } : {}) },
    }),
    signal: AbortSignal.timeout(op.prazoMs ?? 300_000),
  });
  if (!res.ok) throw new Error(`Gemini HTTP ${res.status}`);
  const data = (await res.json()) as {
    candidates?: { finishReason?: string; content?: { parts?: { text?: string; thought?: boolean }[] } }[];
    usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number; promptTokensDetails?: { modality?: string; tokenCount?: number }[] };
  };
  const c = data.candidates?.[0];
  const texto = c?.content?.parts?.filter((p) => !p.thought).map((p) => p.text ?? "").join("") ?? "";
  if (!texto) throw new Error(`Gemini sem resposta (${c?.finishReason ?? "?"})`);
  const u = data.usageMetadata ?? {};
  const mod = (m: string) => u.promptTokensDetails?.find((d) => d.modality === m)?.tokenCount ?? 0;
  const tokens: TokensGemini = {
    entrada: u.promptTokenCount ?? 0,
    // Raciocínio é cobrado como saída.
    saida: (u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0),
    entrada_video: mod("VIDEO"),
    entrada_audio: mod("AUDIO"),
  };
  const dolares = custoGemini(op.modelo, tokens);
  // Linha de uso no mesmo formato do Claude (custo.ts sabe o preço do Gemini).
  registrarLinhaIa(`[ia] video ${op.modelo} entrada=${tokens.entrada} saida=${tokens.saida} ${Date.now() - t0}ms`);
  return { texto, modelo: op.modelo, tokens, dolares, ms: Date.now() - t0 };
}

/**
 * Pede ao Gemini uma resposta JSON sobre imagens (os carrosséis e posts de imagem do radar, Rodada 9, depois do teste
 * docs/pesquisa/teste-carrossel-radar.md). A mesma ordem do teste: o pedido e depois as imagens. Temperatura 0 (é
 * classificação). Fora do provedor do motor, como o vídeo.
 */
export async function gerarComImagensGemini(
  sistema: string,
  pedido: string,
  imagens: { mime: "image/jpeg" | "image/png"; base64: string }[],
  op: Pick<OpGeminiVideo, "chave" | "modelo" | "fetch" | "prazoMs">,
): Promise<RespostaGeminiVideo> {
  const t0 = Date.now();
  const f = op.fetch ?? fetch;
  const res = await f(`${BASE}/v1beta/models/${op.modelo}:generateContent`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-goog-api-key": op.chave },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: sistema }] },
      contents: [{ role: "user", parts: [{ text: pedido }, ...imagens.map((im) => ({ inlineData: { mimeType: im.mime, data: im.base64 } }))] }],
      generationConfig: { responseMimeType: "application/json", temperature: 0, maxOutputTokens: 6000 },
    }),
    signal: AbortSignal.timeout(op.prazoMs ?? 90_000),
  });
  if (!res.ok) throw new Error(`Gemini HTTP ${res.status}`);
  const data = (await res.json()) as {
    candidates?: { finishReason?: string; content?: { parts?: { text?: string; thought?: boolean }[] } }[];
    usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number };
  };
  const c = data.candidates?.[0];
  const texto = c?.content?.parts?.filter((p) => !p.thought).map((p) => p.text ?? "").join("") ?? "";
  if (!texto) throw new Error(`Gemini sem resposta (${c?.finishReason ?? "?"})`);
  const u = data.usageMetadata ?? {};
  const tokens: TokensGemini = { entrada: u.promptTokenCount ?? 0, saida: (u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0) };
  const dolares = custoGemini(op.modelo, tokens);
  registrarLinhaIa(`[ia] anexos ${op.modelo} entrada=${tokens.entrada} saida=${tokens.saida} ${Date.now() - t0}ms`);
  return { texto, modelo: op.modelo, tokens, dolares, ms: Date.now() - t0 };
}
