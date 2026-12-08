// A mesma história não aparece em dois posts ou roteiros da mesma pauta (4ª banca: "a cliente que pediu desculpas"
// saiu duas vezes). A história de cada peça sai do que ela declarou em memoria_usada e do texto: um item da memória
// conta como usado quando a peça tem 4 ou mais palavras próprias dele e 60% delas (palavras comuns a muitos itens, como o
// assunto da empresa, não contam). Itens com a mesma chave de história (memoria/historias.ts) são a mesma história.
import type { PostGerado } from "@/lib/types";
import type { RoteiroVideo } from "./contrato";
import { textosVisiveisDoPost, trocarNoRoteiro } from "./campos-visiveis";

export interface ItemDeHistoria {
  id: string;
  texto: string;
  historia?: string;
}

const semAcento = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
/** Radicais (5 letras) das palavras de 5 letras ou mais: "duvidou" e "duvidado" contam como a mesma. */
const radicais = (t: string) => new Set((semAcento(t).match(/\p{L}{5,}/gu) ?? []).map((w) => w.slice(0, 5)));

/** Radicais próprios de cada item: sem os que aparecem em 40% dos itens ou mais (o assunto de todos). */
function radicaisProprios(itens: ItemDeHistoria[]): Map<string, Set<string>> {
  const conta = new Map<string, number>();
  const porItem = itens.map((i) => ({ i, r: radicais(i.texto) }));
  for (const { r } of porItem) for (const w of r) conta.set(w, (conta.get(w) ?? 0) + 1);
  const limite = Math.max(2, Math.ceil(itens.length * 0.4));
  return new Map(porItem.map(({ i, r }) => [i.id, new Set([...r].filter((w) => (conta.get(w) ?? 0) < limite))]));
}

// Na pauta real da Método Claro, 2 palavras em comum e metade do item acusavam 5 repetições falsas (palavras do negócio,
// como "cliente", "produto" e "comprar", bastavam); 4 palavras e 60% do item acham só a história recontada de verdade.
const MIN_EM_COMUM = 4;
const MIN_PARTE = 0.6;

/** As histórias (chaves) que um texto conta, pela memória. */
export function historiasDoTexto(texto: string, itens: ItemDeHistoria[], proprios = radicaisProprios(itens)): Set<string> {
  const r = radicais(texto);
  const out = new Set<string>();
  for (const i of itens) {
    const p = proprios.get(i.id);
    if (!p || p.size < 2) continue;
    let comum = 0;
    for (const w of p) if (r.has(w)) comum++;
    if (comum >= Math.min(MIN_EM_COMUM, p.size) && comum / p.size >= MIN_PARTE) out.add(i.historia ?? i.id);
  }
  return out;
}

const textoDoRoteiro = (r: RoteiroVideo) => {
  const partes: string[] = [];
  trocarNoRoteiro(r, (t) => (partes.push(t), t));
  return partes.join(" ");
};

/** Roteiro que fala de vaga (a vaga é só no post de vaga do LinkedIn). */
export function roteiroDeVaga(r: RoteiroVideo): boolean {
  return /\b(vagas?|contrat(ar|ando|o|amos|acao)|candidat\w*|processo seletivo|entrar (no|pro|para o) (meu |nosso )?time|trabalhar (com a gente|comigo|no meu time))\b/.test(semAcento(textoDoRoteiro(r)));
}

export interface RepeticoesDoLote {
  /** Post (id) que reconta uma história de um post anterior: a história e o número do post que a contou antes. */
  posts: Map<string, { historia: string; antes: number }>;
  /** Roteiros (índices) que recontam a história de um post ou de um roteiro anterior. */
  roteiros: Set<number>;
}

