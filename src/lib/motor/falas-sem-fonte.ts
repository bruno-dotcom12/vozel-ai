// Rodada 19, Onda 5 (Forja, T1): o código tira as aspas da fala que as fontes da conta não trazem. A régua é a da fidelidade (a fala conta como
// dita quando 70% das sequências de três palavras dela estão nas fontes); a fala real (falas_reais) entra nas fontes e passa. Tirar as aspas
// desfaz a afirmação "alguém disse isto": o que sobra é narração. Ficam de fora a chamada (a última lâmina e o último parágrafo da legenda,
// onde a primeira pessoa é permitida e onde o post sugere ao leitor uma frase para dizer) e o termo entre aspas (menos de 4 palavras).
// Só com NOTAS_R19=1 (o motor liga). A montagem do texto depois (maiúscula, pontuação) é da revisão de português que vem logo depois.
import type { PostGerado } from "@/lib/types";
import { corrido, fracaoNasFontes, LIMITE_FALA_NAS_FONTES, MIN_PALAVRAS_FALA, RE_ASPAS } from "@/lib/qualidade/fidelidade";

export interface SemAspas {
  post: PostGerado;
  /** As falas que perderam as aspas, sem repetir. */
  tiradas: string[];
}

const nPalavras = (t: string) => corrido(t).split(" ").filter(Boolean).length;

export function tirarAspasSemFonte(p: PostGerado, fontes: readonly (string | null | undefined)[]): SemAspas {
  const textos = fontes.filter((f): f is string => !!f?.trim());
  if (!textos.length) return { post: p, tiradas: [] };
  const corridas = ` ${corrido(textos.join(" \n "))} `;
  const tiradas: string[] = [];
  const tira = (texto: string | undefined): string | undefined => {
    if (!texto) return texto;
    return texto.replace(new RegExp(RE_ASPAS.source, RE_ASPAS.flags), (todo: string, reta?: string, curva?: string, francesa?: string) => {
      const fala = reta ?? curva ?? francesa ?? "";
      if (nPalavras(fala) < MIN_PALAVRAS_FALA) return todo;
      if (fracaoNasFontes(fala, corridas) >= LIMITE_FALA_NAS_FONTES) return todo;
      if (!tiradas.includes(fala.trim())) tiradas.push(fala.trim());
      return fala;
    });
  };
  const slides = p.slides ?? [];
  // No cartão único o cartão é o post inteiro; no carrossel a última lâmina é a chamada.
  const ate = slides.length > 1 ? slides.length - 1 : slides.length;
  const novosSlides = slides.map((s, i) => (i < ate ? { ...s, titulo: tira(s.titulo) ?? s.titulo, texto: tira(s.texto) ?? s.texto } : s));
  const legendas = Object.fromEntries(
    Object.entries(p.legendas ?? {}).map(([rede, legenda]) => {
      const paragrafos = legenda.split("\n\n");
      // Uma legenda de um parágrafo só carrega a chamada junto: fica como está.
      return [rede, paragrafos.length > 1 ? paragrafos.map((x, i) => (i < paragrafos.length - 1 ? (tira(x) ?? x) : x)).join("\n\n") : legenda];
    }),
  );
  const novo: PostGerado = { ...p, gancho: tira(p.gancho) ?? p.gancho, slides: novosSlides, legendas: legendas as PostGerado["legendas"] };
  return tiradas.length ? { post: novo, tiradas } : { post: p, tiradas };
}
