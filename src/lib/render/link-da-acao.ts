// A pílula da chamada final leva o link (ou o @) da marca; o texto da lâmina não repete (R17, banca cega do rosto:
// "o link aparece duas vezes, no texto e no botão"). Puro, sem dependência de arte.

const escapar = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Ligações que sobram penduradas no fim da frase quando o link sai ("Conheça a NOZ em", "saiba mais pelo link:"). */
const PENDURADAS = /(?:\s+|^)(?:(?:saiba mais|conheça|acesse|visite|veja|fale|entre|clique)\s+)?(?:(?:em|no|na|pelo|pela|ao|nosso|nossa|site|link|aqui|:)\s*)+$/i;
const SO_LIGACAO = /^(?:(?:saiba mais|acesse|visite|veja|clique|em|no|na|pelo|pela|ao|nosso|nossa|site|link|aqui)\s*:?\s*)+$/i;

/**
 * Tira do texto o link/arroba que a pílula já mostra. Reconhece o link com protocolo, www e barra no fim, sem diferenciar
 * maiúsculas. Sobrando só uma ligação pendurada ("em", "no site"), ela sai junto; sobrando nada, devolve "".
 */
export function semLinkRepetido(texto: string, acao: string): string {
  const alvo = acao.trim().replace(/^https?:\/\//i, "").replace(/^www\./i, "").replace(/\/+$/, "");
  if (!alvo || !texto) return texto;
  const link = new RegExp(`(?<![\\w@.])(?:https?:\\/\\/)?(?:www\\.)?${escapar(alvo)}\\/?(?![\\w])`, "gi");
  if (!link.test(texto)) return texto;
  link.lastIndex = 0;
  let t = texto.replace(link, " ").replace(/\s+/g, " ").trim();
  const ponto = /[.!?]$/.test(t) ? t.slice(-1) : "";
  t = t.replace(/\s+([.,;:!?])/g, "$1");
  // Só mexe no fim da frase: a ligação pendurada sai, o resto fica.
  const sem = t.replace(/[.,;:!?]+$/, "").trimEnd();
  if (SO_LIGACAO.test(sem)) return "";
  const limpo = sem.replace(PENDURADAS, "").replace(/[\s:,;-]+$/, "");
  if (!limpo) return "";
  return limpo === sem ? t : limpo + (ponto === "." ? "." : ponto);
}
