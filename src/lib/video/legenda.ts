// Legenda queimada e gancho na tela (Rodada 7): blocos de 2 a 4 palavras no tempo do vídeo FINAL (depois dos
// trechos e do aparar) e o arquivo .ass que o render da Forja queima com o ffmpeg (filtro ass). A prévia da tela
// usa os mesmos blocos (blocosDaLegenda), para o que o founder vê ser o que sai no MP4.
// Cinco estilos (ESTILOS_LEGENDA): destaque (palavra falada na cor da marca, padrão), frase (frase limpa), caixa
// (fundo atrás), salta (karaokê com escala) e discreta (pequena, no pé da área segura). Tamanhos, cores e posições
// vêm da tabela única estilos-legenda.ts (a mesma da prévia). Tudo dentro da área segura do Reels.
import { MAX_GANCHO_MS, RENDER, trechosFinais, type EdicaoVideo, type EstiloLegenda, type Palavra, type Transcricao, type Trecho } from "./contrato";
import { ESCALAS_LEGENDA } from "./estilos-edicao";
import { posicaoDaLegenda, type PosicaoDaLegenda } from "./legenda-posicao";
import { ehLigacao, receitaDeLegenda, visualDaReceita, type ReceitaDeLegenda, type VisualResolvido } from "./legenda-catalogo";
import { posicaoDoGancho, type PosicaoDoGancho } from "./gancho-posicao";
import type { RostosNoFinal } from "./rosto-quadros";
import { blocoCabe, contraste, LARGURA_SEGURA_CQW, larguraEstimada, corDaFaixa, corDaFalada, indiceDoGrifo, layoutDaCapa, PAUSA_FECHA_BLOCO_MS, posicoesPx, PX_POR_CQW, SEGURA_BLOCO_MS, TINTA, VISUAL_CAPA, VISUAL_LEGENDA, visualDoGancho, type VisualDoGancho } from "./estilos-legenda";
import { ehNumero } from "./ritmo";

// ---------- Tempo do original -> tempo do vídeo final ----------

/** Onde `ms` do original cai no vídeo final; null quando o instante foi cortado. */
export function paraTempoFinal(ms: number, trechos: Trecho[]): number | null {
  let base = 0;
  for (const t of trechos) {
    if (ms >= t.ini_ms && ms < t.fim_ms) return base + (ms - t.ini_ms);
    base += t.fim_ms - t.ini_ms;
  }
  return null;
}

export interface PalavraFinal {
  /** Posição em transcricao.palavras (a mesma das correções). */
  indice: number;
  texto: string;
  ini_ms: number;
  fim_ms: number;
}

/**
 * As palavras que aparecem no vídeo final, com as correções do founder aplicadas ("" apaga) e os tempos já no
 * final. A palavra fica quando o MEIO dela cai num trecho (a mesma regra da prévia); a parte que passa do corte é
 * aparada ao trecho.
 */
export function palavrasFinais(edicao: Pick<EdicaoVideo, "trechos" | "aparar" | "legenda">, t: Pick<Transcricao, "palavras">): PalavraFinal[] {
  const trechos = trechosFinais(edicao);
  const correcao = new Map(edicao.legenda.correcoes.map((c) => [c.indice, c.texto]));
  const out: PalavraFinal[] = [];
  t.palavras.forEach((p: Palavra, indice) => {
    const texto = (correcao.has(indice) ? correcao.get(indice)! : p.texto).trim();
    if (!texto) return;
    const fimP = Math.max(p.fim_ms, p.ini_ms);
    const meio = (p.ini_ms + fimP) / 2;
    const dura = fimP - p.ini_ms;
    // Fica na legenda a palavra que o vídeo mantém: o meio dela no trecho, ou boa parte dela (o corte posto no
    // silêncio de verdade pode cair no meio da palavra esticada pela transcrição: "Eu" na banca de vídeos 2).
    const fica = (tr: { ini_ms: number; fim_ms: number }) => {
      if (meio >= tr.ini_ms && meio < tr.fim_ms) return true;
      const dentro = Math.min(fimP, tr.fim_ms) - Math.max(p.ini_ms, tr.ini_ms);
      return dura > 0 && (dentro >= dura * 0.4 || dentro >= 200);
    };
    let base = 0;
    for (const tr of trechos) {
      if (fica(tr)) {
        const ini = base + (Math.max(p.ini_ms, tr.ini_ms) - tr.ini_ms);
        const fim = base + (Math.min(Math.max(p.fim_ms, p.ini_ms + 1), tr.fim_ms) - tr.ini_ms);
        out.push({ indice, texto, ini_ms: ini, fim_ms: Math.max(fim, ini + 1) });
        return;
      }
      base += tr.fim_ms - tr.ini_ms;
    }
  });
  return out;
}

// ---------- Blocos ----------

export interface BlocoLegenda {
  ini_ms: number;
  fim_ms: number;
  palavras: PalavraFinal[];
  /** Banca 12: bloco de UMA palavra de impacto, tantas vezes maior que a letra da legenda. */
  impacto?: number;
}

/** Quantas palavras cabem por bloco no estilo (tabela única); a largura é conferida por blocoCabe. */
export function limitesDoBloco(estilo: EstiloLegenda, palavrasPorBloco: number): { palavras: number } {
  return { palavras: VISUAL_LEGENDA[estilo].max_palavras(palavrasPorBloco) };
}

export { PAUSA_FECHA_BLOCO_MS, SEGURA_BLOCO_MS };

/**
 * `janelaMs` (Rodada 14B, claude-shorts: 600 a 1.500 ms por página): o bloco fecha antes de passar desse tempo entre o
 * começo da 1ª palavra e o fim da última. `escala`: tamanho da legenda do estilo de edição (a largura muda).
 */
