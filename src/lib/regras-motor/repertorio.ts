import { decisoesBrunoR20Ligada } from "@/lib/motor/decisoes-bruno";
// Regras do motor como repertório (Rodada 19, Forja, Onda 2). Bruno (R18): "essas regras são aplicadas, mas não é para fazer
// em todos os posts". A prova da R18 mostrou o porquê: as três regras das notas, aplicadas a todo post, viraram anúncio ou
// enrolação. Aqui a regra ligada deixa de valer para todas as vagas: o estrategista recebe a lista curta (rótulo e princípio) e
// escolhe, por vaga, de 0 a poucas; o código confere no padrão de conhecimento/escolha.ts (id desconhecido cai, regra fora do
// formato da vaga cai, limite por vaga e por lote) e o escritor, as reescritas e o avaliador de cada vaga só recebem as escolhidas.
//
// O que NÃO é repertório e continua valendo para todo post (está no código, nada disto é regra do motor guardada): o sistema do
// escritor (fatos, saúde, publicidade, conselho de classe), a régua (REGRA_*), os portões em código, as perguntas fixas do
// avaliador, a fidelidade aos fatos, as proibições e a voz da conta e o plano de chamadas. Dentro do armazém, a regra marcada
// `alcance.sempre` também fica fixa. Puro e leve, como principios.ts; tudo atrás de ALTERNANCIA=1 (quem chama decide).
import type { Etapa, RegraMotor } from "./contrato";

/** No máximo duas regras do repertório por vaga: mais que isso vira lista de tarefas e o post vira anúncio ou enrolação. */
export const MAX_REGRAS_POR_VAGA = 2;
/** O tamanho da lista que o estrategista vê (as mais novas ficam). */
export const MAX_NO_PEDIDO = 12;

/** Etapas que a regra pode ter para servir a uma vaga de post (a legenda sai do mesmo pedido do escritor) e a uma de vídeo. */
const ETAPAS_DO_POST: readonly Etapa[] = ["estrategista", "escritor", "legenda"];
const ETAPAS_DO_VIDEO: readonly Etapa[] = ["estrategista", "roteiro"];

/** A regra que o Bruno quer valendo em toda vaga do alcance dela (as outras são repertório). */
export function ehFixa(r: RegraMotor): boolean {
 if (!decisoesBrunoR20Ligada()) return r.alcance.sempre === true;
 const t = r.principio.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
 const restricao = /^(?:nunca|nao|proibido|preserve|respeite|so use|somente)/.test(t);
 const tecnica = /(?:historia pessoal|humor|tutorial|misterio)/.test(t);
 return r.alcance.sempre === true && !(tecnica && !restricao);
}

/** A regra serve à vaga: tem etapa de post (ou de vídeo) e o formato dela está no alcance (vazio = todos). */
export function serveAVaga(r: RegraMotor, formato: string): boolean {
  const etapas = formato === "roteiro" ? ETAPAS_DO_VIDEO : ETAPAS_DO_POST;
  return r.alcance.etapas.some((e) => etapas.includes(e)) && (r.alcance.formatos.length === 0 || r.alcance.formatos.includes(formato));
}

/** Uma regra do repertório do lote: o rótulo curto que o modelo copia (R1, R2...) e a regra inteira, que fica no código. */
export interface ItemDoRepertorio {
  rotulo: string;
  regra: RegraMotor;
}

/**
 * O repertório de um lote: as ligadas que não são fixas e que servem a algum dos formatos das vagas (nomes de formato do
 * alcance, mais "roteiro" quando o lote tem vídeo), da mais antiga para a mais nova; passando do teto, ficam as mais novas.
 */
export function repertorioDoLote(regras: readonly RegraMotor[] | undefined, formatos: readonly string[]): ItemDoRepertorio[] {
  if (!regras?.length) return [];
  const quando = (r: RegraMotor) => r.ligada_em ?? r.criada_em;
  const doLote = regras
    .filter((r) => r.estado === "ligada" && !ehFixa(r) && formatos.some((f) => serveAVaga(r, f)))
    .sort((a, b) => quando(a).localeCompare(quando(b)) || a.id.localeCompare(b.id))
    .slice(-MAX_NO_PEDIDO);
  return doLote.map((regra, i) => ({ rotulo: `R${i + 1}`, regra }));
}

