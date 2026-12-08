import { motivoModeloNaoDuravel } from "./modelos-duraveis";
// Contrato do radar do nicho (Rodada 6): de onde vêm os virais (FonteRadar), o filtro único que a rota, o motor e o
// admin usam (FiltroRadar), a linha que toda consulta devolve (ViralRadar) e o que as telas recebem (ViralParecido).
// Sem dependência de servidor: as telas podem importar. As listas fechadas da análise (gatilhos, emoção, formato com
// vídeo, idioma) vêm de analise-contrato.ts (Lente) e são reexportadas daqui.
import { z } from "zod";
import { IDS_NICHO, NICHOS, type Nicho, type PadraoViral, type Rede, type TipoGancho, type ViralItem } from "@/lib/types";
import {
  EMOCOES,
  FORMATOS_ANALISE,
  GATILHOS_COMPARTILHAR,
  GATILHOS_SALVAR,
  IDIOMAS,
  TIPOS_GANCHO,
  type Emocao,
  type ReceitaViral,
  type FormatoAnalise,
  type GatilhoCompartilhar,
  type GatilhoSalvar,
  type Idioma,
  type PadraoVisual,
} from "./analise-contrato";

export {
  EMOCOES, FORMATOS_ANALISE, GATILHOS_COMPARTILHAR, GATILHOS_SALVAR, IDIOMAS, TIPOS_GANCHO,
  type Emocao, type FormatoAnalise, type GatilhoCompartilhar, type GatilhoSalvar, type Idioma, type PadraoVisual,
};

/** Formato de um viral do radar: os 8 do catálogo e "video" (Reels; o catálogo vivo ignora até a Rodada 7). */
export type FormatoRadar = FormatoAnalise;

// ---------- Fontes ----------

/**
 * De onde vêm os virais. meta-business-discovery: a API oficial da Meta, lida em nome de uma conta profissional nossa.
 * curadoria: a base versionada em data/virais (em memória, sem banco). simulada: testes e demo, no formato da Meta.
 */
export const FONTES_RADAR = ["meta-business-discovery", "curadoria", "simulada"] as const;
export type FonteId = (typeof FONTES_RADAR)[number];

/** De onde o perfil de referência entrou no radar. admirado: o founder disse que admira (entra como sugerido). */
export const ORIGENS_PERFIL = ["curadoria", "concorrente", "admirado", "autor_base", "descoberto"] as const;
export type OrigemPerfil = (typeof ORIGENS_PERFIL)[number];

export const STATUS_PERFIL = ["ativo", "sugerido", "recusado", "pausado"] as const;
export type StatusPerfil = (typeof STATUS_PERFIL)[number];

export const TIPOS_PERFIL = ["criador", "empresa", "midia"] as const;
export type TipoPerfil = (typeof TIPOS_PERFIL)[number];

/** Faixas de tamanho do perfil (seguidores). */
export const FAIXAS_SEGUIDORES = ["ate_10k", "10k_50k", "50k_200k", "200k_1m", "acima_1m"] as const;
export type FaixaSeguidores = (typeof FAIXAS_SEGUIDORES)[number];

const LIMITES_FAIXA: Record<FaixaSeguidores, [number, number]> = {
  ate_10k: [0, 10_000],
  "10k_50k": [10_000, 50_000],
  "50k_200k": [50_000, 200_000],
  "200k_1m": [200_000, 1_000_000],
  acima_1m: [1_000_000, Number.POSITIVE_INFINITY],
};

export function faixaDeSeguidores(n: number | null | undefined): FaixaSeguidores | null {
  if (typeof n !== "number" || !Number.isFinite(n) || n < 0) return null;
  return FAIXAS_SEGUIDORES.find((f) => n >= LIMITES_FAIXA[f][0] && n < LIMITES_FAIXA[f][1]) ?? null;
}

export function limitesDaFaixa(f: FaixaSeguidores): [number, number] {
  return LIMITES_FAIXA[f];
}

/** Um post como a fonte leu (antes de múltiplo, viral e análise). */
export interface PostLido {
  /** Id na rede (Instagram media id). A fonte simulada usa "sim-...". */
  id: string;
  media_type: "IMAGE" | "VIDEO" | "CAROUSEL_ALBUM";
  /** FEED, REELS, STORY, AD... como a Meta devolve; null quando não veio. */
  media_product_type: string | null;
  legenda: string;
  permalink: string | null;
  publicado_em: string | null;
  /** null: a conta esconde curtidas ou a API não deu. */
  curtidas: number | null;
  comentarios: number | null;
  visualizacoes: number | null;
  /** Links da Meta expiram em dias: servem para a análise logo depois da leitura, nunca para a tela. */
  media_url: string | null;
  thumbnail_url: string | null;
  /** Até 3 primeiras imagens do carrossel. */
  filhos_urls: string[];
}