export function blocosDaLegenda(palavras: PalavraFinal[], estilo: EstiloLegenda, palavrasPorBloco: number, op: { janelaMs?: number; escala?: number; /** Banca 12: índice da palavra (transcrição) → escala do impacto. */ impactos?: ReadonlyMap<number, number> } = {}): BlocoLegenda[] {
  const doEstilo = limitesDoBloco(estilo, palavrasPorBloco);
  // Com estilo de edição, a página tem no máximo 5 palavras (claude-shorts: 1 a 5), mesmo na frase limpa.
  const lim = op.janelaMs !== undefined ? { palavras: Math.min(doEstilo.palavras, 5) } : doEstilo;
  const escala = op.escala ?? 1;
  const blocos: BlocoLegenda[] = [];
  let atual: PalavraFinal[] = [];
  const fechar = () => {
    if (atual.length) blocos.push({ ini_ms: atual[0].ini_ms, fim_ms: atual[atual.length - 1].fim_ms, palavras: atual });
    atual = [];
  };
  for (let i = 0; i < palavras.length; i++) {
    const p = palavras[i];
    const esc = op.impactos?.get(p.indice);
    if (esc) { fechar(); blocos.push({ ini_ms: p.ini_ms, fim_ms: p.fim_ms, palavras: [p], impacto: esc }); continue; }
    const ant = atual[atual.length - 1];
    // Fecha antes de passar do número de palavras, da largura segura (no salta, 3 viram 2 quando não cabem numa
    // linha) ou numa pausa.
    const naoCabe = ant && !blocoCabe([...atual, p].map((x) => x.texto), estilo, escala);
    const longo = ant && op.janelaMs !== undefined && p.fim_ms - atual[0].ini_ms > op.janelaMs;
    if (ant && (atual.length >= lim.palavras || naoCabe || longo || p.ini_ms - ant.fim_ms > PAUSA_FECHA_BLOCO_MS)) fechar();
    atual.push(p);
    // Fim de frase fecha o bloco; vírgula também, se o bloco já tem 2 palavras (não deixa a vírgula no meio).
    if (/[.!?…]$/.test(p.texto) || (/[,;:]$/.test(p.texto) && atual.length >= 2)) fechar();
  }
  fechar();
  // Cada bloco segura um pouco depois da última palavra, sem invadir o próximo.
  for (let i = 0; i < blocos.length; i++) {
    const prox = blocos[i + 1]?.ini_ms ?? Infinity;
    blocos[i].fim_ms = Math.min(blocos[i].fim_ms + SEGURA_BLOCO_MS, prox);
  }
  return blocos;
}

// ---------- ASS ----------

