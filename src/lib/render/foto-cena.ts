import { decisoesBrunoR20Ligada } from "@/lib/motor/decisoes-bruno";
/** A foto ajuda quando o escritor indicou uma cena ou o founder escolheu uma foto.
 * A descrição indica a intenção; as travas de pessoas/prova da direção continuam obrigatórias. */
export function fotoAjudaNaCena(slide: unknown): boolean {
  const s = slide as { cena?: unknown; visual?: { tipo?: string } } | undefined;
  return s?.visual?.tipo === "foto" || (typeof s?.cena === "string" && s.cena.trim().length >= 40);
}

/** A escolha foto_atras só permite repetir capa quando não existe outra cena solicitada.
 * Sem a foto da cena, mantém texto; nunca substitui silenciosamente por outra cena. */
export function fotoDoFecho(slide: unknown, fotos: { capa: string | null; propria: string | null }): { src: string; iFoto: "capa" | "propria" } | null {
  if (!decisoesBrunoR20Ligada()) return fotos.capa ? { src: fotos.capa, iFoto: "capa" } : null;
  if (fotos.propria) return { src: fotos.propria, iFoto: "propria" };
  if (fotoAjudaNaCena(slide)) return null;
  return fotos.capa ? { src: fotos.capa, iFoto: "capa" } : null;
}
