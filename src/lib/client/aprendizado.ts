// Decisões com motivo e o que o motor aprendeu com elas, no navegador.
// Só existe com a conta ligada (NEXT_PUBLIC_CONTA_ENABLED); as rotas são /api/conta/decisoes, /api/conta/regras
// e /api/conta/metricas. O admin lê /api/admin/aprendizado.
import { MOTIVO_COM_TEXTO, type DecisaoPost, type Motivo } from "@/lib/aprendizado/motivos";
import type { SemEdicao } from "@/lib/aprendizado/contrato";
import type { RoteiroVideo } from "@/lib/motor/contrato";
import type { PostGerado } from "@/lib/types";
import type { EdicaoRoteiro } from "./ajuste";
import type { EdicaoPost } from "./artes";
import { ErroConta, pedirConta } from "./conta";

/** Mesmo teto da rota: o excesso é cortado lá, então a tela nem deixa passar. */
export const LIMITE_MOTIVO_LIVRE = 300;
/** Regra ativa entra nos posts a partir de tantas vezes (o motor só usa as que já apareceram isso). */
export const EVIDENCIAS_PARA_USAR = 3;

export type PerfilRegra = "founder" | "empresa";

/** O que o founder marcou ao recusar. */
export interface EscolhaRecusa {
  motivos: Motivo[];
  motivo_livre?: string;
}

/** Texto antes e depois de uma edição, só com os campos que mudaram (as mesmas chaves nos dois). */
export interface EdicaoAntesDepois {
  antes: EdicaoPost;
  depois: EdicaoPost;
}

export interface RegraAprendida {
  id: string;
  perfil: PerfilRegra;
  regra: string;
  evidencias: number;
  ativa: boolean;
  atualizado_em: string;
}

export interface MetricasAprovacao {
  aprovados_de_primeira: number;
  total_decididos: number;
  taxa_edicao: number;
  regeneracoes_medias: number;
}
export interface MetricasConta extends MetricasAprovacao {
  periodo_dias: number;
  /** O número principal (Rodada 5) em todas as pautas do período: aprovados sem edição, por semana, e a frase. */
  sem_edicao?: SemEdicao | null;
  /** O mesmo número só da pauta aberta (com `analiseId`), na base dos posts dela. */
  sem_edicao_pauta?: SemEdicao | null;
}

export interface CorpoDecisao {
  analise_id: string;
  post_id: string;
  perfil?: PerfilRegra;
  decisao: DecisaoPost;
  motivos?: Motivo[];
  motivo_livre?: string;
  post: PostGerado;
  edicao?: EdicaoAntesDepois;
}

/** Monta o corpo de POST /api/conta/decisoes. "outro" sem texto some; texto livre sem "outro" também. */
export function corpoDecisao(
  analiseId: string,
  post: PostGerado,
  decisao: DecisaoPost,
  extra: { recusa?: EscolhaRecusa; edicao?: EdicaoAntesDepois } = {},
): CorpoDecisao {
  const corpo: CorpoDecisao = { analise_id: analiseId, post_id: post.id, decisao, post };
  if (post.trilho) corpo.perfil = post.trilho;
  if (decisao === "recusado" && extra.recusa) {
    const livre = extra.recusa.motivo_livre?.trim().slice(0, LIMITE_MOTIVO_LIVRE) ?? "";
    const motivos = [...new Set(extra.recusa.motivos)].filter((m) => m !== MOTIVO_COM_TEXTO || livre);
    if (motivos.length) corpo.motivos = motivos;
    if (livre && motivos.includes(MOTIVO_COM_TEXTO)) corpo.motivo_livre = livre;
  }
  if (decisao === "editado" && extra.edicao) corpo.edicao = extra.edicao;
  return corpo;
}

/**
 * Antes e depois de uma edição, comparando com o post como foi gerado. Só entram os campos que mudaram.
 * Sem mudança nenhuma (ou só voltou ao original), devolve null e nada é mandado.
 */
