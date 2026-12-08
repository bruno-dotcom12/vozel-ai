// Rodada 17: "Próximas histórias". A segunda causa que ficou fora de um post (outra_historia) fica guardada para uma
// pauta futura. Este módulo é puro: escolhe quais histórias ainda valem, a mesma lista para a tela e para o motor.
// O id de cada história é o sha1 curto do texto (12 hex): o banco guarda só ele e o estado, nunca o texto.
import { createHash } from "node:crypto";

/** descartada: o founder tirou da lista. usada: virou pauta (o lote foi registrado). Nos dois casos a história sai. */
export type EstadoHistoria = "descartada" | "usada";

export interface HistoriaGuardada {
  id: string;
  texto: string;
}

const FORMATO_DO_ID = /^[0-9a-f]{12}$/;

const normalizar = (texto: string): string => texto.replace(/\s+/g, " ").trim();

/** Mesma história com espaços diferentes tem o mesmo id. */
export function chaveDaHistoria(texto: string): string {
  return createHash("sha1").update(normalizar(texto)).digest("hex").slice(0, 12);
}

export const idDeHistoriaValido = (id: string): boolean => FORMATO_DO_ID.test(id);

/** As histórias dos posts recentes, sem repetir, na ordem dos posts (o mais novo primeiro). Ainda sem tirar as resolvidas. */
export function historiasCandidatas(posts: readonly { outra_historia?: string }[]): HistoriaGuardada[] {
  const vistas = new Set<string>();
  const lista: HistoriaGuardada[] = [];
  for (const p of posts) {
    const texto = normalizar(p.outra_historia ?? "");
    if (!texto) continue;
    const id = chaveDaHistoria(texto);
    if (vistas.has(id)) continue;
    vistas.add(id);
    lista.push({ id, texto });
  }
  return lista;
}

/** As candidatas que o founder ainda não descartou nem usou. O corte no máximo vem depois do filtro. */
export function historiasPendentes(posts: readonly { outra_historia?: string }[], resolvidas: ReadonlyMap<string, EstadoHistoria>, max: number): HistoriaGuardada[] {
  return historiasCandidatas(posts).filter((h) => !resolvidas.has(h.id)).slice(0, max);
}
