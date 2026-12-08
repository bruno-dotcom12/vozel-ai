// Rodada 22 (banca 3 do Bruno): "às vezes as legendas estão tampando a cara de quem está falando". A legenda fica sempre ABAIXO do queixo, ajustada pelo detector de rosto; sem espaço
// embaixo, vai para CIMA da cabeça (abaixo do gancho); nunca sobre olhos e boca. Só a margem vertical do estilo "Legenda" muda (o alinhamento segue embaixo-centro). Puro.
import { RENDER, type EstiloLegenda } from "./contrato";
import { posicoesPx, VISUAL_LEGENDA } from "./estilos-legenda";
import { caixaDoRosto, intersecta, partesSagradas } from "./layout-rosto";
import type { RostosNoFinal } from "./rosto-quadros";

const H = RENDER.altura;
const PX_POR_CQW = RENDER.largura / 100;
/**
 * Regra de área segura (Bruno, 12/10): a legenda NUNCA entra na zona da interface do Reels (os 420 px de baixo: legenda do post, nome da conta, botões) nem na caixa ampliada do rosto. O visual aprovado
 * não muda; só a posição: a faixa livre mais próxima ABAIXO do queixo, senão ACIMA da cabeça. Antes (banca 3 a 5) a base chegava a 300 px do rodapé e a legenda ficava a 77 a 84% da altura.
 */
export const BASE_MINIMA_ABAIXO_PX = RENDER.area_segura.base;
export const FOLGA_DO_QUEIXO_PX = 24;
export const FOLGA_DA_CABECA_PX = 16;
/** Onde o gancho (até 3 linhas de título) termina no alto: a legenda de cima só começa depois. */
export const GANCHO_FIM_PX = 560;
/** Fração de quadros com a banda sobre olhos ou boca que ainda se perdoa (o detector falha de vez em quando). */
const TOLERANCIA = 0;

export interface PosicaoDaLegenda {
  onde: "padrao" | "abaixo_do_queixo" | "acima_da_cabeca" | "sem_espaco";
  /** MarginV do estilo "Legenda" (alinhamento embaixo-centro): px entre o rodapé do quadro e a base do bloco. */
  margemV: number;
  /** A banda que o bloco de legenda ocupa no quadro 1080x1920. */
  y0: number;
  y1: number;
  /** Banca 6: a banda invade a zona da interface do Reels porque não havia faixa livre melhor sem tocar o rosto. */
  interface_parcial?: boolean;
}

/** Duas linhas de legenda do estilo (a quebra em três não acontece: max_linhas é 2). */
export function alturaDaLegenda(estilo: EstiloLegenda, escala = 1): number {
  const v = VISUAL_LEGENDA[estilo];
  const linha = v.tamanho * escala * PX_POR_CQW;
  return Math.round(v.max_linhas * linha * 1.15 + (v.caixa ? 2 * v.caixa.folga * PX_POR_CQW : 0));
}

/** O retângulo da banda (largura útil entre as laterais seguras), para conferir contra olhos e boca e para a métrica de rosto coberto. */
export function bandaDaLegenda(p: Pick<PosicaoDaLegenda, "y0" | "y1">) {
  const a = RENDER.area_segura;
  return { x: a.esquerda, y: p.y0, w: RENDER.largura - a.esquerda - a.direita, h: p.y1 - p.y0 };
}

const percentil = (v: number[], p: number) => {
  const o = [...v].sort((a, b) => a - b);
  return o[Math.min(o.length - 1, Math.max(0, Math.round(p * (o.length - 1))))];
};

/** Depois do gancho, o alto do quadro só pede a área segura de cima (220 px) mais uma folga. */
export const TOPO_DEPOIS_DO_GANCHO_PX = RENDER.area_segura.topo + 40;