export function antesEDepois(original: PostGerado, edicao: EdicaoPost | null | undefined): EdicaoAntesDepois | null {
  if (!edicao) return null;
  const antes: EdicaoPost = {};
  const depois: EdicaoPost = {};
  if (edicao.gancho !== undefined && edicao.gancho !== original.gancho) {
    antes.gancho = original.gancho;
    depois.gancho = edicao.gancho;
  }
  if (edicao.slides !== undefined && JSON.stringify(edicao.slides) !== JSON.stringify(original.slides.map((s) => ({ titulo: s.titulo, texto: s.texto })))) {
    antes.slides = original.slides.map((s) => ({ titulo: s.titulo, texto: s.texto }));
    depois.slides = edicao.slides.map((s) => ({ titulo: s.titulo, texto: s.texto }));
  }
  for (const [rede, texto] of Object.entries(edicao.legendas ?? {}) as [keyof PostGerado["legendas"], string | undefined][]) {
    if (texto === undefined || texto === original.legendas[rede]) continue;
    (antes.legendas ??= {})[rede] = original.legendas[rede];
    (depois.legendas ??= {})[rede] = texto;
  }
  return Object.keys(depois).length ? { antes, depois } : null;
}

/** Decisão sobre um roteiro de vídeo (por enquanto só a edição), na mesma rota das decisões de post. */
export interface CorpoDecisaoRoteiro {
  tipo: "roteiro";
  analise_id: string;
  roteiro_id: string;
  decisao: "editado";
  roteiro: RoteiroVideo;
  edicao: { antes: EdicaoRoteiro; depois: EdicaoRoteiro };
}

/**
 * Edição de roteiro como decisão "editado": antes e depois só dos campos mudados, comparando com o roteiro como foi
 * gerado. Sem mudança, null.
 */
export function corpoDecisaoRoteiro(analiseId: string, original: RoteiroVideo, edicao: EdicaoRoteiro | null | undefined): CorpoDecisaoRoteiro | null {
  if (!edicao) return null;
  const antes: EdicaoRoteiro = {};
  const depois: EdicaoRoteiro = {};
  for (const [campo, valor] of Object.entries(edicao) as [keyof EdicaoRoteiro, EdicaoRoteiro[keyof EdicaoRoteiro]][]) {
    if (valor === undefined || JSON.stringify(valor) === JSON.stringify(original[campo] ?? (campo === "dica_gravacao" ? "" : undefined))) continue;
    (antes as Record<string, unknown>)[campo] = original[campo] ?? "";
    (depois as Record<string, unknown>)[campo] = valor;
  }
  if (!Object.keys(depois).length) return null;
  return { tipo: "roteiro", analise_id: analiseId, roteiro_id: original.id, decisao: "editado", roteiro: original, edicao: { antes, depois } };
}

export async function enviarDecisao(corpo: CorpoDecisao | CorpoDecisaoRoteiro): Promise<string | null> {
  const r = await pedirConta<{ ok?: boolean; id?: string }>("/api/conta/decisoes", { method: "POST", body: JSON.stringify(corpo) });
  return typeof r.id === "string" ? r.id : null;
}

// Fila única: aprovar vários de uma vez manda uma decisão por vez, e um erro não para as seguintes.
let fila: Promise<unknown> = Promise.resolve();
/** Manda a decisão sem esperar. Falhou, fica só no navegador, como o /api/feedback. */
export function enviarDecisaoEmFila(corpo: CorpoDecisao | CorpoDecisaoRoteiro): void {
  fila = fila.then(() => enviarDecisao(corpo)).catch(() => undefined);
}

/** Desfaz a decisão na conta (Aprovar ou Recusar e depois desfazer, ou tirar o Aprovado no Calendário). */
export async function apagarDecisao(analiseId: string, postId: string, tipo: "post" | "roteiro" = "post"): Promise<boolean> {
  const r = await pedirConta<{ apagada?: boolean }>("/api/conta/decisoes", { method: "DELETE", body: JSON.stringify({ tipo, analise_id: analiseId, post_id: postId }) });
  return r.apagada === true;
}

/** Desfazer na mesma fila das decisões: aprovar e desfazer logo em seguida chegam na ordem certa. */
export function apagarDecisaoEmFila(analiseId: string, postId: string, tipo: "post" | "roteiro" = "post"): void {
  fila = fila.then(() => apagarDecisao(analiseId, postId, tipo)).catch(() => undefined);
}

function regraValida(x: unknown): x is RegraAprendida {
  const r = x as Partial<RegraAprendida> | null;
  return !!r && typeof r.id === "string" && typeof r.regra === "string" && r.regra.trim() !== "";
}

