// R21, princípio 18 (nota do Bruno na prova inédita): trecho repetido dentro da frase ("subir na escada, subir na escada...").
// Por que a correção antiga não pegou (Wash p2, lâmina 4): `mesmaFraseVisivel` só tratava o título IGUAL ao texto. Aqui o texto
// COMEÇAVA com o título ("Subir na escada" / "subir na escada e soltar começo por começo...") e a arte ainda junta os dois
// (`fraseInteira`), então a frase saía duplicada. Esta conferência é por código, roda depois de toda reescrita e na arte:
//  - o texto que começa com o título (ou o título que termina como o texto começa, 2 palavras ou mais) perde o trecho repetido;
//  - trecho de 2 palavras ou mais repetido COLADO na mesma frase ("X, X") cai uma vez;
//  - repetição de 3 palavras ou mais NÃO colada é só apontada (a reescrita decide, o código não corta no escuro).
// Ligado só com DECISOES_BRUNO_R20=1 e DECISOES_BRUNO_R21=1.
import type { PostGerado } from "@/lib/types";
import { decisoesBrunoR21Ligada } from "@/lib/motor/decisoes-bruno-r21";

const semAcento = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const PALAVRA = /[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu;
interface Tok { n: string; ini: number; fim: number }
const tokens = (t: string): Tok[] => [...t.matchAll(PALAVRA)].map((m) => ({ n: semAcento(m[0]), ini: m.index!, fim: m.index! + m[0].length }));
const SEPARADOR = /^[\s,;:.\-–—]*$/;
const SEM_PESO = new Set(["a", "o", "as", "os", "e", "de", "da", "do", "das", "dos", "em", "na", "no", "nas", "nos", "um", "uma", "que", "com", "por", "para", "pra", "se", "ou"]);

/** O texto que começa com o título, ou o título que termina como o texto começa (2 palavras ou mais): tira o trecho repetido do texto. */
export function semPrefixoRepetido(titulo: string, texto: string): { titulo: string; texto: string } {
  const t = tokens(titulo), x = tokens(texto);
  if (!t.length || !x.length) return { titulo, texto };
  let k = 0;
  if (x.length >= t.length && t.every((w, i) => w.n === x[i].n)) k = t.length;
  else {
    for (let n = Math.min(t.length - 1, x.length); n >= 2; n--) {
      if (t.slice(t.length - n).every((w, i) => w.n === x[i].n) && !t.slice(t.length - n).every((w) => SEM_PESO.has(w.n))) { k = n; break; }
    }
  }
  if (!k || (k < 2 && t.length > 1)) return { titulo, texto };
  const resto = k >= x.length ? "" : texto.slice(x[k - 1].fim).replace(/^[\s,;:.\-–—]+/, "");
  return { titulo, texto: resto };
}

/** Tira, de um texto, a repetição de 2 palavras ou mais colada na mesma frase. Devolve o mesmo texto quando não há. */
export function semRepeticaoColada(texto: string): string {
  let atual = texto;
  for (let volta = 0; volta < 6; volta++) {
    const w = tokens(atual);
    let achou = false;
    for (let n = Math.min(14, Math.floor(w.length / 2)); n >= 2 && !achou; n--) {
      for (let i = 0; i + 2 * n <= w.length; i++) {
        const igual = w.slice(i, i + n).every((a, j) => a.n === w[i + n + j].n);
        if (!igual || w.slice(i, i + n).every((a) => SEM_PESO.has(a.n))) continue;
        if (!SEPARADOR.test(atual.slice(w[i + n - 1].fim, w[i + n].ini))) continue;
        atual = atual.slice(0, w[i + n - 1].fim) + atual.slice(w[i + 2 * n - 1].fim);
        achou = true;
        break;
      }
    }
    if (!achou) break;
  }
  return atual.replace(/\s{2,}/g, " ");
}

/** Repetição de 3 palavras ou mais que não está colada: a lâmina e o trecho (para a reescrita; o código não corta). */
export function trechosRepetidos(p: PostGerado): { i: number; trecho: string }[] {
  if (!decisoesBrunoR21Ligada()) return [];
  const achados: { i: number; trecho: string }[] = [];
  p.slides.forEach((s, i) => {
    const w = tokens(`${s.titulo ?? ""} ${s.texto ?? ""}`);
    for (let a = 0; a + 3 <= w.length; a++) {
      const tri = w.slice(a, a + 3);
      if (tri.filter((x) => x.n.length >= 4 && !SEM_PESO.has(x.n)).length < 2) continue;
      const b = w.findIndex((_, j) => j >= a + 3 && j - a <= 24 && tri.every((x, k) => w[j + k]?.n === x.n));
      if (b >= 0) { achados.push({ i, trecho: tri.map((x) => x.n).join(" ") }); break; }
    }
  });
  return achados;
}

/** O post sem os trechos repetidos que o código pode tirar com segurança, em lâminas, gancho, chamada final e todas as legendas. */
export function limparRepeticao(p: PostGerado): PostGerado {
  if (!decisoesBrunoR21Ligada()) return p;
  let mudou = false;
  const lim = (t: string | undefined) => { if (!t) return t; const n = semRepeticaoColada(t); if (n !== t) mudou = true; return n; };
  const slides = p.slides.map((s) => {
    const prefixo = semPrefixoRepetido(s.titulo ?? "", s.texto ?? "");
    const titulo = lim(prefixo.titulo) ?? "";
    const texto = lim(prefixo.texto) ?? "";
    if (titulo === s.titulo && texto === s.texto) return s;
    mudou = true;
    return { ...s, titulo, texto };
  });
  const legendas = Object.fromEntries(Object.entries(p.legendas ?? {}).map(([r, l]) => [r, lim(l as string) ?? l])) as PostGerado["legendas"];
  const gancho = lim(p.gancho) ?? p.gancho;
  const chamada = p.chamada_final ? (lim(String(p.chamada_final)) ?? p.chamada_final) : p.chamada_final;
  return mudou ? { ...p, slides, legendas, gancho, ...(p.chamada_final ? { chamada_final: chamada } : {}) } : p;
}
