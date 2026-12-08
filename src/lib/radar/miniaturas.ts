// Links assinados das miniaturas do radar (bucket privado "radar", <nicho>/<post_id>.webp). A consulta das telas
// (Forja, consultas.ts) troca miniatura_caminho por estes links; o <img> mostra direto. Nunca URL pública.
import type { SupabaseClient } from "@supabase/supabase-js";
import { BUCKET_RADAR } from "./analise-contrato";
import { clienteRadar } from "./analise-banco";

/** Um dia: a tela pode ficar aberta e o link segue valendo; o arquivo é só a miniatura de um post público. */
export const SEGUNDOS_LINK_MINIATURA = 86_400;

const CAMINHO = /^[a-z-]+\/[A-Za-z0-9_-]{1,120}\.webp$/;

/**
 * { caminho: url assinada } para os caminhos válidos; caminho inválido, inexistente ou falha do Supabase fica de fora
 * (a tela desenha o gancho no lugar). Nunca lança.
 */
export async function urlsDasMiniaturas(
  caminhos: (string | null | undefined)[],
  op: { segundos?: number; cliente?: () => SupabaseClient } = {},
): Promise<Record<string, string>> {
  const validos = [...new Set(caminhos.filter((c): c is string => typeof c === "string" && CAMINHO.test(c)))].slice(0, 200);
  if (!validos.length) return {};
  try {
    const { data, error } = await (op.cliente ?? clienteRadar)().storage.from(BUCKET_RADAR).createSignedUrls(validos, op.segundos ?? SEGUNDOS_LINK_MINIATURA);
    if (error || !data) return {};
    const out: Record<string, string> = {};
    for (const d of data) if (d.path && d.signedUrl && !d.error) out[d.path] = d.signedUrl;
    return out;
  } catch {
    return {};
  }
}
