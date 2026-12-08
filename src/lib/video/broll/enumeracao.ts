// Rodada 22, banca 12 (auditoria da banca 11: "4 CRISES" apareceu antes das crises, sem enumerá-las): a enumeração falada por REPETIÇÃO ("crise política, crise financeira, crise na educação...")
// vira um item numerado por item dito, cada um na palavra em que começa. O título com número que a fala não diz nunca existe. Puro (sem Node nem modelo).
import type { PalavraFinal } from "../legenda";

const norm = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
const LIGACAO = new Set(["na", "no", "nas", "nos", "de", "da", "do", "das", "dos", "em", "e", "a", "o", "as", "os", "um", "uma", "para", "pra", "com"]);
const NAO_E_ANCORA = new Set(["voce", "isso", "essa", "esse", "para", "como", "mais", "muito", "porque", "quando", "ainda", "sobre", "entre", "assim", "ficar", "estar", "fazer", "ter"]);
const NUMERO_POR_EXTENSO: Record<string, string> = { "2": "dois", "3": "tres", "4": "quatro", "5": "cinco", "6": "seis", "7": "sete", "8": "oito", "9": "nove", "10": "dez" };
const MAX_ENTRE_ANCORAS = 7;
const MAX_PALAVRAS_DO_ITEM = 3;

export interface ItemDaEnumeracao { palavra_indice: number; texto: string; numero: number }

/** Âncoras curtas que abrem cada item de uma lista falada ("tem X, tem Y, tem Z"; "se tá frio, se tá calor"): só valem repetidas 4 vezes ou mais, mais afastadas e com o item limpo do enchimento. */
const MARCADORES = new Set(["tem", "se", "quando", "tinha", "ou"]);
const MIN_OCORRENCIAS = { palavra: 3, marcador: 4 } as const;
const MAX_ENTRE_MARCADORES = 11;
/** Palavras de encaixe entre o marcador e o item ("tem esse que é do chinês"): saltadas, nunca parte do título. */
const ENCHIMENTO = new Set(["esse", "essa", "esses", "que", "e", "aquele", "aquela", "daqueles", "daquele", "outro", "outra", "tambem", "ta", "esta", "tem", "so", "ele", "ela", "eu", "voce", "gente"]);
/** No marcador, o item termina antes de artigo ou conjunção que já abre outra ideia ("empreendedorismo | o velho...", "calor | e eu..."). */
const FECHA_O_ITEM = new Set(["o", "a", "os", "as", "e"]);
const MAX_PALAVRAS_DO_MARCADOR = 2;

