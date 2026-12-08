import { decisoesBrunoR20Ligada } from "@/lib/motor/decisoes-bruno";
import type { PostGerado } from "@/lib/types";
import type { Reprovacao } from "./portao";
import { textosDoPost } from "./fidelidade";

/** Etiquetas editoriais explícitas; não proíbe o vocabulário casual de outros assuntos. */
const ROTULO = /\b(?:(?:exemplo|caso|cen[aá]rio|hist[oó]ria|situa[cç][aã]o|personagem)\s+(?:(?:[ée]|s[aã]o)\s+)?(?:meramente\s+)?(?:ilustrativ[oa]|hipot[ée]tic[oa]|fict[ií]ci[oa])|(?:exemplo|caso)\s+(?:de\s+)?simula[cç][aã]o)\b|^\s*(?:ilustrativ[oa]|hipot[ée]tic[oa]|fict[ií]ci[oa])\s*[:.!]?\s*$/iu;

export function rotulosDeFontePublicadosR20(post: PostGerado): (Reprovacao & { laminas?: number[]; legenda?: boolean })[] {
 if (!decisoesBrunoR20Ligada()) return [];
 const achados = textosDoPost(post).filter(t => ROTULO.test(t.texto));
 if (!achados.length) return [];
 const laminas = [...new Set(achados.flatMap(t => {
  const m = t.onde.match(/^lâmina (\d+)(?: \(|$)/u);
  return m ? [Number(m[1]) - 1] : [];
 }))];
 return [{
  codigo: "rotulo-fonte-publicado",
  ...(laminas.length ? { laminas } : {}),
  ...(achados.some(t => t.onde.startsWith("legenda")) ? { legenda: true } : {}),
  corrigir: `${achados.map(t => `${t.campo ?? t.onde}: "${t.texto}"`).join("; ")}: não publique rótulos ilustrativo, hipotético ou fictício. Preserve a natureza nas fontes internas. Descarte a alegação sem fonte real ou reconstrua como conselho genérico sem personagem, ocorrência passada ou resultado atribuídos; nunca apague só o rótulo para fingir caso real. Confira novamente a fidelidade.`,
  aviso: "rótulo de exemplo no texto publicado precisa de revisão sem inventar caso real",
 }];
}
