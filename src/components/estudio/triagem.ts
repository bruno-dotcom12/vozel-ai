import { postEditado, type Personalizacao } from "@/lib/client/artes";
import { roteiroEditado, type EdicaoRoteiro } from "@/lib/client/ajuste";
import type { RoteiroVideo } from "@/lib/motor/contrato";
import { itensDeRevisao, pecaPronta, type ContextoRevisao } from "@/lib/motor/revisao";
import type { Analise, PostGerado } from "@/lib/types";
import { contextoDaCapa } from "./fotos-fora-contexto";
import { separarRevisao } from "./RevisaoNiveis";

const LACUNA = /\[PREENCHER:\s*([^\]]*)\]/g;
const PEDE_PARA_COMPLETAR = /\b(complete|completar|preencher|preencha)\b/i;

/** Uma peça da pauta (post ou vídeo) com o que ainda pede ao founder antes de aprovar. */
export interface PecaTriada {
  tipo: "post" | "video";
  id: string;
  /** "Post 2", "Vídeo 1": o mesmo número dos cartões. */
  nome: string;
  /** Os [PREENCHER] que sobraram no texto da vez (já com a edição do founder), em português: "como se candidatar". */
  lacunas: string[];
  /** O que bloqueia além do dado faltando (trecho que a guarda tirou, número sem fonte). */
  pontos: string[];
  /** O que dá para melhorar: aparece, mas não segura a peça. */
  sugestoes: string[];
  /** Nada bloqueia: dá para aprovar sem abrir (as sugestões são opcionais). */
  pronta: boolean;
}

function lacunasDe(textos: (string | undefined)[]): string[] {
  const out: string[] = [];
  for (const t of textos) for (const m of (t ?? "").matchAll(LACUNA)) out.push(m[1].trim() || "um dado seu");
  return [...new Set(out)];
}

/**
 * Pronta pelo contrato do motor: pecaPronta (nenhum item "bloqueia"; recalcula com o texto editado, e [PREENCHER] em
 * texto visível sempre bloqueia). A tela não repete a regra: só separa o que mostrar.
 */
function triar(tipo: PecaTriada["tipo"], id: string, nome: string, peca: PostGerado | RoteiroVideo, lacunas: string[], ctx?: ContextoRevisao): PecaTriada {
  const { bloqueia, sugestoes } = separarRevisao(itensDeRevisao(peca, ctx));
  const pronta = pecaPronta(peca, ctx);
  // Com o dado apontado ("Falta um dado: ..."), o pedido genérico de completar repetiria o mesmo ponto na linha.
  const pontos = pronta ? [] : bloqueia.filter((x) => !(lacunas.length && PEDE_PARA_COMPLETAR.test(x)));
  return { tipo, id, nome, lacunas, pontos, sugestoes, pronta };
}

/**
 * Post com a edição do founder aplicada. `fotosFora`: as fotos que não combinam com o negócio (com a conta); a capa
 * com uma delas bloqueia, e trocar a foto solta na hora.
 */
export function triarPost(post: PostGerado, indice: number, pers?: Personalizacao, fotosFora: ReadonlySet<string> | null = null): PecaTriada {
  const p = postEditado(post, pers);
  const lacunas = lacunasDe([p.gancho, ...p.slides.flatMap((s) => [s.titulo, s.texto]), ...Object.values(p.legendas ?? {})]);
  return triar("post", post.id, `Post ${indice + 1}`, p, lacunas, contextoDaCapa(fotosFora, pers));
}

/** Roteiro com a edição do founder aplicada. */
export function triarRoteiro(r: RoteiroVideo, indice: number, edicao?: EdicaoRoteiro | null): PecaTriada {
  const atual = roteiroEditado(r, edicao);
  const lacunas = lacunasDe([atual.gancho, atual.gancho_tela, ...atual.cenas.flatMap((c) => [c.fala, c.tela]), atual.chamada_final]);
  return triar("video", r.id, `Vídeo ${indice + 1}`, atual, lacunas);
}

export interface Triagem {
  prontas: PecaTriada[];
  pedemAlgo: PecaTriada[];
  /** Das que pedem algo, as que têm um dado faltando ([PREENCHER]). */
  comLacuna: PecaTriada[];
}

/**
 * Separa as peças ainda sem decisão em prontas (nada bloqueia) e as que pedem algo do founder, para a aprovação em
 * lote dizer o que entra às cegas. `pendente` diz se a peça ainda não foi decidida.
 */
export function triarPauta(
  analise: Pick<Analise, "posts" | "roteiros">,
  {
    pers = {},
    roteirosEditados = {},
    postPendente = () => true,
    videoPendente = () => true,
    fotosFora = null,
  }: {
    pers?: Record<string, Personalizacao>;
    fotosFora?: ReadonlySet<string> | null;
    roteirosEditados?: Record<string, EdicaoRoteiro | null>;
    postPendente?: (id: string) => boolean;
    videoPendente?: (id: string) => boolean;
  } = {},
): Triagem {
  const pecas = [
    ...analise.posts.map((p, i) => (postPendente(p.id) ? triarPost(p, i, pers[p.id], fotosFora) : null)),
    ...(analise.roteiros ?? []).map((r, i) => (videoPendente(r.id) ? triarRoteiro(r, i, roteirosEditados[r.id]) : null)),
  ].filter((x): x is PecaTriada => !!x);
  const pedemAlgo = pecas.filter((x) => !x.pronta);
  return { prontas: pecas.filter((x) => x.pronta), pedemAlgo, comLacuna: pedemAlgo.filter((x) => x.lacunas.length > 0) };
}

/** "Post 2", "Post 2 e Vídeo 1", "Post 2, Post 4 e Vídeo 1". */
export function listaDeNomes(pecas: Pick<PecaTriada, "nome">[]): string {
  const n = pecas.map((x) => x.nome);
  return n.length <= 1 ? (n[0] ?? "") : `${n.slice(0, -1).join(", ")} e ${n[n.length - 1]}`;
}

/**
 * A frase do "Aprovar a semana": quantas estão prontas, quantas pedem algo e qual tem dado faltando.
 * "3 estão prontas. 5 pedem algo seu, e o Post 2 tem um dado faltando (como se candidatar)."
 */
export function fraseDaTriagem(t: Triagem): string {
  const p = t.prontas.length;
  const a = t.pedemAlgo.length;
  const prontas = p === 0 ? "Nenhuma está pronta." : p === 1 ? "1 está pronta." : `${p} estão prontas.`;
  if (!a) return p === 1 ? "A peça está pronta." : `As ${p} estão prontas.`;
  const pedem = `${a} ${a === 1 ? "pede" : "pedem"} algo seu`;
  if (!t.comLacuna.length) return `${prontas} ${pedem}.`;
  const lac = t.comLacuna;
  const qual =
    lac.length === 1
      ? `, e o ${lac[0].nome} tem um dado faltando (${lac[0].lacunas.join(", ")})`
      : `, e ${listaDeNomes(lac.map((x) => ({ nome: `o ${x.nome}` })))} têm dados faltando`;
  return `${prontas} ${pedem}${qual}.`;
}
