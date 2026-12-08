// Princípios do lote (Rodada 9): o motor monta a pauta dos posts e dos vídeos (paralelo.ts) e esta função põe em cada
// peça os seus 1 ou 2 princípios, escolhidos no código com a semente da pauta. Só servidor (lê o cânone).
import type { NivelConsciencia } from "./contrato";
import { canone } from "./index";
import { escolherDoLote } from "./escolha";
import { principiosDoPedido } from "./mapa";

interface PecaDoLote {
  rede: string;
  formato_preferido?: string;
  objetivo?: string | null;
  salvar_concreto?: boolean;
  principios?: { id: string; instrucao: string }[];
}

export interface OpcoesPrincipiosDoLote {
  /** Id da pauta: com o índice da peça, a semente da escolha. */
  semente: string;
  nicho: string | null;
  /** Nível de consciência da persona do mapa do nicho. */
  consciencia: NivelConsciencia | null;
  /** Princípios das últimas pautas da conta. */
  recentes: string[];
}

/** Posts e vídeos com os princípios de cada um (os vídeos contam no limite de repetição do lote). */
export function principiosDoLote<P extends PecaDoLote, R extends object>(posts: P[], roteiros: R[], redeDosVideos: string, op: OpcoesPrincipiosDoLote): { posts: P[]; roteiros: R[] } {
  const pedidos = [
    ...posts.map((p, i) => ({ rede: p.rede, formato: p.formato_preferido ?? "estatico", objetivo: p.objetivo ?? null, salvar: !!p.salvar_concreto, semente: `${op.semente}|p${i}` })),
    ...roteiros.map((_, k) => ({ rede: redeDosVideos, formato: "video", objetivo: null, salvar: false, semente: `${op.semente}|v${k}` })),
  ].map((x) => ({ ...x, nicho: op.nicho, consciencia: op.consciencia, recentes: op.recentes }));
  const escolhas = escolherDoLote(pedidos, canone()).map(principiosDoPedido);
  return {
    posts: posts.map((p, i) => ({ ...p, principios: escolhas[i] })),
    roteiros: roteiros.map((r, k) => ({ ...r, principios: escolhas[posts.length + k] })),
  };
}
