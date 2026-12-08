// Rodada 17, Frente C (Lente): o rosto do founder nos posts. Regra única e pura, usada pelo engine (que decide na hora
// de gerar o lote e grava a escolha no post), pelo plano de imagens (que só aplica) e pela rota (que só confere).
// Desenho: docs/rodada-17/desenho-rosto-no-post.md. Decisões do Bruno (06/10): docs/rodada-17/decisoes-rosto-bruno.md.
//
//  - Capa do carrossel (capa-gancho) com o rosto de quem conta, só em opinião, tutorial e post sem tipo. Caso, prova e
//    bastidor ficam como sempre foram (a foto real do founder ali já entra pelo plano do viral).
//  - Foto real antes da de IA aprovada; a de IA só com consentimento ativo e nunca em gancho de prova ou resultado.
//    Saúde e conselho de classe seguem a regra de todos os nichos (pergunta 4).
//  - No Automático, no máximo 2 de cada 3 capas do lote levam o rosto (pergunta 8). Em "Eu" a pessoa pediu para aparecer.
//  - A última lâmina (a chamada final) leva uma foto cheia diferente da capa do mesmo post (pergunta 2).
//  - Sem foto que sirva, o post sai com a cena sem rosto e um pedido de foto (pergunta 9): nunca pessoa inventada no lugar.
import type { QuemAparece } from "@/lib/motor/contrato";
import { midiaParaCapaAutomatica, pessoasDaMidia, type MidiaGuardada } from "@/lib/midias/contrato";
import { resolucaoBasta } from "@/lib/render/medidas-imagem";
import { fotoDeIAPodeIr, PROVA_NO_TEXTO } from "./uso";

/** Quadro da capa cheia em 4:5 (o do carrossel de sempre). */
export const QUADRO_4_5 = { w: 1080, h: 1350 };
/** Quadro de cada proporção do DNA do viral (render/planta.ts). */
export function quadroDoPost(proporcao?: string | null): { w: number; h: number } {
  return proporcao === "9:16" ? { w: 1080, h: 1920 } : proporcao === "1:1" ? { w: 1080, h: 1080 } : QUADRO_4_5;
}

/**
 * Altura mínima da caixa do rosto, em fração da foto, para ele se ler no celular. Valor inicial: no acervo de founders
 * do Ocre, 24 de 27 capas com rosto são rosto perto ou meio-corpo, e o rosto pequeno rende 0,4 da mediana do perfil
 * contra 1,1 do legível.
 */
export const ROSTO_MIN_ALTURA = 0.15;

/**
 * Chave de desligar: ROSTO_NA_CAPA=0 desliga e =1 liga, sem deploy de código. Sem a variável, vale o padrão abaixo: LIGADO, por
 * decisão do Bruno (07/10), mesmo com a banca cega de 06/10 contra o rosto (3 de 4 em viral, 1 de 4 em humano, 0 de 4 em
 * marca; docs/rodada-17/desenho-rosto-no-post.md, seção 9). Ele decidiu sabendo do resultado e pediu foto ultrarrealista.
 */
export const ROSTO_NA_CAPA_PADRAO = true;
export function rostoNaCapaLigado(env: Record<string, string | undefined> = process.env): boolean {
  const v = (env.ROSTO_NA_CAPA ?? "").trim();
  return v === "0" ? false : v === "1" ? true : ROSTO_NA_CAPA_PADRAO;
}

/** De cada 3 posts do lote, o terceiro fica com a cena na capa (no Automático). */
const FREIO_A_CADA = 3;

export interface PostParaRosto {
  template: string;
  /** O template com que o post foi salvo (o founder pode ter trocado na tela). */
  template_salvo?: string;
  trilho?: "founder" | "empresa";
  /** Presente quando o motor pôs o founder como quem fala (trilho founder ou primeira pessoa do singular). */
  autor?: unknown;
  tipo_pauta?: string;
  formato_motor?: string;
  gancho?: string;
  slides?: readonly { titulo?: string; texto?: string }[];
}

export type MotivoSemRosto = "template" | "preferencia" | "nao_e_o_founder" | "prova" | "freio";

export interface Regra {
  entra: boolean;
  /** Só foto real: o texto da capa fala de resultado, prova, cliente ou depoimento. */
  soReal: boolean;
  motivo?: MotivoSemRosto;
}

/**
 * Caso, prova, bastidor e antes e depois contam um fato real: nenhum rosto novo (a IA já não entra ali, rosto/uso.ts). Olha
 * também o template com que o post foi salvo, que o founder pode ter trocado na tela.
 */
