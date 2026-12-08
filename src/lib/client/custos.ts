// Resumo do livro de custos da IA para o /admin/custos (RPC resumo_custos_ia, migração 202610010070).

export interface CustoDoDia {
  dia: string;
  total: number;
  pauta: number;
  chamadas: number;
  contas: number;
}

export interface CustoDaConta {
  chave: string;
  workspace_id: string | null;
  email: string | null;
  url: string | null;
  total: number;
  pauta: number;
  chamadas: number;
  maior_dia: number;
  dias: number;
}

export interface CustoDaContaNoDia {
  chave: string;
  dia: string;
  workspace_id: string | null;
  email: string | null;
  url: string | null;
  total: number;
  pauta: number;
  chamadas: number;
}

export interface CustoDaTarefa {
  tarefa: string;
  total: number;
  chamadas: number;
  media: number;
}

export interface ModeloDesconhecido {
  modelo: string;
  chamadas: number;
  ultima: string;
}

/** Conta acima do aviso do mês (destaque no admin; nada trava). */
export interface ContaAcimaNoMes {
  chave: string;
  workspace_id: string | null;
  email: string | null;
  url: string | null;
  total: number;
}

/** Custo das provas (bancas e scripts locais) no mês corrente, à parte das contas. */
export interface ProvasDoMes {
  total: number;
  chamadas: number;
  por_tarefa: { tarefa: string; total: number; chamadas: number }[];
}

export interface ResumoCustos {
  /** Aviso do mês por conta (US$; CUSTO_AVISO_MES_USD, padrão 15) e as contas acima dele no mês corrente. */
  aviso_mes_usd?: number;
  acima_no_mes?: ContaAcimaNoMes[];
  dias: number;
  por_dia: CustoDoDia[];
  por_conta: CustoDaConta[];
  por_conta_dia: CustoDaContaNoDia[];
  por_tarefa: CustoDaTarefa[];
  desconhecidos: ModeloDesconhecido[];
  /** Provas do mês (sem a migração 202610010072, vem zerado) e o orçamento delas (CUSTO_PROVAS_MES_USD, padrão 160). */
  provas_mes: ProvasDoMes;
  orcamento_provas_usd?: number;
}

const num = (v: unknown) => (typeof v === "number" ? v : typeof v === "string" ? Number(v) || 0 : 0);
const txt = (v: unknown) => (typeof v === "string" && v ? v : null);
const lista = (v: unknown) => (Array.isArray(v) ? (v as Record<string, unknown>[]) : []);

/** Normaliza a resposta da RPC (números podem vir como texto do numeric do Postgres). */
export function lerResumoCustos(bruto: unknown, dias: number): ResumoCustos {
  const r = (bruto && typeof bruto === "object" ? bruto : {}) as Record<string, unknown>;
  return {
    dias,
    por_dia: lista(r.por_dia).map((d) => ({ dia: String(d.dia), total: num(d.total), pauta: num(d.pauta), chamadas: num(d.chamadas), contas: num(d.contas) })),
    por_conta: lista(r.por_conta).map((c) => ({
      chave: String(c.chave), workspace_id: txt(c.workspace_id), email: txt(c.email), url: txt(c.url), total: num(c.total),
      pauta: num(c.pauta), chamadas: num(c.chamadas), maior_dia: num(c.maior_dia), dias: num(c.dias),
    })),
    por_conta_dia: lista(r.por_conta_dia).map((c) => ({
      chave: String(c.chave), dia: String(c.dia), workspace_id: txt(c.workspace_id), email: txt(c.email), url: txt(c.url),
      total: num(c.total), pauta: num(c.pauta), chamadas: num(c.chamadas),
    })),
    por_tarefa: lista(r.por_tarefa).map((t) => ({ tarefa: String(t.tarefa), total: num(t.total), chamadas: num(t.chamadas), media: num(t.media) })),
    desconhecidos: lista(r.desconhecidos).map((m) => ({ modelo: String(m.modelo), chamadas: num(m.chamadas), ultima: String(m.ultima) })),
    provas_mes: lerProvas(r.provas_mes),
    ...(r.orcamento_provas_usd !== undefined ? { orcamento_provas_usd: num(r.orcamento_provas_usd) } : {}),
    ...(r.aviso_mes_usd !== undefined ? { aviso_mes_usd: num(r.aviso_mes_usd) } : {}),
    ...(Array.isArray(r.acima_no_mes)
      ? { acima_no_mes: lista(r.acima_no_mes).map((c) => ({ chave: String(c.chave), workspace_id: txt(c.workspace_id), email: txt(c.email), url: txt(c.url), total: num(c.total) })) }
      : {}),
  };
}

