import { motivoModeloNaoDuravel } from "./modelos-duraveis";
// Rodada 13 ("cada post nasce de um viral real", docs/rodada-13-motor-de-virais.md): o viral de origem de cada post e
// de cada roteiro. O motor lê os modelos do nicho que já têm a receita da análise (versão 8), escolhe um viral por
// peça (sem repetir no lote, evitando os das últimas pautas da conta, dentro do material que o founder tem) e o post
// segue o mecanismo, o esqueleto e a capa dele, com os fatos e as palavras do founder. Nicho com poucos modelos pega
// emprestado do vizinho com o mesmo público (marcado). O viral_origem do post é montado aqui, pelo código, nunca pelo
// modelo; a prova do "Por que este post" sai dele, com o número e sem o @.
import type { Nicho } from "@/lib/types";
import type { FormatoMotor } from "@/lib/motor/constantes";
import type { ViralOrigem } from "@/lib/motor/contrato";
import { MOTOR_DO_FORMATO } from "@/lib/motor/mapa";
import { receitaViralSchema, type FormatoAnalise, type ReceitaViral } from "./analise-contrato";
import { ehModelo, type FiltroRadarEntrada, type FonteId, type ViralRadar } from "./contrato";
import { receitaCurta } from "@/lib/motor/laminas";
import type { BrandProfile } from "@/lib/types";
import type { Preferencias } from "@/lib/motor/contrato";
import { ASSUNTO_DO_NICHO } from "./assunto-nicho";
import { radical, semelhancas, termosDe, type Campo } from "./semelhanca";
import { LIMIAR_PUBLICO_MEDIDO } from "./limiar-publico";
import limiarMedido from "../../../data/qualidade/r14/limiar-publico.json";
import type { DnaVisual, VideoLido, ViralApoio } from "./dna-contrato";
import type { DnaDoViral } from "./dna-banco";
import { lembrarTextosDoViral } from "@/lib/qualidade/copia";
import { decidirReferencia, sinaisDeReferencia, type DecisaoReferencia } from "./referencia";
import { semViralDaVaga, type FunilDoLote, type MotivoDeMaterial, type SemViral } from "./sem-viral";

const DIA_MS = 86_400_000;

/**
 * Nichos vizinhos (tabela à mão, da R13). Rodada 14: só desempata os emprestados de semelhança igual; o empréstimo em si
 * é pelo PÚBLICO (mesmoPublico: quem lê e o que vive), nunca pelo setor (a r13 emprestou "emprego no Canadá" de ia-dev
 * para um SaaS de conciliação porque os dois são "tecnologia").
 */
export const VIZINHOS_NICHO: Record<Nicho, Nicho[]> = {
  "saas-b2b": ["ti-servicos", "consultoria", "ia-dev"],
  fintech: ["financas-pessoais", "contabilidade", "seguros"],
  healthtech: ["medicina", "farmacia", "nutricao"],
  edtech: ["escolas", "rh-carreira", "autoescola"],
  "ecommerce-dtc": ["moda", "beleza", "artesanato"],
  "marketing-agencias": ["consultoria", "fotografia", "saas-b2b"],
  "servicos-locais": ["alimentacao", "beleza", "automotivo"],
  "ia-dev": ["saas-b2b", "ti-servicos"],
  advocacia: ["contabilidade", "consultoria", "imobiliario"],
  contabilidade: ["advocacia", "financas-pessoais", "consultoria"],
  arquitetura: ["construcao", "imobiliario", "artesanato"],
  consultoria: ["marketing-agencias", "rh-carreira", "saas-b2b"],
  odontologia: ["estetica", "medicina", "fisioterapia"],
  estetica: ["beleza", "odontologia", "nutricao"],
  nutricao: ["fitness", "medicina", "estetica"],
  psicologia: ["medicina", "maternidade-infantil", "nutricao"],
  fitness: ["nutricao", "fisioterapia", "estetica"],
  moda: ["beleza", "ecommerce-dtc", "artesanato"],
  beleza: ["estetica", "moda", "ecommerce-dtc"],
  alimentacao: ["hotelaria", "eventos", "servicos-locais"],
  pets: ["servicos-locais", "maternidade-infantil", "ecommerce-dtc"],
  medicina: ["odontologia", "fisioterapia", "healthtech"],
  fisioterapia: ["fitness", "medicina", "odontologia"],
  seguros: ["financas-pessoais", "imobiliario", "automotivo"],
  imobiliario: ["arquitetura", "construcao", "seguros"],
  fotografia: ["eventos", "marketing-agencias", "artesanato"],
  turismo: ["hotelaria", "eventos", "alimentacao"],
  hotelaria: ["turismo", "alimentacao", "eventos"],
  escolas: ["edtech", "maternidade-infantil", "autoescola"],
  automotivo: ["seguros", "servicos-locais", "autoescola"],
  artesanato: ["moda", "ecommerce-dtc", "fotografia"],
  "maternidade-infantil": ["escolas", "pets", "psicologia"],
  agro: ["industria", "logistica", "energia-solar"],
  "ti-servicos": ["saas-b2b", "ia-dev", "consultoria"],
  franquias: ["consultoria", "alimentacao", "servicos-locais"],
  farmacia: ["medicina", "healthtech", "beleza"],
  "financas-pessoais": ["fintech", "contabilidade", "seguros"],
  "rh-carreira": ["consultoria", "edtech", "saas-b2b"],
  eventos: ["fotografia", "hotelaria", "alimentacao"],
  autoescola: ["escolas", "automotivo", "edtech"],
  musica: ["escolas", "eventos", "edtech"],
  construcao: ["arquitetura", "energia-solar", "imobiliario"],
  "energia-solar": ["construcao", "imobiliario", "agro"],
  industria: ["logistica", "agro", "consultoria"],
  logistica: ["industria", "ecommerce-dtc", "agro"],
};

/**
 * Rodada 19: com menos modelos próprios de post que isto, o nicho não preenche as vagas de um lote típico (4 posts, cada um
 * com um viral que ele não repete). No radar de 07/10, só 10 dos 45 nichos têm 4 ou mais (14 têm 3 ou mais, 1 tem 8 ou mais,
 * 14 têm zero): abaixo de 4, o lote completa com virais de qualquer nicho, só pela forma.
 */
export const MIN_PROPRIOS_SEM_FORMA = 4;
/** Quantos virais de outros nichos entram pela forma, no máximo (o pedido ao estrategista e ao casamento fica curto). */
export const MAX_SO_FORMA = 12;

/** O empréstimo só pela forma vale com ALTERNANCIA=1 (a mesma chave da alternância; medido na prova lote contra lote). */
export const emprestadoPelaFormaLigado = (env: Record<string, string | undefined> = process.env): boolean => env.ALTERNANCIA === "1";

/** Modelos de post com receita no nicho abaixo disso: amplia para 180 e 365 dias e depois para os vizinhos. */
export const MIN_MODELOS_LOTE = 8;
/** Reels de origem abaixo disso também ampliam (os roteiros da pauta são 1 ou 2). */
const MIN_VIDEOS_LOTE = 2;
/** Viral de lista com tantas lâminas ou mais na receita vira carrossel (com os visuais de passo e checklist). */
export const LAMINAS_LISTA_CARROSSEL = 3;

/** Um modelo do radar com a receita da análise versão 8 (só esse pode ser origem). */
export type ViralComReceita = ViralRadar & { receita: ReceitaViral; formato: FormatoAnalise };

/** Um viral candidato a origem: do nicho da conta ou emprestado de um vizinho. */
export interface CandidatoOrigem {
  viral: ViralComReceita;
  emprestado: boolean;
  /**
   * Semelhança (0 a 1) do viral com o contexto da empresa (src/lib/radar/semelhanca.ts): ordena os emprestados no lote,
   * no casamento e na escolha determinística. Ausente: 0.
   */
  semelhanca?: number;
  /** Casamento (src/lib/motor/casamento.ts): por que casa com a empresa e o assunto, para o founder. */
  motivo?: string;
  /** Casamento: como o fato da empresa entra no mecanismo do viral, para quem escreve. */
  angulo?: string;
  /** Rodada 14: o DNA visual do viral (dna-banco.ts); ausente ou null: ainda sem DNA (a arte segue a `capa`). */
  dna?: DnaVisual | null;
  /** Rodada 14: a leitura do vídeo do Reels (transcrição, 3 primeiros segundos, viradas); null sem leitura. */
  video?: VideoLido | null;
  /** Rodada 14: 2 ou 3 virais que confirmam o padrão do principal (mesmo formato, mesmo jeito de abrir ou de capa). */
  apoios?: CandidatoOrigem[];
  /**
   * Rodada 15C (radar/referencia.ts, R1 a R6): se o viral serve de referência como texto e estrutura e como design, e
   * por quê. Só os que servem como texto ficam no lote; `serve.design` fica para a arte.
   */
  referencia?: DecisaoReferencia;
  /**
   * Rodada 19 (decisão do Bruno, 07/10): veio de outro nicho SÓ PELA FORMA (o nicho da conta tem poucos modelos próprios).
   * Vale a estrutura, o ritmo e o tipo de gancho; o assunto, a dor e o público do viral não valem (o pedido ao escritor, o
   * casamento e o estrategista dizem isso). Atrás de ALTERNANCIA=1.
   */
  soForma?: boolean;
}

