import { decisoesArteLigadas } from "./decisoes-arte";

/** Trecho literal, com bordas de palavra: a marca real, nunca uma substring de outro nome. */
export function marcaNoFecho(texto: string, nome: string): string | null {
  if (!decisoesArteLigadas() || !nome.trim()) return null;
  const escapado = nome.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+");
  return new RegExp(`(?<![\\p{L}\\p{N}])${escapado}(?![\\p{L}\\p{N}])`, "iu").exec(texto)?.[0] ?? null;
}
