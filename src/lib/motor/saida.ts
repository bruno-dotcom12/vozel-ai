// Saída do motor novo (Parte 3 de PROMPT_MOTOR_POSTS.md): schema tolerante e adaptador para o formato
// que o painel e o renderizador já entendem (AnaliseIA + extras).
import { z } from "zod";
import type { Analise, BrandProfile, CalendarioItem, Nicho, PadraoViral, Rede, SlidePost, TemplateId, VisualSlide } from "@/lib/types";
import { enderecamentoIASchema, TEMPLATES, semTravessao, visualSchema, type AnaliseIA } from "@/lib/engine/schema";
import { hojeEmSaoPaulo } from "@/lib/engine/calendario";
import { corte } from "@/lib/engine/texto-local";
import { separarTelaDeComoGravar } from "./cena-tela";
import { ORIGENS_TEMA, type AutorPeca, type ExtrasAnalise, type ExtrasPost, type OrigemTema, type Preferencias, type RoteiroVideo, type ViralOrigem } from "./contrato";
import { TIPOS_CHAMADA, type FormatoMotor, type TipoChamada } from "./constantes";
import { completarEnderecamento, objetivosDoRodizio, publicoAlvoDoSite, REVISAR_PUBLICO, type ContextoEnderecamento } from "./enderecamento";
import {
  distribuirFrequencia,
  formatoDoApp,
  nichoDoMotor,
  normalizarFormatoMotor,
  normalizarRede,
  frequenciaPorRede,
} from "./mapa";
import { limparBenchmark } from "./benchmark";
import { TEMPLATES_COM_CAPA_VIRAL } from "@/lib/render/capa-viral";
import { GATILHOS_COMPARTILHAR, GATILHOS_SALVAR, type GatilhoCompartilhar, type GatilhoSalvar } from "@/lib/radar/analise-contrato";
import type { Leitor } from "./leitor";
import type { TipoPauta } from "./rotacao";
import { ARQUETIPOS, type Arquetipo } from "@/lib/qualidade/avaliador/tipos";
import type { DorDoPost, PedidoKit, PersonagemDoPost, TermoDoPost } from "./contrato";
import { ITEM_FICHA } from "@/lib/memoria/ficha";
import type { SemViral } from "@/lib/radar/sem-viral";
import { TETO_LAMINAS_CARROSSEL } from "./laminas";
import { agendarRoteiros, duracaoDoRoteiro, FONTE_HIPOTESE, normalizarRedeVideo, proximaDataDoDia, quantosRoteiros, redesDeVideo } from "./roteiros-locais";
import { MAX_CENAS_HISTORIA, PAPEIS_CENA } from "./roteiro-regras";

export { separarTelaDeComoGravar };

// ---------- Schema tolerante ----------

/** Rodada 9: id de princípio (slug) ou null; a conferência contra o cânone fica no servidor (engine e paralelo). */
const idDePrincipio = z.unknown().optional().transform((v) => (typeof v === "string" && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(v.trim()) && v.trim().length <= 80 ? v.trim() : null));

/** Texto que nunca falha: número vira texto, qualquer outra coisa vira "". Corta no máximo. */
const txt = (max: number) =>
  z
    .preprocess((v) => (typeof v === "string" ? v : typeof v === "number" ? String(v) : ""), z.string())
    .transform((s) => s.trim().slice(0, max));

/** Lista que nunca falha: itens inválidos são descartados e o excesso é cortado. */
function lista<T extends z.ZodType>(item: T, max: number) {
  return z
    .preprocess((v) => (Array.isArray(v) ? v : []), z.array(z.unknown()))
    .transform((arr) =>
      arr
        .map((x) => item.safeParse(x))
        .filter((r) => r.success)
        .map((r) => r.data as z.output<T>)
        .slice(0, max),
    );
}

const num = z.coerce.number().catch(0);

const pontoSchema = z
  .object({ ponto: txt(160), evidencia: txt(600) })
  .refine((p) => p.ponto.length > 0);

// Rodada 10: o visual do slide (contrato com o render) vem do modelo; inválido some, nunca derruba o post.
const slideSchema = z.union([
  z.object({ titulo: txt(200), texto: txt(600), visual: visualSchema.optional(), cena: txt(400), papel: z.unknown().optional() })
    // Rodada 15: a cena da imagem anexada ao tweet do fio (só fica se veio preenchida).
    // Rodada 16 (H11): "papel": "causa" marca a lâmina do porquê (outro valor some; uma só por post, em comUmaCausa).
    .transform(({ visual, cena, papel, ...s }) => ({ ...s, ...(visual ? { visual } : {}), ...(cena ? { cena } : {}), ...(typeof papel === "string" && /^causa$/i.test(papel.trim()) ? { papel: "causa" as const } : {}) })),
  z.string().transform((s) => ({ titulo: "", texto: s.trim().slice(0, 600) })),
]);

/**
 * Rodada 16 (H11): uma causa só por post. A primeira lâmina marcada fica com o papel; a capa nunca é a causa (ela abre
 * o mistério). As outras marcas saem.
 */
export function comUmaCausa<S extends { titulo: string; texto: string; papel?: "causa" }>(slides: S[]): S[] {
  const k = slides.findIndex((s, i) => i > 0 && s.papel === "causa");
  return slides.map((s, i) => {
    if (!s.papel || i === k) return s;
    const { papel: _p, ...resto } = s;
    void _p;
    return resto as S;
  });
}

/** "Fundador", "Notícia", "SITE" viram o id certo; ausente ou desconhecido vira "site". Nunca falha. */
/** O texto fala na 1ª pessoa do singular (quem fala é uma pessoa, não a marca). */
export const primeiraPessoaDoSingular = (t: string) => /(^|[^\p{L}])(eu|meu|minha|meus|minhas|comigo)(?=$|[^\p{L}])/iu.test(t);

export function normalizarOrigemTema(v: unknown): OrigemTema {
  if (typeof v !== "string") return "site";
  const k = v.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
  if ((ORIGENS_TEMA as readonly string[]).includes(k)) return k as OrigemTema;
  if (/founder|fundador|conhecimento|transcri|audio|memoria/.test(k)) return "founder";
  if (/noticia/.test(k)) return "noticia";
  if (/nicho|padrao|referencia/.test(k)) return "nicho";
  return "site";
}

export const postMotorSchema = z
  .object({
    post_id: txt(40),
    trilho: z.enum(["founder", "empresa"]).optional().catch(undefined),
    rede: txt(20),
    formato: txt(40),
    template: txt(40),
    objetivo: txt(60),
    origem_tema: z.unknown().optional().transform(normalizarOrigemTema),
    enderecamento: enderecamentoIASchema,
    padrao_referencia: z.object({ nome: txt(120), fonte_url: txt(500) }).catch({ nome: "", fonte_url: "" }),
    gancho: txt(400),
    slides_ou_arte: lista(slideSchema, TETO_LAMINAS_CARROSSEL),
    legenda: txt(3000),
    hashtags: lista(txt(40), 12),
    chamada_final: txt(300),
    por_que_funciona: txt(600),
    padrao_viral: z
      .object({ nome: txt(120), origem: z.enum(["ao_vivo", "biblioteca"]).catch("biblioteca") })
      .catch({ nome: "", origem: "biblioteca" as const }),
    destaque: txt(120),
    direcao_capa: z
      .object({ cena: txt(900), estilo: z.enum(["fotografia", "ilustracao-3d", "ilustracao-flat"]).catch("fotografia") })
      .catch({ cena: "", estilo: "fotografia" as const }),
    precisa_revisao: lista(txt(200), 6),
    /** Ids dos itens de memoria_founder que o post usou. Ausente ou inválido vira lista vazia. */
    memoria_usada: lista(txt(60), 10),
    /** Rodada 9: id do princípio do cânone que o post seguiu (o motor confere contra o pedido e o cânone). */
    principio_aplicado: idDePrincipio,
    /** Ângulo novo de uma história que saiu numa das últimas pautas. Ausente vira "". */
    angulo_novo: txt(200),
    /** Id da foto de midias_founder que combina com o post (a escolha final é do servidor). Ausente vira "". */
    midia_id: txt(60),
    /** Rodada 10: o assunto central em 2 a 4 palavras (não repetir mais de 2 vezes em 15). Ausente vira "". */
    assunto: txt(60),
    /** Por que salvar e por que mandar para alguém (listas fechadas). Fora da lista vira "". */
    gatilho_salvar: z.enum(GATILHOS_SALVAR).or(z.literal("")).catch(""),
    gatilho_compartilhar: z.enum(GATILHOS_COMPARTILHAR).or(z.literal("")).catch(""),
    /** Uma frase para o founder: por que este post tem chance. A prova com número entra pelo servidor. */
    por_que_este: txt(200),
    /** Rodada 14: o molde do gancho do viral com as lacunas (campo interno). Ausente vira "". */
    molde_gancho: txt(200),
  })
  .refine((p) => p.gancho.length > 0, { message: "post sem gancho" });

