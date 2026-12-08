// Ajuste da frequência a cada 4 semanas (Rodada 9, extra; docs/pesquisa/frequencia-ideal.md, seção 6): a conta é
// comparada com ela mesma, em blocos de 4 semanas, e a reunião de sexta sugere, como item "precisa de você", subir,
// manter, descer o degrau (Começando, Constante, Acelerando), trocar Reel por carrossel ou mudar o mix. O founder
// aprova com um toque. Puro e sem IA. Sem curtida; nada de subir antes de 8 semanas de conta; uma mudança por vez.
import { FREQUENCIAS, type Frequencia } from "@/lib/motor/constantes";

const DIA_MS = 86_400_000;
const SEMANA_MS = 7 * DIA_MS;
/** O bloco que se compara (seção 6: revisar a cada 4 semanas). */
export const SEMANAS_DO_BLOCO = 4;
/** Peças publicadas no bloco para a comparação valer. */
export const MINIMO_PECAS = 8;
/** Conta nova não sobe de degrau antes disso (o caso Unify levou 5 meses para engrenar). */
export const SEMANAS_ANTES_DE_SUBIR = 8;

/** Uma peça publicada, com a leitura de 7 dias (a de 24 h do Instagram é parcial). */
export interface PecaPublicada {
  publicado_em: string;
  /** "video" para Reel; o resto conta como peça estática (carrossel, imagem, texto). */
  formato: string;
  alcance: number | null;
  salvamentos: number | null;
  envios: number | null;
  /** Comentários, DMs e visitas ao perfil que a peça puxou. */
  conversas: number | null;
}

export interface EntradaAjuste {
  agora: Date;
  frequencia: Frequencia;
  /** Primeira pauta da conta (ISO). */
  conta_desde: string;
  /** Última troca de degrau que o founder aprovou (ISO), para uma mudança por vez; null sem registro. */
  ultima_mudanca?: { em: string; de: Frequencia; para: Frequencia } | null;
  /** Redes do plano (o número pedido por semana é o da tabela, por rede). */
  redes: string[];
  /** Peças publicadas nas últimas 8 semanas (os dois blocos). */
  pecas: PecaPublicada[];
  grava_video?: "sim" | "nao" | null;
}

export type AcaoAjuste = "subir" | "descer" | "voltar" | "trocar_reel" | "mudar_mix";

export interface AjusteFrequencia {
  acao: AcaoAjuste;
  /** O degrau sugerido (subir, descer, voltar). */
  para?: Frequencia;
  /** A frase para o founder, com o número que a sustenta. */
  texto: string;
}

const ORDEM: Frequencia[] = ["leve", "constante", "intenso"];
const nome = (f: Frequencia) => FREQUENCIAS.find((x) => x.id === f)!.nome;
const pedidasPorSemana = (f: Frequencia, redes: string[]) => {
  const fr = FREQUENCIAS.find((x) => x.id === f)!;
  const rs = redes.length ? redes : ["instagram"];
  return rs.reduce((s, r) => s + (r === "instagram" ? fr.porRede.instagram : fr.porRede.linkedin), 0);
};
/** Reels pedidos por semana no degrau (os do Instagram menos o carrossel). */
const REELS_POR_SEMANA: Record<Frequencia, number> = { leve: 1, constante: 3, intenso: 4 };
const n0 = (x: number | null | undefined) => (typeof x === "number" && x > 0 ? x : 0);
function mediana(xs: number[]): number | null {
  if (!xs.length) return null;
  const o = [...xs].sort((a, b) => a - b);
  const m = Math.floor(o.length / 2);
  return o.length % 2 ? o[m] : (o[m - 1] + o[m]) / 2;
}
const pct = (x: number) => `${Math.round(x * 100)}%`;

/** Este é o fim de um bloco de 4 semanas da conta? (a sugestão sai só nessas sextas) */
export function fimDeBloco(contaDesde: string, agora: Date): boolean {
  const semanas = Math.floor((agora.getTime() - Date.parse(contaDesde)) / SEMANA_MS);
  return semanas >= SEMANAS_DO_BLOCO && semanas % SEMANAS_DO_BLOCO === 0;
}

/**
 * A sugestão do bloco, na ordem da tabela da seção 6 (primeiro o que protege o ritmo, depois o que sobe): pulou ou
 * atrasou, Reel não gravado, saturação depois de subir, subir, mudar o mix. null quando não é hora (fora do fim do
 * bloco, poucas peças, mudança recente) ou nada pede mudança.
 */
