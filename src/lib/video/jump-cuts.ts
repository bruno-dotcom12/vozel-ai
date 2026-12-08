// Rodada 22, banca 13 (Bruno: "jump cuts de verdade com zoom/variação de enquadre, nunca no meio de palavra, rosto livre"): o vídeo alterna o enquadre entre 1,0 e 1,15 a cada FRASE, trocando seco (degrau, sem rampa)
// no silêncio entre duas palavras. O zoom `seco` do render (tarefa-midia.ts, filtroDoZoom) faz a troca; aqui só se decide ONDE (no relógio do vídeo final) e se transforma o rosto medido para a posição que ele
// passa a ter no quadro ampliado (legenda, elementos e a conferência de rosto livre usam o rosto já transformado). Puro.
import { RENDER } from "./contrato";
import type { RostoEmPixels, RostosNoFinal } from "./rosto-quadros";

export interface PalavraDeTempo { texto: string; ini_ms: number; fim_ms: number }
export interface SaltoDeEnquadre { ini_ms: number; fim_ms: number; escala: number; seco: true }

const FIM_DE_FRASE = /[.!?…]["')\]]*$/;

/**
 * Os trechos em zoom (escala 1,15) alternados com os de enquadre normal. O corte cai no silêncio entre palavras (o meio do vazio, de pelo menos `silencioMinMs`), prefere o fim de frase, e cada trecho dura
 * entre `minMs` e `maxMs`. O gancho (até `fimGanchoMs`) fica no enquadre normal; o último trecho nunca termina colado no fim do vídeo.
 */
export function planoDeJumpCuts(palavras: readonly PalavraDeTempo[], op: { duracaoMs: number; fimGanchoMs: number; escala?: number; minMs?: number; maxMs?: number; silencioMinMs?: number; /** Janelas (relógio do vídeo final) em que o enquadre NÃO muda: elementos e itens ocupam o lugar que o rosto sem zoom deixa livre. */ evitar?: readonly { ini_ms: number; fim_ms: number }[]; folgaMs?: number }): SaltoDeEnquadre[] {
  const escala = op.escala ?? 1.15, minMs = op.minMs ?? 2600, maxMs = op.maxMs ?? 6500, silencio = op.silencioMinMs ?? 110;
  const cortes: { t: number; fraseFim: boolean; vazio: number }[] = [];
  for (let k = 0; k + 1 < palavras.length; k++) {
    const vazio = palavras[k + 1].ini_ms - palavras[k].fim_ms;
    const t = Math.round((palavras[k].fim_ms + palavras[k + 1].ini_ms) / 2);
    if (vazio >= silencio || (FIM_DE_FRASE.test(palavras[k].texto) && vazio >= 40)) cortes.push({ t, fraseFim: FIM_DE_FRASE.test(palavras[k].texto), vazio });
  }
  // fala sem pausa marcada (a transcrição cola as palavras): na falta de silêncio, o corte cai entre duas palavras, de preferência depois de pontuação (nunca no meio de palavra)
  const entrePalavras: { t: number; fraseFim: boolean; vazio: number }[] = [];
  for (let k = 0; k + 1 < palavras.length; k++) {
    const fim = FIM_DE_FRASE.test(palavras[k].texto), virgula = /[,;:]["')\]]*$/.test(palavras[k].texto);
    entrePalavras.push({ t: Math.round((palavras[k].fim_ms + palavras[k + 1].ini_ms) / 2), fraseFim: fim || virgula, vazio: Math.max(0, palavras[k + 1].ini_ms - palavras[k].fim_ms) + (fim ? 1000 : 0) });
  }
  const limite = op.duracaoMs - 1200;
  const escolhidos: number[] = [];
  let ultimo = Math.max(op.fimGanchoMs, 0);
  while (true) {
    const naJanela = (l: typeof cortes) => l.filter((c) => c.t >= ultimo + minMs && c.t <= Math.min(ultimo + maxMs, limite));
    const janela = naJanela(cortes).length ? naJanela(cortes) : naJanela(entrePalavras);
    if (!janela.length) break;
    const frases = janela.filter((c) => c.fraseFim);
    const alvo = (frases.length ? frases : janela).reduce((a, b) => (b.vazio > a.vazio ? b : a));
    escolhidos.push(alvo.t);
    ultimo = alvo.t;
  }
  // trechos: [gancho..c1] normal, [c1..c2] zoom, [c2..c3] normal, ...
  const folga = op.folgaMs ?? 400;
  const proibidas = (op.evitar ?? []).map((w) => ({ a: w.ini_ms - folga, b: w.fim_ms + folga }));
  const out: SaltoDeEnquadre[] = [];
  for (let k = 0; k < escolhidos.length; k += 2) {
    const ini = escolhidos[k];
    const fim = escolhidos[k + 1] ?? Math.min(op.duracaoMs - 1200, ini + maxMs);
    // o trecho em zoom é recortado pelas janelas proibidas; sobra só o que cabe entre elas (e dura pelo menos 900 ms)
    let livres = [{ a: ini, b: fim }];
    for (const w of proibidas) livres = livres.flatMap((l) => (w.b <= l.a || w.a >= l.b ? [l] : [{ a: l.a, b: Math.min(l.b, w.a) }, { a: Math.max(l.a, w.b), b: l.b }].filter((x) => x.b > x.a)));
    // as bordas novas (recorte pela janela proibida) caem no limite entre duas palavras, nunca no meio de uma
    const depois = (t: number) => entrePalavras.find((c) => c.t >= t)?.t ?? t;
    const antes = (t: number) => [...entrePalavras].reverse().find((c) => c.t <= t)?.t ?? t;
    for (const l of livres) {
      const a = l.a === ini ? l.a : depois(l.a), b = l.b === fim ? l.b : antes(l.b);
      if (b - a >= 900) out.push({ ini_ms: a, fim_ms: b, escala, seco: true });
    }
  }
  return out;
}

/** Onde o rosto (px do quadro 1080x1920) fica depois do zoom do render: crop centrado na largura e a 35% da sobra na altura, ampliado de volta ao quadro. */
export function rosto_com_zoom(r: RostoEmPixels, z: number): RostoEmPixels {
  const xo = (RENDER.largura / 2) * (1 - 1 / z);
  const yo = (RENDER.altura - RENDER.altura / z) * 0.35;
  const mapa = (p: { x: number; y: number; w: number; h: number } | null | undefined) => (p ? { x: (p.x - xo) * z, y: (p.y - yo) * z, w: p.w * z, h: p.h * z } : p ?? null);
  return { ...r, rosto: mapa(r.rosto)!, olhos: mapa(r.olhos) as RostoEmPixels["olhos"], boca: mapa(r.boca) as RostoEmPixels["boca"] };
}

/** Os rostos por quadro com a transformação do zoom nos instantes em que ele está ligado (para legenda, elementos e a conferência). */
export function zoomDosRostos(rostos: readonly RostosNoFinal[], saltos: readonly SaltoDeEnquadre[]): RostosNoFinal[] {
  return rostos.map((a) => {
    const z = saltos.find((s) => a.t_ms >= s.ini_ms && a.t_ms < s.fim_ms);
    return z ? { ...a, rostos: a.rostos.map((r) => rosto_com_zoom(r, z.escala)) } : { ...a };
  });
}
