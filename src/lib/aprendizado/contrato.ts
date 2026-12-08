// Decisões com motivo e aprendizado (Fase 3): tipos e schemas das tabelas decisoes_posts, regras_aprendidas e
// lotes_gerados (migração 202609290002). Mesmos limites da migração: mudou aqui, mude lá.
import type { EstiloVisual } from "@/lib/imagem/estilo";
import { z } from "zod";
import { PERFIS_MEMORIA, type PerfilMemoria } from "@/lib/memoria/contrato";
import type { PostGerado, Rede } from "@/lib/types";
import { CODIGOS_MOTIVO, DECISOES, type DecisaoPost, type Motivo } from "./motivos";

export const LIMITE_MOTIVO_LIVRE = 300;
export const LIMITE_REGRA = 200;
/** Teto do post e da edição em JSON (o check da migração é 40 mil bytes). */
export const LIMITE_POST_JSON = 40_000;

/** Regras com esta quantidade de evidências ou mais entram no CONTEXTO do motor. */
export const MIN_EVIDENCIAS_MOTOR = 3;
/** A partir de quantos aprovados o motor recebe exemplos. */
export const MIN_APROVADOS_EXEMPLOS = 5;
/** Quantos aprovados parecidos entram como exemplo. */
export const MAX_EXEMPLOS = 4;
/** Recusa por "já falei disso" vale por estas semanas. */
export const SEMANAS_TEMA_EVITADO = 6;
/** Fração dos lotes com conta que saem sem regras, exemplos e memória. */
export const FRACAO_CONTROLE = 0.1;
/** O sorteio do controle só começa depois de tantos lotes com alguma decisão: antes, o founder vê tudo. */
export const MIN_LOTES_DECIDIDOS_CONTROLE = 5;
/** Período padrão das métricas. */
export const PERIODO_METRICAS_DIAS = 28;

const textoCurto = (n: number) => z.string().max(n);
const slideSchema = z.object({ titulo: textoCurto(400).default(""), texto: textoCurto(2000).default("") });
const legendasSchema = z.object({
  instagram: textoCurto(5000).optional(),
  linkedin: textoCurto(5000).optional(),
  x: textoCurto(5000).optional(),
  facebook: textoCurto(5000).optional(),
}).strip();

/** Lado de uma edição: só os campos que mudaram, com as mesmas chaves no antes e no depois. */
export const ladoEdicaoSchema = z.object({
  gancho: textoCurto(1000).optional(),
  slides: z.array(slideSchema).max(12).optional(),
  legendas: legendasSchema.optional(),
}).strip();
export type LadoEdicao = z.infer<typeof ladoEdicaoSchema>;

/** Post como a tela manda (PostGerado): só o que o servidor usa é conferido; o resto vai como veio. */
export const postDaTelaSchema = z.object({
  id: z.string().max(80).optional(),
  gancho: textoCurto(1000).default(""),
  slides: z.array(slideSchema).max(12).default([]),
  legendas: legendasSchema.default({}),
  formato: z.string().max(40).optional(),
  rede_principal: z.string().max(20).optional(),
  trilho: z.enum(PERFIS_MEMORIA).optional(),
}).passthrough();

/** Corpo de POST /api/conta/decisoes (contrato da nota "Plano da Fase 3"). */
export const entradaDecisaoSchema = z.object({
  tipo: z.literal("post").optional(),
  analise_id: z.string().trim().min(1).max(80),
  post_id: z.string().trim().min(1).max(80),
  perfil: z.enum(PERFIS_MEMORIA).optional(),
  decisao: z.enum(DECISOES),
  motivos: z.array(z.enum(CODIGOS_MOTIVO as [Motivo, ...Motivo[]])).max(8).optional(),
  motivo_livre: z.string().trim().max(2000).transform((s) => s.slice(0, LIMITE_MOTIVO_LIVRE)).optional(),
  // O post vem como a tela tem (PostGerado). Só o que o aprendizado usa é conferido; o resto vai como veio.
  post: postDaTelaSchema,
  edicao: z.object({ antes: ladoEdicaoSchema, depois: ladoEdicaoSchema }).optional(),
}).strict()
  .refine((d) => JSON.stringify(d.post).length <= LIMITE_POST_JSON, { message: "Post grande demais.", path: ["post"] })
  .refine((d) => !d.edicao || JSON.stringify(d.edicao).length <= LIMITE_POST_JSON, { message: "Edição grande demais.", path: ["edicao"] });
export type EntradaDecisao = z.infer<typeof entradaDecisaoSchema>;
export type PostDaDecisao = EntradaDecisao["post"];

