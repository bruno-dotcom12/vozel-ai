// Rodada 22: as metas dos virais medidas no vídeo final. Sai do plano (cortes de fala, zooms e imagens), sem render. Zoom e corte por baixo de uma imagem em tela cheia não contam
// (ninguém vê); cada imagem conta duas trocas (entra e sai). Meia tela e janela deixam a pessoa à vista; tela cheia a esconde.
import { JANELA_BROLL } from "../janela";
import type { ElementoNoVideo } from "../tarefa-midia";
import { caixaDoRosto, cobreOlhosOuBoca, intersecta } from "../layout-rosto";
import type { RostosNoFinal } from "../rosto-quadros";
import type { Layout } from "./plano";

/** Metade mais viral dos 59 Reels lidos pela Forja (relatório de 11/10): 15,4 trocas por minuto, parada mediana 7,7 s, 58% com imagem, 49% com a pessoa. Metas do Bruno: ~15 trocas por minuto, uma mudança a cada ~5 s (banca 3: retenção; era 8 s), ~56%. */
export const METAS_VIRAIS = { trocas_por_min_min: 15, maior_parada_max_ms: 5000, pct_imagem: { min: 50, max: 60 }, pct_pessoa_min: 45 } as const;

export interface EntradaDeMedidas {
  duracao_ms: number;
  cortes_ms: number[];
  zooms: { ini_ms: number; fim_ms: number; seco?: boolean }[];
  insercoes: { ini_ms: number; fim_ms: number; cobertura: Layout }[];
  /** Rodada 22: os elementos animados também são troca de imagem (entram e saem). */
  elementos?: { ini_ms: number; fim_ms: number }[];
}
export interface MedidasDeImagens {
  trocas_por_min: number;
  maior_parada_ms: number;
  pct_imagem: number;
  pct_pessoa: number;
  /** Maior tempo seguido sem a pessoa na tela (só a tela cheia a esconde; tela cheia emendada conta junta). */
  maior_ausencia_ms: number;
  /** Rodada 22 (retenção): % das janelas de 5 s (de 1 em 1 s) em que nada muda na tela: corte, zoom, imagem ou elemento. */
  pct_janelas_5s_sem_mudanca: number;
}

const r1 = (n: number) => Math.round(n * 10) / 10;

function janelasParadas(trocas: readonly number[], duracao_ms: number): number {
  let total = 0;
  let paradas = 0;
  for (let ini = 0; ini + 5000 <= duracao_ms; ini += 1000) {
    total++;
    if (!trocas.some((t) => t > ini && t < ini + 5000)) paradas++;
  }
  return total ? r1((100 * paradas) / total) : 0;
}

export function medirImagens(e: EntradaDeMedidas): MedidasDeImagens {
  const cheias = e.insercoes.filter((i) => i.cobertura === "tela_cheia");
  const escondido = (t: number) => cheias.some((i) => t > i.ini_ms && t < i.fim_ms);
  const trocas = [
    ...e.cortes_ms.filter((t) => !escondido(t)),
    ...e.zooms.flatMap((z) => [z.ini_ms, z.fim_ms]).filter((t) => t > 0 && t < e.duracao_ms && !escondido(t)),
    ...e.insercoes.flatMap((i) => [i.ini_ms, i.fim_ms]),
    ...(e.elementos ?? []).flatMap((x) => [x.ini_ms, x.fim_ms]).filter((t) => !escondido(t)),
  ].sort((a, b) => a - b);
  const marcos = [0, ...trocas, e.duracao_ms];
  const parada = marcos.slice(1).reduce((m, x, i) => Math.max(m, x - marcos[i]), 0);
  const soma = (l: { ini_ms: number; fim_ms: number }[]) => l.reduce((s, i) => s + i.fim_ms - i.ini_ms, 0);
  const min = Math.max(e.duracao_ms, 1) / 60_000;
  const cheiasOrdenadas = [...cheias].sort((a, b) => a.ini_ms - b.ini_ms);
  let ausencia = 0;
  let fimAnterior = -Infinity;
  let inicioDoBloco = 0;
  for (const i of cheiasOrdenadas) {
    if (i.ini_ms > fimAnterior) inicioDoBloco = i.ini_ms;
    fimAnterior = Math.max(fimAnterior, i.fim_ms);
    ausencia = Math.max(ausencia, fimAnterior - inicioDoBloco);
  }
  return {
    trocas_por_min: r1(trocas.length / min),
    maior_parada_ms: parada,
    pct_imagem: r1((100 * soma(e.insercoes)) / Math.max(e.duracao_ms, 1)),
    pct_pessoa: r1(100 - (100 * soma(cheias)) / Math.max(e.duracao_ms, 1)),
    maior_ausencia_ms: ausencia,
    pct_janelas_5s_sem_mudanca: janelasParadas(trocas, e.duracao_ms),
  };
}

