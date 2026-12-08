import { createClient } from "@supabase/supabase-js";
import { z } from "zod";

// Convites (só convidados até o pagamento). Tudo pela service role e pelas funções da migração 202610010091:
// a tabela não abre para o cliente. Falha de banco vira ConvitesIndisponiveis, e quem chama decide se fecha ou deixa
// passar (o cadastro fecha; o proxy deixa a rota conferir de novo).

export class ConvitesIndisponiveis extends Error {
  constructor(motivo = "convites indisponíveis") { super(motivo); }
}

/** Cliente service role, sem sessão. Nunca serve para dizer quem é a pessoa: só lê e grava convites. */
export function clienteServicoAuth() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new ConvitesIndisponiveis("Supabase sem service role");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

export const emailSchema = z.string().trim().toLowerCase().email().max(254);

/** Separa os e-mails colados (um por linha, ou com vírgula e ponto e vírgula), sem repetir. Os inválidos voltam à parte. */
export function separarEmails(texto: string): { validos: string[]; invalidos: string[] } {
  const validos = new Set<string>();
  const invalidos = new Set<string>();
  for (const pedaco of texto.split(/[\s,;]+/)) {
    const limpo = pedaco.trim().replace(/^<|>$/g, "");
    if (!limpo) continue;
    const r = emailSchema.safeParse(limpo);
    if (r.success) validos.add(r.data);
    else invalidos.add(limpo.slice(0, 120));
  }
  return { validos: [...validos], invalidos: [...invalidos] };
}

/** O e-mail tem convite ativo? */
export async function conviteAtivo(email: string): Promise<boolean> {
  const { data, error } = await clienteServicoAuth().rpc("convite_ativo", { p_email: email.trim().toLowerCase() });
  if (error || typeof data !== "boolean") throw new ConvitesIndisponiveis();
  return data;
}

export interface Convite { email: string; convidado_por: string; convidado_em: string; revogado_em: string | null; tem_conta: boolean }
export interface ContaSemConvite { user_id: string; email: string; criado_em: string; ultimo_acesso: string | null; confirmado: boolean }

export async function listarConvites(): Promise<Convite[]> {
  const { data, error } = await clienteServicoAuth().rpc("listar_convites");
  if (error || !Array.isArray(data)) throw new ConvitesIndisponiveis();
  return data as Convite[];
}

export async function contasSemConvite(): Promise<ContaSemConvite[]> {
  const { data, error } = await clienteServicoAuth().rpc("contas_sem_convite");
  if (error || !Array.isArray(data)) throw new ConvitesIndisponiveis();
  return data as ContaSemConvite[];
}

/** Convida os e-mails (até 200). Devolve quantos ficaram ativos agora (novos ou reativados). */
export async function convidar(emails: string[], quem: string): Promise<number> {
  const { data, error } = await clienteServicoAuth().rpc("convidar_emails", { p_emails: emails, p_quem: quem });
  if (error || typeof data !== "number") throw new ConvitesIndisponiveis();
  return data;
}

export async function revogar(email: string, quem: string): Promise<boolean> {
  const { data, error } = await clienteServicoAuth().rpc("revogar_convite", { p_email: email, p_quem: quem });
  if (error || typeof data !== "boolean") throw new ConvitesIndisponiveis();
  return data;
}

/** Janela de "criada agora": conta mais velha que isso nunca é apagada pela volta do login. */
export const JANELA_CONTA_NOVA_MS = 10 * 60 * 1000;

/**
 * Apaga a conta que acabou de nascer sem convite (Google cria a conta na primeira entrada). Só apaga quando a conta foi
 * criada nos últimos minutos e não tem workspace: conta antiga ou com dados nunca some por aqui.
 * true quando apagou. Qualquer dúvida (banco fora, leitura falhou) não apaga.
 */
export async function apagarContaRecemCriada(user: { id: string; created_at?: string | null }, agora = Date.now()): Promise<boolean> {
  const criada = Date.parse(user.created_at ?? "");
  if (!Number.isFinite(criada) || agora - criada > JANELA_CONTA_NOVA_MS || criada - agora > 60_000) return false;
  let servico: ReturnType<typeof clienteServicoAuth>;
  try { servico = clienteServicoAuth(); } catch { return false; }
  try {
    const { data, error } = await servico.from("workspaces").select("id").eq("owner_user_id", user.id).limit(1);
    if (error || !Array.isArray(data) || data.length > 0) return false;
    const apagou = await servico.auth.admin.deleteUser(user.id);
    if (apagou.error) {
      console.error("[convites] conta nova sem convite não foi apagada", apagou.error.status ?? "");
      return false;
    }
    return true;
  } catch {
    return false;
  }
}
