// Rodada 22, banca 12 (auditoria dos virais §A + decisão do Bruno): as 5 receitas de lista, todas no quadro cheio, com letra de 72 px e cartão de até 60% da largura. A receita é escolhida por vídeo,
// pelo que cabe de verdade (o planejador tenta e conta quantos itens entraram) e nunca repete a de outro vídeo da banca enquanto houver outra possível. Itens ditos = itens na tela. Puro (o teste de
// colocação vem de fora).
import type { PalavraFinal } from "../legenda";
import type { Icone } from "./elementos";
import type { PedidoDeElemento } from "./planejador-elementos";

export interface ItemDaLista { palavra_indice: number; texto: string; numero: number; /** O texto pode ser encurtado para a primeira palavra que cabe (item derivado da fala); título lido numa capa não. */ encurtavel: boolean }
export type NumeroDaReceita = 1 | 2 | 3 | 4 | 5;
export const NOME_DA_RECEITA: Record<NumeroDaReceita, string> = {
  1: "numeral em serifa itálica + frase curta (substitui)",
  2: "número gigante curto, um por item",
  3: "cartão de chips que entram um a um",
  4: "índice digitado com bolinhas coloridas",
  5: "ícones ligados por setas desenhadas",
};
const LIMITE = { 1: 20, 2: 15, 3: 14, 4: 14, 5: 11 } as const;

/** O ícone que o item NOMEIA (regra: ícone só se a palavra o nomeia). Sem correspondência literal, a trilha não é possível. */
const ICONE_DA_PALAVRA: [RegExp, Icone][] = [
  [/dinheir|financ|pre[çc]o|pagament|custo|grana|real\b|reais/i, "dinheiro"], [/hora|tempo|prazo|rel[óo]gio/i, "relogio"], [/local|lugar|endere|cidade/i, "local"],
  [/telefone|zap|whats|celular|liga[çc]/i, "telefone"], [/meta|alvo|objetivo|foco/i, "alvo"], [/pol[ií]tic|voto|urna|elei/i, "urna"], [/data|calend|agenda/i, "calendario"],
  [/seguran|prote[çc]|escudo/i, "escudo"], [/crise|queda|ca[ií]|perd/i, "grafico_caindo"], [/cora[çc]|amor|sa[úu]de/i, "coracao"], [/velocidade|r[áa]pid|energia|for[çc]a/i, "raio"],
  [/pergunta|d[úu]vida|coment|conversa/i, "balao"], [/estrela|favorit|destaque|qualidade/i, "estrela"],
];
export const iconeDaPalavra = (t: string): Icone | null => ICONE_DA_PALAVRA.find(([re]) => re.test(t))?.[1] ?? null;

/** O item encurtado até caber em `max` caracteres (primeiras palavras inteiras); null se nem a primeira palavra cabe ou se o item não pode ser encurtado. */
function caber(texto: string, max: number, encurtavel: boolean): string | null {
  const t = texto.trim();
  if (t.length <= max) return t;
  if (!encurtavel) return null;
  const ps = t.split(/\s+/);
  let o = "";
  for (const p of ps) { const c = o ? `${o} ${p}` : p; if (c.length > max) break; o = c; }
  // v3.2: o título nunca é cortado no meio ("Diário de um"): tira a ligação que sobrou no fim e exige que fiquem pelo menos metade das palavras; senão a receita não serve para esse título
  let ks = o.split(/\s+/).filter(Boolean);
  while (ks.length > 1 && LIGACAO_DO_TITULO.has(ks[ks.length - 1].toLowerCase())) ks = ks.slice(0, -1);
  o = ks.join(" ");
  return o.length >= 3 && ks.length >= Math.ceil(ps.length / 2) ? o : null;
}
const LIGACAO_DO_TITULO = new Set(["de", "da", "do", "das", "dos", "e", "um", "uma", "o", "a", "os", "as", "em", "no", "na", "para", "pra", "com"]);