export const postDeProvaParaRosto = (post: Pick<PostParaRosto, "template" | "template_salvo" | "formato_motor" | "tipo_pauta">): boolean =>
  !fotoDeIAPodeIr(post) || (post.template_salvo !== undefined && !fotoDeIAPodeIr({ template: post.template_salvo }));

/**
 * O rosto de quem conta entra na capa deste post? `posicao` é a do post no lote (0 é o primeiro). Ordem das travas: o que
 * não é carrossel, a preferência, quem conta, a prova e, por último, o freio de variedade. O freio devolve `soReal` certo
 * porque a última lâmina ainda pode levar a foto.
 */
export function regraDoRosto(post: PostParaRosto, pref: QuemAparece | undefined, posicao: number): Regra {
  const sem = (motivo: MotivoSemRosto): Regra => ({ entra: false, soReal: false, motivo });
  if (post.template !== "capa-gancho") return sem("template");
  const p = pref ?? "automatico";
  if (p === "pessoas" || p === "objetos") return sem("preferencia");
  if (p !== "eu" && post.trilho !== "founder" && !post.autor) return sem("nao_e_o_founder");
  if (postDeProvaParaRosto(post)) return sem("prova");
  const textoDaCapa = [post.gancho, post.slides?.[0]?.titulo, post.slides?.[0]?.texto].filter(Boolean).join(" ");
  const soReal = PROVA_NO_TEXTO.test(textoDaCapa);
  if (p !== "eu" && posicao % FREIO_A_CADA === FREIO_A_CADA - 1) return { entra: false, soReal, motivo: "freio" };
  return { entra: true, soReal };
}

/** O que a escolha da foto precisa de cada mídia. */
export interface FotoDoRosto {
  id: string;
  gerada_ia: boolean;
  usada_em: number;
  qualidade: number;
  /** Onde o rosto termina na foto (topo + altura da caixa, de 0 a 1): o título da chamada final ocupa a metade de baixo. */
  fundo: number;
  /** Expressão lida na foto (a análise), quando há. */
  expressao?: "sorriso" | "neutra" | "outra";
  /** Ângulo do rosto lido na foto (a análise), quando há. */
  angulo?: "frente" | "tres_quartos" | "perfil";
  /** Rosto perto (retrato) ou no meio do quadro (meio corpo): a pose de uma foto é o ângulo mais o plano. */
  plano: "perto" | "meio";
}

/** Rosto que ocupa pelo menos esta fração da altura da foto é plano de retrato; menos que isso, meio corpo. */
export const PLANO_PERTO_MIN = 0.35;

/**
 * Texto que pergunta ou duvida pede um rosto sem sorriso aberto (banca cega do rosto: "o sorriso largo contradiz o texto de
 * dúvida"). Sinal estrutural, sem palavra de nicho: tem interrogação. Sem ela, a ordem da fila de sempre.
 */
export const pedeSemSorriso = (...textos: (string | undefined)[]): boolean => textos.some((t) => !!t && t.includes("?"));

/** A chamada final prefere o rosto que termina até aqui: depois disso o título cobre o queixo e a boca. */
const FECHO_ROSTO_FUNDO_MAX = 0.5;

/** O que o pool precisa de cada mídia: a do servidor (MidiaGuardada) e a do cliente (Midia) servem. */
export type MidiaParaRosto = Pick<MidiaGuardada, "id" | "origem" | "status" | "analise" | "marcacao" | "largura" | "altura" | "usada_em">;

export interface PoolDoRosto {
  /** Fotos "Sou eu" de verdade que servem de capa. */
  reais: FotoDoRosto[];
  /** Fotos criadas com IA e aprovadas (só com o consentimento ativo). */
  ia: FotoDoRosto[];
  /** Fotos do founder que seriam boas mas não servem de capa cheia (resolução ou rosto pequeno). */
  pequenas: number;
}

/**
 * As fotos que servem de capa: dele (marcada "Sou eu" ou criada a partir dela), usável, com rosto visível e legível, fora
 * de lazer e viagem, sem marca de outra empresa, e grande o bastante para a foto cheia no quadro do post. Cada grupo vai
 * da menos usada para a mais usada, depois a de mais qualidade.
 */