const cenaSchema = z.object({ fala: textoCurto(600).default(""), tela: textoCurto(300).optional() });

/** Lado da edição de um roteiro: só os campos que mudaram, com as mesmas chaves no antes e no depois. */
export const ladoEdicaoRoteiroSchema = z.object({
  titulo: textoCurto(300).optional(),
  gancho: textoCurto(600).optional(),
  cenas: z.array(cenaSchema).max(10).optional(),
  chamada_final: textoCurto(600).optional(),
  legenda: textoCurto(5000).optional(),
  dica_gravacao: textoCurto(600).optional(),
}).strip();
export type LadoEdicaoRoteiro = z.infer<typeof ladoEdicaoRoteiroSchema>;

/** Roteiro como a tela manda (RoteiroVideo): só o que o servidor usa é conferido; o resto vai como veio. */
export const roteiroDaTelaSchema = z.object({
  id: z.string().max(80).optional(),
  titulo: textoCurto(300).default(""),
  gancho: textoCurto(600).default(""),
  cenas: z.array(cenaSchema).max(10).default([]),
  chamada_final: textoCurto(600).default(""),
  legenda: textoCurto(5000).default(""),
  dica_gravacao: textoCurto(600).optional(),
  rede: z.string().max(20).optional(),
}).passthrough();
export type RoteiroDaDecisao = z.infer<typeof roteiroDaTelaSchema>;

/** Decisão sobre um roteiro de vídeo (mesma rota, com tipo "roteiro"). */
export const entradaDecisaoRoteiroSchema = z.object({
  tipo: z.literal("roteiro"),
  analise_id: z.string().trim().min(1).max(80),
  roteiro_id: z.string().trim().min(1).max(80),
  perfil: z.enum(PERFIS_MEMORIA).optional(),
  decisao: z.enum(DECISOES),
  motivos: z.array(z.enum(CODIGOS_MOTIVO as [Motivo, ...Motivo[]])).max(8).optional(),
  motivo_livre: z.string().trim().max(2000).transform((s) => s.slice(0, LIMITE_MOTIVO_LIVRE)).optional(),
  roteiro: roteiroDaTelaSchema,
  edicao: z.object({ antes: ladoEdicaoRoteiroSchema, depois: ladoEdicaoRoteiroSchema }).optional(),
}).strict()
  .refine((d) => JSON.stringify(d.roteiro).length <= LIMITE_POST_JSON, { message: "Roteiro grande demais.", path: ["roteiro"] })
  .refine((d) => !d.edicao || JSON.stringify(d.edicao).length <= LIMITE_POST_JSON, { message: "Edição grande demais.", path: ["edicao"] });
export type EntradaDecisaoRoteiro = z.infer<typeof entradaDecisaoRoteiroSchema>;

/** Corpo de POST /api/conta/decisoes: post (sem tipo, como sempre) ou roteiro (tipo "roteiro"). */
export const corpoDecisaoSchema = z.union([entradaDecisaoRoteiroSchema, entradaDecisaoSchema]);
export type CorpoDecisao = z.infer<typeof corpoDecisaoSchema>;

/** Decisão pronta para gravar: perfil resolvido, motivos sem repetir, motivo livre só com texto. */
export type DecisaoParaGravar = {
  analise_id: string;
  /** Id do post ou do roteiro. */
  post_id: string;
  perfil: PerfilMemoria;
  decisao: DecisaoPost;
  motivos: Motivo[];
  motivo_livre: string | null;
} & (
  | { tipo: "post"; post: PostDaDecisao; edicao: { antes: LadoEdicao; depois: LadoEdicao } | null }
  | { tipo: "roteiro"; post: RoteiroDaDecisao; edicao: { antes: LadoEdicaoRoteiro; depois: LadoEdicaoRoteiro } | null }
);

/** Regra como a tela recebe (GET /api/conta/regras). */
export interface RegraAprendida {
  id: string;
  perfil: PerfilMemoria;
  regra: string;
  evidencias: number;
  ativa: boolean;
  atualizado_em: string;
  /** Decisões que deram evidência (para contar só as da marca da pauta). */
  origem_ids?: string[];
}

export const regraLinhaSchema = z.object({
  id: z.uuid(),
  workspace_id: z.uuid(),
  perfil: z.enum(PERFIS_MEMORIA),
  regra: z.string(),
  evidencias: z.number().int().nonnegative(),
  peso: z.number().nonnegative().optional(),
  ativa: z.boolean(),
  atualizado_em: z.string(),
  origem_ids: z.array(z.string()).optional().catch(undefined),
});

