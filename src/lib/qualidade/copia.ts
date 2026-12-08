// Rodada 14 (auditoria independente, achado 9): o pedido do post leva texto real do viral de outro criador (o gancho
// do principal e dos apoios, a fala e o texto dos 3 primeiros segundos, a transcrição do Reels, o texto visível das
// lâminas lido no DNA). A única trava era a instrução "nunca copie". Aqui a conferência em código, sem IA: sequência
// longa de palavras seguidas igual ao texto do viral, ou o molde do gancho preenchido com as palavras do próprio viral,
// manda reescrever. Regra geral (nenhuma frase, caso ou nicho fixo). Puro, menos o registro em memória dos textos.

/** Palavras seguidas iguais ao texto do viral a partir das quais é cópia. */
export const PALAVRAS_SEGUIDAS_COPIA = 6;
/** Fração das palavras de conteúdo do gancho do viral que, repetidas no gancho do post, fazem do molde uma cópia. */
export const FRACAO_MOLDE_COPIADO = 0.5;

const semAcento = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
export const tokens = (t: string) => semAcento(t).match(/[\p{L}\p{N}]+/gu) ?? [];

/** Palavras vazias: não carregam o conteúdo de um texto (a sequência só de palavras assim não é cópia). */
const VAZIAS = new Set(
  `a o as os um uma uns umas de da do das dos em no na nos nas num numa para pra por pelo pela pelos pelas com sem que se e
  ou mas nem eu voce voces ele ela eles elas nos a gente me te lhe meu minha seu sua nosso nossa isso isto esse essa este
  esta aquele aquela muito mais menos ja nao sim tambem so como quando onde quem qual porque entao ai la aqui ali ao aos
  eh sao foi era ser ter tem tinha vai vou estou esta estava fazer faz fiz pode posso`
    .split(/\s+/)
    .filter(Boolean),
);
export const conteudo = (w: string) => w.length >= 3 && !VAZIAS.has(w);

/**
 * O primeiro trecho de `n` ou mais palavras seguidas do texto que também está numa das fontes (sem acento, sem
 * pontuação), com pelo menos 2 palavras de conteúdo; null sem cópia.
 */
export function trechoCopiado(texto: string, fontes: string[], n = PALAVRAS_SEGUIDAS_COPIA): string | null {
  const t = tokens(texto);
  if (t.length < n) return null;
  const gramas = new Set<string>();
  for (const f of fontes) {
    const ft = tokens(f);
    for (let i = 0; i + n <= ft.length; i++) gramas.add(ft.slice(i, i + n).join(" "));
  }
  if (!gramas.size) return null;
  for (let i = 0; i + n <= t.length; i++) {
    const janela = t.slice(i, i + n);
    if (janela.filter(conteudo).length >= 2 && gramas.has(janela.join(" "))) {
      // Estica até onde a cópia vai (para o founder e a reescrita verem o trecho inteiro).
      let fim = i + n;
      while (fim < t.length && gramas.has(t.slice(fim - n + 1, fim + 1).join(" "))) fim++;
      return t.slice(i, fim).join(" ");
    }
  }
  return null;
}

/**
 * O molde do gancho preenchido com as palavras do próprio viral: o gancho do post repete a maior parte das palavras de
 * conteúdo do gancho do viral (a construção pode ser a mesma; as palavras são da empresa). Devolve as palavras
 * repetidas, ou null.
 */
export function moldeCopiado(ganchoPost: string, ganchoViral: string): string[] | null {
  const doViral = [...new Set(tokens(ganchoViral).filter(conteudo))];
  if (doViral.length < 3) return null;
  const doPost = new Set(tokens(ganchoPost).filter(conteudo));
  const repetidas = doViral.filter((w) => doPost.has(w));
  return repetidas.length >= 3 && repetidas.length / doViral.length >= FRACAO_MOLDE_COPIADO ? repetidas : null;
}

// ---------- Os textos de cada viral, por id ----------
//
// O pedido do post é montado com os candidatos do lote (radar/origem.ts); o portão roda mais tarde no mesmo processo e
// só tem o viral_origem do post (sem o gancho do viral). O lote registra aqui o texto de cada candidato (dado do radar,
// o mesmo para todas as contas: nada de cliente) e o portão lê pelo id. Teto de entradas para não crescer sem fim.

export interface TextosDoViral {
  /** O gancho (texto da capa ou primeira fala). */
  gancho: string;
  /** Os outros textos que o pedido mostra: transcrição, fala e tela dos 3 primeiros segundos, texto das lâminas. */
  outros: string[];
}

const MAX_REGISTRO = 2000;
const registro = new Map<string, TextosDoViral>();

/** Guarda os textos de um viral (o último registro vale). */
export function lembrarTextosDoViral(id: string, textos: TextosDoViral): void {
  if (!id) return;
  if (registro.size >= MAX_REGISTRO && !registro.has(id)) registro.delete(registro.keys().next().value as string);
  registro.set(id, { gancho: textos.gancho ?? "", outros: textos.outros.filter((x) => x?.trim()) });
}

/** Os textos de um viral registrado pelo lote; undefined sem registro. */
export const textosDoViralRegistrado = (id: string): TextosDoViral | undefined => registro.get(id);

/** Só para os testes. */
export function esquecerTextosDosVirais(): void {
  registro.clear();
}
