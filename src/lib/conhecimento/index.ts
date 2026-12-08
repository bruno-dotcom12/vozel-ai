// Base de conhecimento (Rodada 9): carga única por processo, validada pelo zod, do cânone e do mapa de nichos. O JSON
// entra no pacote do servidor por import (como os demos), sem leitura de disco em tempo de execução. Tudo o que vai ao
// motor passa por CONHECIMENTO_ENABLED (vazio = desligado = motor igual ao de antes).
import canoneJson from "../../../data/conhecimento/canone.json";
import nichosJson from "../../../data/conhecimento/nichos.json";
import { canoneSchema, nichosSchema, type MapaNicho, type Principio } from "./contrato";

export * from "./contrato";

/** O conhecimento entra no motor? Só com CONHECIMENTO_ENABLED=1 (ou "true"). */
export function conhecimentoLigado(): boolean {
  const v = (process.env.CONHECIMENTO_ENABLED ?? "").trim().toLowerCase();
  return v === "1" || v === "true";
}

let carregado: { canone: Principio[]; nichos: MapaNicho[]; porId: Map<string, Principio>; porNicho: Map<string, MapaNicho> } | null = null;

/** Lê e valida uma vez por processo. Arquivo fora do esquema é erro de build (os testes pegam antes). */
function base() {
  if (carregado) return carregado;
  const canone = canoneSchema.parse(canoneJson);
  const nichos = nichosSchema.parse(nichosJson);
  carregado = { canone, nichos, porId: new Map(canone.map((p) => [p.id, p])), porNicho: new Map(nichos.map((n) => [n.nicho, n])) };
  return carregado;
}

export const canone = (): readonly Principio[] => base().canone;
export const mapaDosNichos = (): readonly MapaNicho[] => base().nichos;
export const principioPorId = (id: string | null | undefined): Principio | null => (id ? (base().porId.get(id) ?? null) : null);
export const mapaDoNicho = (nicho: string | null | undefined): MapaNicho | null => (nicho ? (base().porNicho.get(nicho) ?? null) : null);

/** Os ids do cânone (o que principio_aplicado pode valer). A Forja confere a decisão contra esta lista. */
export function idsDoCanone(): string[] {
  return base().canone.map((p) => p.id);
}

/** principio_aplicado como o motor guarda: id do cânone que estava no pedido do post, ou null. */
export function principioValido(id: unknown, pedidos?: readonly string[]): string | null {
  if (typeof id !== "string" || !base().porId.has(id)) return null;
  return !pedidos || pedidos.includes(id) ? id : null;
}
export * from "./escolha";
export * from "./mapa";