/** Aprovado que a busca devolve para o few-shot. */
export interface AprovadoBuscado {
  id: string;
  perfil: PerfilMemoria;
  post: Record<string, unknown>;
  edicao: { antes?: LadoEdicao; depois?: LadoEdicao } | null;
  similaridade: number | null;
}

/** Exemplo de post aprovado no CONTEXTO do motor: estilo, nunca para copiar. */
export interface ExemploAprovado {
  perfil: PerfilMemoria;
  formato: string;
  gancho: string;
  slides: { titulo: string; texto: string }[];
  legenda: string;
}

/** O que o motor recebe do aprendizado de um workspace. */
export interface AprendizadoMotor {
  regras: { perfil: PerfilMemoria; regra: string }[];
  exemplos: ExemploAprovado[];
  temas_a_evitar: string[];
  /** Ganchos das últimas pautas da conta: a pauta nova não repete nem parafraseia. Fora da assinatura do cache. */
  ganchos_recentes?: string[];
  /** Itens da memória que os posts das 2 últimas pautas usaram: a história só volta com ângulo novo declarado. */
  memoria_recente?: string[];
  /** Duas primeiras palavras (sem acento) dos ganchos das 2 últimas pautas: a abertura não se repete. */
  aberturas_recentes?: string[];
  /**
   * Rodada 16 (consertos da v2, uma história de cada vez): as outras histórias que ficaram fora dos posts recentes, para
   * o estrategista da pauta nova contar como post próprio. Fora da assinatura do cache.
   */
  historias_guardadas?: string[];
  /**
   * Rodada 10: a variedade da marca nos últimos 15 posts. Tipos de pauta (o mais novo primeiro), assuntos que já saíram
   * 2 vezes e fórmulas bloqueadas (usadas pela marca ou por outra marca nesta semana; só os ids, nunca o texto de outra
   * conta). Fora da assinatura do cache.
   */
  historico_marca?: HistoricoMarca;
  /**
   * "Chegou algo" ligados a posts (últimos 180 dias), com o peso do tipo: o sinal mais forte do aprendizado. Fora do
   * grupo de controle. Entram na assinatura.
   */
  sinais_posts?: { post_id: string; peso: number }[];
  /** Hash curto das decisões e regras: entra na chave do cache. */
  assinatura: string;
}

/** Rodada 10: o que o motor usa do histórico da marca. */
export interface HistoricoMarca {
  tipos_recentes: string[];
  /** Rodada 15B: arquétipos dos posts recentes da marca, o mais novo primeiro (rotação sem repetir). */
  arquetipos_recentes?: string[];
  /** Rodada 15B: estilos visuais dos posts recentes da marca, o mais novo primeiro (tipografia no máximo 1 em 3). */
  estilos_recentes?: EstiloVisual[];
  assuntos_esgotados: string[];
  formulas_bloqueadas: string[];
  /** Rodada 13: ids dos virais de origem dos últimos posts da marca (o lote novo evita repetir). Só quando houver. */
  virais_recentes?: string[];
  /** Rodada 19 (ALTERNANCIA=1): formas aprovadas dos posts recentes, o mais novo primeiro (a forma nova evita as recentes). */
  formas_recentes?: string[];
  /** Rodada 19 (ALTERNANCIA=1): fontes da ideia dos posts recentes, o mais novo primeiro (o rodízio segue dali). */
  fontes_recentes?: string[];
  /** Rodada 19 (ALTERNANCIA=1): itens das fontes dos posts recentes (id de post do perfil, link de notícia). */
  refs_recentes?: string[];
  /** Rodada 19 (ALTERNANCIA=1): os últimos posts da marca resumidos (assunto, forma, fonte, gancho) para o estrategista; `aprovado`: o founder aceitou (o público viu). */
  posts_recentes?: { gancho: string; assunto?: string; forma?: string; fonte_ideia?: string; arquetipo?: string; aprovado?: boolean }[];
  /** Rodada 19 (ALTERNANCIA=1): ids das regras do repertório que os últimos posts receberam (a regra que acabou de sair descansa). */
  regras_recentes?: string[];
}

