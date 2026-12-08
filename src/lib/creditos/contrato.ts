// Créditos do piloto (Rodada 11): o contrato que a tela também usa (sem Node). O servidor fica em ./index.ts; o banco,
// na migração 202610020120.

/** As ações de IA que custam créditos. O preço de cada uma fica no banco (creditos_precos), editável no /admin. */
export const ACOES_CREDITADAS = ["primeira_pauta", "pauta_nova", "capa_ia", "foto_founder_ia", "pesquisa_concorrentes", "ajuste_post", "video", "analise_site"] as const;
export type AcaoCreditada = (typeof ACOES_CREDITADAS)[number];

/**
 * Preços iniciais, os mesmos da migração (1 crédito ~ US$ 0,04 de custo de IA, pelo custos_ia de 30/09 e 01/10).
 * Servem de reserva quando o banco não responde; o que vale é a tabela do banco.
 */
export const PRECOS_PADRAO: Record<AcaoCreditada, { nome: string; creditos: number }> = {
  // Auditoria da noite (A1): o onboarding inteiro é um custo só (ler o negócio, pesquisar o mercado e escrever a
  // semana), anunciado no começo e cobrado no Gerar. Ler o negócio e a pesquisa não cobram à parte.
  primeira_pauta: { nome: "Primeira pauta", creditos: 15 },
  pauta_nova: { nome: "Pauta nova", creditos: 10 },
  capa_ia: { nome: "Capa por IA", creditos: 2 },
  foto_founder_ia: { nome: "Foto sua por IA", creditos: 2 },
  pesquisa_concorrentes: { nome: "Pesquisa de concorrentes", creditos: 4 },
  ajuste_post: { nome: "Ajuste de post ou arte", creditos: 1 },
  video: { nome: "Edição de vídeo", creditos: 3 },
  analise_site: { nome: "Análise do site", creditos: 1 },
};

/**
 * Imagens de IA de um post, preço POR FAIXA (decisão do Bruno, R15, auditoria item 8): a capa e até 3 imagens
 * (até 4 no total) são uma ação, ao preço da capa (2 créditos); 5 imagens ou mais (a capa e 4 ou mais), duas ações
 * (4 créditos). A tabela de preços não muda: a faixa grande cobra a capa duas vezes, com referências separadas.
 */
export const IMAGENS_NA_FAIXA_BASE = 4;
export const acoesDasImagens = (imagens: number): 1 | 2 => (imagens > IMAGENS_NA_FAIXA_BASE ? 2 : 1);

/** O custo das imagens na tela: a faixa base e a grande ("usa 2 créditos; com 5 imagens ou mais, 4"). */
export function textoDoCustoDasImagens(precoCapa: number): string {
  return `${textoDoCusto(precoCapa)}; com 5 imagens ou mais, ${precoCapa * 2}`;
}

export const MENSAL_PADRAO = 100;
export const CONTATO_CREDITOS = "suporte.metodoclaro@gmail.com";
export const MSG_SEM_CREDITOS = "Seus créditos deste mês acabaram. Fale com a gente para liberar mais.";

/** Saldo do founder (GET /api/conta/creditos). */
export interface SaldoCreditos {
  saldo: number;
  mensal: number;
  /** Próxima renovação (ISO). */
  renova_em: string;
  /** Créditos usados desde a última renovação. */
  consumo: number;
}

/** Resposta de GET /api/conta/creditos. Com ?acao=, vem também o preço dela e se o saldo cobre. */
export interface RespostaCreditos {
  /** null: os créditos ainda não estão ligados (migração não aplicada ou banco fora). A tela não mostra nada. */
  saldo: SaldoCreditos | null;
  precos: Record<AcaoCreditada, { nome: string; creditos: number }>;
  acao?: { acao: AcaoCreditada; creditos: number; cabe: boolean };
  contato: string;
}

export const ehAcaoCreditada = (v: unknown): v is AcaoCreditada => typeof v === "string" && (ACOES_CREDITADAS as readonly string[]).includes(v);

/** "esta pauta usa 10 créditos": o texto do custo antes de uma ação cara. */
export function textoDoCusto(creditos: number): string {
  return creditos === 1 ? "usa 1 crédito" : `usa ${creditos} créditos`;
}