const MEIA_TELA = { x: 0, y: 0, w: 1080, h: 960 };
const JANELA = { x: JANELA_BROLL.x, y: JANELA_BROLL.y, w: JANELA_BROLL.largura, h: JANELA_BROLL.altura };

/**
 * "Rosto coberto = 0 quadros" (Bruno, 11/10): em quantos quadros amostrados (5 por segundo) alguma imagem em meia tela ou janela, ou algum elemento, toca olhos ou boca de um rosto
 * detectado. A tela cheia não conta: é corte limpo, a pessoa nem aparece.
 */
export function medirRostoCoberto(e: { duracao_ms: number; rostos: readonly RostosNoFinal[]; insercoes: readonly { ini_ms: number; fim_ms: number; cobertura: Layout }[]; elementos: readonly Pick<ElementoNoVideo, "ini_ms" | "fim_ms" | "rect">[]; /** Rodada 22: a banda da legenda (sempre na tela) também conta como cobertura (bandaDaLegenda). */ legenda?: { x: number; y: number; w: number; h: number }; /** A legenda bloco a bloco (a banda de cada bloco no tempo dele). */ legendaBlocos?: { ini_ms: number; fim_ms: number; x: number; y: number; w: number; h: number }[]; passo_ms?: number }): { quadros: number; cobertos: number } {
  const passo = e.passo_ms ?? 200;
  let quadros = 0;
  let cobertos = 0;
  for (let t = 0; t < e.duracao_ms; t += passo) {
    const amostra = e.rostos.filter((r) => r.t_ms <= t + passo).slice(-1)[0];
    if (!amostra?.rostos.length) continue;
    if (e.insercoes.some((i) => i.cobertura === "tela_cheia" && t >= i.ini_ms && t < i.fim_ms)) continue; // a pessoa nem aparece
    if (e.elementos.some((x) => t >= x.ini_ms && t < x.fim_ms && x.rect.w >= 1080 && x.rect.h >= 1920)) continue; // banca 5: elemento em tela cheia (fundo da marca) também é corte limpo
    quadros++;
    // Banca 6: imagem em meia tela ou janela e elemento NÃO podem tocar a caixa ampliada do rosto (cabelo, testa, queixo, pescoço, margem de 8%); a legenda aprovada segue medida em olhos e boca.
    const sobre = [
      ...e.insercoes.filter((i) => t >= i.ini_ms && t < i.fim_ms).map((i) => (i.cobertura === "meia_tela" ? MEIA_TELA : JANELA)),
      ...e.elementos.filter((x) => t >= x.ini_ms && t < x.fim_ms).map((x) => x.rect),
    ];
    const legendas = [...(e.legenda ? [e.legenda] : []), ...(e.legendaBlocos ?? []).filter((b) => t >= b.ini_ms && t < b.fim_ms)];
    if (sobre.some((o) => amostra.rostos.some((r) => intersecta(o, caixaDoRosto(r)))) || (legendas.length && cobreOlhosOuBoca(legendas, amostra.rostos))) cobertos++;
  }
  return { quadros, cobertos };
}

/** O tempo com imagem OU elemento na tela (a união dos intervalos) e a fração do vídeo. */
export function tempoComImagemOuElemento(duracao_ms: number, imagens: readonly { ini_ms: number; fim_ms: number }[], elementos: readonly { ini_ms: number; fim_ms: number }[]): { ms: number; pct: number } {
  const todos = [...imagens, ...elementos].sort((a, b) => a.ini_ms - b.ini_ms);
  let ms = 0;
  let fim = -Infinity;
  for (const x of todos) {
    const ini = Math.max(x.ini_ms, fim);
    if (x.fim_ms > ini) ms += x.fim_ms - ini;
    fim = Math.max(fim, x.fim_ms);
  }
  return { ms, pct: r1((100 * ms) / Math.max(duracao_ms, 1)) };
}
