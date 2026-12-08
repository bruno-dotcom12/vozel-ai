import { preservarConfirmacoesRegra } from "@/lib/auditoria-r22/confirmacao";
// Contexto do onboarding salvo na conta (tabela workspace_contexto): o objeto de preferências inteiro,
// com contexto_empresa, materiais já extraídos, pesquisa de mercado e conhecimento_founder.
// Leitura pelo RLS com a sessão; escrita só pela RPC de service role, com controle otimista de versão.
import { z } from "zod";
import type { Scope } from "@/lib/assinatura/contrato";
import { preferenciasSchema, type Preferencias } from "@/lib/motor/contrato";
import { validScope, WorkspaceError } from "./drafts";
import { clientFor, serviceFor, unavailable } from "./repository";

/**
 * Teto do objeto salvo, em bytes UTF-8. O schema já limita cada campo (contexto_empresa a 30 mil caracteres,
 * brand book a 20 mil, fala a 6 mil, pesquisa e notícias por item): no pior caso, tudo acentuado, dá perto de 200 KB.
 */
export const LIMITE_CONTEXTO_BYTES = 256_000;

/**
 * Mesmo schema que o motor aceita em /api/analyze: o que está salvo pode ir direto para a geração. Menos a história
 * pedida (Rodada 17), que vale para uma pauta só: guardada, grudaria em todas as seguintes.
 */
export const contextoContaSchema = preferenciasSchema.omit({ historia_pedida: true, pesquisa_lote: true });

export type ContextoConta = { dados: Preferencias | null; versao: number; atualizado_em: string | null };
export type SalvarContextoResultado = { kind: "ok"; versao: number; atualizado_em: string } | { kind: "conflict" } | { kind: "missing" };

export interface ContextoRepository {
  carregar(scope: Scope): Promise<{ dados: unknown; versao: number; atualizado_em: string } | null>;
  salvar(scope: Scope, input: { versaoEsperada: number; dados: Preferencias }): Promise<SalvarContextoResultado>;
}

/** O registro da última troca de frequência: novo quando ela mudou; senão, o que já havia. */
export function comTrocaDeFrequencia(atual: Preferencias | undefined, dados: Preferencias, agora = new Date()): Preferencias {
  const de = atual?.frequencia_escolhida;
  const para = dados.frequencia_escolhida;
  if (de && para && de !== para) return { ...dados, troca_frequencia: { de, para, em: agora.toISOString() } };
  if (!dados.troca_frequencia && atual?.troca_frequencia) return { ...dados, troca_frequencia: atual.troca_frequencia };
  return dados;
}

export function createContextoService(repository: ContextoRepository) {
  return {
    /** Sem nada salvo, devolve vazio com versão 0 (o próximo PUT usa versaoEsperada 0). */
    async carregar(scope: Scope): Promise<ContextoConta> {
      validScope(scope);
      const row = await repository.carregar(scope);
      if (!row) return { dados: null, versao: 0, atualizado_em: null };
      return { dados: row.dados as Preferencias, versao: row.versao, atualizado_em: row.atualizado_em };
    },
    /**
     * A conta é de uma marca: o contexto salvo não troca de empresa sem trocarMarca (a tela pede isso de propósito).
     * Contexto de outro site é recusado (422 "outra_marca") e fica só no aparelho; contexto sem empresa mantém a
     * empresa já confirmada. Assim a memória do founder nunca passa a valer para outra marca.
     */
    async salvar(scope: Scope, input: { versaoEsperada: number; dados: unknown; trocarMarca?: boolean }): Promise<ContextoConta> {
      validScope(scope);
      if (!Number.isSafeInteger(input.versaoEsperada) || input.versaoEsperada < 0)
        throw new WorkspaceError(400, "invalid_context", "Versão do contexto inválida.");
      const parsed = contextoContaSchema.safeParse(input.dados);
      if (!parsed.success) throw new WorkspaceError(400, "invalid_context", "Revise os dados do contexto.");
      let dados = parsed.data;
      const atual = (await repository.carregar(scope))?.dados as Preferencias | undefined;
      // Rodada 9: a troca de frequência fica registrada (uma mudança por vez no ajuste de 4 semanas); a tela não precisa
      // mandar de volta o registro antigo.
      dados = preservarConfirmacoesRegra(atual, comTrocaDeFrequencia(atual, dados), input.trocarMarca);
      if (!input.trocarMarca) {
        const empresaAtual = atual?.contexto_empresa?.empresa;
        const empresaNova = dados.contexto_empresa?.empresa;
        if (empresaAtual && empresaNova && empresaNova !== empresaAtual)
          throw new WorkspaceError(422, "outra_marca", `Esta conta é da ${empresaAtual}. O que você preencher para outro site fica só neste aparelho.`);
        if (empresaAtual && !empresaNova && atual?.contexto_empresa) dados = { ...dados, contexto_empresa: atual.contexto_empresa };
      }
      if (Buffer.byteLength(JSON.stringify(dados), "utf8") > LIMITE_CONTEXTO_BYTES)
        throw new WorkspaceError(413, "body_too_large", "Contexto grande demais.");
      const result = await repository.salvar(scope, { versaoEsperada: input.versaoEsperada, dados });
      if (result.kind === "missing") throw new WorkspaceError(404, "not_found", "Workspace não encontrado.");
      if (result.kind === "conflict")
        throw new WorkspaceError(409, "version_conflict", "O contexto mudou em outra aba ou aparelho. Recarregue antes de salvar.");
      return { dados, versao: result.versao, atualizado_em: result.atualizado_em };
    },
  };
}

const linhaSchema = z.object({
  workspace_id: z.uuid(),
  dados: z.record(z.string(), z.unknown()),
  versao: z.number().int().positive(),
  atualizado_em: z.string(),
});

export const supabaseContextoRepository: ContextoRepository = {
  async carregar(scope) {
    const client = await clientFor(scope);
    const { data, error } = await client.from("workspace_contexto")
      .select("workspace_id, dados, versao, atualizado_em").eq("workspace_id", scope.workspaceId).maybeSingle();
    if (error) unavailable();
    if (!data) return null;
    const row = linhaSchema.safeParse(data);
    if (!row.success || row.data.workspace_id !== scope.workspaceId) unavailable();
    return { dados: row.data.dados, versao: row.data.versao, atualizado_em: row.data.atualizado_em };
  },
  async salvar(scope, input) {
    const client = await serviceFor(scope);
    const { data, error } = await client.rpc("salvar_workspace_contexto", {
      p_actor_user_id: scope.userId, p_workspace_id: scope.workspaceId,
      p_versao_esperada: input.versaoEsperada, p_dados: input.dados,
    });
    if (error || !data || typeof data !== "object") unavailable();
    const r = data as { status?: unknown; versao?: unknown; atualizado_em?: unknown };
    if (r.status === "missing" || r.status === "conflict") return { kind: r.status };
    if (r.status !== "ok" || !Number.isSafeInteger(r.versao) || (r.versao as number) < 1 || typeof r.atualizado_em !== "string") unavailable();
    return { kind: "ok", versao: r.versao as number, atualizado_em: r.atualizado_em };
  },
};

const service = createContextoService(supabaseContextoRepository);
export const carregarContexto = service.carregar;
export const salvarContexto = service.salvar;