export function poolDoRosto(midias: readonly MidiaParaRosto[], op: { consentimentoIA: boolean; quadro?: { w: number; h: number } }): PoolDoRosto {
  const quadro = op.quadro ?? QUADRO_4_5;
  const reais: FotoDoRosto[] = [];
  const ia: FotoDoRosto[] = [];
  let pequenas = 0;
  for (const m of midias) {
    if (pessoasDaMidia(m) !== "founder") continue;
    const criada = m.origem === "gerada_ia";
    if (criada && !op.consentimentoIA) continue;
    if (!midiaParaCapaAutomatica(m) || !m.analise?.rosto || m.analise.cena === "pessoal") continue;
    if (!resolucaoBasta({ w: m.largura, h: m.altura }, quadro) || m.analise.rosto.h < ROSTO_MIN_ALTURA) {
      pequenas++;
      continue;
    }
    (criada ? ia : reais).push({ id: m.id, gerada_ia: criada, usada_em: m.usada_em, qualidade: m.analise.qualidade, fundo: m.analise.rosto.y + m.analise.rosto.h, plano: m.analise.rosto.h >= PLANO_PERTO_MIN ? "perto" : "meio", ...(m.analise.expressao ? { expressao: m.analise.expressao } : {}), ...(m.analise.angulo ? { angulo: m.analise.angulo } : {}) });
  }
  const ordem = (a: FotoDoRosto, b: FotoDoRosto) => a.usada_em - b.usada_em || b.qualidade - a.qualidade || a.id.localeCompare(b.id);
  return { reais: reais.sort(ordem), ia: ia.sort(ordem), pequenas };
}

/** As fotos de um post, na ordem de preferência: as reais e, se o post deixa, as de IA aprovadas depois. */
const sequenciaDoPost = (pool: PoolDoRosto, soReal: boolean): FotoDoRosto[] => (soReal ? pool.reais : [...pool.reais, ...pool.ia]);

/** O que o lote já mostrou, para não repetir foto: uma contagem para as capas e outra para as chamadas finais. */
export interface EstadoDoLote {
  usos: Map<string, number>;
  usosFecho: Map<string, number>;
  /** A foto de cada capa do lote, pela posição do post: o rodízio compara com as capas vizinhas na grade. */
  capas?: Map<number, FotoDoRosto>;
}
export const novoEstadoDoLote = (): EstadoDoLote => ({ usos: new Map(), usosFecho: new Map() });

/** De duas fotos que mudam igual o que o feed mostra, a real vem antes da de IA. */
const PESO_DA_IA = 1;

/** Uma capa vizinha na grade do perfil e o peso do incômodo de repetir o que ela mostra. */
interface Vizinha {
  foto: FotoDoRosto;
  peso: number;
}

/** Quanto a foto repete a expressão e a pose das vizinhas (o que não foi lido na análise nunca conta como repetição). */
function repeticao(f: FotoDoRosto, vizinhas: readonly Vizinha[]): number {
  return vizinhas.reduce((soma, { foto: v, peso }) => {
    const mesmaExpressao = !!f.expressao && f.expressao === v.expressao;
    const mesmaPose = !!f.angulo && !!v.angulo && f.angulo === v.angulo && f.plano === v.plano;
    return soma + peso * (Number(mesmaExpressao) + Number(mesmaPose));
  }, 0);
}

/**
 * A foto da capa: a que menos apareceu no lote (a primeira da fila se todas foram); entre as igualmente livres, a que não
 * repete a expressão nem a pose das capas vizinhas; a de IA pesa um pouco contra (a real vem antes, salvo repetição). Texto
 * de pergunta ainda pede a que não sorri aberto. Nunca a de `excluir`. Na dúvida, a ordem da fila.
 */
function escolher(sequencia: readonly FotoDoRosto[], usos: ReadonlyMap<string, number>, excluir?: string, evitarSorriso = false, vizinhas: readonly Vizinha[] = []): FotoDoRosto | undefined {
  const livres = sequencia.filter((f) => f.id !== excluir);
  if (!livres.length) return undefined;
  const menos = Math.min(...livres.map((f) => usos.get(f.id) ?? 0));
  const empatadas = livres.filter((f) => (usos.get(f.id) ?? 0) === menos);
  // Texto de pergunta: entre as igualmente livres, a que não sorri; só a que sorri, usa mesmo assim.
  const candidatas = (evitarSorriso && empatadas.some((f) => f.expressao !== "sorriso")) ? empatadas.filter((f) => f.expressao !== "sorriso") : empatadas;
  const custo = (f: FotoDoRosto) => repeticao(f, vizinhas) + (f.gerada_ia ? PESO_DA_IA : 0);
  const melhor = Math.min(...candidatas.map(custo));
  return candidatas.find((f) => custo(f) === melhor);
}

