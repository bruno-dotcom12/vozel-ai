// Roteiro de medição do teste Gemini x Claude (Rodada 7, 5b): compara a resposta de cada braço com o gabarito de cada
// Reel e resume por braço. Critérios (docs/rodada-7-teste-gemini-claude.md):
// - gancho falado e texto na tela dos 3 s: semelhança por palavra (1 - distância de edição / tamanho) >= 0,7;
// - cortes: F1 dos instantes com folga de 0,5 s >= 0,7 (e o erro no total, informativo);
// - ritmo: lento, médio ou rápido igual ao do gabarito (tirado dos cortes);
// - estilo de legenda: igual;
// - duração: erro <= 1 s;
// - virada: erro <= 2 s (sem virada no gabarito e na resposta conta como acerto);
// - custo (US$) e tempo (s) por Reel.
import type { AnaliseReel, EstiloLegendaReel } from "./pedido";

export interface GabaritoReel {
  id: string;
  duracao_s: number;
  /** Instantes das trocas de plano (automático pelo scdet; a pessoa revisa). */
  cortes_s: number[];
  /** Fala dos 3 primeiros segundos (automático pela transcrição; a pessoa revisa). */
  fala_3s: string | null;
  /** Preenchidos por uma pessoa olhando o vídeo. `undefined` = ainda não anotado (fica fora da conta). */
  texto_tela_3s?: string | null;
  estilo_legenda?: EstiloLegendaReel;
  virada_s?: number | null;
  revisado?: boolean;
}

export const LIMIAR_TEXTO = 0.7;
export const FOLGA_CORTE_S = 0.5;
export const LIMIAR_CORTES_F1 = 0.7;
export const FOLGA_DURACAO_S = 1;
export const FOLGA_VIRADA_S = 2;

