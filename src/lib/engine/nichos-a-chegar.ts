import type { Nicho } from "@/lib/types";

/**
 * Nichos propostos que ainda não existem no sistema. Os 24 da Rodada 8 (docs/pesquisa/nichos-novos-rodada-8.md) já
 * entraram em IDS_NICHO (14 na Rodada 8 e 10 na Rodada 9); a lista está vazia até a próxima proposta. Enquanto
 * não entram em IDS_NICHO, o palpite reconhece o negócio por estas palavras e usa o nicho atual mais próximo, para a
 * pauta do dia 1 não cair no padrão de SaaS. A lista curada do radar de cada um fica em data/radar/novos/<id>.json.
 */
/** Um nicho proposto: o nome, o nicho atual mais próximo (o que a pauta usa enquanto isso) e as palavras do palpite. */
export interface NichoProposto {
  nome: string;
  proximo: Nicho;
  palavras: readonly string[];
}

// Rodada 9: os 10 que faltavam entraram em IDS_NICHO; a lista fica para os próximos nichos propostos.
export const NICHOS_A_CHEGAR: Readonly<Record<string, NichoProposto>> = {};

export type NichoAChegar = string;
export const IDS_NICHO_A_CHEGAR: NichoAChegar[] = Object.keys(NICHOS_A_CHEGAR);
