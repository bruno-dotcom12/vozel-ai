// Rodada 19 (Forja, Onda 1): a alternância. Decisão do Bruno (07/10): "alternar os posts para conseguir o máximo de
// atenção possível de todos". A análise de erro da R18 achou que a cara de IA que ele joga fora é sobretudo repetição
// entre posts, e que o estrategista não via o que a marca já publicou. Aqui ficam as peças em código:
//  - a FONTE DA IDEIA de cada vaga (vivência do founder, post do perfil que rendeu, notícia do momento, crença contrária,
//    viral do radar), em rodízio dentro do lote e entre lotes, sem repetir a dos últimos posts da marca;
//  - o resumo do histórico da marca e dos posts do perfil que mais renderam, que o estrategista passa a ver.
// Tudo atrás de ALTERNANCIA=1: sem a chave, nada daqui entra no pedido nem na pauta. Funções puras; regra geral, nunca
// caso, nicho ou frase fixos. Fonte sem material (sem notícia, sem viral) cai na próxima do rodízio e a vaga registra.
import type { AcervoDaConta, ContaAnalisada } from "@/lib/acervo/no-motor";
import type { HistoricoMarca, PostRecente } from "@/lib/aprendizado/contrato";
import type { ViraisDoLote } from "@/lib/radar/origem";
import type { ContextoMotor } from "./contexto";
import { notasR19Ligada } from "./notas-r19";
import { trocar } from "./notas-r19-texto";

/** A chave que liga a alternância (padrão desligada: o motor fica como era). */
export const alternanciaLigada = (env: Record<string, string | undefined> = process.env) => env.ALTERNANCIA === "1";

/** De onde vem a ideia do post, na ordem do ciclo. */
export const FONTES_DA_IDEIA = ["vivencia", "post_que_rendeu", "noticia", "crenca_contraria", "viral_radar"] as const;
export type FonteDaIdeia = (typeof FONTES_DA_IDEIA)[number];

export const ehFonteDaIdeia = (t: unknown): t is FonteDaIdeia => (FONTES_DA_IDEIA as readonly unknown[]).includes(t);

/** O que cada fonte quer dizer, no pedido do estrategista (princípio, nunca o caso de uma marca). */
export const DESCRICAO_FONTE: Record<FonteDaIdeia, string> = {
  vivencia: "vivência do founder: o assunto nasce de algo que ele viveu, contou ou respondeu (os itens da memória e a história dele)",
  post_que_rendeu: "post do perfil que rendeu: o assunto continua, vira de lado ou aprofunda um post da própria conta que ficou acima da média, com um ângulo que o post anterior não tinha",
  noticia: "notícia do momento: o assunto nasce de um fato recente e público da lista de notícias, dito com o link, pelo ângulo que importa ao leitor desta marca",
  crenca_contraria: "crença contrária: o assunto nasce do que o founder pensa diferente do que o nicho repete (o campo de crença contrária dele)",
  viral_radar: "viral do radar: o assunto nasce do que fez um viral do próprio nicho funcionar, traduzido para o que esta marca vende",
};

/** Rodada 19, Onda 5B (NOTAS_R19=1): o founder conta o que viveu na voz dele, para o post não misturar a voz dele com a de um personagem. */
const VIVENCIA_PELO_PAPEL = "; o founder conta o que viveu em primeira pessoa, do começo ao fim, sem trocar de voz nem de nome no meio";

/** O que a fonte quer dizer: com a chave, a vivência acrescenta o papel de quem viveu. Sem a chave, o texto de sempre. */
export const descricaoDaFonte = (fonte: FonteDaIdeia, liga: boolean = notasR19Ligada()): string =>
  liga && fonte === "vivencia" ? `${DESCRICAO_FONTE.vivencia}${VIVENCIA_PELO_PAPEL}` : DESCRICAO_FONTE[fonte];

/** O complemento do sistema do estrategista para a alternância, com a descrição das fontes que valem hoje. */
export const sistemaDaAlternancia = (liga: boolean = notasR19Ligada()): string =>
  liga ? trocar(SISTEMA_ALTERNANCIA, DESCRICAO_FONTE.vivencia, descricaoDaFonte("vivencia", true)) : SISTEMA_ALTERNANCIA;

/** Uma notícia como a pesquisa a entrega (a Prisma enche a lista na Onda 2). */
export interface Noticia {
  titulo: string;
  resumo: string;
  url: string;
  data: string;
}