function rgb(hex: string): [number, number, number] {
  const n = parseInt(hex.replace("#", ""), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Cor ASS (&HAABBGGRR). `alfa` 0 = opaco, 255 = transparente. */
export function corAss(hex: string, alfa = 0): string {
  const [r, g, b] = rgb(hex);
  const h = (n: number) => n.toString(16).padStart(2, "0").toUpperCase();
  return `&H${h(alfa)}${h(b)}${h(g)}${h(r)}`;
}

/** Opacidade 0..1 (CSS) para o alfa do ASS (0 opaco, 255 transparente). */
export const alfaAss = (opacidade: number) => Math.round((1 - Math.min(1, Math.max(0, opacidade))) * 255);
const px = (cqw: number) => Math.round(cqw * PX_POR_CQW);

const { largura: W, altura: H } = RENDER;

interface EstiloAss {
  nome: string;
  tamanho: number;
  primaria: string;
  contorno: string;
  fundo: string;
  negrito: boolean;
  borda: 1 | 3;
  espessura: number;
  sombra: number;
  alinhamento: number;
  margemV: number;
}

function linhaEstilo(fonte: string, e: EstiloAss): string {
  const pos = posicoesPx();
  return `Style: ${e.nome},${fonte},${e.tamanho},${e.primaria},&H000000FF,${e.contorno},${e.fundo},${e.negrito ? -1 : 0},0,0,0,100,100,0,0,${e.borda},${e.espessura},${e.sombra},${e.alinhamento},${pos.esquerda},${pos.direita},${e.margemV},1`;
}

/**
 * Os estilos do .ass a partir da tabela única: "Legenda" (base acima da área segura, centrada entre as laterais
 * seguras) e "Gancho" (por padrão, caixa branca no alto; com estilo de edição, o visual do viral: visualDoGancho).
 * Caixa do libass (BorderStyle 3): a folga é a espessura da borda, e a margem compensa para a caixa ficar onde a
 * prévia a desenha. "GanchoGrifo": a mesma letra e posição do gancho, sempre com caixa, para o marca-texto da palavra
 * grifada (camada de cima, só a palavra visível).
 */
export function estilosAss(estilo: EstiloLegenda, op: { escala?: number; gancho?: VisualDoGancho; /** Rodada 22: margem vertical da legenda pela posição do rosto (legenda-posicao.ts). */ margemV?: number; /** Banca 8: o gancho por análise do rosto (gancho-posicao.ts): topo do bloco e fator da letra. */ ganchoMargemV?: number; ganchoEscala?: number } = {}): { legenda: EstiloAss; gancho: EstiloAss; grifo: EstiloAss | null } {
  const v = VISUAL_LEGENDA[estilo];
  const pos = posicoesPx();
  const folga = v.caixa ? px(v.caixa.folga) : 0;
  const legenda: EstiloAss = {
    nome: "Legenda",
    tamanho: px(v.tamanho * (op.escala ?? 1)),
    primaria: corAss(v.cor),
    contorno: v.caixa ? corAss(v.caixa.cor, alfaAss(v.caixa.opacidade)) : corAss(TINTA),
    fundo: v.caixa ? corAss(v.caixa.cor, alfaAss(v.caixa.opacidade)) : corAss("#000000", alfaAss(0.45)),
    negrito: v.negrito,
    borda: v.caixa ? 3 : 1,
    espessura: v.caixa ? folga : px(v.contorno),
    sombra: v.caixa ? 0 : v.sombra ? 3 : 0,
    alinhamento: 2,
    margemV: op.margemV ?? pos.legendaBase(estilo) + folga,
  };
  const g = op.gancho ?? visualDoGancho(null, "");
  const folgaG = g.caixa ? px(g.caixa.folga) : 0;
  const gancho: EstiloAss = {
    nome: "Gancho",
    tamanho: px(g.tamanho * (op.ganchoEscala ?? 1)),
    primaria: corAss(g.cor),
    contorno: g.caixa ? corAss(g.caixa.cor, alfaAss(g.caixa.opacidade)) : corAss(TINTA),
    fundo: g.caixa ? corAss(g.caixa.cor, alfaAss(g.caixa.opacidade)) : corAss("#000000", alfaAss(0.5)),
    negrito: true,
    borda: g.caixa ? 3 : 1,
    espessura: g.caixa ? folgaG : Math.max(px(g.contorno), g.sombra ? 2 : 0),
    sombra: g.caixa ? 0 : g.sombra ? 4 : 0,
    alinhamento: 8,
    margemV: (op.ganchoMargemV ?? pos.ganchoTopoEm(g.abaixo_do_topo)) + folgaG,
  };
  const grifo: EstiloAss | null = g.grifo?.modo === "marca-texto" && g.grifo.caixa
    ? { ...gancho, nome: "GanchoGrifo", primaria: corAss(g.grifo.cor), contorno: corAss(g.grifo.caixa), fundo: corAss(g.grifo.caixa), borda: 3, espessura: px(1), sombra: 0 }
    : null;
  return { legenda, gancho, grifo };
}

/** h:mm:ss.cc */
export function tempoAss(ms: number): string {
  const cs = Math.max(0, Math.round(ms / 10));
  const h = Math.floor(cs / 360000);
  const m = Math.floor((cs % 360000) / 6000);
  const s = Math.floor((cs % 6000) / 100);
  return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${String(cs % 100).padStart(2, "0")}`;
}

/** Texto seguro para o ASS: chaves e barra invertida viram texto comum, quebra de linha vira espaço. */
export function textoAss(s: string): string {
  return s.replace(/\\/g, "/").replace(/\{/g, "(").replace(/\}/g, ")").replace(/\s+/g, " ").trim();
}

function evento(ini: number, fim: number, estilo: string, texto: string, camada = 0, margemV = 0): string {
  return `Dialogue: ${camada},${tempoAss(ini)},${tempoAss(Math.max(fim, ini + 10))},${estilo},,0,0,${margemV},,${texto}`;
}

/**
 * Eventos de um bloco: um por palavra nos estilos que destacam a palavra falada; um só nos outros. `chave`: índices
 * (transcricao) das palavras-chave (número, palavra grifada do gancho), que ficam 12% maiores e, nos estilos sem
 * destaque da falada, na cor da marca.
 */
function eventosDoBloco(b: BlocoLegenda, estilo: EstiloLegenda, corMarca: string, chave: Set<number> = new Set(), margemV = 0): string[] {
  const v = VISUAL_LEGENDA[estilo];
  const corChave = corAss(corDaFalada(corMarca, estilo));
  // Banca 12: a palavra de impacto aparece sozinha, em escala de 2 a 5x, na cor de acento, no instante em que é dita
  if (b.impacto) {
    const p = b.palavras[0];
    const pc = Math.round(b.impacto * 100);
    return [evento(b.ini_ms, b.fim_ms, "Legenda", `{\\fscx${pc}\\fscy${pc}\\1c${corChave}}${textoAss(p.texto.replace(/[.,;:!?…]+$/, ""))}`, 0, margemV)];
  }
  const txt = (p: PalavraFinal) => (chave.has(p.indice) ? `{\\fscx112\\fscy112${v.destaque ? "" : `\\1c${corChave}`}}${textoAss(p.texto)}{\\r}` : textoAss(p.texto));
  if (!v.destaque) return [evento(b.ini_ms, b.fim_ms, "Legenda", b.palavras.map(txt).join(" "), 0, margemV)];
  const cor = corAss(corDaFalada(corMarca, estilo));
  const futuras = v.opacidade_futuras < 1 ? `{\\alpha&H${alfaAss(v.opacidade_futuras).toString(16).padStart(2, "0").toUpperCase()}&}` : "";
  const escala = Math.round(v.escala_falada * 100);
  // Um evento por janela de palavra, sem sobreposição (o fim de um é o começo do próximo): dois eventos ao mesmo
  // tempo na mesma camada o libass empilha um em cima do outro. Palavra de duração zero (o whisper às vezes dá)
  // não ganha janela própria: a próxima assume.
  return b.palavras.flatMap((p, i) => {
    const ini = i === 0 ? b.ini_ms : Math.max(p.ini_ms, b.ini_ms);
    const fim = i === b.palavras.length - 1 ? b.fim_ms : Math.min(b.palavras[i + 1].ini_ms, b.fim_ms);
    if (Math.round(fim / 10) <= Math.round(ini / 10)) return [];
    const texto = b.palavras
      .map((q, j) => {
        if (j < i) return txt(q);
        if (j > i) return futuras ? `${futuras}${txt(q)}{\\r}` : txt(q);
        // salta: a palavra falada cresce até a escala da tabela em 160 ms (como a transição da prévia).
        const esc = chave.has(q.indice) ? Math.max(escala, 112) : escala;
        const efeito = esc !== 100 ? (escala !== 100 ? `\\t(0,160,\\fscx${esc}\\fscy${esc})` : `\\fscx${esc}\\fscy${esc}`) : "";
        return `{\\1c${cor}${efeito}}${textoAss(q.texto)}{\\r}`;
      })
      .join(" ");
    return [evento(ini, fim, "Legenda", texto, 0, margemV)];
  });
}

/** Palavras do vídeo final que são palavra-chave: número, e as palavras do gancho grifadas quando ditas. */
export function palavrasChave(ps: PalavraFinal[], grifadas: string[] = []): Set<number> {
  const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
  const g = new Set(grifadas.map(norm).filter((x) => x.length >= 3 || /\d/.test(x)));
  return new Set(ps.filter((p) => ehNumero(p.texto) || g.has(norm(p.texto))).map((p) => p.indice));
}

/** O texto do gancho em palavras (com a caixa alta do estilo) e a palavra grifada. */
export function palavrasDoGancho(texto: string, visual: Pick<VisualDoGancho, "caixa_alta" | "grifo">, grifoPedido?: string): { palavras: string[]; grifo: number; grifoAte: number } {
  const palavras = textoAss(visual.caixa_alta ? texto.toLocaleUpperCase("pt-BR") : texto).split(" ").filter(Boolean);
  if (!visual.grifo) return { palavras, grifo: -1, grifoAte: -1 };
  // banca 13: a parte grifada que a edição pede (1 a 3 palavras seguidas do próprio gancho); se não achar, o grifo automático
  const n = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
  const pedido = (grifoPedido ?? "").split(/\s+/).map(n).filter(Boolean);
  if (pedido.length && pedido.length <= 3) {
    const ps = palavras.map(n);
    for (let i = 0; i + pedido.length <= ps.length; i++) if (pedido.every((w, k) => ps[i + k] === w)) return { palavras, grifo: i, grifoAte: i + pedido.length - 1 };
  }
  const g = indiceDoGrifo(palavras);
  return { palavras, grifo: g, grifoAte: g };
}

/** Eventos do gancho: a linha (com a palavra grifada na cor) e, no marca-texto, a camada de cima só com a palavra. */
function eventosDoGancho(texto: string, fimMs: number, visual: VisualDoGancho, estilos: ReturnType<typeof estilosAss>, grifoPedido?: string): string[] {
  const { palavras, grifo, grifoAte } = palavrasDoGancho(texto, visual, grifoPedido);
  if (!palavras.length) return [];
  const pos = visual.posicao === "centro" ? `\\an5\\pos(${W / 2},${Math.round(H * 0.4)})` : "";
  const abre = `{\\fad(0,150)${pos}}`;
  const cor = visual.grifo?.modo === "cor" ? corAss(visual.grifo.cor) : null;
  const linha = palavras.map((p, i) => (i >= grifo && i <= grifoAte && grifo >= 0 && cor ? `{\\1c${cor}}${p}{\\r}` : p)).join(" ");
  const out = [evento(0, fimMs, "Gancho", `${abre}${linha}`, 1)];
  if (estilos.grifo && grifo >= 0) {
    const some = "{\\1a&HFF&\\3a&HFF&\\4a&HFF&}";
    const aparece = "{\\1a&H00&\\3a&H00&}";
    const antes = palavras.slice(0, grifo).join(" ");
    const depois = palavras.slice(grifo + 1).join(" ");
    out.push(evento(0, fimMs, "GanchoGrifo", `${abre}${some}${antes ? `${antes} ` : ""}${aparece}${palavras[grifo]}${some}${depois ? ` ${depois}` : ""}`, 2));
  }
  return out;
}

/**
 * O .ass do vídeo final: o gancho na tela (0 a gancho_tela.fim_ms, estilo "Gancho") e a legenda no estilo escolhido,
 * com os tempos já depois dos cortes e do aparar. A Forja passa ao ffmpeg (filtro ass, com a pasta da fonte da marca).
 * Com estilo de edição (Rodada 14B): tamanho e janela da legenda, palavra-chave e o gancho com a letra e o grifo do
 * viral. Sem ele, igual a antes.
 */
/** Banca 8: onde o gancho fica pelo rosto dos primeiros segundos (acima do cabelo, senão abaixo do queixo); null sem rosto medido ou sem gancho. */
export function posicaoDoGanchoDaEdicao(edicao: EdicaoVideo, rostos: readonly RostosNoFinal[] | undefined): PosicaoDoGancho | null {
  const g = edicao.gancho_tela;
  if (!rostos?.length || !g.texto.trim() || /\[[^\]]*\]/.test(g.texto)) return null;
  const visual = visualDoGancho(edicao.estilo_edicao, edicao.legenda.cor_destaque);
  return posicaoDoGancho(rostos, { texto: g.texto, tamanhoPx: px(visual.tamanho), topoPadraoPx: posicoesPx().ganchoTopoEm(visual.abaixo_do_topo), fimMs: Math.min(g.fim_ms, MAX_GANCHO_MS), condensada: /condensed|oswald|anton|bebas/i.test(visual.fonte ?? ""), caixaAlta: visual.caixa_alta });
}

/**
 * Banca 12 (Reel DeK988mxoYq, hierarquia de escala): as palavras de impacto da edição → índice → escala, limitada para a palavra caber inteira na largura segura (letra mínima de 40 px);
 * a palavra que não cabe com pelo menos 2x some do mapa (a legenda normal a mostra).
 */
export function mapaDeImpactos(edicao: Pick<EdicaoVideo, "legenda" | "estilo_edicao">, finais: readonly PalavraFinal[], estilo: EstiloLegenda, escala: number): Map<number, number> {
  const m = new Map<number, number>();
  const base = VISUAL_LEGENDA[estilo].tamanho * escala;
  for (const im of edicao.legenda.impactos ?? []) {
    const w = finais.find((p) => p.indice === im.indice);
    if (!w) continue;
    const texto = w.texto.replace(/[.,;:!?…]+$/, "");
    const cabe = (LARGURA_SEGURA_CQW * 0.94) / Math.max(0.1, larguraEstimada(texto, base));
    const e = Math.min(im.escala, cabe);
    if (e >= 2) m.set(im.indice, Math.round(e * 10) / 10);
  }
  return m;
}

/**
 * Banca 12 (auditoria dos virais, §C2): a FRASE DE IMPACTO fica em outra camada e outra altura que a legenda comum, que continua rodando com o grifo. A frase tem até 3 palavras (a palavra de impacto
 * e as que a seguem, até a pontuação), dura 0,8 a 1,2 s, escala de 1,5 a 2,7x a letra da legenda (a última palavra do vídeo, sozinha, pode mais) e mantém o grifo: a palavra falada na cor de acento,
 * as outras em branco. Contraste do acento >= 4,5:1 contra o contorno escuro.
 */
export interface FraseDeImpacto { ini_ms: number; fim_ms: number; palavras: PalavraFinal[]; escala: number }
/** Escala mínima da palavra de impacto dentro da própria legenda (a 2ª linha grande no alto foi vetada pelo Bruno, banca 14). */
export const IMPACTO_NA_LEGENDA = 1.2;
export const CONTORNO_ESCURO = "#0F1316";
export const CONTRASTE_MINIMO_DO_IMPACTO = 4.5;
/** O acento do grifo garantido a 4,5:1 sobre o contorno escuro (clareia na direção do branco). */
export function corDeImpacto(corMarca: string, estilo: EstiloLegenda): string {
  let c = corDaFalada(corMarca, estilo);
  for (let i = 0; i < 20 && contraste(c, CONTORNO_ESCURO) < CONTRASTE_MINIMO_DO_IMPACTO; i++) {
    const n = [1, 3, 5].map((k) => parseInt(c.slice(k, k + 2), 16)).map((x) => Math.min(255, Math.round(x + (255 - x) * 0.12)));
    c = `#${n.map((x) => x.toString(16).padStart(2, "0")).join("")}`.toUpperCase();
  }
  return c;
}
export function frasesDeImpacto(edicao: Pick<EdicaoVideo, "legenda">, finais: readonly PalavraFinal[], estilo: EstiloLegenda, escalaBase: number, op: { escalaMax?: number; duracaoS?: number } = {}): FraseDeImpacto[] {
  const base = VISUAL_LEGENDA[estilo].tamanho * escalaBase;
  const out: FraseDeImpacto[] = [];
  for (const im of edicao.legenda.impactos ?? []) {
    const k = finais.findIndex((p) => p.indice === im.indice);
    if (k < 0) continue;
    let ps: PalavraFinal[] = [];
    for (let j = k; j < finais.length && ps.length < 3; j++) { ps.push(finais[j]); if (/[.,;:!?…]$/.test(finais[j].texto)) break; }
    for (;;) {
      const texto = ps.map((p) => p.texto.replace(/[.,;:!?…]+$/, "")).join(" ");
      const alvo = Math.min(op.escalaMax ?? 5, ps.length === 1 ? Math.min(5, im.escala) : Math.min(2.7, Math.max(1.5, im.escala)));
      const cabe = (LARGURA_SEGURA_CQW * 0.94) / Math.max(0.1, larguraEstimada(texto, base));
      const e = Math.round(Math.min(alvo, cabe) * 10) / 10;
      if (e >= (ps.length === 1 ? 2 : 1.5)) {
        const ini = ps[0].ini_ms;
        out.push({ ini_ms: ini, fim_ms: Math.min(ini + 1200, Math.max(ps[ps.length - 1].fim_ms, ini + Math.max(800, Math.min(1200, (op.duracaoS ?? 0) * 1000)))), palavras: ps, escala: e });
        break;
      }
      if (ps.length <= 1) break;
      ps = ps.slice(0, -1);
    }
  }
  return out;
}

// ---------- Banca 12: as receitas de legenda do catálogo dos virais ----------

/** O corpo da letra (Fontsize do .ass) da receita: a altura de linha medida nos virais / 0,8. */
export const corpoDaReceita = (r: ReceitaDeLegenda, tamanhoPct = 100): number => Math.round((r.linhaPx / 0.8) * (tamanhoPct / 100));
/** O fator de escala sobre o estilo "destaque" (8,5 cqw) que dá o corpo da receita; as contas de bloco e de posição seguem usando o estilo base. */
export const escalaDaReceita = (r: ReceitaDeLegenda, tamanhoPct = 100): number => corpoDaReceita(r, tamanhoPct) / px(VISUAL_LEGENDA.destaque.tamanho);

const alfaTag = (opacidade: number) => `\\alpha&H${alfaAss(opacidade).toString(16).padStart(2, "0").toUpperCase()}&`;
const fonteTag = (f: { ass: string }) => `\\fn${f.ass.replace(/,/g, " ")}\\b${f.ass === "Inter" ? 1 : 0}`;

/** Os estilos .ass da receita: "Legenda" (fonte, corpo, caixa, contorno), "Impacto" (a frase de impacto, sem caixa) e "Pilula" (BorderStyle 3 só na palavra falada). */
function estilosDaReceita(r: ReceitaDeLegenda, v: VisualResolvido, base: EstiloAss, tamanhoPct = 100): { legenda: EstiloAss; impacto: EstiloAss; pilula: EstiloAss | null; fonte: string } {
  const corpo = corpoDaReceita(r, tamanhoPct);
  const caixa = v.caixa;
  const legenda: EstiloAss = {
    ...base, nome: "Legenda", tamanho: corpo, primaria: corAss(r.corTexto), negrito: r.fonte.negrito,
    borda: caixa ? 3 : 1, espessura: caixa ? Math.round(corpo * 0.3) : r.contornoPx, sombra: !caixa && r.sombra ? 3 : 0,
    contorno: caixa ? corAss(caixa.cor, alfaAss(caixa.opacidade)) : corAss(TINTA), fundo: caixa ? corAss(caixa.cor, alfaAss(caixa.opacidade)) : corAss("#000000", alfaAss(0.45)),
  };
  const impacto: EstiloAss = { ...legenda, nome: "Impacto", borda: 1, espessura: Math.max(3, r.contornoPx), sombra: 3, contorno: corAss(TINTA), fundo: corAss("#000000", alfaAss(0.5)) };
  const pilula: EstiloAss | null = v.pilula ? { ...legenda, nome: "Pilula", borda: 3, espessura: Math.round(corpo * 0.16), primaria: corAss(v.pilula.texto), contorno: corAss(v.pilula.fundo), fundo: corAss(v.pilula.fundo), sombra: 0 } : null;
  return { legenda, impacto, pilula, fonte: textoAss(r.fonte.ass).replace(/,/g, " ") };
}

/**
 * Os eventos de um bloco da receita: um por janela de palavra falada. O grifo é constante: a palavra falada naquele instante, pelo mecanismo da receita (cor, escala, peso, pílula, luz...), nunca artigo ou
 * conector (essa palavra fica no estado base). Estados: futura → falada → já falada.
 */
function eventosDaReceita(b: BlocoLegenda, r: ReceitaDeLegenda, v: VisualResolvido, op: { margemV: number; conceitos: ReadonlySet<number>; primeiro: boolean; ultimo: boolean; forcas?: ReadonlyMap<number, number> }): string[] {
  const g = r.grifo;
  const acento = corAss(v.acento);
  const texto = (p: PalavraFinal) => textoAss(r.caixaAlta ? p.texto.toUpperCase() : p.texto);
  const out: string[] = [];
  b.palavras.forEach((p, i) => {
    const ini = i === 0 ? b.ini_ms : Math.max(p.ini_ms, b.ini_ms);
    const fim = i === b.palavras.length - 1 ? b.fim_ms : Math.min(b.palavras[i + 1].ini_ms, b.fim_ms);
    if (Math.round(fim / 10) <= Math.round(ini / 10)) return;
    const corre = (q: PalavraFinal, j: number, tagsExtra = ""): string => {
      const estado = j < i ? "ja" : j === i ? "falada" : "futura";
      // grifo CONSTANTE (Bruno): toda palavra falada é grifada; só nas receitas que AUMENTAM a palavra (escala) o artigo/conector fica no estado base, para não crescer um "de"
      const lig = (g.mecanismo === "escala_peso" || g.mecanismo === "cor_escala") && ehLigacao(q.texto);
      const tags: string[] = [];
      if (r.fonteLeve) tags.push(fonteTag(r.fonteLeve));
      if (r.fonteConceito && op.conceitos.has(q.indice)) tags.push(`${fonteTag(r.fonteConceito)}\\i1`);
      if (g.opacidadeFuturas < 1 && estado === "futura") tags.push(alfaTag(g.opacidadeFuturas));
      if (g.mecanismo === "opacidade" && estado !== "falada") tags.push(alfaTag(g.opacidadeJa));
      if (estado === "falada" && !lig) {
        if (g.mecanismo === "cor" || g.mecanismo === "acumula") tags.push(`\\1c${acento}`);
        if (g.mecanismo === "cor_escala") { const e = /\d/.test(q.texto) ? 140 : Math.round(g.escalaFalada * 100); tags.push(`\\1c${acento}\\fscx${e}\\fscy${e}`); }
        if (g.mecanismo === "escala_peso") tags.push(`${fonteTag(r.fonte)}\\1c${acento}\\fscx100\\fscy100`);
        if (g.mecanismo === "peso" && r.fonteForte) tags.push(fonteTag(r.fonteForte));
        if (g.mecanismo === "peso_cor" && r.fonteForte) tags.push(`${fonteTag(r.fonteForte)}\\1c${acento}`);
      }
      if (g.mecanismo === "escala_peso" && (estado !== "falada" || lig)) { const e = Math.round(100 / g.escalaFalada); tags.push(`\\fscx${e}\\fscy${e}`); }
      // banca 14 (Bruno: "legenda que muda conforme a força da palavra e o tom de voz"): a palavra falada com mais volume cresce, a dita baixinho encolhe um pouco (sinal: RMS da fala, forca-palavra.ts)
      const fo = estado === "falada" && !lig ? op.forcas?.get(q.indice) : undefined;
      if (fo && Math.abs(fo - 1) >= 0.04) { const base = g.mecanismo === "cor_escala" ? (/\d/.test(q.texto) ? 140 : Math.round(g.escalaFalada * 100)) : 100; const e = Math.round(base * fo); tags.push(`\\fscx${e}\\fscy${e}`); }
      return `{\\r${tags.join("")}${tagsExtra}}${texto(q)}`;
    };
    const entrada = r.entrada === "blur" && op.primeiro && i === 0 ? "\\blur6\\t(0,250,\\blur0)" : "";
    const fade = r.entrada === "fade" ? (op.primeiro && i === 0 ? "\\fad(200,0)" : op.ultimo && i === b.palavras.length - 1 ? "\\fad(0,200)" : "") : "";
    const linha = b.palavras.map((q, j) => `${corre(q, j, j === 0 ? entrada + fade : "")}${j < b.palavras.length - 1 ? " " : ""}`).join("");
    out.push(evento(ini, fim, "Legenda", linha, 0, op.margemV));
    if (g.mecanismo === "pilula" && v.pilula) {
      const so = b.palavras.map((q, j) => `{\\r${j === i ? "" : "\\alpha&HFF&\\3a&HFF&\\4a&HFF&"}}${texto(q)}${j < b.palavras.length - 1 ? " " : ""}`).join("");
      out.push(evento(ini, fim, "Pilula", so, 1, op.margemV));
    }
  });
  return out;
}

/** A posição da legenda (legenda-posicao.ts) de cada bloco, pelo rosto na janela dele (±300 ms); sem rosto na janela, a posição de sempre. */
/** Banca 10: os elementos do vídeo (no relógio final): a legenda cede o lugar a eles (o elemento tem prioridade sobre o lugar; a legenda só muda de posição). */
export interface ElementoParaLegenda { ini_ms: number; fim_ms: number; rect: { x: number; y: number; w: number; h: number } }
export function posicoesDaLegenda(edicao: EdicaoVideo, t: Transcricao, rostos: readonly RostosNoFinal[], elementos: readonly ElementoParaLegenda[] = []): { ini_ms: number; fim_ms: number; pos: PosicaoDaLegenda }[] {
  const { estilo, palavras_por_bloco } = edicao.legenda;
  const ee = edicao.estilo_edicao;
  const rec = edicao.legenda.receita ? receitaDeLegenda(edicao.legenda.receita) : undefined;
  const escala = rec ? escalaDaReceita(rec, edicao.legenda.tamanho_pct) : ee ? ESCALAS_LEGENDA[ee.legenda_tamanho] : 1;
  const finais = palavrasFinais(edicao, t);
  const blocos = blocosDaLegenda(finais, estilo, palavras_por_bloco, ee ? { janelaMs: ee.legenda_janela_ms, escala } : {});
  const gp = posicaoDoGanchoDaEdicao(edicao, rostos);
  return blocos.map((b) => {
    const janela = rostos.filter((r) => r.t_ms >= b.ini_ms - 300 && r.t_ms <= b.fim_ms + 300);
    const noGancho = b.ini_ms < MAX_GANCHO_MS;
    const evitar = [
      ...(noGancho && gp ? [{ y0: gp.y0 - 12, y1: gp.y1 + 12 }] : []),
      ...elementos.filter((e) => !(e.rect.w >= 1080 && e.rect.h >= 1920) && e.ini_ms < b.fim_ms + 100 && e.fim_ms > b.ini_ms - 100).map((e) => ({ y0: e.rect.y - 16, y1: e.rect.y + e.rect.h + 16 })),
    ];
    // o bloco de impacto é UMA palavra grande: a altura é a de uma linha na escala dele (o `escala` da altura vale para max_linhas linhas)
    const escalaDoBloco = b.impacto ? (escala * b.impacto) / VISUAL_LEGENDA[estilo].max_linhas : escala;
    const pos = posicaoDaLegenda(janela, { estilo, escala: escalaDoBloco, duranteOGancho: noGancho && (!gp || gp.onde !== "abaixo_do_queixo"), ...(edicao.legenda.posicao === "peito" ? { preferePeito: true } : {}), ...(evitar.length ? { evitar } : {}) });
    // Margem em passos de 20 px: a legenda não treme de um bloco para o outro por causa de uma diferença pequena.
    return { ini_ms: b.ini_ms, fim_ms: b.fim_ms, pos: { ...pos, margemV: Math.round(pos.margemV / 20) * 20 } };
  });
}

export function legendaAss(edicao: EdicaoVideo, t: Transcricao, op: { /** Banca 10: os elementos do B-roll (a legenda cede o lugar). */ elementos?: readonly ElementoParaLegenda[]; margemV?: number; /** Rodada 22: o rosto por quadro; cada bloco leva a margem dele (abaixo do queixo, ou acima da cabeça). */ rostos?: readonly RostosNoFinal[]; /** Banca 14: o fator de escala por força da palavra (índice da palavra → 0,9 a 1,3). */ forcas?: ReadonlyMap<number, number> } = {}): string {
  const { estilo, cor_destaque, fonte, palavras_por_bloco } = edicao.legenda;
  const ee = edicao.estilo_edicao;
  const rec = edicao.legenda.receita ? receitaDeLegenda(edicao.legenda.receita) : undefined;
  const vr = rec ? visualDaReceita(rec, cor_destaque) : null;
  const escala = rec ? escalaDaReceita(rec, edicao.legenda.tamanho_pct) : ee ? ESCALAS_LEGENDA[ee.legenda_tamanho] : 1;
  const visual = visualDoGancho(ee, cor_destaque);
  const gp = posicaoDoGanchoDaEdicao(edicao, op.rostos);
  const estilos = estilosAss(estilo, { escala, gancho: visual, ...(op.margemV !== undefined ? { margemV: op.margemV } : {}), ...(gp ? { ganchoMargemV: gp.margemV, ganchoEscala: gp.escala } : {}) });
  const estilosR = rec && vr ? estilosDaReceita(rec, vr, estilos.legenda, edicao.legenda.tamanho_pct) : null;
  const finais = palavrasFinais(edicao, t);
  // banca 12: a legenda comum NUNCA é trocada pela frase de impacto (camada própria, abaixo); o grifo segue em todas as palavras
  const blocos = blocosDaLegenda(finais, estilo, palavras_por_bloco, ee ? { janelaMs: ee.legenda_janela_ms, escala } : {});
  const g = edicao.gancho_tela;
  const ganchoValido = !!g.texto.trim() && !/\[[^\]]*\]/.test(g.texto);
  const doGancho = ganchoValido ? palavrasDoGancho(g.texto, visual) : null;
  const chave = ee?.palavra_chave ? palavrasChave(finais, doGancho && doGancho.grifo >= 0 ? [doGancho.palavras[doGancho.grifo]] : []) : new Set<number>();
  const duracao = trechosFinais(edicao).reduce((s, x) => s + x.fim_ms - x.ini_ms, 0);
  const fonteAss = textoAss(fonte).replace(/,/g, " ");
  const fonteGancho = visual.fonte ? textoAss(visual.fonte).replace(/,/g, " ") : fonteAss;
  const linhas = [
    "[Script Info]",
    "; vozel.ai: legenda e gancho do vídeo final",
    "ScriptType: v4.00+",
    `PlayResX: ${W}`,
    `PlayResY: ${H}`,
    "WrapStyle: 0",
    "ScaledBorderAndShadow: yes",
    "YCbCr Matrix: TV.709",
    "",
    "[V4+ Styles]",
    "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
    ...(rec && vr ? [linhaEstilo(estilosR!.fonte, estilosR!.legenda), linhaEstilo(estilosR!.fonte, estilosR!.impacto), ...(estilosR!.pilula ? [linhaEstilo(estilosR!.fonte, estilosR!.pilula)] : [])] : [linhaEstilo(fonteAss, estilos.legenda)]),
    linhaEstilo(fonteGancho, estilos.gancho),
    ...(estilos.grifo ? [linhaEstilo(fonteGancho, estilos.grifo)] : []),
    "",
    "[Events]",
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
  ];
  // Gancho vazio (a tela pede "Escreva o gancho") ou ainda com lacuna do modelo ("[tema]"): nada na tela.
  if (ganchoValido && duracao > 0) linhas.push(...eventosDoGancho(g.texto, Math.min(g.fim_ms, duracao), visual, estilos, g.grifo));
  const porBloco = op.rostos?.length ? posicoesDaLegenda(edicao, t, op.rostos, op.elementos ?? []) : null;
  const conceitos = new Set(edicao.legenda.conceitos ?? []);
  // Banca 14 (Bruno, 13/10): NUNCA uma segunda linha de texto grande no alto repetindo a legenda. A palavra de impacto cresce DENTRO da própria legenda (a escala por força da palavra, mínimo IMPACTO_NA_LEGENDA) e leva o grifo.
  const frases = rec && !rec.impacto.existe ? [] : frasesDeImpacto(edicao, finais, estilo, escala, rec ? { escalaMax: rec.impacto.escalaMax, duracaoS: rec.impacto.duracaoS } : {});
  const forcasLegenda = new Map<number, number>(op.forcas ?? []);
  for (const f of frases) for (const p of f.palavras) forcasLegenda.set(p.indice, Math.max(forcasLegenda.get(p.indice) ?? 1, IMPACTO_NA_LEGENDA));
  blocos.forEach((b, i) => {
    const margemV = porBloco?.[i] && porBloco[i].pos.onde !== "padrao" ? porBloco[i].pos.margemV : 0;
    linhas.push(...(rec && vr ? eventosDaReceita(b, rec, vr, { margemV, conceitos, primeiro: i === 0 || b.ini_ms - blocos[i - 1].fim_ms > 400, ultimo: i === blocos.length - 1 || blocos[i + 1].ini_ms - b.fim_ms > 400, ...(forcasLegenda.size ? { forcas: forcasLegenda } : {}) }) : eventosDoBloco(b, estilo, cor_destaque, chave, margemV)));
  });
  return linhas.join("\n") + "\n";
}