export async function carregarRegras(): Promise<RegraAprendida[]> {
  const r = await pedirConta<{ regras?: unknown[] }>("/api/conta/regras");
  return (Array.isArray(r.regras) ? r.regras : []).filter(regraValida).map((x) => ({
    ...x,
    perfil: x.perfil === "empresa" ? "empresa" : "founder",
    evidencias: Math.max(0, Math.round(Number(x.evidencias) || 0)),
    ativa: x.ativa !== false,
  }));
}

export async function mudarRegra(regra: RegraAprendida, ativa: boolean): Promise<RegraAprendida> {
  const r = await pedirConta<{ regra?: unknown }>(`/api/conta/regras/${encodeURIComponent(regra.id)}`, { method: "PATCH", body: JSON.stringify({ ativa }) });
  return regraValida(r?.regra) ? { ...regra, ...r.regra, ativa } : { ...regra, ativa };
}

export async function apagarRegra(id: string): Promise<void> {
  await pedirConta(`/api/conta/regras/${encodeURIComponent(id)}`, { method: "DELETE" });
}

/** Métricas da conta. Com `analiseId`, vem também o recorte só daquela pauta (`sem_edicao_pauta`). */
export async function carregarMetricas(analiseId?: string): Promise<MetricasConta> {
  const r = await pedirConta<Partial<MetricasConta>>(`/api/conta/metricas${analiseId ? `?${new URLSearchParams({ analise_id: analiseId })}` : ""}`);
  const n = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);
  return {
    aprovados_de_primeira: n(r.aprovados_de_primeira),
    total_decididos: n(r.total_decididos),
    taxa_edicao: n(r.taxa_edicao),
    regeneracoes_medias: n(r.regeneracoes_medias),
    periodo_dias: n(r.periodo_dias),
    sem_edicao: semEdicao(r.sem_edicao),
    sem_edicao_pauta: semEdicao(r.sem_edicao_pauta),
  };
}

/** `sem_edicao` do servidor, conferido (sem o campo, null: a tela não mostra o número). */
function semEdicao(x: unknown): SemEdicao | null {
  if (!x || typeof x !== "object") return null;
  const s = x as Partial<SemEdicao>;
  const n = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);
  return {
    ...(s.escopo === "todas" || s.escopo === "pauta" ? { escopo: s.escopo } : {}),
    ...(s.periodo_dias != null ? { periodo_dias: n(s.periodo_dias) } : {}),
    ...(s.total_posts != null ? { total_posts: n(s.total_posts) } : {}),
    ...(s.aprovados != null ? { aprovados: n(s.aprovados) } : {}),
    ...(s.recusados != null ? { recusados: n(s.recusados) } : {}),
    taxa: Math.min(1, Math.max(0, n(s.taxa))),
    aprovados_sem_edicao: n(s.aprovados_sem_edicao),
    total_decididos: n(s.total_decididos),
    semanas: Array.isArray(s.semanas)
      ? s.semanas.filter((w) => w && typeof w.semana === "string").map((w) => ({ semana: w.semana, taxa: Math.min(1, Math.max(0, n(w.taxa))), aprovados_sem_edicao: n(w.aprovados_sem_edicao), total: n(w.total) }))
      : [],
    ...(Array.isArray(s.por_formato)
      ? { por_formato: s.por_formato.filter((f) => f && typeof f.formato === "string").map((f) => ({ formato: f.formato, aprovados: n(f.aprovados), avaliados: n(f.avaliados), taxa: Math.min(1, Math.max(0, n(f.taxa))) })) }
      : {}),
    frase: typeof s.frase === "string" ? s.frase : "",
  };
}

/** Aprovados de primeira sobre decididos (0 a 1). Sem decisão, null. */
export function taxaDePrimeira(m: Pick<MetricasAprovacao, "aprovados_de_primeira" | "total_decididos"> | null | undefined): number | null {
  if (!m || m.total_decididos <= 0) return null;
  return Math.min(1, Math.max(0, m.aprovados_de_primeira / m.total_decididos));
}

function periodo(dias: number): string {
  if (dias <= 0) return "até agora";
  if (dias < 14) return dias === 1 ? "no último dia" : `nos últimos ${dias} dias`;
  return `nas últimas ${Math.round(dias / 7)} semanas`;
}

