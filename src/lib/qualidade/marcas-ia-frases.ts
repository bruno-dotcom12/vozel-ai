/** Experimento R20: não atribui autoria a um texto; localiza fragmentos para revisão humana. */
export const ritmoPorFraseLigado = () => process.env.RITMO_POR_FRASE === "1";

export interface FragmentoDeRitmo {
  frase: string;
  indice: number;
  palavras: number;
}

// Heurística conservadora, não analisador sintático: presença destes verbos evita reprovar uma oração curta.
const VERBO = /\b(?:sou|somos|eh|sao|foi|foram|era|eram|esta|estao|estava|estavam|tem|tenho|tinha|tinham|ha|houve|vai|vou|vamos|vem|veio|vi|viu|vimos|dei|deu|dou|disse|diz|fiz|fez|faz|quer|quero|pode|posso|sabe|sei|e|\p{L}{3,}(?:ou|ei|ava|avam|aram|eram|iram|amos|emos|imos|ndo|ar|er|ir))\b/u;
const normalizar = (t: string) => t.replace(/(^|[^\p{L}])[éÉ](?=[^\p{L}]|$)/gu, "$1eh").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** Quebra visual simples não encerra frase; nunca agrega campos/lâminas distintos. */
export function frasesDoCampo(texto: string): string[] {
  return texto.replace(/(?:^|\s)#\S+/g, " ").replace(/(?<![.!?…])\n(?!\s*\n)/g, " ")
    .split(/(?<=[.!?…])\s+|\n\s*\n/).map((f) => f.trim()).filter((f) => /[\p{L}\p{N}]/u.test(f));
}

/** Três fragmentos contíguos, com 1–5 palavras e sem sinal de verbo, dentro do MESMO campo.
 * Perguntas, listas, frases com verbo e títulos únicos não contam. Frase longa não é erro de ritmo.
 * A chave permanece desligada: a régua não reconhece clareza, causalidade nem todos os verbos portugueses.
 */
export function fragmentosDeRitmo(texto: string): FragmentoDeRitmo[] {
  const frases = frasesDoCampo(texto);
  const resultado: FragmentoDeRitmo[] = [];
  let fila: FragmentoDeRitmo[] = [];
  const fechar = () => { if (fila.length >= 3) resultado.push(...fila); fila = []; };
  frases.forEach((frase, indice) => {
    const palavras = (frase.match(/[\p{L}\p{N}]+/gu) ?? []).length;
    if (palavras > 0 && palavras <= 5 && /[.!]$/.test(frase) && !/^[\s\d]*[.)]|^[-•✓]/u.test(frase)
      && !VERBO.test(normalizar(frase))) fila.push({ frase, indice, palavras });
    else fechar();
  });
  fechar();
  return resultado;
}
