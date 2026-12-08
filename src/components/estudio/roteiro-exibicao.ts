// Como o roteiro aparece para o founder (cartão, "Ler em tela cheia", "Copiar roteiro"). Desde a Rodada 8 o motor não
// põe mais o gancho como primeira fala e manda, em cada cena, o texto escrito no vídeo (`tela`) separado da instrução
// de gravação (`como_gravar`). As pautas de antes ainda têm o gancho na cena 1 e a direção dentro de `tela`: aqui o
// gancho aparece UMA vez, no "Primeiros 3 segundos", as cenas contam a partir da seguinte, e a direção vai para o
// "Como gravar" pela mesma regra do motor. Só exibição: o roteiro guardado e a edição não mudam.
import type { RoteiroVideo } from "@/lib/motor/contrato";
import { separarTelaDeComoGravar } from "@/lib/motor/cena-tela";

/** A mesma comparação do motor: sem acento, sem pontuação, sem espaço, sem caixa. */
const normal = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^\p{L}\p{N}]/gu, "");

export interface CenaParaMostrar {
  fala: string;
  /** O que aparece escrito no vídeo. */
  tela?: string;
  /** A instrução só para o founder (o que mostrar, como enquadrar). */
  como_gravar?: string;
}

export interface CenasParaMostrar {
  cenas: CenaParaMostrar[];
  /** O texto escrito no vídeo nos 3 primeiros segundos: o gancho_tela, ou o da cena 1 que era o próprio gancho. */
  telaDoGancho?: string;
  /** A instrução de gravação da cena 1 que era o próprio gancho (pautas de antes da Rodada 8). */
  comoGravarDoGancho?: string;
}

/** As cenas sem a primeira quando ela repete o gancho, com o texto do vídeo e o como gravar separados. */
export function cenasParaMostrar(r: Pick<RoteiroVideo, "gancho" | "cenas" | "gancho_tela">): CenasParaMostrar {
  const cenas = (r.cenas ?? []).map((c) => ({ fala: c.fala, ...separarTelaDeComoGravar(c.tela ?? "", c.como_gravar ?? "") }));
  const ganchoTela = r.gancho_tela?.trim() || undefined;
  const primeira = cenas[0];
  if (!primeira || !r.gancho?.trim() || normal(primeira.fala) !== normal(r.gancho)) return { cenas, ...(ganchoTela ? { telaDoGancho: ganchoTela } : {}) };
  const tela = ganchoTela ?? primeira.tela;
  return { cenas: cenas.slice(1), ...(tela ? { telaDoGancho: tela } : {}), ...(primeira.como_gravar ? { comoGravarDoGancho: primeira.como_gravar } : {}) };
}
