// Rodada 14 (volta final da arte): quanto da área útil de uma lâmina ficou vazio. Conta o que tem conteúdo: a mancha
// de cada texto (volta 1 do juiz: cada parágrafo é um bloco da largura da sua linha mais longa, pela largura real da
// fonte; a sobra da caixa não conta mais como cheia), as imagens, os traços (aspas, logo) e os blocos de cor menores
// que a área (lado da comparação, bloco do número, faixa da lista); o fundo e o cartão que contêm a área inteira não
// contam. A regra da planta é que nenhuma
// lâmina passe de ~35% vazio sem intenção (o print, que é o app sobre o fundo puro, é intencional).
// Puro (sem Node, sem React).
import { linhasDoDesenho, manchaDoTexto, type Diagrama, type Ret, type TextoDesenho } from "./diagrama";

/** Teto de área vazia não intencional numa lâmina (fração da área útil). */
export const VAZIO_MAXIMO = 0.35;

const contem = (a: Ret, b: Ret) => a.x <= b.x + 1 && a.y <= b.y + 1 && a.x + a.w >= b.x + b.w - 1 && a.y + a.h >= b.y + b.h - 1;

/** Fração vazia da área útil (0 a 1), numa grade de `passo` px. Sem área útil no diagrama: a lâmina inteira. */
export function fracaoVazia(d: Diagrama, passo = 6): number {
  const u: Ret = d.util ?? { x: 0, y: 0, w: d.w, h: d.h };
  const cols = Math.max(1, Math.floor(u.w / passo));
  const rows = Math.max(1, Math.floor(u.h / passo));
  const cheio = new Uint8Array(cols * rows);
  const pinta = (r: Ret) => {
    const x0 = Math.max(0, Math.floor((r.x - u.x) / passo));
    const y0 = Math.max(0, Math.floor((r.y - u.y) / passo));
    const x1 = Math.min(cols, Math.ceil((r.x + r.w - u.x) / passo));
    const y1 = Math.min(rows, Math.ceil((r.y + r.h - u.y) / passo));
    for (let y = y0; y < y1; y++) if (x1 > x0) cheio.fill(1, y * cols + x0, y * cols + x1);
  };
  for (const e of d.elementos) {
    if (e.tipo === "caixa" && contem(e, u)) continue;
    if (e.tipo === "texto") {
      // O texto conta pelas linhas que a letra cobre (o fim curto de cada linha e a sobra da caixa ficam vazios).
      for (const r of manchaDoTexto(e)) pinta({ x: e.x + r.x, y: e.y + r.y, w: r.w, h: r.h });
      continue;
    }
    pinta(e);
  }
  let n = 0;
  for (const v of cheio) n += v;
  return 1 - n / cheio.length;
}

/**
 * Pares de textos que se sobrepõem no desenho: alguma linha de um (a largura real da letra, na altura da linha) cruza
 * uma linha do outro em mais de 2 px nos dois eixos, ou sai da caixa reservada para ele. Título em cima do corpo, hora
 * em cima da mensagem, item em cima do item. A regra é zero. A caixa de cada texto reserva a altura do pior caso da
 * quebra (diagrama.ts, FOLGA_QUEBRA), e a pilha nunca põe um texto dentro da caixa do outro.
 */
export function sobreposicoes(d: Diagrama): [TextoDesenho, TextoDesenho][] {
  const ts = d.elementos.filter((e): e is TextoDesenho => e.tipo === "texto" && e.paragrafos.length > 0);
  const linhas = ts.map((t) => linhasDoDesenho(t).map((r) => ({ x: t.x + r.x, y: t.y + r.y, w: r.w, h: r.h })));
  const cruza = (A: Ret, B: Ret) => Math.min(A.x + A.w, B.x + B.w) - Math.max(A.x, B.x) > 2 && Math.min(A.y + A.h, B.y + B.h) - Math.max(A.y, B.y) > 2;
  const out: [TextoDesenho, TextoDesenho][] = [];
  for (let a = 0; a < ts.length; a++)
    for (let b = a + 1; b < ts.length; b++) {
      if (linhas[a].some((A) => cruza(A, ts[b]) && linhas[b].some((B) => cruza(A, B)))) out.push([ts[a], ts[b]]);
    }
  return out;
}

/** Textos cujas linhas (na largura real) passam da caixa reservada (o desenho quebraria uma linha a mais). */
export function estouros(d: Diagrama): TextoDesenho[] {
  return d.elementos.filter((e): e is TextoDesenho => {
    if (e.tipo !== "texto" || !e.paragrafos.length) return false;
    const ls = linhasDoDesenho(e);
    const fim = ls.length ? ls[ls.length - 1].y + ls[ls.length - 1].h : 0;
    return fim > e.h + 1 || ls.some((r) => r.x + r.w > e.w + 2);
  });
}
