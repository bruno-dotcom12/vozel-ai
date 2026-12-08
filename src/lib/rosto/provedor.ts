// Provedor das fotos novas do founder (Rodada 5): OpenAI gpt-image-2 pela edição com imagens de referência
// (POST /v1/images/edits, campo image[]), escolhido pela comparação com o Higgsfield. Provedor, modelo, qualidade e
// tamanho vêm do ambiente, para trocar sem código:
//   ROSTO_PROVEDOR (openai), ROSTO_MODELO (gpt-image-2.5-flare), ROSTO_QUALIDADE (medium), ROSTO_TAMANHO (1024x1536).
// Rodada 18 (decisão do Bruno, 07/10): o padrão passou do gpt-image-2 ao gpt-image-2.5-flare medium, que ganhou em realismo
// e empatou em parecença na banca cega, pela metade do preço e do tempo (docs/rodada-18/fotos-ultra.md).
// Custo real pelo `usage` da resposta, com o preço oficial por 1M tokens. O arquivo sai em JPEG.
// Rodada 17 (decisão do Bruno, 06/10): nenhum metadado de IA no arquivo (a foto criada, a arte baixada e a publicada). Fica só
// a marca interna da biblioteca (`gerada_ia`), que as travas usam, e o aviso ao founder no cartão do post. O mecanismo do
// metadado (IPTC DigitalSourceType trainedAlgorithmicMedia e descrição no EXIF, que as redes leem) continua aqui e liga com
// uma chave só: ROTULAR_ARQUIVO_COMO_IA. Atenção: com ela desligada, a rede não rotula sozinha; quem publica responde por
// marcar o conteúdo de IA quando a rede pede.
import { createHash } from "node:crypto";
import sharp from "sharp";
import { dHash } from "@/lib/midias/imagem";
import { registrarLinhaIa } from "@/lib/llm/medidor";

export interface ConfigRosto {
  provedor: "openai";
  modelo: string;
  qualidade: "low" | "medium" | "high";
  tamanho: string;
  /** Chamadas por minuto com imagem de entrada que a conta do provedor aceita (todas as contas do app somadas). */
  vagasPorMinuto: number;
  limiteHora: number;
  limiteMes: number;
}

const inteiro = (v: string | undefined, padrao: number, min: number, max: number) => {
  const n = Number.parseInt(v ?? "", 10);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : padrao;
};

export function configRosto(env: Record<string, string | undefined> = process.env): ConfigRosto {
  const q = (env.ROSTO_QUALIDADE ?? "").trim().toLowerCase();
  const tamanho = (env.ROSTO_TAMANHO ?? "").trim();
  return {
    provedor: "openai",
    modelo: (env.ROSTO_MODELO ?? "").trim() || "gpt-image-2.5-flare",
    qualidade: q === "low" || q === "high" ? q : "medium",
    tamanho: /^\d{3,4}x\d{3,4}$/.test(tamanho) ? tamanho : "1024x1536",
    vagasPorMinuto: inteiro(env.ROSTO_VAGAS_MINUTO, 5, 1, 50),
    limiteHora: inteiro(env.ROSTO_LIMITE_HORA, 8, 1, 100),
    limiteMes: inteiro(env.ROSTO_LIMITE_MES, 40, 1, 1000),
  };
}

/** Preço oficial por 1M tokens (developers.openai.com/api/docs/pricing, 29/09/2026). */
// Rodada 18: o gpt-image-2.5 (flare e sunburst, no ar desde 08/09/2026) cobra a mesma tabela por token do gpt-image-2.
export const PRECOS_ROSTO: Record<string, { texto: number; imagemEntrada: number; imagemSaida: number }> = {
  "gpt-image-2": { texto: 5, imagemEntrada: 8, imagemSaida: 30 },
  "gpt-image-2.5-flare": { texto: 5, imagemEntrada: 8, imagemSaida: 30 },
  "gpt-image-2.5-sunburst": { texto: 5, imagemEntrada: 8, imagemSaida: 30 },
};

export interface UsoImagem {
  input_tokens_details?: { text_tokens?: number; image_tokens?: number };
  output_tokens?: number;
}

/** Custo em US$ de uma chamada pelo usage. Modelo sem preço conhecido usa o do gpt-image-2 (e avisa no log). */
export function custoDoUso(modelo: string, u: UsoImagem | undefined): number {
  const p = PRECOS_ROSTO[modelo] ?? PRECOS_ROSTO["gpt-image-2"];
  const custo = ((u?.input_tokens_details?.text_tokens ?? 0) * p.texto + (u?.input_tokens_details?.image_tokens ?? 0) * p.imagemEntrada +
    (u?.output_tokens ?? 0) * p.imagemSaida) / 1e6;
  return Math.round(custo * 10_000) / 10_000;
}

export class ErroRosto extends Error {
  constructor(public codigo: "sem_chave" | "limite_provedor" | "recusada_provedor" | "falhou", mensagem: string) {
    super(mensagem);
  }
}

const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

export interface ResultadoGeracao {
  bytes: Buffer;
  custo_usd: number;
  segundos: number;
}

/**
 * Gera uma foto a partir das referências (JPEG). 429 do provedor: até 3 novas tentativas, esperando 20 s, 40 s e 60 s.
 * Recusa de moderação vira "recusada_provedor" (sem nova tentativa).
 */
