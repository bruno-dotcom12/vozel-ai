// Imagens geradas vão para o bucket público "posts" do Supabase (supabase/schema.sql), pela API REST do Storage.
// fetch direto, com as mesmas chaves do store: fica simples de testar com fetch simulado.

export const BUCKET = "posts";

export interface Armazenamento {
  urlPublica(caminho: string): string;
  existe(caminho: string): Promise<boolean>;
  subir(caminho: string, bytes: Buffer, tipo: string): Promise<void>;
}

/** Armazenamento no Supabase, ou null quando faltam as chaves. */
export function armazenamentoSupabase(): Armazenamento | null {
  const base = (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "").replace(/\/+$/, "");
  const chave = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!base || !chave) return null;
  const caminhoUrl = (c: string) => c.split("/").map(encodeURIComponent).join("/");
  const urlPublica = (c: string) => `${base}/storage/v1/object/public/${BUCKET}/${caminhoUrl(c)}`;
  return {
    urlPublica,
    async existe(caminho) {
      try {
        const res = await fetch(urlPublica(caminho), { method: "HEAD", signal: AbortSignal.timeout(4000) });
        return res.ok;
      } catch {
        return false; // na dúvida, gera de novo
      }
    },
    async subir(caminho, bytes, tipo) {
      const res = await fetch(`${base}/storage/v1/object/${BUCKET}/${caminhoUrl(caminho)}`, {
        method: "POST",
        headers: {
          apikey: chave,
          authorization: `Bearer ${chave}`,
          "content-type": tipo,
          "cache-control": "31536000",
          "x-upsert": "true",
        },
        body: new Uint8Array(bytes),
        signal: AbortSignal.timeout(20_000),
      });
      if (!res.ok) throw new Error(`Storage HTTP ${res.status}`);
    },
  };
}

/** midia/<nicho>/<id>/<arquivo>: o arquivo sem ".." nem ponto no começo (nada de subir de pasta). */
export const CAMINHO_RADAR = /^midia\/[a-z0-9-]+\/\d+\/(?!\.)[\w-]+(?:\.[\w-]+)*$/;

/**
 * Rodada 14: lê uma lâmina de viral do bucket privado `radar` (midia/<nicho>/<id>/l<n>.webp) com a chave de serviço,
 * para ir como referência visual ao gerador. null sem chave, sem arquivo ou com falha (a imagem sai só com o DNA em texto).
 */
export async function lerDoRadar(caminho: string, f: typeof fetch = fetch): Promise<Buffer | null> {
  const base = (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "").replace(/\/+$/, "");
  const chave = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!base || !chave || !CAMINHO_RADAR.test(caminho)) return null;
  try {
    const res = await f(`${base}/storage/v1/object/radar/${caminho.split("/").map(encodeURIComponent).join("/")}`, {
      headers: { apikey: chave, authorization: `Bearer ${chave}` },
      signal: AbortSignal.timeout(10_000),
    });
    return res.ok ? Buffer.from(await res.arrayBuffer()) : null;
  } catch {
    return null;
  }
}