/** O que um viral pode exigir que a empresa tenha (DNA): foto do founder, de cliente, antes e depois, print real. */
export type ExigeDoViral = DnaVisual["exige"][number];

/** Os candidatos do lote: posts (estáticos e carrosséis) e Reels (para os roteiros), na ordem de preferência. */
export interface ViraisDoLote {
  /** O nicho da conta; null na empresa de nicho "outro" sem vizinho (todos os candidatos são emprestados). */
  nicho: Nicho | null;
  posts: CandidatoOrigem[];
  videos: CandidatoOrigem[];
  /** Rodada 19: quantos posts sobram em cada etapa do pool (o motivo de um post sem viral nasce daqui). */
  funil?: FunilDoLote;
}

/**
 * Serve de origem: modelo do radar (nunca a curadoria; desinformação, sorteio e promoção já não são modelo), com
 * formato e uma receita válida.
 */
export function serveDeOrigem(v: ViralRadar): v is ViralComReceita {
  return v.fonte !== "curadoria" && (v.modelo ?? ehModelo(v)) && motivoModeloNaoDuravel(v) === null && !!v.formato && !!v.receita && receitaViralSchema.safeParse(v.receita).success;
}

/**
 * O formato do motor que o post segue do viral. A análise chama de "lista" o carrossel que é lista: com 3 lâminas ou
 * mais na receita, ele é carrossel (os itens viram lâminas com visual de passo ou checklist); com 1 ou 2, imagem única
 * como no mapa do app (MOTOR_DO_FORMATO, que os outros usos seguem). Vídeo não vira post: null.
 */
export function formatoMotorDoViral(v: Pick<ViralComReceita, "formato" | "receita">): FormatoMotor | null {
  if (v.formato === "video") return null;
  if (v.formato === "lista" && v.receita.laminas.length >= LAMINAS_LISTA_CARROSSEL) return "carrossel";
  return MOTOR_DO_FORMATO[v.formato] ?? null;
}

/** A receita termina numa lâmina de checklist (o post fecha em lista). */
const fechaEmChecklist = (r: ReceitaViral) => /checklist|check-list|lista de (itens|conferência)/i.test(r.laminas.at(-1)?.funcao ?? "");

/**
 * O viral é lista: formato "lista" da análise, salva por checklist ou passo a passo, ou a última lâmina é um
 * checklist. No lote, no máximo 1 (8 de 11 posts da r10 terminavam na mesma lista).
 */
export function ehViralDeLista(v: Pick<ViralComReceita, "formato" | "gatilho_salvar" | "receita">): boolean {
  return v.formato === "lista" || v.gatilho_salvar === "checklist" || v.gatilho_salvar === "passo_a_passo" || fechaEmChecklist(v.receita);
}

/** Viral em português (sem idioma lido conta como português: a coleta é de perfis brasileiros). */
const emPortugues = (v: ViralRadar) => !v.idioma || v.idioma === "pt";

const tempo = (v: ViralRadar) => (v.publicado_em ? Date.parse(v.publicado_em) || 0 : 0);
/** Ordem de preferência: português primeiro, o do nicho antes do emprestado, depois o maior múltiplo, depois o mais recente. */
const preferencia = (a: CandidatoOrigem, b: CandidatoOrigem) =>
  Number(!emPortugues(a.viral)) - Number(!emPortugues(b.viral)) ||
  Number(a.emprestado) - Number(b.emprestado) ||
  (b.viral.multiplo ?? 0) - (a.viral.multiplo ?? 0) ||
  tempo(b.viral) - tempo(a.viral) ||
  a.viral.id.localeCompare(b.viral.id);

async function buscarPadrao(f: FiltroRadarEntrada, agora: number): Promise<ViralRadar[]> {
  const { buscarVirais } = await import("./consultas");
  // Leitura enxuta: só as colunas da análise que a origem usa (sem a evidência e a leitura do vídeo). Janela de 365
  // dias; os 90 e 180 dias do nicho saem na memória.
  return (await buscarVirais(f, { agora, enxuto: true })).virais;
}

/**
 * As fontes que servem de origem: fora de teste, só a Meta (dado real; o simulado nunca vira "post real" no "Por que
 * este post"). Nos testes, o simulado também, para a cadeia rodar sem banco.
 */
export function fontesDeOrigem(env: { NODE_ENV?: string } = process.env): FonteId[] {
  return env.NODE_ENV === "test" ? ["meta-business-discovery", "simulada"] : ["meta-business-discovery"];
}

/** Por quanto tempo a leitura dos modelos vale no processo (a mesma pauta e as seguintes não releem o banco). */
export const CACHE_ORIGEM_MS = 5 * 60_000;
const CACHE_MAX = 64;
const cacheDeLeitura = new Map<string, { ate: number; virais: Promise<ViralRadar[]> }>();

/**
 * A leitura do radar com cache por processo (CACHE_ORIGEM_MS), pela chave do filtro: a leitura do radar inteiro é uma
 * só para as pautas de alguns minutos. Leitura que falhou sai do cache (a próxima tenta de novo).
 */
export function buscaComCache(f: FiltroRadarEntrada, ler: (f: FiltroRadarEntrada) => Promise<ViralRadar[]>, agora = Date.now()): Promise<ViralRadar[]> {
  const chave = JSON.stringify(f);
  const ja = cacheDeLeitura.get(chave);
  if (ja && ja.ate > agora) return ja.virais;
  const virais = ler(f);
  if (cacheDeLeitura.size >= CACHE_MAX) cacheDeLeitura.clear();
  cacheDeLeitura.set(chave, { ate: agora + CACHE_ORIGEM_MS, virais });
  virais.catch(() => cacheDeLeitura.delete(chave));
  return virais;
}

/**
 * O contexto desta empresa para a semelhança com os virais (sem IA): o que vende, para quem, as dores e objeções do
 * cliente e, quando a pauta já decidiu, o assunto das vagas.
 */
export interface PerfilDaEmpresa {
  vende?: string;
  publico?: string;
  dores?: string;
  assuntos?: string;
  /** O assunto do nicho da conta (ASSUNTO_DO_NICHO), quando ela tem nicho da lista. */
  nicho?: string;
}

const juntar = (xs: (string | null | undefined)[]) => xs.map((x) => x?.trim()).filter(Boolean).join(". ");

/** O perfil da empresa pelo que a análise tem antes do contexto do motor: site, contexto confirmado e o founder. */
export function perfilDaMarca(
  brand: Pick<BrandProfile, "title" | "description" | "headings"> | null | undefined,
  pref: Pick<Preferencias, "contexto_empresa" | "conhecimento_founder" | "publico_alvo"> | null | undefined,
): PerfilDaEmpresa {
  const e = pref?.contexto_empresa?.entendimento;
  const k = pref?.conhecimento_founder;
  return {
    vende: juntar([e?.negocio, e?.segmento, brand?.title, brand?.description, ...(brand?.headings?.h1 ?? []).slice(0, 2)]),
    publico: juntar([e?.publico, pref?.publico_alvo]),
    dores: juntar([k?.problema_cliente, k?.objecao_cliente]),
  };
}

/**
 * Rodada 14: os campos do perfil com o peso de cada um. O que pesa é QUEM LÊ e o que vive (público, dores, o assunto
 * das vagas); a vitrine pesa pouco e o setor (assunto do nicho) não entra: dois negócios de "tecnologia" podem falar
 * com gente que não tem nada em comum.
 */
const camposDoPerfil = (p: PerfilDaEmpresa): Campo[] => [
  { texto: p.vende, peso: 0.5 },
  { texto: p.publico, peso: 1.5 },
  { texto: p.dores, peso: 1.5 },
  { texto: p.assuntos, peso: 1 },
];

