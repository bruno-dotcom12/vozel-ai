// Rodada 10 (A4): ficha fixa do founder (tabela ficha_founder, migração 202610020110). Nome, ano de início e história
// de origem, para os posts não se contradizerem. O motor preenche só o que está vazio, com item da memória do tipo
// historia que diga o ano e como começou; o que o founder editar, o motor não muda. Puro.

export interface FichaFounder {
  nome: string | null;
  ano_inicio: number | null;
  origem: string | null;
  fonte: "memoria" | "founder";
}

/** O que falta na ficha vira este item de revisão (sugestão), uma vez por pauta. */
export const ITEM_FICHA = "Em que ano você começou e como foi?";

const LIMITE_ORIGEM = 600;
const semAcento = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
/** Verbo de começo, em primeira pessoa ou do negócio ("abri", "fundamos", "nasceu"). */
const COMECO = /\b(comecei|comecamos|abri|abrimos|fundei|fundamos|montei|montamos|criei|criamos|inaugurei|inauguramos|nasceu|surgiu|foi fundada|foi aberta|abriu)\b/;
const ANO = /\b(19[5-9]\d|20[0-4]\d)\b/;

/** Item da memória como a ficha lê. */
export interface ItemDaFicha {
  id: string;
  tipo: string;
  perfil: string;
  texto: string;
}

/**
 * A ficha que a memória sustenta: o nome (do perfil) e, de um item de história com ano e verbo de começo (o do perfil
 * founder primeiro), o ano e a origem com as palavras do founder.
 */
export function fichaDaMemoria(itens: readonly ItemDaFicha[], nome: string | null | undefined): { nome?: string; ano_inicio?: number; origem?: string; item_memoria_id?: string } {
  const historias = itens.filter((i) => i.tipo === "historia" && COMECO.test(semAcento(i.texto)) && ANO.test(i.texto));
  const escolhido = historias.find((i) => i.perfil === "founder") ?? historias[0];
  const ano = escolhido ? Number(ANO.exec(escolhido.texto)![1]) : null;
  return {
    ...(nome?.trim() ? { nome: nome.trim().slice(0, 120) } : {}),
    ...(escolhido && ano ? { ano_inicio: ano, origem: escolhido.texto.trim().slice(0, LIMITE_ORIGEM), item_memoria_id: escolhido.id } : {}),
  };
}

/** Preenche só os campos vazios; ficha que o founder editou fica como está. */
export function completarFicha(atual: FichaFounder | null, nova: { nome?: string; ano_inicio?: number; origem?: string }): FichaFounder {
  if (atual?.fonte === "founder") return atual;
  return {
    nome: atual?.nome ?? nova.nome ?? null,
    ano_inicio: atual?.ano_inicio ?? nova.ano_inicio ?? null,
    origem: atual?.origem ?? nova.origem ?? null,
    fonte: "memoria",
  };
}

/** O que vai ao CONTEXTO do motor (só os campos preenchidos); sem nada, ausente. */
export function fichaParaContexto(f: FichaFounder | null | undefined): { nome?: string; ano_inicio?: number; origem?: string } | undefined {
  if (!f) return undefined;
  const out = {
    ...(f.nome ? { nome: f.nome } : {}),
    ...(f.ano_inicio ? { ano_inicio: f.ano_inicio } : {}),
    ...(f.origem ? { origem: f.origem } : {}),
  };
  return Object.keys(out).length ? out : undefined;
}

/** A ficha está completa (ano e origem)? Sem isso, a pauta leva o ITEM_FICHA. */
export const fichaCompleta = (f: FichaFounder | null | undefined) => !!(f?.ano_inicio && f.origem);
