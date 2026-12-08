// Base dos avisos por e-mail da Rodada 8 (reunião de sexta, primeira hora, comentário no LinkedIn e perfis-alvo): o
// que cada conta quer receber, o token do descadastro de cada aviso, a trava que deixa tudo idempotente e o envio.
// Só no servidor. Tabelas e funções na migração 202610010085. Nada sai sem AVISOS_ENABLED=1, a chave e o remetente do
// Resend (os mesmos da pauta de domingo).
import { createHmac, timingSafeEqual } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { appOrigin } from "@/lib/assinatura/config";
import { contaLigada } from "@/lib/auth/conta";
import { enviarEmail, remetente, type EmailParaEnviar } from "@/lib/semanal/resend";
import { WorkspaceError } from "@/lib/workspace/drafts";
import { unavailable } from "@/lib/workspace/repository";

import { NOME_AVISO, TIPOS_AVISO, type TipoAviso } from "./tipos";
export { NOME_AVISO, TIPOS_AVISO, tipoDoToken, type TipoAviso } from "./tipos";

export type AvisosDaConta = Record<TipoAviso, boolean>;
export const AVISOS_PADRAO: AvisosDaConta = { reuniao: true, primeira_hora: true, linkedin_comentarios: true, perfis_alvo: true };

/** Os avisos por e-mail podem sair? motivo em português quando não. */
export function avisosDisponiveis(): { disponivel: boolean; motivo?: string } {
  if (!contaLigada()) return { disponivel: false, motivo: "Os avisos por e-mail precisam da sua conta ligada." };
  if (process.env.AVISOS_ENABLED !== "1") return { disponivel: false, motivo: "Os avisos por e-mail ainda não estão ligados." };
  if (!process.env.RESEND_API_KEY?.trim() || !remetente()) return { disponivel: false, motivo: "O envio por e-mail está sendo configurado." };
  return { disponivel: true };
}

// ---------- Token do descadastro (um por aviso) ----------

function segredo(): string {
  const s = process.env.EMAIL_SEMANAL_SEGREDO?.trim() || process.env.FREQUENCY_HMAC_KEY?.trim() || "";
  if (s.length < 32) throw new WorkspaceError(503, "dependency_unavailable", "Serviço temporariamente indisponível.");
  return s;
}
const assinar = (ws: string, tipo: TipoAviso) => createHmac("sha256", segredo()).update(`aviso:${tipo}:${ws}`).digest("base64url").slice(0, 32);

/** "a1.<workspace>.<n do tipo>.<assinatura>": o prefixo separa do token da pauta de domingo na mesma rota. */
export function tokenAviso(workspaceId: string, tipo: TipoAviso): string {
  return `a1.${Buffer.from(workspaceId).toString("base64url")}.${TIPOS_AVISO.indexOf(tipo)}.${assinar(workspaceId, tipo)}`;
}

/** O workspace e o aviso do token, se a assinatura confere. */
export function avisoDoToken(t: string | null | undefined): { workspaceId: string; tipo: TipoAviso } | null {
  const [v, a, n, b] = (t ?? "").split(".");
  const tipo = TIPOS_AVISO[Number(n)];
  if (v !== "a1" || !a || !tipo || !b || b.length !== 32) return null;
  const ws = Buffer.from(a, "base64url").toString("utf8");
  if (!/^[0-9a-f-]{36}$/i.test(ws)) return null;
  const esperada = Buffer.from(assinar(ws, tipo));
  const recebida = Buffer.from(b);
  return esperada.length === recebida.length && timingSafeEqual(esperada, recebida) ? { workspaceId: ws, tipo } : null;
}

// ---------- Banco (service role; só rotas com CRON_SECRET, webhook assinado ou token do e-mail) ----------

export function admin() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) unavailable();
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

/** O que a conta quer receber. Sem linha (ou migração ainda não aplicada): tudo ligado. */
export async function avisosDaConta(workspaceId: string): Promise<AvisosDaConta> {
  const { data, error } = await admin().from("avisos_founder").select("reuniao, primeira_hora, linkedin_comentarios, perfis_alvo").eq("workspace_id", workspaceId).maybeSingle();
  return !error && data ? { ...AVISOS_PADRAO, ...(data as Partial<AvisosDaConta>) } : AVISOS_PADRAO;
}

/** true só na primeira vez de (conta, tipo, chave): a trava contra evento repetido. Erro de banco: false (não envia). */
export async function reservarAviso(workspaceId: string, tipo: TipoAviso, chave: string, dados: Record<string, unknown> = {}): Promise<boolean> {
  if (tipo === "reuniao") return false;
  const { data, error } = await admin().rpc("reservar_aviso", { p_workspace_id: workspaceId, p_tipo: tipo, p_chave: chave.slice(0, 120), p_dados: dados });
  return !error && data === true;
}

export async function concluirAviso(workspaceId: string, tipo: TipoAviso, chave: string, r: { emailId?: string | null; erro?: string | null }): Promise<void> {
  await admin().rpc("concluir_aviso", { p_workspace_id: workspaceId, p_tipo: tipo, p_chave: chave.slice(0, 120), p_email_id: r.emailId ?? null, p_erro: r.erro ?? null });
}

/** Descadastro em um clique pelo token do e-mail: { ok, aviso }. Token que não confere: 404. */
export async function descadastrarAviso(token: string | null): Promise<{ ok: true; aviso: string }> {
  const a = avisoDoToken(token);
  if (!a) throw new WorkspaceError(404, "link_invalido", "Este link de descadastro não vale mais.");
  const { data, error } = await admin().rpc("descadastrar_aviso_founder", { p_workspace_id: a.workspaceId, p_tipo: a.tipo });
  if (error || data !== true) throw new WorkspaceError(404, "link_invalido", "Este link de descadastro não vale mais.");
  return { ok: true, aviso: NOME_AVISO[a.tipo] };
}

/** O dono da conta e o e-mail dele (o mesmo da pauta de domingo). */
export async function donoDaConta(workspaceId: string): Promise<{ userId: string; email: string } | null> {
  const { supabaseSemanalRepository } = await import("@/lib/semanal");
  return supabaseSemanalRepository.dono(workspaceId).catch(() => null);
}

/** Links do rodapé e o cabeçalho de descadastro em um clique (RFC 8058) de um aviso. */
export function linksDoAviso(workspaceId: string, tipo: TipoAviso): { linkDescadastro: string; linkPreferencias: string; cabecalhos: Record<string, string> } {
  const origem = appOrigin();
  const t = tokenAviso(workspaceId, tipo);
  return {
    linkDescadastro: `${origem}/descadastro?t=${encodeURIComponent(t)}`,
    linkPreferencias: `${origem}/app?aba=memoria#avisos`,
    cabecalhos: { "List-Unsubscribe": `<${origem}/api/email/descadastro?t=${encodeURIComponent(t)}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
  };
}

/** Envia pelo Resend (injetável nos testes). */
export type Enviar = (e: EmailParaEnviar) => Promise<string>;
export const enviarPadrao: Enviar = enviarEmail;