/** Um post do próprio perfil que ficou acima da média dele (lido do que a coleta já gravou; nunca da Meta). */
export interface PostQueRendeu {
  id: string;
  usuario: string;
  assunto: string;
  gancho: string;
  multiplo: number | null;
  formato: string;
  por_que: string;
}

/** O que cada fonte tem hoje para dar à pauta. */
export interface MaterialDasFontes {
  vivencia: boolean;
  post_que_rendeu: PostQueRendeu[];
  noticia: Noticia[];
  crenca_contraria: boolean;
  viral_radar: boolean;
}

/** A fonte de uma vaga: o tipo, o item (id do post do perfil, link da notícia) e, se pulou fonte sem material, de onde caiu. */
export interface FonteDaVaga {
  tipo: FonteDaIdeia;
  ref?: string;
  caiu_de?: FonteDaIdeia[];
  /** O estrategista trocou a fonte do rodízio (só com justificativa). */
  trocada?: { de: FonteDaIdeia; porque: string };
}

/** O que a pauta e o estrategista leem do histórico da marca, com a chave ligada. */
export interface HistoricoDaAlternancia {
  /** Fontes dos posts recentes da marca, o mais novo primeiro. */
  fontes_recentes: string[];
  /** Itens (id de post do perfil, link de notícia) das fontes dos posts recentes, o mais novo primeiro. */
  refs_recentes?: string[];
  /** Formas aprovadas dos posts recentes da marca, o mais novo primeiro. */
  formas_recentes: string[];
  /** Os posts do perfil que mais renderam (do acervo da conta). */
  posts_que_renderam: PostQueRendeu[];
}

const corte = (t: string, n: number) => (t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t);
const limpo = (t: string | null | undefined) => (t ?? "").replace(/\s+/g, " ").trim();

/** O que o perfil provou: os posts acima da média da conta da empresa e da do founder, do mais forte ao mais fraco. */
export function postsQueRenderam(acervo: Pick<AcervoDaConta, "conta" | "founder"> | null | undefined, max = 4): PostQueRendeu[] {
  const da = (c: ContaAnalisada | null | undefined): PostQueRendeu[] =>
    !c || !Array.isArray(c.acima_da_media)
      ? []
      : c.acima_da_media
          .map((p, i) => ({ id: `conta:${c.usuario}:${i + 1}`, usuario: c.usuario, assunto: limpo(p.assunto), gancho: limpo(p.gancho), multiplo: p.multiplo ?? null, formato: p.formato, por_que: limpo(p.por_que) }))
          .filter((p) => (p.multiplo ?? 0) >= 1 && p.assunto);
  return [...da(acervo?.conta), ...da(acervo?.founder)].sort((a, b) => (b.multiplo ?? 0) - (a.multiplo ?? 0)).slice(0, max);
}

/** O material de cada fonte, do que o motor já tem (contexto, virais do lote e posts do perfil). */
export function materialDasFontes(
  ctx: Pick<ContextoMotor, "memoria_founder" | "conhecimento_founder" | "noticias">,
  virais: Pick<ViraisDoLote, "posts"> | null | undefined,
  queRenderam: readonly PostQueRendeu[],
): MaterialDasFontes {
  const k = ctx.conhecimento_founder as { historia?: string | null; crenca_contraria?: string | null } | undefined;
  return {
    vivencia: !!ctx.memoria_founder?.length || !!k?.historia?.trim(),
    post_que_rendeu: [...queRenderam],
    noticia: (ctx.noticias ?? []).filter((n) => n.titulo?.trim() && n.url?.trim()),
    crenca_contraria: !!k?.crenca_contraria?.trim(),
    viral_radar: !!virais?.posts?.length,
  };
}

const temMaterial = (m: MaterialDasFontes, t: FonteDaIdeia): boolean =>
  t === "post_que_rendeu" ? m.post_que_rendeu.length > 0 : t === "noticia" ? m.noticia.length > 0 : !!m[t];

/** Os itens que a fonte oferece (id do post, link da notícia); as outras fontes não têm item. */
export const refsDa = (m: MaterialDasFontes, t: FonteDaIdeia): string[] => (t === "post_que_rendeu" ? m.post_que_rendeu.map((p) => p.id) : t === "noticia" ? m.noticia.map((n) => n.url) : []);

// ---------- A prevenção no escritor (Rodada 19, Onda 2b) ----------

