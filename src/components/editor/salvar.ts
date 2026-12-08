import type { EdicaoPost } from "@/lib/client/artes";
import { cenaSchema, type Cena } from "@/lib/editor/cena";
import { postDaCena } from "@/lib/editor/vinculos";
import type { PostGerado } from "@/lib/types";

/**
 * Guardar a cena: sem conta, no navegador (por análise e post); com conta, na rota da A2 (quem chama cuida).
 * E o caminho de volta: o texto das caixas ligadas ao post vira a edição do post (o aprendizado vê antes e depois).
 */

const chave = (analiseId: string, postId: string) => `socialai:cena:${analiseId}:${postId}`;

export function lerCenaLocal(analiseId: string, postId: string): Cena | null {
  try {
    const bruto = JSON.parse(localStorage.getItem(chave(analiseId, postId)) ?? "null");
    const r = cenaSchema.safeParse(bruto);
    return r.success ? r.data : null;
  } catch {
    return null;
  }
}

export function gravarCenaLocal(analiseId: string, postId: string, cena: Cena): boolean {
  try {
    localStorage.setItem(chave(analiseId, postId), JSON.stringify(cena));
    return true;
  } catch {
    return false;
  }
}

export function apagarCenaLocal(analiseId: string, postId: string) {
  try {
    localStorage.removeItem(chave(analiseId, postId));
  } catch {
    /* sem armazenamento: nada a apagar */
  }
}

/** Todas as cenas deste navegador para uma análise (o painel usa no cartão e no ZIP sem conta). */
export function cenasLocais(analiseId: string, postIds: string[]): Record<string, Cena> {
  const r: Record<string, Cena> = {};
  for (const id of postIds) {
    const c = lerCenaLocal(analiseId, id);
    if (c) r[id] = c;
  }
  return r;
}

/**
 * Texto das caixas ligadas ao post como edição do post (`postDaCena` da Forja traz o número dos slides e ignora o que
 * a arte limpa), comparando com o post como foi gerado. `atual` é o post como estava ao abrir o editor.
 * Nada diferente do original: null.
 */
export function edicaoDaCena(cena: Cena, original: PostGerado, atual: PostGerado = original): EdicaoPost | null {
  const { gancho, slides } = postDaCena(cena, atual);
  const limpos = slides.map((x) => ({ titulo: x.titulo, texto: x.texto }));
  const e: EdicaoPost = {
    ...(gancho !== original.gancho ? { gancho } : {}),
    ...(JSON.stringify(limpos) !== JSON.stringify(original.slides.map((x) => ({ titulo: x.titulo, texto: x.texto }))) ? { slides: limpos } : {}),
  };
  return Object.keys(e).length ? e : null;
}

/** Junta a edição que veio da cena com a do cartão (a legenda, que não mora na arte, fica). */
export function juntarEdicao(doCartao: EdicaoPost | null | undefined, daCena: EdicaoPost | null): EdicaoPost | null {
  const e: EdicaoPost = { ...(doCartao?.legendas && Object.keys(doCartao.legendas).length ? { legendas: doCartao.legendas } : {}), ...(daCena ?? {}) };
  return Object.keys(e).length ? e : null;
}

/** Resumo curto do conteúdo da cena (FNV-1a de 32 bits): muda quando qualquer coisa da cena muda. */
export function hashCena(cena: Cena): string {
  const texto = JSON.stringify(cena);
  let h = 0x811c9dc5;
  for (let i = 0; i < texto.length; i++) {
    h ^= texto.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}
