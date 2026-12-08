// Créditos do piloto (Rodada 11, decisão do Bruno de 01/10): sem pagamento, cada conta tem um saldo único e cada ação
// de IA custa X créditos. O débito vem antes da ação e o estorno quando ela falha; tudo pelas RPCs da migração
// 202610020120, que travam a linha da conta (dois pedidos ao mesmo tempo não deixam o saldo negativo) e não cobram a
// mesma referência duas vezes. O portão acessoLiberado não muda (o crédito é outra camada) e os limites por dia
// (workspace/frequency.ts) seguem como fusível.
// Banco fora ou migração ainda não aplicada: a ação segue e vai para o log, como os limites do dia.
// Visitante sem conta (criação aberta) não tem saldo: roda sem cobrar.
import { randomUUID } from "node:crypto";
import type { Scope } from "@/lib/assinatura/contrato";
import { PrivateHttpError } from "@/lib/auth/http";
import { clientFor, serviceFor } from "@/lib/workspace/repository";
import { CONTATO_CREDITOS, MSG_SEM_CREDITOS, PRECOS_PADRAO, ehAcaoCreditada, type AcaoCreditada, type SaldoCreditos } from "./contrato";

export * from "./contrato";

/** Chamada de RPC (injeção para teste). Padrão: o cliente de service role, depois de conferir a sessão do escopo. */
export type RpcCreditos = (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>;

const rpcPadrao = (scope: Scope): RpcCreditos => async (fn, args) => {
  const client = await serviceFor(scope);
  const { data, error } = await client.rpc(fn, args);
  return { data, error: error ? { message: error.message } : null };
};

/** Sem crédito: a ação não roda. 402 com a frase do Bruno e o contato. */
export class SemCreditos extends PrivateHttpError {
  constructor(public readonly custo: number, public readonly saldo: number) {
    super(402, "sem_creditos", `${MSG_SEM_CREDITOS} ${CONTATO_CREDITOS}`);
  }
}

export interface Debito {
  /** true quando saiu crédito agora (false: sem cobrança, repetido ou créditos fora do ar). */
  cobrado: boolean;
  custo: number;
  saldo: number | null;
  referencia: string;
}

export interface OpcoesCreditos {
  /** Referência da ação (a mesma não é cobrada duas vezes). Padrão: a ação e um id novo. */
  referencia?: string;
  rpc?: RpcCreditos;
}

const numero = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** Debita o preço da ação. Sem crédito, lança SemCreditos; com o banco fora, deixa seguir sem cobrar. */
export async function debitarCreditos(scope: Scope, acao: AcaoCreditada, op: OpcoesCreditos = {}): Promise<Debito> {
  const referencia = op.referencia ?? `${acao}:${randomUUID()}`;
  const semCobrar: Debito = { cobrado: false, custo: 0, saldo: null, referencia };
  let r: Awaited<ReturnType<RpcCreditos>>;
  try {
    r = await (op.rpc ?? rpcPadrao(scope))("creditos_debitar", {
      p_actor_user_id: scope.userId, p_workspace_id: scope.workspaceId, p_acao: acao, p_referencia: referencia,
    });
  } catch (e) {
    if (e instanceof PrivateHttpError && e.status !== 503) throw e;
    console.error(`[creditos] ${acao} sem débito (sem conexão); seguiu`);
    return semCobrar;
  }
  const d = (r.data ?? {}) as Record<string, unknown>;
  if (r.error || typeof d.status !== "string") {
    console.error(`[creditos] ${acao} sem débito (${r.error?.message.slice(0, 120) ?? "resposta inválida"}); seguiu`);
    return semCobrar;
  }
  if (d.status === "sem_credito") throw new SemCreditos(numero(d.custo) ?? 0, numero(d.saldo) ?? 0);
  if (d.status !== "ok") throw new PrivateHttpError(403, "forbidden", "Esta conta não pode usar créditos.");
  const custo = numero(d.custo) ?? 0;
  return { cobrado: d.repetido !== true && custo > 0, custo, saldo: numero(d.saldo), referencia };
}

/** Devolve o débito da referência (a ação falhou). Nunca lança: falha vai para o log. */
export async function estornarCreditos(scope: Scope, referencia: string, motivo: string, op: Pick<OpcoesCreditos, "rpc"> = {}): Promise<boolean> {
  try {
    const r = await (op.rpc ?? rpcPadrao(scope))("creditos_estornar", {
      p_actor_user_id: scope.userId, p_workspace_id: scope.workspaceId, p_referencia: referencia, p_motivo: motivo.slice(0, 300),
    });
    if (r.error) throw new Error(r.error.message);
    return r.data === true;
  } catch (e) {
    console.error(`[creditos] estorno de ${referencia} falhou: ${(e as Error).message.slice(0, 120)}`);
    return false;
  }
}

/**
 * Roda a ação com créditos: debita antes, estorna se ela lançar (e o erro segue) ou se `estornarSe` disser que a IA
 * não rodou (pauta do cache, motor local). Sem conta (visitante), roda sem cobrar.
 */
export async function comCreditos<T>(
  scope: Scope | null | undefined,
  acao: AcaoCreditada,
  fn: (debito: Debito | null) => Promise<T>,
  op: OpcoesCreditos & { estornarSe?: (resultado: T) => boolean } = {},
): Promise<T> {
  if (!scope) return fn(null);
  const debito = await debitarCreditos(scope, acao, op);
  return comEstorno(scope, debito, () => fn(debito), op);
}

/**
 * A segunda metade de comCreditos, para quando o débito vem antes (a pauta ao vivo debita antes de abrir o stream,
 * para a falta de crédito sair como resposta 402): roda `fn` e estorna se ela lançar ou se `estornarSe` pedir.
 */
export async function comEstorno<T>(
  scope: Scope | null | undefined,
  debito: Debito | null | undefined,
  fn: () => Promise<T>,
  op: Pick<OpcoesCreditos, "rpc"> & { estornarSe?: (resultado: T) => boolean } = {},
): Promise<T> {
  const cobrado = !!(scope && debito?.cobrado);
  let resultado: T;
  try {
    resultado = await fn();
  } catch (e) {
    if (cobrado) await estornarCreditos(scope!, debito!.referencia, `falhou: ${(e as Error)?.message ?? "erro"}`, op);
    throw e;
  }
  if (cobrado && op.estornarSe?.(resultado)) await estornarCreditos(scope!, debito!.referencia, "a IA não rodou", op);
  return resultado;
}

/** O ajuste voltou com uma pergunta, sem mudar nada: estorna (decisão do Maestro, 01/10: o founder não recebeu nada). */
export const voltouPergunta = (r: unknown): boolean => !!r && typeof r === "object" && (r as { status?: unknown }).status === "pergunta";

/**
 * A capa automática (a que a tela pede sozinha, cena 0, ou a refeita pela checagem, cena 1) entra no custo único da
 * primeira pauta (reauditoria, A1)? Sim quando o post é da pauta mais antiga da conta (lotes_gerados), ou quando a conta
 * ainda não tem pauta gravada (a primeira sendo escrita). Pauta nova, ou o banco fora: não (cobra como sempre).
 */
export async function capaIncluidaNaPrimeiraPauta(scope: Scope, postId: string): Promise<boolean> {
  const analiseId = postId.match(/^(.+)-p\d+$/)?.[1];
  if (!analiseId) return false;
  try {
    const client = await clientFor(scope);
    const { data, error } = await client.from("lotes_gerados").select("analise_id")
      .eq("workspace_id", scope.workspaceId).order("criado_em", { ascending: true }).limit(1);
    if (error || !Array.isArray(data)) return false;
    return !data.length || (data[0] as { analise_id?: unknown }).analise_id === analiseId;
  } catch {
    return false;
  }
}

/** Campos extras da resposta 402 nas rotas que respondem com erro(msg, status, extra). */
export function extrasSemCreditos(e: SemCreditos) {
  return { codigo: "sem_creditos", contato: CONTATO_CREDITOS, custo: e.custo, saldo: e.saldo };
}

/** Saldo do founder. null: créditos fora do ar (a tela não mostra nada). */
export async function lerCreditos(scope: Scope, op: Pick<OpcoesCreditos, "rpc"> = {}): Promise<SaldoCreditos | null> {
  try {
    const r = await (op.rpc ?? rpcPadrao(scope))("creditos_ler", { p_actor_user_id: scope.userId, p_workspace_id: scope.workspaceId });
    const d = (r.data ?? {}) as Record<string, unknown>;
    if (r.error || d.status !== "ok") return null;
    const saldo = numero(d.saldo), mensal = numero(d.mensal), consumo = numero(d.consumo);
    if (saldo === null || mensal === null || consumo === null || typeof d.renova_em !== "string") return null;
    return { saldo, mensal, renova_em: d.renova_em, consumo };
  } catch {
    return null;
  }
}

type Precos = Record<AcaoCreditada, { nome: string; creditos: number }>;

/**
 * Confere se o saldo cobre a ação, sem debitar (a pauta antecipada roda antes do clique e só é cobrada na
 * confirmação). Sem crédito, lança SemCreditos; créditos fora do ar, segue.
 */
export async function conferirSaldo(scope: Scope, acao: AcaoCreditada, op: Pick<OpcoesCreditos, "rpc"> & { precos?: () => Promise<Precos>; vezes?: number } = {}): Promise<void> {
  const saldo = await lerCreditos(scope, op);
  if (!saldo) return;
  // `vezes`: a ação cobrada mais de uma vez (as imagens do post na faixa grande, acoesDasImagens).
  const custo = (await (op.precos ?? (() => precosDosCreditos()))())[acao].creditos * Math.max(1, op.vezes ?? 1);
  if (saldo.saldo < custo) throw new SemCreditos(custo, saldo.saldo);
}

/** Tabela de preços do banco; o que faltar (ou o banco fora) vem do padrão. */
export async function precosDosCreditos(ler?: () => Promise<{ acao: string; nome: string; creditos: number }[]>): Promise<Precos> {
  const precos: Precos = { ...PRECOS_PADRAO };
  try {
    const linhas = await (ler ?? lerPrecosDoBanco)();
    for (const l of linhas) if (ehAcaoCreditada(l.acao) && Number.isInteger(l.creditos)) precos[l.acao] = { nome: l.nome, creditos: l.creditos };
  } catch {
    /* fica o padrão */
  }
  return precos;
}

async function lerPrecosDoBanco() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return [];
  const { createClient } = await import("@supabase/supabase-js");
  const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await client.from("creditos_precos").select("acao, nome, creditos");
  if (error) throw new Error(error.message);
  return (data ?? []) as { acao: string; nome: string; creditos: number }[];
}
