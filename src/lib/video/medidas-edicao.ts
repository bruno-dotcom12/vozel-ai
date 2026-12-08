// Medidas da edição (Rodada 14B): o que a máquina mede bem, separado do que é opinião (lição do dissect). Servem para
// comparar antes x depois no acervo e de régua para o juiz de vídeo. Puro, sem ffmpeg: mede o PLANO da edição (o
// render segue o plano).
// Honestidade (auditoria da R14B): a faixa de 15 a 35 por minuto do dissect é de CORTES (troca de plano) de Reels
// reais. Um punch-in de 1,08 a 1,15x no mesmo plano não é corte, e o plano de movimento foi desenhado para derrubar o
// tempo parado; por isso os dois saem separados aqui: `cortes_min` (jump cuts entre trechos, o único comparável à
// faixa) e os punch-ins à parte. Na legenda, o código já impõe até 5 palavras e a janela da fala; o que ele NÃO impõe e
// vale medir é o tempo real da página na tela (com a folga em que ela segura) e a velocidade de leitura.
import { trechosFinais, type EdicaoVideo, type Transcricao } from "./contrato";
import { ESCALAS_LEGENDA } from "./estilos-edicao";
import { receitaDeLegenda } from "./legenda-catalogo";
import { blocosDaLegenda, escalaDaReceita, mapaDeImpactos, palavrasDoGancho, palavrasFinais } from "./legenda";
import { visualDoGancho } from "./estilos-legenda";
import { planoDeMovimento } from "./movimento";

/** Cortes (troca de plano) por minuto nos Reels que seguram (dissect). Só `cortes_min` se compara a isto. */
export const FAIXA_CORTES_MIN = { min: 15, max: 35 } as const;
export const FAIXA_PALAVRAS_PAGINA = { min: 1, max: 5 } as const;
/** Tempo de uma página da legenda na tela (claude-shorts). */
export const FAIXA_TELA_MS = { min: 600, max: 1500 } as const;
/** Acima disto (caracteres por segundo de tela) a página é difícil de ler inteira. */
export const CPS_LIMITE = 20;

export interface MedidasEdicao {
  duracao_s: number;
  /** Cortes de fala (jump cuts entre trechos) por minuto do vídeo final: o número comparável à faixa do dissect. */
  cortes_min: number;
  /** Instante do 1º corte (s); null sem nenhum. */
  primeiro_corte_s: number | null;
  /** Maior tempo sem corte (s), com ou sem zoom. */
  maior_sem_corte_s: number;
  /** Punch-ins (zoom de ênfase no mesmo plano) e quantos por minuto. NÃO são cortes. */
  punch_ins: number;
  /** Cortes que trocam o enquadre (aberto/fechado) no próprio corte (Rodada 15). Já contados em `cortes_min`. */
  cortes_com_enquadre: number;
  punch_ins_min: number;
  /** Trocas de enquadre por minuto: cortes + entrada e saída de cada zoom (o que o plano de movimento mexe). */
  trocas_enquadre_min: number;
  /** 1ª troca de enquadre (corte ou zoom), em s; null sem nenhuma. */
  primeira_troca_s: number | null;
  /** Maior tempo com o enquadre parado (sem corte e sem zoom), em s. */
  maior_parado_s: number;
  /** Palavras faladas por minuto no vídeo final. */
  palavras_min: number;
  /** Palavras por página da legenda (média). Até 5 é imposto pelo código com estilo de edição. */
  palavras_pagina: number;
  /** Páginas com 1 a 5 palavras e fala até 1.500 ms (imposto pelo código com estilo: confere a regra, não prova nada). */
  paginas_na_faixa_pct: number;
  /** Duração média da FALA de uma página (ms), da 1ª palavra ao fim da última. */
  pagina_ms: number;
  /** Tempo real da página na tela (ms; mediana), com a folga em que segura até a próxima. Não é imposto pelo código. */
  tela_ms: number;
  /** Páginas que piscam (menos de 600 ms na tela) e que demoram (mais de 1.500 ms), em %. */
  tela_curta_pct: number;
  tela_longa_pct: number;
  /** Velocidade de leitura: caracteres por segundo de tela (mediana) e páginas acima de CPS_LIMITE, em %. */
  cps: number;
  cps_alto_pct: number;
}