/**
 * O corte do texto de um item da memória que chega ao escritor: 400 caracteres como sempre; com ALTERNANCIA=1, o limite do tipo (700 para
 * história e caso de cliente, 400 para o resto), o que o juiz da fidelidade lê. O escritor sem o detalhe real inventa o detalhe.
 */
export function corteDaMemoria(largo: boolean, tipo?: string): number {
  return largo && (tipo === "historia" || tipo === "cliente") ? 700 : 400;
}

/**
 * A prevenção por princípio (R18, "O que o escritor recebe"): o modelo desobedece a regra de não inventar fala de cliente, em geral com o
 * pensamento entre aspas. A forma entra na regra. Uma linha só, no pedido de cada post, só com ALTERNANCIA=1.
 */
export const LINHA_DA_PREVENCAO =
  "- fala e pensamento de pessoa (nomeada ou genérica, como o gestor, a cliente, o paciente) são fatos como qualquer outro: o que vai entre aspas, falado ou pensado, só entra se estiver escrito igual nas fontes. Escrever \"pensa fulano\" ou contar a fala no presente não a torna hipotética. Sem fala literal nas fontes, conte o fato sem aspas ou diga o que se sente em termos gerais.";

/** Rodada 19, Onda 5B (NOTAS_R19=1): sentimento ou pensamento de outra pessoa só entra se as fontes trazem; não manda mais "dizer o que se sente em termos gerais". */
export const linhaDaPrevencao = (liga: boolean = notasR19Ligada()): string =>
  liga
    ? trocar(LINHA_DA_PREVENCAO, "Sem fala literal nas fontes, conte o fato sem aspas ou diga o que se sente em termos gerais.", "Sem fala literal nas fontes, conte o fato sem aspas; o que outra pessoa pensou ou sentiu só entra se as fontes trazem, nunca por dedução.")
    : LINHA_DA_PREVENCAO;

/** Idade fictícia de quem a marca nunca usou (maior que qualquer posição do histórico). */
const NUNCA = 1_000_000;

/**
 * A fonte da ideia de cada vaga. A ordem de preferência não olha o material: primeiro as que o lote ainda não usou, depois
 * a que a marca usa há mais tempo (nunca usada antes), depois a posição no ciclo depois da última usada. A escolhida é a
 * primeira com material; as puladas entram em `caiu_de`. A fonte que o estrategista trocou (`preferidas`) vale quando tem
 * material e o lote ainda não a usou. Acabando as fontes com material, o ciclo recomeça. `refsRecentes`: o item de cada
 * fonte (post do perfil, notícia) que a marca usou por último, para o próximo lote pegar outro.
 */
export function fontesDoLote(
  n: number,
  material: MaterialDasFontes,
  recentes: readonly string[] = [],
  preferidas: readonly (FonteDaIdeia | undefined)[] = [],
  refsRecentes: readonly string[] = [],
): (FonteDaVaga | undefined)[] {
  const disponiveis = FONTES_DA_IDEIA.filter((t) => temMaterial(material, t));
  const posicao = (t: FonteDaIdeia) => {
    const k = recentes.indexOf(t);
    return k < 0 ? NUNCA : k;
  };
  const ultimo = FONTES_DA_IDEIA.indexOf(recentes[0] as FonteDaIdeia);
  const noCiclo = (t: FonteDaIdeia) => (FONTES_DA_IDEIA.indexOf(t) - ultimo - 1 + FONTES_DA_IDEIA.length * 2) % FONTES_DA_IDEIA.length;
  let usadasNoLote = new Set<FonteDaIdeia>();
  const refsUsadas = new Map<FonteDaIdeia, string[]>();
  const refDaVez = (t: FonteDaIdeia) => {
    const todas = refsDa(material, t);
    if (!todas.length) return undefined;
    const doLote = refsUsadas.get(t) ?? [];
    // O item que o lote ainda não usou e a marca também não usou por último; senão o que o lote não usou; senão o primeiro.
    const ref = todas.find((r) => !doLote.includes(r) && !refsRecentes.includes(r)) ?? todas.find((r) => !doLote.includes(r)) ?? todas[0];
    refsUsadas.set(t, [...doLote, ref]);
    return ref;
  };
  return Array.from({ length: Math.max(0, n) }, (_, i) => {
    if (!disponiveis.length) return undefined;
    if (disponiveis.every((t) => usadasNoLote.has(t))) usadasNoLote = new Set();
    const pref = preferidas[i];
    if (pref && temMaterial(material, pref) && !usadasNoLote.has(pref)) {
      usadasNoLote.add(pref);
      const ref = refDaVez(pref);
      return { tipo: pref, ...(ref ? { ref } : {}) };
    }
    const ideal = [...FONTES_DA_IDEIA].sort((a, b) => Number(usadasNoLote.has(a)) - Number(usadasNoLote.has(b)) || posicao(b) - posicao(a) || noCiclo(a) - noCiclo(b));
    const escolhida = ideal.find((t) => temMaterial(material, t))!;
    const puladas = ideal.slice(0, ideal.indexOf(escolhida));
    usadasNoLote.add(escolhida);
    const ref = refDaVez(escolhida);
    return { tipo: escolhida, ...(ref ? { ref } : {}), ...(puladas.length ? { caiu_de: puladas } : {}) };
  });
}