/** "12 de 20 posts aprovados de primeira nas últimas 4 semanas". Sem nada decidido, null. */
export function resumoAprovacao(m: MetricasConta | null | undefined): string | null {
  if (!m || m.total_decididos <= 0) return null;
  const y = m.total_decididos;
  return `${m.aprovados_de_primeira} de ${y} ${y === 1 ? "post aprovado" : "posts aprovados"} de primeira ${periodo(m.periodo_dias)}`;
}

/** Quantas vezes a regra apareceu e se já vale nos posts, em linguagem simples. */
export function situacaoDaRegra(r: Pick<RegraAprendida, "evidencias" | "ativa">): { vezes: string; uso: string } {
  const vezes = r.evidencias === 1 ? "Apareceu 1 vez" : `Apareceu ${r.evidencias} vezes`;
  if (!r.ativa) return { vezes, uso: "desativada, fica fora dos posts" };
  if (r.evidencias >= EVIDENCIAS_PARA_USAR) return { vezes, uso: "já vale nos seus posts" };
  return { vezes, uso: `vale nos posts a partir de ${EVIDENCIAS_PARA_USAR} vezes` };
}

/** Ativas primeiro, depois as que mais apareceram, depois as mais recentes. */
export function ordenarRegras(regras: RegraAprendida[]): RegraAprendida[] {
  return [...regras].sort((a, b) => Number(b.ativa) - Number(a.ativa) || b.evidencias - a.evidencias || b.atualizado_em.localeCompare(a.atualizado_em));
}

/** Erro das regras para a tela, sem jargão. */
export function mensagemDoAprendizado(e: unknown): string {
  if (!(e instanceof ErroConta)) return "Não deu certo agora. Tente de novo.";
  if (e.codigo === "sem_rede") return e.message;
  if (e.status === 401) return "Sua sessão acabou. Entre de novo para ver o que aprendemos.";
  if (e.status === 404) return "Essa regra não existe mais. Atualize a página.";
  if (e.status === 429) return "Muitas tentativas seguidas. Espere um minuto e tente de novo.";
  return "Não deu certo agora. Tente de novo em instantes.";
}

// ---------- Admin ----------

export interface WorkspaceAprendizado {
  workspace_id: string;
  /** E-mail do dono (o workspace não tem nome), ou null. */
  nome: string | null;
  normal: MetricasAprovacao;
  controle: MetricasAprovacao;
  regras_ativas: number;
  atualizado_em: string | null;
  /** Rodada 9: aprovação e desempenho por princípio do cânone nesta conta (4 decisões ou mais). */
  por_principio: PrincipioAprendizado[];
}

/** Rodada 9: um princípio do cânone com a aprovação do founder e os números das publicações. */
export interface PrincipioAprendizado {
  principio: string;
  decisoes: number;
  aprovados: number;
  recusados: number;
  taxa_aprovacao: number;
  taxa_de_primeira: number;
  motivo_mais_comum: string | null;
  publicados: number;
  ressonancia_media: number | null;
  skip_rate_medio: number | null;
  alcance_medio: number | null;
}

/** Rodada 9: desempenho de um princípio num nicho (métricas da Zernio de todas as contas). */
export interface PrincipioNicho {
  principio: string;
  nicho: string;
  publicados: number;
  ressonancia_media: number | null;
  skip_rate_medio: number | null;
}

export interface PainelAprendizado {
  workspaces: WorkspaceAprendizado[];
  periodo_dias: number;
  /** Rodada 9: todas as contas juntas. */
  principios: PrincipioAprendizado[];
  principios_por_nicho: PrincipioNicho[];
}

const numOuNull = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const inteiro = (v: unknown): number => Math.max(0, Math.round(Number(v) || 0));

function lerPrincipios(x: unknown): PrincipioAprendizado[] {
  return (Array.isArray(x) ? x : []).flatMap((v) => {
    const p = (v ?? {}) as Record<string, unknown>;
    if (typeof p.principio !== "string" || !p.principio) return [];
    return [{
      principio: p.principio, decisoes: inteiro(p.decisoes), aprovados: inteiro(p.aprovados), recusados: inteiro(p.recusados),
      taxa_aprovacao: numOuNull(p.taxa_aprovacao) ?? 0, taxa_de_primeira: numOuNull(p.taxa_de_primeira) ?? 0,
      motivo_mais_comum: typeof p.motivo_mais_comum === "string" ? p.motivo_mais_comum : null, publicados: inteiro(p.publicados),
      ressonancia_media: numOuNull(p.ressonancia_media), skip_rate_medio: numOuNull(p.skip_rate_medio), alcance_medio: numOuNull(p.alcance_medio),
    }];
  });
}