/** O que a fonte leu de um perfil. */
export interface LeituraPerfil {
  usuario: string;
  ig_id: string | null;
  nome: string | null;
  seguidores: number | null;
  /** Bio do perfil (para conferir se é do nicho). */
  bio?: string | null;
  /** Total de posts do perfil. */
  total_posts?: number | null;
  posts: PostLido[];
  /** Chamadas feitas à API para esta leitura (conta no limite por hora). */
  chamadas: number;
}

/** Erro de uma fonte, com um motivo que o admin mostra ("conta não é profissional", "limite da Meta"). */
export class ErroFonte extends Error {
  constructor(
    readonly tipo: "sem_token" | "perfil_nao_encontrado" | "nao_profissional" | "limite" | "token_invalido" | "app_bloqueado" | "rede" | "resposta_invalida",
    mensagem: string,
  ) {
    super(mensagem);
    this.name = "ErroFonte";
  }
}

/** O que só a leitura detalhada traz de um post (legenda e mídias): pedido só para os candidatos a viral. */
export interface DetalhePost {
  legenda: string;
  media_url: string | null;
  thumbnail_url: string | null;
  filhos_urls: string[];
}

/** Uso da cota do app na Meta (x-app-usage), de 0 a 100 em cada medida. */
export interface CotaMeta {
  call_count: number;
  total_cputime: number;
  total_time: number;
}

/**
 * Fonte trocável do radar. Uma fonte de coleta lê perfis (Meta, simulada); a curadoria é uma fonte estática lida em
 * memória pela consulta. Uma fonte nova entra aqui sem mexer no motor, nas telas nem no aprendizado.
 */
export interface FonteRadar {
  id: FonteId;
  /** Números lidos nesta fonte contam como verificados. */
  verificada: boolean;
  /** Se a fonte pode ser usada agora (token presente etc.), com o motivo em português para o admin. */
  disponivel(): { ok: true } | { ok: false; motivo: string };
  /** Leitura completa (conferência de perfil e fontes sem leitura leve). */
  lerPerfil(usuario: string, op?: { limitePosts?: number; sinal?: AbortSignal }): Promise<LeituraPerfil>;
  /**
   * Varredura leve: só os números dos últimos posts (sem legenda nem mídias), para gastar pouco da cota. comPerfil
   * traz também nome e bio (só na primeira leitura do perfil). Os posts voltam com legenda vazia e mídias null.
   */
  varrer?(usuario: string, op: { limitePosts: number; comPerfil: boolean; sinal?: AbortSignal }): Promise<LeituraPerfil>;
  /** Legenda e mídias dos últimos limitePosts posts (até o candidato mais antigo), por id. */
  detalhar?(usuario: string, op: { limitePosts: number; sinal?: AbortSignal }): Promise<{ detalhes: Map<string, DetalhePost>; chamadas: number }>;
  /**
   * R15 (RADAR_LEGENDA_ACIMA): só a legenda (id e caption, sem mídias nem children) dos últimos limitePosts posts. A
   * consulta mais leve que pede texto: para guardar a legenda dos posts acima da média (acervo de escrita).
   */
  legendas?(usuario: string, op: { limitePosts: number; sinal?: AbortSignal }): Promise<{ legendas: Map<string, string>; chamadas: number }>;
  /** Uso atual da cota do app (0 a 100, a maior das medidas), ou null sem leitura. */
  ultimoUsoDaCota?(): number | null;
  /** Maior uso da cota visto desde que a fonte foi criada (uma por execução), por medida. */
  picoDaCota?(): CotaMeta | null;
  /**
   * total_time médio que cada consulta somou nesta execução (0 a 100): a diferença entre a última e a primeira leitura
   * da cota dividida pelas consultas entre elas. null com menos de 2 consultas.
   */
  tempoPorConsulta?(): number | null;
}

// ---------- Filtro único ----------

const lista = <T extends readonly [string, ...string[]]>(valores: T) => z.array(z.enum(valores)).max(valores.length).optional();

