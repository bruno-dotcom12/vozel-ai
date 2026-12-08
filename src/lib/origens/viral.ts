// R20 (auditoria 08/10): o "Veio de" mostra o viral de que o post nasceu (R13, `viral_origem`), em vez de cair em
// "padrão que funciona no seu nicho". Sem o @ do perfil nem o link do post (decisão do Bruno na R13: a miniatura e o
// número, sem o @): o rótulo diz de onde veio o viral e o múltiplo sobre o normal do perfil. Puro: a tela usa também.
import type { VeioDe, ViralOrigem } from "@/lib/motor/contrato";

/** O mínimo do viral de origem que decide o rótulo (a rota dos posts antigos recebe só isto). */
export type ViralParaOrigem = Partial<Pick<ViralOrigem, "numero" | "emprestado" | "so_forma">>;

/** Até onde o viral entra na lista: a tela mostra as 3 primeiras origens. */
const POSICAO_MAX = 2;

export function origemDoViral(v: ViralParaOrigem | null | undefined): VeioDe | null {
  if (!v) return null;
  const base = v.so_forma ? "a forma de um viral" : v.emprestado ? "um viral de nicho vizinho" : "um viral do seu nicho";
  const numero = typeof v.numero === "string" ? v.numero.replace(/\s+/g, " ").trim() : "";
  return { tipo: "viral", rotulo: numero ? `${base} (${numero})` : base };
}

/**
 * Põe o viral de origem na lista do "Veio de", no lugar do "padrão do nicho", entre as 3 primeiras. Serve também aos
 * posts salvos antes da R20 (o `veio_de` gravado não tem o viral). Sem viral, a lista volta como veio.
 */
export function comViral<T extends { tipo: string }>(lista: T[] | null, post: { viral_origem?: ViralParaOrigem | null }): (T | VeioDe)[] | null {
  const v = origemDoViral(post.viral_origem);
  if (!v) return lista;
  const base = (lista ?? []).filter((x) => x.tipo !== "nicho");
  if (base.some((x) => x.tipo === "viral")) return base;
  const k = Math.min(base.length, POSICAO_MAX);
  return [...base.slice(0, k), v, ...base.slice(k)];
}
