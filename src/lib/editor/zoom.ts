// Aproximar a foto (zoom da cena, 1 a 3, centrado no foco). A foto é desenhada em "cover" e depois aproximada; a
// janela visível encolhe `zoom` vezes. Aqui: até onde dá para aproximar sem borrar (pela resolução da foto), o zoom
// que deixa o rosto grande sem cortar, e o foco que mantém o rosto inteiro na janela aproximada. Puro.
import type { Caixa, Ponto } from "@/lib/midias/contrato";

export const ZOOM_MAXIMO = 3;
/** Cada pixel da foto vira no máximo isto de pixels na arte: mais que isso, o rosto fica borrado. */
const AMPLIACAO_MAXIMA = 1.25;
/** Aproximar sem rosto conhecido (ou "mais perto" de novo): cada pedido aproxima isto. */
export const PASSO_ZOOM = 1.4;
/** Foto sem medidas (imagem de fora): não passa disto, para não arriscar borrar. */
export const ZOOM_SEM_MEDIDA = 1.5;

const arred = (n: number) => Math.round(n * 1000) / 1000;

/** Escala do "cover" (pixels da arte por pixel da foto) e a janela visível sem zoom, em fração da foto. */
function cobrir(img: { w: number; h: number }, caixa: { w: number; h: number }) {
  const escala = Math.max(caixa.w / img.w, caixa.h / img.h);
  return { escala, janelaW: Math.min(1, caixa.w / escala / img.w), janelaH: Math.min(1, caixa.h / escala / img.h) };
}

/** O zoom mais alto que a resolução deixa (entre 1 e 3). Foto pequena para a caixa: 1. */
export function zoomMaximo(img: { w: number; h: number }, caixa: { w: number; h: number }): number {
  if (!(img.w > 0 && img.h > 0 && caixa.w > 0 && caixa.h > 0)) return ZOOM_SEM_MEDIDA;
  const { escala } = cobrir(img, caixa);
  return Math.round(Math.min(ZOOM_MAXIMO, Math.max(1, AMPLIACAO_MAXIMA / escala)) * 100) / 100;
}

/** Área a proteger em volta do rosto (a mesma folga do focoDoRecorte: 20% em cima, 15% embaixo e dos lados). */
function areaDoRosto(r: Caixa) {
  return { x0: Math.max(0, r.x - r.w * 0.15), x1: Math.min(1, r.x + r.w * 1.15), y0: Math.max(0, r.y - r.h * 0.2), y1: Math.min(1, r.y + r.h * 1.15) };
}

/** O zoom em que o rosto (com folga) ocupa uns 70% da altura da janela, sem passar de 90% da largura. */
export function zoomParaRosto(img: { w: number; h: number }, rosto: Caixa, caixa: { w: number; h: number }): number {
  const { janelaW, janelaH } = cobrir(img, caixa);
  const a = areaDoRosto(rosto);
  const pelaAltura = (0.7 * janelaH) / Math.max(1e-3, a.y1 - a.y0);
  const pelaLargura = (0.9 * janelaW) / Math.max(1e-3, a.x1 - a.x0);
  return Math.max(1, Math.min(ZOOM_MAXIMO, pelaAltura, pelaLargura));
}

/**
 * O foco (object-position) que mantém o rosto inteiro na janela aproximada `zoom` vezes, como o focoDoRecorte faz sem
 * zoom. Sem rosto, centra no foco da análise.
 */
export function focoComZoom(img: { w: number; h: number }, analise: { rosto: Caixa | null; foco: Ponto } | null, caixa: { w: number; h: number }, zoom: number): Ponto {
  const padrao = analise?.foco ?? { x: 0.5, y: 0.5 };
  if (!(img.w > 0 && img.h > 0 && caixa.w > 0 && caixa.h > 0)) return padrao;
  const z = Math.max(1, zoom);
  const { janelaW, janelaH } = cobrir(img, caixa);
  const r = analise?.rosto ?? null;
  const alvo = r ? areaDoRosto(r) : null;
  const eixo = (janela: number, centro: number, a0: number | null, a1: number | null) => {
    const folga = 1 - janela;
    if (folga <= 1e-6) return 0.5;
    let inicio = centro - janela / 2;
    if (a0 !== null && a1 !== null) {
      if (a1 - a0 <= janela) inicio = Math.min(Math.max(inicio, a1 - janela), a0);
      else inicio = a0;
    }
    inicio = Math.min(Math.max(inicio, 0), folga);
    return inicio / folga;
  };
  const centro = r ? { x: r.x + r.w / 2, y: r.y + r.h / 2 } : padrao;
  return {
    x: arred(eixo(janelaW / z, centro.x, alvo?.x0 ?? null, alvo?.x1 ?? null)),
    y: arred(eixo(janelaH / z, centro.y, alvo?.y0 ?? null, alvo?.y1 ?? null)),
  };
}
