// Rodada 18 (Vitral): apagar a PRÓPRIA conta pelo produto (botão em Sobre você). Mesma função do script de R17
// (apagarConta, em apagar-conta.ts): arquivos do Storage, vídeos do R2, pautas, login e a cascata do banco. Aqui entram só as
// travas de quem pede: o escopo vem da sessão (nunca do corpo) e o e-mail digitado tem de ser o da conta. Direito de apagar da
// LGPD: as linhas por e-mail da demonstração (leads, uso, validacao, analises) saem junto. Nada aqui chama IA.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Scope } from "@/lib/assinatura/contrato";
import { CONTATO } from "@/lib/legal";
import { r2 as r2Do } from "@/lib/video/r2";
import { acharContaDoDono, apagarConta, ErroDeApagar, type ClienteR2Apagar } from "./apagar-conta";
import { serviceFor } from "./repository";

export interface DependenciasMinhaConta {
  /** Padrão: o cliente service role, depois de conferir a sessão (serviceFor). */
  db?: SupabaseClient;
  /** Padrão: o R2 das envs; null sem chaves (com vídeo na conta, apagar recusa em vez de deixar vídeo órfão). */
  r2?: ClienteR2Apagar | null;
}

/** Apaga a conta do usuário da sessão. Falha com ErroDeApagar (status e frase prontos para a tela). */
export async function apagarMinhaConta(scope: Scope, emailDigitado: string, deps: DependenciasMinhaConta = {}): Promise<{ ok: true }> {
  const db = deps.db ?? (await serviceFor(scope));
  const r2 = deps.r2 !== undefined ? deps.r2 : r2Do();
  const conta = await acharContaDoDono(db, { userId: scope.userId, workspaceId: scope.workspaceId }, emailDigitado);
  const r = await apagarConta({ db, r2 }, conta, { aplicar: true, incluirLegado: true });
  // A conferência de antes de apagar recusou (um lugar que não deu para ler, vídeo sem as chaves do R2): nada foi apagado.
  if (r.resultado?.passos.some((p) => p.nome === "conferência" && !p.ok)) {
    throw new ErroDeApagar(502, "apagar_nao_comecou", `Não deu para apagar a sua conta agora e nada foi apagado. Tente de novo em instantes. Se não resolver, escreva para ${CONTATO}.`);
  }
  if (r.falhou) {
    throw new ErroDeApagar(
      502,
      "apagar_incompleto",
      `Não deu para apagar a conta inteira agora. Parte dos arquivos pode já ter sido apagada, e isso não volta. Tente de novo em instantes: a gente continua de onde parou. Se não resolver, escreva para ${CONTATO}.`,
    );
  }
  return { ok: true };
}