export async function gerarComReferencias(
  entrada: { prompt: string; referencias: Buffer[] },
  cfg: ConfigRosto,
  op: { chave?: string | null; fetch?: typeof fetch; esperar?: (ms: number) => Promise<void> } = {},
): Promise<ResultadoGeracao> {
  const chave = op.chave === undefined ? process.env.OPENAI_API_KEY : op.chave;
  if (!chave) throw new ErroRosto("sem_chave", "A criação de fotos com IA não está ligada neste servidor.");
  const f = op.fetch ?? fetch;
  const pausa = op.esperar ?? esperar;
  const inicio = Date.now();
  for (let tentativa = 0; ; tentativa++) {
    const form = new FormData();
    form.append("model", cfg.modelo);
    form.append("prompt", entrada.prompt);
    entrada.referencias.forEach((b, i) => form.append("image[]", new File([new Uint8Array(b)], `referencia-${i + 1}.jpg`, { type: "image/jpeg" })));
    form.append("size", cfg.tamanho);
    form.append("quality", cfg.qualidade);
    form.append("output_format", "jpeg");
    form.append("n", "1");
    let res: Response;
    try {
      res = await f("https://api.openai.com/v1/images/edits", { method: "POST", headers: { authorization: `Bearer ${chave}` }, body: form, signal: AbortSignal.timeout(240_000) });
    } catch (e) {
      if (tentativa < 1) continue;
      throw new ErroRosto("falhou", `rede: ${e instanceof Error ? e.name : "erro"}`);
    }
    const j = (await res.json().catch(() => ({}))) as { data?: { b64_json?: string }[]; usage?: UsoImagem; error?: { code?: string; message?: string } };
    if (res.status === 429 && tentativa < 3) {
      console.info(`[rosto] ${cfg.modelo} limite do provedor (429), nova tentativa em ${20 * (tentativa + 1)}s`);
      await pausa(20_000 * (tentativa + 1));
      continue;
    }
    if (res.status >= 500 && tentativa < 1) {
      await pausa(5_000);
      continue;
    }
    if (!res.ok || !j.data?.[0]?.b64_json) {
      const moderacao = res.status === 400 && /moderation|safety|policy/i.test(`${j.error?.code ?? ""} ${j.error?.message ?? ""}`);
      console.error(`[rosto] ${cfg.modelo} falhou HTTP ${res.status}${j.error?.code ? ` ${j.error.code}` : ""} ${Date.now() - inicio}ms`);
      if (res.status === 429) throw new ErroRosto("limite_provedor", "O provedor de imagens está no limite agora.");
      throw new ErroRosto(moderacao ? "recusada_provedor" : "falhou", `HTTP ${res.status}`);
    }
    const custo = custoDoUso(cfg.modelo, j.usage);
    const segundos = Math.round((Date.now() - inicio) / 100) / 10;
    registrarLinhaIa(`[ia] rosto ${cfg.modelo} ${cfg.qualidade} ${cfg.tamanho} entrada_img=${j.usage?.input_tokens_details?.image_tokens ?? 0} saida=${j.usage?.output_tokens ?? 0} usd=${custo} ${Math.round(segundos * 1000)}ms`);
    return { bytes: Buffer.from(j.data[0].b64_json, "base64"), custo_usd: custo, segundos };
  }
}

/** Rodada 17: o arquivo não leva metadado de IA (decisão do Bruno). Mude para true para voltar a rotular. */
export const ROTULAR_ARQUIVO_COMO_IA = false;

/** XMP com o tipo de origem digital do IPTC: imagem criada por algoritmo treinado (o rótulo "Criada com IA"). */
const XMP_IA = `<?xpacket begin="" id="W5M0MpCehiHzreSzNTczkc9d"?><x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" xmlns:Iptc4xmpExt="http://iptc.org/std/Iptc4xmpExt/2008-02-29/" xmlns:dc="http://purl.org/dc/elements/1.1/"><Iptc4xmpExt:DigitalSourceType>http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia</Iptc4xmpExt:DigitalSourceType><dc:description><rdf:Alt><rdf:li xml:lang="x-default">Criada com IA a partir de fotos da própria pessoa (vozel.ai)</rdf:li></rdf:Alt></dc:description></rdf:Description></rdf:RDF></x:xmpmeta><?xpacket end="w"?>`;

/**
 * Arte baixada (PNG) que usa uma foto criada com IA: com ROTULAR_ARQUIVO_COMO_IA, leva o XMP de imagem criada por IA, para o
 * rótulo das redes. Desligada (o padrão, decisão do Bruno), devolve o PNG como veio. Falha ao gravar também devolve o PNG
 * como veio (a arte não pode deixar de sair).
 */
export async function pngComMetadadoIA(png: Buffer | ArrayBuffer, rotular: boolean = ROTULAR_ARQUIVO_COMO_IA): Promise<Buffer> {
  const entrada = Buffer.isBuffer(png) ? png : Buffer.from(png);
  if (!rotular) return entrada;
  try {
    return await sharp(entrada).png().withXmp(XMP_IA).toBuffer();
  } catch {
    return entrada;
  }
}

/** JPEG final da foto criada, mais as medidas, o sha256 e o dHash; com ROTULAR_ARQUIVO_COMO_IA, leva o metadado de IA. */
export async function jpegComMetadadoIA(bytes: Buffer, rotular: boolean = ROTULAR_ARQUIVO_COMO_IA): Promise<{ bytes: Buffer; largura: number; altura: number; sha256: string; dhash: string }> {
  const base = sharp(bytes).jpeg({ quality: 90, mozjpeg: true });
  const { data, info } = await (rotular ? base.withExif({ IFD0: { ImageDescription: "Criada com IA (vozel.ai)", Software: "vozel.ai" } }).withXmp(XMP_IA) : base).toBuffer({ resolveWithObject: true });
  return { bytes: data, largura: info.width, altura: info.height, sha256: createHash("sha256").update(data).digest("hex"), dhash: await dHash(data) };
}
