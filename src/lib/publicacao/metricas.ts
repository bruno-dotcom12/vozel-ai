// Números reais dos posts publicados pela Zernio (Rodada 6). O cron lê cada publicação em três janelas depois de
// publicar (24 h, 72 h e 7 dias), grava em publicacao_metricas e troca o "Já postei" vazio pelos números de verdade
// (a tabela de resultados da marca, que ensina o motor). Posts publicados por fora seguem com o "Já postei" manual.
// Também daqui: o que a tela de Resultados lê (lerMetricasPublicadas), o agregado anônimo do nicho e o melhor
// horário do próprio público.
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@supabase/supabase-js";
import type { Scope } from "@/lib/assinatura/contrato";
import { clientFor, unavailable } from "@/lib/workspace/repository";
import { principioValido } from "@/lib/aprendizado/principios";
import { store } from "@/lib/store";
import type { Nicho } from "@/lib/types";
import { analyticsDoPost, ErroZernio, melhoresHorarios, type AnalyticsZernio, type LeituraAnalytics, type RedeZernio } from "./zernio";

export const JANELAS = ["24h", "72h", "7d"] as const;
export type Janela = (typeof JANELAS)[number];
const HORAS_DA_JANELA: Record<Janela, number> = { "24h": 24, "72h": 72, "7d": 168 };
/** Depois disso a publicação sai da fila (a leitura de 7 dias já devia ter acontecido). */
const DIAS_MAXIMOS = 30;

/** Os números de uma leitura. null: a rede não dá esse número. */
export interface NumerosPublicacao {
  alcance: number | null;
  impressoes: number | null;
  visualizacoes: number | null;
  curtidas: number | null;
  comentarios: number | null;
  salvamentos: number | null;
  compartilhamentos: number | null;
  cliques_site: number | null;
  seguidores_ganhos: number | null;
  visitas_perfil: number | null;
  tempo_assistido_ms: number | null;
  /** Rodada 8, Reels: quem pulou nos 3 primeiros segundos, de 0 a 1. */
  skip_rate: number | null;
  /** Rodada 8, Reels: tempo total assistido, com replays. */
  tempo_total_assistido_ms: number | null;
  /** Rodada 8: reposts (null quando a rede não dá; pelo login do Instagram, a Meta não dá). */
  reposts: number | null;
  /** Rodada 8, Reels: duração do vídeo, para a retenção aproximada. */
  duracao_video_s: number | null;
}

/** Uma publicação publicada com a leitura mais recente (o que a tela de Resultados lê). */
export interface MetricaPublicada {
  publicacao_id: string;
  analise_id: string;
  post_id: string;
  rede: "linkedin" | "instagram";
  publicado_em: string | null;
  link: string | null;
  /** Capa servida pela Zernio (não expira); null antes da primeira leitura. */
  miniatura: string | null;
  /** null: ainda sem leitura (publicado há menos de 24 h ou a Zernio ainda sincronizando). */
  janela: Janela | null;
  coletado_em: string | null;
  alcance: number | null;
  visualizacoes: number | null;
  curtidas: number | null;
  comentarios: number | null;
  salvamentos: number | null;
  compartilhamentos: number | null;
  visitas_perfil: number | null;
  seguidores_ganhos: number | null;
  cliques_site: number | null;
  /** Reels: tempo médio assistido, em segundos (1 casa). */
  tempo_assistido_s: number | null;
  /** Rodada 8, Reels: quem pulou nos 3 primeiros segundos, de 0 a 1 (estimativa da Meta). */
  skip_rate: number | null;
  /** Rodada 8, Reels: tempo total assistido, em segundos. */
  tempo_total_assistido_s: number | null;
  reposts: number | null;
  /** Rodada 8, Reels: duração do vídeo, em segundos. */
  duracao_s: number | null;
  /** Rodada 8: tempo médio assistido dividido pela duração (0 a 1; replays não passam de 1). Aproximada. */
  retencao_aprox: number | null;
  /** Rodada 8: a leitura de 24 h do Instagram é parcial (a Meta pode levar até 48 h para fechar os números). */
  parcial: boolean;
}

// ---------- Regras puras ----------

/**
 * A janela que falta ler agora: a mais madura que já venceu e ainda não foi lida (quem perdeu a de 24 h vai direto
 * para a de 72 h). null quando nada venceu, tudo foi lido ou a publicação passou de 30 dias.
 */
