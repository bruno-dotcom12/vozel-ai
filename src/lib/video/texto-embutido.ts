// Rodada 22, auditoria da banca 14 (a Prisma achou "dois ganchos sobrepostos" e "eco de legenda" no vídeo inédito do radar): vídeo que já chega com legenda ou título QUEIMADOS na imagem não pode
// receber uma segunda legenda ou um segundo gancho por cima. A visão (Haiku) olha 6 quadros; o código decide: legenda de fala em 2 ou mais dos 6 quadros (a legenda só aparece enquanto há fala) = o vídeo já tem legenda (a nossa sai); título em um dos
// 2 primeiros quadros = o vídeo já tem gancho (o nosso sai). Vale para qualquer vídeo, sem regra por caso. Puro (a visão entra por quem chama).
import { extrairJson } from "@/lib/engine/schema";

export interface LeituraDoQuadro { legenda_de_fala: boolean; titulo_ou_gancho: boolean; onde: string; /** Faixa vertical (0 a 100% da altura) onde a legenda queimada aparece. */ faixa?: { y0: number; y1: number } }
export const PROMPT_TEXTO_EMBUTIDO = `Este é um quadro de um vídeo vertical. Há TEXTO ESCRITO NA IMAGEM (queimado no vídeo, não é texto do mundo como uma placa)?
- "legenda_de_fala": palavras da fala escritas sobre o vídeo, como legendas de Reels.
- "titulo_ou_gancho": uma frase ou título grande e fixo sobre o vídeo (gancho do criador).
Se houver legenda de fala, diga também a faixa vertical que ela ocupa, em % da altura do quadro (0 = topo, 100 = base).
Responda só com JSON: {"legenda_de_fala":true|false,"titulo_ou_gancho":true|false,"onde":"alto|meio|baixo|varios|nenhum","faixa_legenda":{"y0":0,"y1":0}}`;

export function lerQuadro(resposta: string): LeituraDoQuadro {
  try {
    const r = extrairJson(resposta) as { legenda_de_fala?: unknown; titulo_ou_gancho?: unknown; onde?: unknown; faixa_legenda?: { y0?: unknown; y1?: unknown } };
    const y0 = Number(r?.faixa_legenda?.y0), y1 = Number(r?.faixa_legenda?.y1);
    const faixa = r?.legenda_de_fala === true && Number.isFinite(y0) && Number.isFinite(y1) && y1 > y0 && y0 >= 0 && y1 <= 100 ? { y0, y1 } : undefined;
    return { legenda_de_fala: r?.legenda_de_fala === true, titulo_ou_gancho: r?.titulo_ou_gancho === true, onde: typeof r?.onde === "string" ? r.onde.slice(0, 12) : "nenhum", ...(faixa ? { faixa } : {}) };
  } catch {
    return { legenda_de_fala: false, titulo_ou_gancho: false, onde: "nenhum" };
  }
}

export interface TextoEmbutido { legenda_embutida: boolean; titulo_embutido: boolean; quadros: LeituraDoQuadro[]; /** A faixa (união dos quadros, +3% de folga) a borrar no vídeo de origem para a nossa legenda não ecoar com a dele. */ faixa_a_borrar?: { y0: number; y1: number } }

/** Os quadros vêm em ordem do tempo; os 2 primeiros são os do gancho (até ~2 s). */
export function decidirTextoEmbutido(quadros: readonly LeituraDoQuadro[]): TextoEmbutido {
  const legendas = quadros.filter((q) => q.legenda_de_fala).length;
  // só conta como "o vídeo já tem gancho" o título que fica no ALTO (onde o nosso entraria); título no meio do quadro (o nome do programa sobre o corpo) não impede o nosso gancho no alto
  const titulo = quadros.slice(0, 2).some((q) => q.titulo_ou_gancho && (q.onde === "alto" || q.onde === "varios"));
  const fx = quadros.filter((q) => q.legenda_de_fala && q.faixa).map((q) => q.faixa!);
  const faixa_a_borrar = fx.length ? { y0: Math.max(0, Math.min(...fx.map((f) => f.y0)) - 3), y1: Math.min(100, Math.max(...fx.map((f) => f.y1)) + 3) } : undefined;
  return { legenda_embutida: quadros.length >= 4 && legendas >= 2, titulo_embutido: titulo, quadros: [...quadros], ...(faixa_a_borrar ? { faixa_a_borrar } : {}) };
}

/** Tira do .ass o que o vídeo já tem escrito: a legenda (e o impacto e a pílula) e/ou o gancho. */
export function limparAss(ass: string, t: Pick<TextoEmbutido, "legenda_embutida" | "titulo_embutido">): string {
  const estilos = new Set<string>([...(t.legenda_embutida ? ["Legenda", "Impacto", "Pilula"] : []), ...(t.titulo_embutido ? ["Gancho", "GanchoGrifo"] : [])]);
  if (!estilos.size) return ass;
  return ass.split("\n").filter((l) => !(l.startsWith("Dialogue:") && estilos.has(l.split(",")[3]))).join("\n");
}
