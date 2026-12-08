// Rodada 17 (Prisma): parecença de texto sem modelo, para achar entre as regras que o motor já tem as poucas que a
// validação precisa pôr diante do modelo (duplicata e conflito) e para pegar a regra reescrita quase igual de graça.

const VAZIAS = new Set([
  "a", "o", "as", "os", "um", "uma", "uns", "umas", "de", "da", "do", "das", "dos", "em", "na", "no", "nas", "nos", "e", "ou", "que", "se", "por", "para", "pra",
  "com", "sem", "ao", "aos", "como", "mas", "mais", "menos", "isso", "esta", "este", "essa", "esse", "ser", "tem", "ter", "seu", "sua", "seus", "suas", "dele",
  "dela", "cada", "toda", "todo", "todas", "todos", "quando", "onde", "qual", "quais", "nao", "sim", "so", "ja", "muito", "sobre", "entre", "ate", "depois",
  "antes", "mesmo", "mesma", "pode", "podem", "deve", "devem", "fica", "ficam", "faz", "fazer", "dita", "dito", "algo", "coisa", "aquilo", "ele", "ela", "eles",
]);

const semAcento = (t: string) => (t ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Os radicais das palavras de conteúdo: 5 primeiras letras, de modo que "lâmina" e "lâminas" são um só. */
export function radicais(texto: string): Set<string> {
  const r = new Set<string>();
  for (const w of semAcento(texto).split(/[^a-z0-9]+/)) {
    if (w.length < 3 || VAZIAS.has(w) || /^\d+$/.test(w)) continue;
    r.add(w.slice(0, 5));
  }
  return r;
}

/** Parecença de 0 a 1: radicais em comum sobre radicais no total. */
export function jaccard(a: Set<string>, b: Set<string>): number {
  if (!a.size || !b.size) return 0;
  let comum = 0;
  for (const x of a) if (b.has(x)) comum++;
  return comum / (a.size + b.size - comum);
}

/** Os `k` itens mais parecidos com o texto (só os que dividem alguma palavra), do mais para o menos. */
export function maisParecidos<T extends { texto: string }>(texto: string, itens: readonly T[], k: number): { item: T; nota: number }[] {
  const alvo = radicais(texto);
  return itens
    .map((item) => ({ item, nota: jaccard(alvo, radicais(item.texto)) }))
    .filter((x) => x.nota > 0)
    .sort((a, b) => b.nota - a.nota)
    .slice(0, k);
}