export function palavras(s: string | null | undefined): string[] {
  return (s ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter(Boolean);
}

export function distanciaEdicao<T>(a: T[], b: T[]): number {
  let ant = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const atual = [i];
    for (let j = 1; j <= b.length; j++) atual[j] = Math.min(ant[j] + 1, atual[j - 1] + 1, ant[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    ant = atual;
  }
  return ant[b.length];
}

/** 0..1 por palavra. Os dois vazios = 1; um vazio e o outro não = 0. */
export function semelhanca(a: string | null | undefined, b: string | null | undefined): number {
  const pa = palavras(a);
  const pb = palavras(b);
  if (!pa.length && !pb.length) return 1;
  if (!pa.length || !pb.length) return 0;
  return Math.max(0, 1 - distanciaEdicao(pa, pb) / Math.max(pa.length, pb.length));
}

/** F1 dos instantes: cada corte do gabarito casa com no máximo um da resposta dentro da folga. Sem cortes nos dois = 1. */
export function f1Cortes(resposta: number[], gabarito: number[], folgaS = FOLGA_CORTE_S): { f1: number; precisao: number; revocacao: number } {
  if (!resposta.length && !gabarito.length) return { f1: 1, precisao: 1, revocacao: 1 };
  const usados = new Set<number>();
  let casados = 0;
  for (const g of [...gabarito].sort((a, b) => a - b)) {
    let melhor = -1;
    for (let i = 0; i < resposta.length; i++) {
      if (usados.has(i) || Math.abs(resposta[i] - g) > folgaS) continue;
      if (melhor < 0 || Math.abs(resposta[i] - g) < Math.abs(resposta[melhor] - g)) melhor = i;
    }
    if (melhor >= 0) {
      usados.add(melhor);
      casados++;
    }
  }
  const precisao = resposta.length ? casados / resposta.length : 0;
  const revocacao = gabarito.length ? casados / gabarito.length : 0;
  const f1 = precisao + revocacao ? (2 * precisao * revocacao) / (precisao + revocacao) : 0;
  return { f1, precisao, revocacao };
}

export function ritmoDosCortes(duracaoS: number, cortes: number): "lento" | "medio" | "rapido" {
  const plano = duracaoS / (cortes + 1);
  return plano < 2 ? "rapido" : plano < 5 ? "medio" : "lento";
}

export interface NotaReel {
  id: string;
  fala: { semelhanca: number; acerto: boolean } | null;
  texto_tela: { semelhanca: number; acerto: boolean } | null;
  cortes: { f1: number; erro_total: number | null; acerto: boolean };
  ritmo: { acerto: boolean };
  estilo: { acerto: boolean } | null;
  duracao: { erro_s: number | null; acerto: boolean };
  virada: { erro_s: number | null; acerto: boolean } | null;
  /** Acertos / critérios medidos (os ainda sem gabarito ficam fora). */
  nota: number;
}

export function pontuarReel(r: AnaliseReel, g: GabaritoReel): NotaReel {
  const sFala = semelhanca(r.gancho.fala, g.fala_3s);
  const fala = g.fala_3s === undefined ? null : { semelhanca: sFala, acerto: sFala >= LIMIAR_TEXTO };
  const sTela = semelhanca(r.gancho.texto_tela, g.texto_tela_3s);
  const texto_tela = g.texto_tela_3s === undefined ? null : { semelhanca: sTela, acerto: sTela >= LIMIAR_TEXTO };
  const { f1 } = f1Cortes(r.cortes.tempos_s, g.cortes_s);
  const cortes = { f1, erro_total: r.cortes.total === null ? null : Math.abs(r.cortes.total - g.cortes_s.length), acerto: f1 >= LIMIAR_CORTES_F1 };
  const ritmo = { acerto: r.cortes.ritmo === ritmoDosCortes(g.duracao_s, g.cortes_s.length) };
  const estilo = g.estilo_legenda === undefined ? null : { acerto: r.legenda.estilo === g.estilo_legenda };
  const erroDur = r.duracao_s === null ? null : Math.abs(r.duracao_s - g.duracao_s);
  const duracao = { erro_s: erroDur, acerto: erroDur !== null && erroDur <= FOLGA_DURACAO_S };
  let virada: NotaReel["virada"] = null;
  if (g.virada_s !== undefined) {
    if (g.virada_s === null) virada = { erro_s: null, acerto: r.virada.t_s === null };
    else {
      const e = r.virada.t_s === null ? null : Math.abs(r.virada.t_s - g.virada_s);
      virada = { erro_s: e, acerto: e !== null && e <= FOLGA_VIRADA_S };
    }
  }
  const medidos = [fala, texto_tela, cortes, ritmo, estilo, duracao, virada].filter((x): x is { acerto: boolean } => x !== null);
  return { id: g.id, fala, texto_tela, cortes, ritmo, estilo, duracao, virada, nota: medidos.filter((m) => m.acerto).length / medidos.length };
}

export interface ExecucaoReel {
  id: string;
  resposta: AnaliseReel | null;
  erro?: string | null;
  dolares: number;
  ms: number;
}

export interface ResumoBraco {
  braco: string;
  reels: number;
  falhas: number;
  /** % de acerto por critério (só onde há gabarito). */
  acerto: Record<"fala" | "texto_tela" | "cortes" | "ritmo" | "estilo" | "duracao" | "virada", number | null>;
  f1_cortes_medio: number;
  nota_media: number;
  custo_total_usd: number;
  custo_por_reel_usd: number;
  segundos_por_reel: number;
}

const pct = (xs: boolean[]) => (xs.length ? Math.round((xs.filter(Boolean).length / xs.length) * 100) : null);

/** Resume um braço. Reel que falhou (sem resposta) conta como erro em todos os critérios. */
export function resumirBraco(braco: string, execucoes: ExecucaoReel[], gabaritos: GabaritoReel[]): ResumoBraco {
  const g = new Map(gabaritos.map((x) => [x.id, x]));
  const notas: (NotaReel | null)[] = [];
  for (const e of execucoes) {
    const gab = g.get(e.id);
    if (!gab) continue;
    notas.push(e.resposta ? pontuarReel(e.resposta, gab) : null);
  }
  const campo = (k: "fala" | "texto_tela" | "cortes" | "ritmo" | "estilo" | "duracao" | "virada") =>
    pct(notas.flatMap((n, i) => {
      if (!n) {
        const gab = g.get(execucoes[i]?.id);
        const temGabarito = k === "fala" ? gab?.fala_3s !== undefined : k === "texto_tela" ? gab?.texto_tela_3s !== undefined : k === "estilo" ? gab?.estilo_legenda !== undefined : k === "virada" ? gab?.virada_s !== undefined : true;
        return temGabarito ? [false] : [];
      }
      const v = n[k];
      return v ? [v.acerto] : [];
    }));
  const validas = execucoes.filter((e) => g.has(e.id));
  const custo = validas.reduce((s, e) => s + e.dolares, 0);
  return {
    braco,
    reels: validas.length,
    falhas: notas.filter((n) => !n).length,
    acerto: { fala: campo("fala"), texto_tela: campo("texto_tela"), cortes: campo("cortes"), ritmo: campo("ritmo"), estilo: campo("estilo"), duracao: campo("duracao"), virada: campo("virada") },
    f1_cortes_medio: notas.length ? Math.round((notas.reduce((s, n) => s + (n?.cortes.f1 ?? 0), 0) / notas.length) * 100) / 100 : 0,
    nota_media: notas.length ? Math.round((notas.reduce((s, n) => s + (n?.nota ?? 0), 0) / notas.length) * 100) : 0,
    custo_total_usd: Math.round(custo * 10000) / 10000,
    custo_por_reel_usd: validas.length ? Math.round((custo / validas.length) * 10000) / 10000 : 0,
    segundos_por_reel: validas.length ? Math.round(validas.reduce((s, e) => s + e.ms, 0) / validas.length / 100) / 10 : 0,
  };
}

/**
 * Regra de decisão combinada antes do teste: o Gemini "ganha com folga" se a nota média dele passar a do melhor braço
 * Claude em pelo menos 15 pontos E ganhar em gancho falado ou em cortes por pelo menos 20 pontos, com custo por Reel
 * até 5 vezes o do Claude. Empate ou vitória apertada: fica o Claude (sem provedor novo).
 */
export function geminiGanhaComFolga(gemini: ResumoBraco, claude: ResumoBraco): { ganha: boolean; motivo: string } {
  const difNota = gemini.nota_media - claude.nota_media;
  const difFala = (gemini.acerto.fala ?? 0) - (claude.acerto.fala ?? 0);
  const difCortes = (gemini.acerto.cortes ?? 0) - (claude.acerto.cortes ?? 0);
  const custoOk = claude.custo_por_reel_usd === 0 || gemini.custo_por_reel_usd <= claude.custo_por_reel_usd * 5;
  const ganha = difNota >= 15 && (difFala >= 20 || difCortes >= 20) && custoOk;
  return {
    ganha,
    motivo: `nota ${difNota >= 0 ? "+" : ""}${difNota} pts, gancho falado ${difFala >= 0 ? "+" : ""}${difFala}, cortes ${difCortes >= 0 ? "+" : ""}${difCortes}, custo ${custoOk ? "dentro" : "acima"} de 5x`,
  };
}
