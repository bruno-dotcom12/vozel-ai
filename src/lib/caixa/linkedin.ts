// LinkedIn pessoal (Rodada 8, onda B, plano B): a API não dá o texto dos comentários de post de membro, nem com CNPJ
// (docs/pesquisa/verificacoes-rodada-8.md, 3.1). O cron lê a contagem de comentários pelas métricas da Zernio dos posts
// publicados nas últimas 72 horas, grava a última vista (marcar_comentarios_vistos, migração 202610010077) e devolve os
// que subiram. O aviso ao founder (e-mail ou tela, com o link e uma sugestão de tom) é do Ocre
// (src/lib/alertas/linkedin.ts). Nenhum modo automático no LinkedIn. Limite: a contagem da API pode não bater com o app.
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@supabase/supabase-js";
import { analyticsDoPost, ErroZernio, type LeituraAnalytics } from "@/lib/publicacao/zernio";
import { unavailable } from "@/lib/workspace/repository";

/** Um post do LinkedIn com comentários novos desde a última leitura. */
export interface ComentariosNovosLinkedin {
  workspace_id: string;
  publicacao_id: string;
  link: string | null;
  novos: number;
  total: number;
}

export interface PublicacaoLinkedin {
  id: string;
  zernio_post_id: string;
  link: string | null;
}

export interface RepositorioContagem {
  /** Posts do LinkedIn publicados pela Zernio desde `desde`, mais novos primeiro. */
  recentes(desde: string, limite: number): Promise<PublicacaoLinkedin[]>;
  /** Grava a contagem vista agora e devolve a anterior (antes: null na primeira leitura). null: não está publicada. */
  marcar(publicacaoId: string, total: number): Promise<{ workspace_id: string; antes: number | null } | null>;
}

/** Janela em que vale ler a contagem: os comentários que importam chegam nas primeiras horas. */
export const HORAS_LINKEDIN = 72;

/**
 * Comentários novos: a diferença para a última contagem vista. Na primeira leitura, tudo o que já tem é novo (o post
 * acabou de sair). Contagem que caiu (comentário apagado) não avisa.
 */
export function comentariosNovos(antes: number | null, total: number): number {
  if (!Number.isInteger(total) || total <= 0) return 0;
  return antes == null ? total : Math.max(0, total - antes);
}

function servico(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) unavailable();
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

export const repositorioContagemSupabase: RepositorioContagem = {
  async recentes(desde, limite) {
    const { data, error } = await servico().from("publicacoes").select("id, zernio_post_id, link")
      .eq("rede", "linkedin").eq("estado", "publicado").not("zernio_post_id", "is", null).gte("publicado_em", desde)
      .order("publicado_em", { ascending: false }).limit(limite);
    if (error) unavailable();
    return (data ?? []) as PublicacaoLinkedin[];
  },
  async marcar(publicacaoId, total) {
    const { data, error } = await servico().rpc("marcar_comentarios_vistos", { p_publicacao_id: publicacaoId, p_total: total });
    if (error) unavailable();
    if (!data || typeof data !== "object") return null;
    const d = data as { workspace_id?: unknown; antes?: unknown };
    return typeof d.workspace_id === "string" ? { workspace_id: d.workspace_id, antes: typeof d.antes === "number" ? d.antes : null } : null;
  },
};

export interface DepsContagem {
  repositorio?: RepositorioContagem;
  analytics?: (zernioPostId: string) => Promise<LeituraAnalytics | null>;
  agora?: () => number;
}

/**
 * Lê a contagem de comentários dos posts do LinkedIn das últimas 72 h e devolve os que subiram. Uma chamada por post
 * (a Zernio aceita de 6 a 10 por segundo em analytics), até o limite. Leitura pendente fica para a próxima rodada.
 * Nunca lança: sem chave, banco fora ou analytics recusado, devolve o que já tinha.
 */
export async function contarComentariosLinkedIn(op: { limite?: number } = {}, deps: DepsContagem = {}): Promise<ComentariosNovosLinkedin[]> {
  const repo = deps.repositorio ?? repositorioContagemSupabase;
  const ler = deps.analytics ?? analyticsDoPost;
  if (!deps.analytics && !process.env.ZERNIO_API_KEY?.trim()) return [];
  const agora = deps.agora?.() ?? Date.now();
  let lista: PublicacaoLinkedin[];
  try {
    lista = await repo.recentes(new Date(agora - HORAS_LINKEDIN * 3_600_000).toISOString(), op.limite ?? 50);
  } catch {
    return [];
  }
  const out: ComentariosNovosLinkedin[] = [];
  for (const p of lista) {
    try {
      const l = await ler(p.zernio_post_id);
      const total = l?.analytics?.comments;
      if (!l || l.estado === "pending" || l.estado === "unavailable" || typeof total !== "number") continue;
      const m = await repo.marcar(p.id, Math.max(0, Math.round(total)));
      if (!m) continue;
      const novos = comentariosNovos(m.antes, Math.round(total));
      if (novos > 0) out.push({ workspace_id: m.workspace_id, publicacao_id: p.id, link: p.link, novos, total: Math.round(total) });
    } catch (e) {
      // Chave recusada ou conta sem analytics: o resto também vai falhar.
      if (e instanceof ErroZernio && (e.status === 401 || e.status === 402 || e.status === 403)) break;
    }
  }
  return out;
}