export function posicaoDaLegenda(rostos: readonly RostosNoFinal[] | undefined, op: { estilo: EstiloLegenda; escala?: number; /** Banca 12: a receita pede o texto logo abaixo do queixo (peito) antes da base de sempre. */ preferePeito?: boolean; /** O bloco aparece junto do gancho (3 s): a legenda de cima não pode bater nele. */ duranteOGancho?: boolean; /** Banca 8: a faixa do gancho (quando ele fica abaixo do queixo): a legenda não entra nela. */ evitar?: { y0: number; y1: number } | readonly { y0: number; y1: number }[] }): PosicaoDaLegenda {
  const v = VISUAL_LEGENDA[op.estilo];
  const folga = v.caixa ? Math.round(v.caixa.folga * PX_POR_CQW) : 0;
  const hl = alturaDaLegenda(op.estilo, op.escala);
  const margemPadrao = posicoesPx().legendaBase(op.estilo) + folga;
  const padrao: PosicaoDaLegenda = { onde: "padrao", margemV: margemPadrao, y1: H - margemPadrao, y0: H - margemPadrao - hl };
  const faixasAEvitar = op.evitar ? (Array.isArray(op.evitar) ? op.evitar : [op.evitar as { y0: number; y1: number }]) : [];
  const amostras = (rostos ?? []).flatMap((r) => r.rostos);
  if (!amostras.length) return padrao;

  // o fundo da caixa ampliada (queixo e pescoço, com margem), de todos os rostos
  const queixo = percentil(amostras.map((r) => { const c = caixaDoRosto(r); return c.y + c.h; }), 0.95);
  const topo = percentil(amostras.map((r) => caixaDoRosto(r).y), 0.05);
  const bate = (y0: number, y1: number) => {
    if (faixasAEvitar.some((f) => y0 < f.y1 && y1 > f.y0)) return true;
    const banda = bandaDaLegenda({ y0, y1 });
    return amostras.filter((r) => partesSagradas(r).some((s) => intersecta(banda, s))).length / amostras.length > TOLERANCIA;
  };
  const em = (onde: PosicaoDaLegenda["onde"], y1: number): PosicaoDaLegenda => ({ onde, margemV: H - y1, y0: y1 - hl, y1 });

  // 2 antes de 1 quando a receita prefere o peito: logo abaixo do queixo, se cabe antes do rodapé
  if (op.preferePeito) {
    const y1Peito = queixo + FOLGA_DO_QUEIXO_PX + hl;
    if (y1Peito <= H - BASE_MINIMA_ABAIXO_PX && !bate(y1Peito - hl, y1Peito)) return em("abaixo_do_queixo", Math.round(y1Peito));
  }
  // 1) A banda de sempre já está abaixo do queixo e longe de olhos e boca.
  if (padrao.y1 <= H - BASE_MINIMA_ABAIXO_PX && padrao.y0 >= queixo + FOLGA_DO_QUEIXO_PX / 2 && !bate(padrao.y0, padrao.y1)) return padrao;
  // 2) Logo abaixo do queixo, se cabe antes do rodapé.
  const y1Baixo = queixo + FOLGA_DO_QUEIXO_PX + hl;
  if (y1Baixo <= H - BASE_MINIMA_ABAIXO_PX && !bate(y1Baixo - hl, y1Baixo)) return em("abaixo_do_queixo", Math.round(y1Baixo));
  // 3) Sem espaço embaixo: acima da cabeça, depois do gancho.
  const y1Cima = topo - FOLGA_DA_CABECA_PX;
  if (y1Cima - hl >= (op.duranteOGancho === false ? TOPO_DEPOIS_DO_GANCHO_PX : GANCHO_FIM_PX) && !bate(y1Cima - hl, y1Cima)) return em("acima_da_cabeca", Math.round(y1Cima));
  // 3b) Prioridade rosto > interface do Reels > resto: sem faixa livre dentro da área segura, a legenda fica logo abaixo do queixo (retângulo do detector com 8% de margem), mesmo que invada a zona da
  // interface (o relatório marca "interface_parcial"); nunca sobre o rosto.
  const queixoReal = percentil(amostras.map((r) => r.rosto.y + r.rosto.h * 1.08), 0.95);
  // o detector às vezes põe a boca abaixo do "queixo" do retângulo: a banda começa depois do que for mais baixo (queixo com margem ou boca com folga)
  const bocaFim = percentil(amostras.map((r) => (r.boca ? r.boca.y + r.boca.h : r.rosto.y + r.rosto.h) + 28), 0.95);
  const y1Margem = Math.max(queixoReal + FOLGA_DO_QUEIXO_PX, bocaFim) + hl;
  if (y1Margem <= H - 120 && !bate(y1Margem - hl, y1Margem)) return { ...em("abaixo_do_queixo", Math.round(y1Margem)), interface_parcial: y1Margem > H - BASE_MINIMA_ABAIXO_PX };
  // 3c) Rosto enorme (punch-in): sem faixa livre nem embaixo nem acima da caixa ampliada, a banda vai para o alto da área segura, sobre testa e cabelo mas longe de olhos e boca (olhos e boca valem mais).
  const y0Alto = op.duranteOGancho === false ? TOPO_DEPOIS_DO_GANCHO_PX : GANCHO_FIM_PX;
  if (!bate(y0Alto, y0Alto + hl)) return em("acima_da_cabeca", Math.round(y0Alto + hl));
  // 4) Rosto grande demais: o mais abaixo que a margem deixa (e o relatório diz que faltou espaço).
  return em("sem_espaco", H - BASE_MINIMA_ABAIXO_PX);
}
