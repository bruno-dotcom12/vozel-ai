import { TAMANHOS } from "@/lib/render/tema";
import type { Cena } from "@/lib/editor/cena";

/**
 * Contas do palco do editor. A cena guarda posição e tamanho em fração da lâmina; aqui tudo vira pixel da lâmina
 * desenhada (largura W, altura H), porque girar e manter proporção só dão certo em pixel (a lâmina não é quadrada).
 */

export interface Caixa {
  x: number;
  y: number;
  w: number;
  h: number;
  rotacao: number;
}

/** Altura sobre largura da lâmina (feed 1350/1080). */
export function aspecto(tamanho: Cena["tamanho"]): number {
  const t = TAMANHOS[tamanho];
  return t.h / t.w;
}

/** Alça de redimensionar: de que lado cada eixo cresce (-1 esquerda/cima, 1 direita/baixo, 0 não mexe). */
export type Alca = "no" | "n" | "ne" | "e" | "se" | "s" | "so" | "o";
export const ALCAS: { alca: Alca; sx: -1 | 0 | 1; sy: -1 | 0 | 1 }[] = [
  { alca: "no", sx: -1, sy: -1 },
  { alca: "n", sx: 0, sy: -1 },
  { alca: "ne", sx: 1, sy: -1 },
  { alca: "e", sx: 1, sy: 0 },
  { alca: "se", sx: 1, sy: 1 },
  { alca: "s", sx: 0, sy: 1 },
  { alca: "so", sx: -1, sy: 1 },
  { alca: "o", sx: -1, sy: 0 },
];
export const sinais = (a: Alca) => ALCAS.find((x) => x.alca === a)!;

/** Menor tamanho de uma caixa, em px da lâmina desenhada. */
const MINIMO_PX = 12;

const rad = (g: number) => (g * Math.PI) / 180;

/**
 * Redimensiona puxando uma alça, com a caixa possivelmente girada: o lado oposto fica parado no lugar.
 * `dx`/`dy` em px da tela desde o começo do arrasto. `proporcao` (Shift nos cantos) mantém a proporção;
 * `soLargura` (texto) mexe só na largura, a altura se mede sozinha.
 */
export function redimensionar(
  inicio: Caixa,
  alca: Alca,
  dx: number,
  dy: number,
  W: number,
  H: number,
  opcoes: { proporcao?: boolean; soLargura?: boolean } = {},
): Caixa {
  const { sx } = sinais(alca);
  let { sy } = sinais(alca);
  if (opcoes.soLargura) sy = 0;
  if (opcoes.soLargura && sx === 0) return inicio;
  const w0 = inicio.w * W;
  const h0 = Math.max(inicio.h * H, 1);
  const t = rad(inicio.rotacao);
  // O arrasto no sistema da própria caixa (sem o giro).
  const lx = dx * Math.cos(t) + dy * Math.sin(t);
  const ly = -dx * Math.sin(t) + dy * Math.cos(t);
  let w = Math.max(MINIMO_PX, w0 + sx * lx);
  let h = opcoes.soLargura ? h0 : Math.max(MINIMO_PX, h0 + sy * ly);
  if (opcoes.proporcao && sx !== 0 && sy !== 0) {
    const f = Math.max(w / w0, h / h0);
    w = Math.max(MINIMO_PX, w0 * f);
    h = Math.max(MINIMO_PX, h0 * f);
  }
  // O centro anda metade do que cresceu, para o lado da alça, no sistema girado.
  const cx0 = inicio.x * W + w0 / 2;
  const cy0 = inicio.y * H + h0 / 2;
  const mx = sx === 0 ? 0 : ((w - w0) / 2) * sx;
  const my = sy === 0 ? 0 : ((h - h0) / 2) * sy;
  const cx = cx0 + mx * Math.cos(t) - my * Math.sin(t);
  const cy = cy0 + mx * Math.sin(t) + my * Math.cos(t);
  return { x: (cx - w / 2) / W, y: (cy - h / 2) / H, w: w / W, h: opcoes.soLargura ? inicio.h : h / H, rotacao: inicio.rotacao };
}

/**
 * Ângulo da alça de girar: do centro da caixa até o ponteiro, com 0 para cima. Gruda nos ângulos retos e em 45°
 * (a 4° de distância); com `passo` (Shift), anda de 15 em 15.
 */
