// Onde a foto do founder criada com IA pode entrar (Rodada 10). Caso, prova e bastidor contam um fato real e antes e
// depois mostra um resultado: ali só foto real. Opinião, tutorial e capa genérica podem usar a criada com IA aprovada.
// Puro: a escolha da foto (midias/escolha.ts) e a sugestão do motor (engine) usam a mesma regra.

/** Tipos de pauta que pedem foto real. */
export const PAUTAS_SO_FOTO_REAL: readonly string[] = ["caso", "prova", "bastidor"];

export function fotoDeIAPodeIr(p: { template?: string; formato_motor?: string; tipo_pauta?: string }): boolean {
  if (p.template === "bastidor" || p.template === "antes-depois" || p.formato_motor === "bastidor") return false;
  return !p.tipo_pauta || !PAUTAS_SO_FOTO_REAL.includes(p.tipo_pauta);
}

/**
 * O texto fala de prova (resultado, antes e depois, cliente, depoimento, transformação): a foto criada com IA não entra
 * ali, em nenhum tipo de imagem. "antes" e "depois" só contam juntos (sozinhos são comuns em qualquer frase). A lâmina do
 * viral (imagem/dna.ts, laminaDeProva) e a capa do founder (rosto/no-post.ts) usam a mesma expressão.
 */
export const PROVA_NO_TEXTO = /\bantes\b[\s\S]{0,40}\bdepois\b|\b(resultado|prova|cliente|depoimento|testemunh|transforma[cç][aã]o|evid[eê]ncia|caso real|case real)/i;