/**
 * O que o histórico da marca entrega à alternância, dos posts recentes (o mais novo primeiro): as formas e as fontes
 * (com o item da fonte) e o resumo dos últimos posts. Campo sem dado nenhum nem aparece.
 */
export function historicoDaAlternancia(posts: readonly PostRecente[]): Pick<HistoricoMarca, "formas_recentes" | "fontes_recentes" | "refs_recentes" | "posts_recentes" | "regras_recentes"> {
  const formas = posts.map((p) => p.forma).filter((x): x is string => !!x);
  const fontes = posts.map((p) => p.fonte_ideia).filter((x): x is string => !!x);
  const refs = posts.map((p) => p.fonte_ref).filter((x): x is string => !!x);
  const resumo = posts.slice(0, POSTS_NO_HISTORICO_DO_ESTRATEGISTA).map((p) => ({
    gancho: p.gancho,
    ...(p.assunto ? { assunto: p.assunto } : {}),
    ...(p.forma ? { forma: p.forma } : {}),
    ...(p.fonte_ideia ? { fonte_ideia: p.fonte_ideia } : {}),
    ...(p.arquetipo ? { arquetipo: p.arquetipo } : {}),
    ...(p.aprovado ? { aprovado: true } : {}),
  }));
  const regras = [...new Set(posts.slice(0, POSTS_QUE_DESCANSAM).flatMap((p) => p.regras_usadas ?? []))];
  return {
    ...(formas.length ? { formas_recentes: formas } : {}),
    ...(fontes.length ? { fontes_recentes: fontes } : {}),
    ...(refs.length ? { refs_recentes: refs } : {}),
    ...(resumo.length ? { posts_recentes: resumo } : {}),
    ...(regras.length ? { regras_recentes: regras } : {}),
  };
}

// ---------- O que o estrategista vê ----------

/** Um post recente da marca, resumido para o estrategista (assunto, forma, gancho, fonte da ideia). */
export interface ResumoDoPost {
  assunto?: string;
  gancho: string;
  forma?: string;
  fonte_ideia?: string;
  arquetipo?: string;
  /** Rodada 19 (decisão do Bruno): o founder aprovou ou editou este post (o público viu). */
  aprovado?: boolean;
}

/** Quantos posts recentes da marca o estrategista vê. */
export const POSTS_NO_HISTORICO_DO_ESTRATEGISTA = 8;
/** Rodada 19, Onda 2: a regra do repertório que algum destes últimos posts recebeu descansa (entra em uma vaga só, se houver outra). */
export const POSTS_QUE_DESCANSAM = 3;

/** A linha do post que rendeu para o estrategista (o id serve de referência em "fonte_da_ideia"). */
export const linhaDoPostQueRendeu = (p: PostQueRendeu): string =>
  `- ${p.id} [${p.multiplo === null ? "?" : String(Math.round(p.multiplo * 10) / 10).replace(".", ",")}x a média da conta, ${p.formato}] ${corte(p.assunto, 100)}; gancho "${corte(p.gancho, 140)}"${p.por_que ? `; por que: ${corte(p.por_que, 120)}` : ""}`;

/** A linha de uma notícia para o estrategista (o link é o id e a fonte do fato). */
export const linhaDaNoticia = (n: Noticia): string => `- ${n.url} (${n.data || "sem data"}): ${corte(limpo(n.titulo), 140)}; ${corte(limpo(n.resumo), 240)}`;