/** A mesma regra não entra em todas as vagas: no máximo metade (arredondada para cima) e nunca todas quando há mais de uma. */
export const limitePorRegra = (vagas: number): number => (vagas <= 1 ? 1 : Math.min(vagas - 1, Math.ceil(vagas / 2)));

export interface VagaDoRepertorio {
  id: string;
  /** O nome de formato do alcance (formatoDaRegra), ou "roteiro". */
  formato: string;
}

/** O que o estrategista pediu para uma vaga: o rótulo (ou o id) da regra e por que ela serve a esta vaga. */
export interface EscolhaPedida {
  regra: string;
  por_que?: string;
}

export interface RegraEscolhida {
  id: string;
  por_que: string;
}

const norma = (t: string) => t.trim().toLowerCase();

/**
 * Confere a escolha do estrategista (padrão de conhecimento/escolha.ts: validada em código): rótulo ou id desconhecido cai; regra que
 * não serve ao formato da vaga cai; sem repetir na vaga; no máximo MAX_REGRAS_POR_VAGA por vaga; a mesma regra em no máximo
 * limitePorRegra(vagas) vagas (as seguintes perdem). A regra que a marca usou nos últimos posts (`descansando`) entra em uma vaga só
 * quando há outra regra que sirva, e passa por último quando a vaga pediu mais que o limite. Vaga que não pediu nada fica vazia.
 */
export function escolherRepertorioDoLote(
  vagas: readonly VagaDoRepertorio[],
  pedidas: ReadonlyMap<string, readonly EscolhaPedida[]>,
  itens: readonly ItemDoRepertorio[],
  descansando: readonly string[] = [],
): Map<string, RegraEscolhida[]> {
  const cansadas = new Set(descansando);
  const existeOutra = itens.some((i) => !cansadas.has(i.regra.id));
  const teto = limitePorRegra(vagas.length);
  const usos = new Map<string, number>();
  const porNome = new Map(itens.flatMap((i) => [[norma(i.rotulo), i] as const, [norma(i.regra.id), i] as const]));
  const out = new Map<string, RegraEscolhida[]>();
  for (const vaga of vagas) {
    const vistos = new Set<string>();
    const validas = (pedidas.get(vaga.id) ?? []).flatMap((p) => {
      const item = porNome.get(norma(p.regra ?? ""));
      if (!item || vistos.has(item.regra.id) || !serveAVaga(item.regra, vaga.formato)) return [];
      vistos.add(item.regra.id);
      return [{ item, por_que: (p.por_que ?? "").trim() }];
    });
    const ordem = [...validas.filter((v) => !cansadas.has(v.item.regra.id)), ...validas.filter((v) => cansadas.has(v.item.regra.id))];
    const escolhidas: RegraEscolhida[] = [];
    for (const { item, por_que } of ordem) {
      if (escolhidas.length >= MAX_REGRAS_POR_VAGA) break;
      const limite = cansadas.has(item.regra.id) && existeOutra ? 1 : teto;
      if ((usos.get(item.regra.id) ?? 0) >= limite) continue;
      usos.set(item.regra.id, (usos.get(item.regra.id) ?? 0) + 1);
      escolhidas.push({ id: item.regra.id, por_que });
    }
    out.set(vaga.id, escolhidas);
  }
  return out;
}

/**
 * As regras que uma vaga recebe: sem escolha guardada (`usadas` ausente), todas, como o motor sempre fez; com ela, só as escolhidas
 * e as marcadas `sempre`. Lista vazia guardada = nenhuma do repertório.
 */
export function regrasDoItem<T extends RegraMotor>(regras: readonly T[], usadas: readonly string[] | undefined): readonly T[];
export function regrasDoItem<T extends RegraMotor>(regras: readonly T[] | undefined, usadas: readonly string[] | undefined): readonly T[] | undefined;
export function regrasDoItem<T extends RegraMotor>(regras: readonly T[] | undefined, usadas: readonly string[] | undefined): readonly T[] | undefined {
  if (!regras) return regras;
  if (usadas === undefined) return decisoesBrunoR20Ligada() ? regras.filter(ehFixa) : regras;
  return regras.filter((r) => ehFixa(r) || usadas.includes(r.id));
}

/**
 * As regras para vários itens de uma vez (os trechos de vários posts numa reescrita só): se algum item não tem escolha guardada, todas;
 * senão, as escolhidas por algum deles e as marcadas `sempre`.
 */
