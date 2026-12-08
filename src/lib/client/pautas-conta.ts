// Pautas guardadas na conta (rotas /api/conta/pautas): a lista, a pauta inteira para reabrir o painel e a
// personalização de cada post (cor, modelo, foto e texto editado), que assim volta em outro dia ou outro aparelho.
import type { RegionalismoLido } from "@/lib/motor/marca-voz";
import type { Analise } from "@/lib/types";
import type { Personalizacao } from "./artes";
import { pedirConta } from "./conta";
import { esperarPautaNaConta } from "./pauta-na-conta";

export interface ResumoPautaConta {
  id: string;
  /** Domínio do site (brand.dominio). */
  site: string;
  /** Nome da marca. */
  nome: string;
  criado_em: string;
  /** Quantos posts a pauta tem. */
  posts: number;
  /** Gancho do primeiro post. */
  capa: string | null;
  aprovados: number;
  recusados: number;
  editados: number;
  /** Rodada 17: o jeito regional que o motor leu ao gerar a pauta (lerRegionalismo); null ou ausente quando não leu nenhum. */
  regionalismo_lido?: RegionalismoLido | null;
}

export interface DecisaoDaPauta {
  tipo: "post" | "roteiro";
  post_id: string;
  decisao: "aprovado" | "recusado" | "editado";
  motivos: string[];
  motivo_livre: string | null;
  /** { antes, depois } como foi gravado em /api/conta/decisoes, ou null. */
  edicao: unknown;
  atualizado_em: string;
}

export interface PautaDaConta {
  analise: Analise;
  decisoes: DecisaoDaPauta[];
  /** Cenas salvas (post, versão e quantas lâminas), como em /api/conta/cenas. */
  cenas: { post_id: string; versao: number; laminas: number }[];
  personalizacoes: Record<string, Personalizacao>;
}

/** Pautas da conta, mais novas primeiro. Com site (o brand.dominio), só as daquele site. */
export async function listarPautas(op: { site?: string; limite?: number } = {}): Promise<ResumoPautaConta[]> {
  const q = new URLSearchParams({ limite: String(op.limite ?? 20) });
  if (op.site) q.set("site", op.site);
  const r = await pedirConta<{ pautas: ResumoPautaConta[] }>(`/api/conta/pautas?${q}`);
  return r.pautas;
}

/** A pauta inteira. De outra conta ou inexistente: ErroConta 404 pauta_nao_encontrada. */
export function abrirPauta(id: string): Promise<PautaDaConta> {
  return pedirConta<PautaDaConta>(`/api/conta/pautas/${encodeURIComponent(id)}`);
}

/**
 * Guarda a personalização do post na conta; null apaga (volta ao original). A pauta antecipada que ainda não entrou na
 * conta (o painel abriu com os posts prontos): espera ela chegar, e a edição não se perde.
 */
export async function gravarPersonalizacao(analiseId: string, postId: string, personalizacao: Personalizacao | null): Promise<{ ok: true; fidelidade_publicacao?: Personalizacao["fidelidade_publicacao"] }> {
  await esperarPautaNaConta(analiseId);
  return pedirConta(`/api/conta/pautas/${encodeURIComponent(analiseId)}/personalizacoes`, {
    method: "PUT",
    body: JSON.stringify({ post_id: postId, personalizacao }),
  });
}
