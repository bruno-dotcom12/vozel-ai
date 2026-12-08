// Rodada 22, banca 14 (Bruno amou "setas ligadas às pessoas", 3 de 3 "copiar"): a seta sai do cartão (entidade, nome, palavra) e termina JUNTO da pessoa, nunca em cima: a ponta para a 28 px
// fora da caixa justa do rosto, e a caixa da seta não encosta no rosto nem em olhos e boca. Só liga ao falante quando a fala o diz ("meu", "minha", "eu", "nosso") antes da entidade. Puro.
import type { Retangulo, ElementoDeTela } from "./elementos";
import { caixaJusta, intersecta, partesSagradas } from "../layout-rosto";
import type { RostoEmPixels } from "../rosto-quadros";
import type { PalavraFinal } from "../legenda";

const GAP = 30;
const MARGEM_DA_CAIXA = 22;
const COMPRIMENTO_MIN = 60;
const norm = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z]/g, "");
const POSSE = new Set(["meu", "minha", "meus", "minhas", "eu", "nosso", "nossa", "nossos", "nossas", "mim"]);

/** A entidade é do falante? Alguma palavra de posse nas 6 palavras antes dela (ou nela). */
export function ligadoAoFalante(palavras: readonly PalavraFinal[], palavraIndice: number): boolean {
  const k = palavras.findIndex((p) => p.indice === palavraIndice);
  if (k < 0) return false;
  return palavras.slice(Math.max(0, k - 6), k + 1).some((p) => POSSE.has(norm(p.texto)));
}

export interface SetaLigada { rect: Retangulo; elemento: ElementoDeTela }

/** A seta do cartão até o rosto mais próximo; null se não cabe sem encostar no rosto, se ficou curta ou fora da área segura. */
export function setaDoCartaoAoRosto(cartao: Retangulo, rostos: readonly RostoEmPixels[], area = { x0: 60, y0: 220, x1: 940, y1: 1500 }): SetaLigada | null {
  if (!rostos.length) return null;
  const cx = cartao.x + cartao.w / 2, cy = cartao.y + cartao.h / 2;
  const caixas = rostos.map((r) => ({ r, c: caixaJusta(r) }));
  const alvo = caixas.reduce((a, b) => (Math.hypot(b.c.x + b.c.w / 2 - cx, b.c.y + b.c.h / 2 - cy) < Math.hypot(a.c.x + a.c.w / 2 - cx, a.c.y + a.c.h / 2 - cy) ? b : a));
  // a pessoa se mexe durante o cartão: o alvo é a UNIÃO das caixas dela em todos os quadros da janela (as que estão perto da caixa alvo), para a seta nunca tocar o rosto em nenhum quadro
  const perto = caixas.filter(({ c }) => Math.abs(c.x + c.w / 2 - (alvo.c.x + alvo.c.w / 2)) < 260 && Math.abs(c.y + c.h / 2 - (alvo.c.y + alvo.c.h / 2)) < 260).map((b) => b.c);
  const x0u = Math.min(...perto.map((c) => c.x)), y0u = Math.min(...perto.map((c) => c.y)), x1u = Math.max(...perto.map((c) => c.x + c.w)), y1u = Math.max(...perto.map((c) => c.y + c.h));
  const F: Retangulo = { x: x0u, y: y0u, w: x1u - x0u, h: y1u - y0u };
  // o ponto do cartão voltado para o rosto: o meio do lado de baixo (rosto abaixo) ou de cima (rosto acima), senão o do lado
  const abaixo = F.y >= cartao.y + cartao.h - 10, acima = F.y + F.h <= cartao.y + 10;
  // cartão e pessoa sem separação vertical (um ao lado do outro ou sobrepostos): sem seta (a de lado ficava solta, "traço solto" da auditoria)
  if (!abaixo && !acima) return null;
  // sai da borda do cartão (10 px fora dele) e pelo lado direito, onde o texto de cartão alinhado à esquerda não chega: a seta nunca cruza as letras
  const ax = cartao.x + cartao.w * 0.82;
  const A = abaixo ? { x: ax, y: cartao.y + cartao.h + 10 } : { x: ax, y: cartao.y - 10 };
  // o ponto da caixa justa mais perto de A, recuado GAP para fora, na direção de A
  const T = { x: Math.min(Math.max(A.x, F.x), F.x + F.w), y: Math.min(Math.max(A.y, F.y), F.y + F.h) };
  const dx = A.x - T.x, dy = A.y - T.y, L = Math.hypot(dx, dy);
  if (L < 1) return null;
  const E = { x: T.x + (dx / L) * GAP, y: T.y + (dy / L) * GAP };
  if (Math.hypot(E.x - A.x, E.y - A.y) < COMPRIMENTO_MIN) return null;
  const x0 = Math.min(A.x, E.x) - MARGEM_DA_CAIXA, y0 = Math.min(A.y, E.y) - MARGEM_DA_CAIXA;
  const rect: Retangulo = { x: Math.round(x0), y: Math.round(y0), w: Math.round(Math.abs(A.x - E.x) + 2 * MARGEM_DA_CAIXA), h: Math.round(Math.abs(A.y - E.y) + 2 * MARGEM_DA_CAIXA) };
  if (rect.x < area.x0 || rect.y < area.y0 || rect.x + rect.w > area.x1 || rect.y + rect.h > area.y1) return null;
  // a caixa da seta não encosta no rosto de ninguém (caixa justa e partes sagradas)
  for (const { r, c } of caixas) if (intersecta(rect, c) || partesSagradas(r).some((p) => intersecta(rect, p))) return null;
  if (intersecta(rect, cartao)) {
    // a caixa pode tocar o cartão de onde a seta nasce; só importa que o desenho não cubra o texto: a linha começa na borda dele
  }
  const curva = { w: rect.w, h: rect.h, x1: A.x - rect.x, y1: A.y - rect.y, x2: E.x - rect.x, y2: E.y - rect.y };
  return { rect, elemento: { modelo: "seta_ligada", curva } };
}