function lerProvas(v: unknown): ProvasDoMes {
  const p = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  return {
    total: num(p.total),
    chamadas: num(p.chamadas),
    por_tarefa: lista(p.por_tarefa).map((t) => ({ tarefa: String(t.tarefa), total: num(t.total), chamadas: num(t.chamadas) })),
  };
}

/** Aviso das provas a partir de 75% do orçamento do mês. */
export const AVISO_PROVAS = 0.75;

/** Quanto do orçamento das provas o mês já usou (0 a 1+) e se passa do aviso. Orçamento inválido: sem aviso. */
export function provasNoOrcamento(total: number, orcamento: number): { parte: number; aviso: boolean } {
  const parte = orcamento > 0 ? total / orcamento : 0;
  return { parte, aviso: parte >= AVISO_PROVAS };
}

/** Primeiro instante do mês corrente em Brasília (UTC-3 o ano todo), em ISO. */
export function inicioDoMesEmBrasilia(agora = new Date()): string {
  const local = new Date(agora.getTime() - 3 * 3600e3);
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), 1, 3)).toISOString();
}

/** Soma o mês por conta (workspace, ou e-mail/site da análise avulsa) e devolve as acima do aviso, maior primeiro. */
export function contasAcimaNoMes(linhas: { workspace_id: string | null; email: string | null; url: string | null; usd: number | string }[], aviso: number): ContaAcimaNoMes[] {
  const por = new Map<string, ContaAcimaNoMes>();
  for (const l of linhas) {
    const chave = l.workspace_id ?? l.email ?? l.url ?? "sem conta";
    const c = por.get(chave) ?? { chave, workspace_id: l.workspace_id, email: l.email, url: l.url, total: 0 };
    c.total += num(l.usd);
    c.email ??= l.email;
    c.url ??= l.url;
    por.set(chave, c);
  }
  return [...por.values()].filter((c) => c.chave !== "sem conta" && c.total > aviso).map((c) => ({ ...c, total: Math.round(c.total * 100) / 100 })).sort((a, b) => b.total - a.total);
}

/** Nome curto da conta: e-mail, site ou o começo do id. Sem nada: o site sem login (as provas ficam à parte). */
export function nomeDaConta(c: Pick<CustoDaConta, "email" | "url" | "workspace_id" | "chave">): string {
  if (c.email ?? c.url) return (c.email ?? c.url)!;
  if (c.workspace_id) return c.workspace_id.slice(0, 8);
  return c.chave === "sem conta" ? "Sem conta (site sem login)" : c.chave;
}

/** Workspaces das linhas que ainda não têm e-mail (o livro grava só o id da conta; o e-mail vem do dono). */
export function contasSemEmail(r: Pick<ResumoCustos, "por_conta" | "por_conta_dia" | "acima_no_mes">): string[] {
  const todas = [...r.por_conta, ...r.por_conta_dia, ...(r.acima_no_mes ?? [])];
  return [...new Set(todas.filter((c) => c.workspace_id && !c.email).map((c) => c.workspace_id!))];
}

/** Põe o e-mail do dono em cada linha de conta que não tem. */
export function comEmailDoDono(r: ResumoCustos, emails: Map<string, string>): ResumoCustos {
  const comEmail = <T extends { workspace_id: string | null; email: string | null }>(c: T): T =>
    !c.email && c.workspace_id && emails.has(c.workspace_id) ? { ...c, email: emails.get(c.workspace_id)! } : c;
  return {
    ...r,
    por_conta: r.por_conta.map(comEmail),
    por_conta_dia: r.por_conta_dia.map(comEmail),
    ...(r.acima_no_mes ? { acima_no_mes: r.acima_no_mes.map(comEmail) } : {}),
  };
}

export const dolar = (v: number, casas = 2) => `US$ ${v.toLocaleString("pt-BR", { minimumFractionDigits: casas, maximumFractionDigits: casas })}`;
