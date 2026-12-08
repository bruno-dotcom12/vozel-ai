// Pautas guardadas, lado da tela: recarregar a página ou voltar outro dia abre a última pauta do site em vez de pedir
// outra. Com conta, as rotas estão em ./pautas-conta (listarPautas, abrirPauta, gravarPersonalizacao). Aqui: sem
// conta, as últimas pautas ficam neste navegador; e o id da pauta vai na URL (?pauta=) para recarregar cair no mesmo
// lugar. Decisões, cenas e fotos já são guardadas pelo id da análise, então voltam junto.
import type { Analise } from "@/lib/types";

/** Uma pauta na lista "Suas pautas" (da conta ou deste aparelho). */
export interface ResumoPauta {
  id: string;
  /** Domínio do site da pauta. */
  site: string;
  /** Nome da marca. */
  nome: string;
  criado_em: string;
  /** Quantos posts a pauta tem. */
  posts: number;
  /** Gancho do primeiro post, para reconhecer a pauta na lista. */
  capa: string | null;
  aprovados?: number;
}

/** Quantas pautas o aparelho guarda sem conta (cada uma tem o texto inteiro dos posts). */
export const MAX_PAUTAS_LOCAIS = 8;

export function resumoDaAnalise(a: Analise): ResumoPauta {
  return { id: a.id, site: a.brand.dominio, nome: a.brand.nome, criado_em: a.criadoEm, posts: a.posts.length, capa: a.posts[0]?.gancho ?? null };
}

// ---------- Sem conta: neste navegador ----------

const INDICE = "socialai:pautas";
const chavePauta = (id: string) => `socialai:pauta:${id}`;

function lerIndice(): ResumoPauta[] {
  try {
    const v = JSON.parse(localStorage.getItem(INDICE) ?? "[]");
    return Array.isArray(v) ? v.filter((p) => p && typeof p.id === "string" && typeof p.site === "string") : [];
  } catch {
    return [];
  }
}

function tirarDoAparelho(id: string) {
  try {
    localStorage.removeItem(chavePauta(id));
  } catch {
    /* sem armazenamento */
  }
}

/** Guarda a pauta no aparelho (a mais nova primeiro). Passou do limite ou faltou espaço, as mais velhas saem. */
export function guardarPautaLocal(a: Analise): boolean {
  if (a.origem === "demo") return false;
  let indice = [resumoDaAnalise(a), ...lerIndice().filter((p) => p.id !== a.id)];
  for (const velha of indice.slice(MAX_PAUTAS_LOCAIS)) tirarDoAparelho(velha.id);
  indice = indice.slice(0, MAX_PAUTAS_LOCAIS);
  for (;;) {
    try {
      localStorage.setItem(chavePauta(a.id), JSON.stringify(a));
      localStorage.setItem(INDICE, JSON.stringify(indice));
      return true;
    } catch {
      // Sem espaço: tira a mais velha (que não seja esta) e tenta de novo.
      const velha = indice.length > 1 ? indice[indice.length - 1] : null;
      if (!velha || velha.id === a.id) return false;
      tirarDoAparelho(velha.id);
      indice = indice.slice(0, -1);
    }
  }
}

export function lerPautaLocal(id: string): Analise | null {
  try {
    const a = JSON.parse(localStorage.getItem(chavePauta(id)) ?? "null") as Analise | null;
    return a && a.id === id && Array.isArray(a.posts) ? a : null;
  } catch {
    return null;
  }
}

/** Pautas deste aparelho, mais novas primeiro (de um site ou todas). */
export function pautasLocais(site?: string): ResumoPauta[] {
  return lerIndice().filter((p) => !site || p.site === site);
}

// ---------- Endereço ----------

/** Id da pauta na URL (?pauta=). */
export function pautaDaUrl(busca: string = typeof window === "undefined" ? "" : window.location.search): string | null {
  const v = new URLSearchParams(busca).get("pauta");
  return v && /^[^\s/?#]{1,80}$/.test(v) ? v : null;
}

/**
 * Põe (ou tira) a pauta na URL sem recarregar, mantendo o resto (site, aba). O estado vai nulo: com o estado interno
 * do Next (`__NA`), o roteador não fica sabendo da troca e, na próxima atualização dele, escreve de volta o endereço
 * antigo (perdendo a pauta, a aba ou o que mudou). Nulo, ele copia o estado e passa a usar o endereço novo.
 */
export function marcarPautaNaUrl(id: string | null) {
  if (typeof window === "undefined") return;
  const url = new URL(window.location.href);
  if (id) url.searchParams.set("pauta", id);
  else url.searchParams.delete("pauta");
  if (url.href !== window.location.href) window.history.replaceState(null, "", url.href);
}

/** Endereço para abrir uma pauta guardada. */
export function urlDaPauta(p: Pick<ResumoPauta, "id" | "site">): string {
  return `/app?${new URLSearchParams({ url: p.site, pauta: p.id })}`;
}

/** "29 de set., 14:05": quando a pauta foi feita, curto. */
export function quandoDaPauta(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString("pt-BR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}