/** Os campos do viral que dizem com quem ele fala: a dor (quem vive), o porquê, o gancho e o mecanismo. */
const camposDoViral = (v: ViralComReceita): Campo[] => [
  { texto: v.receita.dor ? `${v.receita.dor.qual}. ${v.receita.dor.como_aparece}` : "", peso: 1.5 },
  { texto: v.porque, peso: 1 },
  { texto: v.texto_gancho, peso: 1 },
  { texto: v.receita.mecanismo, peso: 0.5 },
];

/** Termos em comum (radicais) entre o público da empresa e quem o viral chama: abaixo disto, é outro público. */
export const MIN_TERMOS_PUBLICO = 2;

/**
 * Palavras de emoção, de verbo comum e de corpo que toda dor tem ("dor", "sabe", "ninguém", "quero", "mão", "cabeça"):
 * não dizem QUEM lê (auditoria, achado 8: "Ninguém sabe a dor de ser mãe de primeira viagem" casava com um SaaS de
 * conciliação por "ninguém + sabe + dor"). Radicais (semelhanca.ts).
 */
const GENERICOS_DO_PUBLICO = new Set(
  `dor dores sabe saber sabem ninguem quero quer querem mao maos cabeca temo assim acha acham fica ficar sente sentir
  vive viver dificil facil problema preciso precisa precisam consegue conseguir passa passar quanto nunca sempre
  todo toda todos todas acontece acontecer muito pouco vale valer tenta tentar ajuda ajudar falta faltar perde perder ganha
  ganhar bem mal coisa jeito`
    .split(/\s+/)
    .filter(Boolean)
    .map(radical),
);
const semGenericos = (xs: string[]) => xs.filter((t) => !GENERICOS_DO_PUBLICO.has(t));

/** Os radicais de quem lê esta empresa e do que essa pessoa vive (público e dores), sem as palavras genéricas. */
export const termosDoPublico = (p: PerfilDaEmpresa | null | undefined): Set<string> => new Set(semGenericos([...termosDe(p?.publico), ...termosDe(p?.dores)]));

/** Os radicais de com quem o viral fala (a dor, o porquê, o gancho), sem as palavras genéricas. */
const termosDoLeitorDoViral = (v: ViralComReceita): Set<string> =>
  new Set(semGenericos([...termosDe(v.receita.dor ? `${v.receita.dor.qual} ${v.receita.dor.como_aparece}` : ""), ...termosDe(v.porque), ...termosDe(v.texto_gancho)]));

/**
 * Rodada 14 (decisão do Bruno: "empresta só com o mesmo público"), a RESERVA sem embeddings: o viral de outro nicho
 * fala com gente que vive o que o público desta empresa vive: pelo menos MIN_TERMOS_PUBLICO termos em comum, sem as
 * palavras genéricas de emoção e de verbo, e pelo menos um deles do texto do PÚBLICO (quem lê), não só da dor. Empresa
 * sem texto de público: não dá para julgar, vale (o casamento ainda pode recusar). O caminho principal é semântico
 * (filtroDoMesmoPublico).
 */
export function mesmoPublico(perfil: PerfilDaEmpresa | null | undefined, v: ViralComReceita): boolean {
  const meus = termosDoPublico(perfil);
  if (!meus.size) return true;
  const deQuemLe = new Set(semGenericos(termosDe(perfil?.publico)));
  let comum = 0;
  let doPublico = false;
  for (const t of termosDoLeitorDoViral(v)) {
    if (!meus.has(t)) continue;
    comum++;
    if (deQuemLe.has(t)) doPublico = true;
  }
  return comum >= MIN_TERMOS_PUBLICO && (doPublico || !deQuemLe.size);
}

// ---------- Rodada 14 (auditoria, achado 8): o mesmo público pela semelhança semântica ----------

/**
 * Cosseno mínimo entre o público da empresa e o do viral, por modelo de embeddings, medido nos pares reais (as
 * empresas dos founders fictícios contra os modelos do radar: mesmo nicho x nicho distante) por
 * scripts/r14-limiar-publico.ts (data/qualidade/r14/limiar-publico.json). Modelo fora da tabela: vale a reserva léxica.
 */
export const LIMIAR_PUBLICO: Readonly<Record<string, number>> = LIMIAR_PUBLICO_MEDIDO;
/**
 * O piso que vale de fato (R14, depois da 1ª pauta da amostra): o limiar medido deixa passar só 5% dos pares distantes,
 * mas barra METADE dos pares do mesmo nicho, e um nicho com poucos modelos (saas-b2b tinha 1) ficava sem viral nenhum.
 * O piso é o meio entre a mediana dos pares do mesmo nicho e a dos distantes, por modelo (data/qualidade/r14/
 * limiar-publico.json). Ainda barra os dois casos ruins medidos (o "emprego no Canadá" e a "mãe de primeira viagem" x
 * conciliação), e o casamento pela IA ainda pode recusar.
 */
export const PISO_PUBLICO: Readonly<Record<string, number>> = Object.fromEntries(
  Object.values((limiarMedido as { por_modelo: Record<string, { mediana_mesmo_nicho: number; mediana_distantes: number }> }).por_modelo).length
    ? Object.entries((limiarMedido as { por_modelo: Record<string, { mediana_mesmo_nicho: number; mediana_distantes: number }> }).por_modelo).map(([m, x]) => [m, Math.min(LIMIAR_PUBLICO_MEDIDO[m] ?? 1, (x.mediana_mesmo_nicho + x.mediana_distantes) / 2)])
    : [],
);
/** Com menos modelos próprios de post que isto, o nicho ainda não "usa" formatos bastantes para restringir o empréstimo. */
const MIN_PROPRIOS_PARA_FORMATO = 3;
/** Quantos emprestados (os mais parecidos pelo TF-IDF) vão para os embeddings: uma chamada só por pauta. */
export const MAX_EMPRESTADOS_SEMANTICOS = 48;
/** Prazo dos embeddings no lote: passou disso, vale a reserva léxica (a pauta não espera). */
const PRAZO_EMBEDDINGS_MS = 5_000;

/** O texto do público da empresa para os embeddings (quem lê e o que vive). */
export const textoDoPublicoDaEmpresa = (p: PerfilDaEmpresa | null | undefined): string =>
  [p?.publico?.trim() ? `Quem lê: ${p.publico.trim()}` : "", p?.dores?.trim() ? `O que vive: ${p.dores.trim()}` : ""].filter(Boolean).join(". ").slice(0, 800);

/** O texto do público do viral para os embeddings (a dor, como ela aparece, o porquê e o gancho). */
export const textoDoPublicoDoViral = (v: Pick<ViralComReceita, "receita" | "porque" | "texto_gancho">): string =>
  [
    v.receita.dor ? `Quem lê vive: ${v.receita.dor.qual}; aparece como ${v.receita.dor.como_aparece}` : "",
    v.porque ? `Por que funcionou: ${v.porque}` : "",
    v.texto_gancho ? `Gancho: ${v.texto_gancho}` : "",
  ].filter(Boolean).join(". ").slice(0, 800);

/** Cosseno entre dois vetores (0 quando um é nulo). */
export function cosseno(a: number[], b: number[]): number {
  let ab = 0;
  let aa = 0;
  let bb = 0;
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    ab += a[i] * b[i];
    aa += a[i] * a[i];
    bb += b[i] * b[i];
  }
  return aa && bb ? ab / Math.sqrt(aa * bb) : 0;
}

/** Quem gera os embeddings: um vetor por texto, ou null (sem provedor, erro). O modelo diz qual limiar vale. */
export interface Embeddador {
  modelo: string;
  embeddar(textos: string[]): Promise<number[][] | null>;
}

const vetoresDosVirais = new Map<string, number[]>();
const MAX_VETORES = 3000;

/**
 * O filtro do mesmo público pela semelhança semântica: os emprestados (até MAX_EMPRESTADOS_SEMANTICOS, os mais
 * parecidos pelo TF-IDF) e a empresa numa chamada só de embeddings (os vetores dos virais ficam no processo); o viral
 * serve quando o cosseno com o público da empresa passa do limiar do modelo. Sem embeddador, sem limiar para o modelo,
 * com erro ou estourando o prazo, vale a reserva léxica (mesmoPublico). Nunca lança.
 */