const cenaSchema = z
  .union([
    // "texto_tela" é o nome no pedido ao modelo; "tela" é o de antes da Rodada 8 e o do roteiro guardado.
    z.object({ fala: txt(400), texto_tela: txt(160), tela: txt(160), como_gravar: txt(200), papel: z.enum(PAPEIS_CENA).optional().catch(undefined) })
      .transform((c) => ({ fala: c.fala, ...separarTelaDeComoGravar(c.texto_tela || c.tela, c.como_gravar), ...(c.papel ? { papel: c.papel } : {}) })),
    z.string().transform((s) => ({ fala: s.trim().slice(0, 400) })),
  ])
  .refine((c) => c.fala.length > 0);

/** Roteiro de vídeo como o modelo mandou. Inválido (sem gancho ou com menos de 2 cenas) é descartado, nunca derruba a análise. */
export const roteiroMotorSchema = z
  .object({
    roteiro_id: txt(40),
    titulo: txt(160),
    rede: txt(20),
    duracao_seg: num,
    gancho: txt(300),
    gancho_tela: txt(160),
    cenas: lista(cenaSchema, MAX_CENAS_HISTORIA),
    chamada_final: txt(300),
    legenda: txt(2200),
    dica_gravacao: txt(300),
    /** Rodada 10: o assunto central do vídeo em 2 a 4 palavras (como nos posts). Ausente vira "". */
    assunto: txt(60),
    objetivo: txt(60),
    principio_aplicado: idDePrincipio,
    origem_tema: z.unknown().optional().transform(normalizarOrigemTema),
    enderecamento: enderecamentoIASchema,
    padrao_referencia: z.object({ nome: txt(120), fonte_url: txt(500) }).catch({ nome: "", fonte_url: "" }),
    agenda: z.object({ dia: txt(30), horario: txt(30), fonte: txt(80) }).catch({ dia: "", horario: "", fonte: "" }),
    precisa_revisao: lista(txt(200), 6),
    /** Rodada 15B (Lente): o arquétipo e o tipo de chamada que o código pôs no roteiro (o modelo não escreve). */
    arquetipo: z.enum(ARQUETIPOS).optional().catch(undefined),
    chamada_tipo: z.enum(TIPOS_CHAMADA.map((t) => t.id) as [TipoChamada, ...TipoChamada[]]).optional().catch(undefined),
    /**
     * Rodada 16 (Lente): os itens da memória usados. A origem do caso nunca vem do modelo (auditoria da Fase 2, M4): o
     * código a monta no fim da cadeia dos roteiros (comOrigemNoRoteiro, motor/roteiro-regras.ts).
     */
    memoria_usada: lista(txt(60), 10),
  })
  .refine((r) => r.gancho.length > 0 && r.cenas.length >= 2, { message: "roteiro sem gancho ou cenas" });

export const saidaMotorSchema = z.object({
  diagnostico: z
    .object({ problemas: lista(pontoSchema, 3), oportunidades: lista(pontoSchema, 3) })
    .catch({ problemas: [], oportunidades: [] }),
  contexto_inferido: z
    .object({
      nicho: txt(40),
      publico: txt(500),
      tom_resumo: txt(300),
      objetivos: lista(txt(60), 4),
      confianca: z.enum(["alta", "media", "baixa"]).catch("media"),
    })
    .catch({ nicho: "", publico: "", tom_resumo: "", objetivos: [], confianca: "media" }),
  estrategia: z
    .object({
      posicionamento_em_uma_frase: txt(300),
      pilares: lista(z.object({ nome: txt(80), porque: txt(400) }).refine((p) => p.nome.length > 0), 4),
      por_rede: lista(z.object({ rede: txt(20), papel: txt(300) }), 4),
    })
    .catch({ posicionamento_em_uma_frase: "", pilares: [], por_rede: [] }),
  calendario: z
    .object({
      frequencia_semana: lista(z.object({ rede: txt(20), posts: num }), 4),
      slots: lista(z.object({ dia: txt(30), horario: txt(30), rede: txt(20), post_id: txt(40), fonte: txt(80) }), 60),
      comentario_frequencia: txt(400),
    })
    .catch({ frequencia_semana: [], slots: [], comentario_frequencia: "" }),
  posts: lista(postMotorSchema, 12).refine((p) => p.length > 0, { message: "nenhum post válido" }),
  /** Ausente ou inválido vira lista vazia; o motor local completa depois. */
  roteiros: lista(roteiroMotorSchema, 4),
  aprendizados: z
    .object({ funcionou: lista(txt(400), 5), nao_funcionou: lista(txt(400), 5), ajuste: txt(600) })
    .catch({ funcionou: [], nao_funcionou: [], ajuste: "" }),
  o_que_aprendi: txt(800),
  avisos: lista(txt(300), 8),
  /** O que a página pública de cada concorrente informado mostra. Ausente ou inválido vira lista vazia. */
  benchmark_concorrentes: lista(
    z
      .object({ url: txt(500), nome: txt(120), formatos: lista(txt(60), 6), angulos: lista(txt(160), 6), oportunidade: txt(400) })
      .refine((b) => b.url.length > 0),
    3,
  ),
});

export type SaidaMotor = z.infer<typeof saidaMotorSchema>;

// ---------- Resultado intermediário (IA ou motor local com filtros) ----------

export interface SlotMotor {
  /** Índice do post em analise.posts. */
  indice: number;
  dia: number; // 0 = domingo
  horario: string; // HH:mm
  rede: Rede;
  fonte: string;
}

/** Roteiro do modelo já normalizado, antes de ganhar id e data (o id vem da análise final). */
export interface RoteiroMotor extends Omit<RoteiroVideo, "id" | "agenda"> {
  /** Dia (0 = domingo) e horário que o modelo sugeriu; null quando não veio válido. */
  slot: { dia: number; horario: string; fonte: string } | null;
}

export interface ResultadoMotor {
  analise: AnaliseIA;
  extrasPosts: ExtrasPost[];
  extrasAnalise: ExtrasAnalise;
  /** Calendário do modelo, só quando veio coerente; senão null e o calendário é montado pelas janelas. */
  slots: SlotMotor[] | null;
  /** Roteiros de vídeo do modelo. Vazio ou ausente: o motor local monta os seus em analisar. */
  roteiros?: RoteiroMotor[];
  avisos: string[];
}