export function anguloDoPonteiro(centro: { x: number; y: number }, ponteiro: { x: number; y: number }, passo = false): number {
  let g = (Math.atan2(ponteiro.y - centro.y, ponteiro.x - centro.x) * 180) / Math.PI + 90;
  if (g > 180) g -= 360;
  if (passo) g = Math.round(g / 15) * 15;
  else {
    const alvo = Math.round(g / 45) * 45;
    if (Math.abs(g - alvo) < 4) g = alvo;
  }
  if (g <= -180) g += 360;
  if (g > 180) g -= 360;
  return Math.round(g * 10) / 10;
}

// ---------- Guias magnéticas ----------

/** Margem das guias, como no Canva: 8% da lâmina. */
export const MARGEM_GUIA = 0.08;
/** Distância, em px da tela, em que a caixa gruda na guia. */
export const IMA_PX = 6;

export interface Guia {
  eixo: "x" | "y";
  /** Posição em fração da lâmina. */
  pos: number;
}

/**
 * Ao mover: gruda a borda ou o centro da caixa na linha mais próxima (centro e margens da lâmina, bordas e
 * centros das outras camadas) e devolve a posição ajustada com as guias para desenhar.
 */
export function ajustarAoMover(caixa: Caixa, outras: Caixa[], W: number, H: number, ima = IMA_PX): { x: number; y: number; guias: Guia[] } {
  const linhasX = [MARGEM_GUIA, 0.5, 1 - MARGEM_GUIA, ...outras.flatMap((o) => [o.x, o.x + o.w / 2, o.x + o.w])];
  const linhasY = [MARGEM_GUIA, 0.5, 1 - MARGEM_GUIA, ...outras.flatMap((o) => [o.y, o.y + o.h / 2, o.y + o.h])];
  const melhor = (pontos: number[], linhas: number[], escala: number) => {
    let achado: { delta: number; pos: number } | null = null;
    for (const p of pontos)
      for (const l of linhas) {
        const d = (l - p) * escala;
        if (Math.abs(d) <= ima && (!achado || Math.abs(d) < Math.abs(achado.delta * escala))) achado = { delta: l - p, pos: l };
      }
    return achado;
  };
  const gx = melhor([caixa.x, caixa.x + caixa.w / 2, caixa.x + caixa.w], linhasX, W);
  const gy = melhor([caixa.y, caixa.y + caixa.h / 2, caixa.y + caixa.h], linhasY, H);
  const guias: Guia[] = [];
  if (gx) guias.push({ eixo: "x", pos: gx.pos });
  if (gy) guias.push({ eixo: "y", pos: gy.pos });
  return { x: caixa.x + (gx?.delta ?? 0), y: caixa.y + (gy?.delta ?? 0), guias };
}

// ---------- Recortar (foco e aproximação da foto) ----------

/**
 * Arrastar a foto dentro da caixa muda o foco (a posição da foto, como `object-position`), de modo que a foto acompanhe
 * o dedo. A foto cobre a caixa e é aproximada por `zoom`; o quanto ela sobra de cada lado é o que dá para mover.
 * `imagem` é o tamanho natural da foto (sem ele, supõe a mesma proporção da caixa). Sem sobra num eixo, o foco não
 * muda nele.
 */
export function focoAoArrastar(
  foco: { x: number; y: number },
  dx: number,
  dy: number,
  caixa: { w: number; h: number },
  imagem: { w: number; h: number } | null,
  zoom = 1,
): { x: number; y: number } {
  const prop = imagem && imagem.w > 0 && imagem.h > 0 ? imagem.w / imagem.h : caixa.w / Math.max(1, caixa.h);
  // Tamanho da foto cobrindo a caixa, já aproximada.
  const coberta = prop > caixa.w / Math.max(1, caixa.h) ? { w: caixa.h * prop, h: caixa.h } : { w: caixa.w, h: caixa.w / prop };
  const sobraX = coberta.w * zoom - caixa.w;
  const sobraY = coberta.h * zoom - caixa.h;
  const limitar = (v: number) => Math.min(1, Math.max(0, v));
  return {
    x: sobraX > 0.5 ? limitar(foco.x - dx / sobraX) : foco.x,
    y: sobraY > 0.5 ? limitar(foco.y - dy / sobraY) : foco.y,
  };
}