export function regrasDosItens<T extends RegraMotor>(regras: readonly T[], itens: readonly { regras_usadas?: readonly string[] }[]): readonly T[];
export function regrasDosItens<T extends RegraMotor>(regras: readonly T[] | undefined, itens: readonly { regras_usadas?: readonly string[] }[]): readonly T[] | undefined;
export function regrasDosItens<T extends RegraMotor>(regras: readonly T[] | undefined, itens: readonly { regras_usadas?: readonly string[] }[]): readonly T[] | undefined {
  if (!regras || !itens.length) return regras;
  if (itens.some((i) => i.regras_usadas === undefined) && !decisoesBrunoR20Ligada()) return regras;
  return regrasDoItem(regras, [...new Set(itens.flatMap((i) => i.regras_usadas ?? []))]);
}

/** Os ids escolhidos para os roteiros do lote, juntos (para o pedido que escreve vários vídeos numa chamada); undefined sem escolha. */
export function escolhidasDosRoteiros(roteiros: readonly { regras_escolhidas?: readonly string[] }[] | undefined): string[] | undefined {
  const comEscolha = (roteiros ?? []).filter((r) => r.regras_escolhidas !== undefined);
  return comEscolha.length ? [...new Set(comEscolha.flatMap((r) => r.regras_escolhidas ?? []))] : undefined;
}

/**
 * Com o repertório ligado, a vaga que o estrategista não decidiu (erro, prazo, vaga omitida) fica sem regra do repertório: lista
 * vazia, e não o "todas" de antes. Só quando há regra de repertório no motor; sem ela a lista volta como veio.
 */
export function comRepertorioPadrao<T extends { regras_escolhidas?: string[] }>(vagas: T[], regras: readonly RegraMotor[] | undefined): T[] {
  if (!regras?.some((r) => r.estado === "ligada" && !ehFixa(r))) return vagas;
  return vagas.map((v) => (v.regras_escolhidas === undefined ? { ...v, regras_escolhidas: [] } : v));
}

export const CABECALHO_DO_REPERTORIO =
  "# Repertório de regras (cada regra ajuda em alguns assuntos e atrapalha em outros: escolha por vaga, de 0 a 2, e a mesma regra não vai em todas as vagas)";

/** Onde a regra vale, em uma palavra só: as etapas e, quando restrito, os formatos. */
const ondeVale = (r: RegraMotor) => [r.alcance.etapas.join(", "), r.alcance.formatos.join(", ")].filter(Boolean).join("; ");

/**
 * A seção do pedido do estrategista: uma linha por regra do repertório, com o rótulo, onde vale e o princípio, marcando as que a
 * marca usou nos últimos posts. Vazia sem regra; termina com uma linha em branco, no estilo das outras seções do pedido.
 */
export function blocoDoRepertorio(itens: readonly ItemDoRepertorio[], descansando: readonly string[] = []): string[] {
  if (!itens.length) return [];
  const cansadas = new Set(descansando);
  return [
    CABECALHO_DO_REPERTORIO,
    ...itens.map((i) => `${i.rotulo} (${ondeVale(i.regra)}${cansadas.has(i.regra.id) ? "; a marca usou nos últimos posts" : ""}): ${i.regra.principio.replace(/\s*\n\s*/g, " ").trim()}`),
    "",
  ];
}

/** O complemento do sistema do estrategista quando há repertório (princípio geral, nenhum caso fixo). */
export const SISTEMA_REPERTORIO = `Repertório de regras (Rodada 19): as regras da seção "Repertório de regras" não valem para todo post. Cada uma ajuda quando o assunto e a forma da vaga pedem e atrapalha quando é aplicada a tudo (o post vira anúncio ou enrolação). Para cada vaga, escolha de 0 a ${MAX_REGRAS_POR_VAGA} regras que esta vaga realmente pede, pelo rótulo (R1, R2...), e diga em "por_que" o que a regra faz por esta vaga. Sem regra que sirva, a lista fica vazia, e isso é o normal. A mesma regra não vai em todas as vagas do lote, e a marcada como usada nos últimos posts só entra se for a única que serve. Uma regra de etapa do estrategista vale para você decidir a vaga a que você a deu; as de escritor, legenda e roteiro chegam a quem escreve só nas vagas em que você as escolheu. No JSON de cada vaga acrescente: "regras_da_vaga": [{"regra": "R1", "por_que": ""}] (lista vazia quando nenhuma serve).`;