/**
 * A foto da chamada final: sai do FIM da fila (a IA aprovada e, depois, as reais), para ficar longe das capas, que saem do
 * começo, e com o rosto na metade de cima da foto (o título fica embaixo). Entre as candidatas, a que menos apareceu no lote (a chamada final pesa dobrado, a capa uma vez). Nunca a de
 * `excluir` (a capa do mesmo post).
 */
function escolherFecho(sequencia: readonly FotoDoRosto[], estado: EstadoDoLote, excluir?: string, evitarSorriso = false, capa?: FotoDoRosto): FotoDoRosto | undefined {
  const todas = [...sequencia].reverse().filter((f) => f.id !== excluir);
  if (!todas.length) return undefined;
  // O título da chamada final fica embaixo: com rosto de plano fechado ele cobriria a boca; só entra um se não houver outro.
  const abertas = todas.filter((f) => f.fundo <= FECHO_ROSTO_FUNDO_MAX);
  const doFim = abertas.length ? abertas : todas;
  const pontos = (f: FotoDoRosto) => 2 * (estado.usosFecho.get(f.id) ?? 0) + (estado.usos.get(f.id) ?? 0);
  const menos = Math.min(...doFim.map(pontos));
  const empatadas = doFim.filter((f) => pontos(f) === menos);
  const candidatas = evitarSorriso && empatadas.some((f) => f.expressao !== "sorriso") ? empatadas.filter((f) => f.expressao !== "sorriso") : empatadas;
  // A chamada final do post não repete a expressão nem a pose da capa dele (a mesma pessoa, duas lâminas, outra cara).
  const vizinhas = capa ? [{ foto: capa, peso: 1 }] : [];
  const melhor = Math.min(...candidatas.map((f) => repeticao(f, vizinhas)));
  return candidatas.find((f) => repeticao(f, vizinhas) === melhor);
}

/**
 * As capas já escolhidas perto desta na grade do perfil, que tem 3 colunas: a ao lado (um post antes ou depois) pesa mais;
 * a duas casas na mesma linha e a da linha de cima ou de baixo (três posts) pesam menos. Pela posição do post, não pela ordem
 * em que as prévias chegam.
 */
const PESO_DA_VIZINHA: ReadonlyMap<number, number> = new Map([[1, 2], [2, 1], [3, 1]]);
function vizinhasDaCapa(estado: EstadoDoLote, posicao: number): Vizinha[] {
  return [...PESO_DA_VIZINHA].flatMap(([distancia, peso]) =>
    [posicao - distancia, posicao + distancia].flatMap((p) => {
      const foto = estado.capas?.get(p);
      return foto ? [{ foto, peso }] : [];
    }),
  );
}

export interface AtribuicaoRosto {
  /** A foto da capa (id da biblioteca). */
  capa?: string;
  /** A foto cheia da chamada final, diferente da capa. */
  fecho?: string;
  /** Por que não há foto: a conta não tem nenhuma que sirva, ou as que tem são pequenas demais para a capa. */
  pedido?: "sem_foto" | "foto_pequena";
  regra: Regra;
}

/**
 * Atribui as fotos de um post do lote. Vai gravada no post (`rosto_midia_id`, `rosto_fecho_midia_id`, `pedido_rosto`) e
 * a rota só confere. `estado` é do lote (o engine guarda um por análise): sem repetir foto na capa enquanto houver outra,
 * a IA aprovada antes de repetir uma real (pergunta 3). `total` é o número de lâminas do post (a chamada final só existe
 * com mais de uma); `semCapa` e `excluirDoFecho`: o post já tem a foto do assunto (midia_id) na capa.
 */
