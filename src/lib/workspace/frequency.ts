import { createHmac } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { PrivateHttpError } from "@/lib/auth/http";
import { createSessionClient } from "@/lib/auth/server";
import type { Scope } from "@/lib/assinatura/contrato";
import { execucaoDoServidor } from "./servidor";

/** Limite diário vindo de variável: inteiro de 1 a 1000; qualquer outra coisa usa o padrão. */
export function limiteDoDia(valor: string | undefined, padrao: number): number {
  const n = Number((valor ?? "").trim());
  return Number.isInteger(n) && n >= 1 && n <= 1000 ? n : padrao;
}

type Action = "otp_send" | "otp_verify" | "checkout" | "provider" | "gravacao" | "entrevista" | "midia_envio" | "conversa" | "video_render" | "video_ajuste" | "capa_ilustrativa" | "resposta_rascunho";
const POLICY: Record<Action, { windowSeconds: number; limit: number }> = {
  otp_send: { windowSeconds: 3600, limit: 5 },
  otp_verify: { windowSeconds: 3600, limit: 10 },
  checkout: { windowSeconds: 3600, limit: 5 },
  provider: { windowSeconds: 3600, limit: 30 },
  // Cada gravação paga transcrição (até 5 min, ~US$ 0,02): 30 por hora seguram abuso sem travar uma entrevista.
  gravacao: { windowSeconds: 3600, limit: 30 },
  // Cada geração de perguntas paga o LLM; a entrevista da semana é gerada uma vez, então 6 por hora sobram.
  entrevista: { windowSeconds: 3600, limit: 6 },
  // Cada link de envio direto deixa subir até 16 MB no bucket: 40 por hora bastam para uma sessão de fotos.
  midia_envio: { windowSeconds: 3600, limit: 40 },
  // Entrevista em conversa: cada turno paga uma chamada curta ao Haiku (~US$ 0,002); a conversa tem até 25 turnos.
  conversa: { windowSeconds: 3600, limit: 60 },
  // Cada render ocupa a função com ffmpeg por até alguns minutos: 15 por hora cobrem ajustes seguidos.
  video_render: { windowSeconds: 3600, limit: 15 },
  // "Pedir ajuste" do vídeo: uma chamada curta ao Haiku (e a transcrição, por voz) por pedido; 60 por hora.
  video_ajuste: { windowSeconds: 3600, limit: 60 },
  // Rodada 20 (decisão do Bruno, 08/10): pauta e imagem não têm limite por dia, só os créditos do mês. A imagem com conta
  // tem só o freio de rajada contra laço e robô: 40 por hora (LIMITE_CAPAS_HORA muda sem mexer no código).
  capa_ilustrativa: { windowSeconds: 3600, limit: limiteDoDia(process.env.LIMITE_CAPAS_HORA, 40) },
  // Rodada 8: rascunho de resposta a comentário ou DM (Haiku para classificar e Sonnet para escrever, ~US$ 0,01 cada),
  // por conta por dia. O teto da função no banco é 100. LIMITE_RESPOSTAS_DIA muda sem mexer no código.
  resposta_rascunho: { windowSeconds: 86400, limit: Math.min(100, limiteDoDia(process.env.LIMITE_RESPOSTAS_DIA, 100)) },
};

function unavailable(): never { throw new PrivateHttpError(503, "dependency_unavailable", "Serviço temporariamente indisponível."); }

/** Only the HMAC digest reaches SQL; no email or IP appears in the ledger. */
export async function reserveFrequency(action: Action, identity: string, scope?: Scope): Promise<void> {
  const secret = process.env.FREQUENCY_HMAC_KEY;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!secret || Buffer.byteLength(secret, "utf8") < 32 || !url || !key) unavailable();
  // Webhook e cron da caixa rodam sem sessão (comoServidor): a conta vem do banco, lida por quem chamou.
  if (scope && execucaoDoServidor(scope)) {
    if (identity !== scope.workspaceId) unavailable();
  } else if (scope) {
    try {
      const client = await createSessionClient();
      const { data, error } = await client.auth.getUser();
      if (error || data.user?.id !== scope.userId || identity !== scope.workspaceId) unavailable();
    } catch { return unavailable(); }
  } else if (action !== "otp_send" && action !== "otp_verify") unavailable();
  const identityHash = createHmac("sha256", secret).update(`${action}:${identity.trim().toLowerCase()}`).digest("hex");
  const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await client.rpc("reserve_workspace_frequency", {
    p_action: action, p_identity_hash: identityHash,
    p_window_seconds: POLICY[action].windowSeconds, p_limit: POLICY[action].limit,
  });
  if (error || typeof data !== "boolean") unavailable();
  if (!data) throw new PrivateHttpError(429, "rate_limited", "Tente novamente mais tarde.");
}

export function reserveCheckoutFrequency(scope: Scope) { return reserveFrequency("checkout", scope.workspaceId, scope); }
export function reserveProviderFrequency(scope: Scope) { return reserveFrequency("provider", scope.workspaceId, scope); }
export function reserveGravacaoFrequency(scope: Scope) { return reserveFrequency("gravacao", scope.workspaceId, scope); }
export function reserveEntrevistaFrequency(scope: Scope) { return reserveFrequency("entrevista", scope.workspaceId, scope); }
export function reserveMidiaEnvioFrequency(scope: Scope) { return reserveFrequency("midia_envio", scope.workspaceId, scope); }
export function reserveConversaFrequency(scope: Scope) { return reserveFrequency("conversa", scope.workspaceId, scope); }
export function reserveVideoRenderFrequency(scope: Scope) { return reserveFrequency("video_render", scope.workspaceId, scope); }
export function reserveVideoAjusteFrequency(scope: Scope) { return reserveFrequency("video_ajuste", scope.workspaceId, scope); }

/**
 * Limite de uma ação cara (rajada de imagens por hora, rascunhos de resposta por dia): true quando pode seguir, false
 * quando a janela encheu.
 * Falha da conferência (banco fora, migração ainda não aplicada) deixa seguir e vai para o log: o limite existe para
 * frear exagero, não pode travar o uso normal.
 */
export async function cabeNoLimite(acao: "capa_ilustrativa" | "resposta_rascunho", scope: Scope): Promise<boolean> {
  try {
    await reserveFrequency(acao, scope.workspaceId, scope);
    return true;
  } catch (e) {
    if (e instanceof PrivateHttpError && e.status === 429) return false;
    console.error(`[limite] ${acao} sem conferência (${e instanceof PrivateHttpError ? e.code : "erro"}); seguiu`);
    return true;
  }
}

export const MSG_IMAGENS_RAJADA = "Você pediu muitas imagens em pouco tempo. Tente de novo daqui a pouco.";