export async function filtroDoMesmoPublico(perfil: PerfilDaEmpresa | null | undefined, virais: ViralComReceita[], embeddador: Embeddador | null): Promise<(v: ViralComReceita) => boolean> {
  const lexico = (v: ViralComReceita) => mesmoPublico(perfil, v);
  const empresa = textoDoPublicoDaEmpresa(perfil);
  const limiar = embeddador ? (PISO_PUBLICO[embeddador.modelo] ?? LIMIAR_PUBLICO[embeddador.modelo]) : undefined;
  if (!embeddador || limiar === undefined || !empresa || !virais.length) return lexico;
  const chave = (v: ViralComReceita) => `${embeddador.modelo}|${v.id}|${textoDoPublicoDoViral(v).length}`;
  const faltam = virais.filter((v) => !vetoresDosVirais.has(chave(v)));
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const prazo = new Promise<null>((r) => {
      timer = setTimeout(() => r(null), PRAZO_EMBEDDINGS_MS);
    });
    const vetores = await Promise.race([embeddador.embeddar([empresa, ...faltam.map(textoDoPublicoDoViral)]), prazo]);
    if (!vetores || vetores.length !== faltam.length + 1) return lexico;
    faltam.forEach((v, i) => {
      if (vetoresDosVirais.size >= MAX_VETORES) vetoresDosVirais.delete(vetoresDosVirais.keys().next().value as string);
      vetoresDosVirais.set(chave(v), vetores[i + 1]);
    });
    const daEmpresa = vetores[0];
    const notas = new Map(virais.map((v) => [v.id, cosseno(daEmpresa, vetoresDosVirais.get(chave(v)) ?? [])] as const));
    return (v) => (notas.has(v.id) ? (notas.get(v.id) ?? 0) >= limiar : lexico(v));
  } catch {
    return lexico;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/** Só para os testes. */
export function esquecerVetoresDosVirais(): void {
  vetoresDosVirais.clear();
}

/** O embeddador do projeto (memoria/embeddings.ts: Voyage ou OpenAI), fora de teste; null sem provedor. */
async function embeddadorDoProjeto(): Promise<Embeddador | null> {
  if (process.env.NODE_ENV === "test") return null;
  try {
    const { provedorEmbeddings, gerarEmbeddings } = await import("@/lib/memoria/embeddings");
    const p = provedorEmbeddings();
    return p ? { modelo: p.modelo, embeddar: (textos) => gerarEmbeddings(textos, "documento") } : null;
  } catch {
    return null;
  }
}

/**
 * Cada candidato com a semelhança ao perfil, relativa ao mais parecido da lista (1 = o mais parecido; 0 = nada em
 * comum), com o IDF sobre os próprios candidatos. Relativa porque o cosseno entre textos curtos fica baixo para todos
 * (0,02 a 0,2): as faixas de décimos só separam alguma coisa na escala do lote.
 */
export function comSemelhanca(candidatos: CandidatoOrigem[], perfil: PerfilDaEmpresa | null | undefined): CandidatoOrigem[] {
  const notas = semelhancas(camposDoPerfil(perfil ?? {}), candidatos.map((c) => camposDoViral(c.viral)));
  const max = Math.max(0, ...notas);
  return candidatos.map((c, i) => ({ ...c, semelhanca: max ? Math.round((notas[i] / max) * 1e4) / 1e4 : 0 }));
}

/** Faixa da semelhança (décimos): dentro dela, decidem a variedade, a reserva de vizinhos e o múltiplo. */
export const faixaDaSemelhanca = (c: CandidatoOrigem) => Math.floor((c.semelhanca ?? 0) * 10);

/**
 * A ordem dos emprestados: português primeiro, depois a faixa de semelhança com a empresa, depois a reserva (o anel de
 * vizinhos do nicho, quando há nicho), depois a semelhança exata e a preferência de sempre (múltiplo, data).
 */
export function ordemDosEmprestados(nicho: Nicho | null): (a: CandidatoOrigem, b: CandidatoOrigem) => number {
  const primeira = nicho ? VIZINHOS_NICHO[nicho] ?? [] : [];
  const anel = (n: Nicho) => (primeira.includes(n) ? 0 : primeira.some((x) => VIZINHOS_NICHO[x]?.includes(n)) ? 1 : 2);
  // Rodada 14: a semelhança de público manda; a tabela de vizinhos só desempata a mesma nota.
  return (a, b) =>
    Number(!emPortugues(a.viral)) - Number(!emPortugues(b.viral)) ||
    faixaDaSemelhanca(b) - faixaDaSemelhanca(a) ||
    (b.semelhanca ?? 0) - (a.semelhanca ?? 0) ||
    anel(a.viral.nicho) - anel(b.viral.nicho) ||
    preferencia(a, b);
}

/**
 * Os virais de outros nichos que entram só pela forma: o melhor múltiplo de cada forma (formato do post e tipo de gancho)
 * antes de repetir a forma, em português primeiro, até MAX_SO_FORMA. Puro.
 */
export function escolherPelaForma(virais: ViralComReceita[]): CandidatoOrigem[] {
  const grupos = new Map<string, ViralComReceita[]>();
  for (const v of [...virais].sort((a, b) => Number(!emPortugues(a)) - Number(!emPortugues(b)) || (b.multiplo ?? 0) - (a.multiplo ?? 0) || tempo(b) - tempo(a) || a.id.localeCompare(b.id))) {
    const forma = `${formatoMotorDoViral(v) ?? v.formato}|${v.tipo_gancho ?? ""}`;
    grupos.set(forma, [...(grupos.get(forma) ?? []), v]);
  }
  const filas = [...grupos.values()];
  const escolhidos: ViralComReceita[] = [];
  for (let rodada = 0; escolhidos.length < MAX_SO_FORMA && filas.some((f) => f.length > rodada); rodada++) {
    for (const f of filas) if (f[rodada] && escolhidos.length < MAX_SO_FORMA) escolhidos.push(f[rodada]);
  }
  return escolhidos.map((viral) => ({ viral, emprestado: true, soForma: true }));
}

/** Posts e Reels candidatos do lote, no máximo: os do próprio nicho sempre entram; os emprestados completam. */
export const MAX_POSTS_DO_LOTE = 40;
export const MAX_VIDEOS_DO_LOTE = 12;

/**
 * Os modelos com receita para o lote (Rodada 13, motor automático). Duas leituras, com cache por processo: a do nicho
 * da conta (365 dias) e a do radar inteiro. Os do nicho valem primeiro: em 90 dias; com menos de MIN_MODELOS_LOTE posts
 * (ou de 2 Reels) em português, em 180 e depois em 365 (o modelo próprio vale mais que o emprestado). Faltando ainda,
 * os de qualquer outro nicho do radar completam o tipo que falta, marcados `emprestado`, na ordem da semelhança com o
 * contexto DESTA empresa (`perfil`: o que vende, público, dores); a tabela VIZINHOS_NICHO só desempata e é a reserva
 * quando não há texto da empresa. Empresa de nicho "outro" (`nicho` null): todos os candidatos vêm assim. Viral em
 * inglês ou espanhol só fica quando os em português não chegam ao mínimo (e vem depois deles). Nunca lança: banco fora
 * do ar é lista vazia (o motor segue como antes, com o aviso sem_viral_origem).
 */
export async function viraisParaOLote(
  nicho: Nicho | null,
  op: {
    agora?: number;
    buscar?: (f: FiltroRadarEntrada) => Promise<ViralRadar[]>;
    perfil?: PerfilDaEmpresa | null;
    /** Rodada 14: de onde vem o DNA dos candidatos (padrão: banco do radar, com reserva no arquivo do repo). */
    dnas?: (ids: string[]) => Promise<Map<string, DnaDoViral>>;
    /** Rodada 14: quem gera os embeddings do mesmo público (padrão: o do projeto; null: só a reserva léxica). */
    embeddador?: Embeddador | null;
    /** Rodada 19: o empréstimo só pela forma (padrão: ALTERNANCIA=1). */
    soForma?: boolean;
  } = {},
): Promise<ViraisDoLote> {
  const agora = op.agora ?? Date.now();
  const buscar = op.buscar ?? ((f: FiltroRadarEntrada) => buscaComCache(f, (g) => buscarPadrao(g, agora), agora));
  const fontes = fontesDeOrigem();
  const filtro = (n: Nicho | null, limite: number): FiltroRadarEntrada => ({ ...(n ? { nicho: n } : {}), periodo_dias: 365, fontes, so_virais: true, limite });
  const ehVideo = (v: ViralRadar) => v.formato === "video";
  let proprios: ViralComReceita[];
  let radar: ViralComReceita[];
  /** Rodada 19: os posts lidos do radar (as duas leituras, sem repetir), para o funil. */
  let postsLidos = 0;
  try {
    const [doNicho, todos] = await Promise.all([nicho ? buscar(filtro(nicho, 200)) : Promise.resolve([] as ViralRadar[]), buscar(filtro(null, 500))]);
    postsLidos = new Set([...doNicho, ...todos].filter((v) => !ehVideo(v)).map((v) => v.id)).size;
    proprios = doNicho.filter((v): v is ViralComReceita => v.nicho === nicho && serveDeOrigem(v));
    radar = todos.filter(serveDeOrigem);
  } catch (e) {
    console.error(`[radar] virais de origem indisponíveis: ${e instanceof Error ? e.message.slice(0, 60) : "erro"}`);
    return { nicho, posts: [], videos: [], funil: { passos: [{ passo: "radar", restam: 0 }], do_nicho: 0, emprestaveis: 0, leitura_falhou: true } };
  }
  // Os do nicho, da janela mais curta que basta (posts e Reels juntos).
  const idade = (v: ViralRadar) => (v.publicado_em ? agora - Date.parse(v.publicado_em) : Infinity);
  const quantos = (vs: ViralComReceita[], video: boolean) => vs.filter((v) => ehVideo(v) === video && emPortugues(v)).length;
  const basta = (vs: ViralComReceita[]) => quantos(vs, false) >= MIN_MODELOS_LOTE && quantos(vs, true) >= MIN_VIDEOS_LOTE;
  const meus = [90, 180].map((dias) => proprios.filter((v) => idade(v) <= dias * DIA_MS)).find(basta) ?? proprios;
  const doNicho = [...new Map(meus.map((v) => [v.id, { viral: v, emprestado: false } as CandidatoOrigem] as const)).values()];
  // Os emprestados: o radar inteiro fora do nicho, só o tipo que falta (nicho com posts bastantes não pega post
  // emprestado por falta de Reels), na ordem da semelhança com a empresa.
  const [faltaPosts, faltaVideos] = [quantos(meus, false) < MIN_MODELOS_LOTE, quantos(meus, true) < MIN_VIDEOS_LOTE];
  const perfil: PerfilDaEmpresa = { ...op.perfil, ...(nicho ? { nicho: ASSUNTO_DO_NICHO[nicho] } : {}) };
  // Rodada 14 (decisão do Bruno): o emprestado precisa falar com o mesmo público e, em post, ter um formato que o nicho
  // já usa (o modelo de fora traz mais um exemplo de um padrão do nicho, não um formato estranho a ele).
  const formatosDoNicho = new Set(meus.filter((v) => !ehVideo(v)).map((v) => formatoMotorDoViral(v)).filter(Boolean));
  const formatoServe = (v: ViralComReceita) => ehVideo(v) || quantos(meus, false) < MIN_PROPRIOS_PARA_FORMATO || !formatosDoNicho.size || formatosDoNicho.has(formatoMotorDoViral(v));
  // Auditoria (achado 8): o mesmo público pela semelhança semântica (embeddings) dos mais parecidos pelo TF-IDF; sem
  // embeddings, a reserva léxica sem as palavras genéricas.
  const possiveis = [...new Map(radar.filter((v) => v.nicho !== nicho && (ehVideo(v) ? faltaVideos : faltaPosts) && formatoServe(v)).map((v) => [v.id, v] as const)).values()];
  const ordenados = possiveis.length ? comSemelhanca(possiveis.map((v) => ({ viral: v, emprestado: true })), perfil).sort((a, b) => (b.semelhanca ?? 0) - (a.semelhanca ?? 0)) : [];
  const paraJulgar = ordenados.slice(0, MAX_EMPRESTADOS_SEMANTICOS).map((c) => c.viral);
  const embeddador = op.embeddador === undefined ? await embeddadorDoProjeto() : op.embeddador;
  const doMesmoPublico = paraJulgar.length ? await filtroDoMesmoPublico(perfil, paraJulgar, embeddador) : () => false;
  const fora = paraJulgar.filter(doMesmoPublico);
  const emprestadosDoPublico = comSemelhanca(fora.map((v) => ({ viral: v, emprestado: true })), perfil).sort(ordemDosEmprestados(nicho));
  // Rodada 19 (decisão do Bruno): nicho com menos de MIN_PROPRIOS_SEM_FORMA modelos próprios completa com virais de qualquer
  // nicho, só pela forma (sem o filtro de público, de formato e de linguagem: o assunto deles não vale).
  const pelaForma =
    (op.soForma ?? emprestadoPelaFormaLigado()) && quantos(meus, false) < MIN_PROPRIOS_SEM_FORMA
      ? escolherPelaForma(
          (() => {
            const ja = new Set([...doNicho.map((c) => c.viral.id), ...emprestadosDoPublico.map((c) => c.viral.id)]);
            return radar.filter((v) => !ehVideo(v) && v.nicho !== nicho && !ja.has(v.id));
          })(),
        )
      : [];
  const emprestados = [...emprestadosDoPublico, ...pelaForma];
  // Com português bastante, o de outra língua sai (a receita é em português, mas o mecanismo nasceu para outro público).
  const doTipo = (video: boolean, minimo: number, teto: number) => {
    const proprio = doNicho.filter((c) => ehVideo(c.viral) === video);
    const xs = [...proprio, ...emprestados.filter((c) => ehVideo(c.viral) === video).slice(0, Math.max(0, teto - proprio.length))].sort(
      (a, b) => Number(!emPortugues(a.viral)) - Number(!emPortugues(b.viral)) || Number(a.emprestado) - Number(b.emprestado) || (a.emprestado ? 0 : preferencia(a, b)),
    );
    const pt = xs.filter((c) => emPortugues(c.viral));
    return pt.length >= minimo ? pt : xs;
  };
  const posts = doTipo(false, MIN_MODELOS_LOTE, MAX_POSTS_DO_LOTE);
  const videos = doTipo(true, MIN_VIDEOS_LOTE, MAX_VIDEOS_DO_LOTE);
  // Rodada 14: o DNA visual e a leitura do vídeo de cada candidato (o casamento descarta o que a empresa não tem para
  // copiar; a escrita e a arte seguem a estrutura). Nunca lança: sem DNA, segue como na R13.
  const dnas = await (op.dnas ?? dnasDoRadar)([...posts, ...videos].map((c) => c.viral.id)).catch(() => new Map<string, DnaDoViral>());
  const comDna = (c: CandidatoOrigem): CandidatoOrigem => {
    const d = dnas.get(c.viral.id);
    const x = d ? { ...c, ...(d.dna ? { dna: d.dna } : {}), ...(d.video ? { video: d.video } : {}) } : c;
    return { ...x, referencia: referenciaDoCandidato(x) };
  };
  // Rodada 15C (R1 a R6 da constituição do gosto): fica de fora como texto e estrutura o viral que vive da pessoa, o de
  // assunto temporário e a história dos criadores sem design (radar/referencia.ts).
  const serveDeTexto = (c: CandidatoOrigem) => c.referencia?.serve.texto !== false;
  const [todosPosts, todosVideos] = [posts.map(comDna), videos.map(comDna)];
  const lote = { nicho, posts: todosPosts.filter(serveDeTexto), videos: todosVideos.filter(serveDeTexto) };
  const semReferencia = todosPosts.length + todosVideos.length - lote.posts.length - lote.videos.length;
  if (semReferencia) console.info(`[radar] ${semReferencia} virais fora como referência (R1 a R3)`);
  // Rodada 14 (auditoria, achado 9): o texto de cada candidato fica registrado para o portão conferir cópia (o post só
  // guarda o viral_origem, sem o gancho do viral). Dado do radar, igual para todas as contas.
  for (const c of [...lote.posts, ...lote.videos]) {
    lembrarTextosDoViral(c.viral.id, {
      gancho: c.viral.texto_gancho,
      outros: [c.video?.transcricao, c.video?.primeiros_3s.fala, c.video?.primeiros_3s.texto_tela, ...(c.dna?.laminas ?? []).map((l) => l.texto_visivel)].filter((x): x is string => !!x),
    });
  }
  // Rodada 19: quantos posts sobram em cada etapa (o post sem viral guarda a que zerou; ver radar/sem-viral.ts).
  const comReceita = new Set([...proprios, ...radar].filter((v) => !ehVideo(v)).map((v) => v.id)).size;
  const funil: FunilDoLote = {
    passos: [
      { passo: "radar", restam: postsLidos },
      { passo: "receita", restam: comReceita },
      { passo: "nicho_e_vizinhos", restam: todosPosts.length },
      { passo: "referencia", restam: lote.posts.length },
    ],
    do_nicho: doNicho.filter((c) => !ehVideo(c.viral)).length,
    emprestaveis: radar.filter((v) => v.nicho !== nicho && !ehVideo(v)).length,
    ...(pelaForma.length ? { pela_forma: pelaForma.length } : {}),
  };
  return { ...lote, funil };
}

/**
 * Serve de referência (R1 a R6): o código lê a legenda, o texto das lâminas (gancho, receita e DNA), quem aparece nas
 * imagens e o que o DNA exige; a resposta do modelo vem do DNA, quando ele já leu as perguntas.
 */
export function referenciaDoCandidato(c: Pick<CandidatoOrigem, "viral" | "dna">): DecisaoReferencia {
  const v = c.viral;
  const sinais = sinaisDeReferencia({
    formato: v.formato,
    multiplo: v.multiplo,
    legenda: v.legenda_curta,
    textosDaArte: [v.texto_gancho, ...(v.receita?.laminas ?? []).map((l) => l.texto), ...(c.dna?.laminas ?? []).map((l) => l.texto_visivel)],
    quemNaImagem: (c.dna?.laminas ?? []).map((l) => l.imagem?.quem),
    exige: c.dna?.exige,
  });
  return decidirReferencia(sinais, c.dna?.referencia ?? null);
}

/** O DNA pelo carregador do radar: o banco (fora de teste, com Supabase) e a reserva do arquivo do repo. */
async function dnasDoRadar(ids: string[]): Promise<Map<string, DnaDoViral>> {
  const { carregarDnas } = await import("./dna-banco");
  let cliente: Parameters<typeof carregarDnas>[1] = null;
  if (process.env.NODE_ENV !== "test" && process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY) {
    try {
      cliente = (await import("./analise-banco")).clienteRadar();
    } catch {
      cliente = null;
    }
  }
  return carregarDnas(ids, cliente);
}

/** O material do founder que decide o formato que dá para seguir. */
export interface MaterialDoLote {
  /** Fotos reais da conta (sem as criadas com IA): antes e depois só com 2. */
  fotosReais: number;
  /** Algum número nas fontes (memória com caso e número, prova do site): número em destaque só com ele. */
  temNumero: boolean;
  /** Histórias e bastidores da memória mais fotos reais: cada bastidor de origem consome um. */
  bastidores: number;
  /**
   * Rodada 14: o que a conta tem para copiar o viral que exige prova (DNA `exige`). Ausente: não confere (como na R13).
   * Falta: o viral sai e o founder recebe o pedido (pedidosDeMaterial).
   */
  tem?: Partial<Record<ExigeDoViral, boolean>>;
  /**
   * Rodada 14 (auditoria, achado 4): a conta pode receber o pedido de material (tem conta e perfil de founder). Perfil
   * só de empresa e visitante nunca recebem pedido de foto (não têm onde mandar). Ausente: pode (como antes).
   */
  podePedir?: boolean;
}

/** O que só o founder dá (o rosto, o vídeo dele). */
const DO_FOUNDER: ExigeDoViral[] = ["foto-founder", "video-founder"];

/**
 * O que falta à empresa para copiar este viral e que é PROVA: foto de cliente, antes e depois, print real, produto. A IA
 * não pode fingir prova (decisão do Bruno), então o viral que a exige sai se a conta não tem. Rodada 19 (item 7): o rosto
 * do founder NÃO está aqui. Sem foto dele, o viral entra e a lâmina com o criador sai sem rosto (imagem/dna.ts, `pedirFoto`:
 * nada de rosto inventado no lugar dele), e o founder recebe o pedido da foto (pedidosDeMaterial). O corte vinha da decisão da
 * R14 (auditoria, achado 4, 03/10); o caminho "sem rosto" é do mesmo dia (imagem/dna.ts, commit 4b9bcdea) e cobre o motivo que
 * ela tinha (não pôr rosto de outra pessoa no lugar do founder). Na amostra da R18 o corte explicava 0 dos 6 posts sem viral.
 */
export function faltasDoViral(c: Pick<CandidatoOrigem, "dna">, material: Pick<MaterialDoLote, "tem">): ExigeDoViral[] {
  if (!material.tem) return [];
  return (c.dna?.exige ?? []).filter((x) => material.tem![x] === false && !DO_FOUNDER.includes(x));
}

/** O viral mostra o criador e a conta de founder não tem foto dele: não corta, mas vale o pedido da foto. */
const faltaOFotoDoFounder = (c: Pick<CandidatoOrigem, "dna">, material: Pick<MaterialDoLote, "tem">): boolean =>
  !!material.tem && material.tem["foto-founder"] === false && !!c.dna?.exige.includes("foto-founder");

/** O pedido ao founder por material que falta (um por tipo), para usar um formato que está rendendo no nicho dele. */
export const PEDIDO_DO_MATERIAL: Record<ExigeDoViral, string> = {
  "foto-founder": "Mande uma foto sua de verdade (rosto, trabalhando ou falando): os posts que mais rendem no seu nicho agora mostram quem fala. Sem ela, esses posts saem com uma cena sem o seu rosto; com ela, o seu rosto entra nas imagens.",
  "foto-cliente": "Mande uma foto real de um cliente (com a autorização dele): um formato que está rendendo no seu nicho precisa dela.",
  "antes-depois-real": "Mande 2 fotos do mesmo caso, a de antes e a de depois: com elas, a pauta pode usar o antes e depois que está rendendo no seu nicho.",
  "print-real": "Mande um print real (mensagem ou avaliação de cliente, com o nome escondido): um formato que está rendendo no seu nicho usa esse print.",
  "video-founder": "Grave um vídeo curto falando para a câmera: um formato que está rendendo no seu nicho precisa dele.",
  "produto-fisico": "Mande uma foto real do seu produto: um formato que está rendendo no seu nicho mostra o produto na mão.",
};

/**
 * Os pedidos ao founder pelos virais do próprio nicho que ficaram de fora por falta de material (até 2, os do maior
 * múltiplo primeiro). Vão para os avisos da pauta: "mande a foto X para usar esse formato".
 */
export function pedidosDeMaterial(candidatos: CandidatoOrigem[], material: Pick<MaterialDoLote, "tem" | "podePedir">, max = 2): string[] {
  if (material.podePedir === false) return [];
  const faltas = [...candidatos]
    .filter((c) => !c.emprestado)
    .sort((a, b) => (b.viral.multiplo ?? 0) - (a.viral.multiplo ?? 0))
    .flatMap((c) => [...faltasDoViral(c, material), ...(faltaOFotoDoFounder(c, material) ? (["foto-founder"] as ExigeDoViral[]) : [])]);
  return [...new Set(faltas)].slice(0, max).map((x) => PEDIDO_DO_MATERIAL[x]);
}

export interface OpcoesEscolha {
  material: MaterialDoLote;
  /** O trilho de cada post da pauta (bastidor é primeira pessoa do founder). */
  trilhos?: ("founder" | "empresa")[];
  /** Formatos que o founder permitiu (vazio: todos). */
  permitidos?: FormatoMotor[];
  /** Formatos que o founder recusou nos mockups. */
  recusados?: FormatoMotor[];
  /** Ids dos virais de origem das últimas pautas da conta: só voltam se faltar viral. */
  recentes?: string[];
  agora?: number;
  /** Escolha de Reels (roteiros): só vídeo serve. */
  video?: boolean;
  /** Rodada 14: virais que o casamento recusou para cada vaga (não encaixam no assunto dela). */
  excluir?: (Set<string> | undefined)[];
  /**
   * Rodada 14 (auditoria, achado 3): vagas que o casamento deixou SEM modelo de propósito ("nenhum dos que eu vi
   * cabe"): ficam sem viral de origem (o post segue o caminho sem viral), nunca com um viral que a IA não viu.
   */
  semModelo?: boolean[];
  /**
   * A conta (site ou id): entre virais de múltiplo parecido, o desempate é estável por conta, para duas marcas do mesmo
   * nicho não receberem sempre o mesmo esqueleto. Sem ela, o de sempre (maior múltiplo, mais recente).
   */
  conta?: string;
  /**
   * Casamento: a escolha da IA para cada vaga (com o motivo e o ângulo). Vale só se o viral estiver entre os candidatos,
   * servir ao material da vaga, não repetir no lote e não for uma segunda lista; senão, a vaga fica com a escolha
   * determinística. As escolhas válidas reservam o viral antes das outras vagas escolherem.
   */
  fixos?: (CandidatoOrigem | null | undefined)[];
  /** Rodada 19: o funil do lote (viraisParaOLote): com ele, a vaga sem viral diz em que etapa o pool zerou. */
  funil?: FunilDoLote;
}

/** Gatilhos de salvar que são lista ou passos (a régua mora em src/lib/motor/regua.ts). */
export { SALVAR_COM_ITEM } from "@/lib/motor/regua";

/**
 * Por que o viral NÃO serve à vaga `i` pelo que o founder tem e permitiu (o primeiro motivo, na ordem em que o código
 * confere), ou null quando serve. O formato que ele vira, antes e depois só com 2 fotos reais, número em destaque só com
 * número nas fontes, bastidor só com história ou foto real sobrando e no trilho do founder; prova (cliente, antes e depois,
 * print, produto) só com o material. Escolha de Reels: só vídeo. `bastidores`: quantos bastidores ainda sobram no lote.
 * Rodada 19: um lugar só diz o motivo, e `serveAoMaterial` é "sem motivo" (o post sem viral guarda o motivo, ver sem-viral.ts).
 */
export function motivoDeMaterial(c: CandidatoOrigem, op: OpcoesEscolha, i: number, bastidores = op.material.bastidores): MotivoDeMaterial | null {
  if (op.excluir?.[i]?.has(c.viral.id)) return "recusado_na_vaga";
  // Rodada 14: viral que exige prova que a empresa não tem (foto de cliente, antes e depois, print, produto) sai. O rosto
  // do founder não corta (Rodada 19): sem foto dele, a lâmina sai sem rosto.
  if (faltasDoViral(c, op.material).length) return "falta_prova";
  if (op.video || c.viral.formato === "video") return !!op.video && c.viral.formato === "video" ? null : "sem_formato";
  const fm = formatoMotorDoViral(c.viral);
  if (!fm) return "sem_formato";
  if (op.permitidos?.length && !op.permitidos.includes(fm)) return "formato_nao_liberado";
  if (op.recusados?.includes(fm)) return "formato_recusado";
  if (c.viral.formato === "antes-depois") return op.material.fotosReais >= 2 ? null : "sem_fotos_antes_depois";
  if (c.viral.formato === "dado-impacto") return op.material.temNumero ? null : "sem_numero";
  if (c.viral.formato === "bastidor-founder") return bastidores > 0 && (op.trilhos?.[i] ?? "founder") === "founder" ? null : "sem_bastidor";
  return null;
}

/** O viral serve à vaga `i` pelo material (sem motivo para não servir). */
export const serveAoMaterial = (c: CandidatoOrigem, op: OpcoesEscolha, i: number, bastidores = op.material.bastidores): boolean => motivoDeMaterial(c, op, i, bastidores) === null;

/** Hash estável de um texto (FNV-1a com a mistura final do murmur: ids parecidos caem longe, para o desempate por conta). */
function hash(t: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 0x01000193);
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}
/**
 * Faixa do múltiplo em meias oitavas (razão de ~1,41): dentro dela a pontuação é parecida e o desempate é da conta.
 * 9x e 10,5x caem juntos; 9x e 60x, não.
 */
