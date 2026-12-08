// Rodada 19 (Forja, Onda 2b): as falas reais do founder como fonte. Decisão do Bruno (07/10, opção A): a fala vem LIGADA AO CASO a que pertence e
// traz "posso citar este cliente pelo nome" (padrão: não). A rebanca (docs/rodada-19/forja-falas-banca.md) mostrou os dois riscos: a fala real de
// OUTRO caso vira atribuição errada (o juiz acusou nas duas ordens), e a dúvida genérica não repõe a tensão que a fala inventada dava. Por isso:
//  - o dado vive em Preferencias.falas_reais (sem migração), uma fala por item: o caso, a fala literal, quem disse em termos genéricos, o nome (que o
//    motor só vê se pode_citar_nome) e, opcionalmente, o item da memória a que a fala pertence;
//  - o estrategista escolhe, por vaga, as falas do caso que a vaga conta (o código confere: id que existe, no máximo duas, nunca a mesma em duas vagas e,
//    com item da memória ligado, só na vaga que usa esse item); o escritor recebe só as da vaga;
//  - a fidelidade passa a ter a fala como fonte (fontesRotuladas), então a aspas literal passa e as outras continuam barradas;
//  - o nome de quem falou nunca chega ao modelo sem a marcação: sem ele nas fontes, o nome no post continua sendo nome que as fontes não trazem.
// Tudo atrás de ALTERNANCIA=1; sem falas no dado, nada muda.
import type { FalaReal } from "./contrato";

/** Uma fala como o motor a vê: com id, sem o nome quando ele não pode ser citado. */
export interface FalaDoMotor {
  id: string;
  caso: string;
  fala: string;
  quem: string;
  /** O nome de quem falou: só quando o founder marcou "posso citar este cliente pelo nome". */
  nome?: string;
  /** O item da memória a que a fala pertence: só vale na vaga que usa esse item. */
  memoria_id?: string;
}

/** No máximo duas falas por vaga: o post é de uma história; mais que isso vira colagem de citações. */
export const MAX_FALAS_POR_VAGA = 2;

const semAcento = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/**
 * As falas que o modelo pode ver. Cada uma ganha um id (o dela, ou f1, f2... pela ordem); o nome só vai com o campo marcado; a fala que traz o nome de
 * quem falou no próprio texto, no caso ou em "quem", sem a marcação, fica de fora: não dá para citá-la sem dizer o nome.
 */
export function falasDoMotor(falas: readonly FalaReal[] | undefined): FalaDoMotor[] {
  return (falas ?? []).flatMap((f, k) => {
    const nome = f.nome?.trim();
    if (nome && !f.pode_citar_nome) {
      const n = semAcento(nome);
      if ([f.fala, f.caso, f.quem].some((t) => semAcento(t).includes(n))) return [];
    }
    return [{ id: f.id?.trim() || `f${k + 1}`, caso: f.caso, fala: f.fala, quem: f.quem, ...(f.pode_citar_nome && nome ? { nome } : {}), ...(f.memoria_id ? { memoria_id: f.memoria_id } : {}) }];
  });
}

/** A fala como fonte da fidelidade (o juiz e o código a leem junto das outras fontes). */
export function textoDaFalaComoFonte(f: FalaDoMotor): string {
  return `Fala real dita por ${f.quem}${f.nome ? ` (${f.nome})` : ""}, no caso "${f.caso}": "${f.fala}"`;
}

/** A seção do pedido do estrategista: cada fala com o id, quem disse, o caso a que pertence e, se liberado, o nome. */
export function blocoDasFalas(falas: readonly FalaDoMotor[]): string[] {
  if (!falas.length) return [];
  return [
    "# Falas reais do founder (literais; cada uma só vale no post que conta o caso dela)",
    ...falas.map((f) => `${f.id} (${f.quem}; caso: ${f.caso}${f.nome ? `; nome autorizado: ${f.nome}` : ""}): "${f.fala}"`),
    "",
  ];
}

/** O complemento do sistema do estrategista quando há falas reais (princípio geral, nenhum caso fixo). */
export const SISTEMA_FALAS = `Falas reais (Rodada 19): a seção "Falas reais do founder" traz o que o founder ouviu ou disse, literal, cada fala ligada ao caso a que pertence. Só essas falas podem ir entre aspas, nas palavras exatas e no post que conta o caso delas, nunca em outro caso, mesmo que a frase pareça servir. Nenhuma outra fala nem pensamento entre aspas ("pensa fulano") entra no gancho nem nas lâminas. Para cada vaga, em "falas_da_vaga", liste o id da fala só quando a vaga conta o caso dela; sem caso que combine, a lista fica vazia, e isso é o normal. A mesma fala não vai em duas vagas. Diga quem falou só em termos genéricos (a cliente, o gestor); o nome só quando a fala vem com "nome autorizado". No JSON de cada vaga acrescente: "falas_da_vaga": ["id"] (lista vazia quando nenhuma serve).`;

/**
 * Confere a escolha do estrategista: id que não existe cai; a mesma fala na vaga ou em outra vaga do lote só vale uma vez (a primeira vaga fica);
 * a fala ligada a um item da memória só vale na vaga que usa esse item; no máximo MAX_FALAS_POR_VAGA por vaga. Vaga sem pedido fica vazia.
 */
export function escolherFalasDoLote(
  vagas: readonly { id: string; memoria_usada: readonly string[] }[],
  pedidas: ReadonlyMap<string, readonly string[]>,
  falas: readonly FalaDoMotor[],
): Map<string, FalaDoMotor[]> {
  const porId = new Map(falas.map((f) => [f.id, f]));
  const usadas = new Set<string>();
  const out = new Map<string, FalaDoMotor[]>();
  for (const v of vagas) {
    const escolhidas: FalaDoMotor[] = [];
    for (const id of pedidas.get(v.id) ?? []) {
      const f = porId.get(id);
      if (!f || usadas.has(f.id) || escolhidas.length >= MAX_FALAS_POR_VAGA) continue;
      if (f.memoria_id && !v.memoria_usada.includes(f.memoria_id)) continue;
      usadas.add(f.id);
      escolhidas.push(f);
    }
    out.set(v.id, escolhidas);
  }
  return out;
}

/** A linha do pedido do post com as falas da vaga (vazia sem falas): literais, no caso a que pertencem, quem falou só em termos genéricos. */
export function linhasDasFalasDaVaga(falas: readonly FalaDoMotor[] | undefined): string[] {
  if (!falas?.length) return [];
  const liberado = falas.some((f) => f.nome);
  return [
    `- falas reais desta vaga (literais; as únicas que podem ir entre aspas, e só neste caso, nas palavras exatas): ${falas.map((f) => `${f.quem}${f.nome ? ` (${f.nome})` : ""}, no caso "${f.caso}": "${f.fala}"`).join(" | ")}. Diga quem falou em termos genéricos (${falas.map((f) => f.quem).join(", ")})${liberado ? "; o nome só onde está entre parênteses" : ""}.`,
  ];
}
