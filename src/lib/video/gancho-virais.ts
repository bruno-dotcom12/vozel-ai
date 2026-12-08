// Rodada 22, G2: os ganchos dos 3 primeiros segundos dos Reels virais (linha do tempo lida pela Forja, 11/10) como exemplos de FORMA para o gancho provocante. Só estrutura: o
// que o viral disse ou escreveu serve de modelo de tipo e de tom, nunca de frase (o gancho do founder é trecho literal da fala dele).
import type { TipoGancho } from "@/lib/types";
import type { GanchoDoNicho } from "./gancho-ia";

/** Um item da linha do tempo da Forja (linha-do-tempo/<id>.json), só o que usamos. */
export interface ItemLinhaDoTempo {
  id: string;
  nicho: string;
  usuario?: string;
  permalink?: string;
  multiplo?: number | null;
  valido?: boolean;
  linha?: { gancho_0a3?: { fala?: string; texto_na_tela?: string; tipo?: string } };
}

const TIPOS: Record<string, TipoGancho> = {
  afirmacao_ousada: "polemica",
  choque: "contraintuitivo",
  contraste: "contraintuitivo",
  pergunta: "pergunta",
  historia: "historia-pessoal",
  promessa: "promessa",
  curiosidade: "curiosidade",
  numero: "numero",
};

const util = (t: string | undefined) => {
  const x = (t ?? "").trim();
  return x && !/^sem fala$/i.test(x) ? x : null;
};

/** Os melhores ganchos 0-3 s do nicho (maior múltiplo primeiro); com poucos no nicho, completa com os maiores de qualquer nicho. Sem fala e sem texto na tela não serve de exemplo. */
export function ganchosDaLinhaDoTempo(itens: readonly ItemLinhaDoTempo[], nicho: string, max = 8): GanchoDoNicho[] {
  const todos = itens
    .filter((i) => i.valido !== false && i.linha?.gancho_0a3)
    .flatMap((i) => {
      const g = i.linha!.gancho_0a3!;
      const fala = util(g.fala);
      const texto = util(g.texto_na_tela);
      if (!fala && !texto) return [];
      return [{ nicho: i.nicho, g: { usuario: i.usuario ?? "", multiplo: i.multiplo ?? null, visualizacoes: null, permalink: i.permalink ?? null, tipo_gancho: TIPOS[g.tipo ?? ""] ?? "curiosidade", fala, texto, modelo: true } satisfies GanchoDoNicho }];
    })
    .sort((a, b) => (b.g.multiplo ?? 0) - (a.g.multiplo ?? 0));
  const doNicho = todos.filter((x) => x.nicho === nicho).map((x) => x.g);
  if (doNicho.length >= 3) return doNicho.slice(0, max);
  return [...doNicho, ...todos.filter((x) => x.nicho !== nicho).map((x) => x.g)].slice(0, Math.max(max, doNicho.length)).slice(0, max);
}
