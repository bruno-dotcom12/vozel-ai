// Rodada 22, banca 5, modo B (Reel de 898 mil views, analise-frase-visual.md seção 7.1): os apoios são CARTÕES ESCUROS no terço de cima, acima da cabeça, com o rosto sempre à vista,
// a legenda embaixo e nenhuma tela cheia. Aqui os elementos já planejados (planejarElementos) vão para a faixa do topo, no estilo escuro; o que não cabe acima da cabeça é descartado.
import type { ElementoNoVideo } from "../tarefa-midia";
import { caixaDoRosto, colocarElemento } from "../layout-rosto";
import { rostosNoIntervalo, type RostosNoFinal } from "../rosto-quadros";
import { TAMANHO_DO_ELEMENTO, type Retangulo } from "./elementos";

/** Abaixo da barra do Reels (hora, câmera): a faixa do cartão começa aqui. */
export const TOPO_DO_CARTAO = 230;
export const LARGURA_MAXIMA_DO_CARTAO = 880;
/** A caixa do rosto já inclui o cabelo e a margem: só uma folga pequena entre o cartão e ela. */
export const FOLGA_ACIMA_DA_CABECA = 20;
const ESCALAS = [1, 0.85, 0.7, 0.58, 0.48] as const;

const palavras = (t: string) => t.split(/\s+/).filter(Boolean);

/** Na faixa do topo não há tela cheia: a frase de virada vira um cartão de aviso com o começo dela (até 6 palavras seguidas). */
function semTelaCheia(e: ElementoNoVideo): ElementoNoVideo {
  if (e.elemento.modelo !== "tela_cheia") return e;
  const texto = palavras(e.elemento.texto ?? "").slice(0, 6).join(" ");
  return { ...e, elemento: { modelo: "notificacao", texto } };
}

/** Põe cada elemento no terço de cima, acima da cabeça de quem aparece no intervalo dele; o que não cabe sai (com o motivo). */
export function elementosNoTopo(elementos: readonly ElementoNoVideo[], rostos: readonly RostosNoFinal[] | undefined, op: { /** Sem espaço acima da cabeça (enquadramento fechado): usa a faixa livre ao lado do rosto, como no modo A. */ foraDoTopo?: boolean } = {}): { elementos: ElementoNoVideo[]; descartados: { ini_ms: number; modelo: string; motivo: string }[]; fora_do_topo: number } {
  let foraDoTopo = 0;
  const out: ElementoNoVideo[] = [];
  const descartados: { ini_ms: number; modelo: string; motivo: string }[] = [];
  for (const orig of elementos) {
    const e = semTelaCheia(orig);
    const nat = TAMANHO_DO_ELEMENTO[e.elemento.modelo];
    const topoDaCabeca = rostos ? Math.min(Infinity, ...rostosNoIntervalo(rostos, e.ini_ms, e.fim_ms).map((r) => caixaDoRosto(r).y)) : Infinity;
    if (rostos && topoDaCabeca === Infinity) {
      descartados.push({ ini_ms: e.ini_ms, modelo: e.elemento.modelo, motivo: "sem_rosto_medido" });
      continue;
    }
    let rect: Retangulo | null = null;
    for (const k of ESCALAS) {
      const w = Math.round(Math.min(LARGURA_MAXIMA_DO_CARTAO, nat.w) * k);
      const f = w / nat.w;
      const h = Math.round(nat.h * f);
      if (TOPO_DO_CARTAO + h <= topoDaCabeca - FOLGA_ACIMA_DA_CABECA) {
        rect = { x: Math.round((1080 - w) / 2), y: TOPO_DO_CARTAO, w, h };
        break;
      }
    }
    if (!rect && op.foraDoTopo && rostos) {
      rect = colocarElemento(nat, rostosNoIntervalo(rostos, e.ini_ms, e.fim_ms), [], {});
      if (rect) foraDoTopo++;
    }
    if (!rect) {
      descartados.push({ ini_ms: e.ini_ms, modelo: e.elemento.modelo, motivo: "sem_espaco_acima_da_cabeca" });
      continue;
    }
    const { sobre_imagem: _s, ...resto } = e;
    void _s;
    out.push({ ...resto, estilo: "vidro", rect });
  }
  return { elementos: out, descartados, fora_do_topo: foraDoTopo };
}
