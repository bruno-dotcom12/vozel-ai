// Rodada 22, banca 8 (Bruno, 12/10): "o gancho tem de ter a posição por análise do rosto: acima do cabelo, ou abaixo do queixo se não couber, nunca tapar". Sem caixa (banca 7), o gancho é só texto, então
// o que se mede é o BLOCO de texto (largura útil, linhas estimadas pelo tamanho da letra) contra a caixa ampliada do rosto de todos os quadros dos primeiros segundos. Ordem: 1) no alto, na área
// segura; 2) logo abaixo do queixo (e acima da interface do Reels), com a legenda saindo da frente (legenda-posicao.ts recebe a faixa a evitar); 3) a mesma conta com a letra menor (até 78%);
// 4) sem espaço: fica no alto (o relatório marca). Puro.
import { RENDER } from "./contrato";
import { caixaDoRosto } from "./layout-rosto";
import type { RostosNoFinal } from "./rosto-quadros";

const H = RENDER.altura;
const W = RENDER.largura;
export const FOLGA_ACIMA_DA_CABECA_PX = 20;
export const FOLGA_ABAIXO_DO_QUEIXO_PX = 28;
/** Largura média de uma letra em fração do corpo: condensada e comum. */
const LARGURA_DA_LETRA = { condensada: 0.36, comum: 0.46 } as const;

export interface PosicaoDoGancho {
  onde: "alto" | "abaixo_do_queixo" | "alto_sem_espaco";
  /** MarginV do estilo "Gancho" (alinhamento topo-centro): px do topo do quadro ao topo do bloco. */
  margemV: number;
  /** Fator aplicado ao tamanho da letra (1 = o do estilo). */
  escala: number;
  /** A faixa que o bloco ocupa no quadro 1080x1920. */
  y0: number;
  y1: number;
}

/** Quantas linhas e que altura o texto ocupa na largura útil (estimativa; o quadro-prova mostra o real). */
export function blocoDoGancho(texto: string, tamanhoPx: number, op: { condensada?: boolean; caixaAlta?: boolean } = {}): { linhas: number; altura: number } {
  const util = W - RENDER.area_segura.esquerda - RENDER.area_segura.direita;
  const letra = tamanhoPx * (op.condensada ? LARGURA_DA_LETRA.condensada : LARGURA_DA_LETRA.comum) * (op.caixaAlta ? 1.12 : 1);
  const porLinha = Math.max(8, Math.floor(util / letra));
  const palavras = texto.split(/\s+/).filter(Boolean);
  let linhas = 1;
  let atual = 0;
  for (const p of palavras) {
    const n = p.length + (atual ? 1 : 0);
    if (atual + n > porLinha && atual > 0) { linhas++; atual = p.length; } else atual += n;
  }
  return { linhas, altura: Math.round(linhas * tamanhoPx * 1.12 + 12) };
}

const percentil = (v: number[], p: number) => {
  const o = [...v].sort((a, b) => a - b);
  return o[Math.min(o.length - 1, Math.max(0, Math.round(p * (o.length - 1))))];
};

export function posicaoDoGancho(rostos: readonly RostosNoFinal[] | undefined, op: { texto: string; tamanhoPx: number; topoPadraoPx: number; fimMs: number; condensada?: boolean; caixaAlta?: boolean }): PosicaoDoGancho {
  const a = RENDER.area_segura;
  const amostras = (rostos ?? []).filter((r) => r.t_ms <= op.fimMs + 300).flatMap((r) => r.rostos);
  const altura = (escala: number) => blocoDoGancho(op.texto, op.tamanhoPx * escala, op).altura;
  const noAlto = (h: number, escala: number): PosicaoDoGancho => ({ onde: "alto", margemV: op.topoPadraoPx, escala, y0: op.topoPadraoPx, y1: op.topoPadraoPx + h });
  if (!amostras.length) return noAlto(altura(1), 1);
  // o topo e o fundo da caixa ampliada dos rostos desses primeiros segundos (o pior quadro, não a média)
  // acima do CABELO: o detector começa na sobrancelha; o cabelo e a testa ocupam ~35% da altura do rosto acima dele (a caixa ampliada de 50% é para elementos; o gancho é texto fino, sem caixa)
  const topo = percentil(amostras.map((r) => caixaDoRosto(r).y), 0.03);
  const fundo = percentil(amostras.map((r) => { const c = caixaDoRosto(r); return c.y + c.h; }), 0.97);
  for (const escala of [1, 0.88, 0.78, 0.68]) {
    const h = altura(escala);
    // 1) acima do cabelo, dentro da área segura de cima
    if (op.topoPadraoPx + h <= topo - FOLGA_ACIMA_DA_CABECA_PX) return noAlto(h, escala);
    // 2) abaixo do queixo, antes da zona da interface do Reels
    const y0 = Math.round(fundo + FOLGA_ABAIXO_DO_QUEIXO_PX);
    if (y0 + h <= H - a.base) return { onde: "abaixo_do_queixo", margemV: y0, escala, y0, y1: y0 + h };
  }
  return { ...noAlto(altura(0.68), 0.68), onde: "alto_sem_espaco" };
}