export interface OpcoesAdaptador {
  brand: BrandProfile;
  palpite: Nicho;
  quantidade: number;
  redes: Rede[];
  preferencias?: Preferencias | null;
  /** Para trocar o nome do padrão pelo id do catálogo quando o modelo citar um padrão da base. */
  padroes?: PadraoViral[];
  /** Dia e horário com dado real do founder ("2|19:00", 0 = domingo). Só neles a fonte pode ser "sua audiência". */
  horariosComDado?: string[];
  /** Rodada 10: o que a pauta decidiu para cada post (pelo post_id): a rede e o leitor valem mais que os do modelo. */
  pautaPorPostId?: Map<string, PautaDoPost>;
  /** Rodada 10: ids das fotos reais da conta (sem as geradas por IA). Visual de foto fora daqui sai. */
  fotosReais?: Set<string>;
  /**
   * Rodada 13: o Reels de origem de cada roteiro, pelo roteiro_id que o código pôs na chamada dele ("origem-v1"); o
   * modelo nunca escreve o viral_origem.
   */
  roteiroPorId?: Map<string, OrigemDoPost>;
  /** Rodada 15, volta 2: o assunto da estratégia de cada roteiro, pelo roteiro_id do código (o gancho é protegido). */
  estrategiaPorRoteiro?: Map<string, string>;
  /** Rodada 19, Onda 2 (repertório): as regras do motor escolhidas para cada roteiro, pelo roteiro_id do código. */
  regrasPorRoteiro?: Map<string, string[]>;
  /** Rodada 14: quem assina as peças do founder (motor/autor.ts). Ausente: a marca assina tudo. */
  autor?: AutorPeca | null;
}

/** "sua audiência" só vale num slot com dado real do founder; sem isso, vira hipótese do nicho. */
export function fonteDoSlot(fonte: string, dia: number, horario: string, comDado: Set<string>, padrao: string): string {
  const f = fonte.trim();
  if (/audi/i.test(f)) return comDado.has(`${dia}|${horario}`) ? "sua audiência" : "hipótese do nicho";
  return f || padrao;
}

// ---------- Legendas por rede ----------

const semHashtags = (s: string) =>
  s
    .split("\n")
    .filter((l) => !/^\s*(#[\p{L}\p{N}_]+\s*)+$/u.test(l))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

/**
 * Até `palavras` palavras, cortando em fim de frase (auditoria da Rodada 8: o corte no meio da frase deixava a legenda
 * do Facebook com "…" no meio do texto e ".…" quando caía depois de um ponto). Frase a frase, com as quebras de linha;
 * a primeira frase sempre entra. Só uma primeira frase maior que o limite é cortada na palavra, com "…".
 */
function ate(s: string, palavras: number): string {
  const conta = (t: string) => t.split(/\s+/).filter(Boolean).length;
  const texto = s.trim();
  if (conta(texto) <= palavras) return texto;
  // Cada pedaço leva as quebras de linha da frente: os parágrafos ficam como estavam.
  const pedacos = texto.match(/\s*[^.!?…\n]+(?:[.!?…]+|\n+|$)/g) ?? [texto];
  let out = "";
  for (const pd of pedacos) {
    if (out && conta(out + pd) > palavras) break;
    out += pd;
  }
  out = out.trim();
  if (conta(out) <= palavras) return out;
  const cortado = out.split(/\s+/).slice(0, palavras).join(" ").replace(/[,;:.!?…]+$/, "");
  return `${cortado}…`;
}

/** A rede do post recebe a legenda do modelo; as outras recebem uma adaptação simples. X sempre cabe em 280. */
const normalLegenda = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/#\S+/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/**
 * A legenda tem corpo? Sem corpo é vazia, igual ao gancho ou só o gancho com meia dúzia de palavras a mais (o modelo às
 * vezes devolve no print de post ou na citação só a frase da arte). Legenda é o texto para publicar, em todo formato.
 */
export function legendaSemCorpo(legenda: string, gancho: string): boolean {
  const l = normalLegenda(legenda);
  const g = normalLegenda(gancho);
  if (!l) return true;
  const resto = l.startsWith(g) ? l.slice(g.length).trim() : g.startsWith(l) ? "" : l;
  return resto.split(" ").filter(Boolean).length < 8;
}

/**
 * Legenda completa a partir do que o post já tem: o gancho na primeira linha, o texto da arte (sem repetir o gancho) e
 * a chamada final. Só entra quando a do modelo veio sem corpo.
 */
export function legendaDoPost(p: { legenda: string; gancho: string; slides: { titulo: string; texto: string }[]; chamada_final?: string }): string {
  if (!legendaSemCorpo(p.legenda, p.gancho)) return p.legenda;
  const g = normalLegenda(p.gancho);
  const vistas = new Set([g]);
  const partes = [p.gancho.trim()];
  const somar = (t: string | undefined) => {
    const n = normalLegenda(t ?? "");
    if (!n || vistas.has(n) || g.includes(n) || /^\d+$/.test(n)) return;
    vistas.add(n);
    partes.push(t!.trim());
  };
  // A legenda curta do modelo (sem o gancho repetido) vem logo depois do gancho, depois o texto da arte e a chamada.
  somar(p.legenda.trim().startsWith(p.gancho.trim()) ? p.legenda.trim().slice(p.gancho.trim().length) : p.legenda);
  for (const s of p.slides) for (const t of [s.titulo, s.texto]) somar(t);
  somar(p.chamada_final);
  return partes.filter(Boolean).join("\n\n");
}

/**
 * Rodada 14 (decisão do Bruno: "hashtags como o viral"): no máximo 3 hashtags no fim da legenda, como nos virais do
 * radar (normalmente 0 a 3); zero no print de tweet (um tweet de verdade não tem).
 */
export const MAX_HASHTAGS = 3;

export function legendasPorRede(rede: Rede, legenda: string, gancho: string, hashtags: string[]): AnaliseIA["posts"][number]["legendas"] {
  const base = legenda || gancho;
  const limpa = semHashtags(base) || gancho;
  const tags = hashtags.slice(0, MAX_HASHTAGS).map((h) => `#${h}`).join(" ");
  // A legenda do Instagram sai sem as hashtags que o modelo escreveu no texto e com as da lista (já com o teto).
  const instagram = [limpa, tags].filter(Boolean).join("\n\n");
  const linkedin = rede === "linkedin" ? base : limpa;
  const facebook = rede === "facebook" ? base : ate(limpa, 100);
  let x = rede === "x" ? semHashtags(base) : "";
  if (!x || x.length > 280) {
    x = gancho;
    for (const linha of limpa.split(/\n+/).slice(1)) {
      const prox = `${x}\n\n${linha.trim()}`;
      if (!linha.trim() || prox.length > 270) break;
      x = prox;
    }
  }
  return {
    instagram: corte(instagram, 2200) || gancho,
    linkedin: corte(linkedin, 3000) || gancho,
    x: corte(x, 280) || corte(gancho, 280),
    facebook: corte(facebook, 2200) || gancho,
  };
}

// ---------- Calendário do modelo ----------

const DIAS: Record<string, number> = {
  domingo: 0, dom: 0,
  segunda: 1, seg: 1,
  terca: 2, ter: 2,
  quarta: 3, qua: 3,
  quinta: 4, qui: 4,
  sexta: 5, sex: 5,
  sabado: 6, sab: 6,
};
const DIAS_NOME = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];

export function diaDaSemana(s: string): number | null {
  const k = s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/-?feira/, "").trim();
  return DIAS[k] ?? DIAS[k.slice(0, 3)] ?? null;
}

