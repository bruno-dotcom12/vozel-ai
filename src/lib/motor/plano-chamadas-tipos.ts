// Rodada 15, plano de chamadas (docs/rodada-15/plano-de-chamadas.md e contrato-chamadas.md): a forma da recomendação,
// sem zod nem dados, para ir ao navegador (a tela do Vitral). Os tipos de chamada vivem só em constantes.ts
// (TIPOS_CHAMADA, da Forja); aqui fica a regra de cada um e a saída de recomendarPlano (plano-chamadas.ts, servidor).
import type { ObjetivoId, OfertaDirect, TipoChamada } from "./constantes";

/** Quando cada chamada cabe (vai ao porquê e ao estrategista do lote). */
export const REGRA_DA_CHAMADA: Record<TipoChamada, string> = {
  salvar: "só em post com algo que vale guardar: lista, guia, passo a passo, régua",
  compartilhar: "o post tem de ter alguém óbvio a quem mandar",
  comentar: "pergunta real e fácil de responder; nunca \"comenta SIM\"",
  material_dm: "só em post salvável com material de verdade; substitui a outra chamada",
  direct: "humana, ligada à dor do post",
  link: "quando há destino claro: kit, agenda, página",
  sem_chamada: "para posts de marca e bastidor que perdem força com pedido",
};

/** De onde veio a evidência de cada recomendação, da mais forte para a mais fraca. */
export type FonteEvidencia = "conta" | "concorrentes" | "nicho" | "tipo_de_conta" | "objetivo" | "geral";

export interface ChamadaRecomendada {
  tipo: TipoChamada;
  quantidade: number;
  /** O nome do tipo em TIPOS_CHAMADA (repetido para a tela não precisar procurar). */
  rotulo: string;
  /** Uma linha de porquê, com a evidência ("aparece em 38% dos posts acima da média do seu nicho"). */
  porque: string;
  /** O que tende a gerar (o `tende` de TIPOS_CHAMADA; nunca garantia). */
  tende_a: string;
}

export interface PlanoRecomendado {
  /** A quantidade de posts da pauta (as chamadas somam isso). */
  quantidade: number;
  /** Uma por tipo, maior quantidade primeiro. */
  chamadas: ChamadaRecomendada[];
  /** O plano em uma linha ("1 post com material no direct · 2 posts para mandar a alguém · 1 post para chamar no direct"). */
  resumo: string;
  /** Quanto de cada fonte pesou (posts acima da média usados), para a tela dizer "com base em". */
  evidencia: { fonte: FonteEvidencia; posts: number }[];
}

/** Um post da conta ou de um concorrente para a recomendação classificar (legenda e múltiplo sobre a média da conta). */
export interface PostParaChamada {
  legenda: string;
  multiplo: number | null;
}

export interface EntradaPlano {
  /**
   * O que o founder pode mandar no direct (preferencias.plano_chamadas.oferta_direct, da Forja). Ausente vale "nada":
   * material no direct só com tipo "material" e descrição; "produto" faz o direct apresentar o produto.
   */
  oferta_direct?: { tipo: OfertaDirect; descricao?: string | null } | null;
  nicho: string;
  /** O tipo de conta da empresa (o mesmo do acervo: marca_produto, servico_local, plataforma_saas...). */
  tipo_de_conta?: string | null;
  /** Os objetivos do founder (preferencias.objetivos). */
  objetivos: ObjetivoId[];
  /** Posts da pauta. */
  quantidade: number;
  /** A conta da empresa (F1b): os posts dela, ou só o @ (procura no acervo pré-computado). */
  conta?: { usuario?: string | null; posts?: PostParaChamada[] } | null;
  /** Os concorrentes (F1c): os posts deles, ou a chave do acervo (data/acervo/concorrentes/<chave>.json). */
  concorrentes?: { chave?: string | null; posts?: PostParaChamada[] } | null;
}
