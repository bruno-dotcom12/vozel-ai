// Rodada 22, banca 14 (Bruno: "pode": imagem/B-roll CHEIA curta, 1 a 3 s com a voz seguindo, pode cobrir o rosto; a regra de nunca tapar o rosto vale para elemento e legenda, não para troca de plano).
// Meta: rosto na tela ~30-50% do tempo (nos virais que ele gostou é 16%; hoje 91-100%). Aqui só se decide ONDE caberiam trechos cheios extras (as "vagas"); o que entra em cada vaga (imagem, clipe,
// recorte, elemento cheio) é decisão de quem gera. Regras duras: nada nos 2 s do gancho (o gancho fica sobre o rosto), a voz nunca para (é só troca de plano), a vaga começa e termina entre palavras e
// nunca em cima de uma janela protegida (CTA, entidade, número, item da lista). Puro.
import type { PalavraFinal } from "./legenda";

export interface Janela { ini_ms: number; fim_ms: number }
export interface Vaga extends Janela { duracao_ms: number }

export const ALVO_DE_ROSTO = { min: 0.3, max: 0.5 } as const;
export const VAGA_MIN_MS = 1000;
export const VAGA_MAX_MS = 3000;
const FOLGA_ENTRE_COBERTURAS_MS = 700;

const uniao = (js: readonly Janela[]): Janela[] => {
  const o = [...js].sort((a, b) => a.ini_ms - b.ini_ms);
  const out: Janela[] = [];
  for (const j of o) { const u = out[out.length - 1]; if (u && j.ini_ms <= u.fim_ms) u.fim_ms = Math.max(u.fim_ms, j.fim_ms); else out.push({ ...j }); }
  return out;
};

/** A fração do vídeo com o rosto na tela: o que sobra depois de tirar as janelas cheias (imagem, clipe, elemento em tela cheia). */
export function rostoNaTela(duracaoMs: number, cheias: readonly Janela[]): number {
  const coberto = uniao(cheias.map((j) => ({ ini_ms: Math.max(0, j.ini_ms), fim_ms: Math.min(duracaoMs, j.fim_ms) }))).reduce((s, j) => s + Math.max(0, j.fim_ms - j.ini_ms), 0);
  return duracaoMs > 0 ? 1 - coberto / duracaoMs : 1;
}

/**
 * As vagas extras para chegar ao alvo: trechos de 1 a 3 s entre palavras, fora do gancho, longe das coberturas que já existem (folga de 0,7 s) e das janelas protegidas, escolhidos de modo a
 * espalhar pelo vídeo (a cada passo, o maior vazio sem cobertura). Para quando o rosto cai ao teto do alvo (50%) ou não há mais vaga. `momentosSemExpressao` são trechos em que o rosto não carrega a
 * expressão (preferidos: quem pergunta usa o que o rosto diz pelo tom, a pausa, a ênfase), dados por quem chama; sem eles vale qualquer trecho livre.
 */
export function vagasDeCobertura(op: { palavras: readonly PalavraFinal[]; duracaoMs: number; fimGanchoMs: number; cheias: readonly Janela[]; protegidas: readonly Janela[]; alvoMax?: number; maximoDeVagas?: number; momentosSemExpressao?: readonly Janela[]; /** Nota da vaga (null = não serve): a vaga sem conteúdo bom não vira cobertura; as de nota maior vêm antes das de menor. */ nota?: (v: Vaga) => number | null }): Vaga[] {
  const alvo = op.alvoMax ?? ALVO_DE_ROSTO.max;
  const gancho = Math.max(op.fimGanchoMs, 2000);
  const ocupadas: Janela[] = [...op.cheias];
  const vagas: Vaga[] = [];
  const proibidas = uniao(op.protegidas);
  const livre = (j: Janela) =>
    j.ini_ms >= gancho && j.fim_ms <= op.duracaoMs - 800 &&
    !proibidas.some((p) => j.ini_ms < p.fim_ms && j.fim_ms > p.ini_ms) &&
    !ocupadas.some((c) => j.ini_ms < c.fim_ms + FOLGA_ENTRE_COBERTURAS_MS && j.fim_ms > c.ini_ms - FOLGA_ENTRE_COBERTURAS_MS);
  const limite = op.maximoDeVagas ?? 40;
  while (vagas.length < limite && rostoNaTela(op.duracaoMs, ocupadas) > alvo) {
    // candidatos: começa na palavra k e termina no fim da palavra mais próxima de 2 s depois (1 a 3 s), sempre entre palavras
    const cands: Vaga[] = [];
    for (let k = 0; k < op.palavras.length; k++) {
      const ini = op.palavras[k].ini_ms;
      if (ini < gancho) continue;
      let fim = -1;
      for (let m = k; m < op.palavras.length; m++) {
        const d = op.palavras[m].fim_ms - ini;
        if (d > VAGA_MAX_MS) break;
        if (d >= VAGA_MIN_MS) fim = op.palavras[m].fim_ms;
        if (d >= 2000) break;
      }
      if (fim > 0 && livre({ ini_ms: ini, fim_ms: fim })) { const c = { ini_ms: ini, fim_ms: fim, duracao_ms: fim - ini }; if (!op.nota || op.nota(c) !== null) cands.push(c); }
    }
    if (!cands.length) break;
    // o candidato mais longe de qualquer cobertura (espalha); empate: o que cai em momento sem expressão
    const dist = (c: Vaga) => Math.min(...ocupadas.map((o) => Math.max(o.ini_ms - c.fim_ms, c.ini_ms - o.fim_ms)), op.duracaoMs);
    const semExp = (c: Vaga) => (op.momentosSemExpressao ?? []).some((m) => c.ini_ms >= m.ini_ms && c.fim_ms <= m.fim_ms) ? 1 : 0;
    const nota = (c: Vaga) => (op.nota ? Math.floor((op.nota(c) ?? 0) / 4) : 0); // faixas de nota: dentro da mesma faixa vale o espalhamento
    cands.sort((a, b) => nota(b) - nota(a) || semExp(b) - semExp(a) || dist(b) - dist(a));
    const v = cands[0];
    vagas.push(v);
    ocupadas.push(v);
  }
  return vagas.sort((a, b) => a.ini_ms - b.ini_ms);
}