export function janelaDevida(publicadoEm: string | null, feitas: Janela[], agora = Date.now()): Janela | null {
  const t = publicadoEm ? Date.parse(publicadoEm) : NaN;
  if (!Number.isFinite(t)) return null;
  const horas = (agora - t) / 3_600_000;
  if (horas > DIAS_MAXIMOS * 24) return null;
  const vencidas = JANELAS.filter((j) => horas >= HORAS_DA_JANELA[j]);
  const mais = vencidas[vencidas.length - 1];
  return mais && !feitas.includes(mais) ? mais : null;
}

const inteiro = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.round(v) : null);
/** A Zernio devolve 0 para o que a rede não mede: 0 só vale nos números que a rede de fato dá. */
const positivoOuNull = (v: unknown): number | null => {
  const n = inteiro(v);
  return n && n > 0 ? n : null;
};

/**
 * Skip rate de 0 a 1. A Zernio manda em % (0 a 100) no post e de 0 a 1 em outros resumos: acima de 1 é %. 0 é "a rede
 * não mediu" (a Zernio devolve 0 fora dos Reels).
 */
export function skipRate(v: unknown): number | null {
  if (typeof v !== "number" || !Number.isFinite(v) || v <= 0) return null;
  const f = v > 1 ? v / 100 : v;
  return f > 1 ? null : Math.round(f * 10_000) / 10_000;
}

/** Tempo médio assistido dividido pela duração, de 0 a 1 (com replays, a média pode passar da duração). */
export function retencaoAproximada(tempoMedioMs: number | null, duracaoS: number | null): number | null {
  if (!tempoMedioMs || !duracaoS || duracaoS <= 0) return null;
  return Math.min(1, Math.round((tempoMedioMs / 1000 / duracaoS) * 1000) / 1000);
}

/** A leitura de 24 h do Instagram ainda pode mudar (a Meta leva até 48 h). */
export function leituraParcial(rede: RedeZernio, janela: Janela | null): boolean {
  return rede === "instagram" && janela === "24h";
}

/**
 * Números da Zernio no nosso formato, rede a rede. Instagram: salvamentos, compartilhamentos e seguidores (feed) são
 * medidos, então 0 é 0; visitas ao perfil a Zernio só dá no TikTok. LinkedIn: sem salvamentos nem seguidores por post.
 */
export function numerosDaZernio(a: AnalyticsZernio, rede: RedeZernio, reels: boolean): NumerosPublicacao {
  const ig = rede === "instagram";
  return {
    alcance: inteiro(a.reach) || null,
    impressoes: inteiro(a.impressions) || null,
    visualizacoes: inteiro(a.views) || null,
    curtidas: inteiro(a.likes),
    comentarios: inteiro(a.comments),
    salvamentos: ig ? inteiro(a.saves) : positivoOuNull(a.saves),
    compartilhamentos: inteiro(a.shares),
    cliques_site: positivoOuNull(a.clicks),
    seguidores_ganhos: ig && !reels ? (a.follows === null ? null : inteiro(a.follows)) : null,
    visitas_perfil: positivoOuNull(a.profileViews),
    tempo_assistido_ms: reels ? positivoOuNull(a.igReelsAvgWatchTime) : null,
    skip_rate: ig && reels ? skipRate(a.reelsSkipRate) : null,
    tempo_total_assistido_ms: ig && reels ? positivoOuNull(a.igReelsVideoViewTotalTime) : null,
    // 0 pode ser "a Meta não dá" (login do Instagram): só conta quando veio maior que 0.
    reposts: ig ? positivoOuNull(a.reposts) : null,
    duracao_video_s: ig && reels ? positivoOuNull(a.videoDurationSeconds) : null,
  };
}

/** (salvamentos + compartilhamentos) / alcance; null sem alcance. */
export function taxaSalvarCompartilhar(n: Pick<NumerosPublicacao, "salvamentos" | "compartilhamentos" | "alcance">): number | null {
  if (!n.alcance) return null;
  return ((n.salvamentos ?? 0) + (n.compartilhamentos ?? 0)) / n.alcance;
}

// ---------- Sincronização (cron, sem sessão) ----------

export interface PublicacaoParaLer {
  id: string;
  workspace_id: string;
  analise_id: string;
  post_id: string;
  rede: RedeZernio;
  zernio_post_id: string;
  publicado_em: string;
  feitas: Janela[];
}

