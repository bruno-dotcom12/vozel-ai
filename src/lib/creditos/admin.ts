// /admin/creditos (Rodada 11): o Bruno vê e edita os créditos de cada conta, a tabela de preços e o valor mensal
// padrão. Tudo pela service role e pelas funções creditos_admin_* da migração 202610020120 (atrás da senha do admin).
import { createClient } from "@supabase/supabase-js";

export class CreditosIndisponiveis extends Error {
  constructor(motivo = "créditos indisponíveis") { super(motivo); }
}

export type RpcAdmin = (fn: string, args?: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>;

export interface ContaCreditos {
  workspace_id: string;
  email: string | null;
  saldo: number;
  mensal: number;
  /** Créditos usados desde a última renovação. */
  consumo: number;
  renova_em: string;
  ciclo_desde: string;
  criado_em: string;
  /** Abaixo de 20% do mensal. */
  acabando: boolean;
}

export interface PrecoAcao { acao: string; nome: string; creditos: number }

export interface PainelCreditos {
  contas: ContaCreditos[];
  precos: PrecoAcao[];
  mensal_padrao: number | null;
}

/** Abaixo de 20% do valor mensal (conta com mensal 0 nunca está "acabando"). */
export function acabando(c: { saldo: number; mensal: number }): boolean {
  return c.mensal > 0 && c.saldo < c.mensal * 0.2;
}

export function criarAdminCreditos(rpc: RpcAdmin, lerPrecos: () => Promise<PrecoAcao[]>, lerPadrao: () => Promise<number | null>) {
  async function chamar<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
    const r = await rpc(fn, args).catch((e: Error) => ({ data: null, error: { message: e.message } }));
    if (r.error) throw new CreditosIndisponiveis(`créditos: ${r.error.message.slice(0, 160)}`);
    return r.data as T;
  }
  return {
    /** Contas (as que acabam primeiro, depois as mais novas), preços e padrão. */
    async painel(): Promise<PainelCreditos> {
      const [linhas, precos, mensal_padrao] = await Promise.all([
        chamar<Omit<ContaCreditos, "acabando">[]>("creditos_admin_contas"),
        lerPrecos().catch(() => [] as PrecoAcao[]),
        lerPadrao().catch(() => null),
      ]);
      const contas = (Array.isArray(linhas) ? linhas : []).map((c) => ({ ...c, acabando: acabando(c) }));
      contas.sort((a, b) => Number(b.acabando) - Number(a.acabando) || (a.saldo / Math.max(1, a.mensal)) - (b.saldo / Math.max(1, b.mensal)));
      return { contas, precos, mensal_padrao };
    },
    ajustar: (workspaceId: string, v: { saldo?: number | null; mensal?: number | null; motivo?: string | null }, quem: string) =>
      chamar<{ saldo: number; mensal: number }>("creditos_admin_ajustar", {
        p_workspace_id: workspaceId, p_saldo: v.saldo ?? null, p_mensal: v.mensal ?? null, p_motivo: v.motivo ?? null, p_quem: quem,
      }),
    extra: (workspaceId: string, creditos: number, motivo: string, quem: string) =>
      chamar<number>("creditos_admin_extra", { p_workspace_id: workspaceId, p_creditos: creditos, p_motivo: motivo, p_quem: quem }),
    preco: (acao: string, creditos: number, quem: string) => chamar<boolean>("creditos_admin_preco", { p_acao: acao, p_creditos: creditos, p_quem: quem }),
    padrao: (mensal: number, quem: string) => chamar<number>("creditos_admin_padrao", { p_mensal: mensal, p_quem: quem }),
    /** Só o mensal padrão (o campo do convite), sem tocar nas contas. */
    mensalPadrao: () => lerPadrao().catch(() => null),
    /** Créditos mensais dos convites (null: o padrão). Vale para quem ainda não tem a linha de créditos. */
    convites: (emails: string[], mensal: number | null) => chamar<number>("creditos_definir_convites", { p_emails: emails, p_mensal: mensal }),
  };
}

function cliente() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new CreditosIndisponiveis("créditos: Supabase sem service role");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

/** O admin de produção (service role). */
export const adminCreditos = criarAdminCreditos(
  async (fn, args = {}) => {
    const { data, error } = await cliente().rpc(fn, args);
    return { data, error: error ? { message: error.message } : null };
  },
  async () => {
    const { data, error } = await cliente().from("creditos_precos").select("acao, nome, creditos").order("creditos", { ascending: false });
    if (error) throw new CreditosIndisponiveis(error.message);
    return (data ?? []) as PrecoAcao[];
  },
  async () => {
    const { data, error } = await cliente().from("creditos_config").select("mensal_padrao").maybeSingle();
    if (error) throw new CreditosIndisponiveis(error.message);
    return typeof data?.mensal_padrao === "number" ? data.mensal_padrao : null;
  },
);