const faixaDoMultiplo = (m: number | null | undefined) => Math.floor(Math.log2(Math.max(1, m ?? 0)) * 2);

/**
 * Um viral de origem por post, na ordem da pauta. Cada vaga pega, entre os que o material permite e que o lote ainda
 * não usou: primeiro os que a conta não usou nas últimas pautas; depois, se o lote já tem uma lista, os que não são
 * lista; depois os em português; depois o do próprio nicho; entre emprestados, o mais parecido com a empresa (faixa de
 * semelhança); depois o que menos repete o desenho da capa e o tipo de
 * gancho; depois o maior múltiplo (com `conta`, os de múltiplo parecido desempatam por um hash estável da conta e do
 * viral, para duas marcas do mesmo nicho não receberem sempre o mesmo esqueleto) e o mais recente. Material que não
 * serve troca o viral, nunca rebaixa o formato. Sem viral que sirva, null (o post segue o motor de antes).
 */
export function escolherOrigens(candidatos: CandidatoOrigem[], n: number, op: OpcoesEscolha): (CandidatoOrigem | null)[] {
  return escolherComMotivo(candidatos, n, op).origens;
}

/**
 * A mesma escolha de `escolherOrigens`, e para cada vaga que ficou sem viral, por quê (Rodada 19, item 7): a etapa em que o
 * pool zerou e os números, para o painel e para a prova. O post com viral não guarda motivo (null).
 */