function lerPrincipiosNicho(x: unknown): PrincipioNicho[] {
  return (Array.isArray(x) ? x : []).flatMap((v) => {
    const p = (v ?? {}) as Record<string, unknown>;
    if (typeof p.principio !== "string" || typeof p.nicho !== "string") return [];
    return [{ principio: p.principio, nicho: p.nicho, publicados: inteiro(p.publicados), ressonancia_media: numOuNull(p.ressonancia_media), skip_rate_medio: numOuNull(p.skip_rate_medio) }];
  });
}

/** Diferença de aprovação de primeira entre o normal e o controle, em pontos percentuais. Sem os dois lados, null. */
export function ganhoSobreControle(w: Pick<WorkspaceAprendizado, "normal" | "controle">): number | null {
  const a = taxaDePrimeira(w.normal);
  const b = taxaDePrimeira(w.controle);
  if (a === null || b === null) return null;
  return Math.round((a - b) * 1000) / 10;
}

/** Soma de todos os workspaces, para a linha de total do admin. As médias pesam pelo número de decisões. */
export function somarWorkspaces(ws: Pick<WorkspaceAprendizado, "normal" | "controle" | "regras_ativas">[]): Pick<WorkspaceAprendizado, "normal" | "controle" | "regras_ativas"> {
  const somar = (lado: "normal" | "controle"): MetricasAprovacao => {
    let aprovados = 0;
    let total = 0;
    let edicao = 0;
    let regen = 0;
    for (const w of ws) {
      const m = w[lado];
      aprovados += m.aprovados_de_primeira;
      total += m.total_decididos;
      edicao += m.taxa_edicao * m.total_decididos;
      regen += m.regeneracoes_medias * m.total_decididos;
    }
    return { aprovados_de_primeira: aprovados, total_decididos: total, taxa_edicao: total ? edicao / total : 0, regeneracoes_medias: total ? regen / total : 0 };
  };
  return { normal: somar("normal"), controle: somar("controle"), regras_ativas: ws.reduce((s, w) => s + w.regras_ativas, 0) };
}

function metricasAprovacao(x: unknown): MetricasAprovacao {
  const m = (x ?? {}) as Partial<Record<keyof MetricasAprovacao, unknown>>;
  const n = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);
  return {
    aprovados_de_primeira: n(m.aprovados_de_primeira),
    total_decididos: n(m.total_decididos),
    taxa_edicao: n(m.taxa_edicao),
    regeneracoes_medias: n(m.regeneracoes_medias),
  };
}

/** Resposta de GET /api/admin/aprendizado conferida: campo que faltar vira zero, workspace sem id sai. */
export function lerPainelAprendizado(corpo: unknown): PainelAprendizado {
  const c = (corpo ?? {}) as { workspaces?: unknown; periodo_dias?: unknown; principios?: unknown; principios_por_nicho?: unknown };
  const lista = Array.isArray(c.workspaces) ? c.workspaces : [];
  const workspaces = lista
    .map((x) => x as Partial<Record<keyof WorkspaceAprendizado, unknown>>)
    .filter((w) => typeof w.workspace_id === "string" && w.workspace_id !== "")
    .map((w) => ({
      workspace_id: w.workspace_id as string,
      nome: typeof w.nome === "string" && w.nome.trim() ? w.nome.trim() : null,
      normal: metricasAprovacao(w.normal),
      controle: metricasAprovacao(w.controle),
      regras_ativas: Math.max(0, Math.round(Number(w.regras_ativas) || 0)),
      atualizado_em: typeof w.atualizado_em === "string" ? w.atualizado_em : null,
      por_principio: lerPrincipios(w.por_principio),
    }))
    .sort((a, b) => b.normal.total_decididos + b.controle.total_decididos - (a.normal.total_decididos + a.controle.total_decididos));
  return {
    workspaces, periodo_dias: Number(c.periodo_dias) > 0 ? Number(c.periodo_dias) : 0,
    principios: lerPrincipios(c.principios), principios_por_nicho: lerPrincipiosNicho(c.principios_por_nicho),
  };
}