/** Os pedidos de elemento da receita para estes itens, ou null se a receita não pode ser desenhada com eles (texto longo demais, sem ícone literal, número de itens). */
export function pedidosDaReceita(n: NumeroDaReceita, itens: readonly ItemDaLista[], palavras: readonly PalavraFinal[]): PedidoDeElemento[] | null {
  if (itens.length < 2) return null;
  const por = new Map(palavras.map((p) => [p.indice, p]));
  const textos = itens.map((x) => caber(x.texto, LIMITE[n], x.encurtavel));
  if (textos.some((t) => !t)) return null;
  const ts = textos as string[];
  const t0 = por.get(itens[0].palavra_indice)?.ini_ms;
  if (t0 === undefined) return null;
  const entradas = itens.map((x, k) => Math.max(k === 0 ? 0 : 120, (por.get(x.palavra_indice)?.ini_ms ?? t0) - t0));
  if (n === 1) return itens.map((x, k) => ({ palavra_indice: x.palavra_indice, modelo: "item" as const, texto: ts[k].slice(0, 48), valor: String(x.numero) }));
  if (n === 2) return itens.map((x, k) => ({ palavra_indice: x.palavra_indice, modelo: "numeral" as const, texto: ts[k], valor: String(x.numero) }));
  if (itens.length > 5) return null;
  if (n === 3) return [{ palavra_indice: itens[0].palavra_indice, modelo: "chips", itens: ts, entradas_ms: entradas }];
  if (n === 4) return [{ palavra_indice: itens[0].palavra_indice, modelo: "indice", itens: ts, entradas_ms: entradas }];
  if (itens.length !== 3) return null;
  const icones = ts.map(iconeDaPalavra);
  if (icones.some((i) => !i)) return null;
  return [{ palavra_indice: itens[0].palavra_indice, modelo: "trilha", itens: ts, icones: icones as Icone[], entradas_ms: entradas }];
}

export interface TentativaDaReceita { receita: NumeroDaReceita; ok: boolean; motivo: string }
export interface EscolhaDaReceita { receita: NumeroDaReceita | null; tentativas: TentativaDaReceita[]; pedidos: PedidoDeElemento[] }

/**
 * Escolhe a receita deste vídeo: tenta as 5 a partir de uma posição que gira com o vídeo (nunca começa na mesma nos vídeos seguidos), pula as que outro vídeo já usou (enquanto houver outra possível) e
 * fica com a primeira em que o planejador coloca TODOS os itens (`tentar` devolve quantos elementos da lista entraram e quantos eram esperados).
 */
export async function escolherReceita(op: { itens: readonly ItemDaLista[]; palavras: readonly PalavraFinal[]; indiceDoVideo: number; usadas: ReadonlySet<NumeroDaReceita>; tentar: (pedidos: PedidoDeElemento[]) => Promise<{ entraram: number; esperados: number }> }): Promise<EscolhaDaReceita> {
  const ordem = ([1, 2, 3, 4, 5] as NumeroDaReceita[]).map((_, k) => (((op.indiceDoVideo * 2 + k) % 5) + 1) as NumeroDaReceita);
  const tentativas: TentativaDaReceita[] = [];
  const cabem: { receita: NumeroDaReceita; pedidos: PedidoDeElemento[] }[] = [];
  for (const receita of ordem) {
    const pedidos = pedidosDaReceita(receita, op.itens, op.palavras);
    if (!pedidos) { tentativas.push({ receita, ok: false, motivo: "não cabe: texto longo demais, sem ícone literal ou número de itens" }); continue; }
    const r = await op.tentar(pedidos);
    const ok = r.entraram >= r.esperados;
    tentativas.push({ receita, ok, motivo: ok ? "todos os itens entram" : `só ${r.entraram} de ${r.esperados} entram (sem espaço livre ou abaixo dos mínimos)` });
    if (ok) cabem.push({ receita, pedidos });
  }
  const livre = cabem.find((c) => !op.usadas.has(c.receita)) ?? cabem[0];
  return { receita: livre?.receita ?? null, tentativas, pedidos: livre?.pedidos ?? [] };
}