export interface RepositorioMetricas {
  /** Publicações publicadas nos últimos 30 dias, com as janelas já lidas. */
  paraLer(desde: string, limite: number): Promise<PublicacaoParaLer[]>;
  gravar(publicacaoId: string, janela: Janela, dados: NumerosPublicacao & { miniatura: string | null; nicho: string | null; formato: string | null; padrao_id: string | null; principio_aplicado?: string | null }): Promise<boolean>;
}

function servico(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) unavailable();
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

export const repositorioMetricasSupabase: RepositorioMetricas = {
  async paraLer(desde, limite) {
    const c = servico();
    const { data, error } = await c
      .from("publicacoes")
      .select("id, workspace_id, analise_id, post_id, rede, zernio_post_id, publicado_em")
      .eq("estado", "publicado")
      .not("zernio_post_id", "is", null)
      .gte("publicado_em", desde)
      .order("publicado_em", { ascending: true })
      .limit(limite);
    if (error) unavailable();
    const pubs = (data ?? []) as Omit<PublicacaoParaLer, "feitas">[];
    if (!pubs.length) return [];
    const m = await c.from("publicacao_metricas").select("publicacao_id, janela").in("publicacao_id", pubs.map((p) => p.id));
    if (m.error) unavailable();
    const feitas = new Map<string, Janela[]>();
    for (const r of (m.data ?? []) as { publicacao_id: string; janela: Janela }[]) feitas.set(r.publicacao_id, [...(feitas.get(r.publicacao_id) ?? []), r.janela]);
    return pubs.map((p) => ({ ...p, feitas: feitas.get(p.id) ?? [] }));
  },
  async gravar(publicacaoId, janela, dados) {
    const { data, error } = await servico().rpc("gravar_metricas_publicacao", { p_publicacao_id: publicacaoId, p_janela: janela, p_dados: dados });
    if (error) unavailable();
    return data === true;
  },
};

export interface ResumoSincronizacao {
  lidas: number;
  pendentes: number;
  falhas: number;
  /** Por que parou antes (sem chave, sem o módulo de analytics da Zernio, prazo). */
  parou: string | null;
}

export interface DepsSincronizacao {
  repositorio?: RepositorioMetricas;
  analytics?: (zernioPostId: string) => Promise<LeituraAnalytics | null>;
  /**
   * Formato, padrão, nicho e o princípio do cânone aplicado no post (Rodada 9; null em peça antiga), para o aprendizado
   * e o agregado do nicho, e o domínio da marca.
   */
  postDaPauta?: (analiseId: string, postId: string) => Promise<{ dominio: string; nicho: Nicho; formato: string; padrao_id: string | null; principio_aplicado?: string | null } | null>;
  /** Troca o "Já postei" vazio pelos números (tabela de resultados da marca). */
  salvarResultado?: typeof store.salvarResultado;
  agora?: () => number;
}

async function postDaPautaPadrao(analiseId: string, postId: string) {
  const a = await store.buscarAnalise(analiseId).catch(() => null);
  const p = a?.posts.find((x) => x.id === postId);
  if (!a || !p) return null;
  return {
    dominio: a.brand.dominio, nicho: a.nicho, formato: p.formato, padrao_id: p.padrao_inspirador || null,
    principio_aplicado: principioValido((p as { principio_aplicado?: unknown }).principio_aplicado),
  };
}

/**
 * Lê as janelas vencidas das publicações feitas pela Zernio. Uma chamada por publicação, até o limite e o prazo.
 * Sincronização pendente na Zernio fica para a próxima hora. Nunca lança.
 */
