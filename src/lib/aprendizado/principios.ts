// Aprendizado por princípio do cânone (Rodada 9, item 6): cada post e roteiro traz principio_aplicado (o id em
// data/conhecimento/canone.json, ou null). A decisão do founder e as métricas da Zernio guardam o id (migração
// 202610010092), e aqui sai a aprovação e o desempenho por princípio, só a partir de 4 decisões. Peça antiga, sem o
// campo, fica fora da conta. Puro: sem banco e sem rede.
import { idsDoCanone } from "@/lib/conhecimento";
import type { DecisaoPost } from "./motivos";

/** Formato do id do cânone (kebab-case, ex.: "utilidade-pratica"), o mesmo que a migração confere. */
const ID_PRINCIPIO = /^[a-z0-9]+(-[a-z0-9]+)*$/;
/** Decisões mínimas para um princípio entrar na conta (antes disso, o número engana). */
export const MIN_DECISOES_PRINCIPIO = 4;
/** Publicações mínimas para o desempenho de um princípio num nicho aparecer. */
export const MIN_PUBLICACOES_NICHO = 4;

let canone: ReadonlySet<string> | null = null;
/** Os ids do cânone (idsDoCanone do Ocre, carga única por processo), como conjunto. */
function idsConhecidos(): ReadonlySet<string> {
  return (canone ??= new Set(idsDoCanone()));
}

/**
 * O id do princípio, se for válido: formato de id do cânone e dentro da lista do cânone (padrão; `null` confere só o
 * formato). Qualquer outra coisa vira null, sem erro.
 */
export function principioValido(v: unknown, ids: ReadonlySet<string> | null = idsConhecidos()): string | null {
  if (typeof v !== "string") return null;
  const id = v.trim();
  if (!id || id.length > 80 || !ID_PRINCIPIO.test(id)) return null;
  return ids && !ids.has(id) ? null : id;
}

/** Uma decisão do founder com o princípio do post (lida de decisoes_posts). */
export interface DecisaoComPrincipio {
  principio: string | null;
  decisao: DecisaoPost;
  primeira_decisao: DecisaoPost;
  motivos?: string[];
}

/** Uma leitura de métricas da Zernio com o princípio (lida de publicacao_metricas). */
export interface MetricaComPrincipio {
  publicacao_id: string;
  principio: string | null;
  janela: "24h" | "72h" | "7d";
  nicho?: string | null;
  alcance: number | null;
  salvamentos: number | null;
  compartilhamentos: number | null;
  /** 0 a 1. */
  skip_rate: number | null;
}

export interface DesempenhoPrincipio {
  principio: string;
  decisoes: number;
  aprovados: number;
  recusados: number;
  /** Aprovado ou editado, sobre o total de decisões. */
  taxa_aprovacao: number;
  /** Aprovado na primeira decisão e sem edição depois, sobre o total. */
  taxa_de_primeira: number;
  /** Motivo de recusa mais comum (código de motivos.ts), quando houver recusa com motivo. */
  motivo_mais_comum: string | null;
  /** Desempenho nas publicações pela Zernio (leitura mais madura de cada uma). */
  publicados: number;
  /** Média de (salvamentos + envios) / alcance, nos posts com alcance. */
  ressonancia_media: number | null;
  /** Média do skip rate nos Reels. */
  skip_rate_medio: number | null;
  alcance_medio: number | null;
}

export interface DesempenhoPrincipioNicho {
  principio: string;
  nicho: string;
  publicados: number;
  ressonancia_media: number | null;
  skip_rate_medio: number | null;
}

const arredondar = (x: number, casas = 3) => Math.round(x * 10 ** casas) / 10 ** casas;
const media = (xs: number[], casas = 3) => (xs.length ? arredondar(xs.reduce((s, x) => s + x, 0) / xs.length, casas) : null);
const ORDEM: Record<MetricaComPrincipio["janela"], number> = { "24h": 1, "72h": 2, "7d": 3 };

