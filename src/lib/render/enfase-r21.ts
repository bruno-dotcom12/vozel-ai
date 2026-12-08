import type { PostGerado } from "@/lib/types";
import { decisoesBrunoR21Ligada } from "@/lib/motor/decisoes-bruno-r21";
import { trechoDoResultado } from "./planta";
import { frasePartida } from "./frase-partida";
const VERBO_CHAMADA = /\b(?:chame|chama|conhe[cç]a|veja|acesse|visite|agende|reserve|pe[cç]a|compre|escolha|fale|mande|manda|envie|baixe|salve|siga|clique|comente|marque|participe|garanta|solicite|pergunte|monte|experimente|descubra)\b/i;
const LUGAR_CHAMADA = /\b(?:link da bio|no direct|direct|whats\w*|site|mensagem|perfil|bio|loja|agenda)\b/i;
const ACAO_CHAMADA = /\b(?:chame|chama|conhe[cç]a|veja|acesse|visite|agende|reserve|pe[cç]a|compre|escolha|fale|mande|manda|envie|baixe|salve|siga|clique|comente|marque|participe|garanta|solicite|pergunte|monte|experimente|descubra)\b[^.;?!]{0,60}?\b(?:link da bio|no direct|direct|whats\w*|site|mensagem|perfil|bio|loja|agenda)\b/i;
const frasesDe = (t: string) => t.split(/\n+|(?<=[.!?])\s+/).map(x => x.trim()).filter(Boolean);
export const ehChamada = (frase: string) => VERBO_CHAMADA.test(frase) && LUGAR_CHAMADA.test(frase);
/**
 * Chamada final grande e com grifo (decisão do Bruno, 11/10): quando o convite ficou no corpo pequeno, ele sobe a título
 * (com a pergunta que o antecede) e o título antigo desce a corpo. O grifo vai na ação ("chame no direct", "conheça no link da
 * bio"). Só projeção: o texto salvo não muda. Sem chamada reconhecível, ou com a chamada já no título, nada muda.
 */
export function comChamadaGrande(post: PostGerado, i: number): PostGerado {
 const s = post.slides[i];
 if (!s || post.slides.length < 2 || i !== post.slides.length - 1 || !s.titulo.trim() || !s.texto.trim() || ehChamada(s.titulo)) return post;
 const frases = frasesDe(s.texto);
 const k = frases.findIndex(ehChamada);
 if (k < 0) return post;
 const abre = k > 0 && /\?$/.test(frases[k - 1]) ? k - 1 : k;
 const chamada = frases.slice(abre, k + 1).join(" ").replace(/[.]+$/, "");
 if (chamada.split(/\s+/).length > 28) return post;
 const resto = [...frases.slice(0, abre), ...frases.slice(k + 1)];
 const novoTexto = [s.titulo.trim(), ...resto].join("\n");
 const trecho = ACAO_CHAMADA.exec(chamada)?.[0] ?? null;
 return { ...post, slides: post.slides.map((l, n) => n === i ? { ...l, titulo: chamada, texto: novoTexto, visual: trecho && (!l.visual || l.visual.tipo === "grifo") ? { tipo: "grifo" as const, trecho } : l.visual } : l) };
}
/**
 * Frase quebrada (decisão do Bruno, 11/10): o título sem ponto final seguido de um texto curto em minúscula que só completa a
 * ideia ("A comissão do iFood é um dos descontos" / "a taxa de pagamento também.") vira uma frase só, com vírgula. Só junta a
 * continuação curta (até 9 palavras) e sem verbo de ação de convite; a frase que a arte já junta (título cortado) fica com ela.
 */
export function comFraseCompleta(post: PostGerado, i: number): PostGerado {
 const s = post.slides[i];
 if (!s || i === 0) return post;
 const t = (s.titulo ?? "").trim(), x = (s.texto ?? "").trim();
 if (!t || !x || /[.!?…:;,"”)]$/.test(t) || !/^\p{Ll}/u.test(x) || x.split(/\s+/).length > 9 || /[\n.!?]\s*\S/.test(x.replace(/[.!?…]+$/, ""))) return post;
 if (frasePartida(t, x) === "continua") return post;
 return { ...post, slides: post.slides.map((l, n) => n === i ? { ...l, titulo: `${t}, ${x}`, texto: "" } : l) };
}
/** Projeção de palavras já presentes: não altera o post salvo nem seu carimbo factual. */
export function comEnfaseR21(post: PostGerado, i: number): PostGerado {
 if (!decisoesBrunoR21Ligada()) return post;
 const s = post.slides[i]; if (!s) return post;
 if (i > 0) { const f = comFraseCompleta(post, i); if (f !== post) return comEnfaseR21Rest(f, i); }
 return comEnfaseR21Rest(post, i);
}
function comEnfaseR21Rest(post: PostGerado, i: number): PostGerado {
 const s = post.slides[i]; if (!s) return post;
 if (i === 0) {
  const normal = (t:string) => t.toLocaleLowerCase("pt-BR").replace(/\s+/g," ");
  const destaque = post.destaque && normal(post.gancho).includes(normal(post.destaque)) ? post.destaque : trechoDoResultado(post.gancho) ?? post.gancho.trim().split(/\s+/).at(-1);
  return { ...post, destaque };
 }
 if (i > 0 && i < post.slides.length - 1) {
  const prefixo = (t:string) => t.split(",").at(-1)!.trim().toLocaleLowerCase("pt-BR").split(/\s+/).slice(0,2);
  const termos = prefixo(s.titulo);
  const paralelos = termos.length === 2 && termos[0].length > 3 && post.slides.filter(l => prefixo(l.titulo).join(" ") === termos.join(" ")).length >= 2;
  const trecho = paralelos ? trechoDoResultado(s.titulo) : null;
  if (trecho && (!s.visual || s.visual.tipo === "grifo")) return { ...post, slides: post.slides.map((l,k) => k === i ? { ...l, visual: { tipo:"grifo", trecho } } : l) };
 }
 if (i === post.slides.length - 1) { const g = comChamadaGrande(post, i); if (g !== post) return g; }
 if (i === post.slides.length - 1 && !s.titulo.trim() && s.texto.trim()) return { ...post, slides: post.slides.map((l,k) => k === i ? { ...l, titulo:l.texto, texto:"" } : l) };
 return post;
}