/** O material da fonte de uma vaga, em uma ou duas linhas, para o pedido do estrategista. */
export function materialDaVaga(f: FonteDaVaga, m: MaterialDasFontes): string {
  if (f.tipo === "post_que_rendeu") {
    const p = m.post_que_rendeu.find((x) => x.id === f.ref);
    return p ? `${p.id}: ${corte(p.assunto, 100)}; gancho "${corte(p.gancho, 120)}"` : "";
  }
  if (f.tipo === "noticia") {
    const nt = m.noticia.find((x) => x.url === f.ref);
    return nt ? `${nt.url} (${nt.data || "sem data"}): ${corte(limpo(nt.titulo), 140)}` : "";
  }
  return "";
}

/** O bloco do histórico da marca: o que já saiu, para cada vaga dizer o que traz de novo. */
export function blocoDoHistoricoDaMarca(posts: readonly ResumoDoPost[], queRenderam: readonly PostQueRendeu[], noticias: readonly Noticia[]): string[] {
  return [
    ...(posts.length
      ? [
          "# O que a marca já publicou nas últimas pautas (todos contam para não repetir, pois o founder viu todos; os marcados [o público viu] foram aprovados; do mais novo para o mais antigo; cada vaga diz o que traz de novo em relação a isto)",
          ...posts.slice(0, POSTS_NO_HISTORICO_DO_ESTRATEGISTA).map((p) =>
            `- ${p.aprovado ? "[o público viu] " : ""}${[p.assunto ? `assunto: ${corte(p.assunto, 80)}` : "", p.forma ? `forma: ${p.forma}` : "", p.arquetipo ? `arquétipo: ${p.arquetipo}` : "", p.fonte_ideia ? `fonte da ideia: ${p.fonte_ideia}` : "", `gancho: "${corte(limpo(p.gancho), 120)}"`].filter(Boolean).join("; ")}`),
          "",
        ]
      : []),
    ...(queRenderam.length ? ["# Posts do perfil que mais renderam (id para a fonte \"post_que_rendeu\"; o assunto volta só com ângulo novo)", ...queRenderam.map(linhaDoPostQueRendeu), ""] : []),
    ...(noticias.length ? ["# Notícias do momento (id para a fonte \"noticia\"; o fato vai com o link, nunca sem ele)", ...noticias.map(linhaDaNoticia), ""] : []),
  ];
}

/** O complemento do sistema do estrategista com a chave ligada (princípio geral, nenhum caso fixo). */
export const SISTEMA_ALTERNANCIA = `Alternância (Rodada 19): o perfil só cresce se cada post dá um motivo novo para olhar. Por isso:
A. O pedido traz "O que a marca já publicou". Antes de decidir cada vaga, confira o histórico: assunto, forma, arquétipo, gancho e fonte da ideia dos últimos posts. A vaga não repete o assunto, a forma nem a abertura de um post recente. Em "traz_de_novo", uma frase curta diz o que esta vaga mostra que o histórico ainda não mostrou.
B. Cada vaga vem com a "fonte da ideia" decidida pelo rodízio da marca. As fontes são: ${FONTES_DA_IDEIA.map((t) => `${t} (${DESCRICAO_FONTE[t]})`).join("; ")}. O assunto da vaga nasce da fonte dela e continua sustentado só pelos fatos do contexto: nada de dado, nome ou fala que não esteja neles. Notícia leva sempre o link. Post do perfil que rendeu volta com ângulo novo, nunca com o mesmo gancho.
C. Você pode trocar a fonte de uma vaga só se a dela não rende um bom post para esta marca; troque por uma fonte que tenha material e que nenhuma outra vaga do lote use, e diga o motivo em "trocou_porque". Sem motivo, vale a do rodízio.
D. Quando a vaga traz "viral que a pauta reservou para esta vaga", esse viral já foi casado com o assunto dela. Você só o larga (para outro viral, para um post de concorrente ou para nenhum) dizendo o motivo em "forma.largou_porque", numa frase curta que o founder entenda; sem motivo, o código mantém o viral reservado, mesmo que você ponha outro id ou deixe a forma vazia. O motivo vai para o post.
No JSON de cada vaga, acrescente: "fonte_da_ideia": {"tipo": "", "ref": "", "trocou_porque": ""} (o tipo da fonte, o id do post do perfil ou o link da notícia quando houver, e o motivo só se trocou), "traz_de_novo": "" e, dentro de "forma", "largou_porque": "" (só quando larga o viral reservado).`;
