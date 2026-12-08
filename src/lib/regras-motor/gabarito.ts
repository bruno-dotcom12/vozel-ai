// Rodada 17 (Prisma): o gabarito das notas do Bruno como a validação o usa (o arquivo é do Ocre:
// data/referencias-bruno/gabarito-notas.json, formato em docs/rodada-17/proposta-gabarito-ocre.md).
import { readFileSync, statSync } from "node:fs";
import path from "node:path";
import type { Balde } from "./contrato";

export interface NotaDoGabarito {
  id: string;
  post_id: string;
  nicho: string;
  /** Como em lib/types (imagem vira "imagem-unica"), ou "roteiro". */
  formato: string;
  balde: Balde;
  parte: "treino" | "teste";
  /** "instagram": post real que viralizou, texto de gente; "motor": peça gerada. */
  origem_post: "instagram" | "motor";
  /** Balde que o Bruno marcou ou aprovou (só o ouro entra na conta de acertos). */
  ouro: boolean;
  /** O post como o Bruno leu, na ordem de leitura, pronto para a pergunta do avaliador. */
  texto: string;
  /** Faz parte do teste ouro com postaria e jogaria em número igual. */
  teste_equilibrado: boolean;
}

const GOLD = new Set(["marcado", "marcado-escala-antiga", "tabela-aprovada"]);

const BALDE_DO_TEXTO: Record<string, Balde> = { postaria: "postaria", editaria: "editaria", jogaria: "jogaria", "jogaria fora": "jogaria" };

const texto = (v: unknown) => (typeof v === "string" ? v : "");

/**
 * As notas do arquivo do gabarito (o objeto inteiro ou só a lista `notas`) como a validação as usa. Tolerante: nota sem
 * texto do post, sem parte ou com balde que não é dos três é pulada; nunca lança.
 */
export function lerGabarito(bruto: unknown): NotaDoGabarito[] {
  const lista = Array.isArray(bruto) ? bruto : (bruto as { notas?: unknown } | null)?.notas;
  if (!Array.isArray(lista)) return [];
  const saida: NotaDoGabarito[] = [];
  for (const n of lista as Record<string, unknown>[]) {
    if (!n || typeof n !== "object") continue;
    const balde = BALDE_DO_TEXTO[texto(n.balde).trim().toLowerCase()];
    const post = texto((n.post as { texto?: unknown } | undefined)?.texto).trim();
    const parte = n.parte === "teste" ? "teste" : n.parte === "treino" ? "treino" : null;
    const id = texto(n.id);
    if (!balde || !post || !parte || !id) continue;
    const formato = texto(n.formato);
    saida.push({
      id,
      post_id: texto(n.post_id) || id,
      nicho: texto(n.nicho),
      formato: formato === "imagem" ? "imagem-unica" : formato,
      balde,
      parte,
      origem_post: n.origem_post === "instagram" ? "instagram" : "motor",
      ouro: GOLD.has(texto(n.rotulo_origem)),
      texto: post,
      teste_equilibrado: n.teste_equilibrado === true,
    });
  }
  return saida;
}

export const ARQUIVO_DO_GABARITO = "data/referencias-bruno/gabarito-notas.json";

const lidos = new Map<string, { mtime: number; notas: NotaDoGabarito[] }>();

/** O gabarito do arquivo (relativo à pasta atual), ou null se ele não existe ou não abre. Relê só se o arquivo mudou. */
export function carregarGabarito(arquivo: string = ARQUIVO_DO_GABARITO): NotaDoGabarito[] | null {
  try {
    const caminho = path.resolve(arquivo);
    const mtime = statSync(caminho).mtimeMs;
    const guardado = lidos.get(caminho);
    if (guardado && guardado.mtime === mtime) return guardado.notas;
    const notas = lerGabarito(JSON.parse(readFileSync(caminho, "utf8")));
    lidos.set(caminho, { mtime, notas });
    return notas;
  } catch {
    return null;
  }
}