export function escolherComMotivo(candidatos: CandidatoOrigem[], n: number, op: OpcoesEscolha): { origens: (CandidatoOrigem | null)[]; semViral: (SemViral | null)[] } {
  const recentes = new Set(op.recentes ?? []);
  const usados = new Set<string>();
  const layouts = new Map<string, number>();
  const ganchos = new Map<string, number>();
  let listas = 0;
  let bastidores = op.material.bastidores;
  const servePeloMaterial = (c: CandidatoOrigem, i: number) => serveAoMaterial(c, op, i, bastidores);
  const lista = (c: CandidatoOrigem) => !op.video && ehViralDeLista(c.viral);
  const repeticoes = (c: CandidatoOrigem) => (layouts.get(c.viral.receita.capa.layout) ?? 0) + (ganchos.get(c.viral.tipo_gancho ?? "") ?? 0);
  const daConta = (c: CandidatoOrigem) => (op.conta ? hash(`${op.conta}|${c.viral.id}`) : 0);
  // Reels com receita de 1 ou 2 momentos só dão a abertura (36 de 51 na revisão): os de 3 ou mais vêm antes.
  const curto = (c: CandidatoOrigem) => !!op.video && receitaCurta(c.viral.receita.laminas.length);
  const ordem = (a: CandidatoOrigem, b: CandidatoOrigem) =>
    Number(recentes.has(a.viral.id)) - Number(recentes.has(b.viral.id)) ||
    Number(curto(a)) - Number(curto(b)) ||
    (listas > 0 ? Number(lista(a)) - Number(lista(b)) : 0) ||
    Number(!emPortugues(a.viral)) - Number(!emPortugues(b.viral)) ||
    Number(a.emprestado) - Number(b.emprestado) ||
    (a.emprestado && b.emprestado ? faixaDaSemelhanca(b) - faixaDaSemelhanca(a) : 0) ||
    repeticoes(a) - repeticoes(b) ||
    (op.conta ? faixaDoMultiplo(b.viral.multiplo) - faixaDoMultiplo(a.viral.multiplo) || daConta(a) - daConta(b) : 0) ||
    preferencia(a, b);
  const registrar = (c: CandidatoOrigem) => {
    usados.add(c.viral.id);
    layouts.set(c.viral.receita.capa.layout, (layouts.get(c.viral.receita.capa.layout) ?? 0) + 1);
    ganchos.set(c.viral.tipo_gancho ?? "", (ganchos.get(c.viral.tipo_gancho ?? "") ?? 0) + 1);
    if (lista(c)) listas++;
    if (c.viral.formato === "bastidor-founder") bastidores--;
  };
  const total = Math.max(0, n);
  const saida: (CandidatoOrigem | null | undefined)[] = Array.from({ length: total }, () => undefined);
  // As escolhas do casamento primeiro: as válidas reservam o viral (e contam na variedade das outras vagas).
  (op.fixos ?? []).slice(0, total).forEach((f, i) => {
    const c = f ? candidatos.find((x) => x.viral.id === f.viral.id) : undefined;
    if (!f || !c || usados.has(c.viral.id) || !servePeloMaterial(c, i) || (lista(c) && listas > 0)) return;
    registrar(c);
    saida[i] = { ...c, ...(f.motivo ? { motivo: f.motivo } : {}), ...(f.angulo ? { angulo: f.angulo } : {}) };
  });
  const motivoDaVaga = (i: number): SemViral => {
    const motivos: Partial<Record<MotivoDeMaterial, number>> = {};
    let usadosPorOutraVaga = 0;
    for (const c of candidatos) {
      const m = motivoDeMaterial(c, op, i, bastidores);
      if (m) motivos[m] = (motivos[m] ?? 0) + 1;
      else if (usados.has(c.viral.id)) usadosPorOutraVaga++;
    }
    return semViralDaVaga(op.funil, { total: candidatos.length, usadosPorOutraVaga, motivos, semModelo: !!op.semModelo?.[i] });
  };
  const semViral: (SemViral | null)[] = Array.from({ length: total }, () => null);
  const principais = saida.map((ja, i) => {
    if (ja !== undefined) return ja;
    if (op.semModelo?.[i]) return (semViral[i] = motivoDaVaga(i)), null;
    const pool = candidatos.filter((c) => !usados.has(c.viral.id) && servePeloMaterial(c, i));
    const escolhido = [...pool].sort(ordem)[0] ?? null;
    if (escolhido) registrar(escolhido);
    else semViral[i] = motivoDaVaga(i);
    return escolhido;
  });
  // Rodada 14: cada principal ganha 2 ou 3 virais de apoio que confirmam o padrão (os principais do lote não entram).
  return { origens: principais.map((c) => (c ? { ...c, apoios: apoiosDe(c, candidatos, usados) } : c)), semViral };
}