/** Os itens de uma lista falada por repetição de uma palavra-âncora (3 ou mais, juntos); [] se a fala não tem. */
export function itensPorRepeticao(palavras: readonly PalavraFinal[]): ItemDaEnumeracao[] {
  const pos = new Map<string, number[]>();
  palavras.forEach((p, k) => {
    const n = norm(p.texto);
    const marcador = MARCADORES.has(n);
    if (marcador || (n.length >= 4 && !NAO_E_ANCORA.has(n) && !LIGACAO.has(n))) pos.set(n, [...(pos.get(n) ?? []), k]);
  });
  let melhor: number[] = [];
  let melhorMarcador = false;
  for (const [n, ks] of pos) {
    const marcador = MARCADORES.has(n);
    const maxEntre = marcador ? MAX_ENTRE_MARCADORES : MAX_ENTRE_ANCORAS;
    const minimo = marcador ? MIN_OCORRENCIAS.marcador : MIN_OCORRENCIAS.palavra;
    // sequências de ocorrências juntas: cada uma a no máximo `maxEntre` palavras da anterior (e com pelo menos 1 palavra no meio)
    let seq: number[] = [];
    const fecha = () => { if (seq.length >= minimo && seq.length > melhor.length) { melhor = seq; melhorMarcador = marcador; } seq = []; };
    for (const k of ks) {
      const ant = seq[seq.length - 1];
      if (ant !== undefined && (k - ant > maxEntre || k - ant < 2)) fecha();
      seq.push(k);
    }
    fecha();
  }
  if (melhor.length < 3) return [];
  const ancoras = new Set(melhor);
  const out: ItemDaEnumeracao[] = [];
  melhor.forEach((k) => {
    let j = k + 1;
    // pula ligação e (no marcador) o enchimento; o item é ancorado na PRIMEIRA palavra de conteúdo, o instante em que o título é dito
    while (j < palavras.length && !ancoras.has(j) && (LIGACAO.has(norm(palavras[j].texto)) || (melhorMarcador && ENCHIMENTO.has(norm(palavras[j].texto)))) && j - k < (melhorMarcador ? 6 : 3)) j++;
    const primeira = j;
    const partes: string[] = [];
    let conteudo = 0;
    for (; j < palavras.length && partes.length < MAX_PALAVRAS_DO_ITEM && !ancoras.has(j); j++) {
      const w = norm(palavras[j].texto);
      const ligacao = LIGACAO.has(w);
      if (melhorMarcador && ((!ligacao && conteudo >= MAX_PALAVRAS_DO_MARCADOR) || (conteudo >= 1 && FECHA_O_ITEM.has(w)))) break;
      if (!ligacao) conteudo++;
      partes.push(palavras[j].texto.replace(/[,.;:!?…]+$/, ""));
      if (/[,.;:!?…]$/.test(palavras[j].texto)) break;
    }
    while (partes.length && LIGACAO.has(norm(partes[partes.length - 1]))) partes.pop();
    const texto = partes.join(" ").trim();
    if (melhorMarcador && partes.length && ENCHIMENTO.has(norm(partes[0]))) return; // a fala acabou no encaixe ("tem esse que é daqueles que ele"): sem título, sem item
    if (texto.length >= 3 && texto.length <= 28 && primeira < palavras.length) out.push({ palavra_indice: palavras[melhorMarcador ? primeira : k].indice, texto, numero: 0 });
  });
  // o mesmo item repetido na fala ("se tá calor... se tá calor") vira um só
  const vistos = new Set<string>();
  const unicos = out.filter((x) => { const n = norm(x.texto); if (vistos.has(n)) return false; vistos.add(n); return true; });
  return unicos.length >= 3 ? unicos.map((x, i) => ({ ...x, numero: i + 1 })) : [];
}

export interface MomentoMinimo { palavra_indice: number; tipo: string; texto?: string; numero?: number; duracao_s?: number; ganho?: string; porque?: string; simbolo?: string }

/** Título que conta ("4 CRISES"): número + palavra, sem ser um item numerado da enumeração. */
export const ehTituloComNumero = (m: MomentoMinimo) => m.tipo === "item" && /^\+?\d+\s+\p{L}/u.test((m.texto ?? "").trim());

/**
 * Regra do Bruno: a enumeração é um item por item dito, na palavra dele; o título com número só existe se a fala o diz (e então ele não é item). Troca os itens do roteiro (títulos e itens soltos)
 * pelos detectados quando a fala tem uma lista por repetição; sem lista, só some o título com número que a fala não diz. Devolve também o que mudou.
 */
