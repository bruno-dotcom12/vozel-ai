// Rodada 20 (auditoria 08/10): a pauta que não pode rodar com IA vira erro claro para a pessoa, nunca uma pauta feita
// sem IA escondida. A rota devolve o status e a mensagem; a tela ao vivo mostra a mensagem como veio.

export type CodigoErroDaPauta = "limite_visitante" | "teto_global" | "ia_indisponivel";

export class ErroDaPauta extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly codigo: CodigoErroDaPauta,
  ) {
    super(message);
    this.name = "ErroDaPauta";
  }
}

/** Sem conta: o acesso já usou as pautas de teste. */
export const MSG_LIMITE_VISITANTE = "Este acesso já usou as pautas de teste. Para criar mais, entre na sua conta.";
/** Proteção contra script: muitas pautas na mesma instância no mesmo dia. */
export const MSG_TETO_GLOBAL = "Muita gente criando pautas agora. Tente de novo em alguns minutos.";

/** Pauta pronta que não entrou na conta (o registro do lote falhou): a pessoa precisa saber antes de editar. */
export const AVISO_FORA_DA_CONTA =
  "Esta pauta não ficou guardada na sua conta. Baixe agora o que quiser usar: as mudanças nos posts não vão ficar salvas.";

export const AVISO_MEMORIA_INDISPONIVEL =
  "Não conseguimos consultar suas histórias para esta pauta. Ela segue com as outras informações disponíveis.";
export const AVISO_APRENDIZADO_INDISPONIVEL =
  "Não conseguimos consultar o que aprendemos com suas avaliações para esta pauta. Ela segue com as outras informações disponíveis.";

/** A IA não respondeu depois das novas tentativas e a pauta exige IA (R21): para aqui, sem pauta feita sem IA. */
export const MSG_IA_INDISPONIVEL = "A IA está instável agora. Tente de novo em alguns minutos; nenhum crédito foi usado.";

/** Erro de rede ou de servidor sobrecarregado (não é resposta ruim do modelo nem chave inválida). */
export const ehFalhaDeConexao = (msg: string) => /connection error|fetch failed|network|econn(?:reset|refused)|etimedout|enotfound|socket hang up|timed? ?out|HTTP (?:5\d\d|529)|overloaded/i.test(msg);

/** Esperas (ms) antes da 2ª e da 3ª tentativa depois de falha de conexão. `IA_RECONEXAO_MS="0,0"` zera (testes). */
export function esperasDeReconexaoMs(env: Record<string, string | undefined> = process.env): number[] {
  const v = (env.IA_RECONEXAO_MS ?? "2000,6000").split(",").map((x) => Number(x.trim())).filter((n) => Number.isFinite(n) && n >= 0);
  return v.length ? v.slice(0, 2) : [2000, 6000];
}

/**
 * Decisão do Bruno (11/10): com a IA configurada, falha de IA depois das novas tentativas PARA com erro claro, nunca vira a versão
 * sem IA (e o crédito é estornado). É o padrão. Só `exigirIa: false` na chamada ou PAUTA_EXIGE_IA=0 voltam à versão sem IA com aviso
 * (uso interno e testes). Sem IA configurada (sem chave), a versão sem IA com aviso continua, porque não houve falha.
 */
export const exigeIa = (op: { exigirIa?: boolean }, env: Record<string, string | undefined> = process.env) => op.exigirIa === false || env.PAUTA_EXIGE_IA === "0" ? false : true;