export function ajusteDeFrequencia(e: EntradaAjuste): AjusteFrequencia | null {
  const agora = e.agora.getTime();
  if (!fimDeBloco(e.conta_desde, e.agora)) return null;
  // Uma mudança por vez: depois de trocar de degrau, espera um bloco inteiro.
  if (e.ultima_mudanca && agora - Date.parse(e.ultima_mudanca.em) < SEMANAS_DO_BLOCO * SEMANA_MS) return null;
  const inicio = agora - SEMANAS_DO_BLOCO * SEMANA_MS;
  const doBloco = e.pecas.filter((p) => Date.parse(p.publicado_em) > inicio && Date.parse(p.publicado_em) <= agora);
  const anterior = e.pecas.filter((p) => Date.parse(p.publicado_em) > inicio - SEMANAS_DO_BLOCO * SEMANA_MS && Date.parse(p.publicado_em) <= inicio);

  const i = ORDEM.indexOf(e.frequencia);
  const pedidas = pedidasPorSemana(e.frequencia, e.redes);
  const porSemana = Array.from({ length: SEMANAS_DO_BLOCO }, (_, k) => doBloco.filter((p) => {
    const t = Date.parse(p.publicado_em);
    return t > inicio + k * SEMANA_MS && t <= inicio + (k + 1) * SEMANA_MS;
  }).length);
  const semanasFracas = porSemana.filter((n) => n < Math.ceil(pedidas / 2)).length;

  // 1. Pulou ou atrasou 2 das 4 semanas: descer um degrau (melhor pouco sempre do que muito às vezes).
  if (semanasFracas >= 2) {
    if (i === 0) return null;
    return { acao: "descer", para: ORDEM[i - 1], texto: `Em ${semanasFracas} das últimas 4 semanas saiu menos da metade do combinado. Que tal descer para o ${nome(ORDEM[i - 1])}? Melhor 2 por semana sempre do que 4 às vezes.` };
  }
  // Abaixo daqui, a comparação precisa de peças bastantes.
  if (doBloco.length < MINIMO_PECAS) return null;

  // 2. Gravou menos da metade dos Reels pedidos: mantém o número e troca Reel por carrossel.
  const reelsPedidos = REELS_POR_SEMANA[e.frequencia] * SEMANAS_DO_BLOCO;
  const reels = doBloco.filter((p) => p.formato === "video").length;
  if (e.grava_video !== "nao" && e.redes.includes("instagram") && reels < reelsPedidos / 2) {
    return { acao: "trocar_reel", texto: `Saíram ${reels} de ${reelsPedidos} Reels nas últimas 4 semanas. A pauta pode trocar Reel por carrossel, no mesmo número de posts. Se preferir, dá para descer para o Começando.` };
  }

  const ressonancia = (ps: PecaPublicada[]) => mediana(ps.filter((p) => n0(p.alcance) > 0).map((p) => (n0(p.salvamentos) + n0(p.envios)) / n0(p.alcance)));
  const alcance = (ps: PecaPublicada[]) => mediana(ps.filter((p) => n0(p.alcance) > 0).map((p) => n0(p.alcance)));
  const conversas = (ps: PecaPublicada[]) => ps.reduce((s, p) => s + n0(p.conversas), 0);
  const rAgora = ressonancia(doBloco);
  const rAntes = ressonancia(anterior);
  const aAgora = alcance(doBloco);
  const aAntes = alcance(anterior);

  // 3. Subiu de degrau e o alcance por peça caiu mais de 20%, sem ganho em conversas: voltar (saturação).
  if (e.ultima_mudanca && ORDEM.indexOf(e.ultima_mudanca.para) > ORDEM.indexOf(e.ultima_mudanca.de) && aAgora !== null && aAntes && aAgora < aAntes * 0.8 && conversas(doBloco) <= conversas(anterior)) {
    return { acao: "voltar", para: e.ultima_mudanca.de, texto: `Depois de subir para o ${nome(e.ultima_mudanca.para)}, o alcance por post caiu ${pct(1 - aAgora / aAntes)} e as conversas não aumentaram. Vale voltar para o ${nome(e.ultima_mudanca.de)}.` };
  }

  // 4. Ritmo cumprido nas 4 semanas e ressonância estável ou subindo (queda menor que 15%): subir.
  const contaSemanas = (agora - Date.parse(e.conta_desde)) / SEMANA_MS;
  const ritmo = porSemana.every((n) => n >= pedidas);
  if (ritmo && i < ORDEM.length - 1 && contaSemanas >= SEMANAS_ANTES_DE_SUBIR && rAgora !== null && rAntes !== null && rAgora >= rAntes * 0.85) {
    return { acao: "subir", para: ORDEM[i + 1], texto: `Você manteve o ritmo nas 4 semanas e os salvamentos e envios por pessoa alcançada ${rAgora >= rAntes ? "subiram" : "se mantiveram"}. Dá para subir para o ${nome(ORDEM[i + 1])}. ${FREQUENCIAS[i + 1].mix}` };
  }

  // 5. Um formato rende o dobro do outro: mudar o mix na mesma frequência.
  const rReel = ressonancia(doBloco.filter((p) => p.formato === "video"));
  const rEstatico = ressonancia(doBloco.filter((p) => p.formato !== "video"));
  if (rReel !== null && rEstatico !== null && rReel > 0 && rEstatico > 0) {
    if (rEstatico >= rReel * 2) return { acao: "mudar_mix", texto: `Seus carrosséis e posts tiveram o dobro de salvamentos e envios dos Reels. Dá para trocar um Reel por um carrossel, no mesmo número de posts.` };
    if (rReel >= rEstatico * 2) return { acao: "mudar_mix", texto: `Seus Reels tiveram o dobro de salvamentos e envios dos carrosséis. Dá para trocar um carrossel por um Reel, no mesmo número de posts.` };
  }
  return null;
}
