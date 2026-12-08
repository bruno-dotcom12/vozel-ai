// Rodada 10 (A4): rotação de pauta por marca. Cada post do lote tem um tipo (caso, tutorial, opinião, bastidor, prova),
// em rodízio a partir do último tipo que a marca usou. Caso, bastidor e prova só com material da memória reservado ao
// post (o motor não inventa caso de cliente); sem material, o post sai tutorial ou opinião.

export const TIPOS_PAUTA = ["caso", "tutorial", "opiniao", "bastidor", "prova"] as const;
export type TipoPauta = (typeof TIPOS_PAUTA)[number];

/** Tipos que precisam de material real (item da memória) reservado ao post. */
const PEDEM_MATERIAL: readonly TipoPauta[] = ["caso", "bastidor", "prova"];

/** O que o pedido de cada post diz sobre o tipo. */
export const DESCRICAO_TIPO: Record<TipoPauta, string> = {
  caso: "um caso real, contado do item da memória deste post (quem, o problema, o que mudou), sem acrescentar nada",
  tutorial: "um passo a passo ou checklist que quem lê aplica hoje, com os passos concretos, um passo por lâmina e cada passo com a cena dele sendo feito em \"cena\"",
  opiniao: "uma opinião clara do founder sobre um erro comum do nicho, com o porquê e o que fazer no lugar",
  bastidor: "um bastidor da empresa (como faz, um ritual, uma decisão), tirado do item da memória deste post",
  prova: "uma prova com número das fontes (o que mudou, quanto, em quanto tempo), sem número inventado",
};

/**
 * O tipo de cada post: em rodízio, começando depois do tipo mais recente da marca (`recentes`, o mais novo primeiro);
 * post sem material pula os tipos que pedem material.
 */
export function tiposDoLote(material: boolean[], recentes: readonly string[] = []): TipoPauta[] {
  const ultimo = TIPOS_PAUTA.indexOf(recentes[0] as TipoPauta);
  let k = ultimo + 1;
  return material.map((tem) => {
    for (let passo = 0; passo < TIPOS_PAUTA.length; passo++) {
      const tipo = TIPOS_PAUTA[(k + passo) % TIPOS_PAUTA.length];
      if (!tem && PEDEM_MATERIAL.includes(tipo)) continue;
      k = k + passo + 1;
      return tipo;
    }
    return "tutorial";
  });
}
