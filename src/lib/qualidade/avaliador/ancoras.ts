// Rodada 15C (Fase 2): as âncoras do avaliador (data/referencias-bruno/02-regua-do-avaliador.md, "Âncoras com a frase
// dele"). Os 8 pares contrastantes da constituição v0 (peças de setembro, com a nota e o motivo literal do Bruno) e as
// 24 referências de design de 05/10 (com a frase dele). Cada chamada usa um pedaço, girando; o bom aparece como A e
// como B na mesma proporção; nenhuma peça do teste congelado entra (as referências já saem do teste, e quem chama pode
// excluir mais). Dados: ancoras.json, gerado por scripts/r15c-ancoras.py.
import dados from "./ancoras.json";
import type { ImagemPeca } from "./tipos";

export interface LadoAncora {
  id: string;
  nota: number;
  nicho: string;
  texto: string;
  motivo: string;
}
export interface ParAncora {
  formato: string;
  bom: LadoAncora;
  ruim: LadoAncora;
}
export interface ReferenciaAncora {
  id: string;
  n: number;
  nicho: string;
  formato: string;
  usuario: string | null;
  frase: string;
  gosta_de: string[];
  motivos: string[];
}

export const ANCORAS = dados as { versao: string; pares: ParAncora[]; referencias: ReferenciaAncora[] };

export const PARES_POR_CHAMADA = 3;
export const REFERENCIAS_POR_CHAMADA = 2;

/** As âncoras da chamada `k`: pares e referências girando, e em que lado (A ou B) o bom do par aparece. */
export function ancorasDaRotacao(
  k: number,
  op: { excluir?: string[]; pares?: number; referencias?: number } = {},
): { pares: (ParAncora & { bomEm: "A" | "B" })[]; referencias: ReferenciaAncora[] } {
  const fora = new Set(op.excluir ?? []);
  const pares = ANCORAS.pares.filter((p) => !fora.has(p.bom.id) && !fora.has(p.ruim.id));
  const refs = ANCORAS.referencias.filter((r) => !fora.has(r.id));
  const np = Math.min(op.pares ?? PARES_POR_CHAMADA, pares.length);
  const nr = Math.min(op.referencias ?? REFERENCIAS_POR_CHAMADA, refs.length);
  return {
    pares: Array.from({ length: np }, (_, j) => ({ ...pares[(k * np + j) % pares.length], bomEm: (k + j) % 2 === 0 ? ("A" as const) : ("B" as const) })),
    referencias: Array.from({ length: nr }, (_, j) => refs[(k * nr + j) % refs.length]),
  };
}

type Bloco = { type: "text"; text: string } | { type: "image"; source: { type: "base64"; media_type: ImagemPeca["media_type"]; data: string } };

/**
 * O bloco de âncoras para a mensagem: os pares em texto (A e B, quem o Bruno preferiu e por quê, nas palavras dele) e
 * as referências de 05/10 com a frase dele e, quando quem chama tem, a capa delas.
 */
export function blocosDasAncoras(k: number, op: { excluir?: string[]; imagemDaReferencia?: (id: string) => ImagemPeca | null } = {}): Bloco[] {
  const a = ancorasDaRotacao(k, op);
  const blocos: Bloco[] = [];
  const pares = a.pares.map((p, i) => {
    const [A, B] = p.bomEm === "A" ? [p.bom, p.ruim] : [p.ruim, p.bom];
    const venceu = p.bomEm;
    return `### Exemplo ${i + 1} (${p.formato})\nA (nota ${A.nota} do Bruno):\n${A.texto}\n\nB (nota ${B.nota} do Bruno):\n${B.texto}\n\nO Bruno preferiu ${venceu}. Sobre o ${venceu}: «${p.bom.motivo}». Sobre o outro: «${p.ruim.motivo}».`;
  });
  blocos.push({ type: "text", text: `## Exemplos do gosto do Bruno (peças antigas, só para calibrar; não são as que você julga)\n\n${pares.join("\n\n")}` });
  for (const r of a.referencias) {
    const img = op.imagemDaReferencia?.(r.id) ?? null;
    const gosta = r.gosta_de.length ? ` O que ele marcou: ${r.gosta_de.join(", ")}.` : "";
    blocos.push({ type: "text", text: `### Referência que o Bruno marcou como bonita (${r.nicho}, ${r.formato}): «${r.frase}».${gosta}${img ? " A capa:" : ""}` });
    if (img) blocos.push({ type: "image", source: { type: "base64", media_type: img.media_type, data: img.data } });
  }
  return blocos;
}
