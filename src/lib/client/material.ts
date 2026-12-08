// Material por DM no navegador (Rodada 11): ler, aprovar e o link da prévia do PDF (/api/conta/material/[postId]).
import type { ContatoMaterial } from "@/lib/material/dm";
import type { EstadoMaterial } from "@/lib/caixa/contrato-onda-c";
import { pedirConta } from "./conta";

export type { EstadoMaterial };

export async function lerMaterial(postId: string): Promise<EstadoMaterial> {
  return (await pedirConta<{ material: EstadoMaterial }>(`/api/conta/material/${encodeURIComponent(postId)}`)).material;
}

export async function aprovarMaterial(postId: string, e: { palavra: string; texto_dm: string; contato: ContatoMaterial }): Promise<EstadoMaterial> {
  return (await pedirConta<{ material: EstadoMaterial }>(`/api/conta/material/${encodeURIComponent(postId)}`, { method: "POST", body: JSON.stringify(e) })).material;
}

/** A prévia do PDF com o contato do formulário (sob demanda, sem guardar). */
export function urlPreviaMaterial(postId: string, c: ContatoMaterial): string {
  return `/api/conta/material/${encodeURIComponent(postId)}/previa?${new URLSearchParams({ tipo: c.tipo, valor: c.valor })}`;
}