/**
 * O .ass da capa (P2): o título em linhas, cada uma numa faixa na cor da marca (texto escuro ou claro conforme a
 * faixa), Montserrat 900, acima da cabeça sem cobrir os olhos (layoutDaCapa, com o rosto medido; sem medida, a
 * VISUAL_CAPA.centro_pct da altura). Vai sobre o quadro já recortado e tratado
 * (filtroDaCapa). Título vazio ou com lacuna "[..]": sem texto.
 */
export function capaAss(edicao: Pick<EdicaoVideo, "capa" | "legenda">): string {
  const W = RENDER.largura;
  const H = RENDER.altura;
  const texto = edicao.capa.texto.trim();
  // O rosto medido vale só para o quadro em que foi medido.
  const rosto = edicao.capa.rosto && edicao.capa.rosto.quadro_ms === edicao.capa.quadro_ms ? edicao.capa.rosto : null;
  const { linhas, tamanho, centro_pct } = layoutDaCapa(/\[[^\]]*\]/.test(texto) ? "" : textoAss(texto), rosto);
  const { faixa, texto: corTexto } = corDaFaixa(edicao.legenda.cor_destaque);
  const px = Math.round(tamanho * PX_POR_CQW);
  const folga = Math.round(VISUAL_CAPA.faixa.folga * PX_POR_CQW);
  const passo = Math.round(px * VISUAL_CAPA.entrelinha);
  const centro = Math.round((centro_pct / 100) * H);
  const inicio = centro - Math.round(((linhas.length - 1) * passo) / 2);
  // BorderStyle 3: caixa opaca atrás de cada linha, na cor do contorno, com a folga como espessura.
  const estilo = `Style: Capa,${VISUAL_CAPA.fonte},${px},${corAss(corTexto)},&H000000FF,${corAss(faixa)},${corAss(faixa)},-1,0,0,0,100,100,0,0,3,${folga},0,5,0,0,0,1`;
  return [
    "[Script Info]",
    "; vozel.ai: capa",
    "ScriptType: v4.00+",
    `PlayResX: ${W}`,
    `PlayResY: ${H}`,
    "WrapStyle: 2",
    "ScaledBorderAndShadow: yes",
    "YCbCr Matrix: TV.709",
    "",
    "[V4+ Styles]",
    "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
    estilo,
    "",
    "[Events]",
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
    ...linhas.map((l, i) => `Dialogue: 0,0:00:00.00,0:00:05.00,Capa,,0,0,0,,{\\an5\\pos(${W / 2},${inicio + i * passo})\\b${VISUAL_CAPA.peso}}${l}`),
  ].join("\n") + "\n";
}