export function horarioValido(s: string): string | null {
  const m = s.match(/(\d{1,2})\s*(?:[:h]\s*(\d{2}))?/i);
  if (m) {
    const h = Number(m[1]);
    const min = Number(m[2] ?? 0);
    if (h <= 23 && min <= 59) return `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
  }
  const k = s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  if (/manha/.test(k)) return "09:00";
  if (/almoco/.test(k)) return "12:00";
  if (/tarde/.test(k)) return "15:00";
  if (/noite/.test(k)) return "19:00";
  return null;
}

/**
 * Slots coerentes: todo slot aponta para um post (pelo post_id ou pela posição, "p2" ou "2"),
 * dia e horário válidos, e todo post do lote tem exatamente um slot. Senão null.
 */
function slotsCoerentes(saida: SaidaMotor, idsPosts: string[], redesPosts: Rede[], comDado: Set<string>): SlotMotor[] | null {
  const total = redesPosts.length;
  const idx = new Map<string, number>();
  idsPosts.forEach((id, i) => {
    if (id && !idx.has(id.toLowerCase())) idx.set(id.toLowerCase(), i);
  });
  const indice = (id: string): number | undefined => {
    const direto = idx.get(id.toLowerCase());
    if (direto !== undefined) return direto;
    const n = id.match(/^\s*(?:p|post[\s_-]*)?(\d{1,2})\s*$/i);
    return n ? Number(n[1]) - 1 : undefined;
  };
  const out: SlotMotor[] = [];
  const cobertos = new Set<number>();
  for (const s of saida.calendario.slots) {
    const i = indice(s.post_id);
    if (i !== undefined && i >= total && i < idsPosts.length) continue; // post cortado pela quantidade
    const dia = diaDaSemana(s.dia);
    const horario = horarioValido(s.horario);
    if (i === undefined || i < 0 || i >= total || dia === null || !horario || cobertos.has(i)) return null;
    cobertos.add(i);
    out.push({ indice: i, dia, horario, rede: normalizarRede(s.rede) ?? redesPosts[i], fonte: fonteDoSlot(s.fonte, dia, horario, comDado, "teste") });
  }
  return cobertos.size === total && total > 0 ? out : null;
}

/** Datas reais para os slots: a partir de amanhã (Brasília), o mesmo dia da semana repetido cai na semana seguinte. */
export function calendarioDosSlots(slots: SlotMotor[], ids: string[], agora = new Date()): CalendarioItem[] {
  const amanha = new Date(hojeEmSaoPaulo(agora).getTime() + 86_400_000);
  const vezes = new Map<number, number>();
  const itens = slots.map((s) => {
    const primeira = (s.dia - amanha.getUTCDay() + 7) % 7;
    const n = vezes.get(s.dia) ?? 0;
    vezes.set(s.dia, n + 1);
    const d = new Date(amanha.getTime() + (primeira + 7 * n) * 86_400_000);
    return {
      data: d.toISOString().slice(0, 10),
      dia_semana: DIAS_NOME[s.dia],
      horario: s.horario,
      rede: s.rede,
      post_id: ids[s.indice],
      fonte: s.fonte,
    };
  });
  return itens.sort((a, b) => (a.data + a.horario).localeCompare(b.data + b.horario));
}

// ---------- Adaptador ----------

const PILARES_RESERVA: [string, string][] = [
  ["Problema do cliente", "Posts que nomeiam a dor que o produto resolve, com exemplos do dia a dia de quem compra."],
  ["Bastidor e opinião", "O que o time aprende construindo a empresa, contado em primeira pessoa e com posição clara."],
  ["Prova e resultado", "Casos, números e relatos reais, só quando existirem e estiverem autorizados."],
];

const DIAG_RESERVA: [string, string][] = [
  ["Ainda não sabemos o que já funcionou com o seu público", "Registre curtidas, comentários e alcance dos posts publicados. O próximo lote aprende com isso."],
  ["Horários ainda são hipótese", "Sem dados da sua audiência, os horários do calendário são pontos de partida para teste. Revise depois de 2 semanas."],
  ["Mais contexto deixa a pauta mais parecida com você", "Adicione o @ das redes e grave 1 minuto contando sobre a empresa."],
];

const texto = (s: string, reserva: string) => (s && s.trim() ? s.trim() : reserva);

/** O que todo post do lote precisa para virar post do app: perfil, redes, endereçamento e padrões conhecidos. */
export interface ContextoPosts {
  perfil: "founder" | "empresa" | "ambos";
  redes: Rede[];
  ctxEnd: ContextoEnderecamento;
  padraoPorNome: Map<string, string>;
  pautaPorPostId?: Map<string, PautaDoPost>;
  fotosReais?: Set<string>;
  /** Rodada 14: quem assina as peças em primeira pessoa do founder. */
  autor?: AutorPeca | null;
}

/** O que a pauta decidiu para um post antes de escrever (Rodada 10). */
export interface PautaDoPost {
  rede: string;
  leitor?: Leitor;
  tipo_pauta?: TipoPauta;
  /** Rodada 15B: o arquétipo do post na rotação da marca. */
  arquetipo?: Arquetipo;
  /** Rodada 15C, Fase 3: a forma aprovada que o post segue. */
  forma?: string;
  /** Rodada 19 (ALTERNANCIA=1): de onde veio a ideia do post e o item dela; o post guarda e o próximo lote alterna. */
  fonte_ideia?: string;
  fonte_ref?: string;
  /** Rodada 19, Onda 2 (repertório): ids das regras do motor que o estrategista escolheu para este post (lista vazia: nenhuma). */
  regras_usadas?: string[];
  /** Rodada 19, Onda 2b (falas reais): os ids das falas reais do founder que o post pôde citar. */
  falas_usadas?: string[];
  /** Sem foto real na conta: este post pede o kit (ITEM_KIT) ou só as fotos (ITEM_FOTOS). */
  pedir_kit?: "kit" | "fotos";
  /** A ficha do founder está incompleta: este post pede o ano e a origem (ITEM_FICHA). */
  pedir_ficha?: boolean;
  /** Revisão da R13: o único post do lote que pode terminar a legenda em lista numerada. */
  pode_lista?: boolean;
  /** Rodada 13: o viral de origem que a pauta atribuiu ao post (o código monta o viral_origem daqui). */
  origem?: OrigemDoPost;
  /** Rodada 19: sem viral de origem, por que (a etapa em que o pool zerou para a vaga). */
  sem_viral?: SemViral;
  /** Rodada 15: a pauta pediu carrossel de prints (fio). */
  fio?: boolean;
  /** Rodada 15: o assunto da estratégia do post (vaga resolvida pelo estrategista). */
  estrategia_assunto?: string;
  /** Rodada 16, texto claro: o fio, os termos e a dor da estratégia, que o post guarda (avaliador e portão do termo). */
  fio_da_historia?: string;
  termos?: TermoDoPost[];
  dor?: DorDoPost;
  personagens?: PersonagemDoPost[];
  outra_historia?: string;
  /** Rodada 15: o tipo de chamada do plano para o post. */
  chamada_tipo?: TipoChamada;
  /** Volta final: o material que o founder manda no direct (o post com material_dm). */
  material_descricao?: string;
}

/** Rodada 13: o que a saída usa do viral de origem de um post ou roteiro. */
export interface OrigemDoPost {
  viral_origem: ViralOrigem;
  /** formato--tipo_gancho do viral: vira o padrao_inspirador do post. */
  padrao_id: string | null;
  /** O formato do motor que o viral pede (null em vídeo). */
  formato: FormatoMotor | null;
  gatilho_salvar: GatilhoSalvar | null;
  gatilho_compartilhar: GatilhoCompartilhar | null;
  /** Revisão da R13: o template que o pedido indicou para preservar a capa do viral (a saída volta para ele). */
  template?: TemplateId;
}

/** Formatos de imagem única que seguem um viral de imagem única ("estatico"): o modelo escolhe o molde. */
const IMAGEM_UNICA: FormatoMotor[] = ["estatico", "citacao", "dado_de_impacto"];

/** Rodada 19: o nome do formato para o painel (os ids do motor viram palavras). */
const NOME_DO_FORMATO_NO_PAINEL: Partial<Record<FormatoMotor, string>> = {
  carrossel: "carrossel",
  estatico: "imagem única",
  citacao: "imagem única com frase",
  dado_de_impacto: "número em destaque",
  print_de_tweet: "print de post",
  noticia_comentada: "notícia comentada",
  bastidor: "bastidor",
};

/** Rodada 19: o post saiu num formato diferente do viral que a pauta deu; o viral não vale mais e o painel diz por quê. */
export function semViralDoFormato(doViral: FormatoMotor | null, doPost: FormatoMotor): SemViral {
  const nome = (f: FormatoMotor | null) => (f ? NOME_DO_FORMATO_NO_PAINEL[f] ?? f : "vídeo");
  return { etapa: "formato", porque: `O post saiu em ${nome(doPost)}, outro formato que o do viral (${nome(doViral)}), então não segue o viral.`, funil: [] };
}

/** O post segue o formato do viral de origem (o mesmo, ou imagem única no lugar de imagem única). */
export function seguiuOFormato(origem: FormatoMotor | null, doPost: FormatoMotor): boolean {
  return !!origem && (origem === doPost || (origem === "estatico" && IMAGEM_UNICA.includes(doPost)));
}

/**
 * Segunda volta da R10 (banca: 65% dos posts e 88% dos roteiros saíam com algo para revisar): o item que o modelo põe
 * em precisa_revisao só fica se exigir o founder. O opcional ("se quiser, acrescente", "confira se soa como você") sai.
 */
const REVISAO_OPCIONAL = /(\bse (quiser|preferir)\b|\bse nao,? .{0,40}fica como esta\b|\bconfira se .{0,80}\b(soam?|reflet\w*|combin\w*|batem?|como voce (diria|falaria|usa|ensina))\b|\bconfira se a ordem\b)/;
export function revisaoNecessaria(item: string): boolean {
  const t = item.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  return /\[preencher/.test(t) || !REVISAO_OPCIONAL.test(t);
}

/** Rodada 10: o pedido curto do kit de prova, quando o lote saiu sem material do founder (sugestão, não bloqueia). */
export const ITEM_KIT = "Mande 3 fotos e 1 número desta semana: com eles, a próxima pauta traz caso real e antes e depois.";
/** Rodada 10: antes e depois sem as duas fotos reais virou carrossel de contraste e pede as fotos. */
export const ITEM_FOTOS_ANTES_DEPOIS = "Para o antes e depois desta semana: mande 2 fotos, a de antes e a de depois.";

/** Rodada 10 (decisão do Bruno): memória cheia, mas nenhuma foto real na conta: pedir as fotos em vez de inventar. */
export const ITEM_FOTOS = "Mande 3 fotos reais desta semana (o trabalho, o produto ou o lugar): com elas, a próxima pauta usa foto sua no lugar de ilustração.";

/** O pedido do kit em campo estruturado para a tela (Vitral, B2); o texto é o mesmo do item de revisão. */
export const PEDIDO_KIT: PedidoKit = { fotos: 3, numero: true, para: "a próxima pauta", texto: ITEM_KIT };
export const PEDIDO_FOTOS: PedidoKit = { fotos: 3, numero: false, para: "a próxima pauta", texto: ITEM_FOTOS };
export const PEDIDO_FOTOS_ANTES_DEPOIS: PedidoKit = { fotos: 2, numero: false, para: "o antes e depois desta semana", texto: ITEM_FOTOS_ANTES_DEPOIS };

const SEM_ROTULO = /^\s*(antes|depois)\s*[:\-–]\s*/i;
const maiuscula = (t: string) => (t ? t[0].toUpperCase() + t.slice(1) : t);

/**
 * Antes e depois só sai com as duas fotos reais (decisão do Bruno). Sem elas, vira carrossel: capa com o gancho, o lado
 * de antes, o lado de depois (sem o rótulo, que a arte já não repete) e a chamada final, se houver.
 */
function contrasteSemFotos(gancho: string, slides: { titulo: string; texto: string }[], chamada: string) {
  const lado = (s: { titulo: string; texto: string } | undefined) => (s ? { ...s, titulo: maiuscula(s.titulo.replace(SEM_ROTULO, "")), texto: s.texto.replace(SEM_ROTULO, "") } : null);
  return [{ titulo: gancho, texto: "" }, lado(slides[0]), lado(slides[1]), ...(chamada.trim() ? [{ titulo: chamada.trim(), texto: "" }] : [])].filter((s): s is { titulo: string; texto: string } => !!s);
}

export function contextoDosPosts(op: OpcoesAdaptador, publicoInferido = ""): ContextoPosts {
  const pref = op.preferencias ?? null;
  const padraoPorNome = new Map<string, string>();
  for (const p of op.padroes ?? []) {
    padraoPorNome.set(p.nome.toLowerCase(), p.id);
    padraoPorNome.set(p.id.toLowerCase(), p.id);
  }
  return {
    perfil: pref?.perfil_alvo ?? "empresa",
    redes: op.redes.length ? op.redes : ["linkedin", "instagram"],
    // Endereçamento: o que o modelo não mandou é completado (rodízio de objetivos, público da preferência ou do
    // contexto inferido, gatilho do gancho) e o post vai para revisão.
    ctxEnd: {
      objetivos: objetivosDoRodizio(pref),
      publico: pref?.publico_alvo?.trim() || publicoInferido || publicoAlvoDoSite(op.brand),
      gatilho: "gancho",
      marca: op.brand.nome || undefined,
      marcarRevisao: true,
    },
    padraoPorNome,
    ...(op.pautaPorPostId ? { pautaPorPostId: op.pautaPorPostId } : {}),
    ...(op.fotosReais ? { fotosReais: op.fotosReais } : {}),
    ...(op.autor ? { autor: op.autor } : {}),
  };
}

type PostMotor = z.output<typeof postMotorSchema>;

const palavraNormal = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

/** O destaque só vale se for um trecho seguido do título da capa, de 1 a 6 palavras. Senão, sai vazio. */
export function destaqueValido(destaque: string, titulo: string): string {
  // O destaque pedido, se estiver inteiro no título; senão, a maior sequência de 2 ou mais palavras dele que
  // aparece no título (a IA às vezes escreve o trecho quase igual). Sem isso, a arte fica sem marca-texto.
  const alvo = destaque.split(/\s+/).map(palavraNormal).filter(Boolean);
  const originais = titulo.split(/\s+/).filter(Boolean);
  const palavras = originais.map(palavraNormal);
  if (!alvo.length || alvo.length > 6) return "";
  let melhor = { i: 0, n: 0 };
  for (let i = 0; i < palavras.length; i++) {
    for (let j = 0; j < alvo.length; j++) {
      let n = 0;
      while (i + n < palavras.length && j + n < alvo.length && palavras[i + n] && palavras[i + n] === alvo[j + n]) n++;
      if (n > melhor.n) melhor = { i, n };
    }
  }
  if (melhor.n === alvo.length) return destaque.trim();
  return melhor.n >= 2 ? originais.slice(melhor.i, melhor.i + melhor.n).join(" ") : "";
}

/**
 * Um post do modelo no formato do app, mais os extras do motor. `trilhosAntes` são os trilhos dos posts anteriores
 * do lote: no perfil "ambos", o post sem trilho vai para o lado com menos posts até aqui.
 */
export function postDoMotor(
  p: PostMotor,
  i: number,
  trilhosAntes: ("founder" | "empresa")[],
  c: ContextoPosts,
): { post: AnaliseIA["posts"][number]; extras: ExtrasPost } {
  // A rede da pauta (escolhida pelo leitor) manda; sem pauta, a do modelo.
  const daPauta = c.pautaPorPostId?.get(p.post_id);
  const rede = normalizarRede(daPauta?.rede ?? "") ?? normalizarRede(p.rede) ?? c.redes[i % c.redes.length];
  const fm = normalizarFormatoMotor(p.formato) ?? (p.slides_ou_arte.length > 1 ? "carrossel" : "estatico");
  const tpl = TEMPLATES.includes(p.template as TemplateId) ? (p.template as TemplateId) : null;
  // Revisão da R13: o post que segue o viral e escolheu um template sem a capa dele (lista, checklist, antes e depois
  // numa imagem única) volta para o template que o pedido indicou, e a capa do viral chega à arte.
  const indicado = daPauta?.origem?.template;
  const perdeCapa = (t: TemplateId) => !!indicado && TEMPLATES_COM_CAPA_VIRAL.includes(indicado) && !TEMPLATES_COM_CAPA_VIRAL.includes(t);
  const doApp = ((d) => (daPauta?.origem && seguiuOFormato(daPauta.origem.formato, fm) && perdeCapa(d.template) ? formatoDoApp(fm, indicado!) : d))(formatoDoApp(fm, tpl));
  // Rodada 15 (contrato do fio): no carrossel de prints, o gancho é a linha da lâmina 1 (a que abre o mistério).
  const fioPedido = !!daPauta?.fio && fm === "print_de_tweet" && p.slides_ou_arte.length >= 2;
  const gancho = corte(fioPedido && p.slides_ou_arte[0]?.texto?.trim() ? p.slides_ou_arte[0].texto.trim() : p.gancho, 220);
  // Visual de foto só com foto real da conta (o render busca a mídia pelo id); id inventado ou de foto de IA sai.
  const doModelo = p.slides_ou_arte.map((s) => ("visual" in s && s.visual?.tipo === "foto" && !c.fotosReais?.has(s.visual.midia_id) ? { titulo: s.titulo, texto: s.texto, ...("papel" in s && s.papel ? { papel: s.papel } : {}) } : s));
  // Antes e depois sai com as duas fotos reais e diferentes (convenção do render: slides[0] e slides[1] com visual
  // de foto); sem elas, vira carrossel de contraste e pede as fotos.
  const fotoDo = (i: number) => { const v = (doModelo[i] as { visual?: VisualSlide } | undefined)?.visual; return v?.tipo === "foto" ? v.midia_id : null; };
  const comAsDuasFotos = !!fotoDo(0) && !!fotoDo(1) && fotoDo(0) !== fotoDo(1);
  const deAntesDepois = doApp.template === "antes-depois" && !comAsDuasFotos;
  // Rodada 15: o fio (a pauta pediu e o modelo devolveu print com 2 lâminas ou mais) é carrossel de prints.
  const fio = fioPedido;
  // Fase 3: o template de bastidor é uma imagem só; o bastidor com mais de uma lâmina é carrossel curto (capa-gancho).
  const bastidorEmCarrossel = doApp.template === "bastidor" && doModelo.length > 1;
  const { formato, template } = deAntesDepois ? { formato: "carrossel" as const, template: "capa-gancho" as const } : fio ? { formato: "carrossel" as const, template: "print-x" as const } : bastidorEmCarrossel ? { formato: "carrossel" as const, template: "capa-gancho" as const } : doApp;
  const slides = comUmaCausa<SlidePost>(deAntesDepois
    ? contrasteSemFotos(gancho, doModelo, p.chamada_final)
    : doModelo.length ? doModelo : [{ titulo: gancho, texto: "" }]);
  // Rodada 14: hashtags como o viral (até 3); zero no print de tweet.
  const hashtags = template === "print-x" ? [] : p.hashtags.map((h) => h.replace(/^#/, "").replace(/\s+/g, "")).filter(Boolean).slice(0, MAX_HASHTAGS);
  const nomePadrao = p.padrao_referencia.nome;
  const revisar = p.precisa_revisao.filter(revisaoNecessaria);
  const todoTexto = [p.gancho, p.legenda, ...slides.flatMap((s) => [s.titulo, s.texto])].join(" ");
  if (/\[PREENCHER/i.test(todoTexto) && !revisar.length) revisar.push("Há um [PREENCHER] no texto: complete antes de publicar.");
  const nFounder = trilhosAntes.filter((t) => t === "founder").length;
  const trilho = c.perfil === "ambos" ? (p.trilho ?? (nFounder <= i - nFounder ? "founder" : "empresa")) : c.perfil;
  const { enderecamento, completou } = completarEnderecamento(
    p.enderecamento,
    { gancho, slides, legenda: p.legenda, chamada_final: p.chamada_final, objetivo: p.objetivo },
    i,
    c.ctxEnd,
  );
  if (completou && !revisar.includes(REVISAR_PUBLICO)) revisar.push(REVISAR_PUBLICO);
  if (deAntesDepois) revisar.push(ITEM_FOTOS_ANTES_DEPOIS);
  if (daPauta?.pedir_kit) revisar.push(daPauta.pedir_kit === "kit" ? ITEM_KIT : ITEM_FOTOS);
  if (daPauta?.pedir_ficha) revisar.push(ITEM_FICHA);
  // Rodada 13: o viral de origem vale se o post seguiu o formato dele; o código monta o viral_origem, o padrão e os
  // gatilhos (o modelo nunca escreve). Post que fugiu do formato fica sem origem (o log conta para a auditoria).
  const origem = daPauta?.origem && seguiuOFormato(daPauta.origem.formato, fm) ? daPauta.origem : null;
  if (daPauta?.origem && !origem) console.info(`[analyze] sem_viral_origem: ${p.post_id} trocou o formato do viral (${daPauta.origem.formato} para ${fm})`);
  // Rodada 19: o post sem viral guarda por quê. O viral que a pauta deu e o modelo largou ao trocar de formato é a etapa
  // "formato"; sem viral desde a pauta, vale o motivo que ela já registrou.
  const semViral: SemViral | undefined =
    origem ? undefined
    : daPauta?.origem ? semViralDoFormato(daPauta.origem.formato, fm)
    : daPauta?.sem_viral;
  const gatilhoSalvar = origem?.gatilho_salvar ?? p.gatilho_salvar;
  const gatilhoCompartilhar = origem?.gatilho_compartilhar ?? p.gatilho_compartilhar;
  return {
    post: {
      rede_principal: rede,
      formato,
      template,
      gancho,
      slides: slides.slice(0, TETO_LAMINAS_CARROSSEL),
      legendas: legendasPorRede(rede, legendaDoPost({ legenda: p.legenda, gancho, slides, chamada_final: p.chamada_final }), gancho, hashtags),
      hashtags,
      padrao_inspirador: corte(origem?.padrao_id ?? c.padraoPorNome.get(nomePadrao.toLowerCase()) ?? nomePadrao, 80),
      por_que: corte(p.por_que_funciona, 400),
    },
    extras: {
      trilho,
      ...(fio ? { fio: true as const } : {}),
      ...(daPauta?.estrategia_assunto ? { estrategia_assunto: daPauta.estrategia_assunto } : {}),
      ...(daPauta?.fio_da_historia ? { fio_da_historia: daPauta.fio_da_historia } : {}),
      ...(daPauta?.termos?.length ? { termos: daPauta.termos } : {}),
      ...(daPauta?.personagens?.length ? { personagens: daPauta.personagens } : {}),
      ...(daPauta?.outra_historia ? { outra_historia: daPauta.outra_historia } : {}),
      ...(daPauta?.dor ? { dor: daPauta.dor } : {}),
      ...(daPauta?.chamada_tipo ? { chamada_tipo: daPauta.chamada_tipo } : {}),
      ...(daPauta?.material_descricao ? { material_descricao: daPauta.material_descricao } : {}),
      // Rodada 14: a peça do founder (primeira pessoa dele, inclusive o print de tweet) sai assinada pela pessoa.
      // Também no trilho da empresa quando o texto fala na 1ª pessoa do singular ("Eu e a Dani virando madrugada"):
      // marca não tem "eu"; quem fala assina (decisão do Bruno, comentário da r13).
      ...((trilho === "founder" || primeiraPessoaDoSingular([gancho, ...slides.map((s) => `${s.titulo} ${s.texto}`)].join(" "))) && c.autor ? { autor: c.autor } : {}),
      ...(p.molde_gancho.trim() ? { molde_gancho: p.molde_gancho.trim() } : {}),
      ...(daPauta?.leitor ? { leitor: daPauta.leitor } : {}),
      ...(daPauta?.tipo_pauta ? { tipo_pauta: daPauta.tipo_pauta } : {}),
      ...(daPauta?.arquetipo ? { arquetipo: daPauta.arquetipo } : {}),
      ...(daPauta?.forma ? { forma: daPauta.forma } : {}),
      ...(daPauta?.fonte_ideia ? { fonte_ideia: daPauta.fonte_ideia, ...(daPauta.fonte_ref ? { fonte_ref: daPauta.fonte_ref } : {}) } : {}),
      ...(daPauta?.regras_usadas ? { regras_usadas: daPauta.regras_usadas } : {}),
      ...(daPauta?.falas_usadas?.length ? { falas_usadas: daPauta.falas_usadas } : {}),
      ...(p.assunto.trim() ? { assunto: p.assunto.trim() } : {}),
      // O pedido do antes e depois vale mais que o do lote (é o que este post precisa).
      ...(deAntesDepois ? { pedido_kit: PEDIDO_FOTOS_ANTES_DEPOIS } : daPauta?.pedir_kit ? { pedido_kit: daPauta.pedir_kit === "kit" ? PEDIDO_KIT : PEDIDO_FOTOS } : {}),
      objetivo: p.objetivo || enderecamento.objetivo,
      enderecamento,
      formato_motor: fm,
      origem_tema: p.origem_tema,
      padrao_referencia: nomePadrao || p.padrao_referencia.fonte_url ? { nome: nomePadrao, fonte_url: p.padrao_referencia.fonte_url } : undefined,
      chamada_final: p.chamada_final || undefined,
      precisa_revisao: revisar,
      ...(p.padrao_viral.nome ? { padrao_viral: p.padrao_viral } : {}),
      // O destaque vale só se estiver no texto que a arte mostra grande: a frase na citação, o título nas demais.
      ...((d) => (d ? { destaque: d } : {}))(destaqueValido(p.destaque, template === "citacao" ? slides[0]?.texto || gancho : slides[0]?.titulo || gancho)),
      ...(p.direcao_capa.cena ? { direcao_capa: p.direcao_capa } : {}),
      ...(p.memoria_usada.length ? { memoria_usada: [...new Set(p.memoria_usada.filter(Boolean))] } : {}),
      ...(p.angulo_novo.trim() ? { angulo_novo: p.angulo_novo.trim() } : {}),
      ...(p.midia_id ? { midia_id: p.midia_id } : {}),
      ...(gatilhoSalvar ? { gatilho_salvar: gatilhoSalvar } : {}),
      ...(gatilhoCompartilhar ? { gatilho_compartilhar: gatilhoCompartilhar } : {}),
      ...(p.por_que_este ? { por_que_este: { frase: corte(p.por_que_este, 140) } } : {}),
      principio_aplicado: p.principio_aplicado,
      ...(origem ? { viral_origem: origem.viral_origem } : semViral ? { sem_viral: semViral } : {}),
      ...(daPauta?.pode_lista ? { pode_lista: true as const } : {}),
    },
  };
}

/** Converte a saída do modelo no formato AnaliseIA (validável por analiseIASchema) mais os extras do motor. */
export function saidaParaAnaliseIA(saidaBruta: SaidaMotor, op: OpcoesAdaptador): ResultadoMotor {
  const saida = semTravessao(saidaBruta);
  const pref = op.preferencias ?? null;
  const c = contextoDosPosts(op, saida.contexto_inferido.publico);
  const posts = saida.posts.slice(0, op.quantidade);
  const extrasPosts: ExtrasPost[] = [];
  const analisePosts: AnaliseIA["posts"] = posts.map((p, i) => {
    const r = postDoMotor(p, i, extrasPosts.map((e) => e.trilho ?? "empresa"), c);
    extrasPosts.push(r.extras);
    return r.post;
  });

  const nicho = nichoDoMotor(saida.contexto_inferido.nicho) ?? op.palpite;

  const pilares = saida.estrategia.pilares.map((p) => ({ nome: corte(p.nome, 60), descricao: corte(texto(p.porque, p.nome), 300) }));
  for (const [nome, descricao] of PILARES_RESERVA) {
    if (pilares.length >= 3) break;
    if (!pilares.some((p) => p.nome.toLowerCase() === nome.toLowerCase())) pilares.push({ nome, descricao });
  }

  const diagnostico = [...saida.diagnostico.problemas, ...saida.diagnostico.oportunidades]
    .slice(0, 5)
    .map((d) => ({ titulo: corte(d.ponto, 120), texto: corte(texto(d.evidencia, d.ponto), 600) }));
  for (const [titulo, t] of DIAG_RESERVA) {
    if (diagnostico.length >= 3) break;
    diagnostico.push({ titulo, texto: t });
  }

  // Estratégia por rede: frequência do calendário do modelo e papel de cada rede.
  const papel = new Map<Rede, string>();
  for (const r of saida.estrategia.por_rede) {
    const rr = normalizarRede(r.rede);
    if (rr && r.papel) papel.set(rr, r.papel);
  }
  const freq = new Map<Rede, number>();
  for (const f of saida.calendario.frequencia_semana) {
    const rr = normalizarRede(f.rede);
    if (rr) freq.set(rr, Math.min(14, Math.max(0, Math.round(f.posts))));
  }
  // Frequência escolhida pelo founder manda (Rodada 8: o número de cada rede vem da tabela do estudo, não do modelo).
  const redesUsadas = freq.size ? [...freq.keys()] : [...new Set(analisePosts.map((p) => p.rede_principal))];
  const escolhida = frequenciaPorRede(pref?.frequencia_escolhida, redesUsadas);
  if (escolhida) for (const [r, n] of escolhida) freq.set(r, n);
  else if (!freq.size) for (const [r, n] of distribuirFrequencia(redesUsadas, redesUsadas.length * 3)) freq.set(r, n);
  const estrategia = [...freq.entries()]
    .slice(0, 4)
    .map(([rede, n]) => ({ rede, frequencia_semanal: n, foco: corte(papel.get(rede) ?? "Rede do plano: posts do calendário abaixo, com horários para testar.", 300) }));

  const ci = saida.contexto_inferido;
  const posicionamento = texto(saida.estrategia.posicionamento_em_uma_frase, op.brand.headings.h1[0] || op.brand.description || op.brand.nome);
  const analise: AnaliseIA = {
    nicho,
    resumo_negocio: corte(texto([posicionamento, ci.publico && `Público: ${ci.publico}`].filter(Boolean).join(" "), op.brand.nome), 600),
    publico: corte(texto(ci.publico, "Público a confirmar."), 500),
    tom_de_voz: corte(texto(ci.tom_resumo, "Tom a confirmar."), 300),
    posicionamento: corte(posicionamento, 240),
    pilares: pilares.slice(0, 4),
    diagnostico,
    estrategia,
    posts: analisePosts,
  };

  const comDado = new Set(op.horariosComDado ?? []);
  const slots = slotsCoerentes(saida, saida.posts.map((p) => p.post_id), analisePosts.map((p) => p.rede_principal), comDado);
  const roteiros = roteirosDoModelo(saida, c.redes, c.ctxEnd, comDado, op.roteiroPorId, op.estrategiaPorRoteiro, op.regrasPorRoteiro).slice(0, quantosRoteiros(op.quantidade, op.preferencias?.grava_video));
  const ap = saida.aprendizados;
  const aprendizados = ap.funcionou.length || ap.nao_funcionou.length || ap.ajuste ? ap : undefined;
  // Só concorrentes que o founder informou, sem número nem frase de desempenho.
  const benchmark = limparBenchmark(saida.benchmark_concorrentes, pref?.concorrentes ?? []);

  return {
    analise,
    extrasPosts,
    extrasAnalise: {
      contexto_inferido: { nicho: ci.nicho || nicho, publico: ci.publico, tom_resumo: ci.tom_resumo, objetivos: ci.objetivos, confianca: ci.confianca },
      por_rede: saida.estrategia.por_rede.filter((r) => r.rede && r.papel),
      comentario_frequencia: saida.calendario.comentario_frequencia || undefined,
      o_que_aprendi: saida.o_que_aprendi || undefined,
      perfil_alvo: c.perfil,
      ...(aprendizados ? { aprendizados } : {}),
      ...(benchmark.length ? { benchmark_concorrentes: benchmark } : {}),
    },
    slots,
    roteiros,
    avisos: saida.avisos.filter(Boolean),
  };
}

/** Gancho na tela: até este tanto de caracteres (decisão do Bruno depois da banca 2). */
export const MAX_GANCHO_TELA = 42;

const tokenTela = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");

/** As palavras de `curto` aparecem em `longo`, na mesma ordem e na mesma forma (pode faltar palavra no meio). */
export function palavrasNaOrdem(curto: string, longo: string): boolean {
  const c = curto.split(/\s+/).map(tokenTela).filter(Boolean);
  const l = longo.split(/\s+/).map(tokenTela).filter(Boolean);
  let j = 0;
  for (const p of c) {
    while (j < l.length && l[j] !== p) j++;
    if (j === l.length) return false;
    j++;
  }
  return c.length > 0;
}

/**
 * O gancho na tela do roteiro: o do modelo, se for feito com palavras do gancho falado, na ordem (a edição do vídeo só
 * mostra o que o founder fala); senão, a primeira frase do gancho falado, se couber em 42 caracteres; senão, nenhum.
 */
export function ganchoTelaDoRoteiro(doModelo: string, ganchoFalado: string): string {
  const t = textoDoGanchoTela(doModelo);
  if (t && palavrasNaOrdem(t, ganchoFalado)) return t;
  return textoDoGanchoTela(ganchoFalado.split(/(?<=[?!.])\s+/)[0] ?? "");
}

/**
 * O gancho_tela do modelo, limpo: sem travessão, aspas, hashtag ou ponto final. Acima de 42 caracteres, corta no fim
 * da primeira frase que couber; sem frase inteira que caiba, fica de fora (a edição do vídeo usa o gancho falado).
 */
export function textoDoGanchoTela(bruto: string): string {
  let t = bruto.replace(/\s+/g, " ").replace(/#[\p{L}\p{N}_]+/gu, "").replace(/[“”"«»]/g, "").replace(/\s*[—–]\s*/g, ": ").trim().replace(/[.;:,]+$/, "").trim();
  if (t.length > MAX_GANCHO_TELA) {
    const frases = t.split(/(?<=[?!.])\s+/);
    t = frases[0].replace(/[.;:,]+$/, "").trim();
    if (t.length > MAX_GANCHO_TELA) return "";
  }
  return t.length >= 3 ? t : "";
}

function roteirosDoModelo(saida: SaidaMotor, redes: Rede[], ctxEnd: ContextoEnderecamento, comDado: Set<string>, porId?: Map<string, OrigemDoPost>, estrategiaPorId?: Map<string, string>, regrasPorId?: Map<string, string[]>): RoteiroMotor[] {
  const redesVideo = redesDeVideo(redes);
  return saida.roteiros.map((r, i) => {
    const gancho = corte(r.gancho, 220);
    const cenas: RoteiroVideo["cenas"] = r.cenas;
    const legendaBase = r.legenda || [gancho, ...cenas.map((c) => c.fala), r.chamada_final].filter(Boolean).join("\n\n");
    const { enderecamento, completou } = completarEnderecamento(
      r.enderecamento,
      { gancho, slides: cenas.map((c) => ({ titulo: c.tela ?? "", texto: c.fala })), legenda: legendaBase, chamada_final: r.chamada_final, objetivo: r.objetivo },
      i,
      ctxEnd,
    );
    const chamada = r.chamada_final || `${enderecamento.acao_esperada.replace(/[.!]+$/, "")}.`;
    const revisar = r.precisa_revisao.filter(revisaoNecessaria);
    const todoTexto = [gancho, legendaBase, chamada, ...cenas.flatMap((c) => [c.fala, c.tela ?? ""])].join(" ");
    if (/\[PREENCHER/i.test(todoTexto) && !revisar.length) revisar.push("Há um [PREENCHER] no roteiro: complete antes de gravar.");
    if (completou && !revisar.includes(REVISAR_PUBLICO)) revisar.push(REVISAR_PUBLICO);
    const dia = diaDaSemana(r.agenda.dia);
    const horario = horarioValido(r.agenda.horario);
    // Rodada 8: a duração mostrada sai do texto falado (cerca de 2,5 palavras por segundo), não do número que o modelo diz.
    const duracao = duracaoDoRoteiro({ gancho, cenas, chamada_final: chamada });
    const nomePadrao = r.padrao_referencia.nome;
    const ganchoTela = ganchoTelaDoRoteiro(r.gancho_tela, gancho);
    return {
      titulo: corte(r.titulo || gancho, 140),
      rede: normalizarRedeVideo(r.rede) ?? redesVideo[i % redesVideo.length],
      duracao_seg: duracao,
      gancho,
      ...(ganchoTela ? { gancho_tela: ganchoTela } : {}),
      cenas,
      chamada_final: corte(chamada, 300),
      legenda: corte(legendaBase, 2200),
      ...(r.dica_gravacao ? { dica_gravacao: r.dica_gravacao } : {}),
      ...(r.assunto.trim() ? { assunto: r.assunto.trim() } : {}),
      origem_tema: r.origem_tema,
      enderecamento,
      ...(nomePadrao || r.padrao_referencia.fonte_url
        ? { padrao_referencia: { nome: nomePadrao, fonte_url: r.padrao_referencia.fonte_url } }
        : {}),
      precisa_revisao: revisar,
      principio_aplicado: r.principio_aplicado,
      // Rodada 13: o Reels de origem que a pauta deu a este roteiro (pelo roteiro_id do código).
      ...((o) => (o ? { viral_origem: o.viral_origem } : {}))(porId?.get(r.roteiro_id)),
      ...((a) => (a ? { estrategia_assunto: a } : {}))(estrategiaPorId?.get(r.roteiro_id)),
      ...((rs) => (rs ? { regras_usadas: rs } : {}))(regrasPorId?.get(r.roteiro_id)),
      ...(r.arquetipo ? { arquetipo: r.arquetipo } : {}),
      ...(r.chamada_tipo ? { chamada_tipo: r.chamada_tipo } : {}),
      ...(r.memoria_usada.length ? { memoria_usada: [...new Set(r.memoria_usada.filter(Boolean))] } : {}),
      slot: dia !== null && horario ? { dia, horario, fonte: fonteDoSlot(r.agenda.fonte, dia, horario, comDado, FONTE_HIPOTESE) } : null,
    };
  });
}

/**
 * Roteiros do modelo com id `${analise.id}-v{n}` e data real: o dia da semana que o modelo pediu cai na
 * próxima ocorrência a partir de amanhã (como calendarioDosSlots); sem dia válido, vai para um dia livre.
 */
export function roteirosFinais(roteiros: RoteiroMotor[], analiseId: string, calendario: Pick<CalendarioItem, "data">[], agora = new Date()): RoteiroVideo[] {
  const vezes = new Map<number, number>();
  const comData = roteiros.map(({ slot, ...r }, i) => {
    const id = `${analiseId}-v${i + 1}`;
    if (!slot) return { ...r, id, agenda: undefined };
    const n = vezes.get(slot.dia) ?? 0;
    vezes.set(slot.dia, n + 1);
    const data = proximaDataDoDia(slot.dia, agora, n);
    return { ...r, id, agenda: { data, dia_semana: DIAS_NOME[slot.dia], horario: slot.horario, fonte: slot.fonte } };
  });
  const ocupados = [...calendario, ...comData.flatMap((r) => (r.agenda ? [{ data: r.agenda.data }] : []))];
  const semData = agendarRoteiros(comData.filter((r) => !r.agenda), ocupados, agora);
  let j = 0;
  return comData.map((r) => (r.agenda ? (r as RoteiroVideo) : semData[j++]));
}

/** Junta os extras na análise já finalizada (ids prontos) e usa o calendário do modelo quando ele veio coerente. */
export function aplicarExtras(analise: Analise, r: ResultadoMotor, agora = new Date()): Analise {
  const extrasPosts = semTravessao(r.extrasPosts);
  const extrasAnalise = semTravessao(r.extrasAnalise);
  const posts = analise.posts.map((p, i) => ({ ...p, ...(extrasPosts[i] ?? {}) }));
  const slots = r.slots?.filter((s) => s.indice < posts.length) ?? null;
  const calendario = slots && slots.length === posts.length ? calendarioDosSlots(slots, posts.map((p) => p.id), agora) : analise.calendario;
  const roteiros = r.roteiros?.length ? semTravessao(roteirosFinais(r.roteiros, analise.id, calendario, agora)) : undefined;
  return {
    ...analise,
    ...extrasAnalise,
    posts,
    calendario,
    ...(roteiros ? { roteiros } : {}),
    avisos: [...analise.avisos, ...semTravessao(r.avisos)],
  };
}
