// Rodada 14: onde o motor busca o DNA visual e a leitura do vídeo de um viral. Primeiro o banco (colunas dna_visual,
// video_lido e midia de nicho_analises, migração 202610030200); enquanto a migração não está aplicada, ou para um viral
// que o banco ainda não tem, o arquivo do repo data/radar/dna/indice.json (gerado por scripts/r14-dna.ts). Nunca lança:
// sem DNA, o motor segue pela `capa` da receita (como na R13).
import type { SupabaseClient } from "@supabase/supabase-js";
import indiceLocal from "../../../data/radar/dna/indice.json";
import { dnaRegistroSchema, dnaVisualSchema, midiaGuardadaSchema, videoLidoSchema, type DnaVisual, type MidiaGuardada, type VideoLido } from "./dna-contrato";

export interface DnaDoViral {
  dna: DnaVisual | null;
  video: VideoLido | null;
  midia: MidiaGuardada | null;
}

const local = indiceLocal as Record<string, unknown>;

/** O registro do arquivo do repo, validado; null se não há ou está fora do contrato. */
export function dnaLocal(id: string): DnaDoViral | null {
  const r = dnaRegistroSchema.safeParse(local[id]);
  return r.success ? { dna: r.data.dna, video: r.data.video, midia: r.data.midia } : null;
}

function daLinha(l: Record<string, unknown>): DnaDoViral {
  const dna = dnaVisualSchema.safeParse(l.dna_visual);
  const video = videoLidoSchema.safeParse(l.video_lido);
  const midia = midiaGuardadaSchema.safeParse(l.midia);
  return { dna: dna.success ? dna.data : null, video: video.success ? video.data : null, midia: midia.success ? midia.data : null };
}

/**
 * DNA de vários virais de uma vez. O banco ganha do arquivo campo a campo (o que o banco não tem, o arquivo completa).
 * `cliente` null (teste, sem Supabase): só o arquivo.
 */
export async function carregarDnas(ids: string[], cliente: SupabaseClient | null): Promise<Map<string, DnaDoViral>> {
  const out = new Map<string, DnaDoViral>();
  for (const id of ids) {
    const l = dnaLocal(id);
    if (l) out.set(id, l);
  }
  if (!cliente || !ids.length) return out;
  try {
    const { data, error } = await cliente.from("nicho_analises").select("post_id, dna_visual, video_lido, midia").in("post_id", ids);
    if (error || !data) return out; // coluna ainda não existe (migração pendente) ou banco fora: fica o arquivo
    for (const linha of data as Record<string, unknown>[]) {
      const id = String(linha.post_id);
      const b = daLinha(linha);
      const a = out.get(id);
      out.set(id, { dna: b.dna ?? a?.dna ?? null, video: b.video ?? a?.video ?? null, midia: b.midia ?? a?.midia ?? null });
    }
  } catch {
    /* banco fora: fica o arquivo */
  }
  return out;
}