export const PERIODOS_RADAR = [7, 30, 90] as const;
export type PeriodoRadar = (typeof PERIODOS_RADAR)[number];

export const REDES_RADAR = ["instagram", "linkedin", "x", "facebook"] as const satisfies readonly Rede[];

/** Filtro de toda consulta do radar: rota, motor e admin. Campo ausente não filtra. */
export const filtroRadarSchema = z.object({
  nicho: z.enum(IDS_NICHO).optional(),
  rede: lista(REDES_RADAR),
  formato: lista(FORMATOS_ANALISE),
  tipo_gancho: lista(TIPOS_GANCHO),
  gatilho_salvar: lista(GATILHOS_SALVAR),
  gatilho_compartilhar: lista(GATILHOS_COMPARTILHAR),
  emocao: lista(EMOCOES),
  /** Janela pela data de publicação. Padrão 90; 180 e 365 só para o motor achar viral de origem em nicho fraco (Rodada 13). */
  periodo_dias: z.union([z.literal(7), z.literal(30), z.literal(90), z.literal(180), z.literal(365)]).default(90),
  seguidores: lista(FAIXAS_SEGUIDORES),
  /** Engajamento mínimo sobre o normal do próprio perfil (ex.: 3 = 3x). */
  multiplo_min: z.number().min(0).max(1000).optional(),
  idioma: lista(IDIOMAS),
  /** País do perfil, ISO de 2 letras (BR, PT, US). */
  pais: z.array(z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/)).max(20).optional(),
  origem_perfil: lista(ORIGENS_PERFIL),
  /** Só número lido na API oficial ou item da curadoria marcado como verificado. */
  so_verificados: z.boolean().default(false),
  /** Só posts marcados como virais (padrão). false traz também os normais (admin). */
  so_virais: z.boolean().default(true),
  fontes: lista(FONTES_RADAR),
  /** formato--tipo_gancho. */
  padrao_id: z.string().trim().regex(/^[a-z-]+--[a-z-]+$/).max(60).optional(),
  ids: z.array(z.string().trim().min(1).max(120)).max(20).optional(),
  ordem: z.enum(["multiplo", "recentes"]).default("multiplo"),
  limite: z.number().int().min(1).max(500).default(20),
});
export type FiltroRadar = z.infer<typeof filtroRadarSchema>;
export type FiltroRadarEntrada = z.input<typeof filtroRadarSchema>;

const CAMPOS_LISTA = [
  "rede", "formato", "tipo_gancho", "gatilho_salvar", "gatilho_compartilhar", "emocao", "seguidores", "idioma", "pais", "origem_perfil", "fontes", "ids",
] as const;

/**
 * Lê o filtro da URL: listas separadas por vírgula (formato=carrossel,lista), números e "1"/"true" nos booleanos.
 * Parâmetro desconhecido é ignorado. Devolve o erro do zod em vez de lançar.
 */
export function filtroDaUrl(q: URLSearchParams): ReturnType<typeof filtroRadarSchema.safeParse> {
  const bruto: Record<string, unknown> = {};
  const texto = (k: string) => q.get(k)?.trim() || undefined;
  const numero = (k: string) => (texto(k) !== undefined ? Number(texto(k)) : undefined);
  const booleano = (k: string) => (texto(k) !== undefined ? /^(1|true|sim)$/i.test(texto(k)!) : undefined);
  for (const k of CAMPOS_LISTA) {
    const v = texto(k);
    if (v !== undefined) bruto[k] = v.split(",").map((x) => x.trim()).filter(Boolean);
  }
  if (texto("nicho")) bruto.nicho = texto("nicho");
  // "padrao" é o nome curto que as telas usam.
  if (texto("padrao_id") ?? texto("padrao")) bruto.padrao_id = texto("padrao_id") ?? texto("padrao");
  if (numero("periodo_dias") !== undefined) bruto.periodo_dias = numero("periodo_dias");
  if (numero("multiplo_min") !== undefined) bruto.multiplo_min = numero("multiplo_min");
  if (numero("limite") !== undefined) bruto.limite = numero("limite");
  if (booleano("so_verificados") !== undefined) bruto.so_verificados = booleano("so_verificados");
  if (booleano("so_virais") !== undefined) bruto.so_virais = booleano("so_virais");
  if (texto("ordem")) bruto.ordem = texto("ordem");
  return filtroRadarSchema.safeParse(bruto);
}

