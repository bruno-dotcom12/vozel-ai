// R15C (Vitral, item 2): as identidades das outras marcas, para a marca nova ficar a pelo menos 3 campos de cada uma
// (identidade.ts, afastar). Só servidor. Lê do store (análises recentes, só domínio e identidade) com um cache curto;
// falha ou store sem o método vira lista vazia (a identidade sai do mesmo jeito, só sem a distância).
import { identidadeSchema, type IdentidadeVisual } from "./identidade";

const CACHE_MS = 10 * 60_000;
let cache: { em: number; lista: { dominio: string; identidade: IdentidadeVisual }[] } | null = null;

const semWww = (d: string) => d.toLowerCase().replace(/^www\./, "");

/** As identidades gravadas das outras marcas (a do próprio domínio fica de fora). Nunca lança. */
export async function identidadesExistentes(dominio: string): Promise<IdentidadeVisual[]> {
  try {
    if (!cache || Date.now() - cache.em > CACHE_MS) {
      const { store } = await import("@/lib/store");
      const brutas = typeof store.listarIdentidades === "function" ? await store.listarIdentidades(300) : [];
      const lista = brutas.flatMap((x) => {
        const r = identidadeSchema.safeParse(x.identidade);
        return r.success ? [{ dominio: x.dominio, identidade: r.data }] : [];
      });
      cache = { em: Date.now(), lista };
    }
    const meu = semWww(dominio);
    const vistos = new Set<string>();
    return cache.lista.filter((x) => {
      const d = semWww(x.dominio);
      if (d === meu || vistos.has(d)) return false;
      vistos.add(d);
      return true;
    }).map((x) => x.identidade);
  } catch {
    return [];
  }
}

/** Esquece o cache (testes). */
export const esquecerIdentidades = () => {
  cache = null;
};
