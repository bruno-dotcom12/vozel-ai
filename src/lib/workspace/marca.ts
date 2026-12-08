// "Esta é a minha empresa" (Sobre você): a conta passa a ser da empresa de uma pauta que ela gerou. É o único jeito de
// trocar a marca da conta (o PUT do contexto recusa outra empresa sem trocarMarca). O contexto confirmado sai da pauta
// (domínio, nicho, posicionamento, público e cores); das preferências antigas fica só o jeito de postar, para nenhum
// fato da empresa anterior ir junto. A memória do founder não muda.
import type { Scope } from "@/lib/assinatura/contrato";
import { contextoConfirmadoSchema, type ContextoConfirmado } from "@/lib/contexto/contrato";
import { preferenciasDeVisitante } from "@/lib/engine/conta";
import { preferenciasSchema, type Preferencias } from "@/lib/motor/contrato";
import { IDS_NICHO, type Analise } from "@/lib/types";
import { WorkspaceError } from "./drafts";
import type { ContextoConta } from "./contexto";

const corte = (s: string | null | undefined, n: number) => (s ?? "").replace(/\s+/g, " ").trim().slice(0, n);

/** O contexto confirmado de uma empresa a partir de uma pauta dela. */
export function contextoDaPauta(a: Analise): ContextoConfirmado {
  const nicho = (IDS_NICHO as readonly string[]).includes(a.nicho) ? a.nicho : "outro";
  const negocio = corte(a.resumo_negocio || a.posicionamento || a.brand?.description || a.brand?.nome, 1200) || a.brand.dominio;
  const p = a.brand?.paleta;
  return contextoConfirmadoSchema.parse({
    versao: 1,
    empresa: a.brand.dominio,
    revisao: 0,
    materiais: [],
    ...(p?.primaria && p.secundaria && p.destaque ? { paleta: { primaria: p.primaria, secundaria: p.secundaria, destaque: p.destaque } } : {}),
    entendimento: {
      negocio,
      segmento: "",
      publico: corte(a.publico, 300),
      nicho,
      evidencias: a.posicionamento ? [{ fonte: `pauta ${a.id}`.slice(0, 80), trecho: corte(a.posicionamento, 250) }] : [],
      duvidas: [],
      fonte: "ia",
    },
  });
}

export interface DependenciasMarca {
  temPauta: (scope: Scope, analiseId: string) => Promise<boolean>;
  analise: (analiseId: string) => Promise<Analise | null>;
  carregar: (scope: Scope) => Promise<ContextoConta>;
  salvar: (scope: Scope, input: { versaoEsperada: number; dados: unknown; trocarMarca?: boolean }) => Promise<ContextoConta>;
}

export function createMarcaService(deps: DependenciasMarca) {
  return {
    async tornarMinhaEmpresa(scope: Scope, analiseId: string): Promise<{ ok: true; empresa: string }> {
      // A pauta tem que ser desta conta; outra conta é 404 (nunca diz que existe).
      if (!(await deps.temPauta(scope, analiseId))) throw new WorkspaceError(404, "not_found", "Pauta não encontrada.");
      const a = await deps.analise(analiseId);
      if (!a?.brand?.dominio) throw new WorkspaceError(404, "not_found", "Pauta não encontrada.");
      const atual = await deps.carregar(scope);
      const contexto = contextoDaPauta(a);
      const estilo: Preferencias = atual.dados ? preferenciasDeVisitante(atual.dados) : preferenciasSchema.parse({});
      const dados = preferenciasSchema.parse({ ...estilo, founder: atual.dados?.founder ?? {}, publico_alvo: contexto.entendimento.publico || undefined, contexto_empresa: contexto });
      const salvo = await deps.salvar(scope, { versaoEsperada: atual.versao, dados, trocarMarca: true });
      return { ok: true, empresa: salvo.dados?.contexto_empresa?.empresa ?? contexto.empresa };
    },
  };
}