export async function sincronizarMetricas(op: { limite?: number; prazoMs?: number } = {}, deps: DepsSincronizacao = {}): Promise<ResumoSincronizacao> {
  const agora = deps.agora ?? Date.now;
  const inicio = agora();
  const repo = deps.repositorio ?? repositorioMetricasSupabase;
  const lerAnalytics = deps.analytics ?? analyticsDoPost;
  const daPauta = deps.postDaPauta ?? postDaPautaPadrao;
  const salvarResultado = deps.salvarResultado ?? ((r) => store.salvarResultado(r));
  const resumo: ResumoSincronizacao = { lidas: 0, pendentes: 0, falhas: 0, parou: null };
  if (!deps.analytics && !process.env.ZERNIO_API_KEY?.trim()) return { ...resumo, parou: "sem chave da Zernio" };
  let fila: PublicacaoParaLer[];
  try {
    fila = await repo.paraLer(new Date(inicio - DIAS_MAXIMOS * 86_400_000).toISOString(), 500);
  } catch {
    return { ...resumo, parou: "banco indisponível" };
  }
  const limite = op.limite ?? 60;
  let feitas = 0;
  for (const p of fila) {
    const janela = janelaDevida(p.publicado_em, p.feitas, agora());
    if (!janela) continue;
    if (feitas >= limite) { resumo.parou = "limite da execução"; break; }
    if (agora() - inicio > (op.prazoMs ?? 120_000)) { resumo.parou = "prazo da execução"; break; }
    feitas++;
    try {
      const leitura = await lerAnalytics(p.zernio_post_id);
      if (!leitura || !leitura.analytics || leitura.estado === "pending" || leitura.estado === "unavailable") {
        resumo.pendentes++;
        continue;
      }
      const reels = leitura.produto === "REELS" || leitura.tipoMidia === "video";
      const n = numerosDaZernio(leitura.analytics, p.rede, reels);
      const pauta = await daPauta(p.analise_id, p.post_id);
      const ok = await repo.gravar(p.id, janela, { ...n, miniatura: leitura.miniatura, nicho: pauta?.nicho ?? null, formato: pauta?.formato ?? null, padrao_id: pauta?.padrao_id ?? null, principio_aplicado: principioValido(pauta?.principio_aplicado) });
      if (!ok) { resumo.falhas++; continue; }
      if (pauta) {
        await salvarResultado({
          analise_id: p.analise_id,
          post_id: p.post_id,
          dominio: pauta.dominio,
          formato: pauta.formato as never,
          curtidas: n.curtidas,
          comentarios: n.comentarios,
          salvamentos: n.salvamentos,
          alcance: n.alcance,
          compartilhamentos: n.compartilhamentos,
        }).catch(() => undefined);
      }
      resumo.lidas++;
    } catch (e) {
      if (e instanceof ErroZernio && (e.status === 402 || e.status === 403 || e.status === 401)) {
        resumo.parou = e.status === 401 ? "chave da Zernio recusada" : "a conta da Zernio está sem o módulo de analytics";
        break;
      }
      resumo.falhas++;
    }
  }
  return resumo;
}

// ---------- Leitura para a tela (dono pelo RLS) ----------

interface LinhaMetrica extends NumerosPublicacao {
  publicacao_id: string;
  janela: Janela;
  coletado_em: string;
  miniatura: string | null;
}

const ORDEM_JANELA: Record<Janela, number> = { "24h": 1, "72h": 2, "7d": 3 };

/** A leitura mais madura de cada publicação (7d > 72h > 24h). */
export function leituraMaisMadura<T extends { publicacao_id: string; janela: Janela }>(linhas: T[]): Map<string, T> {
  const out = new Map<string, T>();
  for (const l of linhas) {
    const atual = out.get(l.publicacao_id);
    if (!atual || ORDEM_JANELA[l.janela] > ORDEM_JANELA[atual.janela]) out.set(l.publicacao_id, l);
  }
  return out;
}

/** Cada publicação publicada do workspace (todas as pautas) com a leitura mais recente. */
export async function lerMetricasPublicadas(scope: Scope): Promise<MetricaPublicada[]> {
  const c = await clientFor(scope);
  const pubs = await c
    .from("publicacoes")
    .select("id, analise_id, post_id, rede, publicado_em, link")
    .eq("workspace_id", scope.workspaceId)
    .eq("estado", "publicado")
    .order("publicado_em", { ascending: false })
    .limit(300);
  if (pubs.error) unavailable();
  const lista = (pubs.data ?? []) as { id: string; analise_id: string; post_id: string; rede: "linkedin" | "instagram"; publicado_em: string | null; link: string | null }[];
  if (!lista.length) return [];
  const m = await c
    .from("publicacao_metricas")
    // Tudo (*): a leitura funciona antes e depois das colunas da Rodada 8 (202610010077).
    .select("*")
    .eq("workspace_id", scope.workspaceId)
    .in("publicacao_id", lista.map((p) => p.id));
  if (m.error) unavailable();
  const maduras = leituraMaisMadura((m.data ?? []) as LinhaMetrica[]);
  return lista.map((p) => {
    const l = maduras.get(p.id);
    return {
      publicacao_id: p.id,
      analise_id: p.analise_id,
      post_id: p.post_id,
      rede: p.rede,
      publicado_em: p.publicado_em,
      link: p.link,
      miniatura: l?.miniatura ?? null,
      janela: l?.janela ?? null,
      coletado_em: l?.coletado_em ?? null,
      alcance: l?.alcance ?? null,
      visualizacoes: l?.visualizacoes ?? null,
      curtidas: l?.curtidas ?? null,
      comentarios: l?.comentarios ?? null,
      salvamentos: l?.salvamentos ?? null,
      compartilhamentos: l?.compartilhamentos ?? null,
      visitas_perfil: l?.visitas_perfil ?? null,
      seguidores_ganhos: l?.seguidores_ganhos ?? null,
      cliques_site: l?.cliques_site ?? null,
      tempo_assistido_s: l?.tempo_assistido_ms ? Math.round(l.tempo_assistido_ms / 100) / 10 : null,
      skip_rate: l?.skip_rate != null ? Number(l.skip_rate) : null,
      tempo_total_assistido_s: l?.tempo_total_assistido_ms ? Math.round(Number(l.tempo_total_assistido_ms) / 1000) : null,
      reposts: l?.reposts ?? null,
      duracao_s: l?.duracao_video_s ?? null,
      retencao_aprox: retencaoAproximada(l?.tempo_assistido_ms ?? null, l?.duracao_video_s ?? null),
      parcial: leituraParcial(p.rede, l?.janela ?? null),
    };
  });
}