/** A leitura mais madura de cada publicação com princípio (7d > 72h > 24h). */
function maisMaduras(metricas: MetricaComPrincipio[]): MetricaComPrincipio[] {
  const por = new Map<string, MetricaComPrincipio>();
  for (const m of metricas) {
    if (!m.principio) continue;
    const a = por.get(m.publicacao_id);
    if (!a || ORDEM[m.janela] > ORDEM[a.janela]) por.set(m.publicacao_id, m);
  }
  return [...por.values()];
}

function numerosDe(ms: MetricaComPrincipio[]) {
  const ressonancia = ms.filter((m) => (m.alcance ?? 0) > 0).map((m) => ((m.salvamentos ?? 0) + (m.compartilhamentos ?? 0)) / (m.alcance as number));
  return {
    publicados: ms.length,
    ressonancia_media: media(ressonancia, 4),
    skip_rate_medio: media(ms.flatMap((m) => (m.skip_rate == null ? [] : [Number(m.skip_rate)]))),
    alcance_medio: media(ms.flatMap((m) => (m.alcance == null ? [] : [m.alcance])), 0),
  };
}

/**
 * Aprovação e desempenho por princípio. Só entram os princípios com MIN_DECISOES_PRINCIPIO decisões ou mais; decisão
 * e métrica sem princípio ficam fora. Mais decididos primeiro.
 */
export function desempenhoPorPrincipio(decisoes: DecisaoComPrincipio[], metricas: MetricaComPrincipio[] = []): DesempenhoPrincipio[] {
  const grupos = new Map<string, DecisaoComPrincipio[]>();
  for (const d of decisoes) {
    if (!d.principio) continue;
    grupos.set(d.principio, [...(grupos.get(d.principio) ?? []), d]);
  }
  const publicadas = maisMaduras(metricas);
  const out: DesempenhoPrincipio[] = [];
  for (const [principio, ds] of grupos) {
    if (ds.length < MIN_DECISOES_PRINCIPIO) continue;
    const aprovados = ds.filter((d) => d.decisao === "aprovado" || d.decisao === "editado").length;
    const recusados = ds.filter((d) => d.decisao === "recusado").length;
    const deprimeira = ds.filter((d) => d.primeira_decisao === "aprovado" && d.decisao === "aprovado").length;
    const contagem = new Map<string, number>();
    for (const d of ds) if (d.decisao === "recusado") for (const m of d.motivos ?? []) contagem.set(m, (contagem.get(m) ?? 0) + 1);
    const motivo = [...contagem].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] ?? null;
    out.push({
      principio, decisoes: ds.length, aprovados, recusados,
      taxa_aprovacao: arredondar(aprovados / ds.length), taxa_de_primeira: arredondar(deprimeira / ds.length),
      motivo_mais_comum: motivo, ...numerosDe(publicadas.filter((m) => m.principio === principio)),
    });
  }
  return out.sort((a, b) => b.decisoes - a.decisoes || a.principio.localeCompare(b.principio));
}

/**
 * Desempenho de cada princípio em cada nicho, pelas métricas da Zernio de todas as contas (o dado próprio de princípio
 * por nicho). Só pares com MIN_PUBLICACOES_NICHO publicações ou mais.
 */
export function desempenhoPorPrincipioNicho(metricas: MetricaComPrincipio[]): DesempenhoPrincipioNicho[] {
  const grupos = new Map<string, MetricaComPrincipio[]>();
  for (const m of maisMaduras(metricas)) {
    if (!m.nicho) continue;
    const k = `${m.principio}\u0000${m.nicho}`;
    grupos.set(k, [...(grupos.get(k) ?? []), m]);
  }
  return [...grupos].flatMap(([k, ms]) => {
    if (ms.length < MIN_PUBLICACOES_NICHO) return [];
    const [principio, nicho] = k.split("\u0000");
    const { publicados, ressonancia_media, skip_rate_medio } = numerosDe(ms);
    return [{ principio, nicho, publicados, ressonancia_media, skip_rate_medio }];
  }).sort((a, b) => a.nicho.localeCompare(b.nicho) || (b.ressonancia_media ?? -1) - (a.ressonancia_media ?? -1));
}