/** Virais de apoio por peça: 2 a 3 (com menos de 2 que confirmem, os que houver). */
export const MAX_APOIOS = 3;

/** O formato do candidato no motor ("video" para Reels). */
const formatoDoCandidato = (c: CandidatoOrigem) => (c.viral.formato === "video" ? "video" : formatoMotorDoViral(c.viral));

/**
 * Os virais de apoio de um principal: os que confirmam o padrão dele (mesmo formato e o mesmo jeito de abrir ou a
 * mesma capa), do próprio nicho da empresa primeiro, depois do nicho do principal, na ordem do mecanismo mais
 * parecido. Nunca um principal do lote. Puro.
 */
export function apoiosDe(principal: CandidatoOrigem, candidatos: CandidatoOrigem[], principaisDoLote: Set<string> = new Set()): CandidatoOrigem[] {
  const p = principal.viral;
  const fm = formatoDoCandidato(principal);
  const mesmaAbertura = (c: CandidatoOrigem) => !!p.tipo_gancho && c.viral.tipo_gancho === p.tipo_gancho;
  const mesmaCapa = (c: CandidatoOrigem) => c.viral.receita.capa.layout === p.receita.capa.layout;
  const pool = candidatos.filter((c) => c.viral.id !== p.id && !principaisDoLote.has(c.viral.id) && formatoDoCandidato(c) === fm && (mesmaAbertura(c) || mesmaCapa(c)));
  if (!pool.length) return [];
  const notas = semelhancas([{ texto: p.receita.mecanismo, peso: 1 }, { texto: p.porque, peso: 0.5 }], pool.map((c) => [{ texto: c.viral.receita.mecanismo, peso: 1 }, { texto: c.viral.porque, peso: 0.5 }]));
  const nota = new Map(pool.map((c, k) => [c.viral.id, notas[k]] as const));
  return [...pool]
    .sort(
      (a, b) =>
        Number(a.emprestado) - Number(b.emprestado) ||
        Number(a.viral.nicho !== p.nicho) - Number(b.viral.nicho !== p.nicho) ||
        Number(mesmaAbertura(b) && mesmaCapa(b)) - Number(mesmaAbertura(a) && mesmaCapa(a)) ||
        (nota.get(b.viral.id) ?? 0) - (nota.get(a.viral.id) ?? 0) ||
        preferencia(a, b),
    )
    .slice(0, MAX_APOIOS)
    .map(({ apoios: _a, ...c }) => (void _a, c));
}