// ---------- Agregado anônimo do nicho ----------

export interface MetricaDoNicho {
  formato: string | null;
  padrao_id: string | null;
  posts: number;
  contas: number;
  taxa_salvar_compartilhar: number;
  alcance_mediano: number;
}

/** "O que salva no seu nicho" com os números dos clientes (só grupos com 3 contas ou mais). Falha vira vazio. */
export async function metricasDoNicho(nicho: Nicho, dias = 90): Promise<MetricaDoNicho[]> {
  try {
    const { data, error } = await servico().rpc("metricas_do_nicho", { p_nicho: nicho, p_dias: dias });
    if (error || !Array.isArray(data)) return [];
    return (data as Record<string, unknown>[]).map((r) => ({
      formato: typeof r.formato === "string" ? r.formato : null,
      padrao_id: typeof r.padrao_id === "string" ? r.padrao_id : null,
      posts: Number(r.posts) || 0,
      contas: Number(r.contas) || 0,
      taxa_salvar_compartilhar: Number(r.taxa_salvar_compartilhar) || 0,
      alcance_mediano: Number(r.alcance_mediano) || 0,
    }));
  } catch {
    return [];
  }
}

// ---------- Melhor horário do próprio público ----------

/** Posts publicados pela Zernio a partir dos quais o melhor horário do próprio público vale. */
export const MINIMO_POSTS_HORARIO = 8;
const DIAS_ZERNIO = ["segunda", "terça", "quarta", "quinta", "sexta", "sábado", "domingo"];

export interface HorarioSugerido {
  /** "terça" etc. */
  dia_semana: string;
  /** HH:mm no horário de Brasília. */
  horario: string;
  fonte: "seu_publico";
  posts: number;
}

/**
 * Os melhores horários do próprio público (Zernio best-time), convertidos para Brasília (UTC-3), só quando a conta já
 * publicou 8 posts ou mais pela Zernio. [] quando não há dado bastante (quem chama cai no nicho e nas janelas).
 */
export async function melhoresHorariosDoPublico(
  op: { contaId: string; rede: RedeZernio; publicados: number; max?: number },
  deps: { buscar?: typeof melhoresHorarios } = {},
): Promise<HorarioSugerido[]> {
  if (op.publicados < MINIMO_POSTS_HORARIO) return [];
  try {
    const slots = await (deps.buscar ?? melhoresHorarios)({ contaId: op.contaId, rede: op.rede });
    return slots
      .filter((s) => s.post_count >= 1 && s.avg_engagement > 0)
      .sort((a, b) => b.avg_engagement - a.avg_engagement)
      .slice(0, op.max ?? 3)
      .map((s) => {
        // UTC -> Brasília: 3 h a menos; antes da meia-noite UTC vira o dia anterior.
        const hora = s.hour - 3;
        const dia = (s.day_of_week + (hora < 0 ? 6 : 0)) % 7;
        return { dia_semana: DIAS_ZERNIO[dia], horario: `${String((hora + 24) % 24).padStart(2, "0")}:00`, fonte: "seu_publico" as const, posts: s.post_count };
      });
  } catch {
    return [];
  }
}