// ---------- A linha que toda consulta devolve ----------

/** Um viral do nicho, venha de qualquer fonte. Campo que a fonte ou a análise não dão fica null. */
export interface ViralRadar {
  id: string;
  fonte: FonteId;
  nicho: Nicho;
  rede: Rede;
  perfil: {
    usuario: string | null;
    nome: string | null;
    seguidores: number | null;
    origem: OrigemPerfil | null;
    pais: string | null;
  };
  formato: FormatoRadar | null;
  tipo_gancho: TipoGancho | null;
  /** formato--tipo_gancho; null sem análise. */
  padrao_id: string | null;
  texto_gancho: string;
  estrutura: string[];
  padrao_visual: PadraoVisual | null;
  gatilho_salvar: GatilhoSalvar | null;
  gatilho_compartilhar: GatilhoCompartilhar | null;
  emocao: Emocao | null;
  /** Uma frase: por que este post foi tão salvo ou compartilhado. */
  porque: string | null;
  /**
   * A análise confirmou que um founder consegue replicar (educativo, opinião, história, bastidor ou prova, sem produção
   * cara, celebridade ou parceria paga). false sem análise, em sorteio ou promoção.
   */
  serve_de_modelo: boolean;
  /** Nível 2, "modelo": viral + serve_de_modelo + gatilho de salvar ou de compartilhar. Só modelos aparecem nas telas. */
  modelo?: boolean;
  legenda_curta: string;
  link: string | null;
  publicado_em: string | null;
  lido_em: string | null;
  /** compartilhamentos só vem na curadoria (a Meta não dá de perfis alheios). */
  numeros: { curtidas: number | null; comentarios: number | null; visualizacoes: number | null; compartilhamentos: number | null };
  /** Engajamento sobre a mediana do próprio perfil. */
  multiplo: number | null;
  viral: boolean;
  verificado: boolean;
  idioma: Idioma | null;
  /** Caminho no bucket privado do radar; a consulta das telas troca por URL assinada. */
  miniatura_caminho: string | null;
  /** Rodada 13: a receita da análise versão 8 (mecanismo, dor, capa, lâminas, legenda); ausente nas antigas. */
  receita?: ReceitaViral | null;
}

// ---------- O que as telas recebem ----------

export type RotuloNumero = "curtidas" | "visualizações" | "comentários" | "compartilhamentos";

/** Um viral para mostrar ao founder ("Ver virais parecidos", "O que está salvando no seu nicho agora"). */
export interface ViralParecido {
  id: string;
  origem: "radar" | "curadoria";
  /** "@conta" ou o autor da curadoria. */
  perfil: string | null;
  rede: Rede;
  formato: FormatoRadar;
  gancho: string;
  /** https que o <img> pode mostrar (assinada, dura algumas horas); null: a tela desenha o gancho num quadrinho. */
  miniatura: string | null;
  /** Uma casa decimal: "6,2x o normal do perfil". */
  multiplo: number | null;
  /** Quando não há múltiplo (curadoria): o maior número lido no post. */
  numero: { rotulo: RotuloNumero; valor: number } | null;
  link: string;
  /** AAAA-MM-DD. */
  data: string | null;
  por_que: string | null;
  gatilho_salvar: GatilhoSalvar | null;
  gatilho_compartilhar: GatilhoCompartilhar | null;
}

/** Resposta de viraisParecidos, viraisDoNicho e de GET /api/virais/parecidos. */
export interface RespostaVirais {
  virais: ViralParecido[];
  /** radar: ao menos um viral veio da coleta automática; curadoria: só da base curada. */
  origem: "radar" | "curadoria";
  /** A coleta automática está ligada (há token da Meta). false: a tela explica que mostra a base curada. */
  radar_ligado: boolean;
  /**
   * Uma frase sobre o que mais salva no nicho, com o recorte dito. Ex.: "Checklist em carrossel é o que mais aparece
   * entre os virais de fintech nos últimos 30 dias (9 posts, em média 6x o normal do perfil)." null sem dado bastante.
   */
  frase_nicho: string | null;
}

// ---------- Catálogo vivo (motor e mockups) ----------