export function atribuirRosto(post: PostParaRosto, posicao: number, pref: QuemAparece | undefined, pool: PoolDoRosto, estado: EstadoDoLote, op: { total: number; semCapa?: boolean; excluirDoFecho?: string }): AtribuicaoRosto {
  const regra = regraDoRosto(post, pref, posicao);
  if (!regra.entra && regra.motivo !== "freio") return { regra };
  const sequencia = sequenciaDoPost(pool, regra.soReal);
  if (!sequencia.length) return { pedido: pool.pequenas > 0 ? "foto_pequena" : "sem_foto", regra };
  // Com a foto do assunto na capa (midia_id), a capa não gasta rosto; a chamada final ainda pode levar.
  const textoDaCapa = pedeSemSorriso(post.gancho, post.slides?.[0]?.titulo, post.slides?.[0]?.texto);
  const ultima = post.slides?.[post.slides.length - 1];
  const capa = regra.entra && !op.semCapa ? escolher(sequencia, estado.usos, undefined, textoDaCapa, vizinhasDaCapa(estado, posicao)) : undefined;
  if (capa) {
    estado.usos.set(capa.id, (estado.usos.get(capa.id) ?? 0) + 1);
    (estado.capas ??= new Map()).set(posicao, capa);
  }
  const fecho = op.total > 1 ? escolherFecho(sequencia, estado, capa?.id ?? op.excluirDoFecho, pedeSemSorriso(ultima?.titulo, ultima?.texto), capa) : undefined;
  if (fecho) estado.usosFecho.set(fecho.id, (estado.usosFecho.get(fecho.id) ?? 0) + 1);
  return { ...(capa ? { capa: capa.id } : {}), ...(fecho ? { fecho: fecho.id } : {}), regra };
}

/**
 * "Trocar foto": a próxima foto da sequência que nenhum outro post do lote mostra; com todas em uso, a menos usada.
 * Nunca a atual. null quando não há outra.
 */
export function proximoRosto(pool: PoolDoRosto, soReal: boolean, usadosNoLote: readonly string[], atual?: string, op: { evitarSorriso?: boolean } = {}): FotoDoRosto | null {
  const sequencia = sequenciaDoPost(pool, soReal);
  const depois = atual ? sequencia.findIndex((f) => f.id === atual) + 1 : 0;
  // Começa logo depois da atual e dá a volta, para o botão andar pela lista em vez de oscilar entre duas.
  const ordenada = [...sequencia.slice(depois), ...sequencia.slice(0, depois)].filter((f) => f.id !== atual);
  if (!ordenada.length) return null;
  const usos = new Map<string, number>();
  for (const id of usadosNoLote) usos.set(id, (usos.get(id) ?? 0) + 1);
  // As fotos que os outros posts mostram não têm posição aqui (só o id): todas pesam igual, o rodízio só evita repetir o que elas mostram.
  const vizinhas = usadosNoLote.flatMap((id) => {
    const foto = sequencia.find((f) => f.id === id);
    return foto ? [{ foto, peso: 1 }] : [];
  });
  return escolher(ordenada, usos, undefined, op.evitarSorriso, vizinhas) ?? null;
}

/**
 * "Trocar foto" do cartão, só com o que o cliente tem (a biblioteca lida por listarMidias e o consentimento): a próxima foto
 * da sequência do post que nenhum outro post do lote mostra. O freio não barra a troca (a pessoa escolheu o rosto naquele
 * post) e o gancho de prova segue só real. null quando não há outra foto que sirva.
 */
export function trocarRosto(op: {
  post: PostParaRosto;
  posicao: number;
  pref: QuemAparece | undefined;
  midias: readonly MidiaParaRosto[];
  consentimentoIA: boolean;
  usadosNoLote: readonly string[];
  atual?: string;
  quadro?: { w: number; h: number };
}): { id: string; gerada_ia: boolean } | null {
  const regra = regraDoRosto(op.post, op.pref, op.posicao);
  const pool = poolDoRosto(op.midias, { consentimentoIA: op.consentimentoIA, quadro: op.quadro });
  const f = proximoRosto(pool, regra.soReal || regra.motivo === "prova", op.usadosNoLote, op.atual, {
    evitarSorriso: pedeSemSorriso(op.post.gancho, op.post.slides?.[0]?.titulo, op.post.slides?.[0]?.texto),
  });
  return f ? { id: f.id, gerada_ia: f.gerada_ia } : null;
}

/** A foto que o plano de imagens põe na lâmina: "midia:<id>" da biblioteca, com a marca de IA quando é criada por IA. */
export interface FotoNoPlano {
  src: string;
  gerada_ia?: true;
}

/** O rosto de quem conta, já conferido: o que o plano de imagens aplica. `semRosto`: a capa sai com a cena sem rosto. */
export interface RostoDoPost {
  capa?: FotoNoPlano;
  fecho?: FotoNoPlano;
  semRosto?: boolean;
}

