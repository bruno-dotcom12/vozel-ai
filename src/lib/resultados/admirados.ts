// Perfis que o founder admira (até 5 @ do Instagram, em preferencias.perfis_admirados): ao salvar o contexto na conta,
// entram no radar do nicho como sugeridos (origem 'admirado'), e só são lidos depois que o admin confere.
import type { Scope } from "@/lib/assinatura/contrato";
import type { Preferencias } from "@/lib/motor/contrato";
import { IDS_NICHO, type Nicho } from "@/lib/types";
import { MAX_ADMIRADOS } from "./contrato";

/** O nicho do founder nas preferências: o do resumo confirmado, senão o da pesquisa de mercado. */
export function nichoDasPreferencias(p: Pick<Preferencias, "contexto_empresa" | "pesquisa_mercado"> | null | undefined): Nicho | null {
  const n = p?.contexto_empresa?.entendimento?.nicho ?? p?.pesquisa_mercado?.nicho ?? null;
  return n && (IDS_NICHO as readonly string[]).includes(n) ? (n as Nicho) : null;
}

/**
 * Manda para o radar só os admirados que o founder acabou de acrescentar (cada envio conta uma sugestão para o
 * perfil). Se o nicho só ficou conhecido agora (ou mudou), manda todos: antes não havia para onde mandar.
 * Sem nicho conhecido ainda, espera o próximo salvamento.
 */
export async function sugerirAdmirados(scope: Scope, dados: Preferencias | null, antes: Preferencias | null = null): Promise<void> {
  const nicho = nichoDasPreferencias(dados);
  if (!nicho) return;
  const jaMandados = nichoDasPreferencias(antes) === nicho ? new Set(antes?.perfis_admirados ?? []) : new Set<string>();
  const usuarios = [...new Set(dados?.perfis_admirados ?? [])].filter((u) => !jaMandados.has(u)).slice(0, MAX_ADMIRADOS);
  if (!usuarios.length) return;
  const { sugerirPerfisDoFounder } = await import("@/lib/radar/perfis");
  await sugerirPerfisDoFounder({ workspaceId: scope.workspaceId, nicho, usuarios });
}
