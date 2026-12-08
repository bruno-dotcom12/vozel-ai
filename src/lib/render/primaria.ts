import { bestTextOn, contrastRatio, mix } from "@/lib/color";

/** Opt-in local/servidor; o padrão preserva exatamente a arte anterior. */
export const primariaNaArte = () => process.env.PRIMARIA_NA_ARTE === "1";

/** Mantém a primária exata: falta de contraste não cria uma nova cor de marca. */
export function primariaLegivel(primaria: string, fundo: string, reserva: string): string {
  return contrastRatio(primaria, fundo) >= 4.5 ? primaria : reserva;
}

/** Faixa derivada da primária, legível tanto com o título como com o corpo. */
export function faixaDaPrimaria(primaria: string, textos: string[]): string {
  if (textos.every(t => contrastRatio(t, primaria) >= 4.5)) return primaria;
  const rumo = bestTextOn(textos[0], ["#ffffff", "#000000"]);
  let faixa = primaria;
  for (let i = 0; i < 20 && !textos.every(t => contrastRatio(t, faixa) >= 4.5); i++) faixa = mix(faixa, rumo, 0.2);
  return faixa;
}