/**
 * A rota de imagem confere o que o engine gravou no post (rosto_midia_id, rosto_fecho_midia_id, pedido_rosto) antes de
 * aplicar: a foto tem de estar no pool da conta (do founder, serve de capa, consentimento ativo se for de IA) e as travas
 * da regra têm de passar, com o mais estrito entre o post salvo e o pedido. Id forjado, de outra conta ou fora do pool é
 * ignorado: o pior que sobra é uma foto da própria biblioteca da conta. O freio é decisão do engine (posição 0 aqui).
 * `null` é a pessoa que tirou o rosto do post; o pedido de foto também deixa a capa sem rosto, nunca com pessoa inventada.
 */
export function conferirRostoDoPost(
  post: PostParaRosto & { rosto_midia_id?: string | null; rosto_fecho_midia_id?: string; pedido_rosto?: string },
  op: { pref: QuemAparece | undefined; midias: readonly MidiaParaRosto[]; consentimentoIA: boolean; quadro?: { w: number; h: number }; ligado?: boolean },
): RostoDoPost {
  if (!(op.ligado ?? rostoNaCapaLigado())) return {};
  const regra = regraDoRosto(post, op.pref, 0);
  if (!regra.entra) return {};
  if (post.rosto_midia_id === null) return { semRosto: true };
  const pool = poolDoRosto(op.midias, { consentimentoIA: op.consentimentoIA, quadro: op.quadro });
  const achar = (id?: string | null): FotoNoPlano | undefined => {
    if (!id) return undefined;
    const f = pool.reais.find((x) => x.id === id) ?? (regra.soReal ? undefined : pool.ia.find((x) => x.id === id));
    return f ? { src: `midia:${f.id}`, ...(f.gerada_ia ? { gerada_ia: true as const } : {}) } : undefined;
  };
  const capa = achar(post.rosto_midia_id);
  const fecho = post.rosto_fecho_midia_id !== post.rosto_midia_id ? achar(post.rosto_fecho_midia_id) : undefined;
  if (capa || fecho) return { ...(capa ? { capa } : {}), ...(fecho ? { fecho } : {}) };
  return post.pedido_rosto ? { semRosto: true } : {};
}

// ---------- a arte ----------

type Posicao = "topo" | "centro" | "base" | "esquerda" | "direita";
/** A faixa do texto (em cima ou embaixo) ocupa até esta fração da altura da foto. */
const ZONA_DO_TEXTO = 0.38;

/**
 * Onde o texto da capa fica para não cobrir o rosto (no acervo de founders do Ocre, 0 de 18 capas com texto o cobrem; 13
 * põem o texto abaixo). `rosto` é a caixa da análise, em fração da foto. Embaixo, se o rosto termina acima da faixa de
 * baixo; senão em cima, se começa abaixo da faixa de cima; o texto ao lado só fica quando o rosto está do outro lado.
 * Rosto que ocupa quase tudo não tem faixa livre: fica a base. Sem rosto, a posição que veio.
 */
export function posicaoLivreDoRosto(rosto: { x: number; y: number; w: number; h: number } | null | undefined, atual: Posicao): Posicao {
  if (!rosto) return atual;
  const cx = rosto.x + rosto.w / 2;
  const cy = rosto.y + rosto.h / 2;
  const baseLivre = rosto.y + rosto.h <= 1 - ZONA_DO_TEXTO;
  const topoLivre = rosto.y >= ZONA_DO_TEXTO;
  const porAltura = (): Posicao => (baseLivre ? "base" : topoLivre ? "topo" : cy <= 0.5 ? "base" : "topo");
  switch (atual) {
    case "base":
      return baseLivre ? "base" : topoLivre ? "topo" : "base";
    case "topo":
      return topoLivre ? "topo" : "base";
    case "centro":
      return porAltura();
    case "esquerda":
      return cx >= 0.5 ? atual : porAltura();
    case "direita":
      return cx <= 0.5 ? atual : porAltura();
  }
}

/**
 * A última lâmina do carrossel é a chamada final com a foto cheia do rosto de quem conta: a foto da lâmina é a que o
 * engine atribuiu a ela (`rosto_fecho_midia_id`). Qualquer outra imagem ali (cena gerada) segue o desenho de sempre.
 */
export function fechoComRosto(post: { slides: readonly unknown[]; rosto_fecho_midia_id?: string; fotos_laminas?: Record<string | number, string> }, i: number): boolean {
  const n = post.slides.length;
  if (n < 2 || i !== n - 1 || !post.rosto_fecho_midia_id) return false;
  const fotos = post.fotos_laminas as Record<string, string> | undefined;
  return (fotos?.[i] ?? fotos?.[String(i)]) === `midia:${post.rosto_fecho_midia_id}`;
}
