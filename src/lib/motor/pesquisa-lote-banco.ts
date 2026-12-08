// Rodada 19 (pesquisa a cada lote): o cache da pesquisa de uma conta na tabela pesquisa_lote (migração 202610070240). A leitura
// vai pelo cliente da sessão (RLS: o dono) e filtra o domínio; a escrita usa a RPC v2, que revalida o dono e grava domínio.
// Sem a migração aditiva da coluna, a leitura falha e pesquisaDoLote trata como cache miss, faz nova pesquisa e tolera erro ao gravar.
import type { Scope } from "@/lib/assinatura/contrato";
import { clientFor, serviceFor } from "@/lib/workspace/repository";
import { pesquisaDaContaSchema, type PesquisaDaConta } from "./contrato";
import type { ArmazemDaPesquisa } from "./pesquisa-lote";

/** Uma linha da tabela como a pesquisa da conta; null quando o formato não bate (linha estragada vale como sem cache). */
export function deLinhaDaPesquisa(linha: unknown, dominioEsperado?: string): PesquisaDaConta | null {
  if (!linha || typeof linha !== "object") return null;
  const l = linha as Record<string, unknown>;
  if (dominioEsperado !== undefined && l.dominio !== dominioEsperado) return null;
  const r = pesquisaDaContaSchema.safeParse({ feita_em: l.feita_em, status: l.status, fatos: l.fatos, buscas: l.buscas, custo_usd: typeof l.custo_usd === "string" ? Number(l.custo_usd) : l.custo_usd });
  return r.success ? r.data : null;
}

/** O armazém da pesquisa de uma conta. Lança quando o banco falha (quem chama trata). */
export function armazemDaConta(scope: Scope): ArmazemDaPesquisa {
  return {
    async ler(dominio) {
      if (!dominio) return null;
      const client = await clientFor(scope);
      const { data, error } = await client.from("pesquisa_lote").select("dominio, feita_em, status, fatos, buscas, custo_usd").eq("workspace_id", scope.workspaceId).eq("dominio", dominio).maybeSingle();
      if (error) throw new Error(`pesquisa_lote: ${error.code ?? "erro"}`);
      return deLinhaDaPesquisa(data, dominio);
    },
    async gravar(p, dominio) {
      if (!dominio) return;
      const client = await serviceFor(scope);
      const { data, error } = await client.rpc("guardar_pesquisa_lote_v2", {
        p_actor_user_id: scope.userId, p_workspace_id: scope.workspaceId, p_dominio: dominio, p_feita_em: p.feita_em, p_status: p.status, p_fatos: p.fatos, p_buscas: p.buscas, p_custo_usd: p.custo_usd,
      });
      if (error || data !== "ok") throw new Error(`guardar_pesquisa_lote_v2: ${error?.code ?? String(data)}`);
    },
  };
}