/** Quem reconta uma história já contada na pauta: posts na ordem, depois roteiros. */
export function repeticoesDoLote(posts: PostGerado[], roteiros: RoteiroVideo[] = [], itens: ItemDeHistoria[] = []): RepeticoesDoLote {
  const proprios = radicaisProprios(itens);
  const chaveDe = new Map(itens.map((i) => [i.id, i.historia ?? i.id]));
  const dono = new Map<string, number>();
  const out: RepeticoesDoLote = { posts: new Map(), roteiros: new Set() };
  posts.forEach((p, i) => {
    const doTexto = historiasDoTexto(textosVisiveisDoPost(p).map((x) => x.texto).join(" "), itens, proprios);
    const declaradas = (p.memoria_usada ?? []).map((id) => chaveDe.get(id)).filter((x): x is string => !!x);
    for (const h of new Set([...doTexto, ...declaradas])) {
      const antes = dono.get(h);
      if (antes !== undefined && antes !== i) out.posts.set(p.id, { historia: h, antes });
      else dono.set(h, i);
    }
  });
  const doRoteiro = new Set<string>();
  roteiros.forEach((r, i) => {
    const hs = historiasDoTexto(textoDoRoteiro(r), itens, proprios);
    if ([...hs].some((h) => dono.has(h) || doRoteiro.has(h))) out.roteiros.add(i);
    for (const h of hs) doRoteiro.add(h);
  });
  return out;
}

/**
 * Pauta de verificação da R13: as histórias que a pauta já conta (pelo texto dos posts e roteiros e pela memoria_usada)
 * e os itens da memória livres, para o pedido do roteiro refeito (antes ele só levava os ganchos e recontava a mesma
 * história duas vezes). `usadas`: o texto de um item por história.
 */
export function historiasDaPauta(posts: PostGerado[], roteiros: RoteiroVideo[], itens: ItemDeHistoria[]): { usadas: string[]; livres: ItemDeHistoria[] } {
  const proprios = radicaisProprios(itens);
  const chave = (i: ItemDeHistoria) => i.historia ?? i.id;
  const porId = new Map(itens.map((i) => [i.id, i]));
  const contadas = new Set<string>();
  for (const p of posts) {
    for (const h of historiasDoTexto(textosVisiveisDoPost(p).map((x) => x.texto).join(" "), itens, proprios)) contadas.add(h);
    for (const id of p.memoria_usada ?? []) if (porId.has(id)) contadas.add(chave(porId.get(id)!));
  }
  for (const r of roteiros) for (const h of historiasDoTexto(textoDoRoteiro(r), itens, proprios)) contadas.add(h);
  const usadas = new Map<string, string>();
  for (const i of itens) if (contadas.has(chave(i)) && !usadas.has(chave(i))) usadas.set(chave(i), i.texto);
  return { usadas: [...usadas.values()], livres: itens.filter((i) => !contadas.has(chave(i))) };
}

export const AVISO_ROTEIRO_REPETIDO = "Este roteiro reconta uma história que já está em outro post da pauta. Troque por outro fato antes de gravar.";

/**
 * Roteiros sem vaga e sem história repetida: saem os que falam de vaga ou recontam uma história da pauta, desde que
 * sobre ao menos um roteiro; o que não puder sair vai para revisão.
 */
export function roteirosLimpos(posts: PostGerado[], roteiros: RoteiroVideo[] | undefined, itens: ItemDeHistoria[]): { roteiros: RoteiroVideo[] | undefined; removidos: number } {
  if (!roteiros?.length) return { roteiros, removidos: 0 };
  const rep = repeticoesDoLote(posts, roteiros, itens);
  const ruins = new Set(roteiros.map((r, i) => (roteiroDeVaga(r) || rep.roteiros.has(i) ? i : -1)).filter((i) => i >= 0));
  if (!ruins.size) return { roteiros, removidos: 0 };
  const bons = roteiros.filter((_, i) => !ruins.has(i));
  if (bons.length) return { roteiros: bons, removidos: ruins.size };
  return {
    roteiros: roteiros.map((r) => ({ ...r, precisa_revisao: [...new Set([...(r.precisa_revisao ?? []), AVISO_ROTEIRO_REPETIDO])] })),
    removidos: 0,
  };
}

export const AVISO_POST_REPETIDO = "Este post conta a mesma história de outro post da pauta. Troque por outro fato antes de publicar.";

/** Última guarda dos posts: o que ainda recontar uma história da pauta vai para revisão. */
export function postsRepetidosParaRevisao(posts: PostGerado[], itens: ItemDeHistoria[]): { posts: PostGerado[]; marcados: number } {
  const rep = repeticoesDoLote(posts, [], itens).posts;
  if (!rep.size) return { posts, marcados: 0 };
  return {
    posts: posts.map((p) => (rep.has(p.id) ? { ...p, precisa_revisao: [...new Set([...(p.precisa_revisao ?? []), AVISO_POST_REPETIDO])] } : p)),
    marcados: rep.size,
  };
}