const r1 = (n: number) => Math.round(n * 10) / 10;
const mediana = (v: number[]) => (v.length ? [...v].sort((a, b) => a - b)[Math.floor(v.length / 2)] : 0);
const pct = (n: number, de: number) => (de ? Math.round((100 * n) / de) : 0);

/** Maior intervalo entre marcos (com 0 e a duração nas pontas). */
function maiorVao(marcos: number[], duracao: number): number {
  const m = [0, ...marcos, duracao];
  return m.slice(1).reduce((x, v, i) => Math.max(x, v - m[i]), 0);
}

export function medirEdicao(e: EdicaoVideo, t: Pick<Transcricao, "palavras">): MedidasEdicao {
  const duracao = trechosFinais(e).reduce((s, x) => s + x.fim_ms - x.ini_ms, 0);
  const min = Math.max(duracao, 1) / 60000;
  const visual = visualDoGancho(e.estilo_edicao, e.legenda.cor_destaque);
  const g = palavrasDoGancho(e.gancho_tela.texto, visual);
  const plano = planoDeMovimento(e, t, { grifadas: g.grifo >= 0 ? [g.palavras[g.grifo]] : [] });
  const punch = plano.zooms.filter((z) => !z.seco);
  const finais = palavrasFinais(e, t);
  const ee = e.estilo_edicao;
  // com receita escolhida o corpo é o da receita × o tamanho do founder, o mesmo cálculo do render
  const rec = e.legenda.receita ? receitaDeLegenda(e.legenda.receita) : undefined;
  const escalaLeg = rec ? escalaDaReceita(rec, e.legenda.tamanho_pct) : ee ? ESCALAS_LEGENDA[ee.legenda_tamanho] : 1;
  const impactos = mapaDeImpactos(e, finais, e.legenda.estilo, escalaLeg);
  const blocos = blocosDaLegenda(finais, e.legenda.estilo, e.legenda.palavras_por_bloco, { ...(ee ? { janelaMs: ee.legenda_janela_ms, escala: escalaLeg } : {}), ...(impactos.size ? { impactos } : {}) });
  // Fala da página = da 1ª palavra ao fim da última; tela = o bloco inteiro (segura depois da última palavra).
  const fala = blocos.map((b) => b.palavras[b.palavras.length - 1].fim_ms - b.palavras[0].ini_ms);
  const tela = blocos.map((b) => b.fim_ms - b.ini_ms);
  const cps = blocos.map((b, i) => b.palavras.map((p) => p.texto).join(" ").length / Math.max(tela[i], 1) * 1000);
  const naFaixa = blocos.filter((b, i) => b.palavras.length >= FAIXA_PALAVRAS_PAGINA.min && b.palavras.length <= FAIXA_PALAVRAS_PAGINA.max && fala[i] <= FAIXA_TELA_MS.max).length;
  return {
    duracao_s: r1(duracao / 1000),
    cortes_min: r1(plano.cortes_ms.length / min),
    primeiro_corte_s: plano.cortes_ms.length ? r1(plano.cortes_ms[0] / 1000) : null,
    maior_sem_corte_s: r1(maiorVao(plano.cortes_ms, duracao) / 1000),
    punch_ins: punch.length,
    punch_ins_min: r1(punch.length / min),
    cortes_com_enquadre: plano.cortes_ms.filter((c) => plano.zooms.some((z) => z.seco && (z.ini_ms === c || z.fim_ms === c))).length,
    trocas_enquadre_min: r1(plano.mudancas_ms.length / min),
    primeira_troca_s: plano.mudancas_ms.length ? r1(plano.mudancas_ms[0] / 1000) : null,
    maior_parado_s: r1(maiorVao(plano.mudancas_ms, duracao) / 1000),
    palavras_min: Math.round(finais.length / min),
    palavras_pagina: blocos.length ? r1(finais.length / blocos.length) : 0,
    paginas_na_faixa_pct: pct(naFaixa, blocos.length),
    pagina_ms: fala.length ? Math.round(fala.reduce((s, x) => s + x, 0) / fala.length) : 0,
    tela_ms: Math.round(mediana(tela)),
    tela_curta_pct: pct(tela.filter((x) => x < FAIXA_TELA_MS.min).length, tela.length),
    tela_longa_pct: pct(tela.filter((x) => x > FAIXA_TELA_MS.max).length, tela.length),
    cps: r1(mediana(cps)),
    cps_alto_pct: pct(cps.filter((x) => x > CPS_LIMITE).length, cps.length),
  };
}
