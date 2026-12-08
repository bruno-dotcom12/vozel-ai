// Rodada 18, Fase 1 (Prisma): a decisão da causa de cada defeito na medição do cumprimento. Pura: sem rede nem arquivo. O que o
// motor viu (avaliador e portões de hoje) e o que valia na época (git) entram como dados; a causa sai de uma ordem fixa:
//   arte e elogio saem primeiro; depois, "o item que cobre o defeito já existia quando o post foi escrito?"; depois, "o registro
//   da época mostra que o ciclo viu e tentou?"; depois, "o motor de hoje vê?". Só a partir do segundo passo é falha de cumprimento.
export type Causa = "regra_nao_existia" | "avaliador_nao_viu" | "ciclo_nao_consertou" | "portao_deixou" | "arte" | "gosto_sem_regra";
export type Natureza = "texto" | "arte" | "elogio";
export type RegistroDoCiclo = "viu_e_nao_consertou" | "sem_gatilho" | "nao_viu" | "sem_registro";

export type ItensDesde = Record<string, { desde: string }>;

/** O que o ciclo da época gravou no post (post.avaliacao e post.cirurgia da fixture). */
export interface CicloDaEpoca {
  avaliou: boolean;
  /** As voltas de reescrita do ciclo (a amostra da R16 rodou com CICLO_VOLTAS=0). */
  voltas: number;
  cirurgia: { gatilhos: string[]; abertos: string[]; trocou: boolean } | null;
}

export interface DefeitoParaClassificar {
  natureza: Natureza;
  /** O instante do código que escreveu a peça (ISO com fuso). */
  instante: string;
  /** Os itens de hoje que cobrem o defeito (pergunta, portão, régua), o que cobre melhor primeiro. */
  confere: string[];
  /** Os itens de hoje que, lidos um a um, apontam a mesma coisa que o Bruno apontou. */
  viu_por: string[];
  /** As chaves do registro da época (portão do avaliador, gatilho da cirurgia) cujo motivo aponta este mesmo defeito. */
  era_aponta: string[];
}

/** O nome que o registro da época usa para o item (o portão que V1 e V5 abrem é voz_ia; o que K1 e K2 abrem é texto_confuso). */
export function chaveDaEpoca(id: string): string {
  if (id === "V1" || id === "V5") return "voz_ia";
  if (id === "K1" || id === "K2") return "texto_confuso";
  return id;
}

export function existiaNaEpoca(id: string, instante: string, itens: ItensDesde): boolean {
  const item = itens[id];
  return !!item && Date.parse(item.desde) <= Date.parse(instante);
}

export function registroDoCiclo(confere: readonly string[], ciclo: CicloDaEpoca | null): RegistroDoCiclo {
  if (!ciclo || !ciclo.avaliou) return "sem_registro";
  if (!ciclo.cirurgia) return "sem_gatilho";
  const chaves = new Set(confere.map(chaveDaEpoca));
  return ciclo.cirurgia.gatilhos.some((g) => chaves.has(g)) ? "viu_e_nao_consertou" : "nao_viu";
}

/** O gatilho que a cirurgia tentou para este defeito, e se ele fechou na tentativa. */
function tentativaDaCirurgia(confere: readonly string[], ciclo: CicloDaEpoca | null): { gatilho: string; fechou: boolean; abertos: string[] } | null {
  const c = ciclo?.cirurgia;
  if (!c) return null;
  const chaves = new Set(confere.map(chaveDaEpoca));
  const gatilho = c.gatilhos.find((g) => chaves.has(g));
  if (!gatilho) return null;
  return { gatilho, fechou: !c.abertos.includes(gatilho), abertos: c.abertos };
}

export function causaDoDefeito(d: DefeitoParaClassificar, itens: ItensDesde, ciclo: CicloDaEpoca | null): { causa: Causa; porque: string } {
  if (d.natureza === "arte") return { causa: "arte", porque: "o defeito é da imagem ou da fonte, não do texto" };
  if (d.natureza === "elogio") return { causa: "gosto_sem_regra", porque: "elogio ou nota sem defeito dito: não há regra a cobrar" };
  const principal = d.confere[0];
  if (!principal || !existiaNaEpoca(principal, d.instante, itens)) {
    return { causa: "regra_nao_existia", porque: principal ? `${principal} só entrou no motor depois da leitura` : "nenhum item do motor cobre este defeito, nem hoje" };
  }
  // O registro da época vale mais que a leitura de hoje (uma chamada só, e o modelo varia): se o ciclo viu e tentou, a causa é dele.
  const t = tentativaDaCirurgia(d.era_aponta, ciclo);
  if (t) {
    return {
      causa: "ciclo_nao_consertou",
      porque: t.fechou
        ? `o gatilho ${t.gatilho} fechou na cirurgia da época, mas a troca foi barrada porque ${t.abertos.join(", ") || "outro gatilho"} ficou aberto: o post que saiu manteve o defeito`
        : `o gatilho ${t.gatilho} seguiu aberto depois da cirurgia da época e o texto original ficou`,
    };
  }
  if (!d.viu_por.length) return { causa: "avaliador_nao_viu", porque: `${principal} já valia na época e o avaliador de hoje não aponta o defeito` };
  return { causa: "portao_deixou", porque: `${d.viu_por.join(", ")} aponta${d.viu_por.length > 1 ? "m" : ""} o defeito hoje, mas o registro da época não mostra o ciclo tentando consertá-lo, e o post sai assim mesmo` };
}