/** Um post recente da marca, como o repositório lê das análises (Rodada 10). */
export interface PostRecente {
  gancho: string;
  assunto?: string;
  tipo_pauta?: string;
  /** Rodada 15B: o arquétipo do post (história, número, erro comum, confronto). */
  arquetipo?: string;
  /** Rodada 15B: o estilo visual do post (foto real, foto realista da IA ou tipografia). */
  estilo_visual?: EstiloVisual;
  /** Gancho, slides e legenda da rede do post, para contar as fórmulas. */
  texto: string;
  /** Rodada 13: o id do viral de origem do post, quando houver. */
  viral_origem_id?: string;
  /** Rodada 16 (consertos da v2): a outra história que ficou fora do post. */
  outra_historia?: string;
  /** Rodada 19: a forma aprovada que o post seguiu (id de formas-aprovadas.json). */
  forma?: string;
  /** Rodada 19: de onde veio a ideia do post (vivencia, post_que_rendeu, noticia, crenca_contraria, viral_radar) e o item dela. */
  fonte_ideia?: string;
  fonte_ref?: string;
  /** Rodada 19 (decisão do Bruno): o founder aprovou ou editou o post (o público viu). Só preenchido com ALTERNANCIA=1. */
  aprovado?: boolean;
  /** Rodada 19: ids das regras do repertório que este post recebeu. */
  regras_usadas?: string[];
}

export const APRENDIZADO_VAZIO: AprendizadoMotor = { regras: [], exemplos: [], temas_a_evitar: [], assinatura: "" };

/** Métricas de GET /api/conta/metricas. Taxas de 0 a 1. */
import type { DesempenhoPrincipio } from "./principios";

export interface MetricasAprendizado {
  aprovados_de_primeira: number;
  total_decididos: number;
  taxa_edicao: number;
  regeneracoes_medias: number;
  periodo_dias: number;
  /** O número principal do painel (Rodada 5), em todas as pautas do período: aprovados sem nenhuma edição. */
  sem_edicao?: SemEdicao;
  /** O mesmo número só desta pauta (com ?analise_id=), na base dos posts dela ("2 de 8 aprovados"). */
  sem_edicao_pauta?: SemEdicao;
  /**
   * Rodada 9: aprovação e desempenho por princípio do cânone (posts e roteiros com principio_aplicado), só os
   * princípios com 4 decisões ou mais no período. Vazio enquanto não houver.
   */
  por_principio?: DesempenhoPrincipio[];
}

/** Aprovados sem edição: taxa no período, uma linha por semana (segunda-feira, horário de Brasília) e a frase da tela. */
export interface SemEdicao {
  /** O recorte, dito na frase: "todas" (todas as suas pautas no período) ou "pauta" (só esta pauta). */
  escopo?: "todas" | "pauta";
  /** Só no escopo "todas": o período em dias. */
  periodo_dias?: number;
  /** Só no escopo "pauta": quantos posts a pauta tem (a base de "2 de 8 aprovados"). */
  total_posts?: number;
  /** 0 a 1: aprovados sem edição sobre a base (os posts da pauta; em "todas", os posts decididos). */
  taxa: number;
  aprovados_sem_edicao: number;
  /** Na mesma base: aprovados (com ou sem edição), recusados e decididos (avaliados). */
  aprovados?: number;
  recusados?: number;
  total_decididos: number;
  semanas: { semana: string; taxa: number; aprovados_sem_edicao: number; total: number }[];
  /** Só no escopo "todas": aprovação por formato no mesmo recorte (aprovados com ou sem edição sobre avaliados). */
  por_formato?: { formato: string; aprovados: number; avaliados: number; taxa: number }[];
  frase: string;
}

/** Linha mínima de uma decisão para as métricas. */
export interface LinhaDecisaoMetrica {
  analise_id: string;
  decisao: DecisaoPost;
  primeira_decisao: DecisaoPost;
  editado: boolean;
  controle: boolean;
  /** Quando a decisão foi tomada (para a série por semana). */
  criado_em?: string;
  /** Formato do post decidido (carrossel, lista...), para a aprovação por formato no mesmo recorte. */
  formato?: string;
}

export interface LinhaLoteMetrica {
  analise_id: string;
  controle: boolean;
  criado_em: string;
}

/** Perfil da decisão: o que a tela mandou, senão o trilho do post, senão founder. */
export function perfilDaDecisao(e: Pick<EntradaDecisao, "perfil" | "post">): PerfilMemoria {
  return e.perfil ?? e.post.trilho ?? "founder";
}

/** Post como ficou depois da edição (o depois por cima do gerado). */
export function postFinal(post: Pick<PostGerado, "gancho" | "slides"> & { legendas?: Partial<Record<Rede, string>> }, depois?: LadoEdicao | null) {
  return {
    gancho: depois?.gancho ?? post.gancho ?? "",
    slides: depois?.slides ?? post.slides ?? [],
    legendas: { ...(post.legendas ?? {}), ...(depois?.legendas ?? {}) } as Partial<Record<Rede, string>>,
  };
}