/** Força de um padrão no nicho. A nota é interna (ordena e escolhe) e nunca aparece para o founder. */
export interface ForcaPadrao {
  /** 0 a 1. */
  nota: number;
  /** Nível 3: 3+ modelos de 2+ perfis diferentes nos últimos 90 dias no nicho. Só padrão comprovado guia o motor. */
  comprovado: boolean;
  /** Modelos do radar com este padrão nos últimos 90 dias. */
  virais_90d: number;
  /** Perfis diferentes entre esses modelos. */
  perfis: number;
  multiplo_medio: number | null;
  /** Itens da base curada com este padrão no nicho. */
  na_base: number;
  /** Gatilho de salvar e de compartilhar mais comuns entre os virais do padrão (null sem análise). */
  gatilho_salvar: GatilhoSalvar | null;
  gatilho_compartilhar: GatilhoCompartilhar | null;
  /**
   * Algum viral do grupo é de fonte simulada (Artur Castro, PR #31): a prova não mostra número. Só aparece quando é
   * verdade (o objeto dos casos reais fica igual).
   */
  tem_simulados?: true;
}

/** Um padrão do nicho com os exemplos da curadoria, os virais vivos do radar e a força. */
export interface ReferenciaNicho {
  padrao: PadraoViral;
  exemplos: ViralItem[];
  /** Até 3 virais do radar com este padrão, maior múltiplo primeiro (90 dias). */
  vivos: ViralRadar[];
  forca: ForcaPadrao;
}

// ---------- Os três níveis: viral, modelo, padrão comprovado ----------

/** Padrão comprovado: pelo menos 3 modelos... */
export const MIN_MODELOS_COMPROVADO = 3;
/** ...de pelo menos 2 perfis diferentes (filtra sorte, anúncio e celebridade de um perfil só)... */
export const MIN_PERFIS_COMPROVADO = 2;
/** ...nos últimos 90 dias. */
export const DIAS_COMPROVADO = 90;

/** Nível 2: viral do radar que a análise confirmou replicável, com gatilho de salvar ou de compartilhar. */
export function ehModelo(v: Pick<ViralRadar, "fonte" | "viral" | "serve_de_modelo" | "gatilho_salvar" | "gatilho_compartilhar"> & Partial<Pick<ViralRadar, "receita" | "padrao_visual">>): boolean {
  const gatilho = (!!v.gatilho_salvar && v.gatilho_salvar !== "nenhum") || (!!v.gatilho_compartilhar && v.gatilho_compartilhar !== "nenhum");
  return v.fonte !== "curadoria" && v.viral && v.serve_de_modelo && gatilho && motivoModeloNaoDuravel(v) === null;
}

// ---------- Viral: regra única ----------

/** Dias de vida para o múltiplo ≥ 5 contar como viral. */
export const DIAS_MINIMOS_VIRAL = 7;

/**
 * Viral: múltiplo ≥ 5 com pelo menos 7 dias de vida, ou ≥ 3 num perfil com mais de 50 mil seguidores.
 * Sem múltiplo, nunca.
 */
export function ehViral(multiplo: number | null, seguidores: number | null, publicadoEm: string | null, agora = Date.now()): boolean {
  if (multiplo === null || !Number.isFinite(multiplo)) return false;
  if (multiplo >= 3 && (seguidores ?? 0) > 50_000) return true;
  if (multiplo < 5 || !publicadoEm) return false;
  const t = Date.parse(publicadoEm);
  return Number.isFinite(t) && agora - t >= DIAS_MINIMOS_VIRAL * 86_400_000;
}

/** Os nichos da Rodada 7 no radar: capacidade própria, para os 13 caberem na cota da Meta junto com os 8 de antes. */
export const NICHOS_RADAR_NOVOS: readonly Nicho[] = NICHOS.filter((n) => n.grupo).map((n) => n.id);

/**
 * Capacidade do radar nos nichos novos (config por env): quantos perfis ativos por nicho (RADAR_PERFIS_NICHO_NOVO,
 * padrão 40) e de quantas em quantas horas cada perfil é relido (RADAR_HORAS_NICHO_NOVO, padrão 36; os 8 de antes
 * seguem com 20 h).
 */
export function capacidadeRadar(env: Record<string, string | undefined> = process.env): { perfisPorNichoNovo: number; horasNichoNovo: number } {
  const num = (v: string | undefined, padrao: number) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Math.round(Number(v)) : padrao);
  return { perfisPorNichoNovo: num(env.RADAR_PERFIS_NICHO_NOVO, 40), horasNichoNovo: num(env.RADAR_HORAS_NICHO_NOVO, 36) };
}