export function corrigirEnumeracao<T extends MomentoMinimo>(momentos: readonly T[], palavras: readonly PalavraFinal[], itensDitos?: readonly ItemDaEnumeracao[]): { momentos: T[]; itens: ItemDaEnumeracao[]; removidos: string[] } {
  const removidos: string[] = [];
  // o mapa de itens ditos (modelo lendo o texto, conferido pelo código) vale mais que a detecção por repetição quando traz 3 ou mais
  // o mapa de itens ditos já passou pelo conferido (3+ ditos; em vídeo de livros, só os confirmados pela capa, que podem ser 2)
  const itens = itensDitos && itensDitos.length >= 2 ? [...itensDitos] : itensPorRepeticao(palavras);
  const temOrdinais = momentos.filter((m) => m.tipo === "item" && !ehTituloComNumero(m) && (m.numero ?? 0) >= 1).length >= 2;
  const dito = (m: MomentoMinimo) => {
    const n = /^\+?(\d+)/.exec((m.texto ?? "").trim())?.[1];
    return !!n && palavras.some((p) => norm(p.texto) === n || norm(p.texto) === NUMERO_POR_EXTENSO[n]);
  };
  let out = momentos.filter((m) => {
    if (ehTituloComNumero(m) && !dito(m)) { removidos.push(`título com número que a fala não diz: “${m.texto}”`); return false; }
    return true;
  });
  // o mapa de itens ditos manda: os itens do roteiro (capas lidas, ordinais) saem e entram os ditos, cada um no instante em que o título é dito (auditoria da 14: o "1984" estava sobre outro livro)
  const usarDitos = !!itensDitos && itensDitos.length >= 2;
  if (usarDitos) out = out.filter((m) => { if (m.tipo === "item" && !ehTituloComNumero(m)) { removidos.push(`item do roteiro “${m.texto ?? ""}” trocado pelo mapa de itens ditos`); return false; } return true; });
  if (itens.length && (!temOrdinais || usarDitos)) {
    const porIndice = new Map(palavras.map((p) => [p.indice, p]));
    const a = porIndice.get(itens[0].palavra_indice)!.ini_ms;
    const b = porIndice.get(itens[itens.length - 1].palavra_indice)!.ini_ms + 1500;
    out = out.filter((m) => {
      const w = porIndice.get(m.palavra_indice);
      const dentro = !!w && w.ini_ms >= a - 400 && w.ini_ms <= b;
      if (dentro && ["item", "abstrato", "enfase", "imagem", "numero"].includes(m.tipo)) { removidos.push(`${m.tipo} “${m.texto ?? m.simbolo ?? ""}” dentro da enumeração`); return false; }
      return true;
    });
    for (const it of itens) out.push({ palavra_indice: it.palavra_indice, tipo: "item", texto: it.texto, numero: it.numero, duracao_s: 1, ganho: "clareza", porque: `item ${it.numero} da enumeração falada, na palavra dele` } as unknown as T);
    out.sort((x, y) => (porIndice.get(x.palavra_indice)?.ini_ms ?? 0) - (porIndice.get(y.palavra_indice)?.ini_ms ?? 0));
  }
  return { momentos: out, itens, removidos };
}

/**
 * As 5 receitas de lista dos virais (auditoria da banca 12, §A) e o que o motor já desenha. A escolha varia por vídeo (nunca a mesma em todos); receita que não cabe nas regras de tamanho
 * (letra >= 72 px, cartão <= 60% da largura) ou que ainda não existe no motor não é sorteada.
 */
export interface ReceitaDeLista { n: number; nome: string; modelo: string; implementada: boolean; cabeNasRegras: boolean }
export const RECEITAS_DE_LISTA: readonly ReceitaDeLista[] = [
  { n: 1, nome: "numeral em serifa itálica + frase curta", modelo: "item", implementada: true, cabeNasRegras: true },
  { n: 2, nome: "número gigante em tela cheia, um por item", modelo: "tela_cheia", implementada: false, cabeNasRegras: true },
  { n: 3, nome: "cartão com chips que entram um a um", modelo: "lista", implementada: true, cabeNasRegras: false },
  { n: 4, nome: "bolinha colorida ou índice digitado", modelo: "busca", implementada: false, cabeNasRegras: false },
  { n: 5, nome: "ícones ligados por setas desenhadas", modelo: "trilha", implementada: true, cabeNasRegras: false },
];

/** A receita do vídeo: entre as implementadas que cabem nas regras, alterna pelo número do vídeo na banca; a trilha só com exatamente 3 itens e a letra de 72 px possível (hoje 48 px: não entra). */
export function receitaDaLista(nItens: number, indiceDoVideo: number): { receita: ReceitaDeLista; porque: string } {
  const possiveis = RECEITAS_DE_LISTA.filter((r) => r.implementada && r.cabeNasRegras && (r.modelo !== "trilha" || nItens === 3));
  const escolhida = possiveis[indiceDoVideo % possiveis.length] ?? RECEITAS_DE_LISTA[0];
  const fora = RECEITAS_DE_LISTA.filter((r) => !possiveis.includes(r)).map((r) => `${r.n} (${!r.implementada ? "ainda não desenhada" : "não cabe nas regras de tamanho"})`).join("; ");
  return { receita: escolhida, porque: `receita ${escolhida.n}; fora do sorteio: ${fora}` };
}