const LAYOUT_CURTO: Partial<Record<string, string>> = {
  "foto-cheia": "foto inteira com texto",
  "foto-metade": "foto e texto lado a lado",
  "so-tipografia": "só texto grande",
  "numero-gigante": "número enorme",
  print: "print",
  "pessoa-falando": "pessoa falando",
  colagem: "colagem",
  objeto: "objeto em destaque",
};

/** O que o apoio confirma do principal, numa frase curta, pelo código (a abertura, a capa, o número de lâminas). */
export function oQueConfirma(principal: CandidatoOrigem, apoio: CandidatoOrigem): string {
  const p = principal.viral;
  const a = apoio.viral;
  const partes = [
    a.tipo_gancho && a.tipo_gancho === p.tipo_gancho ? "abre do mesmo jeito" : null,
    a.receita.capa.layout === p.receita.capa.layout ? `mesma capa (${LAYOUT_CURTO[a.receita.capa.layout] ?? a.receita.capa.layout})` : null,
    a.receita.laminas.length === p.receita.laminas.length ? `mesmas ${a.receita.laminas.length} lâminas` : null,
  ].filter(Boolean);
  return (partes.length ? partes.join(", ") : "mesmo formato").slice(0, 120);
}

/** Um Reels de origem por roteiro: os que a conta não usou antes, do próprio nicho, variando o gancho, maior múltiplo. */
export function escolherOrigensDeVideo(
  candidatos: CandidatoOrigem[],
  n: number,
  op: { recentes?: string[]; agora?: number; conta?: string; fixos?: OpcoesEscolha["fixos"]; semModelo?: boolean[] },
): (CandidatoOrigem | null)[] {
  return escolherOrigens(candidatos, n, { material: { fotosReais: 0, temNumero: false, bastidores: 0 }, recentes: op.recentes, agora: op.agora, conta: op.conta, fixos: op.fixos, semModelo: op.semModelo, video: true });
}

const decimal = (n: number) => String(Math.round(n * 10) / 10).replace(".", ",");

/** O viral_origem do post, montado pelo código a partir do viral atribuído (o modelo nunca escreve). */
export function viralOrigemDe(c: CandidatoOrigem): ViralOrigem {
  const v = c.viral;
  return {
    id: v.id,
    nicho: v.nicho,
    emprestado: c.emprestado,
    ...(c.soForma ? { so_forma: true as const } : {}),
    formato: v.formato,
    capa: v.receita.capa,
    // Dado simulado nunca vira número (Artur Castro, PR #31).
    numero: v.multiplo && v.fonte !== "simulada" ? `${decimal(v.multiplo)}x o normal do perfil` : null,
    miniatura: v.miniatura_caminho,
    publicado_em: v.publicado_em,
    ...(c.motivo ? { motivo: c.motivo } : {}),
    // Rodada 14: o DNA visual, a leitura do vídeo e os virais de apoio (a arte e a tela leem daqui).
    ...(c.dna ? { dna: c.dna } : {}),
    ...(c.video ? { video: c.video } : {}),
    ...(c.apoios?.length ? { apoio: c.apoios.map((a) => apoioDe(c, a)) } : {}),
  };
}

/** Um viral de apoio como vai no viral_origem (sem o @; o número só de dado real). */
export function apoioDe(principal: CandidatoOrigem, a: CandidatoOrigem): ViralApoio {
  return {
    id: a.viral.id,
    nicho: a.viral.nicho,
    numero: a.viral.multiplo && a.viral.fonte !== "simulada" ? `${decimal(a.viral.multiplo)}x o normal do perfil` : null,
    miniatura: a.viral.miniatura_caminho,
    confirma: oQueConfirma(principal, a),
  };
}

/**
 * A prova do "Por que este post" pelo viral de origem: o número real e a idade, sem o @ (decisão do Bruno). Emprestado
 * diz que veio de um nicho vizinho com o mesmo público. undefined sem número.
 */
export function provaDaOrigem(o: ViralOrigem, peca: "post" | "video", agora = Date.now()): string | undefined {
  if (!o.numero) return undefined;
  const t = o.publicado_em ? Date.parse(o.publicado_em) : NaN;
  const dias = Number.isFinite(t) ? Math.max(1, Math.round((agora - t) / DIA_MS)) : null;
  const quando = dias ? `, há ${dias} ${dias === 1 ? "dia" : "dias"}` : "";
  const vizinho = o.so_forma ? ", só na forma (de outro nicho)," : o.emprestado ? ", de um nicho vizinho com o mesmo público," : "";
  return `Um ${peca === "video" ? "vídeo" : "post"} assim${vizinho} teve ${o.numero}${quando}.`;
}

/** A nota do viral emprestado (no máximo uma por pauta, como as outras notas da prova). */
export const NOTA_EMPRESTADO = "O seu nicho ainda não tem um modelo assim: este veio de um negócio parecido com o seu.";
